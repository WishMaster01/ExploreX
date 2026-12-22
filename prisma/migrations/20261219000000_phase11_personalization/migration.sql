CREATE TYPE "PersonalizationSignalSource" AS ENUM (
  'EXPLICIT_RATING',
  'RECOMMENDATION_DISMISSED',
  'COMPLETED_TRIP_FEEDBACK',
  'SAVED_TRIP',
  'COMMUNITY_SAVED'
);

CREATE TABLE "personalization_profiles" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "profile" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "personalization_profiles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "personalization_profiles_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "personalization_profiles_userId_key"
  ON "personalization_profiles"("userId");

CREATE TABLE "user_preference_embeddings" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sourceEntity" VARCHAR(80) NOT NULL DEFAULT 'travel-preference-profile',
  "contentHash" VARCHAR(64) NOT NULL,
  "provider" VARCHAR(80) NOT NULL,
  "model" VARCHAR(120) NOT NULL,
  "embeddingDimension" INTEGER NOT NULL,
  "privacyScope" VARCHAR(40) NOT NULL DEFAULT 'USER_PRIVATE',
  "generatedAt" TIMESTAMPTZ(3) NOT NULL,
  "embedding" vector(1536),
  CONSTRAINT "user_preference_embeddings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_preference_embeddings_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_preference_embeddings_dimension_check"
    CHECK ("embeddingDimension" = 1536),
  CONSTRAINT "user_preference_embeddings_scope_check"
    CHECK ("privacyScope" = 'USER_PRIVATE')
);
CREATE UNIQUE INDEX "user_preference_embeddings_userId_key"
  ON "user_preference_embeddings"("userId");
CREATE INDEX "user_preference_embeddings_model_embeddingDimension_idx"
  ON "user_preference_embeddings"("model", "embeddingDimension");

CREATE TABLE "personalization_signals" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sourceTripId" TEXT,
  "source" "PersonalizationSignalSource" NOT NULL,
  "category" VARCHAR(60) NOT NULL,
  "polarity" DOUBLE PRECISION NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL,
  "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "personalization_signals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "personalization_signals_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "personalization_signals_sourceTripId_fkey"
    FOREIGN KEY ("sourceTripId") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "personalization_signals_polarity_check"
    CHECK ("polarity" >= -1 AND "polarity" <= 1),
  CONSTRAINT "personalization_signals_confidence_check"
    CHECK ("confidence" >= 0 AND "confidence" <= 1)
);
CREATE INDEX "personalization_signals_userId_occurredAt_idx"
  ON "personalization_signals"("userId", "occurredAt" DESC);
CREATE INDEX "personalization_signals_userId_category_occurredAt_idx"
  ON "personalization_signals"("userId", "category", "occurredAt" DESC);
CREATE UNIQUE INDEX "personalization_signals_userId_sourceTripId_category_source_key"
  ON "personalization_signals"("userId", "sourceTripId", "category", "source");
