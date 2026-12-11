# Jaipur production readiness assessment

**Assessment date:** 2026-12-11  
**Result:** NOT READY for a defensible end-to-end Jaipur itinerary. Account, privacy, rate-limit, and observability hardening are implemented; the evidence-backed golden itinerary remains blocked by missing destination records. This is a prototype readiness review, not a security certification or legal opinion.

## Functionality and destination coverage

| Area | Evidence | Status |
|---|---|---|
| Account export | `GET /api/users/export`, owner-scoped queries, trip preference extraction, explicit trip select excludes `shareTokenHash`; settings download also adds browser-local defaults when present | Implemented; route tests pass |
| Account deletion | `DELETE /api/users` authenticates the current Clerk identity, requires same origin, rate limits, deletes that Clerk user, then deletes only its local user row; database foreign keys cascade | Implemented; mocked provider/route tests pass; live Clerk deletion not exercised |
| Privacy and terms | `/privacy` and `/terms` explain the current prototype and explicitly request legal review | Published as product information; legal review remains required |
| Jaipur manifest | 6 places, 2 hotels, 2 restaurants, 1 experience, 2 events; 17/17 records have sources; 0 duplicate IDs and 0 validation issues | Data exists but planner is not ready |
| Images | 2 place images have attribution/license checks | Coverage is incomplete; app no longer substitutes generic unsourced trip imagery |
| RAG ingestion plan | `npm run rag:validate`: 32 sources registered, 27 Jaipur documents, 0 quarantined, 0 errors, 0 duplicate keys; dry-run only | Import plan validates; database ingestion was not run |
| Planner readiness | `npm run jaipur-data:report`: manifest NOT_READY, RAG partial, planner not_ready | Blocked |

The latest source-generated data report is [jaipur-report.md](../data-quality/jaipur-report.md). Its record validity score of 100/100 measures schema validity, not factual coverage. All six canonical place records contain coordinate, address, and opening-hour fields, but the RAG source policy currently indexes only 2/6 coordinates, 1/6 addresses, and 0/6 opening-hour facts. Both hotels lack coordinates and ratings; their dated price source records are present. One of two restaurant records lacks coordinates, price range, and meal types, and neither restaurant is currently indexable into RAG under the registered source policies. Record-level `sourceRefs` coverage is not field-level provenance. The planner evidence gate was not relaxed.

The controlled corpus-to-planner test reads checked-in Jaipur RAG documents, runs destination-scoped BM25 and reciprocal-rank fusion in memory through the planner retrieval port, and verifies that the planner returns `insufficient_evidence` without candidate generation. It confirms the real corpus does not satisfy the existing gate. It does not exercise PostgreSQL full-text/pgvector retrieval and does not reach optimizer or itinerary validation on real Jaipur records. Existing complete-graph tests reach optimization and validation using explicit deterministic test fixtures; those fixtures are not real Jaipur evidence.

## Account data lifecycle

- User-owned trips, trip rows, reminders, saved cities, discovery submissions/signals/saves/feedback, private knowledge documents, and account-linked planning records are connected through Prisma ownership relations. Cascades remove owned trip and community records when the user row is deleted.
- Deleting a contributor removes that contributor's discovery under the current cascade policy. If the deleted user was the moderator, the moderator relation becomes null. Other users' trips and submissions are not selected or deleted by the route.
- `AgentRun.userId` and `AnalyticsEvent.userId` use `SetNull`; account-unlinked operational metadata remains. `AgentTask` rows cascade with their run. Deletion emits an operational log without email or user ID; there is no durable deletion audit record.
- Clerk deletion happens before the local database delete to avoid leaving a usable Clerk account after a local failure. A rare database failure after Clerk succeeds can leave an orphaned local row; recovery currently requires operator reconciliation. No distributed transaction exists across Clerk and PostgreSQL.
- The export contains profile fields, trips and normalized itinerary relations, per-trip preferences, reminders, saved cities, community activity, private documents, safe AI-run metadata, and analytics metadata. It excludes provider credentials and explicitly selects no `shareTokenHash` or password/session data. The settings download adds the validated local preferences from that browser; the API response itself cannot read browser storage.

## Security review

