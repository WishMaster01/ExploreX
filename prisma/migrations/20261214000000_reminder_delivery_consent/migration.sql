ALTER TABLE "users"
  ADD COLUMN "reminderEmailConsent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "reminderEmailConsentAt" TIMESTAMPTZ(3);
