import { apiError, apiOk, serverError } from "@/lib/api";
import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { Role } from "@/lib/generated/prisma/client";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getNotificationDeliveryMetrics } from "@/lib/jobs/notification-metrics";

export async function GET(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    if (user.role !== Role.ADMIN)
      return apiError("Administrator access is required", 403, "FORBIDDEN");
    const denied = await enforceRateLimit(request, {
      capacity: 60,
      interval: 3600,
      refillRate: 30,
      userId: user.id,
    });
    if (denied) return denied;
    const metrics = await getNotificationDeliveryMetrics();
    return apiOk({ windowDays: 30, countsByDeliveryStatus: metrics });
  } catch (error) {
    return serverError(error, "Unable to load notification delivery metrics");
  }
}
