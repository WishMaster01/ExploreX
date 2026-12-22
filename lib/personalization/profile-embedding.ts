import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { getServerEnvironment } from "@/lib/env";
import { requestEmbeddings } from "@/lib/rag/embedding-client";
import type { PersonalizationProfile } from "@/lib/domain/personalization";
import { profileEmbeddingText } from "@/lib/domain/personalization";
import { profileEmbeddingVersionMatches } from "@/lib/domain/personalization";

export async function refreshPreferenceEmbedding(
  userId: string,
  profile: PersonalizationProfile,
) {
  const content = profileEmbeddingText(profile);
  const environment = getServerEnvironment();
  if (!content) {
    await prisma.userPreferenceEmbedding.deleteMany({ where: { userId } });
    return "not_applicable" as const;
  }
  const contentHash = createHash("sha256").update(content).digest("hex");
  const existing = await prisma.userPreferenceEmbedding.findUnique({
    where: { userId },
    select: { contentHash: true, model: true, embeddingDimension: true },
  });
  if (
    profileEmbeddingVersionMatches(
      existing
        ? {
            contentHash: existing.contentHash,
            model: existing.model,
            dimensions: existing.embeddingDimension,
          }
        : null,
      {
        contentHash,
        model: environment.RAG_EMBEDDING_MODEL,
        dimensions: environment.RAG_EMBEDDING_DIMENSIONS,
      },
    )
  )
    return "current" as const;

  // Invalidate old vectors before requesting a new one so a failed refresh can
  // never expose an embedding for superseded preferences.
  await prisma.userPreferenceEmbedding.deleteMany({ where: { userId } });
  if (!environment.OPENROUTER_API_KEY) return "unavailable" as const;
  const result = await requestEmbeddings([content], {
    apiKey: environment.OPENROUTER_API_KEY,
    model: environment.RAG_EMBEDDING_MODEL,
    dimensions: environment.RAG_EMBEDDING_DIMENSIONS,
    inputType: "search_document",
  });
  const vector = result.vectors[0];
  if (!vector || vector.length !== 1536)
    throw new Error("PROFILE_EMBEDDING_INVALID_DIMENSION");
  await prisma.$executeRaw`
    INSERT INTO "user_preference_embeddings"
      ("id", "userId", "sourceEntity", "contentHash", "provider", "model", "embeddingDimension", "privacyScope", "generatedAt", "embedding")
    VALUES (${randomUUID()}, ${userId}, 'travel-preference-profile', ${contentHash}, 'openrouter', ${result.model}, ${vector.length}, 'USER_PRIVATE', NOW(), ${`[${vector.join(",")}]`}::vector)
    ON CONFLICT ("userId") DO UPDATE SET
      "sourceEntity" = EXCLUDED."sourceEntity",
      "contentHash" = EXCLUDED."contentHash",
      "provider" = EXCLUDED."provider",
      "model" = EXCLUDED."model",
      "embeddingDimension" = EXCLUDED."embeddingDimension",
      "privacyScope" = EXCLUDED."privacyScope",
      "generatedAt" = EXCLUDED."generatedAt",
      "embedding" = EXCLUDED."embedding"
  `;
  return "ready" as const;
}
