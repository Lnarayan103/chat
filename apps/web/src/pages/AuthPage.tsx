import React, { useState } from "react";
import { AlertCircle, KeyRound, Lock, ShieldCheck, Users } from "lucide-react";
import { useApp } from "../store/AppContext";

export function AuthPage() {
  const { login, register } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [deviceName, setDeviceName] = useState("Web Browser");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await login(username, password, deviceName);
      } else {
        await register({
          username,
          displayName,
          email: email || undefined,
          password,
          deviceName
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <section className="auth-hero" aria-label="About Narayan Chat">
        <div className="auth-brand">
          <div className="auth-brand-mark">
            <Lock size={22} />
          </div>
          <span className="auth-brand-name">Narayan Chat</span>
        </div>

        <h1>Private messaging on your own server.</h1>
        <p>
          End-to-end encrypted one-to-one and group conversations powered by Signal Protocol
          (PQXDH + Double Ratchet) and RFC 9420 MLS. Your server stores only opaque ciphertext.
        </p>

        <ul className="auth-feature-list">
          <li>
            <span className="auth-feature-icon">
              <ShieldCheck size={16} />
            </span>
            <span>Client-side 1:1 E2EE with safety-number verification</span>
          </li>
          <li>
            <span className="auth-feature-icon">
              <Users size={16} />
            </span>
            <span>Standards-based RFC 9420 MLS encrypted group chats</span>
          </li>
          <li>
            <span className="auth-feature-icon">
              <KeyRound size={16} />
            </span>
            <span>Linked device control, remote logout &amp; privacy settings</span>
          </li>
        </ul>
      </section>

      <main className="auth-card-wrap">
        <div className="auth-card">
          <div className="auth-tabs" role="tablist">
            <button
              id="tab-login"
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              className={`auth-tab ${mode === "login" ? "active" : ""}`}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
            >
              Sign in
            </button>
            <button
              id="tab-register"
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              className={`auth-tab ${mode === "register" ? "active" : ""}`}
              onClick={() => {
                setMode("register");
                setError(null);
              }}
            >
              Create account
            </button>
          </div>

          <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="auth-subtitle">
            {mode === "login"
              ? "Sign in with your username and password to link this browser."
              : "Register a device on your self-hosted Narayan Chat server."}
          </p>

          {error && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="auth-username">Username</label>
              <input
                id="auth-username"
                className="input"
                autoComplete="username"
                placeholder="e.g. narayan"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
              />
            </div>

            {mode === "register" && (
              <>
                <div className="field">
                  <label htmlFor="auth-displayname">Display name</label>
                  <input
                    id="auth-displayname"
                    className="input"
                    placeholder="e.g. Narayan"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="auth-email">Email (optional)</label>
                  <input
                    id="auth-email"
                    type="email"
                    className="input"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </>
            )}

            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                className="input"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={mode === "register" ? "At least 10 characters" : "Enter password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={mode === "register" ? 10 : 1}
              />
            </div>

            <div className="field">
              <label htmlFor="auth-devicename">Device label</label>
              <input
                id="auth-devicename"
                className="input"
                placeholder="e.g. Chrome on Windows"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                required
              />
            </div>

            <button
              id="auth-submit-btn"
              type="submit"
              className="btn btn-primary btn-full"
              disabled={busy}
            >
              {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Register & generate keys"}
            </button>
          </form>

          <p className="auth-footnote">
            E2EE sessions persist in IndexedDB protected by a non-extractable WebCrypto key.
            Same-origin storage is not an XSS defense alone — see HttpOnly cookie hardening notes.
          </p>
        </div>
      </main>
    </div>
  );
}
