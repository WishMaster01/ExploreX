import { z } from "zod";
import { NonRetriableError } from "inngest";
import { agentPlannerRequestSchema } from "@/lib/agent-planner/schemas";

export const backgroundJobTypeSchema = z.enum([
  "ITINERARY_GENERATION",
  "DESTINATION_INGESTION",
  "REMINDER_DELIVERY",
  "TRAVEL_PULSE_GENERATION",
  "PROVIDER_REFRESH",
]);

export const backgroundJobStatusSchema = z.enum([
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "RETRYING",
  "CANCELLED",
]);

export const itineraryJobPayloadSchema = agentPlannerRequestSchema;
export const destinationIngestionJobPayloadSchema = z
  .object({ destinationId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) })
  .strict();
export const reminderDeliveryJobPayloadSchema = z
  .object({ reminderId: z.string().trim().min(1).max(200) })
  .strict();
export const travelPulseJobPayloadSchema = z
  .object({ windowStart: z.string().datetime().optional() })
  .strict();
export const providerRefreshJobPayloadSchema = z
  .object({
    provider: z.enum(["weather"]),
    destinationId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  })
  .strict();

export const jobEventSchema = z
  .object({
    jobId: z.string().uuid(),
    type: backgroundJobTypeSchema,
  })
  .strict();
export const cancelJobEventSchema = jobEventSchema.extend({}).strict();

export const createItineraryJobSchema = z
  .object({
    type: z.literal("ITINERARY_GENERATION"),
    payload: itineraryJobPayloadSchema,
  })
  .strict();

export type BackgroundJobType = z.infer<typeof backgroundJobTypeSchema>;
export type BackgroundJobStatus = z.infer<typeof backgroundJobStatusSchema>;
export type ItineraryJobPayload = z.infer<typeof itineraryJobPayloadSchema>;
export type JobEvent = z.infer<typeof jobEventSchema>;

export const JOB_POLICIES: Record<
  BackgroundJobType,
  { retries: number; timeoutMs: number; concurrency: number }
> = {
  ITINERARY_GENERATION: {
    retries: 2,
    timeoutMs: 120_000,
    concurrency: 2,
  },
  DESTINATION_INGESTION: {
    retries: 2,
    timeoutMs: 300_000,
    concurrency: 1,
  },
  REMINDER_DELIVERY: {
    retries: 5,
    timeoutMs: 30_000,
    concurrency: 5,
  },
  TRAVEL_PULSE_GENERATION: {
    retries: 2,
    timeoutMs: 120_000,
    concurrency: 1,
  },
  PROVIDER_REFRESH: {
    retries: 3,
    timeoutMs: 60_000,
    concurrency: 2,
  },
};

export class PermanentJobError extends NonRetriableError {
  readonly retryable = false;
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PermanentJobError";
  }
}

export class TransientJobError extends Error {
  readonly retryable = true;
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TransientJobError";
  }
}

export class JobExecutionTimeoutError extends TransientJobError {
  constructor() {
    super("JOB_TIMEOUT", "Background job exceeded its execution time limit");
    this.name = "JobExecutionTimeoutError";
  }
}

export function classifyJobError(error: unknown) {
  if (error instanceof PermanentJobError)
    return { retryable: false, code: error.code };
  if (error instanceof TransientJobError)
    return { retryable: true, code: error.code };
  return { retryable: true, code: "UNEXPECTED_JOB_ERROR" };
}
