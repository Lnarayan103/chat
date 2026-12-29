import {
  type CallEndReason,
  type CallHistoryQueryInput,
  type CallRecordDTO,
  type CreateCallInput,
  type PaginatedCallHistoryResponse
} from "@narayan-chat/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/errors.js";
import { assertValidObjectId, ensureConversationMembership } from "../conversations/conversations.service.js";
import { DeviceModel } from "../devices/device.model.js";
import { isBlockedEitherWay } from "../privacy/privacy.service.js";
import { UserModel } from "../users/user.model.js";
import { CallModel, toCallRecordDTO, type CallDocument } from "./call.model.js";
import { callReplayGuard } from "./callReplayGuard.js";

export interface CallTargetDevice {
  userId: string;
  deviceId: string;
}

export interface CallTimeoutCallback {
  (event: {
    call: CallRecordDTO;
    targets: CallTargetDevice[];
  }): void;
}

const ringTimers = new Map<string, NodeJS.Timeout>();
let timeoutCallback: CallTimeoutCallback | null = null;

export function setCallTimeoutCallback(cb: CallTimeoutCallback | null): void {
  timeoutCallback = cb;
}

function clearRingTimer(callId: string): void {
  const timer = ringTimers.get(callId);
  if (timer) {
    clearTimeout(timer);
    ringTimers.delete(callId);
  }
}

export function clearAllCallTimers(): void {
  for (const timer of ringTimers.values()) {
    clearTimeout(timer);
  }
  ringTimers.clear();
}

function scheduleRingTimer(callId: string, timeoutMs: number): void {
  clearRingTimer(callId);
  const timer = setTimeout(() => {
    ringTimers.delete(callId);
    void handleCallTimeout(callId);
  }, Math.max(100, timeoutMs));
  // Never keep process alive solely for pending test/dev ring timers
  if (typeof timer.unref === "function") {
    timer.unref();
  }
  ringTimers.set(callId, timer);
}

async function getActiveDeviceIds(userId: string): Promise<string[]> {
  const devices = await DeviceModel.find({ userId, revoked: false })
    .select("deviceId")
    .lean();
  return devices.map((d) => d.deviceId);
}

function computeDurationSeconds(acceptedAt: Date | null | undefined, endedAt: Date): number {
  if (!acceptedAt) return 0;
  return Math.max(0, Math.floor((endedAt.getTime() - acceptedAt.getTime()) / 1000));
}

