import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { io as createSocketClient, type Socket as ClientSocket } from "socket.io-client";
import { NarayanE2EEClient } from "@narayan-chat/crypto";
import {
  SIGNAL_ENVELOPE_PROTOCOL_VERSION,
  SOCKET_EVENTS,
  type AuthSessionResponse,
  type ClaimedPreKeyBundleDTO,
  type ConversationDTO,
  type DeviceKeySummaryDTO,
  type EncryptedMessageDTO,
  type PreKeyStatusDTO,
  type SendMessageResponse,
  type SocketAck
} from "@narayan-chat/shared";

process.env.NODE_ENV = "test";
process.env.PORT = "5002";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_e2ee_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.SOCKET_REDIS_ENABLED = "false";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { closeSocketServer, initSocketServer } = await import("../../src/sockets/index.js");
const { MessageModel } = await import("../../src/modules/messages/message.model.js");
const { IdentityKeyModel } = await import("../../src/modules/keys/identityKey.model.js");
const { PreKeyModel } = await import("../../src/modules/keys/preKey.model.js");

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
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${apiUrl}${path}`, { ...init, headers });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

async function registerUser(username: string, deviceId: string, deviceName: string) {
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

async function connectSocket(token: string): Promise<ClientSocket> {
  const socket = createSocketClient(baseUrl, {
    auth: { token },
    transports: ["websocket"],
    reconnection: false,
    timeout: 5000
  });
  socketsToClose.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", () => resolve());
    socket.once("connect_error", reject);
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
      reject(new Error(`Timed out waiting for "${event}"`));
    }, timeoutMs);
    const handler = (data: T) => {
      clearTimeout(timer);
      resolve(data);
    };
    socket.once(event, handler);
  });
}

describe("Phase 06 integration: key distribution, atomic OTP claiming, and real 1:1 Signal E2EE over Socket.IO", () => {
  before(async () => {
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

    const app = createApp();
    httpServer = createServer(app);
    await initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));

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

  it("verifies signatures, atomically claims OTPs, relays Web<->Android E2EE without server plaintext, rotates keys, and blocks revoked devices", async () => {
    const aliceAuth = await registerUser("alice_e2ee", "alice_web", "Alice Web");
    const bobAuth = await registerUser("bob_e2ee", "bob_android", "Bob Android");
    const eveAuth = await registerUser("eve_e2ee", "eve_android", "Eve Android");

    const aliceCrypto = await NarayanE2EEClient.create({
      userId: aliceAuth.user.id,
      deviceId: aliceAuth.device.deviceId,
      signalDeviceId: 1,
      platform: "web"
    });
    const bobCrypto = await NarayanE2EEClient.create({
      userId: bobAuth.user.id,
      deviceId: bobAuth.device.deviceId,
      signalDeviceId: 1,
      platform: "android"
    });
    const eveCrypto = await NarayanE2EEClient.create({
      userId: eveAuth.user.id,
      deviceId: eveAuth.device.deviceId,
      signalDeviceId: 1,
      platform: "android"
    });

    const aliceBundle = await aliceCrypto.buildRegistrationPayload({
      ecOneTimePreKeyCount: 2,
      kemOneTimePreKeyCount: 2
    });
    const bobBundle = await bobCrypto.buildRegistrationPayload({
      ecOneTimePreKeyCount: 2,
      kemOneTimePreKeyCount: 2
    });
    const eveBundle = await eveCrypto.buildRegistrationPayload({
      ecOneTimePreKeyCount: 1,
      kemOneTimePreKeyCount: 1
    });

    // 1. Reject forged signature on key registration
    const forgedRes = await apiRequest(
      "/keys/register",
      {
        method: "POST",
        body: JSON.stringify({
          ...bobBundle,
          ecSignedPreKey: {
            ...bobBundle.ecSignedPreKey,
            signature: bobBundle.ecSignedPreKey.signature.startsWith("A")
              ? `B${bobBundle.ecSignedPreKey.signature.slice(1)}`
              : `A${bobBundle.ecSignedPreKey.signature.slice(1)}`
          }
        })
      },
      bobAuth.tokens.accessToken
    );
    assert.equal(forgedRes.status, 400);

    // 2. Reject private key field upload
    const privateLeakAttempt = await apiRequest(
      "/keys/register",
      {
        method: "POST",
        body: JSON.stringify({ ...bobBundle, privateKey: "NEVER_UPLOAD" })
      },
      bobAuth.tokens.accessToken
    );
    assert.equal(privateLeakAttempt.status, 400);

    // 3. Register valid public bundles for Alice, Bob, Eve
    assert.equal(
      (await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(aliceBundle) }, aliceAuth.tokens.accessToken)).status,
      201
    );
    assert.equal(
      (await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(bobBundle) }, bobAuth.tokens.accessToken)).status,
      201
    );
    assert.equal(
      (await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(eveBundle) }, eveAuth.tokens.accessToken)).status,
      201
    );

    // 4. Reject silently overwriting an existing device's identity key
    const spoofedRes = await apiRequest(
      "/keys/register",
      {
        method: "POST",
        body: JSON.stringify({ ...eveBundle, signalDeviceId: 1 })
      },
      bobAuth.tokens.accessToken
    );
    assert.equal(spoofedRes.status, 409);

    // 5. GET /keys/devices and GET /keys/:userId/:deviceId do NOT consume OTPs
    const ownDevices = await apiRequest<{ devices: DeviceKeySummaryDTO[] }>(
      "/keys/devices",
      { method: "GET" },
      bobAuth.tokens.accessToken
    );
    assert.equal(ownDevices.status, 200);
    assert.equal(ownDevices.body.devices[0]?.ecOneTimePreKeysRemaining, 2);
    assert.equal(ownDevices.body.devices[0]?.kemOneTimePreKeysRemaining, 2);

    const fetchBob = await apiRequest<{ device: DeviceKeySummaryDTO }>(
      `/keys/${bobAuth.user.id}/${bobAuth.device.deviceId}`,
      { method: "GET" },
      aliceAuth.tokens.accessToken
    );
    assert.equal(fetchBob.status, 200);
    assert.equal(fetchBob.body.device.ecOneTimePreKeysRemaining, 2);

    // 6. Verify MongoDB key documents store zero private key fields
    const storedIdentity = await IdentityKeyModel.findOne({ userId: bobAuth.user.id }).lean();
    assert.ok(storedIdentity);
    assert.equal("privateKey" in storedIdentity, false);
    const storedPreKey = await PreKeyModel.findOne({ userId: bobAuth.user.id }).lean();
    assert.ok(storedPreKey);
    assert.equal("privateKey" in storedPreKey, false);

    // 7. Concurrent atomic OTP claiming: two simultaneous claims get DISTINCT OTPs
    const [claimA, claimB] = await Promise.all([
      apiRequest<{ bundles: ClaimedPreKeyBundleDTO[] }>(
        "/keys/prekeys/claim",
        {
          method: "POST",
          body: JSON.stringify({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId })
        },
        aliceAuth.tokens.accessToken
      ),
      apiRequest<{ bundles: ClaimedPreKeyBundleDTO[] }>(
        "/keys/prekeys/claim",
        {
          method: "POST",
          body: JSON.stringify({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId })
        },
        eveAuth.tokens.accessToken
      )
    ]);
    assert.equal(claimA.status, 200);
    assert.equal(claimB.status, 200);
    const bundleA = claimA.body.bundles[0]!;
    const bundleB = claimB.body.bundles[0]!;
    assert.ok(bundleA.ecOneTimePreKey);
    assert.ok(bundleB.ecOneTimePreKey);
    assert.notEqual(bundleA.ecOneTimePreKey.keyId, bundleB.ecOneTimePreKey.keyId);
    assert.ok(bundleA.kemOneTimePreKey);
    assert.ok(bundleB.kemOneTimePreKey);
    assert.notEqual(bundleA.kemOneTimePreKey.keyId, bundleB.kemOneTimePreKey.keyId);

    // 3rd claim after OTP exhaustion falls back cleanly to last-resort KEM prekey
    const claimExhausted = await apiRequest<{ bundles: ClaimedPreKeyBundleDTO[] }>(
      "/keys/prekeys/claim",
      {
        method: "POST",
        body: JSON.stringify({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(claimExhausted.status, 200);
    assert.equal(claimExhausted.body.bundles[0]?.ecOneTimePreKey, null);
    assert.equal(claimExhausted.body.bundles[0]?.kemOneTimePreKey, null);
    assert.ok(claimExhausted.body.bundles[0]?.kemLastResortPreKey);

    // 8. Real E2EE Web -> Android & Android -> Web messaging over Socket.IO
    const convRes = await apiRequest<{ conversation: ConversationDTO }>(
      "/conversations",
      {
        method: "POST",
        body: JSON.stringify({ participantId: bobAuth.user.id })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(convRes.status, 201);
    const conversationId = convRes.body.conversation.id;

    await aliceCrypto.establishSession(bundleA);

    const sockAlice = await connectSocket(aliceAuth.tokens.accessToken);
    const sockBob = await connectSocket(bobAuth.tokens.accessToken);

    const secretText1 = "TopSecret: Narayan Chat Signal E2EE from Web!";
    const env1 = await aliceCrypto.encryptText(bobAuth.user.id, 1, secretText1);
    assert.equal(env1.protocolVersion, SIGNAL_ENVELOPE_PROTOCOL_VERSION);

    const bobRecv1P = waitForEvent<EncryptedMessageDTO>(sockBob, SOCKET_EVENTS.MESSAGE_NEW);
    const sendAck1 = await emitWithAck<SendMessageResponse>(sockAlice, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId,
      clientMessageId: "e2ee-msg-0001",
      type: "text",
      ciphertext: env1.ciphertext,
      protocolVersion: env1.protocolVersion
    });
    assert.equal(sendAck1.ok, true);
    const bobRecv1 = await bobRecv1P;

    // Confirm MongoDB stores ZERO plaintext
    const dbMsg1 = await MessageModel.findById(bobRecv1.id).lean();
    assert.ok(dbMsg1);
    assert.equal(dbMsg1.ciphertext.includes("TopSecret"), false);
    assert.equal(dbMsg1.ciphertext.includes("Narayan Chat"), false);
    assert.equal(JSON.stringify(dbMsg1).includes("TopSecret"), false);

    // Bob (Android) decrypts
    const bobDecrypted1 = await bobCrypto.decryptText(aliceAuth.user.id, 1, {
      protocolVersion: bobRecv1.protocolVersion,
      ciphertext: bobRecv1.ciphertext
    });
    assert.equal(bobDecrypted1, secretText1);

    // Wrong recipient (Eve) cannot decrypt
    await assert.rejects(() =>
      eveCrypto.decryptText(aliceAuth.user.id, 1, {
        protocolVersion: bobRecv1.protocolVersion,
        ciphertext: bobRecv1.ciphertext
      })
    );

    // Android -> Web encrypted reply
    const secretReply = "ReplySecret: Received on Android, replying to Web!";
    const env2 = await bobCrypto.encryptText(aliceAuth.user.id, 1, secretReply);
    const aliceRecv2P = waitForEvent<EncryptedMessageDTO>(sockAlice, SOCKET_EVENTS.MESSAGE_NEW);
    const sendAck2 = await emitWithAck<SendMessageResponse>(sockBob, SOCKET_EVENTS.MESSAGE_SEND, {
      conversationId,
      clientMessageId: "e2ee-msg-0002",
      type: "text",
      ciphertext: env2.ciphertext,
      protocolVersion: env2.protocolVersion
    });
    assert.equal(sendAck2.ok, true);
    const aliceRecv2 = await aliceRecv2P;

    const aliceDecrypted2 = await aliceCrypto.decryptText(bobAuth.user.id, 1, {
      protocolVersion: aliceRecv2.protocolVersion,
      ciphertext: aliceRecv2.ciphertext
    });
    assert.equal(aliceDecrypted2, secretReply);

    // 9. Replenish OTPs & rotate signed prekeys
    const morePreKeys = await bobCrypto.generateMoreOneTimePreKeys({ ecCount: 5, kemCount: 5 });
    const uploadRes = await apiRequest<PreKeyStatusDTO>(
      "/keys/prekeys",
      { method: "POST", body: JSON.stringify(morePreKeys) },
      bobAuth.tokens.accessToken
    );
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.body.ecOneTimePreKeysRemaining, 5);
    assert.equal(uploadRes.body.kemOneTimePreKeysRemaining, 5);
    assert.equal(uploadRes.body.needsReplenishment, false);

    const rotated = await bobCrypto.rotateSignedPreKeys();
    const rotateRes = await apiRequest<{ keyBundle: DeviceKeySummaryDTO }>(
      "/keys/signed-prekey/rotate",
      { method: "POST", body: JSON.stringify(rotated) },
      bobAuth.tokens.accessToken
    );
    assert.equal(rotateRes.status, 200);
    assert.equal(rotateRes.body.keyBundle.ecSignedPreKey.keyId, rotated.ecSignedPreKey?.keyId);
    assert.ok(rotateRes.body.keyBundle.rotatedAt);

    // 10. Revoking Bob's device blocks key retrieval and prekey claiming
    const revokeRes = await apiRequest(
      `/users/me/devices/${bobAuth.device.id}`,
      { method: "DELETE" },
      bobAuth.tokens.accessToken
    );
    assert.equal(revokeRes.status, 204);

    const getRevokedKey = await apiRequest(
      `/keys/${bobAuth.user.id}/${bobAuth.device.deviceId}`,
      { method: "GET" },
      aliceAuth.tokens.accessToken
    );
    assert.equal(getRevokedKey.status, 403);

    const claimRevoked = await apiRequest(
      "/keys/prekeys/claim",
      {
        method: "POST",
        body: JSON.stringify({ userId: bobAuth.user.id, deviceId: bobAuth.device.deviceId })
      },
      aliceAuth.tokens.accessToken
    );
    assert.equal(claimRevoked.status, 403);

    const listBobAfterRevoke = await apiRequest<{ userId: string; devices: DeviceKeySummaryDTO[] }>(
      `/keys/${bobAuth.user.id}`,
      { method: "GET" },
      aliceAuth.tokens.accessToken
    );
    assert.equal(listBobAfterRevoke.status, 200);
    assert.equal(listBobAfterRevoke.body.devices.length, 0);
  });
});
