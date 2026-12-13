# ExploreX India

ExploreX is an India-first travel discovery and itinerary-planning portfolio project. It explores how a travel planner can keep user preferences, source-backed destination evidence, AI-generated suggestions, deterministic route and budget calculations, and community reports distinct and inspectable.

Travel planning often combines destination research, estimated costs, route choices, and venue suggestions from sources with different freshness and reliability. ExploreX's engineering focus is to validate inputs, preserve provenance, show uncertainty, and abstain when its indexed evidence cannot support a complete itinerary.

The canonical destination packs now include structured source-backed records for Jaipur and a limited Varanasi sample. Neither pack is planner-ready: Jaipur is missing admissible accommodation/restaurant and several place facts; Varanasi has no admissible RAG documents or trusted attraction coordinates. The evidence gate correctly abstains. See [the destination comparison](docs/data-quality/destination-comparison.md) and [onboarding workflow](docs/DESTINATION-ONBOARDING.md).

## Feature status

| Status                             | Capabilities                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Implemented in the repository      | Explore India catalog with source metadata; Zod-validated data manifests; source registry and offline validation; PostgreSQL/pgvector RAG pipeline; typed LangGraph workflow with evidence and constraint gates; route/schedule/budget optimization code; authenticated trip persistence, sharing and revocation; moderated community discovery and feedback APIs; security regression tests. |
| Implemented, environment-dependent | Clerk auth; PostgreSQL persistence and migrations; live model calls; Arcjet rate limiting; selected external provider adapters. These require local or deployment credentials and have not all received live-service verification.                                                                                                                                                            |
| Coverage-limited or blocked        | Complete source-backed itinerary generation; neither Jaipur nor Varanasi currently satisfies the planner evidence gate. Public beta is also blocked on privacy/support policies, restore rehearsal, operational ownership, production-like E2E, and provider/account verification.                                                                                                            |
| Planned / unavailable              | Broad reviewed destination coverage; authorized lodging/transport/event inventory; durable background workers and reminder delivery; production alert delivery; cross-instance cache/queue.                                                                                                                                                                                                   |

The repeatable, deterministic UI walkthrough is documented in [docs/DEMO.md](docs/DEMO.md). Its itinerary and community records are labeled test fixtures, not real recommendations, reviews, or verified sources.

## Implemented engineering capabilities

### AI trip planning

- Conversational collection of origin, destination, group size, budget, duration, interests, and special requirements
- Zod-validated structured AI responses with safe JSON extraction
- Exponential retry, bounded request queue, rate limiting, and structured provider failure responses
- Per-user TTL/LRU caching for generated trip plans

### Intelligent planning

- Debounced destination autocomplete using a Trie, fuzzy matching, and Levenshtein distance
- Typo-tolerant hotel and location search
- Haversine distance calculation and nearest-neighbor route ordering with 2-opt refinement
- Non-overlapping itinerary time-slot scheduling using visit duration and opening windows
- 0/1 knapsack activity selection within the available activity budget
- Heuristic hotel/restaurant candidate ranking from supplied fields; generated fields are not verified venue facts
- Cosine-similarity support for ranking related saved trips

### Saved trips and operations

- PostgreSQL-backed trip, hotel, and itinerary persistence
- Dedicated Saved Trips, source-backed Explore India catalog, AI Features, and Travel Signals pages; legacy city guide URLs redirect to the catalog
- Explicit final-step trip saving instead of automatic persistence
- Duplicate detection using SHA-256 plan hashes
- Cursor pagination, destination filtering, favorites, numeric budget/duration sorting, and deletion
- Trip, packing, and booking reminder scheduling with a protected due-reminder endpoint; delivery is not implemented
- Role-protected 30-day admin analytics for active users, generated trips, AI failures, events, and popular destinations
- Clerk authentication, Arcjet token-bucket protection, local sliding-window fallback, validation, and safe API errors

## Technology stack and rationale

| Technology                                  | Role and reason                                                                                                             |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Next.js App Router, React, TypeScript       | Server-rendered public catalog pages with interactive planner and authenticated product surfaces in one application.        |
| PostgreSQL, Prisma 7, `pg` adapter          | Relational ownership and trip data, migrations, full-text search, and pgvector retrieval in the existing database boundary. |
| Zod                                         | Runtime validation at HTTP, provider, dataset, model-output, and persistence boundaries.                                    |
| LangGraph JS                                | Typed, bounded planner steps with explicit evidence, failure, and validation transitions.                                   |
| OpenAI SDK / OpenRouter and optional Gemini | Structured model access behind server-side adapters; keys are never client configuration.                                   |
| Arcjet                                      | Shared production request rate limiting; local in-memory fallback is development-only.                                      |
| Vitest and Playwright                       | Deterministic unit/mocked route tests and authenticated, API-fixture browser flows.                                         |
| Tailwind CSS, Radix UI, Lucide, Motion      | UI composition, accessible primitives, icons, and interaction animation.                                                    |

