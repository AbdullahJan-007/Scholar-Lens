import { RateLimitedError } from "./errors";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window in-memory rate limiter (swappable with Redis Lua script in multi-instance prod).
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  check(key: string, limit: number, windowMs: number, nowMs = Date.now()): RateLimitResult {
    const cutoff = nowMs - windowMs;
    const timestamps = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (timestamps.length >= limit) {
      const oldest = timestamps[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      this.hits.set(key, timestamps);
      return { allowed: false, limit, remaining: 0, retryAfterSeconds };
    }

    timestamps.push(nowMs);
    this.hits.set(key, timestamps);

    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  enforce(key: string, limit: number, windowMs: number, nowMs = Date.now()): RateLimitResult {
    const result = this.check(key, limit, windowMs, nowMs);
    if (!result.allowed) {
      throw new RateLimitedError(result.retryAfterSeconds);
    }
    return result;
  }

  reset(): void {
    this.hits.clear();
  }
}

export const globalRateLimiter = new SlidingWindowRateLimiter();
