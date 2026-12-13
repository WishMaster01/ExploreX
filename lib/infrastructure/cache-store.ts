import { createHash } from "node:crypto";

export const CACHE_NAMESPACES = [
  "destination-catalog",
  "destination-manifest",
  "public-place",
  "weather",
  "route",
  "rag-retrieval",
  "embedding",
  "recommendation",
] as const;

export type CacheNamespace = (typeof CACHE_NAMESPACES)[number];

export interface CacheBackend {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<number>;
  deletePrefix(prefix: string): Promise<number>;
}

export type CacheMetric = {
  namespace: CacheNamespace;
  outcome: "hit" | "miss" | "error" | "write" | "invalidate" | "bypass";
  latencyMs: number;
};

const CACHE_COMMAND_TIMEOUT_MS = 150;
const CACHE_INVALIDATION_TIMEOUT_MS = 1_000;

export class NamespacedCache {
  private readonly backend: CacheBackend | null;
  private readonly onMetric: (metric: CacheMetric) => void;

  constructor(
    backend: CacheBackend | null,
    onMetric: (metric: CacheMetric) => void = () => {},
  ) {
    this.backend = backend;
    this.onMetric = onMetric;
  }

  async get<T>(
    namespace: CacheNamespace,
    key: string,
    version: string,
  ): Promise<T | undefined> {
    const started = performance.now();
    if (!this.backend) {
      this.onMetric({ namespace, outcome: "bypass", latencyMs: 0 });
      return undefined;
    }
    try {
      const value = await withTimeout(
        this.backend.get(cacheKey(namespace, key, version)),
        CACHE_COMMAND_TIMEOUT_MS,
      );
      const outcome = value === null ? "miss" : "hit";
      this.onMetric({ namespace, outcome, latencyMs: elapsed(started) });
      return value === null ? undefined : (JSON.parse(value) as T);
    } catch {
      this.onMetric({
        namespace,
        outcome: "error",
        latencyMs: elapsed(started),
      });
      return undefined;
    }
  }

  async set<T>(
    namespace: CacheNamespace,
    key: string,
    version: string,
    value: T,
    ttlSeconds: number,
  ): Promise<void> {
    if (!this.backend) {
      this.onMetric({ namespace, outcome: "bypass", latencyMs: 0 });
      return;
    }
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 86_400)
      throw new RangeError("Cache TTL must be between 1 and 86400 seconds");
    const started = performance.now();
    try {
      await withTimeout(
        this.backend.set(
          cacheKey(namespace, key, version),
          JSON.stringify(value),
          ttlSeconds,
        ),
        CACHE_COMMAND_TIMEOUT_MS,
      );
      this.onMetric({
        namespace,
        outcome: "write",
        latencyMs: elapsed(started),
      });
    } catch {
      this.onMetric({
        namespace,
        outcome: "error",
        latencyMs: elapsed(started),
      });
    }
  }

  async invalidate(namespace: CacheNamespace): Promise<void> {
    if (!this.backend) {
      this.onMetric({ namespace, outcome: "bypass", latencyMs: 0 });
      return;
    }
    const started = performance.now();
    try {
      await withTimeout(
        this.backend.deletePrefix(`explorex:${namespace}:`),
        CACHE_INVALIDATION_TIMEOUT_MS,
      );
      this.onMetric({
        namespace,
        outcome: "invalidate",
        latencyMs: elapsed(started),
      });
    } catch {
      this.onMetric({
        namespace,
        outcome: "error",
        latencyMs: elapsed(started),
      });
    }
  }
}

/** Hashes per-user scope values so keys cannot expose user identifiers. */
export function scopedCacheKey(key: string, userId: string): string {
  const scope = createHash("sha256").update(userId).digest("hex");
  return `user:${scope}:${key}`;
}

function cacheKey(namespace: CacheNamespace, key: string, version: string) {
  const safeKey = createHash("sha256").update(key).digest("hex");
  const safeVersion = createHash("sha256")
    .update(version)
    .digest("hex")
    .slice(0, 16);
  return `explorex:${namespace}:${safeVersion}:${safeKey}`;
}

function elapsed(started: number) {
  return Math.max(0, Math.round(performance.now() - started));
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    operation,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Redis command timeout")),
        timeoutMs,
      );
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