## Prerequisites

Before running the project, install or create:

- Node.js 20 or later
- npm
- PostgreSQL database, either local or hosted
- Clerk application
- OpenRouter API key when AI planning is enabled

## Environment Variables

Create a `.env` file in the project root. You can copy `.env.example` and replace the placeholders.

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_your_clerk_publishable_key
CLERK_SECRET_KEY=sk_test_your_clerk_secret_key
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/ai_trip_planner
DIRECT_URL=postgresql://postgres:postgres@localhost:5432/ai_trip_planner
OPENROUTER_API_KEY=sk-or-v1-your_openrouter_api_key
# Optional for local development; production requires Arcjet.
ARCJET_KEY=
# Only needed if testing admin analytics or the due-reminder endpoint locally.
ADMIN_USERS=
CRON_SECRET=
# Optional: use Gemini instead of the OpenRouter default.
AI_AGENT_PROVIDER=openrouter
GEMINI_API_KEY=
```

`.env.example` is the canonical environment-variable list, including optional provider, RAG, OTLP, and AI-cost settings. Use development Clerk keys locally. Production startup rejects test keys, mock provider mode, missing required configuration, and non-HTTPS public origins.

### Environment variable reference

| Variable                                              | Purpose                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`                   | Public Clerk key used by the frontend.                                                |
| `CLERK_SECRET_KEY`                                    | Server-side Clerk key used for authentication.                                        |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`                       | Sign-in route used by Clerk.                                                          |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`                       | Sign-up route used by Clerk.                                                          |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`     | Redirect after sign-in fallback.                                                      |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL`     | Redirect after sign-up fallback.                                                      |
| `DATABASE_URL`                                        | Prisma database connection string.                                                    |
| `DIRECT_URL`                                          | Direct PostgreSQL connection string for Prisma operations.                            |
| `OPENROUTER_API_KEY`                                  | Optional for browsing and saved-trip features; required for AI generation.            |
| `AI_AGENT_PROVIDER`                                   | Final planner provider: `openrouter` or `gemini`.                                     |
| `AI_AGENT_MODEL`                                      | Optional provider model override.                                                     |
| `GEMINI_API_KEY`                                      | Required only when the agent planner uses Gemini.                                     |
| `AI_AGENT_TIMEOUT_MS`, `AI_AGENT_EXECUTION_BUDGET_MS` | Per-call timeout and whole-graph execution budget.                                    |
| `RAG_EMBEDDING_MODEL`, `RAG_EMBEDDING_DIMENSIONS`     | Embedding model and vector width; current database schema uses 1536 dimensions.       |
| `OPENROUTER_EMBEDDING_COST_PER_MILLION_USD`           | Optional configured rate for estimated embedding cost; no rate means unknown cost.    |
| `NEXT_PUBLIC_APP_URL`                                 | Recommended production HTTPS origin for canonical URLs, sitemap, and Open Graph URLs. |
| `GOOGLE_MAPS_API_KEY`                                 | Optional server key for Places, Geocoding, and Routes adapters and legacy checks.     |
| `OPEN_METEO_API_KEY`                                  | Required for commercial production weather through Open-Meteo's customer endpoint.    |
| `TRAVEL_ADAPTER_MODE`                                 | Normalized adapter mode: `auto`, local `mock`, or `disabled`.                         |
| `TRAVEL_PLACES_PROVIDER`                              | Places adapter: `auto`, `google_places`, or `disabled`.                               |
| `TRAVEL_GEOCODING_PROVIDER`                           | Geocoding adapter: `auto`, `google_geocoding`, or `disabled`.                         |
| `TRAVEL_ROUTING_PROVIDER`                             | Routing adapter: `auto`, `google_routes`, or `disabled`.                              |
| `TRAVEL_WEATHER_PROVIDER`                             | Weather adapter: `auto`, `open_meteo`, or `disabled`.                                 |
| `TRAVEL_CURRENCY_PROVIDER`                            | Currency adapter: `auto`, `frankfurter`, or `disabled`.                               |
| `OPENROUTER_INPUT_COST_PER_MILLION`                   | Optional account-specific input token price for cost estimates.                       |
| `OPENROUTER_OUTPUT_COST_PER_MILLION`                  | Optional account-specific output token price for cost estimates.                      |
| `ARCJET_KEY`                                          | Arcjet key used for production API rate limiting.                                     |
| `ADMIN_USERS`                                         | Comma-separated admin emails or Clerk user IDs allowed to view `/admin`.              |
| `CRON_SECRET`                                         | Bearer secret used by a scheduler to read due reminders.                              |

