import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@open-e2ee/signal-protocol-sdk/encoding";
import type {
  CallEndReason,
  CallIdentityBindingPayload,
  CallType,
  IceCandidatePayload,
  IceServerConfigDTO,
  SdpDescriptionPayload
} from "@narayan-chat/shared";

const FINGERPRINT_REGEX = /^a=fingerprint:sha-256\s+(([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2})\s*$/gm;
const SETUP_REGEX = /^a=setup:(actpass|active|passive)\s*$/m;
const textEncoder = new TextEncoder();

export class CallSecurityError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "CallSecurityError";
    this.code = code;
  }
}

export function sha256Utf8Hex(input: string): string {
  return bytesToHex(sha256(textEncoder.encode(input)));
}

/**
 * Extracts and normalizes all SHA-256 DTLS certificate fingerprints from an SDP string.
 */
export function extractDtlsFingerprints(sdp: string): string[] {
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  FINGERPRINT_REGEX.lastIndex = 0;
  while ((match = FINGERPRINT_REGEX.exec(sdp)) !== null) {
    const fp = match[1]?.toUpperCase();
    if (fp) seen.add(fp);
  }
  return Array.from(seen).sort();
}

/**
 * Verifies an SDP enforces DTLS-SRTP (SHA-256 fingerprint + DTLS setup role).
 * Rejects unencrypted SDPs or malformed DTLS negotiation attributes.
 */
export function assertDtlsSrtpSdp(sdp: string): string[] {
  const fingerprints = extractDtlsFingerprints(sdp);
  if (fingerprints.length === 0) {
    throw new CallSecurityError(
      "DTLS_FINGERPRINT_MISSING",
      "SDP does not contain a SHA-256 DTLS fingerprint; unencrypted media is rejected"
    );
  }
  if (!SETUP_REGEX.test(sdp)) {
    throw new CallSecurityError(
      "DTLS_SETUP_MISSING",
      "SDP does not contain a valid DTLS a=setup attribute"
    );
  }
  return fingerprints;
}

/**
 * Builds the canonical identity-binding payload for a local WebRTC SDP.
 * Callers MUST encrypt this payload inside their established Signal 1:1 E2EE session
 * (NOT send it in plaintext over signaling) so a malicious signaling server cannot
 * swap DTLS fingerprints and perform a media MITM attack.
 */
export function createCallSdpBinding(params: {
  callId: string;
  role: "caller" | "callee";
  userId: string;
  deviceId: string;
  peerUserId: string;
  peerDeviceId: string;
  sdp: string;
  issuedAt?: string;
}): CallIdentityBindingPayload {
  const dtlsFingerprints = assertDtlsSrtpSdp(params.sdp);
  return {
    version: 1,
    callId: params.callId,
    role: params.role,
    userId: params.userId,
    deviceId: params.deviceId,
    peerUserId: params.peerUserId,
    peerDeviceId: params.peerDeviceId,
    dtlsFingerprints,
    sdpSha256: sha256Utf8Hex(params.sdp),
    issuedAt: params.issuedAt ?? new Date().toISOString()
  };
}

export function serializeCallBindingForE2EE(binding: CallIdentityBindingPayload): string {
  return JSON.stringify({ _kind: "narayan:call-binding:v1", ...binding });
}

export function parseCallBindingFromE2EE(plaintext: string): CallIdentityBindingPayload | null {
  try {
    const parsed = JSON.parse(plaintext) as Record<string, unknown>;
    if (
      parsed._kind !== "narayan:call-binding:v1" ||
      parsed.version !== 1 ||
      typeof parsed.callId !== "string" ||
      (parsed.role !== "caller" && parsed.role !== "callee") ||
      typeof parsed.userId !== "string" ||
      typeof parsed.deviceId !== "string" ||
      typeof parsed.peerUserId !== "string" ||
      typeof parsed.peerDeviceId !== "string" ||
      !Array.isArray(parsed.dtlsFingerprints) ||
      typeof parsed.sdpSha256 !== "string" ||
      typeof parsed.issuedAt !== "string"
    ) {
      return null;
    }
    const fps = parsed.dtlsFingerprints.filter((v): v is string => typeof v === "string");
    if (fps.length === 0) return null;
    return {
      version: 1,
      callId: parsed.callId,
      role: parsed.role,
      userId: parsed.userId,
      deviceId: parsed.deviceId,
      peerUserId: parsed.peerUserId,
      peerDeviceId: parsed.peerDeviceId,
      dtlsFingerprints: fps.map((f) => f.toUpperCase()).sort(),
      sdpSha256: parsed.sdpSha256,
      issuedAt: parsed.issuedAt
    };
  } catch {
    return null;
  }
}

