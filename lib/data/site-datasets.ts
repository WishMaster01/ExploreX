import { prisma } from "@/lib/db";
import { APP_CONFIG } from "@/lib/config";
import { LruTtlCache } from "@/lib/algorithms/cache/lru-ttl-cache";
import { serverLogger } from "@/lib/observability/server-logger";
import { getSharedCache } from "@/lib/infrastructure/redis";
import "server-only";

const datasetCache = new LruTtlCache<unknown>(
  APP_CONFIG.cache.siteDatasetEntries,
  APP_CONFIG.cache.siteDatasetTtlMs,
);

/** Read curated content from PostgreSQL with a bounded per-process cache and fallback. */
export async function loadSiteDataset<T>(key: string, fallback: T): Promise<T> {
  const sharedCache = await getSharedCache();
  const distributed = await sharedCache.get<T>(
    "destination-manifest",
    key,
    process.env.DESTINATION_DATA_VERSION ?? "1",
  );
  if (distributed !== undefined) {
    serverLogger.info("cache.site_dataset.hit", {
      dataset: key,
      tier: "redis",
    });
    await datasetCache.set(key, distributed);
    return distributed;
  }
  const cached = await datasetCache.get(key);
  if (cached !== undefined) {
    serverLogger.info("cache.site_dataset.hit", { dataset: key });
    return cached as T;
  }
  serverLogger.info("cache.site_dataset.miss", { dataset: key });
  try {
    const record = await prisma.siteDataset.findUnique({
      where: { key },
      select: { content: true },
    });
    if (record?.content !== undefined) {
      await datasetCache.set(key, record.content);
      await sharedCache.set(
        "destination-manifest",
        key,
        process.env.DESTINATION_DATA_VERSION ?? "1",
        record.content,
        300,
      );
      return record.content as T;
    }
  } catch {
    // The checked-in dataset remains available while a database is being set up.
  }
  await datasetCache.set(key, fallback);
  await sharedCache.set(
    "destination-manifest",
    key,
    process.env.DESTINATION_DATA_VERSION ?? "1",
    fallback,
    300,
  );
  return fallback;
}
