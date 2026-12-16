import "server-only";
import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db";
import { jobEventSchema } from "./contracts";
import { sendJobRequested } from "./inngest";

type ClaimedOutbox = {
  id: string;
  jobId: string;
  eventName: string;
  payload: unknown;
  attemptCount: number;
};

async function claimPendingOutbox(
  limit: number,
  jobId?: string,
): Promise<ClaimedOutbox[]> {
  return prisma.$transaction((tx) =>
    tx.$queryRaw<ClaimedOutbox[]>(Prisma.sql`
      WITH eligible AS (
        SELECT "id"
        FROM "job_outbox"
        WHERE "status" = 'PENDING'::"JobOutboxStatus"
          AND (${jobId ?? null}::uuid IS NULL OR "jobId" = ${jobId ?? null}::uuid)
          AND "nextAttemptAt" <= NOW()
          AND ("leaseUntil" IS NULL OR "leaseUntil" <= NOW())
        ORDER BY "createdAt", "id"
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      UPDATE "job_outbox" AS o
      SET "leaseUntil" = NOW() + INTERVAL '60 seconds',
          "attemptCount" = o."attemptCount" + 1
      FROM eligible
      WHERE o."id" = eligible."id"
      RETURNING o."id", o."jobId", o."eventName", o."payload", o."attemptCount"
    `),
  );
}

async function deliverClaimed(record: ClaimedOutbox) {
  try {
    const event = jobEventSchema.parse(record.payload);
    await sendJobRequested(event, record.id);
    await prisma.jobOutbox.updateMany({
      where: { id: record.id, status: "PENDING" },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
        leaseUntil: null,
        lastErrorCode: null,
      },
    });
    return true;
  } catch {
    const delayMs = Math.min(
      60 * 60_000,
      1_000 * 2 ** Math.min(10, record.attemptCount - 1),
    );
    await prisma.jobOutbox.updateMany({
      where: { id: record.id, status: "PENDING" },
      data: {
        leaseUntil: null,
        nextAttemptAt: new Date(Date.now() + delayMs),
        lastErrorCode: "INNGEST_EVENT_SEND_FAILED",
      },
    });
    return false;
  }
}

export async function publishOutboxForJob(jobId: string) {
  const records = await claimPendingOutbox(1, jobId);
  const record = records[0];
  if (!record) return false;
  return deliverClaimed(record);
}

export async function relayPendingOutbox(limit = 20) {
  const records = await claimPendingOutbox(Math.max(1, Math.min(limit, 100)));
  const results = await Promise.all(records.map(deliverClaimed));
  return {
    claimed: records.length,
    published: results.filter(Boolean).length,
    deferred: results.filter((value) => !value).length,
  };
}