/**
 * Verifies a remote SDP received over untrusted Socket.IO signaling against the
 * Signal-E2EE-authenticated binding payload from the peer device.
 */
export function verifyCallSdpBinding(params: {
  receivedSdp: string;
  binding: CallIdentityBindingPayload;
  expectedCallId: string;
  expectedRole: "caller" | "callee";
  expectedUserId: string;
  expectedDeviceId: string;
  expectedPeerUserId: string;
  expectedPeerDeviceId: string;
  maxAgeMs?: number;
}): { dtlsFingerprints: string[] } {
  const actualFingerprints = assertDtlsSrtpSdp(params.receivedSdp);
  const { binding } = params;

  if (binding.version !== 1) {
    throw new CallSecurityError("UNSUPPORTED_BINDING", "Unsupported call binding version");
  }
  if (
    binding.callId !== params.expectedCallId ||
    binding.role !== params.expectedRole ||
    binding.userId !== params.expectedUserId ||
    binding.deviceId !== params.expectedDeviceId ||
    binding.peerUserId !== params.expectedPeerUserId ||
    binding.peerDeviceId !== params.expectedPeerDeviceId
  ) {
    throw new CallSecurityError(
      "CALL_IDENTITY_MISMATCH",
      "Authenticated call binding does not match expected call participants or devices"
    );
  }

  const maxAgeMs = params.maxAgeMs ?? 5 * 60 * 1000;
  const issuedMs = Date.parse(binding.issuedAt);
  if (!Number.isFinite(issuedMs) || Math.abs(Date.now() - issuedMs) > maxAgeMs) {
    throw new CallSecurityError("BINDING_STALE", "Call identity binding timestamp is expired or invalid");
  }

  const expectedFingerprints = Array.from(
    new Set(binding.dtlsFingerprints.map((f) => f.toUpperCase()))
  ).sort();

  if (
    expectedFingerprints.length !== actualFingerprints.length ||
    expectedFingerprints.some((fp, idx) => fp !== actualFingerprints[idx])
  ) {
    throw new CallSecurityError(
      "DTLS_FINGERPRINT_MISMATCH",
      "Received SDP DTLS fingerprint does not match Signal-authenticated participant fingerprint (possible MITM attack)"
    );
  }

  // Exact SDP digest also prevents signaling server from injecting unauthenticated media lines
  const actualSdpHash = sha256Utf8Hex(params.receivedSdp);
  if (actualSdpHash !== binding.sdpSha256) {
    throw new CallSecurityError(
      "SDP_DIGEST_MISMATCH",
      "Received SDP payload was altered in transit after Signal-authenticated binding"
    );
  }

  return { dtlsFingerprints: actualFingerprints };
}

/**
 * Computes a symmetric, human-comparable Short Authentication String (SAS) 6-digit
 * verification code bound to both Signal identity commitments and both DTLS fingerprints.
 */
