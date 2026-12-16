import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  enqueue: vi.fn(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  updateMany: vi.fn(),
  transaction: vi.fn(),
  create: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    backgroundJob: {
      findUnique: mocks.findUnique,
      findFirst: mocks.findFirst,
      updateMany: mocks.updateMany,
      findMany: mocks.findMany,
    },
    $transaction: mocks.transaction,
  },
}));

import {
  cancelOwnedJob,
  enqueueItineraryJob,
  getOwnedJob,
  JobIdempotencyConflictError,
  recordJobFailure,
  recoverAbandonedJobs,
  resetJobForRetry,
} from "./repository";

describe("background job persistence policies", () => {
  it("returns the existing job for an identical idempotency key and payload", async () => {
    const existing = { id: "job-a", payload: { schemaVersion: "1.0" } };
    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        backgroundJob: { findUnique: vi.fn().mockResolvedValue(existing) },
      }),
    );
    const result = await enqueueItineraryJob({
      ownerId: "user-a",
      idempotencyKey: "request-1",
      payload: existing.payload,
    });
    expect(result).toEqual({ job: existing, created: false });
  });

  it("rejects idempotency key reuse for a different payload", async () => {
    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        backgroundJob: {
          findUnique: vi
            .fn()
            .mockResolvedValue({
              id: "job-a",
              payload: { schemaVersion: "1.0" },
            }),
        },
      }),
    );
    await expect(
      enqueueItineraryJob({
        ownerId: "user-a",
        idempotencyKey: "request-1",
        payload: { schemaVersion: "1.1" },
      }),
    ).rejects.toBeInstanceOf(JobIdempotencyConflictError);
  });

  it("does not return jobs outside the owner scope", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(getOwnedJob("user-b", "job-a")).resolves.toBeNull();
    expect(mocks.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "job-a", ownerId: "user-b" } }),
    );
  });

  it("marks queued jobs cancelled but requests cancellation for running jobs", async () => {
    mocks.findFirst
      .mockResolvedValueOnce({
        id: "job-a",
        type: "ITINERARY_GENERATION",
        status: "QUEUED",
      })
      .mockResolvedValueOnce({
        id: "job-b",
        type: "ITINERARY_GENERATION",
        status: "RUNNING",
      })
      .mockResolvedValueOnce({
        id: "job-b",
        type: "ITINERARY_GENERATION",
        status: "RUNNING",
      });
    mocks.updateMany.mockResolvedValue({ count: 1 });
    await cancelOwnedJob("user-a", "job-a");
    expect(mocks.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({ status: "CANCELLED" }),
      }),
    );
    await cancelOwnedJob("user-a", "job-b");
    expect(mocks.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({ cancelRequestedAt: expect.any(Date) }),
      }),
    );
  });

  it("transitions transient failures to retrying with bounded backoff and permanent failures to failed", async () => {
    mocks.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      recordJobFailure({
        jobId: "job-a",
        attempt: 1,
        maxAttempts: 3,
        retryable: true,
        failureCode: "PROVIDER_TIMEOUT",
      }),
    ).resolves.toBe(true);
    expect(mocks.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: "job-a", status: "RUNNING" },
        data: expect.objectContaining({
          status: "RETRYING",
          retryAt: expect.any(Date),
          failureCode: "PROVIDER_TIMEOUT",
        }),
      }),
    );
    await expect(
      recordJobFailure({
        jobId: "job-a",
        attempt: 3,
        maxAttempts: 3,
        retryable: true,
        failureCode: "PROVIDER_TIMEOUT",
      }),
    ).resolves.toBe(false);
    expect(mocks.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED", retryAt: null }),
      }),
    );
  });

  it("records a retry transition after an interrupted worker attempt", async () => {
    mocks.updateMany.mockResolvedValue({ count: 1 });
    await resetJobForRetry("job-a", "WORKER_INTERRUPTED");
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "job-a", status: "RUNNING" },
        data: expect.objectContaining({
          status: "RETRYING",
          failureCode: "WORKER_INTERRUPTED",
          retryAt: expect.any(Date),
        }),
      }),
    );
  });

  it("recovers a stale worker by creating one durable retry outbox event", async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: "00000000-0000-4000-8000-000000000001",
        type: "ITINERARY_GENERATION",
        attempt: 1,
        maxAttempts: 3,
        cancelRequestedAt: null,
      },
    ]);
    const txUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const txCreate = vi.fn().mockResolvedValue({});
    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        backgroundJob: { updateMany: txUpdate },
        jobOutbox: { create: txCreate },
      }),
    );
    await expect(recoverAbandonedJobs(1)).resolves.toBe(1);
    expect(txUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "RETRYING",
          failureCode: "WORKER_INTERRUPTED",
        }),
      }),
    );
    expect(txCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ eventName: "explorex/job.recovery.1" }),
      }),
    );
  });
});
