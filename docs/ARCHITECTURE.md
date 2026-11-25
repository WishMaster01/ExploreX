# ExploreX architecture (repository audit)

Audit snapshot: 2026-11-25. This document describes the checked-in application. Provider availability and production deployment state are not inferred from local configuration. Provider terms and data coverage are summarized in [DATA-SOURCES.md](./DATA-SOURCES.md); see `docs/DECISIONS/` for accepted design decisions.

## System map

```mermaid
flowchart TD
  Browser[Next.js App Router pages and client components]
  Clerk[Clerk session and provider]
  Proxy[proxy.ts middleware]
  Routes[App Router API handlers]
  Validation[Zod request and response schemas]
  Services[Application services and domain logic]
  AI[Intermediate chat via OpenRouter]
  Agent[LangGraph final planner]
  RAG[Evidence retrieval: PostgreSQL FTS and pgvector]
  Models[OpenRouter or Gemini, configured]
  Providers[Typed travel-data ports and adapters]
  Cache[Process-local LRU TTL caches]
  Queue[Process-local bounded queues]
  Limits[Arcjet, production; local sliding window fallback]
  DB[PostgreSQL via Prisma 7 and pg adapter]

  Browser --> Proxy
  Proxy -->|protects non-public pages; API excluded| Clerk
  Browser --> Routes
  Routes --> Clerk
  Routes --> Validation
  Routes --> Limits
  Routes --> Services
  Services --> Cache
  Services --> Queue
  Services --> AI
  Routes --> Agent
  Agent --> RAG
  Agent --> Models
  Services --> Providers
  Providers -->|optional configured integrations| External[Travel providers]
  RAG --> DB
  Services --> DB
  Routes --> DB
```

Middleware intentionally leaves `/api(.*)` public at the middleware boundary. API handlers are responsible for authentication, public access validation, ownership, and rate limiting. `/api/reminders/due` instead uses a cron bearer secret.

## Request, data, and deployment diagrams

The following diagrams describe the checked-in architecture. A line to an external provider means an adapter exists; it does not mean production credentials, account terms, or live behavior have been verified. The current destination evidence corpus is too small to pass the full itinerary evidence gate.

### Trip-planning request lifecycle

```mermaid
sequenceDiagram
  actor User
  participant UI as ChatBox and itinerary UI
  participant API as POST /api/aimodel
  participant Auth as Clerk auth and rate limit
  participant Graph as LangGraph planner
  participant RAG as Evidence retrieval
  participant Model as Configured LLM provider
  participant Opt as Deterministic optimizer
  participant DB as PostgreSQL
  User->>UI: Enter preferences and request plan
  UI->>API: Versioned final request
  API->>Auth: Authenticate, validate, limit
  Auth-->>API: Authorized user
  API->>DB: Start/update AgentRun metadata
  API->>Graph: Execute bounded graph
  Graph->>RAG: Retrieve filtered, traceable evidence
  RAG-->>Graph: Evidence and missing fact types
  alt Evidence below required threshold
    Graph-->>API: insufficient_evidence, citations, missing facts
  else Evidence sufficient
    Graph->>Model: Extract preferences and produce typed candidate
    Model-->>Graph: Schema-validated candidate
    Graph->>Opt: Schedule, rank, route estimate, budget allocation
    Opt-->>Graph: Deterministic optimization result
    Graph->>Graph: Validate constraints and assemble response
    Graph-->>API: ready plan with evidence and warnings
  end
  API-->>UI: Validated response; UI does not auto-save
  User->>UI: Explicitly save reviewed trip
  UI->>DB: POST /api/trips, owner-scoped transaction
```

The intermediate chat request uses the separate constrained chat prompt; the graph is invoked for final planning. Final saving is a separate request after user review.

### RAG ingestion and retrieval

