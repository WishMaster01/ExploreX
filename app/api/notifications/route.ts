import { apiError, apiOk, serverError } from "@/lib/api";
import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      capacity: 120,
      interval: 3600,
      refillRate: 60,
      userId: user.id,
    });
    if (denied) return denied;
    const notifications = await prisma.notification.findMany({
      where: { userId: user.id, channel: "IN_APP" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        payload: true,
        readAt: true,
        createdAt: true,
      },
    });
    return apiOk(notifications);
  } catch (error) {
    return serverError(error, "Unable to load notifications");
  }
}

export async function PATCH(request: Request) {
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
    const body = (await request.json().catch(() => null)) as {
      id?: unknown;
    } | null;
    if (!body || typeof body.id !== "string" || body.id.length > 200)
      return apiError(
        "A valid notification id is required",
        400,
        "VALIDATION_ERROR",
      );
    const updated = await prisma.notification.updateMany({
      where: { id: body.id, userId: user.id, channel: "IN_APP" },
      data: { readAt: new Date() },
    });
    if (!updated.count)
      return apiError("Notification not found", 404, "NOT_FOUND");
    return apiOk({ updated: true });
  } catch (error) {
    return serverError(error, "Unable to update notification");
  }
}