export function computeCallVerificationCode(params: {
  callId: string;
  partyA: { userId: string; deviceId: string; identityCommitment: string; dtlsFingerprints: string[] };
  partyB: { userId: string; deviceId: string; identityCommitment: string; dtlsFingerprints: string[] };
}): string {
  const serializeParty = (p: {
    userId: string;
    deviceId: string;
    identityCommitment: string;
    dtlsFingerprints: string[];
  }) =>
    [
      p.userId,
      p.deviceId,
      p.identityCommitment.toLowerCase(),
      ...Array.from(new Set(p.dtlsFingerprints.map((f) => f.toUpperCase()))).sort()
    ].join("|");

  const [first, second] = [serializeParty(params.partyA), serializeParty(params.partyB)].sort();
  const digest = sha256(textEncoder.encode(`narayan-call-sas-v1|${params.callId}|${first}|${second}`));
  const view = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const code = view.getUint32(0, false) % 1_000_000;
  return code.toString().padStart(6, "0");
}

// --- Platform-neutral WebRTC Controller (Web Browser, React Native WebRTC, Node test adapter) ---

export type CallControllerState =
  | "idle"
  | "outgoing_ringing"
  | "incoming_ringing"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "ended";

export type CameraFacing = "front" | "back";

export interface CallMediaState {
  muted: boolean;
  cameraEnabled: boolean;
  cameraFacing: CameraFacing;
  speakerEnabled: boolean;
}

export interface RtcPeerConnectionAdapter {
  createOffer(options?: { iceRestart?: boolean }): Promise<SdpDescriptionPayload>;
  createAnswer(): Promise<SdpDescriptionPayload>;
  setLocalDescription(description: SdpDescriptionPayload): Promise<void>;
  setRemoteDescription(description: SdpDescriptionPayload): Promise<void>;
  addIceCandidate(candidate: IceCandidatePayload): Promise<void>;
  close(): void;
  onIceCandidate(cb: (candidate: IceCandidatePayload) => void): void;
  onConnectionStateChange(cb: (state: "new" | "connecting" | "connected" | "disconnected" | "failed" | "closed") => void): void;
}

export interface MediaDeviceAdapter {
  acquireMedia(type: CallType, facing: CameraFacing): Promise<void>;
  setMicrophoneMuted(muted: boolean): void;
  setCameraEnabled(enabled: boolean): void;
  switchCamera(targetFacing: CameraFacing): Promise<void>;
  setSpeakerEnabled(enabled: boolean): Promise<void>;
  releaseMedia(): void;
}

export interface CallCryptoBridge {
  encryptBinding(peerUserId: string, binding: CallIdentityBindingPayload): Promise<{
    ciphertext: string;
    protocolVersion: number;
  }>;
  decryptBinding(peerUserId: string, envelope: {
    ciphertext: string;
    protocolVersion: number;
  }): Promise<CallIdentityBindingPayload>;
}

export interface CallSignalingTransport {
  sendOffer(payload: {
    callId: string;
    sdp: SdpDescriptionPayload;
    iceRestart: boolean;
    identityEnvelopeCiphertext: string;
    identityEnvelopeProtocolVersion: number;
  }): Promise<void>;
  sendAnswer(payload: {
    callId: string;
    sdp: SdpDescriptionPayload;
    identityEnvelopeCiphertext: string;
    identityEnvelopeProtocolVersion: number;
  }): Promise<void>;
  sendIceCandidate(payload: { callId: string; candidate: IceCandidatePayload }): Promise<void>;
  sendEnd(payload: { callId: string; reason: CallEndReason }): Promise<void>;
}

export interface NarayanCallControllerOptions {
  localUserId: string;
  localDeviceId: string;
  createPeerConnection: (config: {
    iceServers: IceServerConfigDTO[];
    iceTransportPolicy: "all" | "relay";
  }) => RtcPeerConnectionAdapter;
  mediaDevices: MediaDeviceAdapter;
  signaling: CallSignalingTransport;
  cryptoBridge: CallCryptoBridge;
  onStateChange?: (state: CallControllerState) => void;
  onSecurityError?: (error: CallSecurityError) => void;
}

/**
 * Coordinates 1:1 WebRTC session setup, DTLS-SRTP Signal identity binding,
 * mute/camera/front-back/speaker controls, ICE restart recovery, and call duration tracking.
 */
