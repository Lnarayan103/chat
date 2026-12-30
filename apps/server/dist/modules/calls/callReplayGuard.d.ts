/**
 * Node-local signaling replay protection guard:
 * - Rejects stale timestamps outside the clock-skew window
 * - Rejects duplicate signalId nonces per (callId, userId, deviceId)
 * - Rejects non-increasing signalSeq values per (callId, userId, deviceId)
 *
 * Multi-node production deployments should mirror replay state in Redis.
 */
export declare class CallReplayGuard {
    private readonly entries;
    private readonly maxClockSkewMs;
    private readonly entryTtlMs;
    constructor(options?: {
        maxClockSkewMs?: number;
        entryTtlMs?: number;
    });
    verifyAndRecord(params: {
        scopeKey: string;
        signalId: string;
        signalSeq: number;
        sentAt: string;
        enforceMonotonicSeq?: boolean;
        nowMs?: number;
    }): void;
    clearScopePrefix(prefix: string): void;
    reset(): void;
    private prune;
}
export declare const callReplayGuard: CallReplayGuard;
//# sourceMappingURL=callReplayGuard.d.ts.map