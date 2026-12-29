import React, { useEffect, useState } from "react";
import {
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Smartphone,
  Users,
  X
} from "lucide-react";
import type { PublicUserDTO } from "@narayan-chat/shared";
import { useApp } from "../store/AppContext";

function formatShortTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function Sidebar() {
  const {
    session,
    api,
    connected,
    activeTab,
    setActiveTab,
    selectedThread,
    selectThread,
    conversations,
    groups,
    startPrivateChat,
    createGroup,
    logout
  } = useApp();

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PublicUserDTO[]>([]);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!api || query.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      api
        .searchUsers(query.trim())
        .then((res) => {
          if (!active) return;
          setSearchResults(res.users.filter((u) => u.id !== session?.user.id));
        })
        .catch(() => {
          if (active) setSearchResults([]);
        });
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, query, session?.user.id]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setModalError(null);
    setBusy(true);
    try {
      await createGroup(groupName.trim(), groupDesc.trim());
      setGroupName("");
      setGroupDesc("");
      setShowNewGroup(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to create MLS group");
    } finally {
      setBusy(false);
    }
  };

  if (!session) return null;

  const getPeerLabel = (conv: (typeof conversations)[number]) => {
    const peerProfile = conv.participantProfiles?.find((p) => p.id !== session.user.id);
    return peerProfile?.displayName || peerProfile?.username || "Encrypted Chat";
  };

  const getPeerAvatar = (conv: (typeof conversations)[number]) => {
    return conv.participantProfiles?.find((p) => p.id !== session.user.id)?.avatar ?? null;
  };

  return (
    <aside className="sidebar" aria-label="Sidebar navigation">
      <div className="sidebar-top">
        <div className="user-chip">
          <div className="avatar avatar-sm">
            {session.user.avatar ? (
              <img src={session.user.avatar} alt={session.user.displayName} />
            ) : (
              getInitials(session.user.displayName)
            )}
          </div>
          <div className="user-chip-meta">
            <div className="user-chip-name">{session.user.displayName}</div>
            <div className="conn-status">
              <span className={`conn-dot ${connected ? "online" : ""}`} />
              <span>{connected ? "Connected · E2EE" : "Reconnecting…"}</span>
            </div>
          </div>
        </div>
        <button
          id="btn-logout"
          type="button"
          className="btn btn-ghost"
          onClick={() => void logout()}
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut size={16} />
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Primary sections">
        <button
          id="nav-chats"
          type="button"
          className={`nav-pill ${activeTab === "chats" ? "active" : ""}`}
          onClick={() => setActiveTab("chats")}
        >
          <MessageSquare size={16} />
          <span>Chats</span>
        </button>
        <button
          id="nav-groups"
          type="button"
          className={`nav-pill ${activeTab === "groups" ? "active" : ""}`}
          onClick={() => setActiveTab("groups")}
        >
          <Users size={16} />
          <span>Groups</span>
        </button>
        <button
          id="nav-privacy"
          type="button"
          className={`nav-pill ${activeTab === "privacy" ? "active" : ""}`}
          onClick={() => setActiveTab("privacy")}
        >
          <Settings size={16} />
          <span>Privacy</span>
        </button>
        <button
          id="nav-devices"
          type="button"
          className={`nav-pill ${activeTab === "devices" ? "active" : ""}`}
          onClick={() => setActiveTab("devices")}
        >
          <Smartphone size={16} />
          <span>Devices</span>
        </button>
      </nav>

      <div className="sidebar-search">
        <div className="search-box">
          <Search size={15} />
          <input
            id="sidebar-search-input"
            placeholder="Find user to start chat…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search users"
          />
        </div>
        <button
          id="btn-new-group"
          type="button"
          className="btn btn-secondary"
          style={{ padding: "8px 10px", borderRadius: "999px" }}
          title="Create MLS encrypted group"
          onClick={() => setShowNewGroup(true)}
          aria-label="Create new group"
        >
          <Plus size={16} />
        </button>
      </div>

      <div className="sidebar-list">
        {searchResults.length > 0 && (
          <>
            <div className="list-section-label">Start encrypted chat</div>
            {searchResults.map((user) => (
              <button
                key={user.id}
                type="button"
                className="chat-row"
                onClick={() => {
                  void startPrivateChat(user.id).then(() => setQuery(""));
                }}
              >
                <div className="avatar avatar-sm">
                  {user.avatar ? (
                    <img src={user.avatar} alt={user.displayName} />
                  ) : (
                    getInitials(user.displayName)
                  )}
                </div>
                <div className="chat-row-body">
                  <div className="chat-row-title">{user.displayName}</div>
                  <div className="chat-row-sub">@{user.username}</div>
                </div>
              </button>
            ))}
          </>
        )}

        {(activeTab === "chats" || activeTab === "privacy" || activeTab === "devices") && (
          <>
            <div className="list-section-label">Direct messages ({conversations.length})</div>
            {conversations.length === 0 ? (
              <p style={{ padding: "8px 10px", fontSize: 12.5, color: "var(--text-muted)" }}>
                No conversations yet. Search a username above to begin an encrypted chat.
              </p>
            ) : (
              conversations.map((conv) => {
                const label = getPeerLabel(conv);
                const avatar = getPeerAvatar(conv);
                const isActive =
                  selectedThread?.kind === "private" && selectedThread.id === conv.id && activeTab === "chats";
                return (
                  <button
                    key={conv.id}
                    type="button"
                    className={`chat-row ${isActive ? "active" : ""}`}
                    onClick={() => {
                      setActiveTab("chats");
                      selectThread({ kind: "private", id: conv.id });
                    }}
                  >
                    <div className="avatar">
                      {avatar ? <img src={avatar} alt={label} /> : getInitials(label)}
                    </div>
                    <div className="chat-row-body">
                      <div className="chat-row-top">
                        <span className="chat-row-title">{label}</span>
                        <span className="chat-row-time">{formatShortTime(conv.lastMessageAt)}</span>
                      </div>
                      <div className="chat-row-sub">
                        <Lock size={11} />
                        <span>Signal PQXDH · {conv.lastMessageSeq} msg</span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </>
        )}

        {activeTab === "groups" && (
          <>
            <div className="list-section-label">MLS encrypted groups ({groups.length})</div>
            {groups.length === 0 ? (
              <p style={{ padding: "8px 10px", fontSize: 12.5, color: "var(--text-muted)" }}>
                No groups yet. Click the + button above to create an RFC 9420 MLS group.
              </p>
            ) : (
              groups.map((grp) => {
                const isActive = selectedThread?.kind === "group" && selectedThread.id === grp.id;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    className={`chat-row ${isActive ? "active" : ""}`}
                    onClick={() => selectThread({ kind: "group", id: grp.id })}
                  >
                    <div className="avatar avatar-group">
                      <Users size={17} />
                    </div>
                    <div className="chat-row-body">
                      <div className="chat-row-top">
                        <span className="chat-row-title">{grp.name}</span>
                        <span className="chat-row-time">e{grp.currentEpoch}</span>
                      </div>
                      <div className="chat-row-sub">
                        <Lock size={11} />
                        <span>RFC 9420 MLS · {grp.lastMessageSeq} msg</span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </>
        )}
      </div>

      <div className="sidebar-footer-note">
        <Lock size={12} />
        <span className="mono">{session.device.deviceId}</span>
      </div>

      {showNewGroup && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create MLS group">
          <div className="modal">
            <div className="modal-header">
              <h3>New MLS encrypted group</h3>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowNewGroup(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            {modalError && <div className="alert alert-error">{modalError}</div>}
            <form onSubmit={handleCreateGroup}>
              <div className="field">
                <label htmlFor="group-name">Group name</label>
                <input
                  id="group-name"
                  className="input"
                  placeholder="e.g. Core Team"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="group-desc">Description (optional)</label>
                <input
                  id="group-desc"
                  className="input"
                  placeholder="Encrypted group channel"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowNewGroup(false)}>
                  Cancel
                </button>
                <button id="submit-create-group" type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? "Creating…" : "Create group"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
}