Do not commit real `.env` files. This repository keeps `.env` ignored and allows `.env.example` to be committed.

See [provider adapter selection, terms, attribution, and failure behavior](docs/PROVIDER_ADAPTERS.md) before enabling live travel providers.

## Getting Started

Install the locked dependency set:

```bash
npm ci
```

Generate the Prisma client:

```bash
npm run db:generate
```

Prisma 7 generates the application client into `lib/generated/prisma`; this directory is generated during `db:generate`, `typecheck`, and `build` and is not committed. Runtime database connections use the PostgreSQL driver adapter with `DATABASE_URL`. Prisma CLI migrations and schema operations read `DIRECT_URL` from `prisma.config.ts`.

Apply the committed database migration:

```bash
npm run db:deploy
```

For rapid local-only schema prototyping, `npm run db:push` remains available, but committed migrations are the source of truth.

Start the development server:

```bash
npm run dev
```

Open the app at:

```txt
http://localhost:3000
```

## Database Setup

The app uses PostgreSQL with Prisma. For local development, create a database named `ai_trip_planner`:

```sql
CREATE DATABASE ai_trip_planner;
```

Then set `DATABASE_URL` and `DIRECT_URL` in `.env`. Both are required: the application adapter uses `DATABASE_URL`, while Prisma CLI commands use `DIRECT_URL`.

For Neon, use the pooled connection string for `DATABASE_URL` and the direct connection string for `DIRECT_URL`:

```env
DATABASE_URL="postgresql://...-pooler.../ai_trip_planner?sslmode=require&pgbouncer=true"
DIRECT_URL="postgresql://.../ai_trip_planner?sslmode=require"
```

For other hosted PostgreSQL providers, use a runtime-safe pooled connection for `DATABASE_URL` when available and a direct connection for Prisma migrations.

The repository contains ten committed PostgreSQL migrations, including RAG, the agent planner, community discoveries, and revocable trip sharing. This documentation does not assert that they are applied to any hosted or production database. Run `npm run db:deploy` against your intentionally selected local database, then use `npm run rag:db-check` only against a database you have explicitly selected. Community discoveries remain separate from verified RAG evidence and cannot satisfy itinerary evidence requirements.

## AI and travel data

Final trip planning uses a LangGraph request path: explicit preference extraction, RAG retrieval, evidence sufficiency checks, schema-constrained candidate generation, deterministic optimization, constraint validation, and a typed response. Incomplete evidence returns an uncertainty status without a plan. Intermediate preference chat uses a separate constrained prompt. Prompt/workflow versions, provider/model, token usage, retries, status, trace, and optional cost estimates are recorded without raw conversation text; cost remains `null` when provider usage or price inputs are unavailable.

The checked-in curated RAG source corpus generates 29 Jaipur documents from the admitted source policies. It covers the destination, place names/details, two place coordinate records, and selected event/experience facts; it has no indexable hotel or restaurant records and no place opening-hour facts. Varanasi currently generates zero RAG documents because its government source reuse terms have not been reviewed. The planner evidence gate abstains for both destinations. A provider name match does not verify details, prices, coordinates, ratings, schedules, or availability. Provider status, data rights and limits are detailed in [DATA-SOURCES.md](docs/DATA-SOURCES.md) and [PROVIDER_ADAPTERS.md](docs/PROVIDER_ADAPTERS.md).

The catalog has 41 destination IDs, including 15 India entries. Jaipur and Varanasi have canonical packs, but catalog presence and schema validity are not the same as planner readiness. Varanasi's four sourced attraction records have no coordinates; hotels, restaurants, events, experiences, and images are explicitly unavailable. Run `npm run destination:compare` for the current comparison.

All destination-intelligence, budget, packing, routing, and support answers remain advice or estimates unless backed by an explicit source citation. Verify time-sensitive details with official providers.

## Provenance, retrieval, and planning

