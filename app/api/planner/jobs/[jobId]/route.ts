import { auth } from "@clerk/nextjs/server";
import { apiError, apiOk, serverError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { cancelOwnedJob, getOwnedJob } from "@/lib/jobs/repository";
import { sendJobCancelled } from "@/lib/jobs/inngest";
import { enforceRateLimit } from "@/lib/rate-limit";
import { APP_CONFIG } from "@/lib/config";
import { withRequestMetrics } from "@/lib/observability/request-metrics";
import "server-only";

type RouteContext = { params: Promise<{ jobId: string }> };

async function getOwner() {
  const identity = await auth();
  if (!identity.userId) return null;
  return prisma.user.findUnique({
    where: { clerkUserId: identity.userId },
    select: { id: true },
  });
}

async function handleGet(request: Request, context: RouteContext) {
  try {
    const owner = await getOwner();
    if (!owner)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      ...APP_CONFIG.rateLimits.tripRead,
      userId: owner.id,
    });
    if (denied) return denied;
    const { jobId } = await context.params;
    const job = await getOwnedJob(owner.id, jobId);
    if (!job) return apiError("Job not found", 404, "NOT_FOUND");
    return apiOk({
      jobId: job.id,
      type: job.type,
      status: job.status,
      currentStage: job.currentStage,
      progressPercent: job.progressPercent,
      attempt: job.attempt,
      maxAttempts: job.maxAttempts,
      retryAt: job.retryAt,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      cancelledAt: job.cancelledAt,
      failureCode: job.failureCode,
      result: job.result,
      createdAt: job.createdAt,
    });
  } catch (error) {
    return serverError(error, "planner_job_status");
  }
}

async function handleDelete(request: Request, context: RouteContext) {
  try {
    const owner = await getOwner();
    if (!owner)
      return apiError("Authentication is required", 401, "UNAUTHORIZED");
    const denied = await enforceRateLimit(request, {
      ...APP_CONFIG.rateLimits.tripWrite,
      userId: owner.id,
    });
    if (denied) return denied;
    const { jobId } = await context.params;
    const job = await cancelOwnedJob(owner.id, jobId);
    if (!job) return apiError("Job not found", 404, "NOT_FOUND");
    if (job.status === "RUNNING")
      await sendJobCancelled({ jobId: job.id, type: job.type }).catch(
        () => undefined,
      );
    return apiOk({ jobId: job.id, status: job.status });
  } catch (error) {
    return serverError(error, "planner_job_cancel");
  }
}

export function GET(request: Request, context: RouteContext) {
  return withRequestMetrics(request, "GET /api/planner/jobs/[jobId]", () =>
    handleGet(request, context),
  );
}

export function DELETE(request: Request, context: RouteContext) {
  return withRequestMetrics(request, "DELETE /api/planner/jobs/[jobId]", () =>
    handleDelete(request, context),
  );
}
