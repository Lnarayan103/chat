import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Flag,
  Lock,
  Mic,
  Paperclip,
  Phone,
  Send,
  ShieldCheck,
  Square,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X
} from "lucide-react";
import { parseMediaDescriptorFromE2EE } from "@narayan-chat/crypto";
import type { CallType } from "@narayan-chat/shared";
import { useApp } from "../store/AppContext";
import {
  encryptAndUploadMedia,
  encryptAndUploadVoice,
  startBrowserVoiceRecording,
  type ActiveVoiceRecording
} from "../services/mediaClient";
import { CallModal } from "./CallModal";
import { EncryptedMediaBubble } from "./EncryptedMediaBubble";
import { SafetyNumberModal } from "./SafetyNumberModal";

function formatMsgTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatPane() {
  const {
    session,
    api,
    socket,
    incomingCall,
    clearIncomingCall,
    e2eeNote,
    selectedThread,
    selectThread,
    conversations,
    groups,
    groupDetails,
    messagesByThread,
    typingByConv,
    sendPrivateText,
    sendTyping,
    sendGroupText,
    blockUser,
    reportUser,
    addGroupMember,
    removeGroupMember,
    hasMlsState
  } = useApp();

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [activeCallType, setActiveCallType] = useState<CallType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSafety, setShowSafety] = useState(false);
  const [showGroupDrawer, setShowGroupDrawer] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceRecRef = useRef<ActiveVoiceRecording | null>(null);

  const threadId = selectedThread?.id ?? null;
  const messages = threadId ? (messagesByThread[threadId] ?? []) : [];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, threadId]);

  useEffect(() => {
    setError(null);
    setNotice(null);
  }, [threadId]);

  if (!selectedThread || !session) {
    return (
      <section className="main-pane">
        <div className="empty-pane">
          <div className="empty-icon">
            <Lock size={26} />
          </div>
          <h2>Narayan Chat</h2>
          <p>
            Select a conversation or search a username in the sidebar to start an end-to-end
            encrypted 1:1 Signal chat or an RFC 9420 MLS group.
          </p>
        </div>
      </section>
    );
  }

  const isPrivate = selectedThread.kind === "private";
  const conv = isPrivate ? conversations.find((c) => c.id === selectedThread.id) : null;
  const peerProfile = conv?.participantProfiles?.find((p) => p.id !== session.user.id);
  const peerId = conv?.participants.find((p) => p !== session.user.id) ?? null;
  const peerLabel = peerProfile?.displayName || peerProfile?.username || "Encrypted Contact";
  const grp = !isPrivate ? groups.find((g) => g.id === selectedThread.id) : null;
  const details = !isPrivate ? groupDetails[selectedThread.id] : null;
  const isTyping = isPrivate && conv ? Boolean(typingByConv[conv.id]) : false;

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (isPrivate && conv) {
      sendTyping(conv.id, val.length > 0);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => sendTyping(conv.id, false), 1500);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setError(null);
    setSending(true);
    try {
      if (isPrivate && conv) {
        sendTyping(conv.id, false);
        await sendPrivateText(conv.id, text);
      } else if (grp) {
        await sendGroupText(grp.id, text);
      }
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send encrypted message");
    } finally {
      setSending(false);
    }
  };

  const handleBlock = async () => {
    if (!peerId) return;
    try {
      await blockUser(peerId, "blocked_from_chat");
      setNotice("User blocked. Messaging and calling are now disabled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Block failed");
    }
  };

  const handleReport = async () => {
    if (!peerId) return;
    try {
      await reportUser(peerId, "spam", "Reported from web chat header");
      setNotice("Report submitted without sharing plaintext messages.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report failed");
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !api) return;
    setError(null);
    setUploading(true);
    try {
      const targetId = isPrivate && conv ? conv.id : grp?.id;
      if (!targetId) throw new Error("No active thread selected");
      const { serializedE2EE } = await encryptAndUploadMedia({
        api,
        scope: isPrivate ? "private" : "group",
        targetId,
        file
      });
      if (isPrivate && conv) {
        await sendPrivateText(conv.id, serializedE2EE);
      } else if (grp) {
        await sendGroupText(grp.id, serializedE2EE);
      }
      setNotice("Encrypted file uploaded and key sent inside E2EE envelope.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Encrypted file upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleToggleVoice = async () => {
    if (!api) return;
    setError(null);
    if (recording && voiceRecRef.current) {
      setUploading(true);
      setRecording(false);
      try {
        const rec = await voiceRecRef.current.stop();
        voiceRecRef.current = null;
        const targetId = isPrivate && conv ? conv.id : grp?.id;
        if (!targetId) throw new Error("No active thread selected");
        const { serializedE2EE } = await encryptAndUploadVoice({
          api,
          scope: isPrivate ? "private" : "group",
          targetId,
          audioBytes: rec.audioBytes,
          mimeType: rec.mimeType,
          durationMs: rec.durationMs
        });
        if (isPrivate && conv) {
          await sendPrivateText(conv.id, serializedE2EE);
        } else if (grp) {
          await sendGroupText(grp.id, serializedE2EE);
        }
        setNotice("Encrypted voice note sent.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Voice upload failed");
      } finally {
        setUploading(false);
      }
      return;
    }

    try {
      voiceRecRef.current = await startBrowserVoiceRecording();
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Microphone access denied");
    }
  };

  const handleAddMemberByUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grp || !api || !memberSearch.trim()) return;
    setError(null);
    try {
      const res = await api.searchUsers(memberSearch.trim());
      const target = res.users.find((u) => u.id !== session.user.id);
      if (!target) {
        setError("No active user found matching that username.");
        return;
      }
      await addGroupMember(grp.id, target.id);
      setMemberSearch("");
      setNotice(`Added ${target.displayName} via RFC 9420 MLS Commit.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add member");
    }
  };

  return (
    <section className="main-pane" aria-label="Encrypted conversation">
      <header className="chat-header">
        <div className="chat-header-info">
          <button
            type="button"
            className="btn btn-ghost mobile-back"
            onClick={() => selectThread(null)}
            aria-label="Back to chats"
          >
            <ArrowLeft size={18} />
          </button>
          <div className={`avatar ${!isPrivate ? "avatar-group" : ""}`}>
            {isPrivate ? (
              peerProfile?.avatar ? (
                <img src={peerProfile.avatar} alt={peerLabel} />
              ) : (
                peerLabel.slice(0, 2).toUpperCase()
              )
            ) : (
              <Users size={18} />
            )}
          </div>
          <div>
            <div className="chat-header-title">
              <span>{isPrivate ? peerLabel : grp?.name ?? "Group"}</span>
              <span className="badge">
                <Lock size={10} />
                {isPrivate ? "Signal E2EE" : `MLS e${grp?.currentEpoch ?? 0}`}
              </span>
            </div>
            <div className="chat-header-sub">
              {isPrivate ? (
                isTyping ? (
                  <span style={{ color: "var(--accent)", fontWeight: 600 }}>typing…</span>
                ) : (
                  <span>PQXDH + Double Ratchet</span>
                )
              ) : (
                <span>
                  {details?.devices.filter((d) => d.status === "active").length ?? 1} active devices
                  {grp && !hasMlsState(grp.mlsGroupId) ? " · awaiting local welcome" : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="chat-header-actions">
          {isPrivate && peerId && (
            <>
              <button
                id="btn-audio-call"
                type="button"
                className="btn btn-ghost"
                onClick={() => setActiveCallType("audio")}
                title="Start encrypted audio call"
                aria-label="Start audio call"
              >
                <Phone size={16} />
              </button>
              <button
                id="btn-video-call"
                type="button"
                className="btn btn-ghost"
                onClick={() => setActiveCallType("video")}
                title="Start encrypted video call"
                aria-label="Start video call"
              >
                <Video size={17} />
              </button>
              <button
                id="btn-safety-number"
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowSafety(true)}
                title="Verify safety number"
                aria-label="Verify safety number"
              >
                <ShieldCheck size={17} />
              </button>
              <button
                id="btn-report-user"
                type="button"
                className="btn btn-ghost"
                onClick={() => void handleReport()}
                title="Report user"
                aria-label="Report user"
              >
                <Flag size={16} />
              </button>
              <button
                id="btn-block-user"
                type="button"
                className="btn btn-ghost"
                onClick={() => void handleBlock()}
                title="Block user"
                aria-label="Block user"
              >
                <Ban size={16} />
              </button>
            </>
          )}
          {!isPrivate && grp && (
            <button
              id="btn-group-members"
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowGroupDrawer(true)}
            >
              <Users size={15} />
              <span>Members</span>
            </button>
          )}
        </div>
      </header>

      <div className="messages-scroll" ref={scrollRef}>
        <div className="e2ee-banner">
          <Lock size={12} color="#0f6b52" />
          <span>
            {isPrivate
              ? "Messages are encrypted on your device with Signal Protocol. The server only stores ciphertext."
              : "Messages are encrypted with RFC 9420 MLS group keys. Removed devices lose access to future epochs."}
          </span>
        </div>

        {e2eeNote && <div className="alert alert-warn">{e2eeNote}</div>}
        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}
        {notice && <div className="alert alert-success">{notice}</div>}

        {messages.map((msg) => {
          const isOut = msg.senderId === session.user.id;
          const mediaDescriptor =
            msg.plaintext !== null ? parseMediaDescriptorFromE2EE(msg.plaintext) : null;
          return (
            <div key={msg.id} className={`msg-row ${isOut ? "out" : "in"}`}>
              {!isPrivate && !isOut && (
                <div className="msg-sender">
                  <span className="mono">{msg.senderDeviceId}</span>
                </div>
              )}
              <div className={`msg-bubble ${msg.plaintext === null ? "undecryptable" : ""}`}>
                {mediaDescriptor ? (
                  <EncryptedMediaBubble api={api} descriptor={mediaDescriptor} />
                ) : (
                  msg.plaintext ?? "Encrypted payload (keys from another device or prior session)"
                )}
              </div>
              <div className="msg-meta">
                {msg.expiresAt && (
                  <span title={`Expires ${new Date(msg.expiresAt).toLocaleString()}`}>
                    <Clock size={10} />
                  </span>
                )}
                {msg.epoch !== undefined && <span>e{msg.epoch}</span>}
                <span>{formatMsgTime(msg.createdAt)}</span>
                {isOut &&
                  (msg.status === "read" ? (
                    <CheckCheck size={13} color="#0f6b52" />
                  ) : msg.status === "delivered" ? (
                    <CheckCheck size={13} />
                  ) : (
                    <Check size={12} />
                  ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="composer-wrap">
        <form className="composer" onSubmit={handleSend}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            style={{ display: "none" }}
            onChange={(e) => void handleFileSelected(e)}
          />
          <button
            id="chat-attach-btn"
            type="button"
            className="btn btn-ghost"
            disabled={uploading || sending}
            onClick={() => fileInputRef.current?.click()}
            title="Encrypt & attach file (image, video, PDF, DOCX)"
            aria-label="Attach encrypted file"
          >
            <Paperclip size={17} />
          </button>
          <button
            id="chat-voice-btn"
            type="button"
            className="btn btn-ghost"
            disabled={uploading || sending}
            onClick={() => void handleToggleVoice()}
            title={recording ? "Stop & send encrypted voice note" : "Record encrypted voice note"}
            aria-label={recording ? "Stop voice recording" : "Record voice note"}
            style={recording ? { color: "#b42318" } : undefined}
          >
            {recording ? <Square size={16} /> : <Mic size={17} />}
          </button>
          <input
            id="chat-composer-input"
            placeholder={
              uploading
                ? "Encrypting & uploading…"
                : recording
                  ? "Recording voice note… click stop to send"
                  : isPrivate
                    ? `Message ${peerLabel} (E2EE)…`
                    : `Message ${grp?.name ?? "group"} (MLS)…`
            }
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            disabled={sending || uploading}
          />
          <button
            id="chat-send-btn"
            type="submit"
            className="send-btn"
            disabled={sending || uploading || !draft.trim()}
            aria-label="Send encrypted message"
          >
            <Send size={17} />
          </button>
        </form>
      </div>

      {showSafety && peerId && (
        <SafetyNumberModal
          peerUserId={peerId}
          peerLabel={peerLabel}
          onClose={() => setShowSafety(false)}
        />
      )}

      {(activeCallType || (incomingCall && incomingCall.conversationId === conv?.id)) &&
        api &&
        socket &&
        conv &&
        peerId && (
          <CallModal
            api={api}
            socket={socket}
            conversationId={conv.id}
            peerUserId={peerId}
            peerLabel={peerLabel}
            selfUserId={session.user.id}
            selfDeviceId={session.device.deviceId}
            mode={activeCallType ? "outgoing" : "incoming"}
            callType={activeCallType ?? incomingCall?.callType ?? "audio"}
            incomingCallId={activeCallType ? undefined : incomingCall?.callId}
            onClose={() => {
              setActiveCallType(null);
              clearIncomingCall();
            }}
          />
        )}

      {showGroupDrawer && grp && details && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="MLS group members">
          <div className="modal">
            <div className="modal-header">
              <h3>{grp.name} — MLS Devices</h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowGroupDrawer(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddMemberByUsername} style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <input
                className="input"
                placeholder="Username to add…"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
              />
              <button type="submit" className="btn btn-primary">
                <UserPlus size={15} />
                Add
              </button>
            </form>

            {details.devices.map((d) => (
              <div key={`${d.userId}:${d.deviceId}`} className="device-row">
                <div>
                  <div style={{ fontWeight: 600 }} className="mono">
                    {d.deviceId}
                  </div>
                  <div className="device-badges">
                    <span className="badge badge-neutral">leaf #{d.leafIndex}</span>
                    <span
                      className={`badge ${
                        d.status === "active" ? "" : "badge-danger"
                      }`}
                    >
                      {d.status}
                    </span>
                    <span className="badge badge-neutral">joined e{d.joinedAtEpoch}</span>
                  </div>
                </div>
                {d.status === "active" && d.deviceId !== session.device.deviceId && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      void removeGroupMember(grp.id, d.userId, d.deviceId, d.leafIndex)
                    }
                  >
                    <UserMinus size={14} />
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