export async function createCall(
  callerId: string,
  callerDeviceId: string,
  input: CreateCallInput
): Promise<{
  call: CallRecordDTO;
  duplicate: boolean;
  busy: boolean;
  calleeDeviceTargets: CallTargetDevice[];
}> {
  const conversation = await ensureConversationMembership(input.conversationId, callerId);
  if (conversation.type !== "private") {
    throw new AppError(
      400,
      "UNSUPPORTED_CONVERSATION_TYPE",
      "Phase 09 supports one-to-one calls in private conversations only"
    );
  }

  const calleeIdObj = conversation.participants.find((p) => p.toString() !== callerId);
  if (!calleeIdObj) {
    throw new AppError(400, "INVALID_PARTICIPANT", "Cannot place a call without a peer participant");
  }
  const calleeId = calleeIdObj.toString();

  if (await isBlockedEitherWay(callerId, calleeId)) {
    throw new AppError(403, "USER_BLOCKED", "Calling is blocked between these users");
  }

  // Idempotent invite retry handling
  const existing = await CallModel.findOne({
    callerId,
    callerDeviceId,
    clientCallId: input.clientCallId
  });
  if (existing) {
    const calleeDeviceIds = await getActiveDeviceIds(calleeId);
    return {
      call: toCallRecordDTO(existing),
      duplicate: true,
      busy: existing.status === "busy",
      calleeDeviceTargets: calleeDeviceIds.map((deviceId) => ({ userId: calleeId, deviceId }))
    };
  }

  const callee = await UserModel.findOne({ _id: calleeId, status: "active" })
    .select("_id")
    .lean();
  if (!callee) {
    throw new AppError(404, "USER_NOT_FOUND", "Callee account is unavailable");
  }

  const now = new Date();
  const ringTimeoutMs = env.CALL_RING_TIMEOUT_SECONDS * 1000;
  const ringExpiresAt = new Date(now.getTime() + ringTimeoutMs);

  // Check simultaneous / busy state: either party in an active accepted call,
  // or callee already handling another incoming ringing call.
  const activeConflict = await CallModel.findOne({
    $or: [
      { status: "accepted", callerId },
      { status: "accepted", calleeId: callerId },
      { status: "accepted", callerId: calleeId },
      { status: "accepted", calleeId },
      { status: "ringing", calleeId, ringExpiresAt: { $gt: now } }
    ]
  })
    .select("_id status")
    .lean();

  if (activeConflict) {
    const busyCall = await CallModel.create({
      conversationId: input.conversationId,
      clientCallId: input.clientCallId,
      callerId,
      callerDeviceId,
      calleeId,
      calleeDeviceId: null,
      type: input.type,
      status: "busy",
      startedAt: now,
      ringExpiresAt: now,
      endedAt: now,
      durationSeconds: 0,
      endReason: "busy",
      missed: true,
      endedByUserId: calleeId,
      callerDtlsFingerprint: input.dtlsFingerprint?.toUpperCase() ?? null
    });

    const calleeDeviceIds = await getActiveDeviceIds(calleeId);
    return {
      call: toCallRecordDTO(busyCall),
      duplicate: false,
      busy: true,
      calleeDeviceTargets: calleeDeviceIds.map((deviceId) => ({ userId: calleeId, deviceId }))
    };
  }

  const call = await CallModel.create({
    conversationId: input.conversationId,
    clientCallId: input.clientCallId,
    callerId,
    callerDeviceId,
    calleeId,
    calleeDeviceId: null,
    type: input.type,
    status: "ringing",
    startedAt: now,
    ringExpiresAt,
    acceptedAt: null,
    endedAt: null,
    durationSeconds: 0,
    endReason: null,
    missed: false,
    callerDtlsFingerprint: input.dtlsFingerprint?.toUpperCase() ?? null
  });

  scheduleRingTimer(call._id.toString(), ringTimeoutMs);

  const calleeDeviceIds = await getActiveDeviceIds(calleeId);
  return {
    call: toCallRecordDTO(call),
    duplicate: false,
    busy: false,
    calleeDeviceTargets: calleeDeviceIds.map((deviceId) => ({ userId: calleeId, deviceId }))
  };
}

export async function getCallById(callId: string, userId: string): Promise<CallRecordDTO> {
  assertValidObjectId(callId, "callId");
  const call = await CallModel.findById(callId);
  if (!call) {
    throw new AppError(404, "CALL_NOT_FOUND", "Call not found");
  }
  if (call.callerId.toString() !== userId && call.calleeId.toString() !== userId) {
    throw new AppError(403, "FORBIDDEN", "You are not a participant of this call");
  }
  return toCallRecordDTO(call);
}

export async function markCallRinging(
  callId: string,
  userId: string,
  deviceId: string
): Promise<{ call: CallRecordDTO; callerTarget: CallTargetDevice }> {
  assertValidObjectId(callId, "callId");
  const call = await CallModel.findById(callId);
  if (!call) {
    throw new AppError(404, "CALL_NOT_FOUND", "Call not found");
  }
  if (call.calleeId.toString() !== userId) {
    throw new AppError(403, "FORBIDDEN", "Only the callee can acknowledge ringing");
  }
  if (call.status !== "ringing") {
    throw new AppError(409, "CALL_NOT_RINGING", `Call is no longer ringing (status: ${call.status})`);
  }
  return {
    call: toCallRecordDTO(call),
    callerTarget: { userId: call.callerId.toString(), deviceId: call.callerDeviceId }
  };
}

