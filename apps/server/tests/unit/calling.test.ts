import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import {
  CallSecurityError,
  NarayanCallController,
  assertDtlsSrtpSdp,
  computeCallVerificationCode,
  createCallSdpBinding,
  parseCallBindingFromE2EE,
  serializeCallBindingForE2EE,
  verifyCallSdpBinding,
  type IceCandidatePayload,
  type RtcPeerConnectionAdapter,
  type SdpDescriptionPayload
} from "@narayan-chat/crypto";
import { callOfferSocketSchema, sdpDescriptionSchema } from "@narayan-chat/shared";
import { CallReplayGuard } from "../../src/modules/calls/callReplayGuard.js";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/narayan_unit_test";
process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString("base64url");
process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString("base64url");
const { generateTurnCredentials } = await import("../../src/modules/calls/turn.service.js");

function makeFingerprint(seed: number): string {
  return crypto
    .createHash("sha256")
    .update(`dtls-cert-${seed}`)
    .digest("hex")
    .toUpperCase()
    .match(/.{2}/g)!
    .join(":");
}

function makeSdp(type: "offer" | "answer", fingerprint: string, setup: "actpass" | "active" | "passive" = "actpass"): string {
  return [
    "v=0",
    "o=- 123456 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "m=audio 9 UDP/TLS/RTP/SAVPF 111",
    "c=IN IP4 0.0.0.0",
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${setup}`,
    `a=ice-ufrag:${type}ufrag1234`,
    `a=ice-pwd:${type}password12345678901234`,
    ""
  ].join("\r\n");
}

function createFakePeerConnection(fp: string) {
  let iceCb: ((c: IceCandidatePayload) => void) | null = null;
  let stateCb: ((s: "new" | "connecting" | "connected" | "disconnected" | "failed" | "closed") => void) | null = null;
  const iceRestarts: boolean[] = [];
  const addedCandidates: IceCandidatePayload[] = [];
  let closed = false;

  const adapter: RtcPeerConnectionAdapter = {
    async createOffer(options) {
      iceRestarts.push(Boolean(options?.iceRestart));
      return { type: "offer", sdp: makeSdp("offer", fp, "actpass") };
    },
    async createAnswer() {
      return { type: "answer", sdp: makeSdp("answer", fp, "active") };
    },
    async setLocalDescription() {},
    async setRemoteDescription() {},
    async addIceCandidate(c) {
      addedCandidates.push(c);
    },
    close() {
      closed = true;
    },
    onIceCandidate(cb) {
      iceCb = cb;
    },
    onConnectionStateChange(cb) {
      stateCb = cb;
    }
  };

  return {
    adapter,
    iceRestarts,
    addedCandidates,
    isClosed: () => closed,
    emitIce: (c: IceCandidatePayload) => iceCb?.(c),
    emitState: (s: "new" | "connecting" | "connected" | "disconnected" | "failed" | "closed") => stateCb?.(s)
  };
}

describe("Phase 09 WebRTC calling unit & security tests", () => {
  it("enforces DTLS-SRTP attributes in SDP validation schemas and helpers", () => {
    const validSdp = makeSdp("offer", makeFingerprint(1), "actpass");
    assert.equal(sdpDescriptionSchema.safeParse({ type: "offer", sdp: validSdp }).success, true);
    assert.equal(assertDtlsSrtpSdp(validSdp).length, 1);

    const noFpSdp = validSdp.replace(/^a=fingerprint:.*$/m, "");
    assert.equal(sdpDescriptionSchema.safeParse({ type: "offer", sdp: noFpSdp }).success, false);
    assert.throws(() => assertDtlsSrtpSdp(noFpSdp), CallSecurityError);

    const noSetupSdp = validSdp.replace(/^a=setup:.*$/m, "");
    assert.equal(sdpDescriptionSchema.safeParse({ type: "offer", sdp: noSetupSdp }).success, false);
    assert.throws(() => assertDtlsSrtpSdp(noSetupSdp), CallSecurityError);

    // Reject forged extra properties
    assert.equal(
      callOfferSocketSchema.safeParse({
        callId: "abc",
        signalId: "sig-00001",
        signalSeq: 1,
        sentAt: new Date().toISOString(),
        sdp: { type: "offer", sdp: validSdp },
        callerId: "spoofed"
      }).success,
      false
    );
  });

  it("binds DTLS fingerprints to participants, computes symmetric SAS codes, and rejects MITM swaps", () => {
    const aliceFp = makeFingerprint(10);
    const bobFp = makeFingerprint(20);
    const attackerFp = makeFingerprint(99);
    const aliceSdp = makeSdp("offer", aliceFp, "actpass");
    const bobSdp = makeSdp("answer", bobFp, "active");

    const binding = createCallSdpBinding({
      callId: "call-123",
      role: "caller",
      userId: "alice",
      deviceId: "alice_web",
      peerUserId: "bob",
      peerDeviceId: "bob_android",
      sdp: aliceSdp
    });

    const parsed = parseCallBindingFromE2EE(serializeCallBindingForE2EE(binding));
    assert.ok(parsed);

    // Authentic SDP passes
    const verified = verifyCallSdpBinding({
      receivedSdp: aliceSdp,
      binding: parsed,
      expectedCallId: "call-123",
      expectedRole: "caller",
      expectedUserId: "alice",
      expectedDeviceId: "alice_web",
      expectedPeerUserId: "bob",
      expectedPeerDeviceId: "bob_android"
    });
    assert.deepEqual(verified.dtlsFingerprints, [aliceFp]);

    // Malicious signaling server swaps fingerprint -> CallSecurityError
    const mitmSdp = makeSdp("offer", attackerFp, "actpass");
    assert.throws(
      () =>
        verifyCallSdpBinding({
          receivedSdp: mitmSdp,
          binding: parsed,
          expectedCallId: "call-123",
          expectedRole: "caller",
          expectedUserId: "alice",
          expectedDeviceId: "alice_web",
          expectedPeerUserId: "bob",
          expectedPeerDeviceId: "bob_android"
        }),
      (err: unknown) => err instanceof CallSecurityError && err.code === "DTLS_FINGERPRINT_MISMATCH"
    );

    // Symmetric SAS verification code matches on both sides
    const sasAlice = computeCallVerificationCode({
      callId: "call-123",
      partyA: { userId: "alice", deviceId: "alice_web", identityCommitment: "aaaa", dtlsFingerprints: [aliceFp] },
      partyB: { userId: "bob", deviceId: "bob_android", identityCommitment: "bbbb", dtlsFingerprints: [bobFp] }
    });
    const sasBob = computeCallVerificationCode({
      callId: "call-123",
      partyA: { userId: "bob", deviceId: "bob_android", identityCommitment: "bbbb", dtlsFingerprints: [bobFp] },
      partyB: { userId: "alice", deviceId: "alice_web", identityCommitment: "aaaa", dtlsFingerprints: [aliceFp] }
    });
    assert.equal(sasAlice, sasBob);
    assert.match(sasAlice, /^\d{6}$/);

    // Different fingerprint yields different SAS code
    const sasMitm = computeCallVerificationCode({
      callId: "call-123",
      partyA: { userId: "alice", deviceId: "alice_web", identityCommitment: "aaaa", dtlsFingerprints: [attackerFp] },
      partyB: { userId: "bob", deviceId: "bob_android", identityCommitment: "bbbb", dtlsFingerprints: [bobSdp ? bobFp : bobFp] }
    });
    assert.notEqual(sasAlice, sasMitm);
  });

  it("generates short-lived Coturn HMAC-SHA1 credentials without exposing static secret", () => {
    const secret = "super_secret_turn_key_for_unit_test_only_12345";
    const creds = generateTurnCredentials("user_42", "android_1", {
      ttlSeconds: 180,
      nowUnixSeconds: 1_700_000_000,
      stunUrls: ["stun:turn.example.com:3478"],
      turnUrls: ["turn:turn.example.com:3478?transport=udp", "turns:turn.example.com:5349?transport=tcp"],
      staticAuthSecret: secret,
      forceRelay: false
    });

    assert.equal(creds.turnConfigured, true);
    assert.equal(creds.ttlSeconds, 180);
    assert.equal(creds.iceServers.length, 2);
    assert.equal(JSON.stringify(creds).includes(secret), false);

    const turnEntry = creds.iceServers[1]!;
    assert.equal(turnEntry.username, "1700000180:user_42:android_1");
    const expectedHmac = crypto.createHmac("sha1", secret).update(turnEntry.username!).digest("base64");
    assert.equal(turnEntry.credential, expectedHmac);

    // forceRelay omits STUN entry and sets transportPolicy: "relay"
    const relayOnly = generateTurnCredentials("user_42", "android_1", {
      ttlSeconds: 180,
      nowUnixSeconds: 1_700_000_000,
      stunUrls: ["stun:turn.example.com:3478"],
      turnUrls: ["turn:turn.example.com:3478?transport=udp"],
      staticAuthSecret: secret,
      forceRelay: true
    });
    assert.equal(relayOnly.transportPolicy, "relay");
    assert.equal(relayOnly.iceServers.length, 1);
  });

  it("enforces replay protection (duplicate signalId, out-of-order seq, stale timestamp)", () => {
    const guard = new CallReplayGuard({ maxClockSkewMs: 30_000 });
    const now = Date.now();
    const fresh = new Date(now).toISOString();

    guard.verifyAndRecord({ scopeKey: "c1:u1:d1", signalId: "sig-0001", signalSeq: 1, sentAt: fresh, nowMs: now });
    assert.throws(() =>
      guard.verifyAndRecord({ scopeKey: "c1:u1:d1", signalId: "sig-0001", signalSeq: 2, sentAt: fresh, nowMs: now })
    );
    assert.throws(() =>
      guard.verifyAndRecord({ scopeKey: "c1:u1:d1", signalId: "sig-0002", signalSeq: 1, sentAt: fresh, nowMs: now })
    );
    assert.throws(() =>
      guard.verifyAndRecord({
        scopeKey: "c1:u1:d1",
        signalId: "sig-0003",
        signalSeq: 3,
        sentAt: new Date(now - 60_000).toISOString(),
        nowMs: now
      })
    );
  });

  it("drives NarayanCallController media controls, ICE restart, duration, and MITM shutdown", async () => {
    const alicePc = createFakePeerConnection(makeFingerprint(101));
    const bobPc = createFakePeerConnection(makeFingerprint(202));
    const events: string[] = [];
    const mediaLog: string[] = [];

    const mkMedia = () => ({
      async acquireMedia(type: "audio" | "video", facing: "front" | "back") {
        mediaLog.push(`acquire:${type}:${facing}`);
      },
      setMicrophoneMuted(m: boolean) {
        mediaLog.push(`mute:${m}`);
      },
      setCameraEnabled(e: boolean) {
        mediaLog.push(`cam:${e}`);
      },
      async switchCamera(f: "front" | "back") {
        mediaLog.push(`facing:${f}`);
      },
      async setSpeakerEnabled(s: boolean) {
        mediaLog.push(`speaker:${s}`);
      },
      releaseMedia() {
        mediaLog.push("release");
      }
    });

    const channel = new Map<string, string>();
    const cryptoBridge = {
      async encryptBinding(_peer: string, binding: Parameters<typeof serializeCallBindingForE2EE>[0]) {
        const token = `env:${Math.random().toString(36).slice(2)}`;
        channel.set(token, serializeCallBindingForE2EE(binding));
        return { ciphertext: token, protocolVersion: 2 };
      },
      async decryptBinding(_peer: string, env: { ciphertext: string; protocolVersion: number }) {
        const parsed = parseCallBindingFromE2EE(channel.get(env.ciphertext) ?? "");
        if (!parsed) throw new Error("Missing binding");
        return parsed;
      }
    };

    let lastOffer: { sdp: SdpDescriptionPayload; identityEnvelopeCiphertext: string; identityEnvelopeProtocolVersion: number } | null = null;
    let lastAnswer: { sdp: SdpDescriptionPayload; identityEnvelopeCiphertext: string; identityEnvelopeProtocolVersion: number } | null = null;

    const aliceCtrl = new NarayanCallController({
      localUserId: "alice",
      localDeviceId: "alice_web",
      createPeerConnection: () => alicePc.adapter,
      mediaDevices: mkMedia(),
      cryptoBridge,
      signaling: {
        async sendOffer(p) {
          lastOffer = p;
          events.push(p.iceRestart ? "alice:ice_restart_offer" : "alice:offer");
        },
        async sendAnswer() {},
        async sendIceCandidate() {},
        async sendEnd(p) {
          events.push(`alice:end:${p.reason}`);
        }
      }
    });

    const bobCtrl = new NarayanCallController({
      localUserId: "bob",
      localDeviceId: "bob_android",
      createPeerConnection: () => bobPc.adapter,
      mediaDevices: mkMedia(),
      cryptoBridge,
      signaling: {
        async sendOffer() {},
        async sendAnswer(p) {
          lastAnswer = p;
          events.push("bob:answer");
        },
        async sendIceCandidate() {},
        async sendEnd(p) {
          events.push(`bob:end:${p.reason}`);
        }
      }
    });

    await aliceCtrl.prepareOutgoingCall({
      callId: "c-ctrl-1",
      type: "video",
      peerUserId: "bob",
      peerDeviceId: "bob_android",
      iceServers: []
    });
    await bobCtrl.prepareIncomingCall({
      callId: "c-ctrl-1",
      type: "video",
      peerUserId: "alice",
      peerDeviceId: "alice_web",
      iceServers: []
    });

    await aliceCtrl.sendOffer();
    assert.ok(lastOffer);
    await bobCtrl.handleRemoteOfferAndAnswer(lastOffer);
    assert.ok(lastAnswer);
    await aliceCtrl.handleRemoteAnswer(lastAnswer);

    // Media controls
    assert.equal(aliceCtrl.toggleMute(), true);
    assert.equal(aliceCtrl.toggleCamera(), false);
    assert.equal(await aliceCtrl.switchCamera(), "back");
    assert.equal(await aliceCtrl.setSpeakerMode(true), true);
    assert.ok(mediaLog.includes("mute:true"));
    assert.ok(mediaLog.includes("cam:false"));
    assert.ok(mediaLog.includes("facing:back"));
    assert.ok(mediaLog.includes("speaker:true"));

    // Connected -> ICE disconnect -> automatic ICE restart
    alicePc.emitState("connected");
    assert.equal(aliceCtrl.getState(), "connected");
    alicePc.emitState("disconnected");
    assert.equal(aliceCtrl.getState(), "reconnecting");
    alicePc.emitState("failed");
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(alicePc.iceRestarts, [false, true]);
    assert.ok(events.includes("alice:ice_restart_offer"));

    // End call tracks duration cleanly
    await aliceCtrl.endCall("hangup");
    assert.equal(aliceCtrl.getState(), "ended");
    assert.equal(alicePc.isClosed(), true);
    assert.ok(aliceCtrl.getDurationSeconds() >= 0);

    // Tampered MITM offer causes Bob to terminate with security_mismatch
    const bobMitmPc = createFakePeerConnection(makeFingerprint(303));
    const mitmEvents: string[] = [];
    const bobMitmCtrl = new NarayanCallController({
      localUserId: "bob",
      localDeviceId: "bob_android",
      createPeerConnection: () => bobMitmPc.adapter,
      mediaDevices: mkMedia(),
      cryptoBridge,
      signaling: {
        async sendOffer() {},
        async sendAnswer() {},
        async sendIceCandidate() {},
        async sendEnd(p) {
          mitmEvents.push(p.reason);
        }
      }
    });
    await bobMitmCtrl.prepareIncomingCall({
      callId: "c-ctrl-1",
      type: "audio",
      peerUserId: "alice",
      peerDeviceId: "alice_web",
      iceServers: []
    });
    await assert.rejects(
      () =>
        bobMitmCtrl.handleRemoteOfferAndAnswer({
          sdp: { type: "offer", sdp: makeSdp("offer", makeFingerprint(999), "actpass") },
          identityEnvelopeCiphertext: lastOffer!.identityEnvelopeCiphertext,
          identityEnvelopeProtocolVersion: lastOffer!.identityEnvelopeProtocolVersion
        }),
      CallSecurityError
    );
    assert.deepEqual(mitmEvents, ["security_mismatch"]);
    assert.equal(bobMitmCtrl.getState(), "ended");
  });
});
