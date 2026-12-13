import { afterEach, describe, expect, it, vi } from "vitest";

const { protect, arcjetFactory, tokenBucket, redisCheck } = vi.hoisted(() => ({
  protect: vi.fn(),
  arcjetFactory: vi.fn(),
  tokenBucket: vi.fn((options: unknown) => options),
  redisCheck: vi.fn().mockResolvedValue({ backend: "bypass", allowed: true }),
}));
vi.mock("@arcjet/next", () => ({
  default: arcjetFactory,
  tokenBucket,
}));
vi.mock("@/lib/infrastructure/redis", () => ({
  getSharedRateLimiter: vi.fn(async () => ({ check: redisCheck })),
}));

import { enforceRateLimit } from "./rate-limit";
import { getSharedRateLimiter } from "@/lib/infrastructure/redis";

const request = new Request("https://example.test/api/resource");
const options = { capacity: 4, interval: 60, refillRate: 2, userId: "user-a" };

describe("Arcjet production rate limiting", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("fails closed in production when Arcjet is not configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ARCJET_KEY", "");
    const response = await enforceRateLimit(request, options);
    expect(response?.status).toBe(503);
    expect(arcjetFactory).not.toHaveBeenCalled();
  });

  it("uses the process-local limiter only outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ARCJET_KEY", "");
    await expect(enforceRateLimit(request, options)).resolves.toBeNull();
    expect(arcjetFactory).not.toHaveBeenCalled();
  });

  it("uses live Arcjet with authenticated user characteristics when configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ARCJET_KEY", "aj-test-key");
    protect.mockResolvedValue({ isDenied: () => false });
    arcjetFactory.mockReturnValue({ protect });
    await expect(enforceRateLimit(request, options)).resolves.toBeNull();
    expect(arcjetFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "aj-test-key",
        rules: [
          expect.objectContaining({
            capacity: options.capacity,
            mode: "LIVE",
            characteristics: ["userId"],
          }),
        ],
      }),
    );
    expect(protect).toHaveBeenCalledWith(expect.any(Request), {
      requested: 1,
      userId: "user-a",
    });
  });

  it("leaves IP-scoped limits to Arcjet instead of using a shared global Redis identity", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ARCJET_KEY", "aj-test-key");
    protect.mockResolvedValue({ isDenied: () => false });
    arcjetFactory.mockReturnValue({ protect });
    await expect(
      enforceRateLimit(request, { ...options, keyByIp: true }),
    ).resolves.toBeNull();
    expect(getSharedRateLimiter).not.toHaveBeenCalled();
    expect(arcjetFactory).toHaveBeenCalledWith(
      expect.objectContaining({
        rules: [expect.objectContaining({ characteristics: ["ip.src"] })],
      }),
    );
  });

  it("keeps Arcjet active when the Redis coordination layer bypasses", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ARCJET_KEY", "aj-test-key");
    redisCheck.mockResolvedValueOnce({ backend: "bypass", allowed: true });
    protect.mockResolvedValue({ isDenied: () => false });
    arcjetFactory.mockReturnValue({ protect });
    await expect(enforceRateLimit(request, options)).resolves.toBeNull();
    expect(protect).toHaveBeenCalled();
  });

  it("keeps Redis token buckets isolated by route policy for one user", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ARCJET_KEY", "aj-test-key");
    redisCheck.mockResolvedValue({ backend: "redis", allowed: true });
    protect.mockResolvedValue({ isDenied: () => false });
    arcjetFactory.mockReturnValue({ protect });
    await enforceRateLimit(
      new Request("https://example.test/api/trips"),
      options,
    );
    await enforceRateLimit(
      new Request("https://example.test/api/reminders"),
      options,
    );
    expect(redisCheck.mock.calls[0]?.[0]).not.toBe(
      redisCheck.mock.calls[1]?.[0],
    );
  });
});
