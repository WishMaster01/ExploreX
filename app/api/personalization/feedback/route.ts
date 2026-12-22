import { apiError, apiOk, readJson, serverError } from "@/lib/api";
import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import {
  feedbackSignalFor,
  travelFeedbackSchema,
} from "@/lib/domain/personalization";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      capacity: 30,
      interval: 3600,
      refillRate: 15,
      userId: user.id,
    });
    if (denied) return denied;
    const parsed = travelFeedbackSchema.safeParse(await readJson(request));
    if (!parsed.success)
      return apiError("Invalid travel feedback", 400, "VALIDATION_ERROR");
    const value = parsed.data;
    if (value.tripId) {
      const ownedTrip = await prisma.trip.findFirst({
        where: { id: value.tripId, userId: user.id },
        select: { id: true },
      });
      if (!ownedTrip) return apiError("Trip was not found", 404, "NOT_FOUND");
    }
    const signal = feedbackSignalFor(value.action, value.rating);
    await prisma.$transaction(async (tx) => {
      await tx.personalizationSignal.create({
        data: {
          userId: user.id,
          sourceTripId: value.tripId ?? null,
          source: signal.source,
          category: value.category,
          polarity: signal.polarity,
          confidence: signal.confidence,
        },
      });
      await tx.personalizationSignal.deleteMany({
        where: {
          userId: user.id,
          occurredAt: { lt: new Date(Date.now() - 730 * 86_400_000) },
        },
      });
      // Bound long-term signal storage to the most recent 500 feedback events.
      await tx.$executeRaw`
        DELETE FROM "personalization_signals"
         WHERE "userId" = ${user.id}
           AND "id" IN (
             SELECT "id" FROM "personalization_signals"
              WHERE "userId" = ${user.id}
              ORDER BY "occurredAt" DESC, "id" DESC
              OFFSET 500
           )
      `;
    });
    return apiOk({ recorded: true });
  } catch (error) {
    return serverError(error, "Unable to save travel feedback");
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      capacity: 20,
      interval: 3600,
      refillRate: 10,
      userId: user.id,
    });
    if (denied) return denied;
    const category = new URL(request.url).searchParams.get("category")?.trim();
    if (!category || category.length > 60)
      return apiError(
        "A valid preference category is required",
        400,
        "VALIDATION_ERROR",
      );
    const deleted = await prisma.personalizationSignal.deleteMany({
      where: {
        userId: user.id,
        category: { equals: category, mode: "insensitive" },
      },
    });
    return apiOk({ corrected: true, removedSignals: deleted.count });
  } catch (error) {
    return serverError(error, "Unable to correct inferred preferences");
  }
}
