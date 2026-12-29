import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import {
  SOCKET_EVENTS,
  callAcceptSocketSchema,
  callAnswerSocketSchema,
  callBusySocketSchema,
  callCancelSocketSchema,
  callEndSocketSchema,
  callIceSocketSchema,
  callInviteSocketSchema,
  callOfferSocketSchema,
  callRejectSocketSchema,
  callRingingSocketSchema,
  groupSocketMessageSchema,
  groupSyncSocketSchema,
  sendMessageSchema,
  socketReceiptSchema,
  syncMissedSchema,
  typingEventSchema,
  type CallSignalEventDTO,
  type DeviceSecurityEventDTO,
  type EncryptedMessageDTO,
  type GroupEpochDTO,
  type GroupEventDTO,
  type GroupMessageDTO,
  type GroupWelcomeDTO,
  type MessageReceiptDTO,
  type PaginatedGroupMessagesResponse,
  type PaginatedMessagesResponse,
  type PrivacySettingsDTO,
  type SendGroupMessageResponse,
  type SendMessageResponse,
  type SocketAck,
  type TypingEventPayload
} from "@narayan-chat/shared";
import { env } from "../config/env.js";
import { verifyAccessToken } from "../utils/crypto.js";
import { AppError } from "../utils/errors.js";
import { SlidingWindowRateLimiter } from "../utils/rateLimiter.js";
import { DeviceModel } from "../modules/devices/device.model.js";
import { SessionModel } from "../modules/auth/session.model.js";
import { UserModel } from "../modules/users/user.model.js";
import { ensureConversationMembership } from "../modules/conversations/conversations.service.js";
import { getOrCreatePrivacySettings, isBlockedEitherWay } from "../modules/privacy/privacy.service.js";
import {
  listConversationMessages,
  recordMessageReceipt,
  sendEncryptedMessage
} from "../modules/messages/messages.service.js";
import {
  listGroupEpochs,
  listGroupMessages,
  sendGroupMessage,
  type DeviceTarget
} from "../modules/groups/groups.service.js";
import {
  acceptCall,
  authorizeSignalingRelay,
  cancelCall,
  clearAllCallTimers,
  createCall,
  endCall,
  markCallRinging,
  rejectCall,
  setCallTimeoutCallback
} from "../modules/calls/calls.service.js";
import { callReplayGuard } from "../modules/calls/callReplayGuard.js";
import { attachRedisAdapter, type RedisAdapterHandle } from "./redisAdapter.js";

export interface SocketAuthData {
  userId: string;
  deviceDocId: string;
  deviceId: string;
  sessionId: string;
}

export interface SocketServerOptions {
  messageRateLimit?: { maxEvents: number; windowMs: number };
  typingRateLimit?: { maxEvents: number; windowMs: number };
  receiptRateLimit?: { maxEvents: number; windowMs: number };
  callRateLimit?: { maxEvents: number; windowMs: number };
  enableRedisAdapter?: boolean;
  redisUrl?: string;
}

let ioInstance: Server | null = null;
let redisHandle: RedisAdapterHandle | null = null;

function extractHandshakeToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim().replace(/^Bearer\s+/i, "");
  }

  const header = socket.handshake.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim();
  }

  return null;
}

async function assertDeviceAndSessionActive(auth: SocketAuthData): Promise<void> {
  const [user, device, session] = await Promise.all([
    UserModel.findById(auth.userId).select("_id status").lean(),
    DeviceModel.findOne({ _id: auth.deviceDocId, userId: auth.userId })
      .select("_id revoked")
      .lean(),
    SessionModel.findOne({ _id: auth.sessionId, userId: auth.userId, revokedAt: null })
      .select("_id expiresAt")
      .lean()
  ]);

  if (!user || user.status !== "active") {
    throw new AppError(401, "UNAUTHORIZED", "Account unavailable");
  }

  if (!device || device.revoked) {
    throw new AppError(401, "DEVICE_REVOKED", "Device has been revoked");
  }

  if (!session || session.expiresAt.getTime() <= Date.now()) {
    throw new AppError(401, "SESSION_REVOKED", "Session expired or revoked");
  }
}

function toAckError(err: unknown): SocketAck<never> {
  if (err instanceof AppError) {
    return {
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {})
      }
    };
  }
  return {
    ok: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred"
    }
  };
}

function replyAck<T>(ack: unknown, payload: SocketAck<T>): void {
  if (typeof ack === "function") {
    ack(payload);
  }
}

