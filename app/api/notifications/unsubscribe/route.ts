import { apiError, apiOk, serverError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getServerEnvironment } from "@/lib/env";
import { notificationPreferencesSchema } from "@/lib/domain/notification-preferences";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyMarketingUnsubscribeToken } from "@/lib/jobs/notification-unsubscribe";

export async function POST(request: Request) {
  const denied = await enforceRateLimit(request, {
    capacity: 20,
    interval: 3600,
    refillRate: 10,
    userId: "marketing-unsubscribe",
    keyByIp: true,
  });
  if (denied) return denied;
  const secret = getServerEnvironment().NOTIFICATION_UNSUBSCRIBE_SECRET;
  if (!secret)
    return apiError(
      "Unsubscribe is temporarily unavailable",
      503,
      "SERVICE_UNAVAILABLE",
    );
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const userId = verifyMarketingUnsubscribeToken(token, secret);
  if (!userId)
    return apiError(
      "This unsubscribe link is invalid or expired",
      400,
      "VALIDATION_ERROR",
    );
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { notificationPreferences: true },
    });
    if (!user) return apiOk({ unsubscribed: true });
    const current = notificationPreferencesSchema.safeParse(
      user.notificationPreferences,
    );
    if (!current.success)
      return apiError(
        "Notification preferences need attention before unsubscribe can be applied",
        409,
        "CONFLICT",
      );
    const preferences = current.data;
    await prisma.user.update({
      where: { id: userId },
      data: {
        notificationPreferences: {
          ...preferences,
          marketingConsent: false,
          travelRecommendations: false,
          festivalNotifications: false,
          unsubscribed: true,
        },
      },
    });
    return apiOk({ unsubscribed: true });
  } catch (error) {
    return serverError(error, "Unable to process marketing unsubscribe");
  }
}
