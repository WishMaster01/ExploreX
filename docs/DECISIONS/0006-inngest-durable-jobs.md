# ADR 0006: Inngest for durable background orchestration

- Status: Accepted for Phase 9 implementation; production activation still requires deployment configuration.
- Date: 2026-12-13.

## Context

The repository is a Next.js App Router application with Node.js server routes.
No selected hosting platform, persistent worker service, Docker deployment,
worker process command, or scheduler manifest is checked in. Setup documentation
lists several possible database hosts, not an application deployment target.
Redis was added as an optional cache/coordination capability in Phase 8, but no
Redis endpoint or running service is configured in this environment. PostgreSQL
and Prisma are already the durable business-data store. `AgentRun` and
`AgentTask` persist planner execution observations. The planner has a bounded
60-second execution budget; `/api/aimodel` currently waits synchronously for a
final plan. Reminder records are stored, but the due endpoint only reads up to
100 rows and no delivery provider is configured.

## Decision

Use **Inngest** as the single primary job orchestrator. Inngest functions will
be served from one authenticated Next.js Node.js route; no separate persistent
worker is assumed. Use Inngest durable steps for retryable external work and
scheduled triggers. Keep job status, request payload, idempotency, ownership,
progress, terminal outcome, and an event outbox in PostgreSQL. The outbox relay
and status API make PostgreSQL the durable application record; Inngest run
history is operational orchestration state, not the business source of truth.

BullMQ is not selected. It would require a continuously running Node worker,
Redis availability as queue infrastructure, worker deployment/health/restart
configuration, and a separate scheduler process, none of which exists in the
repository or known hosting setup. Adding that process would assume an
unselected deployment target.

## Tradeoffs and operating requirements

- Inngest removes the need to manage a persistent worker, but requires an
  Inngest account or self-hosted service, signing/event keys, public HTTPS
  reachability for deployed functions, and an environment-specific function
  sync/deploy step.
- Next.js hosting still imposes request execution limits. Long work must be
  split into durable steps that fit the selected platform's per-invocation
  limits; the existing LangGraph remains the planner.
- Inngest delivery is at-least-once. Every step with side effects must be
  idempotent, and the PostgreSQL state machine must reject duplicate terminal
  execution.
- Scheduled jobs are disabled until the configured provider/notification
  requirements are satisfied. In particular, no reminder is marked delivered
  without a real notification provider and persisted delivery result.
- Redis remains optional. Arcjet remains the production HTTP rate limiter.

## Job boundary

The HTTP API validates and persists a job plus outbox event in one PostgreSQL
transaction, then attempts prompt event publication. A scheduled outbox relay
re-publishes pending events. Inngest function handlers validate event payloads,
claim a PostgreSQL job transition, invoke existing business services, and write
progress and terminal state. Authenticated status reads verify job ownership.

## Validation required before production

Configure and verify Inngest development/staging and production environments;
exercise event signature verification, outbox recovery, worker/function retry,
timeout and cancellation behavior; deploy the Prisma migration; and prove one
itinerary job plus one scheduled function complete against staging PostgreSQL.
The repository alone cannot verify those external service and hosting settings.
