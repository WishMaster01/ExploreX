# Durable jobs

ExploreX uses Inngest as its only background orchestrator. Next.js serves the
functions at `/api/inngest`; PostgreSQL remains the system of record for job
ownership, idempotency, payload/result retention, progress, retry state, and
the transactional publication outbox.

```mermaid
flowchart LR
  UI[Planner UI] --> API[Authenticated API]
  API --> TX[(PostgreSQL job + outbox transaction)]
  TX --> OUT[Outbox relay]
  OUT --> I[Inngest]
  I --> FN[Durable function]
  FN --> LG[Existing LangGraph planner]
  FN --> TX
  UI -->|owner-scoped polling/cancel| API
  CRON[Inngest cron each minute] --> OUT
  CRON --> REC[Stale job recovery]
  REC --> TX
```

## Job types and current boundaries

| Type | Current behavior | Attempts / concurrency |
| --- | --- | --- |
| `ITINERARY_GENERATION` | Runs the existing LangGraph planner, evidence gate, optimizer, validation and provenance workflow; result is returned only from the owned status endpoint. | 3 total attempts, 120 s planner budget, 2 concurrent runs |
| `DESTINATION_INGESTION` | Runs the existing manifest validator and RAG ingestion scripts from the Node runtime. Requires PostgreSQL/pgvector and the configured embedding provider. | 3 attempts, 6 min function timeout, 1 deployment-wide run |
| `REMINDER_DELIVERY` | Validates and claims a due reminder, then fails closed. There is no consent field or notification provider in the application. | Contract allows 6 attempts; no reminder is marked sent |
| `TRAVEL_PULSE_GENERATION` | Contract and job kind are prepared; execution fails with `TRAVEL_PULSE_NOT_IMPLEMENTED` until Phase 13. | No retries |
| `PROVIDER_REFRESH` | Refreshes three days of weather for one registered destination using the existing Open-Meteo adapter; stores normalized response and source metadata. | 4 attempts, 2 concurrent runs |

Every event and persisted payload is validated. The planner API accepts only
the itinerary job type; no public endpoint accepts arbitrary job types.
Idempotency is scoped to the authenticated database user and request key. A
key reused with a different payload receives `409`. Terminal job payloads are
cleared; terminal results contain only the planner/provider output needed by
the owner. Job status reads and cancellation are owner-scoped.

Inngest delivery is at-least-once. PostgreSQL conditional transitions, unique
outbox events, Inngest event IDs, and function idempotency guard duplicate
delivery. The cron relay recovers pending outbox rows and stale running jobs.
The planner cancellation endpoint records a cancellation request, emits a
cancel event, and the worker polls that PostgreSQL flag to abort the existing
planner signal between work stages.

## Local development

1. Apply the new Prisma migration to a disposable PostgreSQL database with
   `npm run db:deploy`.
2. Set `INNGEST_DEV=1`, local PostgreSQL settings, and the planner/provider
   credentials needed by the feature being exercised.
3. Run the app with `npm run dev`.
4. In another terminal run `npx inngest-cli@latest dev`. The Dev Server connects
   to `http://localhost:3000/api/inngest` and displays registered functions.
5. Submit a final plan in the authenticated UI. The API returns `202` and a
   job ID; the UI polls `GET /api/planner/jobs/{jobId}`. Try owner-scoped cancel
   while the job is running. The maintenance cron should publish the outbox and
   recover stale jobs once per minute.

The local Inngest Dev Server is a development dependency/service, not the
production orchestrator. Do not point local development at a production
database or Inngest environment.

## Staging deployment

1. Provision a dedicated staging PostgreSQL database with pgvector and an
   Inngest staging environment.
2. Run `npm run db:deploy` once as a release task using the staging direct DB
   connection.
3. Configure `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, and `INNGEST_DEV=0` in
   both the Next.js app and its Inngest staging environment. Add the planner,
   embedding, Clerk, and provider credentials required by enabled functions.
4. Deploy the Node.js Next.js application with the `app/api/inngest` route,
   then sync/register functions with the staging Inngest environment. Confirm
   the minute cron is listed.
5. Exercise successful and insufficient-evidence itinerary jobs, duplicate
   idempotency requests, owner isolation, cancellation, one transient retry,
   outbox replay, and stale-worker recovery. Verify terminal rows and AgentRun/
   AgentTask records in staging PostgreSQL.
6. Do not enable reminder delivery until product consent storage and an
   authorized notification provider are implemented. Do not enqueue Travel
   Pulse jobs before Phase 13.

Production follows the same migration and function-registration procedure
with production keys, HTTPS ingress, provider quotas, database backups, and
alerts on queue failures, old outbox leases, stale running jobs, and elevated
function duration.

## Monitoring

Inspect the `background_jobs` table using `status`, `currentStage`, `attempt`,
`maxAttempts`, `retryAt`, and `failureCode`. Never inspect or log raw prompts in
general application logs. Inngest provides run/step retries and duration
history; PostgreSQL is used for user-facing status and recovery. The repository
does not yet export queue-depth or function metrics to a metrics backend.

## Operational limits

The repository does not include Inngest credentials or a live staging service.
The migration is checked in but must be applied to a dedicated environment
before job execution. Notification delivery is intentionally unavailable, and
Travel Pulse behavior is deferred to Phase 13. Provider refresh currently
supports only the configured weather adapter. Validate deployment-specific
maximum request/function duration against the planner and ingestion limits.