```mermaid
flowchart LR
  Registry[Source registry: rights, storage, attribution] --> Curated[Reviewed corpus records]
  Curated --> Validate[Zod validation and source policy check]
  Validate --> DryRun[Dry-run report and quarantine]
  DryRun --> Normalize[Normalize, hash, version, chunk]
  Normalize --> Embed[Optional OpenRouter embeddings]
  Normalize --> Persist[(PostgreSQL documents and chunks)]
  Embed --> Persist
  Query[Bounded destination query] --> Filter[Visibility, owner, status, taxonomy, geography filters]
  Persist --> Filter
  Filter --> FTS[PostgreSQL full-text candidates]
  Filter --> Vector[pgvector candidates when configured]
  FTS --> Rank[BM25 and reciprocal-rank fusion]
  Vector --> Rank
  Rank --> Evidence[Evidence with source and retrieval metadata]
  Evidence --> Gate{Required fact coverage?}
  Gate -->|yes| Planner[Planner may create candidate]
  Gate -->|no| Abstain[Explicit insufficient-evidence response]
```

Ingestion commands are operator-run. They do not run in an HTTP request or background worker. The checked-in corpus contains five Jaipur identity/name records and does not satisfy the full-plan gate.

### LangGraph workflow

```mermaid
flowchart TD
  Start([START]) --> Validate[requestValidation]
  Validate -->|valid| Preferences[preferenceExtraction]
  Validate -->|invalid| Final[finalResponse]
  Preferences -->|valid| Retrieve[evidenceRetrieval]
  Preferences -->|failure| Final
  Retrieve -->|sufficient evidence| Candidate[candidateGeneration]
  Retrieve -->|missing evidence or error| Final
  Candidate -->|valid candidate| Initial[initialPlan]
  Candidate -->|one bounded repair remains| Candidate
  Candidate -->|invalid or provider failure| Final
  Initial --> Optimize[optimization]
  Optimize --> Constraints[constraintValidation]
  Constraints -->|passes| Explain[explanation]
  Constraints -->|fails| Final
  Explain --> Final
  Final --> End([END])
```

Each node updates typed state and bounded execution metadata. Model output cannot bypass evidence or constraint validation. Invalid candidate output has at most one repair attempt; graph step, request, model, and time budgets bound execution. See [AGENTIC-TRIP-PLANNER.md](./AGENTIC-TRIP-PLANNER.md).

### Provider abstraction

```mermaid
flowchart LR
  Feature[Route, weather, currency, place feature] --> Port[Provider-neutral typed port]
  Port --> Select[Server-side provider selector]
  Select -->|auto and configured| Adapter[Provider adapter]
  Select -->|fixture mode| Fixture[Checked-in Jaipur name fixtures]
  Select -->|disabled or unavailable| Empty[Typed unavailable result]
  Adapter --> HTTP[Fixed provider origin, timeout, bounded retry]
  HTTP --> Normalize[Validate and normalize response]
  Fixture --> Normalize
  Normalize --> Contract[ExploreX result, source, retrieval time, freshness]
  Contract --> Feature
```

Google adapters and Frankfurter have no verified live requests in this audit; only selected legacy flows have user-facing consumers. Fixture mode does not synthesize route, weather, price, or availability data. Provider response storage remains constrained by the source-specific terms in [DATA-SOURCES.md](./DATA-SOURCES.md).

### Deployment and background work

```mermaid
flowchart TB
  Browser[Browser] --> Edge[Hosting platform and Next.js proxy]
  Edge --> Web1[Next.js instance]
  Edge -. horizontal scale .-> WebN[Additional Next.js instances]
  Web1 --> Clerk[Clerk]
  Web1 --> Arcjet[Arcjet shared rate limits]
  Web1 --> PG[(Managed PostgreSQL)]
  Web1 --> AI[OpenRouter or Gemini, configured]
  Web1 --> Travel[Optional provider adapters]
  Web1 --> Local[Per-process cache and bounded queues]
  WebN --> PG
  WebN --> Arcjet
  Operator[Maintainer CLI] --> Scripts[Validate/import datasets and RAG]
  Scripts --> PG
  Scheduler[External scheduler, if configured] --> Due[GET /api/reminders/due]
  Due --> PG
  Due -. returns due rows only; no delivery or claim .-> Scheduler
  Web1 -. optional OTLP export .-> Telemetry[External OTLP collector]
```

No durable queue, reminder delivery worker, scheduler manifest, or shared application cache is included. Caches and queues are process-local. A deployment must supply PostgreSQL, identity and any enabled provider services; production configuration is enforced by `npm start`'s prestart validator.

### Core database relationships

