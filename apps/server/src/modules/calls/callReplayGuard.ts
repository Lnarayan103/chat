import { AppError } from "../../utils/errors.js";

const DEFAULT_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_ENTRY_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_TRACKED_SIGNALS_PER_SCOPE = 512;

interface SignalTrackEntry {
  seenIds: Map<string, number>;
  lastSeq: number;
  updatedAt: number;
}

/**
 * Node-local signaling replay protection guard:
 * - Rejects stale timestamps outside the clock-skew window
 * - Rejects duplicate signalId nonces per (callId, userId, deviceId)
 * - Rejects non-increasing signalSeq values per (callId, userId, deviceId)
 *
 * Multi-node production deployments should mirror replay state in Redis.
 */
export class CallReplayGuard {
  private readonly entries = new Map<string, SignalTrackEntry>();
  private readonly maxClockSkewMs: number;
  private readonly entryTtlMs: number;

  constructor(options: { maxClockSkewMs?: number; entryTtlMs?: number } = {}) {
    this.maxClockSkewMs = options.maxClockSkewMs ?? DEFAULT_MAX_CLOCK_SKEW_MS;
    this.entryTtlMs = options.entryTtlMs ?? DEFAULT_ENTRY_TTL_MS;
  }

  verifyAndRecord(params: {
    scopeKey: string;
    signalId: string;
    signalSeq: number;
    sentAt: string;
    enforceMonotonicSeq?: boolean;
    nowMs?: number;
  }): void {
    const nowMs = params.nowMs ?? Date.now();
    this.prune(nowMs);

    const sentMs = Date.parse(params.sentAt);
    if (!Number.isFinite(sentMs) || Math.abs(nowMs - sentMs) > this.maxClockSkewMs) {
      throw new AppError(
        400,
        "SIGNAL_EXPIRED",
        "Signaling message timestamp is outside the acceptable freshness window"
      );
    }

    let entry = this.entries.get(params.scopeKey);
    if (!entry) {
      entry = { seenIds: new Map(), lastSeq: 0, updatedAt: nowMs };
      this.entries.set(params.scopeKey, entry);
    }

    if (entry.seenIds.has(params.signalId)) {
      throw new AppError(
        409,
        "SIGNAL_REPLAY_DETECTED",
        "Duplicate signaling message ID rejected (possible replay attack)"
      );
    }

    if (params.enforceMonotonicSeq !== false && params.signalSeq <= entry.lastSeq) {
      throw new AppError(
        409,
        "SIGNAL_REPLAY_DETECTED",
        "Out-of-order or replayed signaling sequence number rejected"
      );
    }

    entry.seenIds.set(params.signalId, nowMs);
    if (params.signalSeq > entry.lastSeq) {
      entry.lastSeq = params.signalSeq;
    }
    entry.updatedAt = nowMs;

    if (entry.seenIds.size > MAX_TRACKED_SIGNALS_PER_SCOPE) {
      const oldestKey = entry.seenIds.keys().next().value;
      if (oldestKey !== undefined) {
        entry.seenIds.delete(oldestKey);
      }
    }
  }

  clearScopePrefix(prefix: string): void {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
      }
    }
  }

  reset(): void {
    this.entries.clear();
  }

  private prune(nowMs: number): void {
    if (this.entries.size < 256) return;
    for (const [key, entry] of this.entries.entries()) {
      if (nowMs - entry.updatedAt > this.entryTtlMs) {
        this.entries.delete(key);
      }
    }
  }
}

export const callReplayGuard = new CallReplayGuard();
