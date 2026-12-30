import type { CallEndReason, CallIdentityBindingPayload, CallType, IceCandidatePayload, IceServerConfigDTO, SdpDescriptionPayload } from "@narayan-chat/shared";
export declare class CallSecurityError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare function sha256Utf8Hex(input: string): string;
/**
 * Extracts and normalizes all SHA-256 DTLS certificate fingerprints from an SDP string.
 */
export declare function extractDtlsFingerprints(sdp: string): string[];
/**
 * Verifies an SDP enforces DTLS-SRTP (SHA-256 fingerprint + DTLS setup role).
 * Rejects unencrypted SDPs or malformed DTLS negotiation attributes.
 */
export declare function assertDtlsSrtpSdp(sdp: string): string[];
/**
 * Builds the canonical identity-binding payload for a local WebRTC SDP.
 * Callers MUST encrypt this payload inside their established Signal 1:1 E2EE session
 * (NOT send it in plaintext over signaling) so a malicious signaling server cannot
 * swap DTLS fingerprints and perform a media MITM attack.
 */
export declare function createCallSdpBinding(params: {
    callId: string;
    role: "caller" | "callee";
    userId: string;
    deviceId: string;
    peerUserId: string;
    peerDeviceId: string;
    sdp: string;
    issuedAt?: string;
}): CallIdentityBindingPayload;
export declare function serializeCallBindingForE2EE(binding: CallIdentityBindingPayload): string;
export declare function parseCallBindingFromE2EE(plaintext: string): CallIdentityBindingPayload | null;
/**
 * Verifies a remote SDP received over untrusted Socket.IO signaling against the
 * Signal-E2EE-authenticated binding payload from the peer device.
 */
export declare function verifyCallSdpBinding(params: {
    receivedSdp: string;
    binding: CallIdentityBindingPayload;
    expectedCallId: string;
    expectedRole: "caller" | "callee";
    expectedUserId: string;
    expectedDeviceId: string;
    expectedPeerUserId: string;
    expectedPeerDeviceId: string;
    maxAgeMs?: number;
}): {
    dtlsFingerprints: string[];
};
/**
 * Computes a symmetric, human-comparable Short Authentication String (SAS) 6-digit
 * verification code bound to both Signal identity commitments and both DTLS fingerprints.
 */
export declare function computeCallVerificationCode(params: {
    callId: string;
    partyA: {
        userId: string;
        deviceId: string;
        identityCommitment: string;
        dtlsFingerprints: string[];
    };
    partyB: {
        userId: string;
        deviceId: string;
        identityCommitment: string;
        dtlsFingerprints: string[];
    };
}): string;
export type CallControllerState = "idle" | "outgoing_ringing" | "incoming_ringing" | "connecting" | "connected" | "reconnecting" | "ended";
export type CameraFacing = "front" | "back";
export interface CallMediaState {
    muted: boolean;
    cameraEnabled: boolean;
    cameraFacing: CameraFacing;
    speakerEnabled: boolean;
}
export interface RtcPeerConnectionAdapter {
    createOffer(options?: {
        iceRestart?: boolean;
    }): Promise<SdpDescriptionPayload>;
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
    sendIceCandidate(payload: {
        callId: string;
        candidate: IceCandidatePayload;
    }): Promise<void>;
    sendEnd(payload: {
        callId: string;
        reason: CallEndReason;
    }): Promise<void>;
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
export declare class NarayanCallController {
    private readonly opts;
    private state;
    private pc;
    private callId;
    private callType;
    private role;
    private peerUserId;
    private peerDeviceId;
    private connectedAtMs;
    private endedAtMs;
    private mediaState;
    private localDtlsFingerprints;
    private remoteDtlsFingerprints;
    private pendingCandidates;
    private hasRemoteDescription;
    constructor(opts: NarayanCallControllerOptions);
    getState(): CallControllerState;
    getMediaState(): CallMediaState;
    getFingerprints(): {
        local: string[];
        remote: string[];
    };
    getDurationSeconds(nowMs?: number): number;
    private setState;
    private setupPeerConnection;
    prepareOutgoingCall(params: {
        callId: string;
        type: CallType;
        peerUserId: string;
        peerDeviceId: string;
        iceServers: IceServerConfigDTO[];
        forceRelay?: boolean;
    }): Promise<void>;
    sendOffer(iceRestart?: boolean): Promise<SdpDescriptionPayload>;
    prepareIncomingCall(params: {
        callId: string;
        type: CallType;
        peerUserId: string;
        peerDeviceId: string;
        iceServers: IceServerConfigDTO[];
        forceRelay?: boolean;
    }): Promise<void>;
    handleRemoteOfferAndAnswer(params: {
        sdp: SdpDescriptionPayload;
        identityEnvelopeCiphertext: string;
        identityEnvelopeProtocolVersion: number;
    }): Promise<SdpDescriptionPayload>;
    handleRemoteAnswer(params: {
        sdp: SdpDescriptionPayload;
        identityEnvelopeCiphertext: string;
        identityEnvelopeProtocolVersion: number;
    }): Promise<void>;
    addRemoteIceCandidate(candidate: IceCandidatePayload): Promise<void>;
    private flushPendingCandidates;
    triggerIceRestart(): Promise<SdpDescriptionPayload | null>;
    toggleMute(): boolean;
    toggleCamera(): boolean;
    switchCamera(): Promise<CameraFacing>;
    setSpeakerMode(enabled: boolean): Promise<boolean>;
    endCall(reason?: CallEndReason, notifyRemote?: boolean): Promise<void>;
}
//# sourceMappingURL=index.d.ts.map