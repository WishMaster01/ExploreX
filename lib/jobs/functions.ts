import "server-only";
import {
  BackgroundJobStatus,
  BackgroundJobType,
  Prisma,
  ReminderStatus,
} from "@/lib/generated/prisma/client";
import { runAgentTripPlanner } from "@/lib/agent-planner/graph";
import { agentPlannerResponseSchema } from "@/lib/agent-planner/schemas";
import { prisma } from "@/lib/db";
import { inngest, JOB_CANCELLED_EVENT, JOB_REQUESTED_EVENT } from "./inngest";
import { getNotificationProvider } from "./notification-provider";
import { executeReminderDelivery } from "./reminder-delivery";
import {
  destinationIngestionJobPayloadSchema,
  itineraryJobPayloadSchema,
  jobEventSchema,
  reminderDeliveryJobPayloadSchema,
  travelPulseJobPayloadSchema,
  providerRefreshJobPayloadSchema,
  PermanentJobError,
} from "./contracts";
import {
  claimJob,
  completeJob,
  failJobPermanently,
  finalizeCancelledJob,
  recordJobFailure,
  recoverAbandonedJobs,
  enqueueDueReminderJobs,
  resetJobForRetry,
  updateJobProgress,
} from "./repository";
import { relayPendingOutbox } from "./outbox";

