export class SlidingWindowRateLimiter {
    maxEvents;
    windowMs;
    buckets = new Map();
    constructor(options) {
        this.maxEvents = options.maxEvents;
        this.windowMs = options.windowMs;
    }
    allow(key, now = Date.now()) {
        const cutoff = now - this.windowMs;
        const existing = this.buckets.get(key) ?? [];
        const active = existing.filter((ts) => ts > cutoff);
        if (active.length >= this.maxEvents) {
            this.buckets.set(key, active);
            return false;
        }
        active.push(now);
        this.buckets.set(key, active);
        return true;
    }
    reset(key) {
        this.buckets.delete(key);
    }
}
//# sourceMappingURL=rateLimiter.js.map