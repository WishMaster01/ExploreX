import { createClient } from "redis";
import type {
  CacheBackend,
  CacheMetric,
  CacheNamespace,
} from "./cache-store.ts";
import { NamespacedCache } from "./cache-store.ts";
import {
  RedisDistributedRateLimiter,
  type RateLimitBackend,
} from "./rate-limiter.ts";
import { getServerEnvironment } from "../env.ts";

type RedisClient = ReturnType<typeof createClient>;

let client: RedisClient | undefined;
let connecting: Promise<RedisClient | null> | undefined;
let cache: NamespacedCache | undefined;
let redisState: "disabled" | "disconnected" | "connecting" | "ready" | "error" =
  "disabled";
let errorLogged = false;
let retryAfter = 0;
const metricCounts = new Map<string, number>();

function log(
  level: "info" | "warn",
  event: string,
  fields: Record<string, unknown> = {},
) {
  const entry = JSON.stringify({
    level,
    event,
    timestamp: new Date().toISOString(),
    ...fields,
  });
  if (level === "warn") console.warn(entry);
  else console.info(entry);
}

function recordMetric(metric: CacheMetric) {
  const key = `${metric.namespace}:${metric.outcome}`;
  metricCounts.set(key, (metricCounts.get(key) ?? 0) + 1);
  log("info", "cache.redis.operation", {
    namespace: metric.namespace,
    outcome: metric.outcome,
    latencyMs: metric.latencyMs,
  });
}

function backendFor(redis: RedisClient): CacheBackend {
  return {
    get: (key) => redis.get(key),
    set: async (key, value, ttlSeconds) => {
      await redis.set(key, value, { EX: ttlSeconds });
    },
    delete: (key) => redis.del(key),
    async deletePrefix(prefix) {
      let cursor = "0";
      let deleted = 0;
      do {
        const result = await redis.scan(cursor, {
          MATCH: `${prefix}*`,
          COUNT: 100,
        });
        cursor = result.cursor;
        if (result.keys.length) deleted += await redis.del(result.keys);
      } while (cursor !== "0");
      return deleted;
    },
  };
}

async function getConnectedClient(): Promise<RedisClient | null> {
  const url = getServerEnvironment().REDIS_URL;
  if (!url) {
    redisState = "disabled";
    return null;
  }
  if (client?.isReady) return client;
  if (connecting) return connecting;
  if (Date.now() < retryAfter) return null;

  redisState = "connecting";
  connecting = (async () => {
    const candidate = createClient({
      url,
      socket: {
        connectTimeout: 1_500,
        reconnectStrategy: (retries) =>
          retries >= 2
            ? new Error("Redis retry limit reached")
            : 100 * (retries + 1),
      },
      disableOfflineQueue: true,
      commandsQueueMaxLength: 100,
    });
    candidate.on("error", () => {
      redisState = "error";
      if (!errorLogged) {
        errorLogged = true;
        log("warn", "redis.connection.error", {
          errorType: "RedisConnectionError",
        });
      }
    });
    candidate.on("ready", () => {
      redisState = "ready";
      errorLogged = false;
      log("info", "redis.connection.ready");
    });
    try {
      await candidate.connect();
      client = candidate;
      redisState = "ready";
      retryAfter = 0;
      return candidate;
    } catch {
      redisState = "error";
      retryAfter = Date.now() + 5_000;
      if (!errorLogged) {
        errorLogged = true;
        log("warn", "redis.connection.failed", {
          errorType: "RedisConnectFailure",
        });
      }
      candidate.destroy();
      return null;
    } finally {
      connecting = undefined;
    }
  })();
  return connecting;
}

async function getClientForRequest(): Promise<RedisClient | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    getConnectedClient(),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 200);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function getSharedCache(): Promise<NamespacedCache> {
  if (cache) return cache;
  const connected = await getClientForRequest();
  const instance = new NamespacedCache(
    connected ? backendFor(connected) : null,
    recordMetric,
  );
  if (connected) cache = instance;
  return instance;
}

const ATOMIC_RATE_LIMIT_LUA = `
local capacity = tonumber(ARGV[1])
local interval = tonumber(ARGV[2])
local refillRate = tonumber(ARGV[3])
local cost = tonumber(ARGV[4])
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local tokens = tonumber(redis.call("HGET", KEYS[1], "tokens")) or capacity
local updatedAt = tonumber(redis.call("HGET", KEYS[1], "updatedAt")) or now
if now > updatedAt then
  tokens = math.min(capacity, tokens + ((now - updatedAt) * refillRate / interval))
end
local effectiveNow = math.max(now, updatedAt)
local allowed = 0
local retryAfter = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
else
  retryAfter = math.ceil((cost - tokens) * interval / refillRate)
end
redis.call("HSET", KEYS[1], "tokens", tokens, "updatedAt", effectiveNow)
redis.call("PEXPIRE", KEYS[1], math.max(interval, math.ceil(interval * capacity / refillRate)))
return { allowed, math.floor(tokens), retryAfter }
`;