export const itineraryGenerationFunction = inngest.createFunction(
  {
    id: "itinerary-generation",
    name: "Generate validated itinerary",
    triggers: [{ event: JOB_REQUESTED_EVENT }],
    retries: 2,
    timeouts: { finish: "3m" },
    concurrency: { limit: 2, key: '"itinerary-generation"' },
    idempotency: "event.id",
    cancelOn: [{ event: JOB_CANCELLED_EVENT, match: "data.jobId" }],
    onFailure: async ({ event }) => {
      const parsed = jobEventSchema.safeParse(event.data.event?.data);
      if (!parsed.success) return;
      const job = await prisma.backgroundJob.findUnique({
        where: { id: parsed.data.jobId },
        select: { id: true },
      });
      if (job)
        await failJobPermanently(
          parsed.data.jobId,
          "INNGEST_RETRIES_EXHAUSTED",
        );
    },
  },
  async ({ event, step, attempt }) => {
    const parsed = jobEventSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.type !== "ITINERARY_GENERATION")
      throw new PermanentJobError(
        "INVALID_JOB_EVENT",
        "Invalid itinerary event",
      );
    const jobId = parsed.data.jobId;
    const record = await step.run(`claim-job-${attempt}`, async () => {
      const job = await claimJob(jobId, BackgroundJobType.ITINERARY_GENERATION);
      if (!job) return null;
      const payload = itineraryJobPayloadSchema.safeParse(job.payload);
      if (!payload.success) {
        await failJobPermanently(jobId, "INVALID_JOB_PAYLOAD");
        throw new PermanentJobError(
          "INVALID_JOB_PAYLOAD",
          "Stored planning request is invalid",
        );
      }
      return {
        ownerId: job.ownerId,
        attempt: job.attempt,
        payload: payload.data,
      };
    });
    if (!record) return { status: "already-claimed-or-terminal" };
    if (!record.ownerId) {
      await failJobPermanently(jobId, "OWNER_MISSING");
      throw new PermanentJobError(
        "OWNER_MISSING",
        "Planning job has no account owner",
      );
    }

    let response;
    const plannerAbort = new AbortController();
    let watchCancellation = true;
    let checkingCancellation = false;
    const cancellationTimer = setInterval(() => {
      if (checkingCancellation || !watchCancellation) return;
      checkingCancellation = true;
      void prisma.backgroundJob
        .findUnique({
          where: { id: jobId },
          select: { cancelRequestedAt: true },
        })
        .then((current) => {
          if (current?.cancelRequestedAt) plannerAbort.abort();
        })
        .catch(() => undefined)
        .finally(() => {
          checkingCancellation = false;
        });
    }, 1_000);
    try {
      response = await step.run("run-langgraph-planner", async () => {
        const result = await runAgentTripPlanner(
          record.payload,
          record.ownerId!,
          {
            runId: jobId,
            taskAttemptOffset: (record.attempt - 1) * 12,
            signal: plannerAbort.signal,
            onProgress: async (stage, completed) => {
              await updateJobProgress(
                jobId,
                stage,
                completed === 9 ? 95 : null,
              );
            },
          },
        );
        const validated = agentPlannerResponseSchema.parse(result);
        if (
          validated.status === "provider_unavailable" ||
          validated.status === "execution_limit"
        )
          throw new Error(
            validated.status === "execution_limit"
              ? "PLANNER_EXECUTION_LIMIT"
              : "PLANNER_PROVIDER_UNAVAILABLE",
          );
        return validated;
      });
    } catch (error) {
      if (plannerAbort.signal.aborted) {
        await finalizeCancelledJob(jobId);
        return { status: "cancelled", jobId };
      }
      const failureCode =
        error instanceof Error && error.message === "PLANNER_EXECUTION_LIMIT"
          ? "PLANNER_EXECUTION_LIMIT"
          : "PLANNER_PROVIDER_UNAVAILABLE";
      if (record.attempt < 3) await resetJobForRetry(jobId, failureCode);
      else
        await recordJobFailure({
          jobId,
          attempt: record.attempt,
          maxAttempts: 3,
          retryable: true,
          failureCode,
        });
      throw error;
    } finally {
      watchCancellation = false;
      clearInterval(cancellationTimer);
    }

    const currentJob = await prisma.backgroundJob.findUnique({
      where: { id: jobId },
      select: { cancelRequestedAt: true },
    });
    if (currentJob?.cancelRequestedAt) {
      await finalizeCancelledJob(jobId);
      return { status: "cancelled", jobId };
    }

    if (response.status !== "ready") {
      await step.run("store-planner-abstention", async () => {
        await prisma.backgroundJob.updateMany({
          where: { id: jobId, status: BackgroundJobStatus.RUNNING },
          data: { result: response as unknown as Prisma.InputJsonValue },
        });
        const permanent = [
          "invalid_request",
          "invalid_model_output",
          "unsatisfied_constraints",
          "insufficient_evidence",
        ].includes(response.status);
        await recordJobFailure({
          jobId,
          attempt: record.attempt,
          maxAttempts: 1,
          retryable: !permanent,
          failureCode: response.status.toUpperCase(),
        });
      });
      return { status: response.status };
    }
    await step.run("complete-job", () => completeJob(jobId, response));
    return { status: "completed", jobId };
  },
);

export const jobCancellationFunction = inngest.createFunction(
  {
    id: "job-cancellation-cleanup",
    name: "Finalize cancelled ExploreX job",
    retries: 2,
    triggers: [{ event: JOB_CANCELLED_EVENT }],
  },
  async ({ event, step }) => {
    const parsed = jobEventSchema.safeParse(event.data);
    if (!parsed.success) return { status: "invalid-event" };
    await step.run("mark-cancelled", () =>
      finalizeCancelledJob(parsed.data.jobId),
    );
    return { status: "cancelled" };
  },
);

export const backgroundJobMaintenanceFunction = inngest.createFunction(
  {
    id: "background-job-maintenance",
    name: "Recover jobs and publish outbox events",
    triggers: [{ cron: "* * * * *" }],
    retries: 2,
    concurrency: { limit: 1, key: '"job-maintenance"' },
  },
  async ({ step }) => {
    const recovered = await step.run("recover-abandoned-jobs", () =>
      recoverAbandonedJobs(),
    );
    const reminders = await step.run("enqueue-due-reminders", () =>
      enqueueDueReminderJobs(),
    );
    const published = await step.run("relay-job-outbox", () =>
      relayPendingOutbox(50),
    );
    return { recovered, reminders, ...published };
  },
);

