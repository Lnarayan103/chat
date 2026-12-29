import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { io as ioClient, type Socket } from "socket.io-client";
import { NarayanE2EEClient } from "@narayan-chat/crypto";
import {
  SOCKET_EVENTS,
  type AccountDeletionStatusDTO,
  type AccountExportDTO,
  type AuthSessionResponse,
  type ConversationDTO,
  type DeviceSecurityEventDTO,
  type LinkedDeviceSecurityDTO,
  type MediaUploadUrlResponse,
  type MessageReceiptDTO,
  type PrivacySettingsDTO,
  type PublicUserDTO,
  type SecurityDashboardDTO,
  type SendMessageResponse,
  type SocketAck
} from "@narayan-chat/shared";

process.env.NODE_ENV = "test";
process.env.PORT = "5006";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_privacy_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.SOCKET_REDIS_ENABLED = "false";
process.env.MINIO_ENDPOINT = process.env.TEST_MINIO_ENDPOINT ?? "127.0.0.1";
process.env.MINIO_PORT = process.env.TEST_MINIO_PORT ?? "9000";
process.env.MINIO_USE_SSL = "false";
process.env.MINIO_ROOT_USER = process.env.TEST_MINIO_USER ?? "narayan_minio";
process.env.MINIO_ROOT_PASSWORD = process.env.TEST_MINIO_PASSWORD ?? "change_me_in_prod_minio";
process.env.MINIO_BUCKET = "narayan-privacy-media-test";
process.env.BACKUP_RETENTION_DAYS = "30";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { closeSocketServer, initSocketServer } = await import("../../src/sockets/index.js");
const { AttachmentModel } = await import("../../src/modules/media/attachment.model.js");
const { resetMinioClientForTests } = await import("../../src/modules/media/minio.service.js");
const { UserModel } = await import("../../src/modules/users/user.model.js");
const { IdentityKeyModel } = await import("../../src/modules/keys/identityKey.model.js");
const { AccountDeletionRequestModel, PrivacyAuditLogModel } = await import(
  "../../src/modules/privacy/privacy.models.js"
);

let httpServer: HttpServer;
let baseUrl = "";
let apiUrl = "";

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
  assert.equal(res.status, 201);
  return res.body;
}

async function loginDevice(username: string, deviceId: string, deviceName: string) {
  const res = await apiRequest<AuthSessionResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({
      username,
      password: "StrongTestPassword123!",
      device: { deviceId, deviceName }
    })
  });
  assert.equal(res.status, 200);
  return res.body;
}

function connectSocket(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioClient(baseUrl, { auth: { token }, transports: ["websocket"], forceNew: true });
    s.once("connect", () => resolve(s));
    s.once("connect_error", (err) => reject(err));
  });
}

function emitWithAck<T>(socket: Socket, event: string, payload: unknown): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack: SocketAck<T>) => resolve(ack));
  });
}

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