- The source registry records source owner, URL, allowed use, attribution, storage boundary, and review date. Dataset schemas and source-reference validation reject unknown or non-approved source IDs.
- `npm run destination:validate -- <destinationId>` checks one manifest, its shared schema, provenance links, RAG eligibility, and readiness. It does not refresh sources or certify field-level facts. `npm run travel-data:validate` checks the full catalog structure.
- `npm run rag:validate` checks the curated corpus in dry-run mode. `npm run rag:ingest` applies it to a configured database and can call the embedding provider. Do not use `--apply` style import commands against production data without a reviewed change and backup.
- Retrieval filters by destination, status, visibility/owner and available taxonomy/geography fields; it combines PostgreSQL full-text/BM25 candidates with pgvector candidates when configured. Citations retain document/source identity, attribution, verification status, and retrieval metadata.
- The planner treats user messages and retrieved content as untrusted data. Its graph requires evidence coverage before model candidate generation, retries invalid model output once, then applies deterministic optimizer and itinerary constraint checks.
- Route ordering uses nearest-neighbor plus 2-opt with Haversine straight-line distances when no approved provider route is supplied. Schedule feasibility uses available visit/window constraints. Budget allocation and activity selection are deterministic calculations over model/data inputs; amounts remain estimates, not confirmed prices.

See [AI/RAG evaluation](docs/AI-AND-RAG-EVALUATION.md), [LangGraph workflow](docs/AGENTIC-TRIP-PLANNER.md), and [route optimization](docs/ROUTING-OPTIMIZATION.md) for implementation and evaluation boundaries.

## Security and privacy design

API routes perform their own authentication, validation, ownership checks, and rate limiting. Trip queries are owner-scoped; trip sharing uses revocable hashed bearer tokens and a restricted public projection. Request sizes are bounded, provider URLs are fixed in adapters, and production rate limiting fails closed when Arcjet is missing. RAG retrieval applies server-side visibility and owner predicates. Logs omit prompts, raw request bodies, credentials, and private trip content.

Account export, private-trip access, noindex rules, community moderation, and sharing have mocked route regression tests. These are code controls, not a penetration test or proof of a live deployment. Review [SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md) for residual risks and verification status.

## Demo and portfolio evidence

Run the source-backed destination browse flow and the deterministic UI fixture walkthrough in [docs/DEMO.md](docs/DEMO.md). The UI fixture is visibly labeled and uses fake `Test ...` venue data served by Playwright route interception. It demonstrates editing, rendering, and save/share/feedback/discovery controls; it does **not** prove a real model, RAG, community database record, or trip save works. Public destination pages only present facts currently stored in their checked-in packs with source attribution.

Portfolio contribution highlights reflected in the committed project history:

- Built the bounded LangGraph planner with typed state, evidence sufficiency checks, model-output validation, deterministic optimization, and failure handling.
- Implemented deterministic itinerary route ordering, scheduling, budget allocation, and activity selection.
- Added source-aware India destination datasets, provider abstraction/normalization, and PostgreSQL hybrid RAG ingestion and retrieval.
- Built owner-scoped trip persistence and revocable sharing, plus moderated community discovery and feedback boundaries.
- Added route authorization/security tests, operational telemetry, deployment safeguards, and engineering audit documentation.

These contributions describe committed repository work. They do not imply a live production deployment or verified service availability.

## Prisma Schema

The database contains these models:

| Model            | Description                                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| `User`           | Stores the Clerk-linked profile, subscription, and application role.                                       |
| `Trip`           | Stores trip details, normalized sort fields, favorite/view state, plan hash, and full generated plan JSON. |
| `TripHotel`      | Stores queryable hotel options; it maps to the existing `hotels` table.                                    |
| `TripDay`        | Stores normalized itinerary days and their ordered activities.                                             |
| `TripActivity`   | Stores queryable activity details, coordinates, schedule, and optional minor-unit estimates.               |
| `ItineraryItem`  | Legacy day-wise summary table retained for compatibility; new saves use `TripDay` and `TripActivity`.      |
| `Reminder`       | Stores indexed trip, packing, and booking reminders.                                                       |
| `AnalyticsEvent` | Stores indexed generation and product analytics events.                                                    |

The `20260628000000_product_intelligence` migration adds:

- Unique duplicate detection on `(userId, planHash)`
- User/recency, favorite, budget, and duration trip indexes
- Reminder indexes on user, status, due time, and trip
- Analytics indexes for event type, destination, user, and creation time