export const destinationIngestionFunction = inngest.createFunction(
  {
    id: "destination-ingestion",
    name: "Ingest destination data",
    retries: 2,
    timeouts: { finish: "6m" },
    triggers: [{ event: JOB_REQUESTED_EVENT }],
    onFailure: async ({ event }) => {
      const parsed = jobEventSchema.safeParse(event.data.event?.data);
      if (!parsed.success) return;
      const job = await prisma.backgroundJob.findUnique({
        where: { id: parsed.data.jobId },
        select: { id: true },
      });
      if (job)
        await failJobPermanently(
          parsed.data.jobId,
          "DESTINATION_INGESTION_FAILED",
        );
    },
  },
  async ({ event, step, attempt }) => {
    const parsed = jobEventSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.type !== "DESTINATION_INGESTION")
      return { status: "not-applicable" };
    const job = await step.run(
      `validate-ingestion-request-${attempt}`,
      async () => {
        const current = await prisma.backgroundJob.findUnique({
          where: { id: parsed.data.jobId },
        });
        if (
          !current ||
          (current.status !== BackgroundJobStatus.QUEUED &&
            current.status !== BackgroundJobStatus.RETRYING)
        )
          return null;
        const payload = destinationIngestionJobPayloadSchema.safeParse(
          current.payload,
        );
        if (!payload.success) {
          await failJobPermanently(current.id, "INVALID_JOB_PAYLOAD");
          throw new PermanentJobError(
            "INVALID_JOB_PAYLOAD",
            "Destination ingestion payload is invalid",
          );
        }
        if (!process.env.DATABASE_URL || !process.env.OPENROUTER_API_KEY) {
          await failJobPermanently(
            current.id,
            "INGESTION_CONFIGURATION_MISSING",
          );
          throw new PermanentJobError(
            "INGESTION_CONFIGURATION_MISSING",
            "Database and embedding provider configuration are required",
          );
        }
        const claimed = await prisma.backgroundJob.updateMany({
          where: {
            id: current.id,
            status: current.status,
            attempt: { lt: current.maxAttempts },
          },
          data: {
            status: BackgroundJobStatus.RUNNING,
            attempt: { increment: 1 },
            startedAt: new Date(),
            currentStage: "validating",
          },
        });
        return claimed.count ? { id: current.id, payload: payload.data } : null;
      },
    );
    if (!job) return { status: "already-claimed-or-terminal" };
    let result: { exitCode: number };
    try {
      result = await step.run("ingest-destination", async () => {
        const { spawn } = await import("node:child_process");
        return new Promise<{ exitCode: number }>((resolve, reject) => {
          const child = spawn(
            process.execPath,
            [
              "--experimental-strip-types",
              "scripts/destination-engine.mjs",
              "ingest",
              job.payload.destinationId,
              "--apply",
            ],
            {
              cwd: process.cwd(),
              env: process.env,
              windowsHide: true,
              stdio: "ignore",
            },
          );
          child.once("error", reject);
          child.once("close", (code) =>
            code === 0
              ? resolve({ exitCode: 0 })
              : reject(
                  new Error(`DESTINATION_INGESTION_FAILED:${code ?? "signal"}`),
                ),
          );
        });
      });
    } catch (error) {
      if (error instanceof PermanentJobError) {
        await failJobPermanently(job.id, error.code);
        return { status: "failed", code: error.code };
      }
      if (attempt < 2)
        await resetJobForRetry(job.id, "DESTINATION_INGESTION_FAILED");
      else await failJobPermanently(job.id, "DESTINATION_INGESTION_FAILED");
      throw error;
    }
    await step.run("store-ingestion-result", async () => {
      await prisma.backgroundJob.updateMany({
        where: { id: job.id, status: BackgroundJobStatus.RUNNING },
        data: {
          status: BackgroundJobStatus.COMPLETED,
          payload: Prisma.JsonNull,
          result: result as Prisma.InputJsonValue,
          currentStage: "completed",
          progressPercent: 100,
          completedAt: new Date(),
        },
      });
    });
    return { status: "completed", jobId: job.id };
  },
);