export async function acceptCall(
  callId: string,
  userId: string,
  deviceId: string,
  dtlsFingerprint?: string
): Promise<{
  call: CallRecordDTO;
  callerTarget: CallTargetDevice;
  otherCalleeTargets: CallTargetDevice[];
}> {
  assertValidObjectId(callId, "callId");

  const now = new Date();
  const existing = await CallModel.findById(callId);
  if (!existing) {
    throw new AppError(404, "CALL_NOT_FOUND", "Call not found");
  }
  if (existing.calleeId.toString() !== userId) {
    throw new AppError(403, "FORBIDDEN", "Only the callee can accept this call");
  }
  if (existing.status === "ringing" && existing.ringExpiresAt.getTime() <= now.getTime()) {
    await handleCallTimeout(callId);
    throw new AppError(409, "CALL_TIMEOUT", "Call ring window has expired");
  }

  // Atomic CAS prevents race condition when two callee devices answer simultaneously
  const updated = await CallModel.findOneAndUpdate(
    { _id: callId, calleeId: userId, status: "ringing", ringExpiresAt: { $gt: now } },
    {
      $set: {
        status: "accepted",
        calleeDeviceId: deviceId,
        acceptedAt: now,
        ...(dtlsFingerprint ? { calleeDtlsFingerprint: dtlsFingerprint.toUpperCase() } : {})
      }
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError(
      409,
      "CALL_ALREADY_ANSWERED",
      "Call has already been answered, rejected, canceled, or timed out"
    );
  }

  clearRingTimer(callId);

  const calleeDeviceIds = await getActiveDeviceIds(userId);
  const otherCalleeTargets = calleeDeviceIds
    .filter((id) => id !== deviceId)
    .map((id) => ({ userId, deviceId: id }));

  return {
    call: toCallRecordDTO(updated),
    callerTarget: { userId: updated.callerId.toString(), deviceId: updated.callerDeviceId },
    otherCalleeTargets
  };
}

export async function rejectCall(
  callId: string,
  userId: string,
  deviceId: string,
  reason: "rejected" | "busy" = "rejected"
): Promise<{
  call: CallRecordDTO;
  targets: CallTargetDevice[];
}> {
  assertValidObjectId(callId, "callId");
  const existing = await CallModel.findById(callId);
  if (!existing) {
    throw new AppError(404, "CALL_NOT_FOUND", "Call not found");
  }
  if (existing.calleeId.toString() !== userId) {
    throw new AppError(403, "FORBIDDEN", "Only the callee can reject this call");
  }

  const now = new Date();
  const updated = await CallModel.findOneAndUpdate(
    { _id: callId, calleeId: userId, status: "ringing" },
    {
      $set: {
        status: reason === "busy" ? "busy" : "rejected",
        endedAt: now,
        durationSeconds: 0,
        endReason: reason,
        missed: reason === "busy",
        endedByUserId: userId,
        endedByDeviceId: deviceId
      }
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError(409, "CALL_NOT_RINGING", "Call is no longer ringing");
  }

  clearRingTimer(callId);
  callReplayGuard.clearScopePrefix(`${callId}:`);

  const calleeDeviceIds = await getActiveDeviceIds(userId);
  const targets: CallTargetDevice[] = [
    { userId: updated.callerId.toString(), deviceId: updated.callerDeviceId },
    ...calleeDeviceIds.filter((d) => d !== deviceId).map((d) => ({ userId, deviceId: d }))
  ];

  return { call: toCallRecordDTO(updated), targets };
}

export async function cancelCall(
  callId: string,
  userId: string,
  deviceId: string
): Promise<{
  call: CallRecordDTO;
  targets: CallTargetDevice[];
}> {
  assertValidObjectId(callId, "callId");
  const existing = await CallModel.findById(callId);
  if (!existing) {
    throw new AppError(404, "CALL_NOT_FOUND", "Call not found");
  }
  if (existing.callerId.toString() !== userId || existing.callerDeviceId !== deviceId) {
    throw new AppError(403, "FORBIDDEN", "Only the calling device can cancel this call");
  }

  const now = new Date();
  const updated = await CallModel.findOneAndUpdate(
    { _id: callId, callerId: userId, callerDeviceId: deviceId, status: "ringing" },
    {
      $set: {
        status: "canceled",
        endedAt: now,
        durationSeconds: 0,
        endReason: "canceled",
        missed: true,
        endedByUserId: userId,
        endedByDeviceId: deviceId
      }
    },
    { new: true }
  );

  if (!updated) {
    throw new AppError(409, "CALL_NOT_RINGING", "Call is no longer ringing");
  }

  clearRingTimer(callId);
  callReplayGuard.clearScopePrefix(`${callId}:`);

  const calleeDeviceIds = await getActiveDeviceIds(updated.calleeId.toString());
  return {
    call: toCallRecordDTO(updated),
    targets: calleeDeviceIds.map((d) => ({ userId: updated.calleeId.toString(), deviceId: d }))
  };
}

export async function endCall(
  callId: string,
  userId: string,
  deviceId: string,
  reason: CallEndReason = "hangup"
): Promise<{
  call: CallRecordDTO;
  targets: CallTargetDevice[];
}> {
  assertValidObjectId(callId, "callId");
  const call = await CallModel.findById(callId);
  if (!call) {
    throw new AppError(404, "CALL_NOT_FOUND", "Call not found");
  }

  const isCaller = call.callerId.toString() === userId;
  const isCallee = call.calleeId.toString() === userId;
  if (!isCaller && !isCallee) {
    throw new AppError(403, "FORBIDDEN", "You are not a participant of this call");
  }

  if (call.status === "accepted") {
    const allowedCaller = isCaller && call.callerDeviceId === deviceId;
    const allowedCallee = isCallee && call.calleeDeviceId === deviceId;
    if (!allowedCaller && !allowedCallee) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Only the active devices participating in this call can end it"
      );
    }
  } else if (call.status !== "ringing") {
    // Idempotent end on already terminal call
    return { call: toCallRecordDTO(call), targets: [] };
  }

  const now = new Date();
  const isRinging = call.status === "ringing";
  const nextStatus =
    isRinging && reason === "rejected"
      ? "rejected"
      : isRinging && reason === "canceled"
        ? "canceled"
        : isRinging && reason === "timeout"
          ? "missed"
          : isRinging && reason === "busy"
            ? "busy"
            : "ended";

  const durationSeconds = computeDurationSeconds(call.acceptedAt, now);
  call.status = nextStatus;
  call.endedAt = now;
  call.durationSeconds = durationSeconds;
  call.endReason = reason;
  call.missed = isRinging && (reason === "timeout" || reason === "canceled" || reason === "busy");
  call.endedByUserId = userId as unknown as CallDocument["endedByUserId"];
  call.endedByDeviceId = deviceId;
  await call.save();

  clearRingTimer(callId);
  callReplayGuard.clearScopePrefix(`${callId}:`);

  const targets: CallTargetDevice[] = [];
  if (isRinging) {
    targets.push({ userId: call.callerId.toString(), deviceId: call.callerDeviceId });
    const calleeDevices = await getActiveDeviceIds(call.calleeId.toString());
    for (const d of calleeDevices) {
      targets.push({ userId: call.calleeId.toString(), deviceId: d });
    }
  } else {
    targets.push({ userId: call.callerId.toString(), deviceId: call.callerDeviceId });
    if (call.calleeDeviceId) {
      targets.push({ userId: call.calleeId.toString(), deviceId: call.calleeDeviceId });
    }
  }

  return {
    call: toCallRecordDTO(call),
    targets: targets.filter((t) => !(t.userId === userId && t.deviceId === deviceId))
  };
}