```mermaid
erDiagram
  USER ||--o{ TRIP : owns
  USER ||--o{ REMINDER : owns
  USER ||--o{ COMMUNITY_DISCOVERY : contributes
  USER o|--o{ COMMUNITY_DISCOVERY : moderates
  USER ||--o{ DISCOVERY_SIGNAL : records
  COMMUNITY_DISCOVERY ||--o{ DISCOVERY_SIGNAL : receives
  USER ||--o{ SAVED_DISCOVERY : saves
  COMMUNITY_DISCOVERY ||--o{ SAVED_DISCOVERY : saved_as
  TRIP ||--o{ TRIP_DAY : projects
  TRIP_DAY ||--o{ TRIP_ACTIVITY : contains
  TRIP ||--o{ TRIP_HOTEL : projects
  TRIP ||--o{ ITINERARY_ITEM : legacy_projection
  TRIP ||--o{ REMINDER : may_reference
  USER o|--o{ AGENT_RUN : owns
  AGENT_RUN ||--o{ AGENT_TASK : records
  KNOWLEDGE_SOURCE ||--o{ KNOWLEDGE_DOCUMENT : versions
  KNOWLEDGE_DOCUMENT ||--o{ KNOWLEDGE_CHUNK : chunks
  USER o|--o{ KNOWLEDGE_DOCUMENT : owns_private_document
  TRIP ||--o{ COMMUNITY_TRIP_FEEDBACK : receives
  USER ||--o{ COMMUNITY_TRIP_FEEDBACK : submits
  TRIP ||--o{ DISCOVERY_FEEDBACK : contextualizes
  USER ||--o{ DISCOVERY_FEEDBACK : submits
  COMMUNITY_DISCOVERY ||--o{ DISCOVERY_FEEDBACK : receives
```

`Trip.plan` remains the complete saved JSON snapshot; relational day/activity/hotel tables are queryable projections. The schema also contains legacy and operational tables not drawn here. See `prisma/schema.prisma` for keys, indexes, delete behavior, and fields.

## Repository boundaries

- `app/`: Next.js App Router pages, layouts, route handlers, planner interface, city pages, saved trips/cities, admin and travel signals.
- `app/api/`: handlers for users, trips, AI, destinations, weather, city guides, saved cities, stories, reminders, site datasets, statistics and admin analytics.
- `app/create-new-trip/_components/`: preference/chat collection, generated-plan dashboard, itinerary panels and export.
- `components/`, `context/`, `hooks/`: shared visual components, client state and UI hooks.
- `lib/ai/`: versioned prompts, OpenRouter client calls, response parsing, retry/timeout errors and cache keys.
- `lib/travel-data/`: provider contract, optional Google Places exact-name matching, source labels and saved-plan source sanitization.
- `lib/algorithms/`, `lib/trip-optimizer.ts`: pure search, Haversine/route ordering, scheduling, budget allocation/knapsack, ranking, cache and local rate limiting.
- `lib/domain/`: Zod schemas, types and ownership predicates.
- `lib/data/`: curated destinations, city guides, travel signals, AI feature prompts and site datasets.
- `lib/observability/`: redacted structured request/provider logs and best-effort AI analytics.
- `prisma/`: PostgreSQL Prisma schema and ten committed migrations. `lib/generated/prisma/` is generated and ignored.
- `scripts/`: legacy DB seed and city-guide/site-dataset seed scripts.
- `docs/`: architecture, data sources, AI/RAG evaluation, security, operations, launch gates and quality report. Earlier audit files are historical unless explicitly marked current.

## Phase 1 domain boundaries

`lib/domain/travel.ts` is the canonical provider-neutral contract layer. It models destinations, places (shared by experiences/restaurants/hotels), route legs, weather observations, guides, discoveries and itinerary activities. Money estimates carry ISO currency and a unit; source metadata can differ at entity and price level. `lib/travel-data/legacy-trip-adapter.ts` maps existing AI trip data into these contracts without guessing unresolved country or currency values. Source states and freshness fields are defined in [ADR 0001](./DECISIONS/0001-domain-contracts.md).

`lib/travel-data/ports.ts` defines provider inputs and canonical outputs. Implementations translate vendor structures inside adapters. Existing saved-trip AI JSON and routes remain compatible; `TravelDataProvider` no longer returns `unknown` for unavailable route/weather/currency capabilities. New typed application errors live in `lib/domain/errors.ts`; `lib/env.ts` parses optional server settings at DB, AI, Places, admin and cron feature boundaries, and request correlation parsing is exported from request metrics. See [ADR 0002](./DECISIONS/0002-application-boundaries.md) for dependency direction and gradual migration rules.