export const reminderDeliveryFunction = inngest.createFunction(
  {
    id: "reminder-delivery",
    name: "Deliver opted-in reminder",
    retries: 5,
    concurrency: { limit: 5, key: '"reminder-delivery"' },
    triggers: [{ event: JOB_REQUESTED_EVENT }],
  },
  async ({ event, step, attempt }) => {
    const parsed = jobEventSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.type !== "REMINDER_DELIVERY")
      return { status: "not-applicable" };
    const loaded = await step.run(`load-reminder-${attempt}`, async () => {
      const job = await prisma.backgroundJob.findUnique({
        where: { id: parsed.data.jobId },
      });
      const payload = reminderDeliveryJobPayloadSchema.safeParse(job?.payload);
      if (
        !job ||
        (job.status !== BackgroundJobStatus.QUEUED &&
          job.status !== BackgroundJobStatus.RETRYING) ||
        !payload.success
      )
        return null;
      const reminder = await prisma.reminder.findUnique({
        where: { id: payload.data.reminderId },
        include: {
          user: {
            select: {
              email: true,
              reminderEmailConsent: true,
              reminderEmailConsentAt: true,
              notificationPreferences: true,
            },
          },
        },
      });
      if (!reminder) return null;
      const claimed = await prisma.backgroundJob.updateMany({
        where: {
          id: job.id,
          status: {
            in: [BackgroundJobStatus.QUEUED, BackgroundJobStatus.RETRYING],
          },
          attempt: { lt: job.maxAttempts },
        },
        data: {
          status: BackgroundJobStatus.RUNNING,
          attempt: { increment: 1 },
          startedAt: job.startedAt ?? new Date(),
          currentStage: "delivering_reminder",
        },
      });
      if (!claimed.count) return null;
      return {
        jobId: job.id,
        attempt: job.attempt + 1,
        maxAttempts: job.maxAttempts,
        reminder: {
          id: reminder.id,
          type: reminder.type,
          message: reminder.message,
          remindAt: reminder.remindAt.toISOString(),
          timeZone: reminder.timeZone,
          status: reminder.status,
          user: {
            email: reminder.user.email,
            reminderEmailConsent: reminder.user.reminderEmailConsent,
            reminderEmailConsentAt:
              reminder.user.reminderEmailConsentAt?.toISOString() ?? null,
          },
        },
      };
    });
    if (!loaded) return { status: "not-due-or-already-claimed" };
    return step.run("deliver-reminder", () =>
      executeReminderDelivery(
        {
          jobId: loaded.jobId,
          attempt: loaded.attempt,
          maxAttempts: loaded.maxAttempts,
          reminder: {
            ...loaded.reminder,
            remindAt: new Date(loaded.reminder.remindAt),
            user: {
              ...loaded.reminder.user,
              reminderEmailConsentAt: loaded.reminder.user
                .reminderEmailConsentAt
                ? new Date(loaded.reminder.user.reminderEmailConsentAt)
                : null,
            },
          },
        },
        {
          provider: getNotificationProvider(),
          confirmCurrentConsent: async (reminderId) => {
            const current = await prisma.reminder.findUnique({
              where: { id: reminderId },
              select: {
                status: true,
                user: {
                  select: {
                    reminderEmailConsent: true,
                    reminderEmailConsentAt: true,
                    notificationPreferences: true,
                  },
                },
              },
            });
            const prefs = current?.user.notificationPreferences as {
              tripReminders?: boolean;
              emailChannel?: boolean;
              unsubscribed?: boolean;
            } | null;
            return Boolean(
              current?.status === ReminderStatus.SCHEDULED &&
              current.user.reminderEmailConsent &&
              current.user.reminderEmailConsentAt &&
              prefs?.tripReminders &&
              prefs.emailChannel &&
              !prefs.unsubscribed,
            );
          },
          markReminderDelivered: async (reminderId, receipt) => {
            await prisma.reminder.updateMany({
              where: {
                id: reminderId,
                status: ReminderStatus.SCHEDULED,
                deliveryStatus: "QUEUED",
              },
              data: {
                deliveryStatus: "ACCEPTED",
                acceptedAt: new Date(receipt.acceptedAt),
                emailProviderMessageId: receipt.messageId,
                deliveryFailureCode: null,
              },
            });
          },
          markReminderFailed: async (reminderId, code, cancelled) => {
            await prisma.reminder.updateMany({
              where: {
                id: reminderId,
                deliveryStatus: { in: ["PENDING", "QUEUED"] },
              },
              data: {
                deliveryStatus: cancelled ? "CANCELLED" : "FAILED",
                deliveryFailureCode: code.slice(0, 120),
              },
            });
          },
          markJobCompleted: async (jobId, receipt) => {
            await prisma.backgroundJob.updateMany({
              where: { id: jobId, status: BackgroundJobStatus.RUNNING },
              data: {
                status: BackgroundJobStatus.COMPLETED,
                payload: Prisma.JsonNull,
                result: receipt as unknown as Prisma.InputJsonValue,
                currentStage: "completed",
                progressPercent: 100,
                completedAt: new Date(),
              },
            });
          },
          failJobPermanently,
          resetJobForRetry,
        },
      ),
    );
  },
);

