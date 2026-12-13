import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/rag/retrieve", () => ({ retrieveKnowledge: vi.fn() }));
import type { AgentModelProvider } from "./model-provider";
import { executeAgentPlannerGraph } from "./graph";
import type { AgentPlannerDependencies } from "./nodes";
import { sufficientEvidence, testPlan, testPreferences } from "./test-fixtures";

const destinationFixtures = [
  { destinationId: "jaipur-in", name: "Jaipur" },
  { destinationId: "varanasi-india", name: "Varanasi" },
] as const;

function destinationModel(destinationName: string): AgentModelProvider {
  const replaceFixtureName = (value: unknown) =>
    JSON.parse(JSON.stringify(value).replaceAll("Jaipur", destinationName));
  return {
    provider: "openrouter",
    model: "destination-replication-test-fixture",
    async generateStructured<T>({ task }: { task: string }) {
      const value =
        task === "extract_trip_preferences"
          ? { ...testPreferences, destination: destinationName }
          : { trip_plan: replaceFixtureName(testPlan) };
      return {
        value: value as T,
        metrics: {
          provider: "openrouter",
          model: "destination-replication-test-fixture",
          latencyMs: 1,
          inputTokens: 1,
          outputTokens: 1,
          estimatedCostUsd: null,
          retries: 0,
        },
      };
    },
  };
}

describe("shared destination planner fixture path", () => {
  it.each(destinationFixtures)(
    "$destinationId uses the same LangGraph and optimizer with destination-only fixture changes",
    async ({ destinationId, name }) => {
      const evidence = sufficientEvidence.map((item) => ({
        ...item,
        destinationId,
        title: item.title.replaceAll("Jaipur", name),
        content: item.content.replaceAll("Jaipur", name),
      }));
      const dependencies: AgentPlannerDependencies = {
        model: destinationModel(name),
        retrieve: async () => evidence,
        maxGraphSteps: 12,
        signal: new AbortController().signal,
      };
      const response = await executeAgentPlannerGraph({
        request: {
          schemaVersion: "1.0",
          messages: [
            {
              role: "user",
              content: `Plan a one day ${name} trip using deterministic test fixtures.`,
            },
          ],
        },
        runId: randomUUID(),
        ownerId: null,
        dependencies,
      });

      expect(response.status).toBe("ready");
      expect(response.validation.passed).toBe(true);
      expect(response.trip_plan?.destination).toBe(name);
      expect(response.execution.path).toContain("optimization");
      expect(response.execution.path).toContain("constraint_validation");
      expect(
        response.evidence.every((item) => item.destinationId === destinationId),
      ).toBe(true);
      expect(
        response.evidence.every((item) =>
          item.sourceUrl.startsWith("https://"),
        ),
      ).toBe(true);
    },
  );
});
