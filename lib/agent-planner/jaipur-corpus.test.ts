import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { curatedKnowledgeDocuments } from "@/lib/rag/curated-corpus";
import {
  hashKnowledgeContent,
  rankBm25,
  reciprocalRankFusion,
} from "@/lib/rag/core";
import type { KnowledgeEvidence } from "@/lib/rag/retrieve";
import { executeAgentPlannerGraph } from "./graph";
import type { AgentModelProvider } from "./model-provider";
import type { AgentPlannerDependencies } from "./nodes";

vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/rag/retrieve", () => ({ retrieveKnowledge: vi.fn() }));

describe("controlled Jaipur corpus to planner pipeline", () => {
  it("retrieves the checked-in destination corpus and preserves the evidence abstention boundary", async () => {
    const corpus = curatedKnowledgeDocuments
      .filter((document) => document.destinationId === "jaipur-in")
      .map(
        (document, index): KnowledgeEvidence => ({
          id: `${document.sourceId}:${document.sourceDocumentId}`,
          documentId: `${document.sourceId}:${document.sourceDocumentId}`,
          chunkId: `${document.sourceId}:${document.sourceDocumentId}:${index}`,
          sourceDocumentId: document.sourceDocumentId,
          contentHash: hashKnowledgeContent(document.content),
          version: 1,
          title: document.title,
          content: document.content,
          destinationId: document.destinationId ?? null,
          categoryIds: document.categoryIds,
          factTypes: document.factTypes,
          verificationStatus: document.verificationStatus,
          sourceUrl: document.sourceUrl,
          attribution: document.attribution,
          license: document.license,
          storagePolicy: document.storagePolicy,
          lastVerifiedAt: document.lastVerifiedAt ?? null,
          sourceId: document.sourceId,
          sourceName: document.sourceId,
          score: 1 - index / 100,
          retrievalMethods: ["controlled-corpus"] as string[],
          retrievedAt: "2026-12-11T00:00:00.000Z",
          ...(document.latitude !== undefined
            ? { latitude: document.latitude }
            : {}),
          ...(document.longitude !== undefined
            ? { longitude: document.longitude }
            : {}),
        }),
      );
    expect(corpus.length).toBeGreaterThan(0);

    const candidateCalls = vi.fn();
    const model: AgentModelProvider = {
      provider: "openrouter",
      model: "controlled-test-model",
      async generateStructured<T>({ task }: { task: string }) {
        if (task === "extract_trip_preferences") {
          return {
            value: {
              origin: "Delhi",
              destination: "Jaipur",
              group_size: "2 travelers",
              budget: "15000 INR",
              duration: "3 days",
              interests: ["heritage", "food", "photography"],
              requirements: [],
              currency_code: "INR",
            } as T,
            metrics: {
              provider: "openrouter",
              model: "controlled-test-model",
              latencyMs: 0,
              inputTokens: 0,
              outputTokens: 0,
              estimatedCostUsd: 0,
              retries: 0,
            },
          };
        }
        candidateCalls();
        throw new Error(
          "Candidate generation must not run without sufficient evidence",
        );
      },
    };
    const dependencies: AgentPlannerDependencies = {
      model,
      retrieve: async ({ query, destinationId }) => {
        const destinationScoped = corpus.filter(
          (entry) => entry.destinationId === destinationId,
        );
        const keywordRanked = rankBm25(query, destinationScoped).map(
          (entry) => ({
            ...entry,
            retrievalMethods: ["keyword"],
          }),
        );
        return reciprocalRankFusion([[], keywordRanked]).slice(0, 12);
      },
      maxGraphSteps: 12,
      signal: new AbortController().signal,
    };

    const response = await executeAgentPlannerGraph({
      request: {
        schemaVersion: "1.0",
        messages: [
          {
            role: "user",
            content:
              "Plan a 3-day Jaipur trip for two under ₹15,000 focused on heritage, food and photography.",
          },
        ],
      },
      runId: randomUUID(),
      ownerId: null,
      dependencies,
    });

    expect(response.status).toBe("insufficient_evidence");
    expect(response.evidence.length).toBeGreaterThan(0);
    expect(
      response.evidence.every((entry) => entry.destinationId === "jaipur-in"),
    ).toBe(true);
    expect(
      response.evidence.some((entry) =>
        entry.retrievalMethods.includes("keyword"),
      ),
    ).toBe(true);
    expect(response.missingFactTypes.length).toBeGreaterThan(0);
    expect(response.missingFactTypes).toEqual(
      expect.arrayContaining([
        "place_coordinates",
        "place_address",
        "place_opening_hours",
        "accommodation",
        "accommodation_coordinates",
        "accommodation_rating",
        "restaurant",
        "restaurant_price",
        "restaurant_coordinates",
      ]),
    );
    expect(response.trip_plan).toBeUndefined();
    expect(candidateCalls).not.toHaveBeenCalled();
    expect(response.execution.path).toContain("evidence_retrieval");
    expect(response.execution.path).not.toContain("optimization");
  });
});
