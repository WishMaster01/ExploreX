# ExploreX India final engineering audit

**Audit date:** 2026-11-25
**Scope:** Repository/code review, deterministic local tests, dataset/RAG dry runs, and documented operational state. This is not a penetration test, legal opinion, live-provider certification, restore rehearsal, or launch approval.

## Readiness assessment

The application has a substantial authenticated trip-planning and saved-trip codebase, source-aware provider boundaries, typed RAG/agent planner, owner-scoped persistence, and repeatable tests. The source-backed Explore India pages are narrow and honest about their current coverage. However, the beta is **not launch-ready**: the five-document Jaipur RAG corpus cannot satisfy the complete-itinerary evidence gate, live credentials/provider behavior are unverified, database restore and production-like E2E are not verified, and privacy/legal/support and operational ownership gates remain open. The E2E suite uses deterministic API fixtures when it runs; even a passing fixture journey would not establish that real itinerary generation works.

## Implemented capabilities

- Next.js App Router with Clerk-authenticated application pages, server API handlers, shared Zod contracts, Prisma/PostgreSQL persistence, and ten committed migrations.
- Trip preference/chat UI, bounded AI/provider request paths, output validation, deterministic scheduling/ranking/budget logic, itinerary editing/export, explicit save, duplicate protection, owner-scoped saved trips and reminders.
- PostgreSQL trip sharing through owner-created, revocable bearer links with hashed tokens and limited public itinerary projection.
- Community discovery submission/moderation/reporting and feedback routes. User submissions remain distinct from verified destination/RAG evidence; community pages are excluded from indexing pending quality review.
- Provider adapters for Google Places/Geocoding/Routes, Open-Meteo, and Frankfurter; unavailable results are represented explicitly. Only selected flows are wired to user-facing routes.
- PostgreSQL/pgvector plus full-text retrieval, evidence citations, owner/visibility filters, a planner evidence gate, offline evaluation, and operator-run validated ingestion.
- Request IDs, structured logs, health probes, OTLP trace export, Arcjet production rate-limit boundary, bounded in-process queues/caches, and production environment validation in `npm start`.
- Metadata/canonical/OG, homepage WebSite JSON-LD, source-aware sitemap, robots policy, authenticated account data export, recovery/incident docs, and a launch checklist.

## Validation commands and actual results