export async function initSocketServer(
  httpServer: HttpServer,
  options: SocketServerOptions = {}
): Promise<Server> {
  const io = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      methods: ["GET", "POST"]
    }
  });

  const useRedis = options.enableRedisAdapter ?? env.SOCKET_REDIS_ENABLED;
  const redisUrl = options.redisUrl ?? env.REDIS_URL;
  if (useRedis && redisUrl) {
    redisHandle = await attachRedisAdapter(io, redisUrl);
  }

  const messageLimiter = new SlidingWindowRateLimiter(
    options.messageRateLimit ?? { maxEvents: 60, windowMs: 60_000 }
  );
  const typingLimiter = new SlidingWindowRateLimiter(
    options.typingRateLimit ?? { maxEvents: 30, windowMs: 10_000 }
  );
  const receiptLimiter = new SlidingWindowRateLimiter(
    options.receiptRateLimit ?? { maxEvents: 120, windowMs: 60_000 }
  );
  const callLimiter = new SlidingWindowRateLimiter(
    options.callRateLimit ?? { maxEvents: 240, windowMs: 60_000 }
  );

  setCallTimeoutCallback(({ call, targets }) => {
    emitCallEventToDevices(targets, SOCKET_EVENTS.CALL_TIMEOUT, {
      callId: call.id,
      conversationId: call.conversationId,
      fromUserId: call.callerId,
      fromDeviceId: call.callerDeviceId,
      signalId: `timeout:${call.id}`,
      signalSeq: 1,
      sentAt: new Date().toISOString(),
      call,
      reason: "timeout"
    });
  });

  io.use(async (socket, next) => {
    try {
      const token = extractHandshakeToken(socket);
      if (!token) {
        next(new Error("UNAUTHORIZED: Missing access token"));
        return;
      }

      const payload = verifyAccessToken(token);
      const authData: SocketAuthData = {
        userId: payload.sub,
        deviceDocId: payload.did,
        deviceId: payload.deviceId,
        sessionId: payload.sid
      };

      await assertDeviceAndSessionActive(authData);

      socket.data.auth = authData;
      next();
    } catch (err) {
      if (err instanceof AppError) {
        next(new Error(`${err.code}: ${err.message}`));
        return;
      }
      next(new Error("UNAUTHORIZED: Invalid access token"));
    }
  });

  io.on("connection", (socket) => {
    const auth = socket.data.auth as SocketAuthData;
    const rateKey = `${auth.userId}:${auth.deviceId}`;

    // Multi-device user room + exact device room for immediate revocation disconnect
    void socket.join(`user:${auth.userId}`);
    void socket.join(`device:${auth.userId}:${auth.deviceId}`);

    socket.on(SOCKET_EVENTS.MESSAGE_SEND, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!messageLimiter.allow(rateKey)) {
          replyAck(ack, {
            ok: false,
            error: { code: "RATE_LIMITED", message: "Too many messages sent, please slow down" }
          });
          return;
        }

        await assertDeviceAndSessionActive(auth);

        const parsed = sendMessageSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid message envelope",
              details: parsed.error.flatten().fieldErrors
            }
          });
          return;
        }

        const result = await sendEncryptedMessage(auth.userId, auth.deviceId, parsed.data);

        if (!result.duplicate) {
          emitNewMessage(result.participantIds, result.message);
        }

        replyAck<SendMessageResponse>(ack, {
          ok: true,
          data: {
            message: result.message,
            duplicate: result.duplicate
          }
        });
      } catch (err) {
        if (err instanceof AppError && err.code === "DEVICE_REVOKED") {
          socket.disconnect(true);
        }
        replyAck(ack, toAckError(err));
      }
    });

    const handleReceipt = async (
      status: "delivered" | "read",
      rawPayload: unknown,
      ack?: unknown
    ) => {
      try {
        if (!receiptLimiter.allow(rateKey)) {
          replyAck(ack, {
            ok: false,
            error: { code: "RATE_LIMITED", message: "Too many receipt updates, please slow down" }
          });
          return;
        }

        await assertDeviceAndSessionActive(auth);

        const parsed = socketReceiptSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid receipt payload",
              details: parsed.error.flatten().fieldErrors
            }
          });
          return;
        }

        const result = await recordMessageReceipt(
          auth.userId,
          auth.deviceId,
          parsed.data.messageId,
          status
        );

        if (result.changed) {
          emitReceiptUpdate(result.senderId, result.receipt);
        }

        replyAck<MessageReceiptDTO>(ack, { ok: true, data: result.receipt });
      } catch (err) {
        if (err instanceof AppError && err.code === "DEVICE_REVOKED") {
          socket.disconnect(true);
        }
        replyAck(ack, toAckError(err));
      }
    };

    socket.on(SOCKET_EVENTS.MESSAGE_DELIVERED, (rawPayload: unknown, ack?: unknown) => {
      void handleReceipt("delivered", rawPayload, ack);
    });

    socket.on(SOCKET_EVENTS.MESSAGE_READ, (rawPayload: unknown, ack?: unknown) => {
      void handleReceipt("read", rawPayload, ack);
    });

    const handleTyping = async (
      eventName: typeof SOCKET_EVENTS.TYPING_START | typeof SOCKET_EVENTS.TYPING_STOP,
      rawPayload: unknown,
      ack?: unknown
    ) => {
      try {
        if (!typingLimiter.allow(rateKey)) {
          replyAck(ack, {
            ok: false,
            error: { code: "RATE_LIMITED", message: "Too many typing events" }
          });
          return;
        }

        const parsed = typingEventSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid typing payload",
              details: parsed.error.flatten().fieldErrors
            }
          });
          return;
        }

        const conversation = await ensureConversationMembership(
          parsed.data.conversationId,
          auth.userId
        );

        const typingPayload: TypingEventPayload = {
          conversationId: parsed.data.conversationId,
          userId: auth.userId,
          deviceId: auth.deviceId
        };

        const senderPrivacy = await getOrCreatePrivacySettings(auth.userId);
        if (!senderPrivacy.typingIndicatorsEnabled) {
          replyAck(ack, { ok: true, data: typingPayload });
          return;
        }

        for (const participantId of conversation.participants) {
          const targetId = participantId.toString();
          if (targetId === auth.userId) {
            continue;
          }
          if (conversation.type === "private" && (await isBlockedEitherWay(auth.userId, targetId))) {
            continue;
          }
          io.to(`user:${targetId}`).emit(eventName, typingPayload);
        }

        replyAck(ack, { ok: true, data: typingPayload });
      } catch (err) {
        replyAck(ack, toAckError(err));
      }
    };

    socket.on(SOCKET_EVENTS.TYPING_START, (rawPayload: unknown, ack?: unknown) => {
      void handleTyping(SOCKET_EVENTS.TYPING_START, rawPayload, ack);
    });

    socket.on(SOCKET_EVENTS.TYPING_STOP, (rawPayload: unknown, ack?: unknown) => {
      void handleTyping(SOCKET_EVENTS.TYPING_STOP, rawPayload, ack);
    });

    socket.on(SOCKET_EVENTS.SYNC_MISSED, async (rawPayload: unknown, ack?: unknown) => {
      try {
        await assertDeviceAndSessionActive(auth);

        const parsed = syncMissedSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid sync query",
              details: parsed.error.flatten().fieldErrors
            }
          });
          return;
        }

        const missed = await listConversationMessages(auth.userId, parsed.data.conversationId, {
          afterSeq: parsed.data.afterSeq,
          limit: parsed.data.limit
        });

        replyAck<PaginatedMessagesResponse>(ack, { ok: true, data: missed });
      } catch (err) {
        if (err instanceof AppError && err.code === "DEVICE_REVOKED") {
          socket.disconnect(true);
        }
        replyAck(ack, toAckError(err));
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_MESSAGE_SEND, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!messageLimiter.allow(rateKey)) {
          replyAck(ack, {
            ok: false,
            error: { code: "RATE_LIMITED", message: "Too many messages sent, please slow down" }
          });
          return;
        }

        await assertDeviceAndSessionActive(auth);

        const parsed = groupSocketMessageSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid encrypted group message envelope",
              details: parsed.error.flatten().fieldErrors
            }
          });
          return;
        }

        const { groupId, ...msgInput } = parsed.data;
        const result = await sendGroupMessage(groupId, auth.userId, auth.deviceId, msgInput);

        if (!result.duplicate) {
          emitGroupMessage(result.activeTargets, result.message);
        }

        replyAck<SendGroupMessageResponse>(ack, {
          ok: true,
          data: {
            message: result.message,
            duplicate: result.duplicate
          }
        });
      } catch (err) {
        if (err instanceof AppError && err.code === "DEVICE_REVOKED") {
          socket.disconnect(true);
        }
        replyAck(ack, toAckError(err));
      }
    });

    socket.on(SOCKET_EVENTS.GROUP_SYNC, async (rawPayload: unknown, ack?: unknown) => {
      try {
        await assertDeviceAndSessionActive(auth);

        const parsed = groupSyncSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid group sync payload",
              details: parsed.error.flatten().fieldErrors
            }
          });
          return;
        }

        const [epochSync, msgSync] = await Promise.all([
          listGroupEpochs(parsed.data.groupId, auth.userId, auth.deviceId, parsed.data.afterEpoch),
          listGroupMessages(parsed.data.groupId, auth.userId, auth.deviceId, {
            afterSeq: parsed.data.afterSeq,
            limit: parsed.data.limit
          })
        ]);

        replyAck<{
          epochs: GroupEpochDTO[];
          currentEpoch: number;
          messages: PaginatedGroupMessagesResponse;
        }>(ack, {
          ok: true,
          data: {
            epochs: epochSync.epochs,
            currentEpoch: epochSync.currentEpoch,
            messages: msgSync
          }
        });
      } catch (err) {
        if (err instanceof AppError && err.code === "DEVICE_REVOKED") {
          socket.disconnect(true);
        }
        replyAck(ack, toAckError(err));
      }
    });

    // --- Phase 09: WebRTC 1:1 Audio / Video Call Signaling ---

    const runCallGuard = async (ack?: unknown): Promise<boolean> => {
      if (!callLimiter.allow(rateKey)) {
        replyAck(ack, {
          ok: false,
          error: { code: "RATE_LIMITED", message: "Too many call signaling events, please slow down" }
        });
        return false;
      }
      await assertDeviceAndSessionActive(auth);
      return true;
    };

    const handleCallError = (err: unknown, ack?: unknown) => {
      if (err instanceof AppError && err.code === "DEVICE_REVOKED") {
        socket.disconnect(true);
      }
      replyAck(ack, toAckError(err));
    };

    socket.on(SOCKET_EVENTS.CALL_INVITE, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callInviteSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call invite payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        callReplayGuard.verifyAndRecord({
          scopeKey: `invite:${auth.userId}:${auth.deviceId}:${parsed.data.clientCallId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        const result = await createCall(auth.userId, auth.deviceId, {
          conversationId: parsed.data.conversationId,
          type: parsed.data.type,
          clientCallId: parsed.data.clientCallId,
          dtlsFingerprint: parsed.data.dtlsFingerprint
        });

        const eventPayload: CallSignalEventDTO = {
          callId: result.call.id,
          conversationId: result.call.conversationId,
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          call: result.call
        };

        if (!result.duplicate) {
          if (result.busy) {
            emitCallEventToDevices(
              [{ userId: auth.userId, deviceId: auth.deviceId }],
              SOCKET_EVENTS.CALL_BUSY,
              { ...eventPayload, reason: "busy" }
            );
          } else {
            emitCallEventToDevices(result.calleeDeviceTargets, SOCKET_EVENTS.CALL_INVITE, eventPayload);
          }
        }

        replyAck(ack, { ok: true, data: { call: result.call, duplicate: result.duplicate, busy: result.busy } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_RINGING, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callRingingSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call ringing payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        const result = await markCallRinging(parsed.data.callId, auth.userId, auth.deviceId);
        const eventPayload: CallSignalEventDTO = {
          callId: result.call.id,
          conversationId: result.call.conversationId,
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          call: result.call
        };
        emitCallEventToDevices([result.callerTarget], SOCKET_EVENTS.CALL_RINGING, eventPayload);
        replyAck(ack, { ok: true, data: { call: result.call } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_ACCEPT, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callAcceptSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call accept payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        const result = await acceptCall(
          parsed.data.callId,
          auth.userId,
          auth.deviceId,
          parsed.data.dtlsFingerprint
        );
        const eventPayload: CallSignalEventDTO = {
          callId: result.call.id,
          conversationId: result.call.conversationId,
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          call: result.call
        };
        emitCallEventToDevices([result.callerTarget], SOCKET_EVENTS.CALL_ACCEPT, eventPayload);
        if (result.otherCalleeTargets.length > 0) {
          emitCallEventToDevices(result.otherCalleeTargets, SOCKET_EVENTS.CALL_END, {
            ...eventPayload,
            reason: "answered_elsewhere"
          });
        }
        replyAck(ack, { ok: true, data: { call: result.call } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_REJECT, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callRejectSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call reject payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        const result = await rejectCall(parsed.data.callId, auth.userId, auth.deviceId, parsed.data.reason);
        const eventName = parsed.data.reason === "busy" ? SOCKET_EVENTS.CALL_BUSY : SOCKET_EVENTS.CALL_REJECT;
        emitCallEventToDevices(result.targets, eventName, {
          callId: result.call.id,
          conversationId: result.call.conversationId,
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          call: result.call,
          reason: parsed.data.reason
        });
        replyAck(ack, { ok: true, data: { call: result.call } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_BUSY, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callBusySocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call busy payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        const result = await rejectCall(parsed.data.callId, auth.userId, auth.deviceId, "busy");
        emitCallEventToDevices(result.targets, SOCKET_EVENTS.CALL_BUSY, {
          callId: result.call.id,
          conversationId: result.call.conversationId,
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          call: result.call,
          reason: "busy"
        });
        replyAck(ack, { ok: true, data: { call: result.call } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_CANCEL, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callCancelSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call cancel payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        const result = await cancelCall(parsed.data.callId, auth.userId, auth.deviceId);
        emitCallEventToDevices(result.targets, SOCKET_EVENTS.CALL_CANCEL, {
          callId: result.call.id,
          conversationId: result.call.conversationId,
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          call: result.call,
          reason: "canceled"
        });
        replyAck(ack, { ok: true, data: { call: result.call } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_OFFER, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callOfferSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call offer SDP payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        const { call, peerTargets } = await authorizeSignalingRelay(
          parsed.data.callId,
          auth.userId,
          auth.deviceId
        );
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        emitCallEventToDevices(peerTargets, SOCKET_EVENTS.CALL_OFFER, {
          callId: call._id.toString(),
          conversationId: call.conversationId.toString(),
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          sdp: parsed.data.sdp,
          iceRestart: parsed.data.iceRestart,
          identityEnvelopeCiphertext: parsed.data.identityEnvelopeCiphertext,
          identityEnvelopeProtocolVersion: parsed.data.identityEnvelopeProtocolVersion
        });
        replyAck(ack, { ok: true, data: { relayed: true } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_ANSWER, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callAnswerSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call answer SDP payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        const { call, peerTargets } = await authorizeSignalingRelay(
          parsed.data.callId,
          auth.userId,
          auth.deviceId
        );
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        emitCallEventToDevices(peerTargets, SOCKET_EVENTS.CALL_ANSWER, {
          callId: call._id.toString(),
          conversationId: call.conversationId.toString(),
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          sdp: parsed.data.sdp,
          identityEnvelopeCiphertext: parsed.data.identityEnvelopeCiphertext,
          identityEnvelopeProtocolVersion: parsed.data.identityEnvelopeProtocolVersion
        });
        replyAck(ack, { ok: true, data: { relayed: true } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_ICE, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callIceSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid ICE candidate payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        const { call, peerTargets } = await authorizeSignalingRelay(
          parsed.data.callId,
          auth.userId,
          auth.deviceId
        );
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        emitCallEventToDevices(peerTargets, SOCKET_EVENTS.CALL_ICE, {
          callId: call._id.toString(),
          conversationId: call.conversationId.toString(),
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          candidate: parsed.data.candidate
        });
        replyAck(ack, { ok: true, data: { relayed: true } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on(SOCKET_EVENTS.CALL_END, async (rawPayload: unknown, ack?: unknown) => {
      try {
        if (!(await runCallGuard(ack))) return;
        const parsed = callEndSocketSchema.safeParse(rawPayload);
        if (!parsed.success) {
          replyAck(ack, {
            ok: false,
            error: { code: "VALIDATION_ERROR", message: "Invalid call end payload", details: parsed.error.flatten().fieldErrors }
          });
          return;
        }
        callReplayGuard.verifyAndRecord({
          scopeKey: `${parsed.data.callId}:${auth.userId}:${auth.deviceId}`,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt
        });

        const result = await endCall(parsed.data.callId, auth.userId, auth.deviceId, parsed.data.reason);
        emitCallEventToDevices(result.targets, SOCKET_EVENTS.CALL_END, {
          callId: result.call.id,
          conversationId: result.call.conversationId,
          fromUserId: auth.userId,
          fromDeviceId: auth.deviceId,
          signalId: parsed.data.signalId,
          signalSeq: parsed.data.signalSeq,
          sentAt: parsed.data.sentAt,
          call: result.call,
          reason: parsed.data.reason
        });
        replyAck(ack, { ok: true, data: { call: result.call } });
      } catch (err) {
        handleCallError(err, ack);
      }
    });

    socket.on("disconnect", () => {
      // Presence broadcasting via Redis will be expanded in later phases.
    });
  });

  ioInstance = io;
  return io;
}

export function emitNewMessage(participantIds: string[], message: EncryptedMessageDTO): void {
  if (!ioInstance) {
    return;
  }
  const uniqueUsers = Array.from(new Set(participantIds));
  for (const userId of uniqueUsers) {
    ioInstance.to(`user:${userId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
  }
}

export function emitReceiptUpdate(senderId: string, receipt: MessageReceiptDTO): void {
  if (!ioInstance) {
    return;
  }
  const eventName =
    receipt.status === "read" ? SOCKET_EVENTS.MESSAGE_READ : SOCKET_EVENTS.MESSAGE_DELIVERED;
  const targets = Array.from(new Set([senderId, receipt.recipientUserId]));
  for (const userId of targets) {
    ioInstance.to(`user:${userId}`).emit(eventName, receipt);
  }
}

function emitToDevices(targets: DeviceTarget[], event: string, payload: unknown): void {
  if (!ioInstance) {
    return;
  }
  const seen = new Set<string>();
  for (const target of targets) {
    const room = `device:${target.userId}:${target.deviceId}`;
    if (seen.has(room)) continue;
    seen.add(room);
    ioInstance.to(room).emit(event, payload);
  }
}

export function emitGroupMessage(targets: DeviceTarget[], message: GroupMessageDTO): void {
  emitToDevices(targets, SOCKET_EVENTS.GROUP_MESSAGE_NEW, message);
}

export function emitGroupCommit(targets: DeviceTarget[], epoch: GroupEpochDTO): void {
  emitToDevices(targets, SOCKET_EVENTS.GROUP_COMMIT_NEW, epoch);
}

export function emitGroupWelcome(welcome: GroupWelcomeDTO): void {
  emitToDevices(
    [{ userId: welcome.recipientUserId, deviceId: welcome.recipientDeviceId }],
    SOCKET_EVENTS.GROUP_WELCOME_NEW,
    welcome
  );
}

export function emitGroupEvent(targets: DeviceTarget[], event: GroupEventDTO): void {
  emitToDevices(targets, SOCKET_EVENTS.GROUP_EVENT_NEW, event);
}

export function emitCallEventToDevices(
  targets: DeviceTarget[],
  event: string,
  payload: CallSignalEventDTO
): void {
  emitToDevices(targets, event, payload);
}

export function emitPrivacySettingsUpdated(userId: string, settings: PrivacySettingsDTO): void {
  if (!ioInstance) {
    return;
  }
  ioInstance.to(`user:${userId}`).emit(SOCKET_EVENTS.PRIVACY_SETTINGS_UPDATED, settings);
}

export function emitSecurityEventToUser(userId: string, event: DeviceSecurityEventDTO): void {
  if (!ioInstance) {
    return;
  }
  ioInstance.to(`user:${userId}`).emit(SOCKET_EVENTS.SECURITY_EVENT_NEW, event);
}

export function emitSignalSessionReset(
  peerUserIds: string[],
  payload: { userId: string; revokedDeviceId: string; reason: string; occurredAt: string }
): void {
  if (!ioInstance) {
    return;
  }
  for (const peerId of Array.from(new Set(peerUserIds))) {
    ioInstance.to(`user:${peerId}`).emit(SOCKET_EVENTS.SIGNAL_SESSION_RESET, payload);
  }
}

export function disconnectDeviceSockets(userId: string, deviceId: string): void {
  if (!ioInstance) {
    return;
  }
  ioInstance.in(`device:${userId}:${deviceId}`).disconnectSockets(true);
}

export async function closeSocketServer(): Promise<void> {
  clearAllCallTimers();
  setCallTimeoutCallback(null);
  if (ioInstance) {
    await new Promise<void>((resolve) => {
      ioInstance?.close(() => resolve());
    });
    ioInstance = null;
  }
  if (redisHandle) {
    await redisHandle.close();
    redisHandle = null;
  }
}

export function getSocketServer(): Server | null {
  return ioInstance;
}
