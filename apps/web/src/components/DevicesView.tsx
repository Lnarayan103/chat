import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Globe,
  History,
  Laptop,
  LogOut,
  Smartphone
} from "lucide-react";
import { useApp } from "../store/AppContext";

function DeviceIcon({ type }: { type: string }) {
  if (type === "android") return <Smartphone size={18} />;
  if (type === "web") return <Globe size={18} />;
  return <Laptop size={18} />;
}

export function DevicesView() {
  const { linkedDevices, securityEvents, revokeDevice, refreshPrivacyAndSecurity, setActiveTab } =
    useApp();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleRevoke = async (deviceId: string) => {
    setMsg(null);
    setErr(null);
    setBusyId(deviceId);
    try {
      await revokeDevice(deviceId);
      setMsg(`Device "${deviceId}" revoked. Sessions, Signal keys, active calls, and sockets terminated.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to revoke device");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="panel-scroll" aria-label="Linked devices and security events">
      <div className="panel-inner">
        <div className="panel-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <button
              type="button"
              className="btn btn-ghost mobile-back"
              onClick={() => setActiveTab("chats")}
            >
              <ArrowLeft size={16} /> Back
            </button>
            <h1>Linked Devices &amp; Security</h1>
            <p>Manage active browsers and phones, revoke unknown devices, and audit security events.</p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void refreshPrivacyAndSecurity()}
          >
            Refresh
          </button>
        </div>

        {msg && (
          <div className="alert alert-success">
            <CheckCircle2 size={16} />
            <span>{msg}</span>
          </div>
        )}
        {err && (
          <div className="alert alert-error">
            <AlertCircle size={16} />
            <span>{err}</span>
          </div>
        )}

        <div className="card">
          <h2 className="card-title">
            <Smartphone size={17} color="#0f6b52" />
            Devices ({linkedDevices.length})
          </h2>

          {linkedDevices.map((d) => (
            <div key={d.id} className="device-row">
              <div className="device-info">
                <div className="device-icon">
                  <DeviceIcon type={d.deviceType} />
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {d.deviceName}{" "}
                    {d.isCurrentDevice && <span className="badge">This device</span>}
                  </div>
                  <div className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {d.deviceId} · last active {new Date(d.lastSeen).toLocaleString()}
                  </div>
                  <div className="device-badges">
                    <span className="badge badge-neutral">{d.deviceType}</span>
                    <span className={`badge ${d.hasSignalKeys ? "" : "badge-warn"}`}>
                      {d.hasSignalKeys ? "Signal keys active" : "No Signal keys"}
                    </span>
                    <span className="badge badge-neutral">
                      {d.activeSessionsCount} active session{d.activeSessionsCount === 1 ? "" : "s"}
                    </span>
                    {d.unknownDeviceWarning && (
                      <span className="badge badge-warn">
                        <AlertTriangle size={11} /> Unknown new device
                      </span>
                    )}
                    {d.revoked && <span className="badge badge-danger">Revoked</span>}
                  </div>
                </div>
              </div>

              {!d.revoked && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyId === d.deviceId}
                  onClick={() => void handleRevoke(d.deviceId)}
                >
                  <LogOut size={14} />
                  {d.isCurrentDevice ? "Revoke" : "Remote logout"}
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="card">
          <h2 className="card-title">
            <History size={17} color="#0f6b52" />
            Security Event History ({securityEvents.length})
          </h2>

          {securityEvents.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
              No security events recorded yet.
            </p>
          ) : (
            securityEvents.map((ev) => (
              <div key={ev.id} className="event-row">
                <div>
                  <span style={{ fontWeight: 600 }}>{ev.eventType.replaceAll("_", " ")}</span>
                  {ev.deviceId && (
                    <span className="mono" style={{ marginLeft: 8, fontSize: 12, color: "var(--text-muted)" }}>
                      ({ev.deviceId})
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