function rateLimitBackendFor(redis: RedisClient): RateLimitBackend {
  return {
    async consumeBucket(key, capacity, intervalMs, refillRate, cost) {
      const result = (await redis.eval(ATOMIC_RATE_LIMIT_LUA, {
        keys: [key],
        arguments: [
          String(capacity),
          String(intervalMs),
          String(refillRate),
          String(cost),
        ],
      })) as [number, number, number];
      return {
        allowed: Number(result[0]) === 1,
        remaining: Math.max(0, Number(result[1] ?? 0)),
        retryAfterMs: Math.max(0, Number(result[2] ?? 0)),
      };
    },
  };
}

export async function getSharedRateLimiter(): Promise<RedisDistributedRateLimiter> {
  const connected = await getClientForRequest();
  return new RedisDistributedRateLimiter(
    connected ? rateLimitBackendFor(connected) : null,
  );
}

export function cacheMetricsSnapshot() {
  const operations: Record<string, number> = {};
  for (const [key, count] of metricCounts) operations[key] = count;
  const countFor = (outcome: string) =>
    [...metricCounts].reduce(
      (total, [key, count]) =>
        key.endsWith(`:${outcome}`) ? total + count : total,
      0,
    );
  const hits = countFor("hit");
  const misses = countFor("miss");
  return {
    status: redisState,
    cacheHits: hits,
    cacheMisses: misses,
    cacheErrors: countFor("error"),
    hitRate: hits + misses ? hits / (hits + misses) : null,
    operations,
  };
}

export async function checkRedisHealth(
  options: { includeServerStats?: boolean } = {},
): Promise<{
  status: "disabled" | "ok" | "unavailable";
  latencyMs: number | null;
  expiredKeys?: number;
  evictedKeys?: number;
}> {
  if (!getServerEnvironment().REDIS_URL)
    return { status: "disabled", latencyMs: null };
  const redis = await getConnectedClient();
  if (!redis) return { status: "unavailable", latencyMs: null };
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      redis.ping(),
      new Promise<never>(
        (_, reject) =>
          (timer = setTimeout(() => reject(new Error("timeout")), 1_000)),
      ),
    ]);
    let stats: string | null = null;
    if (options.includeServerStats) {
      let statsTimer: ReturnType<typeof setTimeout> | undefined;
      try {
        stats = await Promise.race([
          redis.info("stats"),
          new Promise<never>((_, reject) => {
            statsTimer = setTimeout(
              () => reject(new Error("Redis stats timeout")),
              1_000,
            );
          }),
        ]);
      } catch {
        // Health stays OK when optional server counters are unavailable.
      } finally {
        if (statsTimer) clearTimeout(statsTimer);
      }
    }
    const value = (key: string) => {
      const match = stats?.match(new RegExp(`^${key}:(\\d+)`, "m"));
      return match ? Number(match[1]) : undefined;
    };
    return {
      status: "ok",
      latencyMs: Math.max(0, Math.round(performance.now() - started)),
      expiredKeys: value("expired_keys"),
      evictedKeys: value("evicted_keys"),
    };
  } catch {
    return {
      status: "unavailable",
      latencyMs: Math.max(0, Math.round(performance.now() - started)),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function invalidateDestinationCache(
  namespace: Extract<
    CacheNamespace,
    "destination-catalog" | "destination-manifest" | "public-place"
  >,
) {
  const shared = await getSharedCache();
  await shared.invalidate(namespace);
}

export async function invalidateDestinationCaches() {
  await invalidateDestinationCache("destination-catalog");
  await invalidateDestinationCache("destination-manifest");
  await invalidateDestinationCache("public-place");
}

export async function closeRedis() {
  const redis = client;
  client = undefined;
  cache = undefined;
  redisState = getServerEnvironment().REDIS_URL ? "disconnected" : "disabled";
  if (!redis) return;
  try {
    if (redis.isOpen) await redis.close();
  } catch {
    redis.destroy();
  }
}

if (typeof process !== "undefined") {
  process.once("SIGTERM", () => void closeRedis());
  process.once("SIGINT", () => void closeRedis());
}
