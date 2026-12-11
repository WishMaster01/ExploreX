import { afterEach, describe, expect, it, vi } from "vitest";

const { protect, arcjetFactory, tokenBucket } = vi.hoisted(() => ({
  protect: vi.fn(),
  arcjetFactory: vi.fn(),
  tokenBucket: vi.fn((options: unknown) => options),
}));
vi.mock("@arcjet/next", () => ({
  default: arcjetFactory,
  tokenBucket,
}));

import { enforceRateLimit } from "./rate-limit";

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
});
