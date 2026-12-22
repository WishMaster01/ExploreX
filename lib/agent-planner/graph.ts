import "server-only";
import { randomUUID } from "node:crypto";
import { END, START, StateGraph } from "@langchain/langgraph";
import { getServerEnvironment } from "@/lib/env";
import { retrieveKnowledge } from "@/lib/rag/retrieve";
import { prisma } from "@/lib/db";
import { serverLogger } from "@/lib/observability/server-logger";
import { toPlannerDiscoveryEvidence } from "@/lib/community/planner-candidates";
import { loadPlannerPersonalization } from "@/lib/personalization/profile";
import { createAgentModelProvider } from "./model-provider";
import { getTravelProviderAdapters } from "@/lib/travel-data/adapters";
import { createPlannerNodes, type AgentPlannerDependencies } from "./nodes";
import { agentPlannerState, type AgentPlannerState } from "./state";
import {
  AGENT_PLANNER_SCHEMA_VERSION,
  AGENT_PLANNER_WORKFLOW_VERSION,
  agentPlannerRequestSchema,
  agentPlannerResponseSchema,
  type AgentPlannerRequest,
  type AgentPlannerResponse,
} from "./schemas";

export class AgentRunPersistenceError extends Error {
  constructor() {
    super("Agent run persistence is unavailable");
    this.name = "AgentRunPersistenceError";
  }
}

function buildGraph(dependencies: AgentPlannerDependencies) {
  const nodes = createPlannerNodes(dependencies);
  const decideFailure = (state: AgentPlannerState, next: string) => {
    if (!state.failureCode) return next;
    if (
      state.failureCode === "invalid_model_output" &&
      state.trace.at(-1) === "candidate_generation" &&
      state.candidateAttempt < 2
    )
      return "candidateGeneration";
    return "finalResponse";
  };
  return new StateGraph(agentPlannerState)
    .addNode("requestValidation", nodes.requestValidation)
    .addNode("preferenceExtraction", nodes.preferenceExtraction)
    .addNode("evidenceRetrieval", nodes.evidenceRetrieval)
    .addNode("candidateGeneration", nodes.candidateGeneration)
    .addNode("initialPlan", nodes.initialPlan)
    .addNode("optimization", nodes.optimization)
    .addNode("constraintValidation", nodes.constraintValidation)
    .addNode("explanation", nodes.explanation)
    .addNode("finalResponse", nodes.finalResponse)
    .addEdge(START, "requestValidation")
    .addConditionalEdges("requestValidation", (state) =>
      decideFailure(state as AgentPlannerState, "preferenceExtraction"),
    )
    .addConditionalEdges("preferenceExtraction", (state) =>
      decideFailure(state as AgentPlannerState, "evidenceRetrieval"),
    )
    .addConditionalEdges("evidenceRetrieval", (state) =>
      decideFailure(state as AgentPlannerState, "candidateGeneration"),
    )
    .addConditionalEdges("candidateGeneration", (state) =>
      decideFailure(state as AgentPlannerState, "initialPlan"),
    )
    .addConditionalEdges("initialPlan", (state) =>
      decideFailure(state as AgentPlannerState, "optimization"),
    )
    .addConditionalEdges("optimization", (state) =>
      decideFailure(state as AgentPlannerState, "constraintValidation"),
    )
    .addConditionalEdges("constraintValidation", (state) =>
      decideFailure(state as AgentPlannerState, "explanation"),
    )
    .addEdge("explanation", "finalResponse")
    .addEdge("finalResponse", END)
    .compile();
}

export async function executeAgentPlannerGraph(input: {
  request: AgentPlannerRequest;
  runId: string;
  ownerId: string | null;
  startedAtMs?: number;
  dependencies: AgentPlannerDependencies;
}): Promise<AgentPlannerResponse> {
  const request = agentPlannerRequestSchema.parse(input.request);
  const startedAtMs = input.startedAtMs ?? Date.now();
  const graph = buildGraph(input.dependencies);
  const safeSteps = Math.max(
    10,
    Math.min(12, input.dependencies.maxGraphSteps),
  );
  const initial = {
    stateVersion: 1,
    request,
    runId: input.runId,
    ownerId: input.ownerId,
    startedAtMs,
    stepCount: 0,
    trace: [],
    taskAttempts: {},
    failureCode: null,
    preferences: undefined,
    evidence: [],
    missingEvidence: [],
    missingFactTypes: [],
    weather: null,
    candidateAttempt: 0,
    candidate: undefined,
    plan: undefined,
    validation: { passed: false, errors: [], warnings: [] },
    warnings: [],
    modelCalls: [],
    response: undefined,
  };
  const result = await graph.invoke(initial, {
    recursionLimit: safeSteps + 2,
    signal: input.dependencies.signal,
  } as never);
  return agentPlannerResponseSchema.parse(result.response);
}

