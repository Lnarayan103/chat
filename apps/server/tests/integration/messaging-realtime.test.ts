import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { io as createSocketClient, type Socket as ClientSocket } from "socket.io-client";
import {
  SOCKET_EVENTS,
  type AuthSessionResponse,
  type ConversationDTO,
  type EncryptedMessageDTO,
  type MessageReceiptDTO,
  type PaginatedMessagesResponse,
  type SendMessageResponse,
  type SocketAck,
  type TypingEventPayload
} from "@narayan-chat/shared";

// Configure required test env BEFORE importing server modules
process.env.NODE_ENV = "test";
process.env.PORT = "5001";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.SOCKET_REDIS_ENABLED = "false";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { closeSocketServer, initSocketServer } = await import("../../src/sockets/index.js");
const { MessageModel } = await import("../../src/modules/messages/message.model.js");

let httpServer: HttpServer;
let baseUrl = "";
let apiUrl = "";

const socketsToClose: ClientSocket[] = [];

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  token?: string
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined)
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${apiUrl}${path}`, { ...init, headers });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as T
  };
}

async function registerTestUser(username: string, deviceId: string, deviceName: string) {
  const res = await apiRequest<AuthSessionResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      username,
      displayName: username,
      password: "StrongTestPassword123!",
      device: { deviceId, deviceName }
    })
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

async function loginAdditionalDevice(username: string, deviceId: string, deviceName: string) {
  const res = await apiRequest<AuthSessionResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      username,
      password: "StrongTestPassword123!",
      device: { deviceId, deviceName }
    })
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

async function connectSocket(token: string): Promise<ClientSocket> {
  const socket = createSocketClient(baseUrl, {
    auth: { token },
    transports: ["websocket"],
    reconnection: false,
    timeout: 5000
  });
  socketsToClose.push(socket);

  await new Promise<void>((resolve, reject) => {
    const onConnect = () => {
      socket.off("connect_error", onError);
      resolve();
    };
    const onError = (err: Error) => {
      socket.off("connect", onConnect);
      reject(err);
    };
    socket.once("connect", onConnect);
    socket.once("connect_error", onError);
  });

  return socket;
}

function emitWithAck<T>(socket: ClientSocket, event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack: SocketAck<T>) => resolve(ack));
  });
}

function waitForEvent<T>(socket: ClientSocket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    const handler = (data: T) => {
      clearTimeout(timer);
      resolve(data);
    };
    socket.once(event, handler);
  });
}

describe("Phase 04-05 integration: conversations, encrypted envelopes, Socket.IO realtime", () => {
  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

    const app = createApp();
    httpServer = createServer(app);
    await initSocketServer(httpServer, {
      messageRateLimit: { maxEvents: 10, windowMs: 60_000 },
      typingRateLimit: { maxEvents: 20, windowMs: 10_000 },
      receiptRateLimit: { maxEvents: 30, windowMs: 60_000 }
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });

    const address = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    apiUrl = `${baseUrl}/api/v1`;
  });

  after(async () => {
    for (const s of socketsToClose) {
      if (s.connected) s.disconnect();
    }
    await closeSocketServer();
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("handles private chat idempotency, plaintext rejection, pagination, multi-device Socket.IO, receipts, reconnect sync, revocation, and rate limits", async () => {
    const alice1 = await registerTestUser("alice", "alice_phone", "Alice Phone");
    const alice2 = await loginAdditionalDevice("alice", "alice_web", "Alice Web");
    const bob1 = await registerTestUser("bob", "bob_phone", "Bob Phone");
    const bob2 = await loginAdditionalDevice("bob", "bob_web", "Bob Web");
    const charlie = await registerTestUser("charlie", "charlie_phone", "Charlie Phone");

    // 1. Socket auth rejects missing/invalid token
    await assert.rejects(
      () => connectSocket("invalid-jwt-token"),
      /UNAUTHORIZED/
    );

    // 2. Private conversation creation & idempotency
    const selfChat = await apiRequest("/conversations", {
      method: "POST",
      body: JSON.stringify({ participantId: alice1.user.id })
    }, alice1.tokens.accessToken);
    assert.equal(selfChat.status, 400);

    const missingUser = await apiRequest("/conversations", {
      method: "POST",
      body: JSON.stringify({ participantId: new mongoose.Types.ObjectId().toString() })
    }, alice1.tokens.accessToken);
    assert.equal(missingUser.status, 404);

    const conv1 = await apiRequest<{ conversation: ConversationDTO; created: boolean }>(
      "/conversations",
      {
        method: "POST",
        body: JSON.stringify({ participantId: bob1.user.id })
      },
      alice1.tokens.accessToken
    );
    assert.equal(conv1.status, 201);
    assert.equal(conv1.body.created, true);
    const conversationId = conv1.body.conversation.id;

    // Repeat creation by Bob returns the exact same conversation idempotently
    const conv2 = await apiRequest<{ conversation: ConversationDTO; created: boolean }>(
      "/conversations",
      {
        method: "POST",
        body: JSON.stringify({ participantId: alice1.user.id })
      },
      bob1.tokens.accessToken
    );
    assert.equal(conv2.status, 200);
    assert.equal(conv2.body.created, false);
    assert.equal(conv2.body.conversation.id, conversationId);

    // Second conversation to verify clientMessageId conflict detection
    const aliceCharlieConv = await apiRequest<{ conversation: ConversationDTO; created: boolean }>(
      "/conversations",
      {
        method: "POST",
        body: JSON.stringify({ participantId: charlie.user.id })
      },
      alice1.tokens.accessToken
    );
    assert.equal(aliceCharlieConv.status, 201);

    // 3. Reject plaintext fields on REST send
    const plaintextAttempt = await apiRequest("/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId,
        clientMessageId: "plaintext-attempt-1",
        type: "text",
        ciphertext: "v1:cipher==",
        text: "secret plaintext should be rejected"
      })
    }, alice1.tokens.accessToken);
    assert.equal(plaintextAttempt.status, 400);

    // 4. REST encrypted message send + idempotent duplicate prevention
    const restSend1 = await apiRequest<SendMessageResponse>("/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId,
        clientMessageId: "rest-msg-0001",
        type: "text",
        ciphertext: "v1:encrypted-envelope-1==",
        protocolVersion: 1
      })
    }, alice1.tokens.accessToken);
    assert.equal(restSend1.status, 201);
    assert.equal(restSend1.body.duplicate, false);
    assert.equal(restSend1.body.message.seq, 1);

    const restSendDup = await apiRequest<SendMessageResponse>("/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId,
        clientMessageId: "rest-msg-0001",
        type: "text",
        ciphertext: "v1:encrypted-envelope-1==",
        protocolVersion: 1
      })
    }, alice1.tokens.accessToken);
    assert.equal(restSendDup.status, 200);
    assert.equal(restSendDup.body.duplicate, true);
    assert.equal(restSendDup.body.message.id, restSend1.body.message.id);
    assert.equal(restSendDup.body.message.seq, 1);

    // Reusing same clientMessageId for a different conversation fails with 409
    const conflictAttempt = await apiRequest("/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId: aliceCharlieConv.body.conversation.id,
        clientMessageId: "rest-msg-0001",
        type: "text",
        ciphertext: "v1:different-chat=="
      })
    }, alice1.tokens.accessToken);
    assert.equal(conflictAttempt.status, 409);

    // Verify stored document contains ciphertext and no plaintext keys
    const storedDoc = await MessageModel.findById(restSend1.body.message.id).lean();
    assert.ok(storedDoc);
    assert.equal(storedDoc.ciphertext, "v1:encrypted-envelope-1==");
    assert.equal("text" in storedDoc, false);
    assert.equal("body" in storedDoc, false);
    assert.equal("plaintext" in storedDoc, false);

    // 5. Connect all multi-device sockets (Alice x2, Bob x2, Charlie x1)
    const sockAlice1 = await connectSocket(alice1.tokens.accessToken);
    const sockAlice2 = await connectSocket(alice2.tokens.accessToken);
    const sockBob1 = await connectSocket(bob1.tokens.accessToken);
    const sockBob2 = await connectSocket(bob2.tokens.accessToken);
    const sockCharlie = await connectSocket(charlie.tokens.accessToken);

    // 6. Non-member authorization checks (REST + Socket.IO)
    const charlieRead = await apiRequest(
      `/conversations/${conversationId}/messages`,
      { method: "GET" },
      charlie.tokens.accessToken
    );
    assert.equal(charlieRead.status, 403);

    const charlieSendRest = await apiRequest("/messages", {
      method: "POST",
      body: JSON.stringify({
        conversationId,
        clientMessageId: "charlie-intrude-1",
        ciphertext: "v1:nope=="
      })
    }, charlie.tokens.accessToken);
    assert.equal(charlieSendRest.status, 403);

    const charlieSendSocket = await emitWithAck(sockCharlie, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId,
      clientMessageId: "charlie-intrude-2",
      ciphertext: "v1:nope=="
    });
    assert.equal(charlieSendSocket.ok, false);
    if (!charlieSendSocket.ok) assert.equal(charlieSendSocket.error.code, "FORBIDDEN");

    const charlieTyping = await emitWithAck(sockCharlie, SOCKET_EVENTS.TYPING_START, {
      conversationId
    });
    assert.equal(charlieTyping.ok, false);
    if (!charlieTyping.ok) assert.equal(charlieTyping.error.code, "FORBIDDEN");

    // 7. Multi-device Socket.IO message:send -> message:new fanout to all 4 participant devices
    const pAlice1 = waitForEvent<EncryptedMessageDTO>(sockAlice1, SOCKET_EVENTS.MESSAGE_NEW);
    const pAlice2 = waitForEvent<EncryptedMessageDTO>(sockAlice2, SOCKET_EVENTS.MESSAGE_NEW);
    const pBob1 = waitForEvent<EncryptedMessageDTO>(sockBob1, SOCKET_EVENTS.MESSAGE_NEW);
    const pBob2 = waitForEvent<EncryptedMessageDTO>(sockBob2, SOCKET_EVENTS.MESSAGE_NEW);

    const sendAck = await emitWithAck<SendMessageResponse>(sockAlice1, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId,
      clientMessageId: "sock-msg-0002",
      type: "text",
      ciphertext: "v1:encrypted-envelope-2==",
      protocolVersion: 1
    });
    assert.equal(sendAck.ok, true);
    if (!sendAck.ok) return;
    assert.equal(sendAck.data.duplicate, false);
    assert.equal(sendAck.data.message.seq, 2);

    const [mA1, mA2, mB1, mB2] = await Promise.all([pAlice1, pAlice2, pBob1, pBob2]);
    assert.equal(mA1.id, sendAck.data.message.id);
    assert.equal(mA2.id, sendAck.data.message.id);
    assert.equal(mB1.id, sendAck.data.message.id);
    assert.equal(mB2.id, sendAck.data.message.id);

    // Duplicate Socket.IO send returns duplicate: true with same id/seq
    const dupAck = await emitWithAck<SendMessageResponse>(sockAlice1, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId,
      clientMessageId: "sock-msg-0002",
      type: "text",
      ciphertext: "v1:encrypted-envelope-2==",
      protocolVersion: 1
    });
    assert.equal(dupAck.ok, true);
    if (!dupAck.ok) return;
    assert.equal(dupAck.data.duplicate, true);
    assert.equal(dupAck.data.message.id, sendAck.data.message.id);
    assert.equal(dupAck.data.message.seq, 2);

    // 8. Typing events delivered to Bob, NOT Charlie
    let charlieSawTyping = false;
    sockCharlie.on(SOCKET_EVENTS.TYPING_START, () => {
      charlieSawTyping = true;
    });
    const bobTypingStartP = waitForEvent<TypingEventPayload>(sockBob1, SOCKET_EVENTS.TYPING_START);
    const typingStartAck = await emitWithAck(sockAlice1, SOCKET_EVENTS.TYPING_START, { conversationId });
    assert.equal(typingStartAck.ok, true);
    const bobTypingStart = await bobTypingStartP;
    assert.equal(bobTypingStart.userId, alice1.user.id);
    assert.equal(charlieSawTyping, false);

    const bobTypingStopP = waitForEvent<TypingEventPayload>(sockBob1, SOCKET_EVENTS.TYPING_STOP);
    const typingStopAck = await emitWithAck(sockAlice1, SOCKET_EVENTS.TYPING_STOP, { conversationId });
    assert.equal(typingStopAck.ok, true);
    await bobTypingStopP;

    // 9. Delivery & Read receipts (idempotent + monotonic + synced to Alice and Bob's other device)
    const msg2Id = sendAck.data.message.id;
    const deliveredToAliceP = waitForEvent<MessageReceiptDTO>(sockAlice1, SOCKET_EVENTS.MESSAGE_DELIVERED);
    const deliveredAck = await emitWithAck<MessageReceiptDTO>(
      sockBob1,
      SOCKET_EVENTS.MESSAGE_DELIVERED,
      { messageId: msg2Id }
    );
    assert.equal(deliveredAck.ok, true);
    if (!deliveredAck.ok) return;
    assert.equal(deliveredAck.data.status, "delivered");
    const deliveredEvent = await deliveredToAliceP;
    assert.equal(deliveredEvent.messageId, msg2Id);

    const readToAliceP = waitForEvent<MessageReceiptDTO>(sockAlice1, SOCKET_EVENTS.MESSAGE_READ);
    const readToBob2P = waitForEvent<MessageReceiptDTO>(sockBob2, SOCKET_EVENTS.MESSAGE_READ);
    const readAck = await emitWithAck<MessageReceiptDTO>(
      sockBob1,
      SOCKET_EVENTS.MESSAGE_READ,
      { messageId: msg2Id }
    );
    assert.equal(readAck.ok, true);
    if (!readAck.ok) return;
    assert.equal(readAck.data.status, "read");
    await Promise.all([readToAliceP, readToBob2P]);

    // Sending delivered AFTER read must NOT downgrade status
    const downgradeAttempt = await emitWithAck<MessageReceiptDTO>(
      sockBob1,
      SOCKET_EVENTS.MESSAGE_DELIVERED,
      { messageId: msg2Id }
    );
    assert.equal(downgradeAttempt.ok, true);
    if (!downgradeAttempt.ok) return;
    assert.equal(downgradeAttempt.data.status, "read");

    // 10. Offline delivery & reconnect recovery (Bob1 disconnects while Alice sends 3 messages)
    const lastKnownSeq = 2;
    sockBob1.disconnect();
    assert.equal(sockBob1.connected, false);

    for (const seqNum of [3, 4, 5]) {
      const ack = await emitWithAck<SendMessageResponse>(sockAlice1, SOCKET_EVENTS.MESSAGE_SEND, {
        conversationId,
        clientMessageId: `offline-msg-000${seqNum}`,
        type: "text",
        ciphertext: `v1:encrypted-envelope-${seqNum}==`,
        protocolVersion: 1
      });
      assert.equal(ack.ok, true);
      if (ack.ok) assert.equal(ack.data.message.seq, seqNum);
    }

    const sockBob1Reconnected = await connectSocket(bob1.tokens.accessToken);
    const syncAck = await emitWithAck<PaginatedMessagesResponse>(
      sockBob1Reconnected,
      SOCKET_EVENTS.SYNC_MISSED,
      { conversationId, afterSeq: lastKnownSeq, limit: 20 }
    );
    assert.equal(syncAck.ok, true);
    if (!syncAck.ok) return;
    assert.deepEqual(
      syncAck.data.messages.map((m) => m.seq),
      [3, 4, 5]
    );
    assert.equal(syncAck.data.hasMore, false);

    // 11. Cursor-based backward pagination (limit 2 over seq 1..5 -> [5,4], [3,2], [1])
    const page1 = await apiRequest<PaginatedMessagesResponse>(
      `/conversations/${conversationId}/messages?limit=2`,
      { method: "GET" },
      bob1.tokens.accessToken
    );
    assert.equal(page1.status, 200);
    assert.deepEqual(page1.body.messages.map((m) => m.seq), [5, 4]);
    assert.equal(page1.body.hasMore, true);
    assert.equal(page1.body.nextCursor, 4);

    const page2 = await apiRequest<PaginatedMessagesResponse>(
      `/conversations/${conversationId}/messages?cursor=${page1.body.nextCursor}&limit=2`,
      { method: "GET" },
      bob1.tokens.accessToken
    );
    assert.deepEqual(page2.body.messages.map((m) => m.seq), [3, 2]);
    assert.equal(page2.body.hasMore, true);
    assert.equal(page2.body.nextCursor, 2);

    const page3 = await apiRequest<PaginatedMessagesResponse>(
      `/conversations/${conversationId}/messages?cursor=${page2.body.nextCursor}&limit=2`,
      { method: "GET" },
      bob1.tokens.accessToken
    );
    assert.deepEqual(page3.body.messages.map((m) => m.seq), [1]);
    assert.equal(page3.body.hasMore, false);
    assert.equal(page3.body.nextCursor, null);

    // 12. Revoked device is immediately disconnected from active Socket.IO connection
    const disconnectPromise = new Promise<string>((resolve) => {
      sockAlice2.once("disconnect", (reason) => resolve(reason));
    });
    const revokeRes = await apiRequest(
      `/users/me/devices/${alice2.device.id}`,
      { method: "DELETE" },
      alice1.tokens.accessToken
    );
    assert.equal(revokeRes.status, 204);
    const disconnectReason = await disconnectPromise;
    assert.equal(disconnectReason, "io server disconnect");

    // Reconnecting with revoked device token fails
    await assert.rejects(
      () => connectSocket(alice2.tokens.accessToken),
      /DEVICE_REVOKED/
    );

    // 13. Socket.IO rate limiting enforced on rapid sends (limit=10 in this test server)
    let hitRateLimit = false;
    for (let i = 0; i < 12; i++) {
      const ack = await emitWithAck<SendMessageResponse>(sockAlice1, SOCKET_EVENTS.MESSAGE_SEND, {
        conversationId,
        clientMessageId: `ratelimit-msg-${String(i).padStart(3, "0")}`,
        type: "text",
        ciphertext: `v1:rl-${i}==`,
        protocolVersion: 1
      });
      if (!ack.ok && ack.error.code === "RATE_LIMITED") {
        hitRateLimit = true;
        break;
      }
    }
    assert.equal(hitRateLimit, true, "Expected Socket.IO message:send rate limiter to trigger");
  });
});