The `20261010000000_persistence_hardening` migration adds relational trip days and activities, typed roles and reminder states, reminder time zones, and minor-unit money columns. It backfills days and activities from existing `Trip.plan` JSON and leaves that JSON intact as the complete AI response and provenance record. Backfilled day numbers follow the array order, and the stored JSON retains any original numbering. It also drops the unused global trip-destination index and a redundant hotel index; both can be recreated if future query plans require them.

Before production migration deployment:

1. Take and verify a PostgreSQL backup and confirm a rollback/restore plan.
2. Check that existing `users.role`, `reminders.type`, and `reminders.status` values match the supported enum values. The migration intentionally aborts if it finds an unknown value.
3. Confirm existing timestamp-without-time-zone values represent UTC. The migration interprets them as UTC instants when converting to `timestamptz`; schedule the migration with time for PostgreSQL to rewrite those columns and build indexes.
4. Deploy with `npm run db:deploy`; do not use `db:push` for production. Regenerate the Prisma client as part of the application build/deploy.

The migration is additive for trip data and preserves the source JSON and legacy tables. No production database has been migrated by this change. Trips currently have no calendar start/end dates, so a destination trip time zone is not stored; reminders store an explicit IANA time zone alongside their UTC instant.

## Available Scripts

| Script                    | Description                                      |
| ------------------------- | ------------------------------------------------ |
| `npm run dev`             | Start the Next.js development server.            |
| `npm run build`           | Build the production application.                |
| `npm run start`           | Start the production server after building.      |
| `npm run lint`            | Run the configured lint command.                 |
| `npm run typecheck`       | Run strict TypeScript checking.                  |
| `npm test`                | Run algorithm and reliability tests with Vitest. |
| `npm run db:generate`     | Generate Prisma client types.                    |
| `npm run db:push`         | Push the Prisma schema to the database.          |
| `npm run db:deploy`       | Apply committed Prisma migrations in production. |
| `npm run db:migrate`      | Create and run a Prisma migration.               |
| `npm run db:studio`       | Open Prisma Studio.                              |
| `npm run db:seed`         | Seed the database with demo data.                |
| `npm run prisma:validate` | Validate `prisma/schema.prisma`.                 |

## Main Routes

| Route                      | Description                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `/`                        | Public landing page with source-backed destination coverage and planning entry points.                  |
| `/sign-in`                 | Clerk sign-in page.                                                                                     |
| `/sign-up`                 | Clerk sign-up page.                                                                                     |
| `/create-new-trip`         | Authenticated trip planning workspace.                                                                  |
| `/saved-trips`             | Authenticated saved-trip search, sorting, favorites, reminders, and deletion.                           |
| `/explore-cities`          | Legacy route that redirects to the source-backed India catalog.                                         |
| `/explore-cities/[slug]`   | Legacy city guide route that redirects to the India catalog.                                            |
| `/ai-features`             | Interactive workspaces for five specialized travel AI agents.                                           |
| `/travel-signals/[signal]` | Weather, route, safety, and budget planning guidance.                                                   |
| `/admin`                   | Role-protected product analytics dashboard.                                                             |
| `/explore-india`           | Source-backed destination and travel-theme catalog.                                                     |
| `/uncovered`               | Moderated community discovery submissions; excluded from search indexing during beta.                   |
| `/settings`                | Clerk profile, private browser preferences, and authenticated account-data export.                      |
| `/saved-cities`            | Authenticated legacy city-name bookmarks; guide details are unverified and production saves are paused. |

## API Routes

| Method           | Endpoint               | Description                                                                          |
| ---------------- | ---------------------- | ------------------------------------------------------------------------------------ |
| `POST`           | `/api/aimodel`         | Constrained intermediate chat or final evidence-gated LangGraph itinerary request.   |
| `POST`           | `/api/ai-features`     | Runs a selected route, budget, destination, packing, or chat-support agent prompt.   |
| `GET`            | `/api/users`           | Returns the authenticated user.                                                      |
| `POST`           | `/api/users`           | Creates or updates the authenticated user.                                           |
| `GET`            | `/api/trips`           | Returns filtered, sorted, cursor-paginated saved trips.                              |
| `POST`           | `/api/trips`           | Validates and atomically saves a trip, hotels, itinerary items, and analytics event. |
| `GET`            | `/api/destinations`    | Returns cached prefix and fuzzy destination matches.                                 |
| `PATCH`          | `/api/trips`           | Updates favorites and recently viewed state.                                         |
| `DELETE`         | `/api/trips?id=...`    | Deletes an authenticated user's saved trip.                                          |
| `GET/POST/PATCH` | `/api/reminders`       | Lists, schedules, and updates trip reminders.                                        |
| `GET`            | `/api/reminders/due`   | Returns due reminders to an authenticated cron worker.                               |
| `GET`            | `/api/admin/analytics` | Returns role-protected 30-day product analytics.                                     |