| Command                           | Result in this audit                                    | Scope/notes                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`                    | **Pass**                                                | Re-run after the portfolio fixture and documentation changes.                                                                                                                                                                                                                                                                                                            |
| `npm run typecheck`               | **Pass**                                                | Re-run after the Playwright fixture invokes the deterministic optimizer; regenerates Prisma client before TypeScript.                                                                                                                                                                                                                                                    |
| `npm test -- --reporter=dot`      | **Pass: 170 tests / 33 files**                          | Re-run on 2026-11-25; deterministic unit and mocked route suite, with no live provider/database writes.                                                                                                                                                                                                                                                                  |
| `npm run prisma:validate`         | **Pass**                                                | Prisma schema validation only; does not prove live migration state.                                                                                                                                                                                                                                                                                                      |
| `npm run build`                   | **Pass on the prior full run; final repeat incomplete** | The completed build after the UI fix passed and emitted the PostgreSQL SSL-mode compatibility warning. A later repeat after the registry-only update compiled successfully but Next.js could not start its TypeScript worker in the sandbox (`spawn EPERM`); its elevated rerun returned no result after the execution runtime reset. Do not treat the repeat as a pass. |
| `npm run data:validate`           | **Pass, dry run**                                       | 6 accepted records; zero rejected, duplicate, warning; no writes.                                                                                                                                                                                                                                                                                                        |
| `npm run travel-data:validate`    | **Pass**                                                | 41 destinations; 4 places; no restaurant/hotel/experience/event/route records; no validation issues.                                                                                                                                                                                                                                                                     |
| `npm run travel-data:report`      | **Pass**                                                | Same counts; 40 guides explicitly unavailable; 41 destinations need review.                                                                                                                                                                                                                                                                                              |
| `npm run rag:validate`            | **Pass, dry run**                                       | Five source docs; no errors/quarantine; zero embeddings or writes.                                                                                                                                                                                                                                                                                                       |
| `npm run rag:evaluate`            | **Pass**                                                | 8 offline queries; keyword Recall@5=1.00 and MRR=1.00 on the 5 name/identity queries; semantic evaluation not run. Tiny lexical set only.                                                                                                                                                                                                                                |
| `npm audit`                       | **Pass: 0 reported vulnerabilities**                    | Registry audit snapshot only; it does not establish runtime exploitability or prevent later advisories.                                                                                                                                                                                                                                                                  |
| `npm run validate:production-env` | **Expected fail**                                       | Rejects this workspace because required Clerk environment variables are absent. No production values used.                                                                                                                                                                                                                                                               |
| `npm run test:integration`        | **Blocked at setup**                                    | Requires disposable `TEST_DATABASE_URL`; absent. Zero DB assertions ran.                                                                                                                                                                                                                                                                                                 |
| `npm run test:e2e -- --list`      | **Pass: 2 tests discovered**                            | Re-run after the portfolio fixture changes; discovery only, browser journeys were not executed.                                                                                                                                                                                                                                                                          |
| `npm run test:e2e`                | **Blocked at setup**                                    | `global-setup.ts` requires a disposable Clerk auth state/account; absent. Authenticated browser journey did not run.                                                                                                                                                                                                                                                     |
| `npm run rag:db-check`            | **Not run**                                             | Configured database target was not designated disposable/staging; avoiding an implicit query against an unknown shared/production database.                                                                                                                                                                                                                              |
| `git diff --check`                | **Pass**                                                | No whitespace errors after the final documentation edits.                                                                                                                                                                                                                                                                                                                |

The Windows sandbox blocked Vite/Next worker spawning with `spawn EPERM`; the test suite passed on an elevated rerun. One full build passed before the final registry-only update. The subsequent sandbox build compiled but failed during TypeScript worker startup, and the elevated repeat has no returned outcome. The build warning says current `pg-connection-string` aliases `prefer`, `require`, and `verify-ca` to `verify-full`, and a future major release will change semantics. Review intended database TLS mode before upgrading the driver.

No application latency, throughput, LCP, INP, CLS, or provider-cost benchmark was run for this audit. The repository has no production traffic baseline or configured Web Vitals collector; no performance claim is made. Build duration is not an application performance measurement.

## Data coverage and quality

- Catalog: 41 IDs across 19 country codes, of which 15 are India entries. A catalog ID is not a reviewed destination guide.
- Curated Jaipur: one destination identity and four sourced place names. No precise attraction coordinates, opening hours, prices, restaurants, hotels, experiences, routes, or live availability are present in that dataset.
- Other 40 destination guides: explicitly `UNAVAILABLE`; 41 destination records remain `NEEDS_REVIEW`. Data validation reports no schema/reference/duplicate issue, which is structural validation rather than source verification.
- Source registry: 15 entries; five curated-source references in use, two ephemeral provider integrations, eight candidate-only sources. Frankfurter is listed candidate-only because no UI consumes the adapter. Jaipur Municipal Corporation coordinate reuse terms are unclear. Source pages were not re-fetched during this audit; registry review dates are not a current freshness guarantee.
- RAG: five public Jaipur name/identity documents. The 8-query offline set supports lexical retrieval of those names, not semantic quality or broader travel planning. Accommodation and opening-time queries lack evidence; unsupported Varanasi events lack evidence. The evidence gate correctly abstains.
- Do not describe popularity fields as visitor statistics, do not treat AI suggestions as verified inventory, and do not show estimates as confirmed prices/availability.

## Live integrations: verified vs pending

No external provider was live-smoke-tested in this audit.

| Integration                                        | Code evidence                                                                | Status                                                                                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Clerk                                              | Page/API auth and verified-email user linking; E2E harness exists            | **Pending live test.** Required Clerk environment variables are absent locally; disposable E2E credentials/auth state are also absent. |
| PostgreSQL/Prisma                                  | Adapter, schema, migrations, integration suite                               | **Pending current DB test.** No disposable test URL; no restore rehearsal. Do not infer staging/production state from build.           |
| OpenRouter/Gemini                                  | Model clients, schemas, timeout/retry and limits                             | **Pending.** No live call, account retention review, quota check, or billing cap verification.                                         |
| Arcjet                                             | Production shared rate limit configured in code and fails closed when absent | **Pending.** No live decision or alert test.                                                                                           |
| Google Places                                      | Legacy exact-name verifier and adapter; mocked tests                         | **Pending.** No live key/billing/quota verification.                                                                                   |
| Open-Meteo                                         | Weather API route and adapter                                                | **Pending.** Production requires eligible customer key/subscription; no live customer endpoint test.                                   |
| Google Routes/Geocoding, Frankfurter               | Adapter implementations composed behind typed ports                          | **Not verified as user-facing flows.** No live test; no current UI consumer was found for these ports.                                 |
| Booking/accommodation, transport inventory, events | Explicit unavailable adapters                                                | **Not implemented.**                                                                                                                   |

## Security findings and residual risks

Owner predicates, sharing-token hashing/revocation, request bounds, structured errors, provider origin restrictions, RAG visibility/owner filters, mock rejection in production startup, and noindex/sitemap controls are implemented and have regression tests at mocked boundaries. The audit found and fixed a Saved Cities provenance defect: production could show unchecked fallback guide content while production guide records were unavailable. The page now exposes legacy names only and the production create route returns unavailable until reviewed guides exist. This fix does not establish production security completeness.

Residual risks include bearer-link transfer/copying, no live cross-tenant RAG test, no penetration test or comprehensive SSRF/redirect fuzzing, no log-secret scan against deployment logs, no real Clerk deletion/cascade verification, unconfigured alert delivery and hard AI spend control, and no WCAG 2.2 AA audit. See [SECURITY-AUDIT.md](./SECURITY-AUDIT.md).

## Database, deployment, and recovery

- `npm start` runs a production config prestart validator; the current local environment fails because required Clerk variables are absent. Deployment must use `npm start`; direct `next start` bypasses that npm lifecycle hook.
- Migrations are committed and schema validates, but current integration database/migration state is not verified here. CI is configured with PostgreSQL and runs migration/integration checks; CI execution results were not inspected during this audit.
- Backup, isolated restore, staged migration, and rollback procedures are documented in `OPERATIONS.md`; none was rehearsed in this audit. Restore verification remains a beta blocker.
- Request logs/health/OTLP export exist; no production error tracking vendor, operational alert channel, provider quota alarms, or AI hard-spend cap was evidenced.
- Caches and queues are process-local; reminder due endpoint does not deliver or claim work; there is no durable worker/job system.

## Product/UI and accessibility

The Playwright test source describes create/generate/evidence/cost/edit/save/share/revoke/feedback/discovery flows with deterministic API fixtures. The run was blocked before tests because no test identity exists. It proves neither live generation nor production-like persistence. Several legacy city guide routes redirect to the source-backed India catalog. Unmounted legacy map, carousel, city detail, and story components with misleading claims were removed; the Saved Cities surface now avoids demo guide recommendations.

Automated tests do not establish mobile usability, keyboard-only operation, focus behavior, contrast, screen-reader announcements, or reduced-motion conformance. Perform manual and browser-based accessibility review before beta.

## Deferred work by priority

### P0 — required before public beta

1. Source and ingest sufficient licensed, attributed, fresh evidence for the supported itinerary workflow, or limit product claims/availability to the evidence currently supported. Do not weaken abstention.
2. Publish legally reviewed privacy/terms/cookie-analytics disclosures and provide a monitored support/issue channel; verify Clerk deletion and record-retention behavior.
3. Configure actual production environment and prove startup, authentication, Arcjet and selected AI provider against staging credentials.
4. Run migrations and core journey in disposable production-like staging, test backup restore, record rollback rehearsal, and execute authenticated E2E.
5. Assign named beta, data, platform, security/privacy and incident owners; configure and test alert delivery and provider quota/cost controls.

### P1 — improve reliability and reviewability

1. Add scheduled source freshness review with explicit stale-data policy and provenance review evidence.
2. Add live, rate-limited integration smoke checks separate from deterministic CI mocks.
3. Add a full mobile/assistive-technology audit, API/log secret scanning, broader SSRF/redirect testing, and live cross-user retrieval isolation tests.
4. Establish performance budgets and collect representative mobile/desktop LCP, INP, CLS, server latency, and provider-cost measurements.

### P2 — only when product demand justifies it

1. Consider durable async jobs/shared cache only after measured fleet concurrency, repeated work, or durable notification requirements.
2. Add booking, transport, events, road routing, or more destinations only after source rights, data coverage, provider reliability and support requirements are approved.

## Maintainer entry points

Start with [ARCHITECTURE.md](./ARCHITECTURE.md), [DATA-SOURCES.md](./DATA-SOURCES.md), and `README.md`. Run `npm ci`, configure a local database plus Clerk development keys, `npm run db:deploy`, then the lint/typecheck/unit/schema/build commands. Database integration and E2E require separate disposable resources described in [SECURITY-AUDIT.md](./SECURITY-AUDIT.md). Never copy production data or secrets into tests.