export async function handleCallTimeout(callId: string): Promise<CallRecordDTO | null> {
  if (!callId) return null;
  clearRingTimer(callId);

  const now = new Date();
  const updated = await CallModel.findOneAndUpdate(
    { _id: callId, status: "ringing" },
    {
      $set: {
        status: "missed",
        endedAt: now,
        durationSeconds: 0,
        endReason: "timeout",
        missed: true
      }
    },
    { new: true }
  );

  if (!updated) {
    return null;
  }

  callReplayGuard.clearScopePrefix(`${callId}:`);

  const calleeDeviceIds = await getActiveDeviceIds(updated.calleeId.toString());
  const targets: CallTargetDevice[] = [
    { userId: updated.callerId.toString(), deviceId: updated.callerDeviceId },
    ...calleeDeviceIds.map((d) => ({ userId: updated.calleeId.toString(), deviceId: d }))
  ];

  const dto = toCallRecordDTO(updated);
  timeoutCallback?.({ call: dto, targets });
  return dto;
}

/**
 * Authorizes an active peer signaling relay (`call:offer`, `call:answer`, `call:ice`).
 * Strictly verifies exact caller/callee `(userId, deviceId)` pair once accepted.
 */
export async function authorizeSignalingRelay(
  callId: string,
  senderUserId: string,
  senderDeviceId: string
): Promise<{
  call: CallDocument;
  peerTargets: CallTargetDevice[];
}> {
  assertValidObjectId(callId, "callId");
  const call = await CallModel.findById(callId);
  if (!call) {
    throw new AppError(404, "CALL_NOT_FOUND", "Call not found");
  }

  if (call.status !== "accepted" && call.status !== "ringing") {
    throw new AppError(409, "CALL_ENDED", `Call is no longer active (status: ${call.status})`);
  }

  const isCallerDevice =
    call.callerId.toString() === senderUserId && call.callerDeviceId === senderDeviceId;

  if (call.status === "accepted") {
    const isCalleeDevice =
      call.calleeId.toString() === senderUserId && call.calleeDeviceId === senderDeviceId;

    if (!isCallerDevice && !isCalleeDevice) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Only the exact participating devices may exchange signaling for this call"
      );
    }

    const peerTarget: CallTargetDevice = isCallerDevice
      ? { userId: call.calleeId.toString(), deviceId: call.calleeDeviceId! }
      : { userId: call.callerId.toString(), deviceId: call.callerDeviceId };

    return { call, peerTargets: [peerTarget] };
  }

  // Ringing state: caller may send pre-offer/ice to active callee devices
  if (isCallerDevice) {
    const calleeDeviceIds = await getActiveDeviceIds(call.calleeId.toString());
    return {
      call,
      peerTargets: calleeDeviceIds.map((deviceId) => ({
        userId: call.calleeId.toString(),
        deviceId
      }))
    };
  }

  throw new AppError(
    403,
    "FORBIDDEN",
    "Callee must accept the call before sending WebRTC media signaling"
  );
}