Protected routes and API endpoints require an authenticated Clerk session. `/api/reminders/due` uses `Authorization: Bearer <CRON_SECRET>`, while `/api/destinations` remains public and rate limited.

### Saved-trip query parameters

`GET /api/trips` accepts:

| Parameter   | Values                                        | Purpose                                                     |
| ----------- | --------------------------------------------- | ----------------------------------------------------------- |
| `limit`     | `1`–`30`                                      | Page size.                                                  |
| `cursor`    | Trip ID                                       | Loads the next cursor page.                                 |
| `search`    | Text                                          | Case-insensitive destination filtering.                     |
| `sort`      | `recent`, `destination`, `budget`, `duration` | Selects indexed ordering.                                   |
| `favorite`  | `true`                                        | Returns favorites only.                                     |
| `similarTo` | Trip ID                                       | Ranks the page by content similarity to another owned trip. |

## Project Structure

```txt
ExploreX/
+-- app/                       # App Router pages, APIs, and interactive workflows
|   +-- api/                   # Planner, trip, RAG, and community routes
|   +-- create-new-trip/       # Preference chat and itinerary dashboard
|   +-- explore-india/         # Source-backed public India catalog
+-- components/                # Shared UI components
+-- data/
|   +-- catalogs/              # Destination, taxonomy, and source registry
|   +-- destinations/          # Typed destination datasets and manifests
|   +-- rag/                   # Offline retrieval evaluation cases
+-- docs/                      # Architecture, demo, operations, data, and audit evidence
+-- e2e/                       # Playwright journeys with deterministic API fixtures
+-- lib/
|   +-- agent-planner/         # LangGraph state, nodes, providers, and validation
|   +-- algorithms/            # Search, route, schedule, budget, and ranking logic
|   +-- domain/                # Shared contracts and schemas
|   +-- rag/                   # Retrieval, embeddings, corpus, and evidence gate
|   +-- travel-data/           # Provider ports, adapters, and normalization
+-- prisma/                    # Schema and committed migrations
+-- scripts/                   # Validation and operator-run data/RAG commands
```

## AI Flow

1. `/create-new-trip` collects user preferences. Intermediate chat uses a constrained LLM prompt and is not evidence-grounded.
2. On final submission, `/api/aimodel` validates the request, authenticates the user, rate-limits it, creates an `AgentRun`, and invokes LangGraph.
3. The graph extracts explicit preferences and retrieves citations from PostgreSQL RAG using source, verification, destination, visibility, and owner filters.
4. The evidence gate checks required facts. Missing evidence returns `insufficient_evidence` without calling candidate generation. With current checked-in Jaipur and Varanasi corpora, abstention remains expected.
5. If evidence is sufficient, a schema-constrained model candidate is retried once on invalid model output, overlaid with user preferences, deterministically optimized, and checked against retrieved place/accommodation names and requested day count.
6. Only a validated response is rendered as an itinerary. Evidence links, estimated budget, route limitations, and warnings remain visible; no automatic save occurs.
7. On explicit user approval, `/api/trips` revalidates and sanitizes the plan, then saves it under the authenticated owner in a transaction.

See the seven code-aligned diagrams in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Specialized AI Features

`/ai-features` provides separate constrained prompts for:

- Route Optimization Agent
- Smart Budget Agent
- Destination Intelligence Agent
- Packing Assistant Agent
- Travel Chat Support Agent

Each prompt defines its task boundary, required assumptions, response structure, and uncertainty rules. Agents do not claim live traffic, prices, weather, safety alerts, booking availability, or actions they did not perform.

## Algorithms and Integration

| Algorithm                     | Used for                      | Integration                                                                                                                                  |
| ----------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Trie                          | Fast prefix lookup            | Destination autocomplete API                                                                                                                 |
| Levenshtein and fuzzy scoring | Typo tolerance                | Destination and hotel search                                                                                                                 |
| Haversine formula             | Geographic distance           | Hotel ranking and attraction route metrics                                                                                                   |
| Nearest neighbor and 2-opt    | Route ordering                | Haversine straight-line estimate unless a route distance is explicitly supplied                                                              |
| Constraint-aware scheduling   | Feasibility and reasons       | Hours, reservations, unavailable periods, trip dates, travel caps                                                                            |
| 0/1 knapsack                  | Experience maximization       | Activity selection under the activity budget                                                                                                 |
| Weighted scoring              | Explainable candidate ranking | Supplied hotel/restaurant rating, price, distance, cuisine/dietary preferences, source reliability; model-generated inputs remain unverified |
| Cosine similarity             | Related-trip ranking          | `similarTo` saved-trip queries                                                                                                               |
| Priority queue and Top-K      | Ranked aggregation            | Recommendation utilities and admin analytics                                                                                                 |
| LRU plus TTL cache            | Reuse and bounded memory      | AI plans and destination suggestions                                                                                                         |
| Sliding window                | Development abuse control     | Fallback when Arcjet is not configured                                                                                                       |