export const travelPulsePreparationFunction = inngest.createFunction(
  {
    id: "travel-pulse-preparation",
    name: "Travel Pulse job placeholder",
    retries: 0,
    triggers: [{ event: JOB_REQUESTED_EVENT }],
  },
  async ({ event }) => {
    const parsed = jobEventSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.type !== "TRAVEL_PULSE_GENERATION")
      return { status: "not-applicable" };
    const job = await prisma.backgroundJob.findUnique({
      where: { id: parsed.data.jobId },
      select: { payload: true },
    });
    if (!travelPulseJobPayloadSchema.safeParse(job?.payload).success)
      await failJobPermanently(parsed.data.jobId, "INVALID_JOB_PAYLOAD");
    await prisma.backgroundJob.updateMany({
      where: { id: parsed.data.jobId, status: BackgroundJobStatus.QUEUED },
      data: {
        status: BackgroundJobStatus.FAILED,
        payload: Prisma.JsonNull,
        currentStage: "failed",
        failureCode: "TRAVEL_PULSE_NOT_IMPLEMENTED",
        completedAt: new Date(),
      },
    });
    throw new PermanentJobError(
      "TRAVEL_PULSE_NOT_IMPLEMENTED",
      "Travel Pulse behavior is outside this phase",
    );
  },
);

