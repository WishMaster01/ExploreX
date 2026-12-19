import { withRequestMetrics } from "@/lib/observability/request-metrics";
import { apiError, apiOk, readJson, serverError } from "@/lib/api";
import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { enforceRateLimit } from "@/lib/rate-limit";
import { userDtoSchema } from "@/lib/domain/schemas";
import { clerkClient } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import { serverLogger } from "@/lib/observability/server-logger";
import { z } from "zod";
import {
  BackgroundJobStatus,
  BackgroundJobType,
  Prisma,
  ReminderDeliveryStatus,
} from "@/lib/generated/prisma/client";
import "server-only";

function toUserDto(
  user: NonNullable<Awaited<ReturnType<typeof getOrCreateCurrentUser>>>,
) {
  if (!user) throw new Error("Cannot serialize a missing user");
  return userDtoSchema.parse({
    id: user.id,
    email: user.email,
    name: user.name,
    imageUrl: user.imageUrl,
    subscription: user.subscription,
  });
}

async function __route_POST(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();

    if (!user) {
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    }

    const denied = await enforceRateLimit(request, {
      capacity: 20,
      interval: 3600,
      refillRate: 10,
      userId: user.id,
    });
    if (denied) return denied;

    return apiOk(toUserDto(user));
  } catch (error) {
    return serverError(error, "Error creating or updating user");
  }
}

async function __route_GET(request: Request) {
  try {
    const user = await getOrCreateCurrentUser();

    if (!user) {
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    }

    const denied = await enforceRateLimit(request, {
      capacity: 120,
      interval: 3600,
      refillRate: 60,
      userId: user.id,
    });
    if (denied) return denied;

    return apiOk(toUserDto(user));
  } catch (error) {
    return serverError(error, "Error fetching user");
  }
}

async function __route_DELETE(request: Request) {
  try {
    const origin = request.headers.get("origin");
    let sameOrigin = false;
    try {
      sameOrigin =
        Boolean(origin) &&
        new URL(origin!).origin === new URL(request.url).origin;
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin)
      return apiError("A same-origin request is required", 403, "FORBIDDEN");
    const user = await getOrCreateCurrentUser();
    if (!user)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    if (!user.clerkUserId)
      return apiError(
        "The account identity could not be verified",
        409,
        "CONFLICT",
      );
    const denied = await enforceRateLimit(request, {
      capacity: 3,
      interval: 3600,
      refillRate: 1,
      userId: user.id,
    });
    if (denied) return denied;

    // Clerk is deleted first so an external failure leaves the local account usable.
    await (await clerkClient()).users.deleteUser(user.clerkUserId);
    await prisma.user.delete({ where: { id: user.id } });
    serverLogger.info("account.delete.completed", {
      cascade: "database_foreign_keys",
      operationalRunMetadataRetained: true,
    });
    return apiOk({ deleted: true });
  } catch (error) {
    return serverError(error, "Unable to delete account");
  }
}

export function GET(...args: Parameters<typeof __route_GET>) {
  const firstArgument = (args as unknown[])[0];
  const request =
    firstArgument instanceof Request
      ? firstArgument
      : new Request("http://localhost/api/users", { method: "GET" });
  return withRequestMetrics(request, "GET /api/users", () =>
    __route_GET(...args),
  );
}

export function POST(...args: Parameters<typeof __route_POST>) {
  const firstArgument = (args as unknown[])[0];
  const request =
    firstArgument instanceof Request
      ? firstArgument
      : new Request("http://localhost/api/users", { method: "POST" });
  return withRequestMetrics(request, "POST /api/users", () =>
    __route_POST(...args),
  );
}

const consentUpdateSchema = z
  .object({ reminderEmailConsent: z.boolean() })
  .strict();

async function __route_PATCH(request: Request) {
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
    const parsed = consentUpdateSchema.safeParse(await readJson(request));
    if (!parsed.success)
      return apiError(
        "A valid reminder consent flag is required",
        400,
        "VALIDATION_ERROR",
      );
    if (parsed.data.reminderEmailConsent) {
      const preferences = await prisma.user.findUnique({
        where: { id: user.id },
        select: { notificationPreferences: true },
      });
      const current = preferences?.notificationPreferences as {
        tripReminders?: boolean;
        emailChannel?: boolean;
      } | null;
      if (!current?.tripReminders || !current.emailChannel)
        return apiError(
          "Enable trip reminders and email notifications before consenting to reminder email",
          409,
          "CONFLICT",
        );
    }
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.user.update({
        where: { id: user.id },
        data: {
          reminderEmailConsent: parsed.data.reminderEmailConsent,
          reminderEmailConsentAt: parsed.data.reminderEmailConsent
            ? new Date()
            : null,
        },
        select: { reminderEmailConsent: true, reminderEmailConsentAt: true },
      });
      if (!parsed.data.reminderEmailConsent) {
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
            deliveryFailureCode: "REMINDER_CONSENT_WITHDRAWN",
          },
        });
      }
      return result;
    });
    return apiOk({
      reminderEmailConsent: updated.reminderEmailConsent,
      reminderEmailConsentAt:
        updated.reminderEmailConsentAt?.toISOString() ?? null,
    });
  } catch (error) {
    return serverError(error, "Unable to update reminder consent");
  }
}

export function DELETE(request: Request) {
  return withRequestMetrics(request, "DELETE /api/users", () =>
    __route_DELETE(request),
  );
}

export function PATCH(request: Request) {
  return withRequestMetrics(request, "PATCH /api/users", () =>
    __route_PATCH(request),
  );
}
