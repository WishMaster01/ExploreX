CREATE TYPE "BackgroundJobType" AS ENUM (
  'ITINERARY_GENERATION',
  'DESTINATION_INGESTION',
  'REMINDER_DELIVERY',
  'TRAVEL_PULSE_GENERATION',
  'PROVIDER_REFRESH'
);

CREATE TYPE "BackgroundJobStatus" AS ENUM (
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'RETRYING',
  'CANCELLED'
);

CREATE TYPE "JobOutboxStatus" AS ENUM ('PENDING', 'PUBLISHED');

CREATE TABLE "background_jobs" (
  "id" UUID NOT NULL,
  "type" "BackgroundJobType" NOT NULL,
  "status" "BackgroundJobStatus" NOT NULL DEFAULT 'QUEUED',
  "idempotencyScope" VARCHAR(200) NOT NULL,
  "idempotencyKey" VARCHAR(128) NOT NULL,
  "payload" JSONB NOT NULL,
  "result" JSONB,
  "currentStage" VARCHAR(100),
  "progressPercent" INTEGER,
  "attempt" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "retryAt" TIMESTAMPTZ(3),
  "startedAt" TIMESTAMPTZ(3),
  "completedAt" TIMESTAMPTZ(3),
  "cancelledAt" TIMESTAMPTZ(3),
  "cancelRequestedAt" TIMESTAMPTZ(3),
  "failureCode" VARCHAR(120),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ownerId" TEXT,
  CONSTRAINT "background_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "background_jobs_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "background_jobs_progressPercent_check"
    CHECK ("progressPercent" IS NULL OR ("progressPercent" >= 0 AND "progressPercent" <= 100)),
  CONSTRAINT "background_jobs_attempt_check"
    CHECK ("attempt" >= 0 AND "maxAttempts" >= 1)
);

CREATE TABLE "job_outbox" (
  "id" UUID NOT NULL,
  "jobId" UUID NOT NULL,
  "eventName" VARCHAR(160) NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "JobOutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMPTZ(3),
  "publishedAt" TIMESTAMPTZ(3),
  "lastErrorCode" VARCHAR(120),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "job_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "job_outbox_jobId_fkey"
    FOREIGN KEY ("jobId") REFERENCES "background_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "job_outbox_attemptCount_check" CHECK ("attemptCount" >= 0)
);

CREATE UNIQUE INDEX "background_jobs_type_idempotencyScope_idempotencyKey_key"
  ON "background_jobs"("type", "idempotencyScope", "idempotencyKey");
CREATE INDEX "background_jobs_ownerId_createdAt_idx"
  ON "background_jobs"("ownerId", "createdAt" DESC);
CREATE INDEX "background_jobs_status_retryAt_createdAt_idx"
  ON "background_jobs"("status", "retryAt", "createdAt");

CREATE UNIQUE INDEX "job_outbox_jobId_eventName_key"
  ON "job_outbox"("jobId", "eventName");
CREATE INDEX "job_outbox_status_nextAttemptAt_leaseUntil_createdAt_idx"
  ON "job_outbox"("status", "nextAttemptAt", "leaseUntil", "createdAt");