export const providerRefreshFunction = inngest.createFunction(
  {
    id: "provider-refresh",
    name: "Refresh permitted provider data",
    retries: 2,
    timeouts: { finish: "90s" },
    triggers: [{ event: JOB_REQUESTED_EVENT }],
    onFailure: async ({ event }) => {
      const parsed = jobEventSchema.safeParse(event.data.event?.data);
      if (parsed.success)
        await failJobPermanently(parsed.data.jobId, "PROVIDER_REFRESH_FAILED");
    },
  },
  async ({ event, step, attempt }) => {
    const parsed = jobEventSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.type !== "PROVIDER_REFRESH")
      return { status: "not-applicable" };
    const job = await step.run(
      `claim-provider-refresh-${attempt}`,
      async () => {
        const current = await prisma.backgroundJob.findUnique({
          where: { id: parsed.data.jobId },
        });
        if (
          !current ||
          (current.status !== BackgroundJobStatus.QUEUED &&
            current.status !== BackgroundJobStatus.RETRYING)
        )
          return null;
        const payload = providerRefreshJobPayloadSchema.safeParse(
          current.payload,
        );
        if (!payload.success) {
          await failJobPermanently(current.id, "INVALID_JOB_PAYLOAD");
          throw new PermanentJobError(
            "INVALID_JOB_PAYLOAD",
            "Provider refresh request is invalid",
          );
        }
        const claimed = await prisma.backgroundJob.updateMany({
          where: {
            id: current.id,
            status: current.status,
            attempt: { lt: current.maxAttempts },
          },
          data: {
            status: BackgroundJobStatus.RUNNING,
            attempt: { increment: 1 },
            startedAt: new Date(),
            currentStage: "refreshing_weather",
            failureCode: null,
          },
        });
        return claimed.count ? { id: current.id, payload: payload.data } : null;
      },
    );
    if (!job) return { status: "already-claimed-or-terminal" };
    let result;
    try {
      result = await step.run("fetch-weather-provider-data", async () => {
        const { readFile } = await import("node:fs/promises");
        const path = await import("node:path");
        const { travelDestinationSchema } =
          await import("@/lib/domain/travel-data-schemas");
        const destinationPath = path.join(
          process.cwd(),
          "data",
          "destinations",
          job.payload.destinationId,
          "destination.json",
        );
        const destinationResult = travelDestinationSchema.safeParse(
          JSON.parse(await readFile(destinationPath, "utf8")),
        );
        if (!destinationResult.success) {
          await failJobPermanently(job.id, "DESTINATION_RECORD_INVALID");
          throw new PermanentJobError(
            "DESTINATION_RECORD_INVALID",
            "Destination provider data is invalid",
          );
        }
        const destination = destinationResult.data;
        if (!destination.coordinates) {
          await failJobPermanently(
            job.id,
            "DESTINATION_COORDINATES_UNAVAILABLE",
          );
          throw new PermanentJobError(
            "DESTINATION_COORDINATES_UNAVAILABLE",
            "Destination coordinates are unavailable",
          );
        }
        const { getTravelProviderAdapters } =
          await import("@/lib/travel-data/adapters");
        const response = await getTravelProviderAdapters().weather.getWeather({
          coordinates: destination.coordinates,
          timeZone: destination.timeZone ?? undefined,
          forecastDays: 3,
        });
        if (!response.items || response.source.status === "UNAVAILABLE")
          throw new Error("WEATHER_PROVIDER_UNAVAILABLE");
        return {
          destinationId: destination.id,
          fetchedAt: response.source.retrievedAt,
          observation: response.items,
          source: response.source,
        };
      });
    } catch (error) {
      if (error instanceof PermanentJobError) {
        await failJobPermanently(job.id, error.code);
        return { status: "failed", code: error.code };
      }
      if (attempt < 2)
        await resetJobForRetry(job.id, "PROVIDER_REFRESH_FAILED");
      else await failJobPermanently(job.id, "PROVIDER_REFRESH_FAILED");
      throw error;
    }
    await step.run("complete-provider-refresh", async () => {
      await prisma.backgroundJob.updateMany({
        where: {
          id: job.id,
          status: BackgroundJobStatus.RUNNING,
          cancelRequestedAt: null,
        },
        data: {
          status: BackgroundJobStatus.COMPLETED,
          payload: Prisma.JsonNull,
          result: result as Prisma.InputJsonValue,
          currentStage: "completed",
          progressPercent: 100,
          completedAt: new Date(),
          retryAt: null,
        },
      });
    });
    return { status: "completed", jobId: job.id };
  },
);

export const backgroundJobFunctions = [
  itineraryGenerationFunction,
  destinationIngestionFunction,
  reminderDeliveryFunction,
  travelPulsePreparationFunction,
  providerRefreshFunction,
  jobCancellationFunction,
  backgroundJobMaintenanceFunction,
];
