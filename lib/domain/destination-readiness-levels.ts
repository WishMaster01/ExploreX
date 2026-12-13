import type { DestinationReadiness } from "./travel-data-schemas";

export const DESTINATION_READINESS_LEVELS = [
  "DISCOVERABLE",
  "PARTIAL",
  "RAG_READY",
  "PLANNER_READY",
  "MAP_READY",
  "PRODUCTION_READY",
] as const;

export type DestinationReadinessLevel =
  (typeof DESTINATION_READINESS_LEVELS)[number];

export function getDestinationReadinessLevels(input: {
  readiness: DestinationReadiness;
  hasAnyRecords: boolean;
  hasRagDocuments: boolean;
  hasMapReadyCoordinates: boolean;
  hasValidatedManifest: boolean;
  hasProductionValidation: boolean;
}): DestinationReadinessLevel[] {
  const levels: DestinationReadinessLevel[] = [];
  const { readiness } = input;
  if (readiness.identity === "pass") levels.push("DISCOVERABLE");
  if (input.hasAnyRecords) levels.push("PARTIAL");
  const ragReady =
    input.hasValidatedManifest &&
    readiness.rag === "pass" &&
    input.hasRagDocuments;
  if (ragReady) levels.push("RAG_READY");
  const plannerReady = readiness.planner === "planner_ready" && ragReady;
  if (plannerReady) levels.push("PLANNER_READY");
  const mapReady = plannerReady && input.hasMapReadyCoordinates;
  if (mapReady) levels.push("MAP_READY");
  if (
    input.hasProductionValidation &&
    mapReady &&
    readiness.coordinates === "pass" &&
    readiness.attractions === "pass" &&
    readiness.accommodation === "pass" &&
    readiness.sources === "pass" &&
    readiness.restaurants === "pass" &&
    readiness.experiences === "pass" &&
    readiness.events === "pass" &&
    readiness.images === "pass"
  ) {
    levels.push("PRODUCTION_READY");
  }
  return levels;
}