export class NarayanCallController {
  private readonly opts: NarayanCallControllerOptions;
  private state: CallControllerState = "idle";
  private pc: RtcPeerConnectionAdapter | null = null;
  private callId: string | null = null;
  private callType: CallType = "audio";
  private role: "caller" | "callee" | null = null;
  private peerUserId: string | null = null;
  private peerDeviceId: string | null = null;
  private connectedAtMs: number | null = null;
  private endedAtMs: number | null = null;
  private mediaState: CallMediaState = {
    muted: false,
    cameraEnabled: false,
    cameraFacing: "front",
    speakerEnabled: false
  };
  private localDtlsFingerprints: string[] = [];
  private remoteDtlsFingerprints: string[] = [];
  private pendingCandidates: IceCandidatePayload[] = [];
  private hasRemoteDescription = false;

  constructor(opts: NarayanCallControllerOptions) {
    this.opts = opts;
  }

  getState(): CallControllerState {
    return this.state;
  }

  getMediaState(): CallMediaState {
    return { ...this.mediaState };
  }

  getFingerprints(): { local: string[]; remote: string[] } {
    return {
      local: [...this.localDtlsFingerprints],
      remote: [...this.remoteDtlsFingerprints]
    };
  }

  getDurationSeconds(nowMs = Date.now()): number {
    if (this.connectedAtMs === null) return 0;
    const end = this.endedAtMs ?? nowMs;
    return Math.max(0, Math.floor((end - this.connectedAtMs) / 1000));
  }

  private setState(next: CallControllerState): void {
    this.state = next;
    this.opts.onStateChange?.(next);
  }

  private async setupPeerConnection(
    iceServers: IceServerConfigDTO[],
    forceRelay = false
  ): Promise<RtcPeerConnectionAdapter> {
    const pc = this.opts.createPeerConnection({
      iceServers,
      iceTransportPolicy: forceRelay ? "relay" : "all"
    });
    pc.onIceCandidate((candidate) => {
      if (this.callId) {
        void this.opts.signaling.sendIceCandidate({ callId: this.callId, candidate });
      }
    });
    pc.onConnectionStateChange((connState) => {
      if (connState === "connected") {
        if (this.connectedAtMs === null) {
          this.connectedAtMs = Date.now();
        }
        this.setState("connected");
      } else if (connState === "disconnected") {
        this.setState("reconnecting");
      } else if (connState === "failed") {
        if (this.state === "connected" || this.state === "reconnecting") {
          void this.triggerIceRestart();
        }
      } else if (connState === "closed" && this.state !== "ended") {
        this.endedAtMs = Date.now();
        this.setState("ended");
      }
    });
    this.pc = pc;
    return pc;
  }

  async prepareOutgoingCall(params: {
    callId: string;
    type: CallType;
    peerUserId: string;
    peerDeviceId: string;
    iceServers: IceServerConfigDTO[];
    forceRelay?: boolean;
  }): Promise<void> {
    this.callId = params.callId;
    this.callType = params.type;
    this.role = "caller";
    this.peerUserId = params.peerUserId;
    this.peerDeviceId = params.peerDeviceId;
    this.connectedAtMs = null;
    this.endedAtMs = null;
    this.hasRemoteDescription = false;
    this.pendingCandidates = [];
    this.mediaState = {
      muted: false,
      cameraEnabled: params.type === "video",
      cameraFacing: "front",
      speakerEnabled: params.type === "video"
    };

    await this.opts.mediaDevices.acquireMedia(params.type, this.mediaState.cameraFacing);
    await this.setupPeerConnection(params.iceServers, params.forceRelay);
    this.setState("outgoing_ringing");
  }

