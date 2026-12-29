import React, { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ShieldCheck,
  Video,
  VideoOff
} from "lucide-react";
import type { NarayanApiClient } from "@narayan-chat/api-client";
import {
  assertDtlsSrtpSdp,
  computeCallVerificationCode,
  sha256Utf8Hex
} from "@narayan-chat/crypto";
import { SOCKET_EVENTS, type CallType } from "@narayan-chat/shared";

export interface CallModalProps {
  api: NarayanApiClient;
  socket: Socket;
  conversationId: string;
  peerUserId: string;
  peerLabel: string;
  selfUserId: string;
  selfDeviceId: string;
  mode: "outgoing" | "incoming";
  callType: CallType;
  incomingCallId?: string;
  onClose: () => void;
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export function CallModal(props: CallModalProps) {
  const { api, socket, conversationId, peerUserId, peerLabel, selfUserId, selfDeviceId, mode, callType, onClose } =
    props;

  const [status, setStatus] = useState(mode === "outgoing" ? "Initializing secure call…" : "Incoming call");
  const [callId, setCallId] = useState<string | null>(props.incomingCallId ?? null);
  const [sasCode, setSasCode] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(callType === "audio");
  const [error, setError] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [accepted, setAccepted] = useState(mode === "outgoing");

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const signalSeqRef = useRef(0);
  const peerFpRef = useRef<string | null>(null);
  const localFpRef = useRef<string | null>(null);
  const peerDeviceIdRef = useRef<string | null>(null);
  const localIdentityRef = useRef<string | null>(null);
  const peerIdentityRef = useRef<string | null>(null);

  const nextSeq = () => {
    signalSeqRef.current += 1;
    return signalSeqRef.current;
  };

  const cleanupMedia = () => {
    pcRef.current?.close();
    pcRef.current = null;
    for (const track of localStreamRef.current?.getTracks() ?? []) {
      track.stop();
    }
    localStreamRef.current = null;
  };

  const updateSasIfReady = (activeCallId: string) => {
    if (!localFpRef.current || !peerFpRef.current || !peerDeviceIdRef.current) return;
    if (!localIdentityRef.current || !peerIdentityRef.current) return;
    try {
      const code = computeCallVerificationCode({
        callId: activeCallId,
        partyA: {
          userId: selfUserId,
          deviceId: selfDeviceId,
          identityCommitment: localIdentityRef.current,
          dtlsFingerprints: [localFpRef.current]
        },
        partyB: {
          userId: peerUserId,
          deviceId: peerDeviceIdRef.current,
          identityCommitment: peerIdentityRef.current,
          dtlsFingerprints: [peerFpRef.current]
        }
      });
      setSasCode(code);
    } catch {
      // ignore non-fatal SAS compute failure
    }
  };

  const createPeerConnection = async (activeCallId: string): Promise<RTCPeerConnection> => {
    const turn = await api.getTurnCredentials();
    const pc = new RTCPeerConnection({
      iceServers: turn.iceServers as RTCIceServer[],
      iceTransportPolicy: turn.transportPolicy
    });

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: callType === "video"
    });
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
    for (const track of stream.getTracks()) {
      pc.addTrack(track, stream);
    }