| Check | Evidence and boundary |
|---|---|
| Authentication | Sensitive routes use the verified Clerk-backed current-user helper. Account deletion also requires same-origin `Origin`. |
| Authorization / BOLA | Trip, reminder, saved-city, export, and community routes scope records by the authenticated local user. Existing route security tests cover cross-owner reads/writes/deletes. Account deletion deletes only the resolved user ID. |
| SSRF / provider URLs | Provider adapters construct fixed HTTPS service URLs. User/community source URLs are stored and rendered as links; the application does not fetch arbitrary submitted URLs. No upload route or multipart upload handler was found. |
| Prompt injection | Planner prompts label retrieved evidence as untrusted factual input and prohibit treating it as instructions; tests verify cross-destination and AI-generated evidence are removed before prompting. A dedicated adversarial prompt-injection penetration exercise was not run. |
| Rate limits | Production requires `ARCJET_KEY`; without it rate limiting returns 503. Configured Arcjet uses live token-bucket rules. Process-local fallback is limited to non-production. Tests cover the missing-key fail-closed and local/dev paths. |
| Secrets | Provider keys remain server-side. Export selects explicit safe account/trip fields and omits share-token hashes. No secret values are included in this report. |
| Community moderation | Planner candidates must be APPROVED, moderator-reviewed, source-corroborated, non-sensitive, destination-associated, precisely located, and source-linked. Pending/unreviewed submissions cannot enter. Moderation remains authoritative. |
| Database ownership | Composite trip/reminder ownership foreign key, user-scoped uniqueness, indexes for owner pagination, and cascade/SetNull relations are present in Prisma. `prisma validate` passes. |

This is a source and test review, not an external penetration test. Production Clerk/Arcjet configuration, provider permissions, database network policy, backups, and retention settings must be verified in the deployment environment.

## Observability and performance

AgentRun stores start/finish, total latency, status/failure code, model/provider, retries, tokens/cost, and graph trace. AgentTask stores per-node status, latency, retries, token/cost metadata, and failure code, allowing retrieval/evidence assessment, candidate generation, optimization, and validation stages to be distinguished. Structured measurements now also emit RAG total/query latency, model call latency, optimizer latency, routing provider latency/status, and task-write latency without prompt text, coordinates, or account identifiers.

No production latency sample or percentile has been measured in this workspace. `rag:validate` is a dry-run and reports zero embedding latency; the controlled pipeline test uses in-memory corpus retrieval and a deterministic preference model. Route, live database, Clerk, Arcjet, and paid model timings therefore remain deployment measurements rather than benchmark results. No queue/cache infrastructure was added.

## Tests and execution evidence

- `npm run test -- --run`: **42 test files passed, 213 tests passed**. This includes route security, trust boundary, data export, Arcjet configuration, and controlled Jaipur corpus abstention tests.
- `npm run typecheck`: passed.
- `npm run lint`: passed after correcting the MapLibre component's render-time ref write.
- `npm run prisma:validate`: passed.
- `npm run jaipur-data:report`: completed with planner `not_ready`, 0 validation issues, and the gaps described above.
- `npm run rag:validate`: dry-run completed with 27 Jaipur source documents, no quarantined records, no errors; no database writes or embeddings were performed.
- `npm run test:integration`: not executable because `TEST_DATABASE_URL` is unset. Its guard requires a disposable local PostgreSQL database with `test` in the database name and refuses remote databases.
- `npm run test:e2e`: blocked in Playwright global setup because no disposable Clerk E2E account or `E2E_AUTH_STATE` is configured. Existing browser journeys stub `/api/aimodel` and other endpoints and therefore use fixtures, not a live RAG/planner pipeline.

Exact commands run during this assessment:

```text
npm run typecheck
npm run lint
npm run test -- --run
npm run prisma:validate
npm run jaipur-data:report
npm run rag:validate
npm run test:integration
npm run test:e2e
git diff --check
```

## Database and deployment requirements

- Current schema uses integer minor-unit money columns alongside legacy display strings; currency codes are stored separately. No speculative schema migration was made.
- Owner-scoped trip listing uses indexed cursor pagination. Duplicate trip prevention uses `(userId, planHash)` uniqueness; reminder idempotency and community signal/feedback uniqueness are database-enforced.
- Existing integration tests exercise PostgreSQL rollback, cross-owner reminder rejection, and idempotency, but were not run here without the guarded test database.
- Production startup requires PostgreSQL URLs, live Clerk keys, HTTPS public app URL, `ARCJET_KEY`, a supported model provider and its key, and a non-mock travel adapter configuration. Google Maps routing additionally requires its provider key for road routes; absent credentials use the documented fallback. Open-Meteo forecast access and map tile availability depend on external network/service availability.
- The privacy and terms pages need review and deployment-specific support/contact, retention, controller, and provider disclosures before representing them as legal terms.

## Known limitations / release decision

The account and API hardening changes are test-verified, but the complete Jaipur acceptance condition is **NOT MET**. The golden request must currently be refused by the evidence gate. RAG ingestion was only dry-run; no local disposable database, Clerk account, production Arcjet key, external route credentials, or production latency sample was available. The canonical files have place fields, but the permitted RAG corpus lacks enough field-specific evidence, has no accommodation/restaurant entries, and source-use terms for RTDC remain unresolved. Both canonical hotels lack coordinates and ratings. Do not describe Jaipur as planner-ready until hotel coordinates/ratings have legitimate provenance, field-level place/hour/location facts and restaurant facts are approved for indexing, and RAG coverage satisfies the existing gate; then rerun the controlled live pipeline and semantic invariants.
