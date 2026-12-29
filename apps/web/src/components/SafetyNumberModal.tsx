import React, { useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import type { SafetyNumber } from "@narayan-chat/crypto";
import { useApp } from "../store/AppContext";

interface SafetyNumberModalProps {
  peerUserId: string;
  peerLabel: string;
  onClose: () => void;
}

export function SafetyNumberModal({ peerUserId, peerLabel, onClose }: SafetyNumberModalProps) {
  const { computeSafetyNumber } = useApp();
  const [safety, setSafety] = useState<SafetyNumber | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    computeSafetyNumber(peerUserId)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setError("This contact has not registered Signal identity keys yet.");
        } else {
          setSafety(res);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to compute safety number");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [peerUserId, computeSafetyNumber]);

  const rawDisplay =
    safety && typeof safety === "object" && "displayString" in safety
      ? String((safety as { displayString: string }).displayString)
      : safety
        ? JSON.stringify(safety)
        : "";

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Safety number verification">
      <div className="modal">
        <div className="modal-header">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={18} color="#0f6b52" />
            Verify safety number
          </h3>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--text-secondary)" }}>
          Compare this number with <strong>{peerLabel}</strong> on their device. If both numbers
          match identically, your Signal PQXDH identity keys are verified.
        </p>

        {loading && <p style={{ color: "var(--text-muted)" }}>Computing composite safety number…</p>}
        {error && <div className="alert alert-warn">{error}</div>}
        {!loading && safety && <div className="safety-code">{rawDisplay}</div>}

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
