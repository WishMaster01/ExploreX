import { describe, expect, it, vi } from "vitest";
import {
  NamespacedCache,
  scopedCacheKey,
  type CacheBackend,
} from "./cache-store";

class MemoryBackend implements CacheBackend {
  readonly entries = new Map<string, { value: string; expiresAt: number }>();
  now = 0;
  fail = false;

  async get(key: string) {
    if (this.fail) throw new Error("connection refused");
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number) {
    if (this.fail) throw new Error("connection refused");
    this.entries.set(key, { value, expiresAt: this.now + ttlSeconds * 1_000 });
  }

  async delete(key: string) {
    if (this.fail) throw new Error("connection refused");
    return Number(this.entries.delete(key));
  }

  async deletePrefix(prefix: string) {
    if (this.fail) throw new Error("connection refused");
    let count = 0;
    for (const key of this.entries.keys())
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
        count += 1;
      }
    return count;
  }
}

describe("namespaced shared cache behavior", () => {
  it("serves a hit after a miss and preserves the stored source timestamp", async () => {
    const backend = new MemoryBackend();
    const events = vi.fn();
    const cache = new NamespacedCache(backend, events);
    expect(
      await cache.get("weather", "26.9,75.8", "open-meteo-v1"),
    ).toBeUndefined();
    const value = {
      source: { retrievedAt: "2026-12-13T00:00:00.000Z" },
      temperatureCelsius: 23,
    };
    await cache.set("weather", "26.9,75.8", "open-meteo-v1", value, 300);
    expect(await cache.get("weather", "26.9,75.8", "open-meteo-v1")).toEqual(
      value,
    );
    expect(events).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "weather", outcome: "hit" }),
    );
  });

  it("expires entries and does not return stale values", async () => {
    const backend = new MemoryBackend();
    const cache = new NamespacedCache(backend);
    await cache.set("destination-catalog", "q:jaipur", "v1", ["Jaipur"], 1);
    backend.now = 1_001;
    expect(
      await cache.get("destination-catalog", "q:jaipur", "v1"),
    ).toBeUndefined();
  });

  it("invalidates a namespace without touching another namespace", async () => {
    const backend = new MemoryBackend();
    const cache = new NamespacedCache(backend);
    await cache.set("destination-catalog", "q:a", "v1", 1, 10);
    await cache.set("weather", "point:a", "v1", 2, 10);
    await cache.invalidate("destination-catalog");
    expect(await cache.get("destination-catalog", "q:a", "v1")).toBeUndefined();
    expect(await cache.get("weather", "point:a", "v1")).toBe(2);
  });

  it("misses when the cache version changes", async () => {
    const cache = new NamespacedCache(new MemoryBackend());
    await cache.set(
      "destination-manifest",
      "jaipur-in",
      "v1",
      { count: 2 },
      10,
    );
    expect(
      await cache.get("destination-manifest", "jaipur-in", "v2"),
    ).toBeUndefined();
  });

  it("fails open for cache errors and for an unavailable optional backend", async () => {
    const backend = new MemoryBackend();
    backend.fail = true;
    const events = vi.fn();
    const cache = new NamespacedCache(backend, events);
    expect(await cache.get("weather", "key", "v1")).toBeUndefined();
    await expect(
      cache.set("weather", "key", "v1", { x: 1 }, 10),
    ).resolves.toBeUndefined();
    const disabled = new NamespacedCache(null, events);
    expect(await disabled.get("weather", "key", "v1")).toBeUndefined();
    expect(events).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "weather", outcome: "error" }),
    );
    expect(events).toHaveBeenCalledWith(
      expect.objectContaining({ namespace: "weather", outcome: "bypass" }),
    );
  });

  it("bounds stalled Redis cache commands", async () => {
    vi.useFakeTimers();
    try {
      const stalled: CacheBackend = {
        get: () => new Promise(() => {}),
        set: () => new Promise(() => {}),
        delete: () => new Promise(() => {}),
        deletePrefix: () => new Promise(() => {}),
      };
      const cache = new NamespacedCache(stalled);
      const pending = cache.get("weather", "coordinates", "v1");
      await vi.advanceTimersByTimeAsync(151);
      await expect(pending).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("isolates per-user keys without exposing user identifiers", () => {
    const first = scopedCacheKey("recommendation", "user-a");
    const second = scopedCacheKey("recommendation", "user-b");
    expect(first).not.toBe(second);
    expect(first).not.toContain("user-a");
    expect(second).not.toContain("user-b");
  });

  it("rejects invalid TTLs to keep cache growth bounded", async () => {
    const cache = new NamespacedCache(new MemoryBackend());
    await expect(cache.set("weather", "key", "v1", {}, 86_401)).rejects.toThrow(
      "Cache TTL",
    );
  });
});