  async sendOffer(iceRestart = false): Promise<SdpDescriptionPayload> {
    if (!this.pc || !this.callId || !this.peerUserId || !this.peerDeviceId) {
      throw new Error("Outgoing call is not initialized");
    }
    const offer = await this.pc.createOffer({ iceRestart });
    const fps = assertDtlsSrtpSdp(offer.sdp);
    this.localDtlsFingerprints = fps;
    await this.pc.setLocalDescription(offer);

    const binding = createCallSdpBinding({
      callId: this.callId,
      role: "caller",
      userId: this.opts.localUserId,
      deviceId: this.opts.localDeviceId,
      peerUserId: this.peerUserId,
      peerDeviceId: this.peerDeviceId,
      sdp: offer.sdp
    });
    const env = await this.opts.cryptoBridge.encryptBinding(this.peerUserId, binding);

    await this.opts.signaling.sendOffer({
      callId: this.callId,
      sdp: offer,
      iceRestart,
      identityEnvelopeCiphertext: env.ciphertext,
      identityEnvelopeProtocolVersion: env.protocolVersion
    });

    this.setState(iceRestart ? "reconnecting" : "connecting");
    return offer;
  }

  async prepareIncomingCall(params: {
    callId: string;
    type: CallType;
    peerUserId: string;
    peerDeviceId: string;
    iceServers: IceServerConfigDTO[];
    forceRelay?: boolean;
  }): Promise<void> {
    this.callId = params.callId;
    this.callType = params.type;
    this.role = "callee";
    this.peerUserId = params.peerUserId;
    this.peerDeviceId = params.peerDeviceId;
    this.connectedAtMs = null;
    this.endedAtMs = null;
    this.hasRemoteDescription = false;
    this.pendingCandidates = [];
    this.mediaState = {
      muted: false,
      cameraEnabled: params.type === "video",
      cameraFacing: "front",
      speakerEnabled: params.type === "video"
    };

    await this.opts.mediaDevices.acquireMedia(params.type, this.mediaState.cameraFacing);
    await this.setupPeerConnection(params.iceServers, params.forceRelay);
    this.setState("incoming_ringing");
  }

  async handleRemoteOfferAndAnswer(params: {
    sdp: SdpDescriptionPayload;
    identityEnvelopeCiphertext: string;
    identityEnvelopeProtocolVersion: number;
  }): Promise<SdpDescriptionPayload> {
    if (!this.pc || !this.callId || !this.peerUserId || !this.peerDeviceId) {
      throw new Error("Incoming call is not initialized");
    }

    try {
      const binding = await this.opts.cryptoBridge.decryptBinding(this.peerUserId, {
        ciphertext: params.identityEnvelopeCiphertext,
        protocolVersion: params.identityEnvelopeProtocolVersion
      });
      const verified = verifyCallSdpBinding({
        receivedSdp: params.sdp.sdp,
        binding,
        expectedCallId: this.callId,
        expectedRole: "caller",
        expectedUserId: this.peerUserId,
        expectedDeviceId: this.peerDeviceId,
        expectedPeerUserId: this.opts.localUserId,
        expectedPeerDeviceId: this.opts.localDeviceId
      });
      this.remoteDtlsFingerprints = verified.dtlsFingerprints;
    } catch (err) {
      const secErr =
        err instanceof CallSecurityError
          ? err
          : new CallSecurityError("IDENTITY_DECRYPT_FAILED", "Failed to verify Signal-authenticated call binding");
      this.opts.onSecurityError?.(secErr);
      await this.endCall("security_mismatch");
      throw secErr;
    }

    await this.pc.setRemoteDescription(params.sdp);
    this.hasRemoteDescription = true;
    await this.flushPendingCandidates();

    const answer = await this.pc.createAnswer();
    this.localDtlsFingerprints = assertDtlsSrtpSdp(answer.sdp);
    await this.pc.setLocalDescription(answer);

    const answerBinding = createCallSdpBinding({
      callId: this.callId,
      role: "callee",
      userId: this.opts.localUserId,
      deviceId: this.opts.localDeviceId,
      peerUserId: this.peerUserId,
      peerDeviceId: this.peerDeviceId,
      sdp: answer.sdp
    });
    const env = await this.opts.cryptoBridge.encryptBinding(this.peerUserId, answerBinding);

    await this.opts.signaling.sendAnswer({
      callId: this.callId,
      sdp: answer,
      identityEnvelopeCiphertext: env.ciphertext,
      identityEnvelopeProtocolVersion: env.protocolVersion
    });

    this.setState("connecting");
    return answer;
  }

