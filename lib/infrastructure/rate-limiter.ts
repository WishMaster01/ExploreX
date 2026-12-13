import { createHash } from "node:crypto";

const REDIS_RATE_LIMIT_TIMEOUT_MS = 150;

export interface RateLimitBackend {
  /** Atomically consumes tokens from the bucket identified by `key`. */
  consumeBucket(
    key: string,
    capacity: number,
    intervalMs: number,
    refillRate: number,
    cost: number,
  ): Promise<{ allowed: boolean; remaining: number; retryAfterMs: number }>;
}

export type DistributedRateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  backend: "redis" | "bypass";
};

export class RedisDistributedRateLimiter {
  private readonly backend: RateLimitBackend | null;

  constructor(backend: RateLimitBackend | null) {
    this.backend = backend;
  }

  async check(
    scope: string,
    limit: number,
    windowMs: number,
    cost = 1,
    refillRate = limit,
  ): Promise<DistributedRateLimitResult> {
    if (!this.backend) {
      return {
        allowed: true,
        remaining: limit,
        retryAfterMs: 0,
        backend: "bypass",
      };
    }

    const safeScope = createHash("sha256").update(scope).digest("hex");
    const key = `explorex:ratelimit:${safeScope}`;

    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        this.backend.consumeBucket(key, limit, windowMs, refillRate, cost),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Redis rate limit timeout")),
            REDIS_RATE_LIMIT_TIMEOUT_MS,
          );
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });
      return {
        allowed: result.allowed,
        remaining: result.remaining,
        retryAfterMs: result.retryAfterMs,
        backend: "redis",
      };
    } catch {
      return {
        allowed: true,
        remaining: limit,
        retryAfterMs: 0,
        backend: "bypass",
      };
    }
  }
}
