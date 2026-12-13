import { describe, expect, it, vi } from "vitest";
import {
  RedisDistributedRateLimiter,
  type RateLimitBackend,
} from "./rate-limiter";

class AtomicMemoryRateBackend implements RateLimitBackend {
  private readonly store = new Map<
    string,
    { tokens: number; updatedAt: number }
  >();
  now = 1_000;
  fail = false;

  async consumeBucket(
    key: string,
    capacity: number,
    intervalMs: number,
    refillRate: number,
    cost: number,
  ) {
    if (this.fail) throw new Error("Redis unavailable");
    const bucket = this.store.get(key) ?? {
      tokens: capacity,
      updatedAt: this.now,
    };
    bucket.tokens = Math.min(
      capacity,
      bucket.tokens +
        (Math.max(0, this.now - bucket.updatedAt) * refillRate) / intervalMs,
    );
    bucket.updatedAt = this.now;
    const allowed = bucket.tokens >= cost;
    let retryAfterMs = 0;
    if (allowed) bucket.tokens -= cost;
    else
      retryAfterMs = Math.ceil(
        ((cost - bucket.tokens) * intervalMs) / refillRate,
      );
    this.store.set(key, bucket);
    return {
      allowed,
      remaining: Math.floor(bucket.tokens),
      retryAfterMs,
    };
  }
}

describe("Redis distributed rate limiter", () => {
  it("enforces atomic limits across concurrent callers without race conditions", async () => {
    const backend = new AtomicMemoryRateBackend();
    const instanceA = new RedisDistributedRateLimiter(backend);
    const instanceB = new RedisDistributedRateLimiter(backend);

    const results = await Promise.all([
      instanceA.check("user-1:ai", 3, 60_000, 1, 3),
      instanceB.check("user-1:ai", 3, 60_000, 1, 3),
      instanceA.check("user-1:ai", 3, 60_000, 1, 3),
      instanceB.check("user-1:ai", 3, 60_000, 1, 3),
      instanceA.check("user-1:ai", 3, 60_000, 1, 3),
    ]);

    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    expect(results.filter((r) => !r.allowed)).toHaveLength(2);
    expect(results.every((r) => r.backend === "redis")).toBe(true);
  });

  it("isolates users and refills gradually rather than resetting at a window boundary", async () => {
    const backend = new AtomicMemoryRateBackend();
    const limiter = new RedisDistributedRateLimiter(backend);

    expect((await limiter.check("user-a", 2, 2_000, 1, 1)).allowed).toBe(true);
    expect((await limiter.check("user-a", 2, 2_000, 1, 1)).allowed).toBe(true);
    const denied = await limiter.check("user-a", 2, 2_000, 1, 1);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterMs).toBe(2_000);
    expect((await limiter.check("user-b", 2, 2_000, 1, 1)).allowed).toBe(true);

    backend.now += 2_000;
    expect((await limiter.check("user-a", 2, 2_000, 1, 1)).allowed).toBe(true);
  });

  it("reports bypass safely when Redis is unavailable or throws", async () => {
    const backend = new AtomicMemoryRateBackend();
    backend.fail = true;
    const failing = new RedisDistributedRateLimiter(backend);
    const result = await failing.check("user-1", 1, 1_000);
    expect(result.backend).toBe("bypass");
    expect(result.allowed).toBe(true);

    const disabled = new RedisDistributedRateLimiter(null);
    expect((await disabled.check("user-1", 1, 1_000)).backend).toBe("bypass");
  });

  it("times out a stalled Redis command so callers can use their safe fallback", async () => {
    vi.useFakeTimers();
    try {
      const stalled: RateLimitBackend = {
        consumeBucket: () => new Promise(() => {}),
      };
      const pending = new RedisDistributedRateLimiter(stalled).check(
        "user-1",
        1,
        1_000,
      );
      await vi.advanceTimersByTimeAsync(151);
      await expect(pending).resolves.toMatchObject({
        backend: "bypass",
        allowed: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