The application does not claim road-network Dijkstra or A\* routing. The user-facing planner has no verified live route provider; Haversine is a straight-line estimate, not travel directions. Budget allocation and quality scores are deterministic heuristics over supplied inputs, not measured trip outcomes or confirmed costs. See [the architecture diagrams](docs/ARCHITECTURE.md) and [route optimizer notes](docs/ROUTING-OPTIMIZATION.md).

## Testing and Quality Checks

Run the full local verification sequence:

```bash
npm run typecheck
npm run lint
npm test
npm audit
npm run prisma:validate
npm run build
npm run test:integration
npm run test:e2e
```

`npm test` runs deterministic unit and mocked route-security tests without live providers or database writes. `npm run test:integration` requires a disposable local PostgreSQL database in `TEST_DATABASE_URL`, with a database name containing `test`; it checks transaction rollback and database constraints. `npm run test:e2e` requires a disposable Clerk test account or `E2E_AUTH_STATE`, test Clerk keys, and a browser; network responses use deterministic fixtures. Never use production credentials or user data in these test suites. See [the security audit](docs/SECURITY-AUDIT.md) for the latest actual results and coverage limits.

### Recorded engineering evidence

The Phase 13 audit baseline recorded lint and typecheck passing, 170 unit/mocked route tests across 33 files passing, Prisma schema validation passing, and `npm audit` reporting zero vulnerabilities. For this portfolio update, lint and typecheck pass again, all 170 unit/mocked route tests pass again, and Playwright discovers both browser tests. The completed production build before the final source-registry-only change passed; a later repeat compiled but could not start Next.js's TypeScript worker in the Windows sandbox (`spawn EPERM`), and its elevated rerun returned no result. Do not present the final repeat as passed. The database integration suite and authenticated E2E journey have not run because disposable PostgreSQL and Clerk test setup are unavailable. See [FINAL-QUALITY-REPORT.md](docs/FINAL-QUALITY-REPORT.md) for exact command scope.

The RAG regression set is eight queries focused on five Jaipur destination/name documents. Its supported lexical name queries have Recall@5 and MRR of 1.00; semantic/vector evaluation is not run by this offline command. No application latency, throughput, Web Vitals, or live model/provider cost measurement is recorded. Optimizer cost and route values are estimates derived from supplied fixture/model inputs, not measured real-trip outcomes.

The curated catalog and retrieval corpus have deterministic checks:

```bash
npm run data:validate
npm run travel-data:validate
npm run travel-data:report
npm run rag:validate
npm run rag:evaluate
```

These commands are dry-run/offline checks. `npm run rag:db-check` is a read-only preflight; run it only against an intentionally selected environment. `npm run rag:ingest` and `npm run travel-data:import -- --apply` write data and must be used as reviewed operator steps.

## Reminder Worker

The application stores reminders but does not send email or push notifications itself. A scheduler can poll due reminders using:

```http
GET /api/reminders/due
Authorization: Bearer <CRON_SECRET>
```

Results are ordered by due time and limited to 100 reminders per call. Polling does not claim or mark reminders, so delivery must account for repeated results and this endpoint is not an idempotent work queue.

## Architecture boundaries

The controlled LangGraph trip planner, its typed request/response contract, provider configuration, safety limits, and rollout notes are documented in [docs/AGENTIC-TRIP-PLANNER.md](docs/AGENTIC-TRIP-PLANNER.md).

The India discovery routes, account preferences, source-data limits, and revocable trip-sharing behavior are documented in [docs/FRONTEND-PRODUCT-UX.md](docs/FRONTEND-PRODUCT-UX.md).

Deterministic route, schedule, budget, and geographic grouping behavior is documented in [docs/ROUTING-OPTIMIZATION.md](docs/ROUTING-OPTIMIZATION.md).

