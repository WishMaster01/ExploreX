# Phase 10: Travel Calendar and Notification Delivery

## Event and seasonal data

Destination event records now classify dates as fixed, lunar-calendar, annually recurring, variable, one-time, or an unconfirmed announcement. A recurring event has no inferred exact date: year-specific dates are stored as individual sourced `occurrences`, with a source reference, verification status, and verification date. An empty occurrence list means no exact date is available.

Jaipur's Gangaur and Teej records use the Department of Tourism, Government of Rajasthan's 2024–2030 calendar. Calendar entries are represented as explicit occurrence intervals; years beyond that published range are not extrapolated. Each occurrence was checked against the official calendar on 2026-12-18. Their recurrence remains lunar/variable. General climate context uses the India Meteorological Department Jaipur climate profile and is explicitly climatology, not forecast. Peak/shoulder tourism, travel advisories, and seasonal closures remain unavailable until sourced.

`GET /api/calendar/{destination}?startsAt=...&endsAt=...` returns exact occurrences intersecting the requested range, unconfirmed expected-season notices without dates, source and freshness metadata, relevant climatology, current sourced advisories, and seasonal closures. Optional latitude/longitude filters geographically distant events. The range is limited to 31 days. Live forecasts remain the responsibility of the existing forecast adapter and are not promoted into seasonal climatology.

## Notification delivery

`NotificationChannelProvider` defines channel-independent notification delivery. `InAppNotificationProvider` persists idempotent, owner-scoped inbox entries. The settings page consumes the authenticated inbox and preference APIs. `ResendNotificationProvider` sends a reusable HTML and text transactional reminder template with user-supplied content safely escaped and an idempotency key. Push has a channel type reserved but no provider. Marketing consent, festival/recommendation consent, requested trip reminders, channel preferences, quiet hours, per-day limits, and unsubscribe state are separate persisted settings. Marketing remains off by default and this phase does not send marketing email.

The Inngest minute maintenance function scans due reminders, applies user-local quiet hours and daily frequency limits, then writes reminder jobs and outbox events in a PostgreSQL transaction. Job and notification uniqueness constraints prevent duplicate scheduling/delivery. Cancellation and consent withdrawal cancel queued reminder jobs; the worker rechecks consent immediately before email submission. Provider acceptance is recorded as `ACCEPTED`; a verified provider webhook records delivery, bounce, complaint, failure, and suppression outcomes. The reminder's own scheduled/completed status is separate from delivery status.

### Configuration and operations

- `RESEND_API_KEY`: optional; reminder email is unavailable when omitted.
- `REMINDER_FROM_EMAIL`: required when `RESEND_API_KEY` is set. Configure it to a sender/domain verified in Resend before enabling production sends.
- `RESEND_WEBHOOK_SECRET`: optional; configure the Resend webhook signing secret to receive signed delivery status updates at `/api/webhooks/resend`.
- `NOTIFICATION_UNSUBSCRIBE_SECRET`: use a unique secret of at least 32 characters when preparing opted-in marketing mail. `createMarketingUnsubscribeUrl` and `marketingUnsubscribeHeaders` create signed one-click links; `POST /api/notifications/unsubscribe?token=...` revokes marketing/recommendation/festival consent while preserving transactional reminder choices.
- Inngest's existing production event key/signing key and deployed maintenance function are required for scheduled reminder jobs.
- Apply the Phase 10 Prisma migration before deploying application code.
- `getNotificationDeliveryMetrics()` exposes aggregate reminder delivery counts by status for operational dashboards; it does not include recipients or message content.

Email delivery is transactional and uses the existing explicit reminder email consent. Marketing opt-in is never used as a substitute for reminder consent. Unsubscribe applies to marketing categories; withdrawing trip reminders or email channel preference revokes reminder email consent immediately. Quiet-hour timestamps are evaluated using the saved IANA timezone. Invalid historical timezone values do not hold a transactional reminder indefinitely.

## Remaining operational setup

The application cannot independently verify a Resend sender domain or create provider webhook subscriptions. Operators must verify the sender and subscribe the webhook endpoint to the appropriate `email.*` events in Resend, then set the secret. No migration was applied to a hosted database in this implementation session. Jaipur's destination manifest continues to report partial RAG and planner readiness; Phase 10 does not change that status.
