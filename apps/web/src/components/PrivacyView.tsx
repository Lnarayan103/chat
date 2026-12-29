import React, { useState } from "react";
import { AlertCircle, ArrowLeft, Ban, CheckCircle2, Download, Shield, Trash2 } from "lucide-react";
import type { PrivacyVisibilityLevel } from "@narayan-chat/shared";
import { useApp } from "../store/AppContext";

const VISIBILITY_OPTIONS: Array<{ value: PrivacyVisibilityLevel; label: string }> = [
  { value: "everyone", label: "Everyone" },
  { value: "contacts", label: "My contacts" },
  { value: "nobody", label: "Nobody" }
];

export function PrivacyView() {
  const {
    session,
    api,
    privacySettings,
    blockedUsers,
    updatePrivacy,
    unblockUser,
    setActiveTab,
    logout
  } = useApp();

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const handlePatch = async (patch: Parameters<typeof updatePrivacy>[0]) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updatePrivacy(patch);
      setStatusMsg("Privacy settings saved and synced across your connected devices.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update privacy settings");
    }
  };

  const handleExport = async () => {
    if (!api) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const data = await api.exportAccount({ includeEncryptedMessages: true, includeCalls: true });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `narayan-chat-export-${session?.user.username ?? "account"}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg("Account export downloaded (contains zero private keys or plaintext messages).");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await api.deleteAccount({
        password: deletePassword,
        confirmUsername: deleteConfirm.trim().toLowerCase()
      });
      await logout();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Account deletion failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel-scroll" aria-label="Privacy settings">
      <div className="panel-inner">
        <div className="panel-header">
          <button
            type="button"
            className="btn btn-ghost mobile-back"
            onClick={() => setActiveTab("chats")}
          >
            <ArrowLeft size={16} /> Back
          </button>
          <h1>Privacy &amp; Data Control</h1>
          <p>Changes are enforced on the server and synced live to all linked devices.</p>
        </div>

        {statusMsg && (
          <div className="alert alert-success">
            <CheckCircle2 size={16} />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="alert alert-error">
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="card">
          <h2 className="card-title">
            <Shield size={17} color="#0f6b52" />
            Visibility &amp; Messaging Privacy
          </h2>

          <div className="setting-row">
            <div>
              <div className="setting-label">Last seen visibility</div>
              <div className="setting-desc">Who can see when you were last active.</div>
            </div>
            <select
              id="privacy-last-seen"
              className="select"
              style={{ width: 150 }}
              value={privacySettings?.lastSeenVisibility ?? "everyone"}
              onChange={(e) =>
                void handlePatch({ lastSeenVisibility: e.target.value as PrivacyVisibilityLevel })
              }
            >
              {VISIBILITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">Profile photo visibility</div>
              <div className="setting-desc">Enforced directly by profile &amp; search APIs.</div>
            </div>
            <select
              id="privacy-photo"
              className="select"
              style={{ width: 150 }}
              value={privacySettings?.profilePhotoVisibility ?? "everyone"}
              onChange={(e) =>
                void handlePatch({
                  profilePhotoVisibility: e.target.value as PrivacyVisibilityLevel
                })
              }
            >
              {VISIBILITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">Read receipts</div>
              <div className="setting-desc">If disabled, neither you nor peers receive read ticks.</div>
            </div>
            <label className="switch">
              <input
                id="privacy-read-receipts"
                type="checkbox"
                checked={privacySettings?.readReceiptsEnabled ?? true}
                onChange={(e) => void handlePatch({ readReceiptsEnabled: e.target.checked })}
              />
            </label>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">Typing indicators</div>
              <div className="setting-desc">Suppresses live typing broadcasts at the socket server.</div>
            </div>
            <label className="switch">
              <input
                id="privacy-typing"
                type="checkbox"
                checked={privacySettings?.typingIndicatorsEnabled ?? true}
                onChange={(e) => void handlePatch({ typingIndicatorsEnabled: e.target.checked })}
              />
            </label>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">Unknown device alerts</div>
              <div className="setting-desc">Emit real-time security alerts when a new device links.</div>
            </div>
            <label className="switch">
              <input
                id="privacy-device-alerts"
                type="checkbox"
                checked={privacySettings?.unknownDeviceAlertEnabled ?? true}
                onChange={(e) =>
                  void handlePatch({ unknownDeviceAlertEnabled: e.target.checked })
                }
              />
            </label>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-label">Default disappearing messages</div>
              <div className="setting-desc">Applied automatically via MongoDB TTL index.</div>
            </div>
            <select
              id="privacy-disappearing"
              className="select"
              style={{ width: 150 }}
              value={privacySettings?.disappearingMessageDefaultSeconds ?? ""}
              onChange={(e) =>
                void handlePatch({
                  disappearingMessageDefaultSeconds: e.target.value
                    ? (Number(e.target.value) as 60 | 3600 | 86400 | 604800 | 2592000)
                    : null
                })
              }
            >
              <option value="">Off</option>
              <option value="60">1 minute</option>
              <option value="3600">1 hour</option>
              <option value="86400">24 hours</option>
              <option value="604800">7 days</option>
              <option value="2592000">30 days</option>
            </select>
          </div>
        </div>

        <div className="card">
          <h2 className="card-title">
            <Ban size={17} color="#0f6b52" />
            Blocked Users ({blockedUsers.length})
          </h2>
          {blockedUsers.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
              You haven&apos;t blocked anyone.
            </p>
          ) : (
            blockedUsers.map((b) => (
              <div key={b.userId} className="setting-row">
                <div>
                  <div className="setting-label">{b.displayName}</div>
                  <div className="setting-desc">@{b.username}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void unblockUser(b.userId)}
                >
                  Unblock
                </button>
              </div>
            ))
          )}
        </div>

        <div className="card">
          <h2 className="card-title">
            <Download size={17} color="#0f6b52" />
            Export Account Data
          </h2>
          <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--text-secondary)" }}>
            Download a JSON archive of your profile, settings, devices, metadata, and encrypted
            message ciphertexts. Private keys, plaintext messages, and tokens are never exported.
          </p>
          <button
            id="btn-export-account"
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => void handleExport()}
          >
            <Download size={15} />
            Download export JSON
          </button>
        </div>

        <div className="card">
          <h2 className="card-title" style={{ color: "var(--danger)" }}>
            <Trash2 size={17} />
            Delete Account
          </h2>
          <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-secondary)" }}>
            Logical deletion immediately anonymizes your profile, revokes all devices/sessions,
            deletes Signal keys &amp; MLS key packages, and removes live S3 objects. Encrypted
            backups require an automated backup purge scheduler in production (Phase 12).
          </p>
          <form onSubmit={handleDeleteAccount} style={{ display: "grid", gap: 10, maxWidth: 380 }}>
            <input
              type="password"
              className="input"
              placeholder="Confirm your password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              required
            />
            <input
              className="input"
              placeholder={`Type "${session?.user.username ?? ""}" to confirm`}
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              required
            />
            <button type="submit" className="btn btn-danger" disabled={busy}>
              <Trash2 size={15} />
              Permanently delete account
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