  async handleRemoteAnswer(params: {
    sdp: SdpDescriptionPayload;
    identityEnvelopeCiphertext: string;
    identityEnvelopeProtocolVersion: number;
  }): Promise<void> {
    if (!this.pc || !this.callId || !this.peerUserId || !this.peerDeviceId) {
      throw new Error("Outgoing call is not initialized");
    }

    try {
      const binding = await this.opts.cryptoBridge.decryptBinding(this.peerUserId, {
        ciphertext: params.identityEnvelopeCiphertext,
        protocolVersion: params.identityEnvelopeProtocolVersion
      });
      const verified = verifyCallSdpBinding({
        receivedSdp: params.sdp.sdp,
        binding,
        expectedCallId: this.callId,
        expectedRole: "callee",
        expectedUserId: this.peerUserId,
        expectedDeviceId: this.peerDeviceId,
        expectedPeerUserId: this.opts.localUserId,
        expectedPeerDeviceId: this.opts.localDeviceId
      });
      this.remoteDtlsFingerprints = verified.dtlsFingerprints;
    } catch (err) {
      const secErr =
        err instanceof CallSecurityError
          ? err
          : new CallSecurityError("IDENTITY_DECRYPT_FAILED", "Failed to verify Signal-authenticated call answer binding");
      this.opts.onSecurityError?.(secErr);
      await this.endCall("security_mismatch");
      throw secErr;
    }

    await this.pc.setRemoteDescription(params.sdp);
    this.hasRemoteDescription = true;
    await this.flushPendingCandidates();
  }

  async addRemoteIceCandidate(candidate: IceCandidatePayload): Promise<void> {
    if (!this.pc || !this.hasRemoteDescription) {
      this.pendingCandidates.push(candidate);
      return;
    }
    await this.pc.addIceCandidate(candidate);
  }

  private async flushPendingCandidates(): Promise<void> {
    if (!this.pc) return;
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const candidate of queued) {
      await this.pc.addIceCandidate(candidate);
    }
  }

  async triggerIceRestart(): Promise<SdpDescriptionPayload | null> {
    if (!this.pc || this.role !== "caller" || this.state === "ended") {
      return null;
    }
    return await this.sendOffer(true);
  }

  toggleMute(): boolean {
    const next = !this.mediaState.muted;
    this.mediaState.muted = next;
    this.opts.mediaDevices.setMicrophoneMuted(next);
    return next;
  }

  toggleCamera(): boolean {
    if (this.callType !== "video") {
      return false;
    }
    const next = !this.mediaState.cameraEnabled;
    this.mediaState.cameraEnabled = next;
    this.opts.mediaDevices.setCameraEnabled(next);
    return next;
  }

  async switchCamera(): Promise<CameraFacing> {
    if (this.callType !== "video") {
      return this.mediaState.cameraFacing;
    }
    const next: CameraFacing = this.mediaState.cameraFacing === "front" ? "back" : "front";
    await this.opts.mediaDevices.switchCamera(next);
    this.mediaState.cameraFacing = next;
    return next;
  }

  async setSpeakerMode(enabled: boolean): Promise<boolean> {
    await this.opts.mediaDevices.setSpeakerEnabled(enabled);
    this.mediaState.speakerEnabled = enabled;
    return enabled;
  }

  async endCall(reason: CallEndReason = "hangup", notifyRemote = true): Promise<void> {
    if (this.state === "ended") {
      return;
    }
    const activeCallId = this.callId;
    this.endedAtMs = Date.now();
    this.pc?.close();
    this.pc = null;
    this.opts.mediaDevices.releaseMedia();
    this.pendingCandidates = [];
    this.hasRemoteDescription = false;
    this.setState("ended");

    if (notifyRemote && activeCallId) {
      await this.opts.signaling.sendEnd({ callId: activeCallId, reason });
    }
  }
}
