export interface SlidingWindowOptions {
    maxEvents: number;
    windowMs: number;
}
export declare class SlidingWindowRateLimiter {
    private readonly maxEvents;
    private readonly windowMs;
    private readonly buckets;
    constructor(options: SlidingWindowOptions);
    allow(key: string, now?: number): boolean;
    reset(key: string): void;
}
//# sourceMappingURL=rateLimiter.d.ts.map