export interface SlidingWindowOptions {
  maxEvents: number;
  windowMs: number;
}

export class SlidingWindowRateLimiter {
  private readonly maxEvents: number;
  private readonly windowMs: number;
  private readonly buckets = new Map<string, number[]>();

  constructor(options: SlidingWindowOptions) {
    this.maxEvents = options.maxEvents;
    this.windowMs = options.windowMs;
  }

  allow(key: string, now = Date.now()): boolean {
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

  reset(key: string): void {
    this.buckets.delete(key);
  }
}
