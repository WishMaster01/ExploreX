import arcjet, { tokenBucket } from "@arcjet/next";
import { apiError } from "@/lib/api";
import { SlidingWindowRateLimiter } from "@/lib/algorithms/rate-limit/sliding-window";
import { getSharedRateLimiter } from "@/lib/infrastructure/redis";
import "server-only";

/** Arcjet is the cross-instance production limit store. Never fall back locally there. */

const localLimiter = new SlidingWindowRateLimiter();

function distributedPolicyScope(
  request: Request,
  userId: string,
  capacity: number,
  interval: number,
  refillRate: number,
) {
  const path = new URL(request.url).pathname
    .split("/")
    .map((segment) =>
      /^(?:\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[A-Za-z0-9_-]{32,})$/i.test(segment)
        ? ":id"
        : segment,
    )
    .join("/");
  return `${userId}:${request.method}:${path}:${capacity}:${interval}:${refillRate}`;
}

type RateLimitOptions = {
  capacity: number;
  interval: number;
  requested?: number;
  refillRate: number;
  userId: string;
  keyByIp?: boolean;
};

export async function enforceRateLimit(
  request: Request,
  {
    capacity,
    interval,
    requested = 1,
    refillRate,
    userId,
    keyByIp = false,
  }: RateLimitOptions,
) {
  if (!process.env.ARCJET_KEY) {
    if (process.env.NODE_ENV === "production") {
      return apiError(
        "Rate limiting is not configured",
        503,
        "SERVICE_UNAVAILABLE",
      );
    }

    // In development, prefer distributed Redis rate limiting when available,
    // and fall back to the process-local limiter when Redis is unavailable.
    const key = `${userId}:${keyByIp ? "ip-unavailable" : "local"}`;
    if (!keyByIp) {
      const redisLimiter = await getSharedRateLimiter();
      const distributed = await redisLimiter.check(
        distributedPolicyScope(request, userId, capacity, interval, refillRate),
        capacity,
        interval * 1000,
        requested,
        refillRate,
      );
      if (distributed.backend === "redis") {
        if (!distributed.allowed) {
          return apiError("Too many requests", 429, "RATE_LIMITED");
        }
        return null;
      }
    }

    const result = localLimiter.check(
      key,
      capacity,
      interval * 1000,
      requested,
    );
    if (!result.allowed) {
      return apiError("Too many requests", 429, "RATE_LIMITED");
    }
    return null;
  }

  // Arcjet owns trusted IP-based limits; Redis coordinates authenticated user limits.
  if (!keyByIp) {
    const redisLimiter = await getSharedRateLimiter();
    const distributed = await redisLimiter.check(
      distributedPolicyScope(request, userId, capacity, interval, refillRate),
      capacity,
      interval * 1000,
      requested,
      refillRate,
    );
    if (distributed.backend === "redis" && !distributed.allowed) {
      return apiError("Too many requests", 429, "RATE_LIMITED");
    }
  }

  const aj = arcjet({
    key: process.env.ARCJET_KEY,
    rules: [
      tokenBucket({
        capacity,
        characteristics: [keyByIp ? "ip.src" : "userId"],
        interval,
        mode: "LIVE",
        refillRate,
      }),
    ],
  });

  const rateLimitRequest = new Request(request.url, {
    headers: request.headers,
    method: request.method,
  });
  const decision = await aj.protect(rateLimitRequest, { requested, userId });

  if (decision.isDenied()) {
    return apiError("Too many requests", 429, "RATE_LIMITED");
  }

  return null;
}
