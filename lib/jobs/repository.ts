import "server-only";
import { randomUUID } from "node:crypto";
import {
  BackgroundJobStatus,
  BackgroundJobType,
  Prisma,
} from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db";
import { JOB_POLICIES, PermanentJobError } from "./contracts";
import { isWithinQuietHours } from "./notification-preferences";
import { InAppNotificationProvider } from "./notification-provider";

export class JobIdempotencyConflictError extends Error {
  constructor() {
    super("Idempotency key was reused with a different request");
    this.name = "JobIdempotencyConflictError";
  }
}

export async function enqueueItineraryJob(input: {
  ownerId: string;
  idempotencyKey: string;
  payload: unknown;
}) {
  const idempotencyScope = input.ownerId;
  const jobId = randomUUID();
  const eventName = "explorex/job.requested";
  try {
    const job = await prisma.$transaction(async (tx) => {
      const existing = await tx.backgroundJob.findUnique({
        where: {
          type_idempotencyScope_idempotencyKey: {
            type: BackgroundJobType.ITINERARY_GENERATION,
            idempotencyScope,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existing) {
        if (JSON.stringify(existing.payload) !== JSON.stringify(input.payload))
          throw new JobIdempotencyConflictError();
        return existing;
      }

      const created = await tx.backgroundJob.create({
        data: {
          id: jobId,
          type: BackgroundJobType.ITINERARY_GENERATION,
          status: BackgroundJobStatus.QUEUED,
          ownerId: input.ownerId,
          idempotencyScope,
          idempotencyKey: input.idempotencyKey,
          payload: input.payload as Prisma.InputJsonValue,
          maxAttempts: 3,
          currentStage: "queued",
          progressPercent: 0,
        },
      });
      await tx.jobOutbox.create({
        data: {
          jobId: created.id,
          eventName,
          payload: {
            jobId: created.id,
            type: "ITINERARY_GENERATION",
          },
        },
      });
      return created;
    });
    return { job, created: job.id === jobId };
  } catch (error) {
    if (error instanceof JobIdempotencyConflictError) throw error;
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.backgroundJob.findUnique({
        where: {
          type_idempotencyScope_idempotencyKey: {
            type: BackgroundJobType.ITINERARY_GENERATION,
            idempotencyScope,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (!existing) throw error;
      if (JSON.stringify(existing.payload) !== JSON.stringify(input.payload))
        throw new JobIdempotencyConflictError();
      return { job: existing, created: false };
    }
    throw error;
  }
}

export async function enqueueDueReminderJobs(now = new Date(), limit = 100) {
  const due = await prisma.reminder.findMany({
    where: {
      status: "SCHEDULED",
      deliveryStatus: "PENDING",
      remindAt: { lte: now },
      user: {
        notificationPreferences: { path: ["tripReminders"], equals: true },
      },
    },
    orderBy: [{ remindAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, userId: true },
  });
  let enqueued = 0;
  for (const reminder of due) {
    const result = await prisma.$transaction(async (tx) => {
      const prefs = await tx.user.findUnique({
        where: { id: reminder.userId },
        select: { notificationPreferences: true },
      });
      const preferences = prefs?.notificationPreferences as {
        emailChannel?: boolean;
        inAppChannel?: boolean;
        unsubscribed?: boolean;
        quietHours?: { start: string; end: string; timeZone: string } | null;
        frequencyLimitPerDay?: number;
      } | null;
      if (!preferences) return false;
      const quiet = preferences?.quietHours;
      const limit = preferences.frequencyLimitPerDay ?? 3;
      const dayStart = new Date(now);
      dayStart.setUTCHours(0, 0, 0, 0);
      const sentToday = await tx.notification.count({
        where: { userId: reminder.userId, createdAt: { gte: dayStart } },
      });
      const emailsToday = await tx.reminder.count({
        where: {
          userId: reminder.userId,
          acceptedAt: { gte: dayStart },
          deliveryStatus: { in: ["ACCEPTED", "SENT"] },
        },
      });
      if (sentToday + emailsToday >= limit) return false;
      if (quiet) {
        if (isWithinQuietHours(now, quiet)) return false;
      }
      const reminderRecord = await tx.reminder.findUnique({
        where: { id: reminder.id },
        select: {
          message: true,
          tripId: true,
          user: {
            select: {
              reminderEmailConsent: true,
              reminderEmailConsentAt: true,
            },
          },
        },
      });
      if (preferences.inAppChannel !== false) {
        const provider = new InAppNotificationProvider({
          createIfAbsent: async (notification) => {
            await tx.notification.upsert({
              where: {
                userId_idempotencyKey: {
                  userId: notification.userId,
                  idempotencyKey: notification.idempotencyKey,
                },
              },
              create: {
                userId: notification.userId,
                channel: "IN_APP",
                type: notification.type,
                title: notification.title,
                body: notification.body,
                idempotencyKey: notification.idempotencyKey,
                payload: notification.payload,
              },
              update: {},
            });
          },
        });
        await provider.send({
          userId: reminder.userId,
          type: "TRIP_REMINDER",
          title: "Trip reminder",
          body:
            reminderRecord?.message ?? "You have a scheduled trip reminder.",
          payload: {
            reminderId: reminder.id,
            ...(reminderRecord?.tripId
              ? { tripId: reminderRecord.tripId }
              : {}),
          },
          idempotencyKey: `reminder:${reminder.id}:in-app`,
        });
      }
      if (
        !preferences.emailChannel ||
        !reminderRecord?.user.reminderEmailConsent ||
        !reminderRecord.user.reminderEmailConsentAt
      ) {
        await tx.reminder.updateMany({
          where: { id: reminder.id, deliveryStatus: "PENDING" },
          data: {
            deliveryStatus:
              preferences.inAppChannel === false ? "CANCELLED" : "SENT",
            deliveredAt: preferences.inAppChannel === false ? null : now,
          },
        });
        return true;
      }
      const id = randomUUID();
      const existing = await tx.backgroundJob.findUnique({
        where: {
          type_idempotencyScope_idempotencyKey: {
            type: BackgroundJobType.REMINDER_DELIVERY,
            idempotencyScope: reminder.userId,
            idempotencyKey: `reminder:${reminder.id}`,
          },
        },
        select: { id: true },
      });
      if (existing) return false;
      const changed = await tx.reminder.updateMany({
        where: {
          id: reminder.id,
          status: "SCHEDULED",
          deliveryStatus: "PENDING",
          remindAt: { lte: now },
        },
        data: { deliveryStatus: "QUEUED" },
      });
      if (!changed.count) return false;
      await tx.backgroundJob.create({
        data: {
          id,
          type: BackgroundJobType.REMINDER_DELIVERY,
          status: BackgroundJobStatus.QUEUED,
          ownerId: reminder.userId,
          idempotencyScope: reminder.userId,
          idempotencyKey: `reminder:${reminder.id}`,
          payload: { reminderId: reminder.id },
          maxAttempts: 6,
          currentStage: "queued",
          progressPercent: 0,
          outbox: {
            create: {
              eventName: "explorex/job.requested",
              payload: { jobId: id, type: "REMINDER_DELIVERY" },
            },
          },
        },
      });
      return true;
    });
    if (result) enqueued += 1;
  }
  return { scanned: due.length, enqueued };
}

export async function claimJob(jobId: string, type: BackgroundJobType) {
  const now = new Date();
  const updated = await prisma.backgroundJob.updateMany({
    where: {
      id: jobId,
      type,
      status: {
        in: [BackgroundJobStatus.QUEUED, BackgroundJobStatus.RETRYING],
      },
      attempt: { lt: JOB_POLICIES[type].retries + 1 },
    },
    data: {
      status: BackgroundJobStatus.RUNNING,
      startedAt: now,
      completedAt: null,
      retryAt: null,
      failureCode: null,
      attempt: { increment: 1 },
    },
  });
  if (!updated.count) return null;
  return prisma.backgroundJob.findUnique({ where: { id: jobId } });
}

export async function updateJobProgress(
  jobId: string,
  stage: string,
  progressPercent: number | null,
) {
  await prisma.backgroundJob.updateMany({
    where: { id: jobId, status: BackgroundJobStatus.RUNNING },
    data: {
      currentStage: stage.slice(0, 100),
      progressPercent,
    },
  });
}

export async function completeJob(jobId: string, result: unknown) {
  await prisma.backgroundJob.updateMany({
    where: {
      id: jobId,
      status: BackgroundJobStatus.RUNNING,
      cancelRequestedAt: null,
    },
    data: {
      status: BackgroundJobStatus.COMPLETED,
      payload: Prisma.JsonNull,
      result: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue,
      currentStage: "completed",
      progressPercent: 100,
      completedAt: new Date(),
      retryAt: null,
      failureCode: null,
    },
  });
}

export async function resetJobForRetry(jobId: string, failureCode: string) {
  await prisma.backgroundJob.updateMany({
    where: { id: jobId, status: BackgroundJobStatus.RUNNING },
    data: {
      status: BackgroundJobStatus.RETRYING,
      currentStage: "retrying",
      progressPercent: null,
      retryAt: new Date(Date.now() + 1_000),
      completedAt: null,
      failureCode: failureCode.slice(0, 120),
    },
  });
}

export async function recordJobFailure(input: {
  jobId: string;
  attempt: number;
  maxAttempts: number;
  retryable: boolean;
  failureCode: string;
}) {
  const shouldRetry = input.retryable && input.attempt < input.maxAttempts;
  const retryAt = shouldRetry
    ? new Date(Date.now() + Math.min(60_000, 1_000 * 2 ** (input.attempt - 1)))
    : null;
  const data = {
    status: shouldRetry
      ? BackgroundJobStatus.RETRYING
      : BackgroundJobStatus.FAILED,
    ...(shouldRetry ? {} : { payload: Prisma.JsonNull }),
    currentStage: shouldRetry ? "retrying" : "failed",
    retryAt,
    completedAt: shouldRetry ? null : new Date(),
    failureCode: input.failureCode.slice(0, 120),
  };
  await prisma.backgroundJob.updateMany({
    where: { id: input.jobId, status: BackgroundJobStatus.RUNNING },
    data,
  });
  return shouldRetry;
}

export async function failJobPermanently(jobId: string, failureCode: string) {
  await prisma.backgroundJob.updateMany({
    where: {
      id: jobId,
      status: {
        in: [
          BackgroundJobStatus.QUEUED,
          BackgroundJobStatus.RUNNING,
          BackgroundJobStatus.RETRYING,
        ],
      },
    },
    data: {
      status: BackgroundJobStatus.FAILED,
      payload: Prisma.JsonNull,
      currentStage: "failed",
      failureCode: failureCode.slice(0, 120),
      retryAt: null,
      completedAt: new Date(),
    },
  });
}

export async function getOwnedJob(ownerId: string, jobId: string) {
  return prisma.backgroundJob.findFirst({
    where: { id: jobId, ownerId },
    select: {
      id: true,
      type: true,
      status: true,
      currentStage: true,
      progressPercent: true,
      attempt: true,
      maxAttempts: true,
      retryAt: true,
      startedAt: true,
      completedAt: true,
      cancelledAt: true,
      failureCode: true,
      result: true,
      createdAt: true,
    },
  });
}

export async function cancelOwnedJob(ownerId: string, jobId: string) {
  const job = await prisma.backgroundJob.findFirst({
    where: { id: jobId, ownerId },
    select: { id: true, type: true, status: true },
  });
  if (!job) return null;
  if (
    job.status === BackgroundJobStatus.COMPLETED ||
    job.status === BackgroundJobStatus.FAILED ||
    job.status === BackgroundJobStatus.CANCELLED
  )
    return job;

  const now = new Date();
  if (job.status === BackgroundJobStatus.RUNNING) {
    await prisma.backgroundJob.updateMany({
      where: { id: jobId, ownerId, status: BackgroundJobStatus.RUNNING },
      data: { cancelRequestedAt: now, currentStage: "cancellation_requested" },
    });
  } else {
    await prisma.backgroundJob.updateMany({
      where: {
        id: jobId,
        ownerId,
        status: {
          in: [BackgroundJobStatus.QUEUED, BackgroundJobStatus.RETRYING],
        },
      },
      data: {
        status: BackgroundJobStatus.CANCELLED,
        payload: Prisma.JsonNull,
        currentStage: "cancelled",
        completedAt: now,
        cancelledAt: now,
      },
    });
  }
  return prisma.backgroundJob.findUnique({
    where: { id: jobId },
    select: { id: true, type: true, status: true },
  });
}

export async function finalizeCancelledJob(jobId: string) {
  await prisma.backgroundJob.updateMany({
    where: {
      id: jobId,
      status: BackgroundJobStatus.RUNNING,
      cancelRequestedAt: { not: null },
    },
    data: {
      status: BackgroundJobStatus.CANCELLED,
      payload: Prisma.JsonNull,
      currentStage: "cancelled",
      completedAt: new Date(),
      cancelledAt: new Date(),
    },
  });
}

export async function recoverAbandonedJobs(staleAfterMs = 180_000) {
  const staleBefore = new Date(Date.now() - staleAfterMs);
  const candidates = await prisma.backgroundJob.findMany({
    where: {
      status: BackgroundJobStatus.RUNNING,
      OR: [
        { cancelRequestedAt: { not: null } },
        { updatedAt: { lt: staleBefore } },
      ],
    },
    select: {
      id: true,
      type: true,
      attempt: true,
      maxAttempts: true,
      cancelRequestedAt: true,
    },
    take: 100,
    orderBy: { updatedAt: "asc" },
  });
  let recovered = 0;
  for (const job of candidates) {
    if (job.cancelRequestedAt) {
      const update = await prisma.backgroundJob.updateMany({
        where: {
          id: job.id,
          status: BackgroundJobStatus.RUNNING,
          cancelRequestedAt: { not: null },
        },
        data: {
          status: BackgroundJobStatus.CANCELLED,
          payload: Prisma.JsonNull,
          currentStage: "cancelled",
          completedAt: new Date(),
          cancelledAt: new Date(),
        },
      });
      recovered += update.count;
      continue;
    }
    const canRetry = job.attempt < job.maxAttempts;
    const eventName = `explorex/job.recovery.${job.attempt}`;
    const update = await prisma.$transaction(async (tx) => {
      const changed = await tx.backgroundJob.updateMany({
        where: {
          id: job.id,
          status: BackgroundJobStatus.RUNNING,
          updatedAt: { lt: staleBefore },
        },
        data: {
          status: canRetry
            ? BackgroundJobStatus.RETRYING
            : BackgroundJobStatus.FAILED,
          ...(canRetry ? {} : { payload: Prisma.JsonNull }),
          currentStage: canRetry ? "recovered_for_retry" : "failed",
          failureCode: "WORKER_INTERRUPTED",
          retryAt: canRetry ? new Date() : null,
          completedAt: canRetry ? null : new Date(),
        },
      });
      if (changed.count && canRetry)
        await tx.jobOutbox.create({
          data: {
            jobId: job.id,
            eventName,
            payload: { jobId: job.id, type: job.type },
          },
        });
      return changed.count;
    });
    recovered += update;
  }
  return recovered;
}

export function isTerminalJobStatus(status: BackgroundJobStatus) {
  const terminal: BackgroundJobStatus[] = [
    BackgroundJobStatus.COMPLETED,
    BackgroundJobStatus.FAILED,
    BackgroundJobStatus.CANCELLED,
  ];
  return terminal.includes(status);
}

export function permanentFailure(code: string, message: string): never {
  throw new PermanentJobError(code, message);
}
