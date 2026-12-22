import { apiError, serverError } from "@/lib/api";
import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { APP_CONFIG } from "@/lib/config";
import { withRequestMetrics } from "@/lib/observability/request-metrics";
import "server-only";

async function __route_GET(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      ...APP_CONFIG.rateLimits.tripWrite,
      userId: user.id,
    });
    if (denied) return denied;

    const [
      trips,
      reminders,
      savedCities,
      discoveries,
      savedDiscoveries,
      discoverySignals,
      discoveryFeedback,
      tripFeedback,
      privateKnowledgeDocuments,
      agentRuns,
      analyticsEvents,
      personalizationProfile,
      personalizationSignals,
    ] = await Promise.all([
      prisma.trip.findMany({
        where: { userId: user.id },
        select: {
          id: true,
          budget: true,
          destination: true,
          duration: true,
          groupSize: true,
          origin: true,
          plan: true,
          budgetAmount: true,
          budgetAmountMinor: true,
          budgetCurrencyCode: true,
          durationDays: true,
          isFavorite: true,
          lastViewedAt: true,
          createdAt: true,
          updatedAt: true,
          hotels: true,
          days: { include: { activities: true } },
          itineraryItems: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.reminder.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.savedCity.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.communityDiscovery.findMany({
        where: { contributorId: user.id },
        orderBy: { submittedAt: "asc" },
      }),
      prisma.savedDiscovery.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.discoverySignal.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.discoveryFeedback.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.communityTripFeedback.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.knowledgeDocument.findMany({
        where: { ownerId: user.id, visibility: "PRIVATE" },
        select: {
          id: true,
          title: true,
          content: true,
          sourceUrl: true,
          attribution: true,
          verificationStatus: true,
          ingestedAt: true,
          lastVerifiedAt: true,
        },
        orderBy: { ingestedAt: "asc" },
      }),
      prisma.agentRun.findMany({
        where: { userId: user.id },
        select: {
          schemaVersion: true,
          workflowVersion: true,
          promptVersion: true,
          status: true,
          provider: true,
          model: true,
          startedAt: true,
          finishedAt: true,
          latencyMs: true,
          retryCount: true,
          inputTokens: true,
          outputTokens: true,
          estimatedCostUsd: true,
          failureCode: true,
        },
        orderBy: { startedAt: "asc" },
      }),
      prisma.analyticsEvent.findMany({
        where: { userId: user.id },
        select: {
          type: true,
          destination: true,
          success: true,
          metadata: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.personalizationProfile.findUnique({
        where: { userId: user.id },
        select: { profile: true, createdAt: true, updatedAt: true },
      }),
      prisma.personalizationSignal.findMany({
        where: { userId: user.id },
        select: {
          source: true,
          category: true,
          polarity: true,
          confidence: true,
          occurredAt: true,
          sourceTripId: true,
        },
        orderBy: { occurredAt: "asc" },
      }),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      format: "ExploreX account export v1",
      account: {
        email: user.email,
        name: user.name,
        imageUrl: user.imageUrl,
        subscription: user.subscription,
        createdAt: user.createdAt,
      },
      trips,
      preferences: trips.flatMap((trip) => {
        const plan =
          trip.plan &&
          typeof trip.plan === "object" &&
          !Array.isArray(trip.plan)
            ? (trip.plan as Record<string, unknown>)
            : null;
        if (!plan) return [];
        return [
          {
            tripId: trip.id,
            destination: trip.destination,
            origin: trip.origin,
            travelStyle: plan.travel_style ?? null,
            interests: plan.interests ?? [],
            cuisinePreferences: plan.cuisine_preferences ?? [],
            dietaryPreferences: plan.dietary_preferences ?? [],
            preferredMealType: plan.preferred_meal_type ?? null,
            pace: plan.activity_intensity ?? null,
            walkingTolerance: plan.walking_tolerance ?? null,
            groupSize: trip.groupSize,
            budget: trip.budget,
            duration: trip.duration,
          },
        ];
      }),
      reminders,
      savedCities,
      contributedDiscoveries: discoveries,
      savedDiscoveries,
      discoverySignals,
      discoveryFeedback,
      tripFeedback,
      privateKnowledgeDocuments,
      aiRunMetadata: agentRuns,
      analyticsEvents,
      personalization: {
        profile: personalizationProfile?.profile ?? null,
        profileCreatedAt: personalizationProfile?.createdAt ?? null,
        profileUpdatedAt: personalizationProfile?.updatedAt ?? null,
        feedbackSignals: personalizationSignals,
      },
      excluded: [
        "authentication credentials",
        "provider secrets",
        "shared-link token hashes",
        "private embedding vectors (regenerable from explicitly supplied profile interests)",
      ],
    };
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="explorex-account-export.json"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return serverError(error, "Unable to export account data");
  }
}

export function GET(request: Request) {
  return withRequestMetrics(request, "GET /api/users/export", () =>
    __route_GET(request),
  );
}
