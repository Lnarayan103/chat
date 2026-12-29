import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import mongoose from "mongoose";
import { io as ioClient, type Socket } from "socket.io-client";
import {
  CallSecurityError,
  NarayanE2EEClient,
  computeCallVerificationCode,
  computeIdentityCommitmentHex,
  createCallSdpBinding,
  parseCallBindingFromE2EE,
  serializeCallBindingForE2EE,
  verifyCallSdpBinding
} from "@narayan-chat/crypto";
import {
  SOCKET_EVENTS,
  type AuthSessionResponse,
  type CallRecordDTO,
  type CallSignalEventDTO,
  type ClaimedPreKeyBundleDTO,
  type ConversationDTO,
  type PaginatedCallHistoryResponse,
  type SocketAck,
  type TurnCredentialsResponse
} from "@narayan-chat/shared";

const TEST_TURN_SECRET = crypto.randomBytes(32).toString("base64url");

process.env.NODE_ENV = "test";
process.env.PORT = "5005";
process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://narayan:change_me_in_prod@127.0.0.1:27017/narayan_chat_calls_test?authSource=admin";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(48).toString("base64url");
process.env.SOCKET_REDIS_ENABLED = "false";
process.env.STUN_URLS = "stun:127.0.0.1:3478";
process.env.TURN_URLS = "turn:127.0.0.1:3478?transport=udp,turn:127.0.0.1:3478?transport=tcp";
process.env.TURN_STATIC_AUTH_SECRET = TEST_TURN_SECRET;
process.env.TURN_CREDENTIAL_TTL_SECONDS = "120";
// Fast 1-second ring timeout for integration testing
process.env.CALL_RING_TIMEOUT_SECONDS = "1";

const { createApp } = await import("../../src/app.js");
const { connectDatabase, disconnectDatabase } = await import("../../src/config/database.js");
const { closeSocketServer, initSocketServer } = await import("../../src/sockets/index.js");
const { CallModel } = await import("../../src/modules/calls/call.model.js");

let httpServer: HttpServer;
let baseUrl = "";
let apiUrl = "";

function makeFingerprint(label: string): string {
  return crypto.createHash("sha256").update(label).digest("hex").toUpperCase().match(/.{2}/g)!.join(":");
}

function makeSdp(type: "offer" | "answer", fp: string, setup: "actpass" | "active" | "passive" = "actpass"): string {
  return [
    "v=0",
    "o=- 42 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "m=video 9 UDP/TLS/RTP/SAVPF 96",
    "m=audio 9 UDP/TLS/RTP/SAVPF 111",
    `a=fingerprint:sha-256 ${fp}`,
    `a=setup:${setup}`,
    "a=ice-ufrag:ufrag1234",
    "a=ice-pwd:password12345678901234",
    ""
  ].join("\r\n");
}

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

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

