CREATE TYPE "ReminderDeliveryStatus" AS ENUM ('PENDING', 'QUEUED', 'ACCEPTED', 'SENT', 'FAILED', 'CANCELLED');
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'PUSH');

ALTER TABLE "users"
  ADD COLUMN "notificationPreferences" JSONB NOT NULL DEFAULT '{"marketingConsent":false,"travelRecommendations":false,"festivalNotifications":false,"tripReminders":true,"emailChannel":true,"inAppChannel":true,"quietHours":null,"frequencyLimitPerDay":3,"unsubscribed":false}';

ALTER TABLE "reminders"
  ADD COLUMN "deliveryStatus" "ReminderDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "acceptedAt" TIMESTAMPTZ(3),
  ADD COLUMN "deliveredAt" TIMESTAMPTZ(3),
  ADD COLUMN "deliveryFailureCode" VARCHAR(120),
  ADD COLUMN "emailProviderMessageId" VARCHAR(200);

CREATE TABLE "notifications" (
  "id" TEXT NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "type" VARCHAR(80) NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "body" VARCHAR(1000) NOT NULL,
  "payload" JSONB,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "readAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" TEXT NOT NULL,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "notifications_userId_idempotencyKey_key" ON "notifications"("userId", "idempotencyKey");
CREATE INDEX "notifications_userId_channel_readAt_createdAt_idx" ON "notifications"("userId", "channel", "readAt", "createdAt" DESC);

CREATE TABLE "notification_provider_events" (
  "id" VARCHAR(200) NOT NULL,
  "type" VARCHAR(80) NOT NULL,
  "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_provider_events_pkey" PRIMARY KEY ("id")
);