## Phase 2 destination catalog

`data/catalogs/destinations.json` is the canonical destination catalog. `lib/data/destinations.ts` adapts it to the existing search/map/weather option type; aliases, geographic type, country code and verification state stay in the canonical source. `data/catalogs/travel-taxonomy.json` and `source-registry.json` define category IDs, attribution, license, storage policy and source status. Each destination has normalized typed JSON files and a generated coverage manifest under `data/destinations/<id>/`. Zod contracts live in `lib/domain/travel-data-schemas.ts`; the earlier Jaipur schemas and top-level Jaipur JSON files remain compatibility data.

`GET /api/catalog/[destination]` returns validated ExploreX contracts for all catalog destinations, reads validated `site_datasets` values when fully imported, and otherwise falls back to checked-in JSON. Its output-tracing include keeps these files available in Node server deployments. Search/map UI coordinates from the legacy catalog are marked `NEEDS_REVIEW` until their original sources are established; the map no longer draws a made-up flight path. `npm run travel-data:validate`, `travel-data:manifest`, and `travel-data:report` validate and generate coverage; `travel-data:import` is a dry run, and `--apply` performs transactional upserts. The 40 legacy destination entries are preserved; only Jaipur has sourced attraction records. See [travel data policy and workflow](./TRAVEL_DATA.md) and [generated coverage](./TRAVEL_DATA_COVERAGE.md).

## Trip-generation path

1. `/create-new-trip` collects preferences in `ChatBox`. Intermediate chat calls `POST /api/aimodel` with `isFinal: false`; it is a constrained LLM response, not source-grounded evidence.
2. Final planning sends a versioned request to the same handler. The server authenticates the Clerk user, bounds and validates the request, applies the final-planner rate limit, resolves the local user ID and creates an `AgentRun` record.
3. `runAgentTripPlanner` invokes the bounded LangGraph workflow. It records node attempts in `AgentTask`, enforces execution timeout and graph-step limits, and updates the run status and aggregate metrics. It does not configure a durable checkpoint/resume system.
4. Preference extraction reads explicitly stated preferences, then `retrieveKnowledge` obtains visibility-, owner-, destination-, status-, and source-filtered evidence. The evidence sufficiency gate checks fact coverage before candidate generation. With the current five Jaipur identity/name documents, the graph returns `insufficient_evidence` and does not call the candidate-generation model.
5. When an adequately sourced corpus is available, the graph asks the configured OpenRouter or Gemini model for a schema-constrained candidate using only the evidence. One invalid model output may be retried once. Retrieved documents and user messages are untrusted data, not instructions.
6. The application overlays explicit user preferences, marks generated fields as AI-generated, runs `optimizeTripPlan`, and checks itinerary day count and place/accommodation names against retrieved evidence. Only a plan that passes validation receives status `ready`; failures do not include a plan.
7. The UI renders citations, estimates, warnings, route and budget panels. The user explicitly saves only after review. `POST /api/trips` authenticates again, validates and sanitizes the plan, computes an owner-scoped hash, and transactionally stores the trip, relational projections and analytics event.

The Playwright test intercepts the final planner response with `testPlan`; it exercises UI editing and save behavior but bypasses real retrieval and model calls. See [DEMO.md](./DEMO.md) and [AI-AND-RAG-EVALUATION.md](./AI-AND-RAG-EVALUATION.md).

AI feature answers use a separate `/api/ai-features` path with bounded request schema, specialized local prompts, queue/rate limits and output from OpenRouter. They are not grounded in retrieval sources.

## Existing capabilities to preserve

- Clerk sign-in/sign-up and per-handler authorization; owner-scoped saved trip/reminder/city APIs; role/allowlist admin analytics.
- Trip preference form/chat, schema-validated candidate itinerary generation, explicit save, per-user duplicate detection, saved trip filtering/pagination/favorites/duplicate/delete/export, the source-backed India catalog, public curated content, weather lookup for recognized catalog destinations, reminders as stored records, and admin analytics. Legacy city guide routes redirect to the India catalog; production saved-city creation is paused and existing records show names only.
- Pure algorithm modules for fuzzy/trie destination search, route ordering, feasibility scheduling, budget split/knapsack and candidate ranking.
- PostgreSQL persistence with migration history, normalized queryable itinerary rows, timestamps with time zone, money projection fields and supporting indexes.
- Input size/schema limits, AI/provider timeouts and retries, bounded process-local queues, rate limiting, source labels, safe external-link handling in reviewed flows, security headers, structured logs and route-level mocked security regression tests.

