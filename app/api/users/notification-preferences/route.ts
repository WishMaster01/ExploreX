import { apiError, apiOk, readJson, serverError } from "@/lib/api";
import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import {
  BackgroundJobStatus,
  BackgroundJobType,
  Prisma,
  ReminderDeliveryStatus,
} from "@/lib/generated/prisma/client";
import { notificationPreferencesSchema } from "@/lib/domain/notification-preferences";
import { enforceRateLimit } from "@/lib/rate-limit";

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
    const record = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        notificationPreferences: true,
        reminderEmailConsent: true,
        reminderEmailConsentAt: true,
      },
    });
    return apiOk({
      preferences: record?.notificationPreferences,
      reminderEmailConsent: record?.reminderEmailConsent,
      reminderEmailConsentAt:
        record?.reminderEmailConsentAt?.toISOString() ?? null,
    });
  } catch (error) {
    return serverError(error, "Unable to load notification preferences");
  }
}

export async function PATCH(request: Request) {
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
    const parsed = notificationPreferencesSchema.safeParse(
      await readJson(request),
    );
    if (!parsed.success)
      return apiError(
        "Invalid notification preferences",
        400,
        "VALIDATION_ERROR",
      );
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.user.update({
        where: { id: user.id },
        data: {
          notificationPreferences: parsed.data,
          ...(!parsed.data.tripReminders || !parsed.data.emailChannel
            ? { reminderEmailConsent: false, reminderEmailConsentAt: null }
            : {}),
        },
        select: { notificationPreferences: true },
      });
      if (!parsed.data.tripReminders || !parsed.data.emailChannel) {
        await tx.backgroundJob.updateMany({
          where: {
            ownerId: user.id,
            type: BackgroundJobType.REMINDER_DELIVERY,
            status: {
              in: [BackgroundJobStatus.QUEUED, BackgroundJobStatus.RETRYING],
            },
          },
          data: {
            status: BackgroundJobStatus.CANCELLED,
            payload: Prisma.JsonNull,
            currentStage: "cancelled",
            completedAt: new Date(),
            cancelledAt: new Date(),
          },
        });
        await tx.reminder.updateMany({
          where: {
            userId: user.id,
            deliveryStatus: ReminderDeliveryStatus.QUEUED,
          },
          data: {
            deliveryStatus: ReminderDeliveryStatus.CANCELLED,
            deliveryFailureCode: "REMINDER_PREFERENCE_DISABLED",
          },
        });
      }
      return changed;
    });
    return apiOk({ preferences: updated.notificationPreferences });
  } catch (error) {
    return serverError(error, "Unable to update notification preferences");
  }
}
