# Redis cache deployment

Redis is an optional, shared acceleration layer. PostgreSQL/Prisma remains the
source of truth, and the application remains usable when Redis is absent or
unavailable. The web process creates one lazy node-redis client; it uses a
1.5-second connect timeout, at most two reconnect attempts, a bounded command
queue, and no offline command queue. `rediss://` enables TLS. Production
configuration rejects a configured non-TLS Redis URL.

## Environment

- `REDIS_URL`: optional Redis connection URL. Use a private network endpoint,
  TLS (`rediss://`), a dedicated ACL user restricted to ExploreX keys, and a
  provider-enforced memory limit with an eviction policy such as `allkeys-lru`.
- `DESTINATION_DATA_VERSION`: optional version string, default `1`. Bump it
  when checked-in destination catalog/manifest data changes. RAG ingestion also
  explicitly deletes destination catalog, manifest, and public-place cache
  namespaces after a successful apply.

Do not put Redis credentials in client-exposed `NEXT_PUBLIC_*` settings. Set
connection and memory limits in the managed Redis deployment. The application
uses a single connection per process and caps queued commands at 100.

## Implemented namespaces

All keys include `explorex:<namespace>:<version-hash>:<key-hash>`. Redis TTL is
authoritative; a cache hit retains the original provider `retrievedAt` and never
changes source verification timestamps.

| Namespace | Use | TTL | Version / invalidation |
| --- | --- | ---: | --- |
| `destination-catalog` | Public destination search results | 5 min | `DESTINATION_DATA_VERSION`; namespace clear after applied destination ingestion |
| `destination-manifest` | Public curated site datasets | 5 min | `DESTINATION_DATA_VERSION`; namespace clear after applied destination ingestion |
| `weather` | Open-Meteo forecast responses | 5 min | `open-meteo-v1`; provider/date/coordinate parameters are in key |

The legacy bounded process-local caches remain as a fallback and are not
considered shared invalidation. Their short TTLs bound stale catalog content
when Redis is unavailable. No stale-while-revalidate behavior is used.

## Deliberately not cached

- RAG retrieval: a query may contain private trip details, and evidence must be
  retrieved fresh so current source status and `retrievedAt` remain meaningful.
- Embeddings: no provider request is skipped based on user query text.
- Personalized recommendations and itinerary outputs: private user data is
  never placed in global cache keys.
- Google Maps route responses: route content is not stored because the Maps
  Platform restricts caching. The application performs only in-run route
  deduplication. See [Routes API policies](https://developers.google.com/maps/documentation/routes/policies).
- Hotel/restaurant provider responses: no permitted availability provider is
  currently configured.

Open-Meteo states that API data is offered under CC BY 4.0; the returned
attribution and original observation time are retained. See
[Open-Meteo terms](https://open-meteo.com/en/terms).

## Security and failure policy

Redis contains only public catalog/manifest/weather payloads. It never stores
passwords, tokens, payment data, or private user records. Keys hash query
material; a helper hashes user scope if a future private cache is approved, but
no private cache is currently enabled. Redis errors bypass optional caching and
do not replace PostgreSQL reads.

Production rate limiting remains Arcjet-backed and fails closed when Arcjet is
not configured. Authenticated user limits are also coordinated through an
atomic Redis token bucket using the configured capacity/refill rate. Redis
timeouts or errors fall through to Arcjet; IP-scoped limits stay with Arcjet so
untrusted forwarding headers are never used as Redis identity. In development,
Redis coordinates user-scoped limits when available and the bounded local
limiter remains the fallback. Health readiness reports Redis as optional; only
PostgreSQL determines core readiness.

Structured logs report per-process cache hits, misses, writes, errors,
invalidations, operation latency, connection state, and Redis server expiration
and eviction counters from `INFO stats`. These counters are process-local and
should be scraped/aggregated by deployment observability before using them for
capacity planning.

## Performance status

No production Redis endpoint or representative workload is configured in this
repository, so no end-to-end performance improvement is claimed. The new tests
verify cache behavior deterministically; benchmark the deployed Redis path
against the existing PostgreSQL/process-cache path before changing TTLs or
adding more namespaces.