- `lib/domain/` contains shared domain types and Zod validation.
- `lib/data/` adapts the canonical destination catalog in `data/catalogs/`; see [travel data model, source policy and commands](docs/TRAVEL_DATA.md) and [generated destination coverage](docs/TRAVEL_DATA_COVERAGE.md).
- `lib/algorithms/` contains provider-independent ranking, route approximation, scheduling, and cache primitives.
- `lib/config.ts` centralizes model, cache, queue, and pagination defaults.
- `lib/observability/` provides structured, redacted application logs.
- `lib/auth-user.ts`, `lib/admin.ts`, `lib/rate-limit.ts`, and `lib/db.ts` isolate identity, authorization, abuse controls, and persistence.
- React client components serve interactive workflows; Explore India destination detail pages are server-rendered from validated datasets.

AI-generated venue facts, prices, hours, ratings, and coordinates are unverified. The app does not provide bookings, collaboration, live traffic, or live weather. Saved trips can be shared through owner-controlled, revocable links that expose only the itinerary activity projection; see [frontend product UX](docs/FRONTEND-PRODUCT-UX.md).

## Known limitations and roadmap

### Before a public beta

- Expand the corpus only with content whose source, reuse rights, attribution, and freshness are reviewed. Until itinerary fact coverage is adequate, keep the evidence gate closed and the planner's abstention visible.
- Complete privacy, terms, cookie/analytics disclosure, support contact, and account deletion review with the responsible product/legal owners.
- Run database integration and authenticated browser journeys against disposable local resources; rehearse restore and migration recovery in staging.
- Verify actual production credentials, selected model/provider terms, Arcjet decisions, provider attribution, alert delivery, and aggregate cost/quota controls.
- Assign named release, data, privacy, and incident owners; complete keyboard/screen-reader/mobile checks.

### Later improvements

- Review Varanasi source-use terms, complete its required records, and expand semantic retrieval evaluation beyond the current lexical fixture.
- Add durable jobs, notification delivery, and shared caching only with a measured operational need and idempotent recovery design.
- Add booking, transport, event, or broad destination coverage only after data rights, user-facing behavior, support, and live integration testing are established.

The [launch checklist](docs/PRODUCTION-LAUNCH-CHECKLIST.md) and [final quality report](docs/FINAL-QUALITY-REPORT.md) track current evidence and blockers.

## Deployment Notes

For production deployment:

1. Configure production URLs, live Clerk keys, Arcjet, and the selected AI provider key. `npm start` runs `npm run validate:production-env` as a prestart check and refuses test Clerk credentials, an HTTP origin, mock travel mode, or missing critical configuration. Direct `next start` bypasses this npm hook; configure the platform to use `npm start`.
2. Use a production PostgreSQL database.
3. Apply the committed migrations with `npm run db:deploy`. Create future migrations locally with `npm run db:migrate` and commit them.
4. Build the application with `npm run build`.
5. Start the app with `npm run start`, or deploy on a Next.js-compatible platform after verifying the chosen platform's build, runtime, storage, and environment behavior. No specific hosted deployment is certified by this repository audit.
6. Set `ARCJET_KEY` in production. API routes fail closed when rate limiting is not configured in production.
7. Set `ADMIN_USERS` for the admin dashboard and `CRON_SECRET` before enabling reminder polling.
8. Verify Clerk deletion settings, provider account terms, alert delivery, backup restoration, and the primary journey in staging before beta. See [the production launch checklist](docs/PRODUCTION-LAUNCH-CHECKLIST.md); a successful build does not establish launch readiness.

## Troubleshooting

### AI responses fail

- Confirm `OPENROUTER_API_KEY` is present in `.env`.
- Restart the dev server after changing environment variables.
- Check the server logs for `/api/aimodel` errors.

### Database connection fails

- Confirm `DATABASE_URL` and `DIRECT_URL` are valid PostgreSQL connection strings.
- Make sure the database exists.
- Run `npm run db:generate` and `npm run db:deploy`.

### Prisma fields show as unknown in the IDE

- Run `npm run db:generate` after every Prisma schema change.
- Restart the TypeScript language server or reload the editor window.
- Confirm the committed migration has been applied to the active database.

### Admin dashboard denies access

- Add the user's email or Clerk user ID to the comma-separated `ADMIN_USERS` variable, or set the database user's `role` to `admin`.
- Restart the application after changing environment variables.

### Authentication fails

- Confirm Clerk keys are valid.
- Check that Clerk sign-in and sign-up URLs match the routes configured in `.env`.
- Restart the dev server after changing Clerk environment variables.

## License

This project is private and does not currently declare an open-source license.
