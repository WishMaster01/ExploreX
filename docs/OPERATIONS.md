# ExploreX operations and scaling

This document describes the current Next.js/Node.js deployment boundary. The application is stateless for correctness; its small local caches and admission queues are performance/resource guards only. They do not coordinate instances or survive a restart.

Audit status (2026-11-25): the procedures below are documented but were not exercised against a deployment. No isolated backup restore, staging migration rehearsal, production-like user journey, or alert-delivery test is recorded. No operational owners or on-call contacts are assigned in this repository; these are beta gates, not implied completion.

## Request and work boundaries

| Work | Execution | Reason and limit |
| --- | --- | --- |
| Trip CRUD, sharing, saved places, community submission/moderation, search, weather | Synchronous HTTP | The caller needs an immediate validated result. Provider calls use fixed adapters, bounded timeouts/retries, and the response reports unavailable data honestly. |
| AI chat | Synchronous HTTP | Conversational preference collection returns immediately; the final planning request is persisted as an idempotent background job and polled through an owner-scoped status endpoint. |
| Curated catalog/RAG import and re-index | Operator-run scripts | These are controlled release/maintenance operations and are not user-triggered. They validate input and can be rerun. No durable worker is currently justified. |
| Due reminder delivery | Durable job contract exists; delivery disabled | No notification provider or persisted consent field exists, so reminder jobs fail closed with `REMINDER_PROVIDER_UNAVAILABLE`; the due-read endpoint does not send notifications. |
| Analytics event writes | Best-effort asynchronous database writes | Request success does not depend on analytics. Failed writes are logged; this is not a durable queue. |

Do not report reminders as delivered: the current endpoint only selects due reminder records. Do not run ingestion in request handlers.

## Health and load balancer probes

- `GET /api/health/live` returns `200` when the Next.js process can serve a request. Configure the platform to restart an instance that fails liveness; do not use it to gate traffic on external APIs.
- `GET /api/health/ready` runs `SELECT 1` using a one-connection probe pool, a 1.5-second PostgreSQL `statement_timeout`, a bounded connection/query timeout, and a two-second response deadline. PostgreSQL cancels a query that exceeds its statement timeout, so timed-out probes do not leave an unbounded query running. It returns `503` on database failure/timeout and never exposes connection details. Use it for load-balancer admission and deployment rollout checks.
- The readiness probe does not call Clerk, Arcjet, Google, Open-Meteo, OpenRouter, or Gemini. Those providers are optional or request-scoped; outages should degrade the affected feature rather than remove every web instance from service.
- Both responses are `no-store`. The readiness probe itself adds a small database query, so configure ordinary probe intervals and avoid aggressive per-second polling across many instances.

## Rate limits, cache, and queues

- Production API rate limiting requires `ARCJET_KEY`. Arcjet is the shared, cross-instance enforcement boundary. Missing configuration fails closed with `503`; the in-memory sliding-window fallback is development-only and must never be treated as distributed protection. Configure Arcjet policies for aggregate expected traffic and review its dashboard for denials and provider/API abuse.
- The LRU/TTL caches currently hold public destination suggestions and curated site datasets. They have bounded entry counts and short TTLs. Cache misses load from the catalog/database; cache loss or stale entries do not change authorization or data ownership. Deployments with multiple instances may see different hit rates and brief staleness until TTL expiry.
- AI plan caching is user-scoped and process-local. Do not move it into a shared cache without preserving the user, model, prompt/schema version and normalized-input dimensions in its key, enforcing data retention rules, and testing cross-user isolation. Never put credentials, private trip records, or raw conversations in shared cache.
- Inngest is the single durable orchestrator. `BackgroundJob` and `JobOutbox` rows in PostgreSQL are the business record; Inngest provides durable execution, retries, cancellation, concurrency and cron. Redis remains an optional cache/rate-limit coordination service and is not the job store. The `background-job-maintenance` cron relays the outbox and recovers stale `RUNNING` jobs.
- The in-process AI/travel queues bound work per instance only. Aggregate provider concurrency can be approximately instance count multiplied by each queue's concurrency. Use provider account quotas and platform instance limits accordingly.
- Queue depth events (`queue.depth`) report active and pending counts for AI and travel-data queues. Values are per process; aggregate them across instance logs for fleet estimates, and use queue-full errors as overload signals.

## Database and resource limits

- Set `DATABASE_URL` to the provider's pooled PostgreSQL connection URL in application instances. Set `DIRECT_URL` only for migration/deployment commands that need direct access. Never expose either URL to browser code or logs.
- Size the database pool and provider pooler for the maximum simultaneous web instances and any operator/worker processes. Reserve capacity for migrations and health checks. Monitor active connections, pooler saturation, query latency, timeouts, and database errors before increasing instance count.
- The app uses a single Prisma client per Node.js process. Reuse it for warm requests; do not instantiate clients in handlers. Serverless platforms may create many independent processes, so database pool limits must reflect their maximum concurrency.
- Set platform request deadlines above configured bounded provider execution time but below the platform's hard maximum. Keep the AI agent execution budget, model timeout, retry count and token limit bounded. On cancellation, propagate abort signals to provider fetches and avoid starting additional work.
- Inngest owns worker recovery and graceful function lifecycle. Do not start a second local polling worker or add custom process signal handlers to the Next.js serverless runtime.

## Logging, metrics, and traces