    pc.ontrack = (ev) => {
      if (remoteVideoRef.current && ev.streams[0]) {
        remoteVideoRef.current.srcObject = ev.streams[0];
      }
      setStatus("Connected (DTLS-SRTP)");
    };

    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return;
      socket.emit(SOCKET_EVENTS.CALL_ICE, {
        callId: activeCallId,
        signalId: makeId("ice"),
        signalSeq: nextSeq(),
        candidate: {
          candidate: ev.candidate.candidate,
          sdpMid: ev.candidate.sdpMid,
          sdpMLineIndex: ev.candidate.sdpMLineIndex,
          usernameFragment: ev.candidate.usernameFragment
        }
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setStatus("Connected (DTLS-SRTP)");
      } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        setStatus(`Connection ${pc.connectionState}`);
      }
    };

    pcRef.current = pc;
    return pc;
  };

  useEffect(() => {
    const timer =
      status.startsWith("Connected")
        ? setInterval(() => setDurationSec((s) => s + 1), 1000)
        : null;
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [status]);

  useEffect(() => {
    let active = true;

    void Promise.all([
      api.getDeviceKey(selfUserId, selfDeviceId).catch(() => null),
      api.getUserKeys(peerUserId).catch(() => null)
    ]).then(([selfRes, peerRes]) => {
      if (!active) return;
      if (selfRes?.device?.identity) {
        const id = selfRes.device.identity;
        localIdentityRef.current = sha256Utf8Hex(`${id.ed25519PublicKey}:${id.x25519PublicKey}`);
      }
      const peerDev =
        peerRes?.devices.find((d) => d.deviceId === peerDeviceIdRef.current) ??
        peerRes?.devices[0];
      if (peerDev?.identity) {
        const id = peerDev.identity;
        peerIdentityRef.current = sha256Utf8Hex(`${id.ed25519PublicKey}:${id.x25519PublicKey}`);
      }
      if (callId) updateSasIfReady(callId);
    });

    const handleOffer = async (payload: {
      callId: string;
      fromDeviceId?: string;
      sdp: { type: "offer"; sdp: string };
    }) => {
      if (!active || (callId && payload.callId !== callId)) return;
      try {
        if (payload.fromDeviceId) peerDeviceIdRef.current = payload.fromDeviceId;
        const fps = assertDtlsSrtpSdp(payload.sdp.sdp);
        peerFpRef.current = fps[0] ?? null;
        const pc = pcRef.current ?? (await createPeerConnection(payload.callId));
        await pc.setRemoteDescription(payload.sdp);
        const answer = await pc.createAnswer();
        if (!answer.sdp) throw new Error("Empty SDP answer");
        const localFps = assertDtlsSrtpSdp(answer.sdp);
        localFpRef.current = localFps[0] ?? null;
        await pc.setLocalDescription(answer);
        await api.answerCall(payload.callId, { dtlsFingerprint: localFpRef.current ?? undefined });
        socket.emit(SOCKET_EVENTS.CALL_ANSWER, {
          callId: payload.callId,
          signalId: makeId("ans"),
          signalSeq: nextSeq(),
          sdp: { type: "answer", sdp: answer.sdp }
        });
        updateSasIfReady(payload.callId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed handling call offer");
      }
    };

    const handleAnswer = async (payload: {
      callId: string;
      fromDeviceId?: string;
      sdp: { type: "answer"; sdp: string };
    }) => {
      if (!active || !pcRef.current || (callId && payload.callId !== callId)) return;
      try {
        if (payload.fromDeviceId) peerDeviceIdRef.current = payload.fromDeviceId;
        const fps = assertDtlsSrtpSdp(payload.sdp.sdp);
        peerFpRef.current = fps[0] ?? null;
        await pcRef.current.setRemoteDescription(payload.sdp);
        updateSasIfReady(payload.callId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed handling call answer");
      }
    };

    const handleIce = async (payload: {
      callId: string;
      candidate: RTCIceCandidateInit;
    }) => {
      if (!active || !pcRef.current || (callId && payload.callId !== callId)) return;
      try {
        await pcRef.current.addIceCandidate(payload.candidate);
      } catch {
        // Ignore late ICE candidates after negotiation completes
      }
    };

    const handleEnd = () => {
      cleanupMedia();
      onClose();
    };

    socket.on(SOCKET_EVENTS.CALL_OFFER, handleOffer);
    socket.on(SOCKET_EVENTS.CALL_ANSWER, handleAnswer);
    socket.on(SOCKET_EVENTS.CALL_ICE, handleIce);
    socket.on(SOCKET_EVENTS.CALL_END, handleEnd);
    socket.on(SOCKET_EVENTS.CALL_REJECT, handleEnd);
    socket.on(SOCKET_EVENTS.CALL_CANCEL, handleEnd);
    socket.on(SOCKET_EVENTS.CALL_TIMEOUT, handleEnd);

    if (mode === "outgoing") {
      void (async () => {
        try {
          const { call } = await api.createCall({
            conversationId,
            type: callType,
            clientCallId: makeId("call")
          });
          if (!active) return;
          setCallId(call.id);
          setStatus("Ringing…");

          const pc = await createPeerConnection(call.id);
          const offer = await pc.createOffer();
          if (!offer.sdp) throw new Error("Empty SDP offer");
          const fps = assertDtlsSrtpSdp(offer.sdp);
          localFpRef.current = fps[0] ?? null;
          await pc.setLocalDescription(offer);

          socket.emit(SOCKET_EVENTS.CALL_INVITE, {
            callId: call.id,
            conversationId,
            type: callType,
            signalId: makeId("inv"),
            signalSeq: nextSeq(),
            fromDeviceId: selfDeviceId
          });
          socket.emit(SOCKET_EVENTS.CALL_OFFER, {
            callId: call.id,
            signalId: makeId("off"),
            signalSeq: nextSeq(),
            sdp: { type: "offer", sdp: offer.sdp }
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to place WebRTC call");
          setStatus("Call failed");
        }
      })();
    }

    return () => {
      active = false;
      socket.off(SOCKET_EVENTS.CALL_OFFER, handleOffer);
      socket.off(SOCKET_EVENTS.CALL_ANSWER, handleAnswer);
      socket.off(SOCKET_EVENTS.CALL_ICE, handleIce);
      socket.off(SOCKET_EVENTS.CALL_END, handleEnd);
      socket.off(SOCKET_EVENTS.CALL_REJECT, handleEnd);
      socket.off(SOCKET_EVENTS.CALL_CANCEL, handleEnd);
      socket.off(SOCKET_EVENTS.CALL_TIMEOUT, handleEnd);
      cleanupMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAccept = async () => {
    if (!callId) return;
    setAccepted(true);
    setStatus("Connecting…");
    try {
      await createPeerConnection(callId);
      socket.emit(SOCKET_EVENTS.CALL_ACCEPT, {
        callId,
        signalId: makeId("acc"),
        signalSeq: nextSeq()
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Camera/microphone permission denied");
    }
  };

  const handleHangup = async () => {
    if (callId) {
      try {
        await api.endCall(callId, { reason: accepted ? "hangup" : "rejected" });
      } catch {
        // close cleanly regardless
      }
      socket.emit(accepted ? SOCKET_EVENTS.CALL_END : SOCKET_EVENTS.CALL_REJECT, {
        callId,
        signalId: makeId("end"),
        signalSeq: nextSeq(),
        reason: accepted ? "hangup" : "rejected"
      });
    }
    cleanupMedia();
    onClose();
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    for (const track of localStreamRef.current?.getAudioTracks() ?? []) {
      track.enabled = !next;
    }
  };

  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    for (const track of localStreamRef.current?.getVideoTracks() ?? []) {
      track.enabled = !next;
    }
  };

  const mm = String(Math.floor(durationSec / 60)).padStart(2, "0");
  const ss = String(durationSec % 60).padStart(2, "0");

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Secure WebRTC call">
      <div className="modal" style={{ maxWidth: 520, textAlign: "center" }}>
        <h3>{peerLabel}</h3>
        <p style={{ color: "#52605c", fontSize: 13 }}>
          {status} {durationSec > 0 ? `· ${mm}:${ss}` : ""}
        </p>

        {sasCode && (
          <div className="e2ee-banner" style={{ justifyContent: "center", marginBottom: 12 }}>
            <ShieldCheck size={14} color="#0f6b52" />
            <span>
              DTLS-SRTP SAS Verification Code: <strong className="mono">{sasCode}</strong>
            </span>
          </div>
        )}

        {error && <div className="alert alert-error">{error}</div>}

        <div style={{ display: "grid", gridTemplateColumns: callType === "video" ? "1fr 1fr" : "1fr", gap: 8, margin: "12px 0" }}>
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            style={{ width: "100%", borderRadius: 10, background: "#0d1b17", minHeight: callType === "video" ? 180 : 0 }}
          />
          {callType === "video" && (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              style={{ width: "100%", borderRadius: 10, background: "#142722", minHeight: 180 }}
            />
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 12 }}>
          {!accepted && (
            <button type="button" className="btn btn-primary" onClick={() => void handleAccept()}>
              <Phone size={16} />
              Accept
            </button>
          )}
          {accepted && (
            <>
              <button type="button" className="btn btn-secondary" onClick={toggleMic}>
                {micMuted ? <MicOff size={16} /> : <Mic size={16} />}
                {micMuted ? "Unmute" : "Mute"}
              </button>
              {callType === "video" && (
                <button type="button" className="btn btn-secondary" onClick={toggleCam}>
                  {camOff ? <VideoOff size={16} /> : <Video size={16} />}
                  {camOff ? "Camera On" : "Camera Off"}
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            style={{ color: "#b42318", borderColor: "#fecdca" }}
            onClick={() => void handleHangup()}
          >
            <PhoneOff size={16} />
            {accepted ? "Hang up" : "Reject"}
          </button>
        </div>
      </div>
    </div>
  );
}