/**
 * Terminates any active (`accepted`) or caller-owned (`ringing`) calls bound to a revoked device.
 * Called directly during DELETE /api/v1/users/me/devices/:id so peers hang up immediately.
 */
export async function terminateCallsForRevokedDevice(
  userId: string,
  deviceId: string
): Promise<Array<{ call: CallRecordDTO; targets: CallTargetDevice[] }>> {
  const activeCalls = await CallModel.find({
    $or: [
      { status: { $in: ["ringing", "accepted"] }, callerId: userId, callerDeviceId: deviceId },
      { status: "accepted", calleeId: userId, calleeDeviceId: deviceId },
      { status: "ringing", calleeId: userId }
    ]
  });

  const notifications: Array<{ call: CallRecordDTO; targets: CallTargetDevice[] }> = [];
  const now = new Date();

  for (const call of activeCalls) {
    const isCallerDevice =
      call.callerId.toString() === userId && call.callerDeviceId === deviceId;
    const isAcceptedCallee =
      call.status === "accepted" &&
      call.calleeId.toString() === userId &&
      call.calleeDeviceId === deviceId;

    if (!isCallerDevice && !isAcceptedCallee) {
      // If callee still has another non-revoked device while ringing, keep ringing!
      const remainingDevices = await getActiveDeviceIds(userId);
      if (remainingDevices.length > 0) {
        continue;
      }
    }

    const callId = call._id.toString();
    clearRingTimer(callId);
    callReplayGuard.clearScopePrefix(`${callId}:`);

    call.status = "ended";
    call.endedAt = now;
    call.durationSeconds = computeDurationSeconds(call.acceptedAt, now);
    call.endReason = "device_revoked";
    call.missed = !call.acceptedAt;
    call.endedByUserId = userId as unknown as CallDocument["endedByUserId"];
    call.endedByDeviceId = deviceId;
    await call.save();

    const targets: CallTargetDevice[] = [];
    if (!(call.callerId.toString() === userId && call.callerDeviceId === deviceId)) {
      targets.push({ userId: call.callerId.toString(), deviceId: call.callerDeviceId });
    }
    if (
      call.calleeDeviceId &&
      !(call.calleeId.toString() === userId && call.calleeDeviceId === deviceId)
    ) {
      targets.push({ userId: call.calleeId.toString(), deviceId: call.calleeDeviceId });
    } else if (!call.calleeDeviceId && call.calleeId.toString() !== userId) {
      const calleeDevices = await getActiveDeviceIds(call.calleeId.toString());
      for (const d of calleeDevices) {
        targets.push({ userId: call.calleeId.toString(), deviceId: d });
      }
    }

    notifications.push({ call: toCallRecordDTO(call), targets });
  }

  return notifications;
}

export async function listCallHistory(
  userId: string,
  query: CallHistoryQueryInput
): Promise<PaginatedCallHistoryResponse> {
  const filter: Record<string, unknown> = {
    $or: [{ callerId: userId }, { calleeId: userId }]
  };

  if (query.cursor) {
    filter.startedAt = { $lt: new Date(query.cursor) };
  }

  const docs = await CallModel.find(filter)
    .sort({ startedAt: -1 })
    .limit(query.limit + 1);

  const hasMore = docs.length > query.limit;
  const page = hasMore ? docs.slice(0, query.limit) : docs;
  const nextCursor = hasMore ? (page[page.length - 1]?.startedAt.toISOString() ?? null) : null;

  return {
    calls: page.map(toCallRecordDTO),
    nextCursor,
    hasMore
  };
}