- Every API route handler is wrapped by `withRequestMetrics` and emits JSON completion/failure events with request ID, W3C trace ID, route template, status, latency, and safe error code. The proxy generates or validates a UUID request ID and forwards it with trace context. Responses return `x-request-id`, `traceparent`, and (on measured routes) `server-timing`.
- Never log authorization headers, cookies, request bodies, prompts, raw provider responses, database URLs, API keys, precise private trip locations, or private user content. Logs should use route templates, error classes, and aggregate counts.
- Existing AI usage records capture provider/model, prompt version, latency, token counts, estimated cost when pricing is configured, retries and cache-hit state. Missing price configuration means cost is unknown, not zero. Protect admin analytics and keep retention bounded at the database/provider level.
- PostgreSQL query duration is emitted as `database.query` without SQL text or bind values. Use these events with the database provider's connection/pooler metrics; they do not identify individual query shapes.
- Export JSON logs to the deployment's log system and alert on elevated 5xx/504s, provider timeout/quota errors, queue-full responses, Arcjet configuration failure, readiness failures, database saturation, and AI cost/token anomalies. Correlate with `x-request-id`.
- When `OTEL_EXPORTER_OTLP_ENDPOINT` is configured, HTTP spans are exported as OTLP/HTTP JSON to `/v1/traces`; optional `OTEL_EXPORTER_OTLP_TOKEN` is sent as a bearer token. Export has a 750 ms deadline and failures are logged without endpoint/token details. The app defaults to no export when the endpoint is absent. Configure sampling, collector retention, and alerting in the deployment; this app does not provide a metrics backend or a vendor-specific error-tracking account.

## Recovery and release procedure

1. Before release, run `npm run lint`, `npm run typecheck`, `npm test`, `npm run prisma:validate`, and `npm run build`; run `npm run validate:production-env` in the deployment environment. Check `/api/health/live` and `/api/health/ready`, then inspect provider status, database/pooler metrics, Arcjet configuration, and error logs.
2. For database readiness failures, verify pooler availability and connection capacity before restarting all instances. Keep at least one prior application version available during rollout.
3. For provider failures, rely on bounded retry and honest degraded responses; do not replay user requests automatically if they can create writes. Retry only idempotent operations or requests with an enforced idempotency key.
4. Run `npm run db:deploy` as a release step against `DIRECT_URL`; do not run schema migrations independently in every web instance. Take/verify database backups according to the database provider's recovery objectives.
5. Catalog and RAG imports are operator-triggered. Validate the source/manifest first, apply once, then run the database check/evaluation scripts and inspect import reports. Keep the prior data snapshot available for recovery.
6. Inngest local development: set `INNGEST_DEV=1`, start the Next.js app (`npm run dev`) and Inngest Dev Server (`npx inngest-cli@latest dev`, default local endpoint on port 8288). The local server discovers `/api/inngest`; submit an authenticated final planner request and poll `/api/planner/jobs/{jobId}`. The same cron function runs locally. Use only disposable/local PostgreSQL for testing.
7. Staging: deploy a staging PostgreSQL database, apply `npm run db:deploy`, configure staging `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`, set `INNGEST_DEV=0`, deploy the Next.js Node runtime with `app/api/inngest`, then sync the app/functions with the Inngest environment. Confirm the cron is registered, event signatures work, an itinerary job completes, cancellation is owner-scoped, and stale-job/outbox recovery runs. Promote keys and function registration separately for production.
8. Inspect failed jobs by `failureCode`, `attempt`, and `retryAt` in PostgreSQL; replay only after fixing the failure cause and preserving the job idempotency key. Keep retention and access control aligned with the user-data export/deletion policy.

## Incident response

The deployment owner must assign a primary incident commander and backup before beta; this repository does not identify people or provide an on-call rotation. Use the following response sequence for suspected data exposure, account takeover, provider abuse, or sustained outage:

1. Acknowledge the alert in the designated incident channel, record start time, affected deployment/version, severity, and an incident lead. Do not copy credentials, request bodies, private itineraries, or raw tokens into tickets or chat.
2. For suspected unauthorized access or secret exposure, restrict the affected route/provider or disable the compromised integration at the platform/provider control plane. Revoke exposed credentials and share links where applicable; preserve access logs and request IDs with restricted access.
3. For an availability incident, check liveness/readiness, error and queue signals, database pooler, Arcjet, and the affected provider dashboard. Prefer rolling back application code to the last known-good deployment when the failure is code-caused. Avoid destructive database rollback; use a forward migration unless the approved restore plan calls for a write freeze and point-in-time restore.
4. Notify affected users and required authorities through the organization's reviewed process. Applicable legal reporting duties, timing, and recipient scope require counsel; this runbook does not determine them.
5. Confirm recovery using health probes and the affected authenticated user journey, monitor error/provider/quota/cost signals, and record what was changed. Schedule a post-incident review with corrective actions and owners.

Before launch, rehearse this flow in staging, test alert delivery, confirm secret rotation and share-link revocation procedures, and add named contacts and escalation channels in the deployment's private runbook.

## Scaling guidance and current limits

Start with multiple stateless web instances behind the platform load balancer only when traffic requires them. Keep session/auth state in Clerk, application data in PostgreSQL, and rate limits in Arcjet. Scale web instances based on request latency, CPU/memory, database pooler saturation and 5xx rate, not cache hit rate alone. Increase provider limits only after confirming aggregate quota and cost budgets.

Current bottlenecks are Inngest plan/concurrency limits, provider quotas, RAG/LLM latency, PostgreSQL connection capacity, and polling traffic. Reminder delivery and Travel Pulse behavior remain disabled until their providers and policies exist; provider refresh is an explicit failed job until a refresh policy is configured. Measure end-to-end function duration and retrieval/model/optimizer phases before raising concurrency.
