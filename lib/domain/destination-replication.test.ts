import { describe, expect, it } from "vitest";
import destinations from "../../data/catalogs/destinations.json";
import jaipurManifest from "../../data/destinations/jaipur-in/manifest.json";
import varanasiManifest from "../../data/destinations/varanasi-india/manifest.json";
import {
  travelDestinationCatalogSchema,
  travelDestinationManifestSchema,
} from "./travel-data-schemas";
import { getDestinationReadinessLevels } from "./destination-readiness-levels";
import { curatedKnowledgeDocuments } from "../rag/curated-corpus";

const catalog = travelDestinationCatalogSchema.parse(destinations);
const cases = [
  {
    id: "jaipur-in",
    manifest: travelDestinationManifestSchema.parse(jaipurManifest),
  },
  {
    id: "varanasi-india",
    manifest: travelDestinationManifestSchema.parse(varanasiManifest),
  },
] as const;

describe("universal destination replication contract", () => {
  it.each(cases)(
    "evaluates $id through shared readiness rules",
    ({ id, manifest }) => {
      const ragDocuments = curatedKnowledgeDocuments.filter(
        (document) => document.destinationId === id,
      );
      const catalogEntry = catalog.destinations.find((item) => item.id === id);
      expect(catalogEntry).toBeDefined();

      const levels = getDestinationReadinessLevels({
        readiness: manifest.readiness,
        hasAnyRecords: manifest.recordCounts.places > 0,
        hasRagDocuments: ragDocuments.length > 0,
        hasValidatedManifest: true,
        hasProductionValidation: false,
        hasMapReadyCoordinates: ragDocuments.some(
          (document) =>
            document.factTypes.includes("place_coordinates") &&
            Number.isFinite(document.latitude) &&
            Number.isFinite(document.longitude),
        ),
      });

      expect(levels).toContain("DISCOVERABLE");
      expect(levels).not.toContain("PLANNER_READY");
      expect(manifest.readiness.planner).toBe("not_ready");
      expect(
        ragDocuments.every((document) => document.destinationId === id),
      ).toBe(true);
    },
  );

  it("does not promote a destination without an admissible RAG corpus", () => {
    const destination = catalog.destinations.find(
      ({ id }) => id === "varanasi-india",
    );
    expect(destination).toBeDefined();
    expect(
      curatedKnowledgeDocuments.some(
        (document) => document.destinationId === "varanasi-india",
      ),
    ).toBe(false);
  });

  it("requires a passing controlled production pipeline before PRODUCTION_READY", () => {
    const readiness = {
      identity: "pass",
      coordinates: "pass",
      attractions: "pass",
      accommodation: "pass",
      restaurants: "pass",
      experiences: "pass",
      events: "pass",
      sources: "pass",
      images: "pass",
      rag: "pass",
      planner: "planner_ready",
    } as const;
    const base = {
      readiness,
      hasAnyRecords: true,
      hasRagDocuments: true,
      hasMapReadyCoordinates: true,
      hasValidatedManifest: true,
    };
    expect(
      getDestinationReadinessLevels({
        ...base,
        hasProductionValidation: false,
      }),
    ).not.toContain("PRODUCTION_READY");
    expect(
      getDestinationReadinessLevels({ ...base, hasProductionValidation: true }),
    ).toContain("PRODUCTION_READY");
  });
});