/** Stateless request/response graph. No checkpoint is configured because there is no pause or resume step. */
export async function runAgentTripPlanner(
  input: unknown,
  clerkUserId: string,
  options: {
    runId?: string;
    taskAttemptOffset?: number;
    signal?: AbortSignal;
    onProgress?: (taskName: string, completed: number) => Promise<void>;
  } = {},
): Promise<AgentPlannerResponse> {
  const request = agentPlannerRequestSchema.parse(input);
  const environment = getServerEnvironment();
  const runId = options.runId ?? randomUUID();
  const startedAtMs = Date.now();
  let localUser: { id: string } | null;
  try {
    localUser = await prisma.user.findUnique({
      where: { clerkUserId },
      select: { id: true },
    });
  } catch {
    throw new AgentRunPersistenceError();
  }
  const configuredProvider = environment.AI_AGENT_PROVIDER;
  const configuredModel =
    environment.AI_AGENT_MODEL ??
    (configuredProvider === "gemini"
      ? "gemini-2.5-flash"
      : "openai/gpt-4.1-mini");
  try {
    await prisma.agentRun.upsert({
      where: { id: runId },
      create: {
        id: runId,
        requestId: runId,
        schemaVersion: AGENT_PLANNER_SCHEMA_VERSION,
        workflowVersion: AGENT_PLANNER_WORKFLOW_VERSION,
        promptVersion: "india-trip-agent-v1",
        status: "running",
        provider: configuredProvider,
        model: configuredModel,
        userId: localUser?.id ?? null,
      },
      update: {
        status: "running",
        provider: configuredProvider,
        model: configuredModel,
        userId: localUser?.id ?? null,
        finishedAt: null,
        failureCode: null,
        trace: [],
      },
    });
  } catch {
    throw new AgentRunPersistenceError();
  }

  const controller = new AbortController();
  const propagateAbort = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  else
    options.signal?.addEventListener("abort", propagateAbort, { once: true });
  const deadlineTimer = setTimeout(
    () => controller.abort(),
    environment.AI_AGENT_EXECUTION_BUDGET_MS,
  );
  const timeout = new Promise<never>((_, reject) => {
    const onAbort = () => reject(new Error("AGENT_CANCELLED"));
    controller.signal.addEventListener("abort", onAbort, { once: true });
  });
  const taskAttempts = new Map<string, number>();
  const personalizationCache = new Map<
    string,
    ReturnType<typeof loadPlannerPersonalization>
  >();
  const taskNames = [
    "request_validation",
    "preference_extraction",
    "evidence_retrieval",
    "candidate_generation",
    "initial_plan",
    "optimization",
    "constraint_validation",
    "explanation",
    "final_response",
  ];
  const travelProviders = getTravelProviderAdapters();
  const dependencies: AgentPlannerDependencies = {
    model: createAgentModelProvider(),
    getPersonalization: (ownerId) => {
      let current = personalizationCache.get(ownerId);
      if (!current) {
        current = loadPlannerPersonalization(ownerId);
        personalizationCache.set(ownerId, current);
      }
      return current;
    },
    routing: travelProviders.routing,
    weather: travelProviders.weather,
    retrieve: async (retrievalInput, ownerId, signal) => {
      if (signal.aborted) throw new Error("AGENT_CANCELLED");
      const started = performance.now();
      const result = await retrieveKnowledge(retrievalInput, ownerId, signal);
      serverLogger.info("planner.phase.measurement", {
        phase: "rag_retrieval_total",
        latencyMs: Math.max(0, Math.round(performance.now() - started)),
        resultCount: result.evidence.length,
      });
      return result.evidence;
    },
    retrieveCommunity: async (destinationId, _interests) => {
      const discoveries = await prisma.communityDiscovery.findMany({
        where: {
          destinationId,
          moderationStatus: "APPROVED",
          sensitiveLocation: false,
          sourceCorroborated: true,
          moderatedAt: { not: null },
          sourceUrl: { not: null },
          latitude: { not: null },
          longitude: { not: null },
          locationLabel: { not: null },
        },
        take: 30,
        orderBy: { moderatedAt: "desc" },
        include: { signals: { select: { type: true } } },
      });
      return discoveries
        .map((item) =>
          toPlannerDiscoveryEvidence({
            ...item,
            recommendationCount: item.signals.filter(
              (signal) => signal.type === "RECOMMENDATION",
            ).length,
            visitReportedCount: item.signals.filter(
              (signal) => signal.type === "VISIT_REPORTED",
            ).length,
          }),
        )
        .filter((item) => item !== null);
    },
    maxGraphSteps: environment.AI_AGENT_MAX_GRAPH_STEPS,
    signal: controller.signal,
    recordTask: async (task) => {
      const attempt = (taskAttempts.get(task.taskName) ?? 0) + 1;
      taskAttempts.set(task.taskName, attempt);
      const persistedAttempt =
        Math.max(0, options.taskAttemptOffset ?? 0) + attempt;
      const dbStarted = performance.now();
      await prisma.agentTask.upsert({
        where: {
          runId_taskName_attempt: {
            runId: task.runId,
            taskName: task.taskName,
            attempt: persistedAttempt,
          },
        },
        create: {
          runId: task.runId,
          taskName: task.taskName,
          attempt: persistedAttempt,
          status: task.status,
          startedAt: new Date(Date.now() - task.latencyMs),
          finishedAt: new Date(),
          latencyMs: task.latencyMs,
          failureCode: task.failureCode,
          retryCount: task.metrics?.retries ?? 0,
          inputTokens: task.metrics?.inputTokens,
          outputTokens: task.metrics?.outputTokens,
          estimatedCostUsd: task.metrics?.estimatedCostUsd,
        },
        update: {
          status: task.status,
          finishedAt: new Date(),
          latencyMs: task.latencyMs,
          failureCode: task.failureCode,
        },
      });
      const taskIndex = taskNames.indexOf(task.taskName) + 1;
      if (taskIndex > 0) await options.onProgress?.(task.taskName, taskIndex);
      serverLogger.info("planner.phase.measurement", {
        runId: task.runId,
        phase: "database_agent_task_write",
        latencyMs: Math.max(0, Math.round(performance.now() - dbStarted)),
      });
    },
  };

  try {
    const response = await Promise.race([
      executeAgentPlannerGraph({
        request,
        runId,
        ownerId: localUser?.id ?? null,
        startedAtMs,
        dependencies,
      }),
      timeout,
    ]);
    const status = response.status === "ready" ? "completed" : response.status;
    await prisma.agentRun.update({
      where: { id: runId },
      data: {
        status,
        finishedAt: new Date(),
        latencyMs: response.execution.latencyMs,
        retryCount: response.execution.retryCount,
        inputTokens: response.execution.inputTokens,
        outputTokens: response.execution.outputTokens,
        estimatedCostUsd: response.execution.estimatedCostUsd,
        failureCode:
          response.status === "ready" ? null : response.status.toUpperCase(),
        trace: response.execution.path,
        provider: response.execution.provider ?? configuredProvider,
        model: response.execution.model ?? configuredModel,
      },
    });
    return response;
  } catch (error) {
    const timedOut =
      controller.signal.aborted ||
      (error instanceof Error && error.message === "AGENT_CANCELLED");
    const failureCode = timedOut ? "EXECUTION_LIMIT" : "AGENT_RUN_FAILED";
    await prisma.agentRun
      .update({
        where: { id: runId },
        data: {
          status: timedOut ? "execution_limit" : "provider_unavailable",
          finishedAt: new Date(),
          latencyMs: Math.max(0, Date.now() - startedAtMs),
          failureCode,
        },
      })
      .catch(() => undefined);
    return agentPlannerResponseSchema.parse({
      schemaVersion: AGENT_PLANNER_SCHEMA_VERSION,
      status: timedOut ? "execution_limit" : "provider_unavailable",
      runId,
      evidence: [],
      warnings: [],
      missingEvidence: [],
      missingFactTypes: [],
      weather: null,
      evidenceFailure: null,
      validation: { passed: false, errors: [], warnings: [] },
      estimates: null,
      execution: {
        workflowVersion: AGENT_PLANNER_WORKFLOW_VERSION,
        promptVersion: "india-trip-agent-v1",
        path: [],
        provider: configuredProvider,
        model: configuredModel,
        latencyMs: Math.max(0, Date.now() - startedAtMs),
        retryCount: 0,
        inputTokens: null,
        outputTokens: null,
        estimatedCostUsd: null,
        graphSteps: 0,
      },
    });
  } finally {
    clearTimeout(deadlineTimer);
    options.signal?.removeEventListener("abort", propagateAbort);
    if (!controller.signal.aborted) controller.abort();
  }
}

export type { AgentPlannerRequest };