describe("Phase 10 integration: advanced privacy, blocking, remote revocation, export & account deletion", () => {
  const socketsToClose: Socket[] = [];

  before(async () => {
    resetMinioClientForTests();
    await connectDatabase();
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

    const app = createApp();
    httpServer = createServer(app);
    await initSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    apiUrl = `${baseUrl}/api/v1`;
  });

  after(async () => {
    for (const s of socketsToClose) s.close();
    await closeSocketServer();
    if (httpServer) await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("enforces privacy settings sync, profile photo visibility, read/typing suppression, disappearing TTL, blocking, reporting, remote logout, export & deletion", async () => {
    const aliceAndroid = await registerUser("priv_alice", "alice_android", "Alice Android Phone");
    const bob = await registerUser("priv_bob", "bob_phone", "Bob Android");
    const stranger = await registerUser("priv_stranger", "stranger_web", "Stranger Chrome");

    // Set avatar on Alice
    await apiRequest("/users/me", { method: "PATCH", body: JSON.stringify({ avatar: "https://example.com/alice.png" }) }, aliceAndroid.tokens.accessToken);

    const sAlice1 = await connectSocket(aliceAndroid.tokens.accessToken);
    const sBob = await connectSocket(bob.tokens.accessToken);
    socketsToClose.push(sAlice1, sBob);

    // Login second device for Alice -> triggers device_unknown_alert security event!
    const unknownAlertP = waitForEvent<DeviceSecurityEventDTO>(sAlice1, SOCKET_EVENTS.SECURITY_EVENT_NEW);
    const aliceWeb = await loginDevice("priv_alice", "alice_web", "Alice Web Browser");
    const sAlice2 = await connectSocket(aliceWeb.tokens.accessToken);
    socketsToClose.push(sAlice2);
    await unknownAlertP;

    // 1. Privacy settings update syncs across ALL connected Alice devices
    const sync1P = waitForEvent<PrivacySettingsDTO>(sAlice1, SOCKET_EVENTS.PRIVACY_SETTINGS_UPDATED);
    const sync2P = waitForEvent<PrivacySettingsDTO>(sAlice2, SOCKET_EVENTS.PRIVACY_SETTINGS_UPDATED);
    const patchRes = await apiRequest<{ settings: PrivacySettingsDTO }>(
      "/privacy/settings",
      {
        method: "PATCH",
        body: JSON.stringify({
          profilePhotoVisibility: "contacts",
          readReceiptsEnabled: false,
          typingIndicatorsEnabled: false,
          disappearingMessageDefaultSeconds: 3600
        })
      },
      aliceAndroid.tokens.accessToken
    );
    assert.equal(patchRes.status, 200);
    const [sync1, sync2] = await Promise.all([sync1P, sync2P]);
    assert.equal(sync1.profilePhotoVisibility, "contacts");
    assert.equal(sync2.readReceiptsEnabled, false);

    // Stranger (not a contact) cannot see Alice's profile photo; Bob (contact after chat creation) can
    const strangerView = await apiRequest<{ user: PublicUserDTO }>(`/users/${aliceAndroid.user.id}`, { method: "GET" }, stranger.tokens.accessToken);
    assert.equal(strangerView.body.user.avatar, null);

    const convRes = await apiRequest<{ conversation: ConversationDTO }>(
      "/conversations",
      { method: "POST", body: JSON.stringify({ participantId: bob.user.id }) },
      aliceAndroid.tokens.accessToken
    );
    const convId = convRes.body.conversation.id;
    const bobView = await apiRequest<{ user: PublicUserDTO }>(`/users/${aliceAndroid.user.id}`, { method: "GET" }, bob.tokens.accessToken);
    assert.equal(bobView.body.user.avatar, "https://example.com/alice.png");

    // 2. Disappearing message default TTL applied automatically
    const sendRes = await apiRequest<SendMessageResponse>(
      "/messages",
      {
        method: "POST",
        body: JSON.stringify({
          conversationId: convId,
          clientMessageId: "priv-msg-ttl-1",
          type: "text",
          ciphertext: "b3BhcXVlX2VuY3J5cHRlZF9wYXlsb2Fk",
          protocolVersion: 1
        })
      },
      aliceAndroid.tokens.accessToken
    );
    assert.equal(sendRes.status, 201);
    assert.ok(sendRes.body.message.expiresAt);

    // 3. Read receipt suppressed when Alice disabled readReceiptsEnabled (downgraded to delivered!)
    const receiptRes = await apiRequest<{ receipt: MessageReceiptDTO }>(
      `/messages/${sendRes.body.message.id}/receipt`,
      { method: "PATCH", body: JSON.stringify({ status: "read" }) },
      bob.tokens.accessToken
    );
    assert.equal(receiptRes.status, 200);
    assert.equal(receiptRes.body.receipt.status, "delivered");
    assert.equal(receiptRes.body.receipt.readAt, null);

    // 4. Typing indicator suppressed when Alice disabled typingIndicatorsEnabled
    let bobSawTyping = false;
    sBob.on(SOCKET_EVENTS.TYPING_START, () => {
      bobSawTyping = true;
    });
    const typingAck = await emitWithAck(sAlice1, SOCKET_EVENTS.TYPING_START, { conversationId: convId });
    assert.equal(typingAck.ok, true);
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(bobSawTyping, false);

    // 5. Block user -> blocks messaging, calling, new conversations, and hides blocker from search
    const blockRes = await apiRequest(
      `/users/${bob.user.id}/block`,
      { method: "POST", body: JSON.stringify({ reason: "unwanted" }) },
      aliceAndroid.tokens.accessToken
    );
    assert.equal(blockRes.status, 201);

    // Blocked message fails 403 USER_BLOCKED
    const blockedMsg = await apiRequest(
      "/messages",
      {
        method: "POST",
        body: JSON.stringify({
          conversationId: convId,
          clientMessageId: "blocked-msg-1",
          type: "text",
          ciphertext: "b3BhcXVl",
          protocolVersion: 1
        })
      },
      bob.tokens.accessToken
    );
    assert.equal(blockedMsg.status, 403);

    // Blocked call fails 403 USER_BLOCKED
    const blockedCall = await apiRequest(
      "/calls",
      {
        method: "POST",
        body: JSON.stringify({ conversationId: convId, type: "audio", clientCallId: "blocked-call-1" })
      },
      bob.tokens.accessToken
    );
    assert.equal(blockedCall.status, 403);

    // Blocked user cannot find blocker in search
    const searchRes = await apiRequest<{ users: PublicUserDTO[] }>("/users/search?q=priv_alice", { method: "GET" }, bob.tokens.accessToken);
    assert.equal(searchRes.body.users.length, 0);

    // Unblock restores messaging
    assert.equal((await apiRequest(`/users/${bob.user.id}/block`, { method: "DELETE" }, aliceAndroid.tokens.accessToken)).status, 204);

    // Report user creates minimized report
    const reportRes = await apiRequest(
      `/users/${stranger.user.id}/report`,
      { method: "POST", body: JSON.stringify({ reason: "spam", details: "spam attempt" }) },
      aliceAndroid.tokens.accessToken
    );
    assert.equal(reportRes.status, 201);

    // 6. Security devices list + Signal keys + remote logout / revocation emits signal:session:reset
    const aliceWebSig = await NarayanE2EEClient.create({ userId: aliceAndroid.user.id, deviceId: "alice_web", signalDeviceId: 1, platform: "web" });
    await apiRequest(
      "/keys/register",
      { method: "POST", body: JSON.stringify(await aliceWebSig.buildRegistrationPayload({ ecOneTimePreKeyCount: 1, kemOneTimePreKeyCount: 1 })) },
      aliceWeb.tokens.accessToken
    );
    const devicesRes = await apiRequest<{ devices: LinkedDeviceSecurityDTO[] }>("/security/devices", { method: "GET" }, aliceAndroid.tokens.accessToken);
    assert.equal(devicesRes.status, 200);
    assert.equal(devicesRes.body.devices.length, 2);
    assert.equal(devicesRes.body.devices.some((d) => d.deviceId === "alice_web" && d.hasSignalKeys), true);

    // Bob cannot revoke Alice's device
    assert.equal((await apiRequest(`/security/devices/alice_web`, { method: "DELETE" }, bob.tokens.accessToken)).status, 404);

    const bobResetP = waitForEvent<{ revokedDeviceId: string }>(sBob, SOCKET_EVENTS.SIGNAL_SESSION_RESET);
    const aliceWebDisconnectP = new Promise<void>((resolve) => sAlice2.once("disconnect", () => resolve()));
    const remoteLogout = await apiRequest<{ revokedSessionsCount: number }>(
      `/security/devices/alice_web`,
      { method: "DELETE" },
      aliceAndroid.tokens.accessToken
    );
    assert.equal(remoteLogout.status, 200);
    assert.equal((await bobResetP).revokedDeviceId, "alice_web");
    await aliceWebDisconnectP;

    // Revoked device cannot claim key bundles
    assert.equal(
      (await apiRequest("/keys/prekeys/claim", { method: "POST", body: JSON.stringify({ userId: bob.user.id }) }, aliceWeb.tokens.accessToken)).status,
      401
    );

    // 7. Dashboard & Account Export (zero private keys / passwordHash / refresh tokens)
    const dash = await apiRequest<SecurityDashboardDTO>("/security/dashboard", { method: "GET" }, aliceAndroid.tokens.accessToken);
    assert.equal(dash.status, 200);
    assert.equal(dash.body.activeDevicesCount, 1);
    assert.equal(dash.body.revokedDevicesCount, 1);

    const exp = await apiRequest<AccountExportDTO>("/account/export", { method: "POST", body: JSON.stringify({}) }, aliceAndroid.tokens.accessToken);
    assert.equal(exp.status, 200);
    assert.equal(exp.body.attestations.containsPrivateKeys, false);
    assert.equal(exp.body.attestations.containsPlaintextMessages, false);
    assert.equal(JSON.stringify(exp.body).includes("passwordHash"), false);
    assert.equal(JSON.stringify(exp.body).includes("refreshToken"), false);

    // Upload encrypted media object to verify deletion purges live S3 object
    const dummyCiphertext = crypto.randomBytes(64);
    const shaHex = crypto.createHash("sha256").update(dummyCiphertext).digest("hex");
    const up = await apiRequest<MediaUploadUrlResponse>(
      "/media/upload-url",
      {
        method: "POST",
        body: JSON.stringify({
          scope: "private",
          conversationId: convId,
          category: "image",
          clientUploadId: "del-media-001",
          encryptedSize: dummyCiphertext.length,
          ciphertextSha256: shaHex
        })
      },
      aliceAndroid.tokens.accessToken
    );
    await fetch(up.body.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: dummyCiphertext
    });

    // 8. Account deletion rejects wrong password, then succeeds & purges live data + backup retention window
    assert.equal(
      (await apiRequest("/account/delete", { method: "POST", body: JSON.stringify({ password: "WrongPassword123!", confirmUsername: "priv_alice" }) }, aliceAndroid.tokens.accessToken)).status,
      401
    );

    const sAlice1DisconnectP = new Promise<void>((resolve) => sAlice1.once("disconnect", () => resolve()));
    const delRes = await apiRequest<AccountDeletionStatusDTO>(
      "/account/delete",
      { method: "POST", body: JSON.stringify({ password: "StrongTestPassword123!", confirmUsername: "priv_alice", reason: "testing" }) },
      aliceAndroid.tokens.accessToken
    );
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.status, "completed");
    assert.equal(delRes.body.backupRetentionDays, 30);
    assert.ok(delRes.body.deletedMediaObjectsCount >= 1);
    assert.ok(delRes.body.policySummary.includes("30 days"));
    await sAlice1DisconnectP;

    const deletedUser = await UserModel.findById(aliceAndroid.user.id).lean();
    assert.equal(deletedUser?.status, "deleted");
    assert.equal(deletedUser?.displayName, "Deleted User");
    assert.equal(await IdentityKeyModel.countDocuments({ userId: aliceAndroid.user.id }), 0);
    const attAfter = await AttachmentModel.findById(up.body.attachment.id).lean();
    assert.equal(attAfter?.status, "deleted");
    assert.equal(await AccountDeletionRequestModel.countDocuments({ userId: aliceAndroid.user.id }), 1);
    assert.ok((await PrivacyAuditLogModel.countDocuments({ userId: aliceAndroid.user.id })) >= 3);
  });
});