## Trust and data boundaries

- Model-generated venue identities, coordinates, ratings, addresses, prices, hours, and availability are estimates. Google Places exact-name matching does not make those other attributes verified. Weather is live from Open-Meteo only when the weather API is used.
- Destination suggestions and city guide catalogs are local editorial/static content; DB guide rows are seeded copies, not a live travel inventory. The public stories endpoint intentionally returns an empty list; it does not publish user trips or curated guides as traveler stories. Unmounted legacy city-map/carousel/detail/story components with misleading claims were removed in the final audit. Legacy saved-city rows now expose names only; production writes are paused until reviewed guides exist.
- Maps link out to Google Maps; embedded coordinates can be model-generated. Maps are not an authoritative route provider. Unsplash images can be category-based illustrations unrelated to named places.
- Request-controlled external fetch URLs were not found in the inspected weather/Places routes: they use fixed provider origins. Saved-plan image URLs are sanitized to allowed hosts. Future outbound URL fields need explicit scheme/host rules.
- No cross-user IDOR was found in the inspected trip, reminder, city-save, or admin paths. Middleware's public API matcher means new handlers must keep their own authorization and validation. Tests mock auth/database and do not exercise a real deployment.

## Persistence, deployment and migration concerns

- Prisma 7 uses the `prisma-client` generator into `lib/generated/prisma`; runtime uses `@prisma/adapter-pg` with `DATABASE_URL`. Prisma CLI uses `DIRECT_URL` from `prisma.config.ts`. README calls for pooled runtime and direct migration URLs.
- `Trip.plan` JSON is the full validated snapshot; `TripDay`/`TripActivity` and `TripHotel` overlap as queryable projections; legacy `ItineraryItem` remains. New saves use relational days/activities, while renderer/API details currently read JSON. Define which representation is authoritative before new edits.
- Money is partly text and partly integer minor-unit projections; currency code is optional. No exchange-rate provider or trip start/end persistence exists in relational models. Reminder dates store a UTC instant and IANA timezone.
- Ten migrations include additive tables/columns, enum conversions and a JSON backfill. The persistence-hardening migration aborts on unsupported user/reminder enum values and interprets legacy timestamp-without-time-zone values as UTC. Production rollout needs backup/restore verification, data preflight and migration rehearsal.
- There is no PostGIS extension, geography column, geospatial index, or geographic SQL query. Coordinates are optional floats with range validation only.
- AI/provider queues and caches are in-process, not durable/shared. There is no background job service; due-reminder endpoint only returns up to 100 due rows and does not claim/deliver/advance them. Arcjet is required for production rate limiting. A GitHub Actions workflow runs CI and conditionally runs authenticated Playwright E2E when test credentials are present. OTLP export is configurable, but no vendor-specific error-tracking account or Web Vitals collector is configured. There is no Docker deployment or scheduler manifest.
- No dependency additions are recommended solely for this audit. A shared cache/queue, PostGIS, booking/travel inventory or observability vendor requires a measured/product requirement and separate decision.

For prioritized findings and phase dependencies, see [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md). For route-level risks and actual baseline commands, see [EXISTING_SYSTEM_AUDIT.md](./EXISTING_SYSTEM_AUDIT.md).

# Travel knowledge retrieval

Travel facts are sourced from the source registry and curated corpus, validated in `lib/rag/schemas.ts`, ingested by `scripts/ingest-travel-knowledge.mjs`, then stored as versioned relational documents/chunks in PostgreSQL. `lib/rag/retrieve.ts` applies publication, verification, owner, taxonomy, and geographic filters before hybrid semantic/keyword ranking. Planner generation consumes traceable evidence only after the domain evidence gate passes; otherwise the API returns a structured uncertainty response. See [AI and RAG evaluation](AI-AND-RAG-EVALUATION.md) and [Decision 0005](DECISIONS/0005-postgres-pgvector-travel-rag.md) for migration and evaluation limits.