describe("Phase 09 integration: WebRTC 1:1 calling, Signal identity binding, Coturn creds, multi-device & revocation", () => {
  const socketsToClose: Socket[] = [];

  before(async () => {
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

  it("verifies TURN creds, full 1:1 Signal-bound SDP/ICE flow, MITM detection, multi-device race, busy, timeout, replay, auth, and device revocation", async () => {
    const aliceWeb = await registerUser("call_alice", "alice_web", "Alice Web");
    const bobAndroid = await registerUser("call_bob", "bob_android", "Bob Android");
    const bobWeb = await loginDevice("call_bob", "bob_web", "Bob Web");
    const charlie = await registerUser("call_charlie", "charlie_phone", "Charlie Phone");
    const eve = await registerUser("call_eve", "eve_phone", "Eve Phone");

    const sAlice = await connectSocket(aliceWeb.tokens.accessToken);
    const sBobAndroid = await connectSocket(bobAndroid.tokens.accessToken);
    const sBobWeb = await connectSocket(bobWeb.tokens.accessToken);
    const sCharlie = await connectSocket(charlie.tokens.accessToken);
    const sEve = await connectSocket(eve.tokens.accessToken);
    socketsToClose.push(sAlice, sBobAndroid, sBobWeb, sCharlie, sEve);

    // 1. Short-lived TURN credentials (never leaks static secret)
    const turnRes = await apiRequest<TurnCredentialsResponse>(
      "/calls/turn-credentials",
      { method: "GET" },
      aliceWeb.tokens.accessToken
    );
    assert.equal(turnRes.status, 200);
    assert.equal(turnRes.body.turnConfigured, true);
    assert.equal(turnRes.body.ttlSeconds, 120);
    assert.equal(JSON.stringify(turnRes.body).includes(TEST_TURN_SECRET), false);
    const relayRes = await apiRequest<TurnCredentialsResponse>(
      "/calls/turn-credentials?forceRelay=true",
      { method: "GET" },
      aliceWeb.tokens.accessToken
    );
    assert.equal(relayRes.body.transportPolicy, "relay");
    assert.equal(relayRes.body.iceServers.length, 1);

    // 2. Establish Signal 1:1 session between Alice Web <-> Bob Android for DTLS binding
    const aliceSig = await NarayanE2EEClient.create({ userId: aliceWeb.user.id, deviceId: "alice_web", signalDeviceId: 1, platform: "web" });
    const bobSig = await NarayanE2EEClient.create({ userId: bobAndroid.user.id, deviceId: "bob_android", signalDeviceId: 1, platform: "android" });
    const aliceReg = await aliceSig.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });
    const bobReg = await bobSig.buildRegistrationPayload({ ecOneTimePreKeyCount: 2, kemOneTimePreKeyCount: 2 });
    await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(aliceReg) }, aliceWeb.tokens.accessToken);
    await apiRequest("/keys/register", { method: "POST", body: JSON.stringify(bobReg) }, bobAndroid.tokens.accessToken);
    const claim = await apiRequest<{ bundles: ClaimedPreKeyBundleDTO[] }>(
      "/keys/prekeys/claim",
      { method: "POST", body: JSON.stringify({ userId: bobAndroid.user.id, deviceId: "bob_android" }) },
      aliceWeb.tokens.accessToken
    );
    await aliceSig.establishSession(claim.body.bundles[0]!);

    // Conversations
    const abConv = (await apiRequest<{ conversation: ConversationDTO }>("/conversations", { method: "POST", body: JSON.stringify({ participantId: bobAndroid.user.id }) }, aliceWeb.tokens.accessToken)).body.conversation;
    const cbConv = (await apiRequest<{ conversation: ConversationDTO }>("/conversations", { method: "POST", body: JSON.stringify({ participantId: bobAndroid.user.id }) }, charlie.tokens.accessToken)).body.conversation;

    // 3. Full multi-device incoming call race: Alice invites Bob -> both Bob devices ring
    const bobAndroidInviteP = waitForEvent<CallSignalEventDTO>(sBobAndroid, SOCKET_EVENTS.CALL_INVITE);
    const bobWebInviteP = waitForEvent<CallSignalEventDTO>(sBobWeb, SOCKET_EVENTS.CALL_INVITE);
    const aliceFp = makeFingerprint("alice-cert-1");
    const bobFp = makeFingerprint("bob-cert-1");

    const inviteAck = await emitWithAck<{ call: CallRecordDTO; busy: boolean }>(sAlice, SOCKET_EVENTS.CALL_INVITE, {
      conversationId: abConv.id,
      type: "video",
      clientCallId: "call-flow-001",
      signalId: "sig-inv-001",
      signalSeq: 1,
      sentAt: new Date().toISOString(),
      dtlsFingerprint: aliceFp
    });
    assert.equal(inviteAck.ok, true);
    const callId = inviteAck.ok ? inviteAck.data.call.id : "";
    const [b1Inv, b2Inv] = await Promise.all([bobAndroidInviteP, bobWebInviteP]);
    assert.equal(b1Inv.callId, callId);
    assert.equal(b2Inv.callId, callId);

    // Eve cannot accept, offer, or inspect Alice<->Bob's call
    assert.equal((await apiRequest(`/calls/${callId}`, { method: "GET" }, eve.tokens.accessToken)).status, 403);
    const eveAccept = await emitWithAck(sEve, SOCKET_EVENTS.CALL_ACCEPT, {
      callId,
      signalId: "sig-eve-acc-1",
      signalSeq: 1,
      sentAt: new Date().toISOString()
    });
    assert.equal(eveAccept.ok, false);

    // Bob Android accepts -> Alice gets call:accept, Bob Web gets call:end (answered_elsewhere)
    const aliceAcceptP = waitForEvent<CallSignalEventDTO>(sAlice, SOCKET_EVENTS.CALL_ACCEPT);
    const bobWebElsewhereP = waitForEvent<CallSignalEventDTO>(sBobWeb, SOCKET_EVENTS.CALL_END);
    const bobAcceptAck = await emitWithAck<{ call: CallRecordDTO }>(sBobAndroid, SOCKET_EVENTS.CALL_ACCEPT, {
      callId,
      signalId: "sig-bob-acc-1",
      signalSeq: 1,
      sentAt: new Date().toISOString(),
      dtlsFingerprint: bobFp
    });
    assert.equal(bobAcceptAck.ok, true);
    await aliceAcceptP;
    const bobWebEnd = await bobWebElsewhereP;
    assert.equal(bobWebEnd.reason, "answered_elsewhere");

    // Sibling device (bob_web) CANNOT send WebRTC signaling after bob_android accepted
    const bobWebIce = await emitWithAck(sBobWeb, SOCKET_EVENTS.CALL_ICE, {
      callId,
      signalId: "sig-bweb-ice-1",
      signalSeq: 1,
      sentAt: new Date().toISOString(),
      candidate: { candidate: "candidate:1 1 UDP 1 127.0.0.1 5000 typ host", sdpMid: "0", sdpMLineIndex: 0 }
    });
    assert.equal(bobWebIce.ok, false);

    // 4. Signal-authenticated DTLS-SRTP SDP offer/answer + ICE + SAS verification
    const offerSdp = makeSdp("offer", aliceFp, "actpass");
    const offerBinding = createCallSdpBinding({
      callId, role: "caller", userId: aliceWeb.user.id, deviceId: "alice_web",
      peerUserId: bobAndroid.user.id, peerDeviceId: "bob_android", sdp: offerSdp
    });
    const offerEnv = await aliceSig.encryptText(bobAndroid.user.id, 1, serializeCallBindingForE2EE(offerBinding));
    const bobOfferP = waitForEvent<CallSignalEventDTO>(sBobAndroid, SOCKET_EVENTS.CALL_OFFER);
    const offerPayload = {
      callId,
      signalId: "sig-alice-off-1",
      signalSeq: 1,
      sentAt: new Date().toISOString(),
      sdp: { type: "offer", sdp: offerSdp },
      iceRestart: false,
      identityEnvelopeCiphertext: offerEnv.ciphertext,
      identityEnvelopeProtocolVersion: offerEnv.protocolVersion
    };
    assert.equal((await emitWithAck(sAlice, SOCKET_EVENTS.CALL_OFFER, offerPayload)).ok, true);
    const relayedOffer = await bobOfferP;

    const bobDecBinding = parseCallBindingFromE2EE(
      await bobSig.decryptText(aliceWeb.user.id, 1, {
        protocolVersion: relayedOffer.identityEnvelopeProtocolVersion!,
        ciphertext: relayedOffer.identityEnvelopeCiphertext!
      })
    )!;
    verifyCallSdpBinding({
      receivedSdp: relayedOffer.sdp!.sdp,
      binding: bobDecBinding,
      expectedCallId: callId,
      expectedRole: "caller",
      expectedUserId: aliceWeb.user.id,
      expectedDeviceId: "alice_web",
      expectedPeerUserId: bobAndroid.user.id,
      expectedPeerDeviceId: "bob_android"
    });

    // Malicious signaling server MITM swap detection
    const mitmSdp = makeSdp("offer", makeFingerprint("eve-mitm-cert"), "actpass");
    assert.throws(
      () =>
        verifyCallSdpBinding({
          receivedSdp: mitmSdp,
          binding: bobDecBinding,
          expectedCallId: callId,
          expectedRole: "caller",
          expectedUserId: aliceWeb.user.id,
          expectedDeviceId: "alice_web",
          expectedPeerUserId: bobAndroid.user.id,
          expectedPeerDeviceId: "bob_android"
        }),
      CallSecurityError
    );

    // Replay attack on call:offer rejected
    const replayOffer = await emitWithAck(sAlice, SOCKET_EVENTS.CALL_OFFER, offerPayload);
    assert.equal(replayOffer.ok, false);
    if (!replayOffer.ok) assert.equal(replayOffer.error.code, "SIGNAL_REPLAY_DETECTED");

    // Answer + ICE + symmetric SAS
    const answerSdp = makeSdp("answer", bobFp, "active");
    const answerBinding = createCallSdpBinding({
      callId, role: "callee", userId: bobAndroid.user.id, deviceId: "bob_android",
      peerUserId: aliceWeb.user.id, peerDeviceId: "alice_web", sdp: answerSdp
    });
    const answerEnv = await bobSig.encryptText(aliceWeb.user.id, 1, serializeCallBindingForE2EE(answerBinding));
    const aliceAnswerP = waitForEvent<CallSignalEventDTO>(sAlice, SOCKET_EVENTS.CALL_ANSWER);
    assert.equal(
      (await emitWithAck(sBobAndroid, SOCKET_EVENTS.CALL_ANSWER, {
        callId, signalId: "sig-bob-ans-1", signalSeq: 2, sentAt: new Date().toISOString(),
        sdp: { type: "answer", sdp: answerSdp },
        identityEnvelopeCiphertext: answerEnv.ciphertext,
        identityEnvelopeProtocolVersion: answerEnv.protocolVersion
      })).ok,
      true
    );
    await aliceAnswerP;

    const aliceCommit = computeIdentityCommitmentHex(aliceReg.identity);
    const bobCommit = computeIdentityCommitmentHex(bobReg.identity);
    const sasA = computeCallVerificationCode({
      callId,
      partyA: { userId: aliceWeb.user.id, deviceId: "alice_web", identityCommitment: aliceCommit, dtlsFingerprints: [aliceFp] },
      partyB: { userId: bobAndroid.user.id, deviceId: "bob_android", identityCommitment: bobCommit, dtlsFingerprints: [bobFp] }
    });
    const sasB = computeCallVerificationCode({
      callId,
      partyA: { userId: bobAndroid.user.id, deviceId: "bob_android", identityCommitment: bobCommit, dtlsFingerprints: [bobFp] },
      partyB: { userId: aliceWeb.user.id, deviceId: "alice_web", identityCommitment: aliceCommit, dtlsFingerprints: [aliceFp] }
    });
    assert.equal(sasA, sasB);

    // ICE restart offer allowed mid-call
    const restartP = waitForEvent<CallSignalEventDTO>(sBobAndroid, SOCKET_EVENTS.CALL_OFFER);
    assert.equal(
      (await emitWithAck(sAlice, SOCKET_EVENTS.CALL_OFFER, {
        callId, signalId: "sig-alice-restart-2", signalSeq: 2, sentAt: new Date().toISOString(),
        sdp: { type: "offer", sdp: offerSdp }, iceRestart: true
      })).ok,
      true
    );
    assert.equal((await restartP).iceRestart, true);

    // 5. Simultaneous call from Charlie while Bob is active -> busy!
    const busyP = waitForEvent<CallSignalEventDTO>(sCharlie, SOCKET_EVENTS.CALL_BUSY);
    const busyAck = await emitWithAck<{ call: CallRecordDTO; busy: boolean }>(sCharlie, SOCKET_EVENTS.CALL_INVITE, {
      conversationId: cbConv.id, type: "audio", clientCallId: "call-busy-001",
      signalId: "sig-ch-inv-1", signalSeq: 1, sentAt: new Date().toISOString()
    });
    assert.equal(busyAck.ok, true);
    if (busyAck.ok) {
      assert.equal(busyAck.data.busy, true);
      assert.equal(busyAck.data.call.status, "busy");
    }
    await busyP;

    // 6. Active device revocation during call immediately ends call & disconnects revoked socket
    const bobRevokeEndP = waitForEvent<CallSignalEventDTO>(sBobAndroid, SOCKET_EVENTS.CALL_END);
    const aliceDisconnectP = new Promise<void>((resolve) => sAlice.once("disconnect", () => resolve()));
    const revokeRes = await apiRequest(`/users/me/devices/alice_web`, { method: "DELETE" }, aliceWeb.tokens.accessToken);
    assert.equal(revokeRes.status, 204);
    const bobEndEvent = await bobRevokeEndP;
    assert.equal(bobEndEvent.reason, "device_revoked");
    await aliceDisconnectP;

    const revokedDbCall = await CallModel.findById(callId).lean();
    assert.equal(revokedDbCall?.status, "ended");
    assert.equal(revokedDbCall?.endReason, "device_revoked");

    // 7. Server-side ring timeout -> missed call + call:timeout event
    const bobTimeoutP = waitForEvent<CallSignalEventDTO>(sBobAndroid, SOCKET_EVENTS.CALL_TIMEOUT, 3500);
    const chTimeoutP = waitForEvent<CallSignalEventDTO>(sCharlie, SOCKET_EVENTS.CALL_TIMEOUT, 3500);
    const timeoutInvite = await emitWithAck<{ call: CallRecordDTO }>(sCharlie, SOCKET_EVENTS.CALL_INVITE, {
      conversationId: cbConv.id, type: "audio", clientCallId: "call-timeout-001",
      signalId: "sig-ch-inv-2", signalSeq: 1, sentAt: new Date().toISOString()
    });
    assert.equal(timeoutInvite.ok, true);
    const [tBob, tCh] = await Promise.all([bobTimeoutP, chTimeoutP]);
    assert.equal(tBob.reason, "timeout");
    assert.equal(tCh.call?.status, "missed");

    // 8. Call history shows ended/busy/missed calls & excludes Eve
    const bobHistory = await apiRequest<PaginatedCallHistoryResponse>("/calls/history?limit=10", { method: "GET" }, bobAndroid.tokens.accessToken);
    assert.equal(bobHistory.status, 200);
    assert.ok(bobHistory.body.calls.length >= 3);
    const eveHistory = await apiRequest<PaginatedCallHistoryResponse>("/calls/history?limit=10", { method: "GET" }, eve.tokens.accessToken);
    assert.equal(eveHistory.body.calls.length, 0);
  });
});
