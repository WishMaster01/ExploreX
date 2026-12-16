import { describe, expect, it } from "vitest";
import {
  classifyJobError,
  createItineraryJobSchema,
  itineraryJobPayloadSchema,
  jobEventSchema,
  PermanentJobError,
  JobExecutionTimeoutError,
  TransientJobError,
} from "./contracts";

const validRequest = {
  schemaVersion: "1.0",
  messages: [{ role: "user", content: "Plan a two day Jaipur trip." }],
};

describe("background job contracts", () => {
  it("accepts validated itinerary payload and event contracts", () => {
    expect(itineraryJobPayloadSchema.parse(validRequest)).toEqual(validRequest);
    expect(
      createItineraryJobSchema.parse({
        type: "ITINERARY_GENERATION",
        payload: validRequest,
      }).type,
    ).toBe("ITINERARY_GENERATION");
    expect(
      jobEventSchema.parse({
        jobId: "00000000-0000-4000-8000-000000000001",
        type: "ITINERARY_GENERATION",
      }),
    ).toBeDefined();
  });

  it("rejects malformed payloads and unknown job types", () => {
    expect(itineraryJobPayloadSchema.safeParse({ messages: [] }).success).toBe(
      false,
    );
    expect(
      createItineraryJobSchema.safeParse({
        type: "ADMIN",
        payload: validRequest,
      }).success,
    ).toBe(false);
    expect(
      jobEventSchema.safeParse({ jobId: "bad", type: "ITINERARY_GENERATION" })
        .success,
    ).toBe(false);
  });

  it("distinguishes permanent and transient failures", () => {
    expect(
      classifyJobError(new PermanentJobError("INVALID", "bad input")),
    ).toEqual({ retryable: false, code: "INVALID" });
    expect(
      classifyJobError(new TransientJobError("PROVIDER_TIMEOUT", "retry")),
    ).toEqual({ retryable: true, code: "PROVIDER_TIMEOUT" });
    expect(classifyJobError(new JobExecutionTimeoutError())).toEqual({
      retryable: true,
      code: "JOB_TIMEOUT",
    });
    expect(classifyJobError(new Error("network reset")).retryable).toBe(true);
  });
});
