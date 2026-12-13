import { apiError, apiOk, boundedString } from "@/lib/api";
import { LruTtlCache } from "@/lib/algorithms/cache/lru-ttl-cache";
import { fuzzySearch } from "@/lib/algorithms/search/fuzzy-search";
import { Trie } from "@/lib/algorithms/search/trie";
import { DESTINATIONS } from "@/lib/data/destinations";
import { loadSiteDataset } from "@/lib/data/site-datasets";
import { enforceRateLimit } from "@/lib/rate-limit";
import { APP_CONFIG } from "@/lib/config";
import { parseDestinationSearchQuery } from "@/lib/domain/schemas";
import "server-only";
import { withRequestMetrics } from "@/lib/observability/request-metrics";
import { serverLogger } from "@/lib/observability/server-logger";
import { getSharedCache } from "@/lib/infrastructure/redis";

const destinationCache = new LruTtlCache<typeof DESTINATIONS>(
  APP_CONFIG.cache.destinationEntries,
  APP_CONFIG.cache.destinationTtlMs,
);

async function handleGet(request: Request) {
  const url = new URL(request.url);
  const parsedQuery = parseDestinationSearchQuery(url.searchParams);
  if (!parsedQuery)
    return apiError(
      "Destination query parameters are invalid",
      400,
      "VALIDATION_ERROR",
    );
  const query = boundedString(parsedQuery.q, 80);
  const defaultLimit = APP_CONFIG.pagination.defaultDestinations;
  const limit = Math.min(
    APP_CONFIG.pagination.maxDestinations,
    parsedQuery.limit ?? defaultLimit,
  );
  if (query.length < 2) return apiOk({ suggestions: [] });

  const policy = APP_CONFIG.rateLimits.destination;
  const denied = await enforceRateLimit(request, {
    capacity: policy.capacity,
    interval: policy.interval,
    refillRate: policy.refillRate,
    userId: "destination:public",
    keyByIp: true,
  });
  if (denied) return denied;

  const cacheKey = `${query.toLocaleLowerCase()}:${limit}`;
  const sharedCache = await getSharedCache();
  const distributed = await sharedCache.get<typeof DESTINATIONS>(
    "destination-catalog",
    cacheKey,
    process.env.DESTINATION_DATA_VERSION ?? "1",
  );
  if (distributed) {
    serverLogger.info("cache.destination.hit", {
      cache: "destinations",
      tier: "redis",
      resultCount: distributed.length,
    });
    return apiOk({ suggestions: distributed });
  }
  const cached = await destinationCache.get(cacheKey);
  if (cached) {
    serverLogger.info("cache.destination.hit", {
      cache: "destinations",
      resultCount: cached.length,
    });
    return apiOk({ suggestions: cached });
  }
  serverLogger.info("cache.destination.miss", { cache: "destinations" });

  try {
    const destinations = await loadSiteDataset("destinations", DESTINATIONS);
    const labelTrie = new Trie(
      destinations.flatMap((destination) => [
        destination.label,
        destination.city,
        destination.country,
        ...(destination.state ? [destination.state] : []),
      ]),
    );
    const prefixLabels = new Set(labelTrie.search(query, limit * 2));
    const ranked = fuzzySearch(
      query,
      destinations.map((destination) => ({
        ...destination,
        aliases: [
          ...(destination.aliases ?? []),
          destination.city,
          destination.country,
          ...(destination.state ? [destination.state] : []),
        ],
        popularity:
          (destination.popularity ?? 0) +
          (prefixLabels.has(destination.label) ||
          prefixLabels.has(destination.city)
            ? 20
            : 0),
      })),
      limit,
    ).map(({ matchScore, ...destination }) => ({
      ...destination,
      matchScore: Math.round(matchScore * 1000) / 1000,
    }));
    await destinationCache.set(cacheKey, ranked);
    await sharedCache.set(
      "destination-catalog",
      cacheKey,
      process.env.DESTINATION_DATA_VERSION ?? "1",
      ranked,
      300,
    );
    return apiOk({ suggestions: ranked });
  } catch {
    return apiError(
      "Destination search is unavailable",
      503,
      "SERVICE_UNAVAILABLE",
    );
  }
}

export function GET(request: Request) {
  return withRequestMetrics(request, "GET /api/destinations", () =>
    handleGet(request),
  );
}
