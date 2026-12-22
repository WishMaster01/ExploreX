import { apiError, apiOk, readJson, serverError } from "@/lib/api";
import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import {
  emptyPersonalizationProfile,
  inferredTravelSignals,
  personalizationProfileSchema,
} from "@/lib/domain/personalization";
import { enforceRateLimit } from "@/lib/rate-limit";
import { refreshPreferenceEmbedding } from "@/lib/personalization/profile-embedding";
import { serverLogger } from "@/lib/observability/server-logger";

export async function GET(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      capacity: 60,
      interval: 3600,
      refillRate: 30,
      userId: user.id,
    });
    if (denied) return denied;
    const [stored, embedding, signals] = await Promise.all([
      prisma.personalizationProfile.findUnique({
        where: { userId: user.id },
        select: { profile: true, updatedAt: true },
      }),
      prisma.userPreferenceEmbedding.findUnique({
        where: { userId: user.id },
        select: {
          provider: true,
          model: true,
          embeddingDimension: true,
          generatedAt: true,
          contentHash: true,
        },
      }),
      prisma.personalizationSignal.findMany({
        where: {
          userId: user.id,
          occurredAt: { gte: new Date(Date.now() - 730 * 86_400_000) },
        },
        select: {
          category: true,
          polarity: true,
          confidence: true,
          occurredAt: true,
        },
        orderBy: { occurredAt: "desc" },
        take: 100,
      }),
    ]);
    return apiOk({
      profile: stored
        ? personalizationProfileSchema.parse(stored.profile)
        : emptyPersonalizationProfile(),
      updatedAt: stored?.updatedAt.toISOString() ?? null,
      inferredSignals: inferredTravelSignals(signals).map((signal) => ({
        category: signal.category,
        confidence: Number(signal.confidence.toFixed(2)),
        direction:
          signal.score > 0.1
            ? "positive"
            : signal.score < -0.1
              ? "negative"
              : "neutral",
        lastSeenAt: signal.latest.toISOString(),
      })),
      embedding: embedding
        ? {
            status: "ready",
            provider: embedding.provider,
            model: embedding.model,
            dimensions: embedding.embeddingDimension,
            generatedAt: embedding.generatedAt.toISOString(),
            contentHash: embedding.contentHash,
          }
        : { status: "pending" },
    });
  } catch (error) {
    return serverError(error, "Unable to load personalization profile");
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      capacity: 5,
      interval: 3600,
      refillRate: 2,
      userId: user.id,
    });
    if (denied) return denied;
    await prisma.$transaction([
      prisma.personalizationProfile.deleteMany({ where: { userId: user.id } }),
      prisma.personalizationSignal.deleteMany({ where: { userId: user.id } }),
      prisma.userPreferenceEmbedding.deleteMany({ where: { userId: user.id } }),
    ]);
    return apiOk({ cleared: true });
  } catch (error) {
    return serverError(error, "Unable to clear personalization data");
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      capacity: 12,
      interval: 3600,
      refillRate: 6,
      userId: user.id,
    });
    if (denied) return denied;
    const parsed = personalizationProfileSchema.safeParse(
      await readJson(request),
    );
    if (!parsed.success)
      return apiError("Invalid travel profile", 400, "VALIDATION_ERROR");
    await prisma.personalizationProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, profile: parsed.data },
      update: { profile: parsed.data },
    });
    let embeddingStatus: string;
    try {
      embeddingStatus = await refreshPreferenceEmbedding(user.id, parsed.data);
    } catch (error) {
      embeddingStatus = "pending";
      serverLogger.warn("personalization.embedding.refresh_failed", {
        userId: user.id,
        errorType: error instanceof Error ? error.name : "unknown",
      });
    }
    return apiOk({ profile: parsed.data, embeddingStatus });
  } catch (error) {
    return serverError(error, "Unable to save personalization profile");
  }
}
