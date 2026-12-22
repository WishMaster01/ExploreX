import "server-only";
import { prisma } from "@/lib/db";
import {
  emptyPersonalizationProfile,
  inferredTravelSignals,
  personalizationProfileSchema,
} from "@/lib/domain/personalization";

export async function loadPlannerPersonalization(userId: string) {
  const [record, recentSignals] = await Promise.all([
    prisma.personalizationProfile.findUnique({
      where: { userId },
      select: { profile: true },
    }),
    prisma.personalizationSignal.findMany({
      where: {
        userId,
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
  const profile = record
    ? personalizationProfileSchema.parse(record.profile)
    : emptyPersonalizationProfile();
  const inferred = inferredTravelSignals(recentSignals);
  return {
    profile,
    interests: [
      ...new Set([
        ...profile.preferredThemes,
        ...profile.preferredActivities,
        ...profile.preferredSeasons,
      ]),
    ].slice(0, 8),
    positiveSignals: inferred
      .filter((signal) => signal.score >= 0.25 && signal.confidence >= 0.15)
      .slice(0, 3)
      .map((signal) => signal.category),
    negativeSignals: inferred
      .filter((signal) => signal.score <= -0.2 && signal.confidence >= 0.2)
      .slice(0, 4)
      .map((signal) => signal.category),
    pace: profile.pace,
    dietaryPreferences: profile.dietaryPreferences,
    dislikes: [
      ...profile.dislikedExperiences,
      ...inferred
        .filter((signal) => signal.score <= -0.2 && signal.confidence >= 0.2)
        .slice(0, 4)
        .map((signal) => signal.category),
    ],
  };
}
