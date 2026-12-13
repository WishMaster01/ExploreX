import { readFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  travelDestinationCatalogSchema,
  travelDestinationManifestSchema,
  travelDestinationSchema,
  travelEventSchema,
  travelExperienceSchema,
  travelGuideSchema,
  travelHotelSchema,
  travelImageSchema,
  travelPlaceSchema,
  travelRestaurantSchema,
  travelRouteSchema,
  travelSeasonalSchema,
  travelSourceRegistrySchema,
  travelTaxonomySchema,
} from "../lib/domain/travel-data-schemas.ts";
import { validateDestinationBundle } from "../lib/domain/destination-validation.ts";
import { getDestinationReadinessLevels } from "../lib/domain/destination-readiness-levels.ts";
import { curatedKnowledgeDocuments } from "../lib/rag/curated-corpus.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const command = process.argv[2] ?? "validate";
const destinationId = process.argv[3];
const requestedIds = destinationId ? [destinationId] : [];

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
}

async function inspectDestination(id) {
  const catalog = travelDestinationCatalogSchema.parse(
    await readJson("data/catalogs/destinations.json"),
  );
  const known = catalog.destinations.find((row) => row.id === id);
  if (!known) throw new Error(`Unknown destination id: ${id}`);
  const directory = `data/destinations/${id}`;
  const files = {
    destination: "destination.json",
    places: "places.json",
    hotels: "hotels.json",
    restaurants: "restaurants.json",
    experiences: "experiences.json",
    events: "events.json",
    routes: "routes.json",
    travelGuide: "travel-guide.json",
    images: "images.json",
    seasonal: "seasonal.json",
    sources: "sources.json",
    manifest: "manifest.json",
  };
  const data = {};
  const missingFiles = [];
  for (const [key, file] of Object.entries(files)) {
    try {
      data[key] = await readJson(`${directory}/${file}`);
    } catch {
      missingFiles.push(file);
    }
  }
  const registry = travelSourceRegistrySchema.parse(
    await readJson("data/catalogs/source-registry.json"),
  );
  const taxonomy = travelTaxonomySchema.parse(
    await readJson("data/catalogs/travel-taxonomy.json"),
  );
  const manifest = data.manifest
    ? travelDestinationManifestSchema.safeParse(data.manifest)
    : null;
  const manifestValid = Boolean(manifest?.success);
  const expectedCounts = {
    destination: 1,
    places: data.places?.length ?? 0,
    restaurants: data.restaurants?.length ?? 0,
    hotels: data.hotels?.length ?? 0,
    experiences: data.experiences?.length ?? 0,
    events: data.events?.length ?? 0,
    routes: data.routes?.length ?? 0,
    travelGuide: data.travelGuide ? 1 : 0,
  };
  const expectedSourceRefs = [
    ...new Set([
      ...(data.destination?.sourceRefs ?? []),
      ...(data.places ?? []).flatMap((row) => row.sourceRefs ?? []),
      ...(data.hotels ?? []).flatMap((row) => row.sourceRefs ?? []),
      ...(data.restaurants ?? []).flatMap((row) => row.sourceRefs ?? []),
      ...(data.experiences ?? []).flatMap((row) => row.sourceRefs ?? []),
      ...(data.events ?? []).flatMap((row) => row.sourceRefs ?? []),
      ...(data.routes ?? []).flatMap((row) => row.sourceRefs ?? []),
      ...(data.travelGuide?.sourceRefs ?? []),
      ...(data.travelGuide?.factualClaims ?? []).flatMap(
        (claim) => claim.sourceRefs ?? [],
      ),
      ...[
        "bestTimeToVisit",
        "transportAdvice",
        "localEtiquette",
        "safetyGuidance",
        "accessibilityNotes",
        "budgetGuidance",
      ].flatMap((key) =>
        (data.travelGuide?.[key] ?? []).flatMap(
          (claim) => claim.sourceRefs ?? [],
        ),
      ),
      ...(data.images ?? []).flatMap((row) => row.sourceRefs ?? []),
      ...(data.seasonal?.sourceRefs ?? []),
      ...(data.seasonal?.seasons ?? []).flatMap((row) => row.sourceRefs ?? []),
    ]),
  ].sort();
  const validation = validateDestinationBundle({
    destinationId: id,
    destination: data.destination,
    places: data.places,
    hotels: data.hotels,
    restaurants: data.restaurants,
    experiences: data.experiences,
    events: data.events,
    routes: data.routes,
    travelGuide: data.travelGuide,
    images: data.images,
    taxonomy,
    sources: registry,
    knownDestinationIds: new Set(
      catalog.destinations.map(({ id: key }) => key),
    ),
  });
  const structuralIssues = [
    ...validation.issues,
    ...missingFiles.map((file) => ({
      file: `${directory}/${file}`,
      message: "Required canonical dataset file is missing",
    })),
    ...(!manifestValid
      ? [
          {
            file: `${directory}/manifest.json`,
            message: "Destination manifest is missing or invalid",
          },
        ]
      : []),
    ...(data.seasonal && !travelSeasonalSchema.safeParse(data.seasonal).success
      ? [
          {
            file: `${directory}/seasonal.json`,
            message: "Seasonal data does not match the canonical schema",
          },
        ]
      : []),
    ...(data.sources &&
    (!Array.isArray(data.sources) ||
      data.sources.some(
        (id) => !registry.sources.some((source) => source.id === id),
      ))
      ? [
          {
            file: `${directory}/sources.json`,
            message: "Destination source registry references are invalid",
          },
        ]
      : []),
    ...(data.images && !travelImageSchema.array().safeParse(data.images).success
      ? [
          {
            file: `${directory}/images.json`,
            message: "Image data does not match the canonical schema",
          },
        ]
      : []),
    ...(data.travelGuide &&
    !travelGuideSchema.safeParse(data.travelGuide).success
      ? [
          {
            file: `${directory}/travel-guide.json`,
            message: "Travel guide does not match the canonical schema",
          },
        ]
      : []),
    ...(data.destination &&
    !travelDestinationSchema.safeParse(data.destination).success
      ? [
          {
            file: `${directory}/destination.json`,
            message: "Destination identity does not match the canonical schema",
          },
        ]
      : []),
    ...[
      ["places", travelPlaceSchema],
      ["hotels", travelHotelSchema],
      ["restaurants", travelRestaurantSchema],
      ["experiences", travelExperienceSchema],
      ["events", travelEventSchema],
      ["routes", travelRouteSchema],
    ].flatMap(([name, schema]) =>
      !Array.isArray(data[name]) ||
      !schema.array().safeParse(data[name]).success
        ? [
            {
              file: `${directory}/${name}.json`,
              message: `${name} records do not match the canonical schema`,
            },
          ]
        : [],
    ),
    ...(manifest?.success && manifest.data.destinationId !== id
      ? [
          {
            file: `${directory}/manifest.json`,
            message:
              "Manifest destination id does not match the requested destination",
          },
        ]
      : []),
    ...(manifest?.success &&
    Object.entries(expectedCounts).some(
      ([name, count]) =>
        manifest.data.recordCounts[name] !== count ||
        manifest.data.datasets[name]?.recordCount !== count,
    )
      ? [
          {
            file: `${directory}/manifest.json`,
            message:
              "Manifest record counts do not match canonical dataset files",
          },
        ]
      : []),
    ...(manifest?.success &&
    JSON.stringify(manifest.data.sourceRefs) !==
      JSON.stringify(expectedSourceRefs)
      ? [
          {
            file: `${directory}/manifest.json`,
            message:
              "Manifest source references do not match canonical dataset files",
          },
        ]
      : []),
  ];
  const trustedCoordinatePlaces = (data.places ?? []).filter(
    (place) =>
      ["VERIFIED", "PROVIDER_SOURCED"].includes(place.verificationStatus) &&
      place.sourceRefs?.length > 0 &&
      place.coordinates?.latitude >= -90 &&
      place.coordinates?.latitude <= 90 &&
      place.coordinates?.longitude >= -180 &&
      place.coordinates?.longitude <= 180,
  ).length;
  const ragDocuments = curatedKnowledgeDocuments.filter(
    (document) => document.destinationId === id,
  );
  const readiness = validation.readiness;
  const levels = getDestinationReadinessLevels({
    readiness,
    hasAnyRecords:
      (data.places?.length ?? 0) +
        (data.hotels?.length ?? 0) +
        (data.restaurants?.length ?? 0) +
        (data.experiences?.length ?? 0) +
        (data.events?.length ?? 0) >
      0,
    hasRagDocuments: ragDocuments.length > 0,
    hasMapReadyCoordinates: trustedCoordinatePlaces >= 1,
    hasValidatedManifest:
      manifestValid && validation.valid && structuralIssues.length === 0,
    hasProductionValidation: false,
  });
  return {
    destinationId: id,
    destination: data.destination?.name ?? known.name,
    schemaValid: structuralIssues.length === 0 && validation.valid,
    identity: readiness.identity,
    coordinates: readiness.coordinates,
    places: readiness.attractions,
    hotels: readiness.accommodation,
    restaurants: readiness.restaurants,
    experiences: readiness.experiences,
    events: readiness.events,
    sources: readiness.sources,
    images: readiness.images,
    rag: ragDocuments.length ? readiness.rag : "fail",
    ragDocumentCount: ragDocuments.length,
    planner: readiness.planner,
    map: trustedCoordinatePlaces > 0 ? "partial" : "not_ready",
    recordLevelCoordinateCandidates: trustedCoordinatePlaces,
    levels,
    unavailable: {
      places: (data.places?.length ?? 0) === 0,
      hotels: (data.hotels?.length ?? 0) === 0,
      restaurants: (data.restaurants?.length ?? 0) === 0,
      experiences: (data.experiences?.length ?? 0) === 0,
      events: (data.events?.length ?? 0) === 0,
      seasonal: data.seasonal?.verificationStatus === "UNAVAILABLE",
      travelGuide: data.travelGuide?.verificationStatus === "UNAVAILABLE",
      images: (data.images?.length ?? 0) === 0,
    },
    recordCounts: {
      places: data.places?.length ?? 0,
      hotels: data.hotels?.length ?? 0,
      restaurants: data.restaurants?.length ?? 0,
      experiences: data.experiences?.length ?? 0,
      events: data.events?.length ?? 0,
      images: data.images?.length ?? 0,
    },
    sourceReferences: expectedSourceRefs.map((sourceId) => {
      const source = registry.sources.find(
        (candidate) => candidate.id === sourceId,
      );
      return source
        ? {
            id: source.id,
            name: source.name,
            url: source.url,
            licenseStatus: source.licenseStatus,
          }
        : {
            id: sourceId,
            name: "unresolved",
            url: null,
            licenseStatus: "unresolved",
          };
    }),
    manifestValid,
    issues: structuralIssues,
  };
}

async function main() {
  if (command === "compare") {
    const ids = requestedIds.length
      ? requestedIds
      : ["jaipur-in", "varanasi-india"];
    const reports = await Promise.all(ids.map(inspectDestination));
    const lines = [
      "| Destination | Data readiness | RAG readiness | Planner readiness | Map readiness |",
      "|---|---|---|---|---|",
      ...reports.map(
        (report) =>
          `| ${report.destination} | ${report.levels.at(-1) ?? "NOT_READY"} | ${report.rag} (${report.ragDocumentCount} docs) | ${report.planner} | ${report.map} |`,
      ),
      "",
      "## Canonical pack coverage",
      "",
      "| Destination | Places | Hotels | Restaurants | Experiences | Events | Images | Record-level coordinate candidates | Unavailable categories |",
      "|---|---:|---:|---:|---:|---:|---:|---:|---|",
      ...reports.map((report) => {
        const unavailable =
          Object.entries(report.unavailable)
            .filter(([, isUnavailable]) => isUnavailable)
            .map(([category]) => category)
            .join(", ") || "none";
        return `| ${report.destination} | ${report.recordCounts.places} | ${report.recordCounts.hotels} | ${report.recordCounts.restaurants} | ${report.recordCounts.experiences} | ${report.recordCounts.events} | ${report.recordCounts.images} | ${report.recordLevelCoordinateCandidates} | ${unavailable} |`;
      }),
      "",
      "Destination records are admitted to RAG only when source policy allows indexing; source references alone do not grant permission.",
      "Place coordinate counts use record-level status and sourceRefs. They are not field-level provenance certification or RAG evidence counts.",
      "",
      ...reports.flatMap((report) => [
        `### ${report.destination} source references`,
        "",
        ...(report.sourceReferences.length
          ? report.sourceReferences.map((source) =>
              source.url
                ? `- [${source.name}](${source.url}) — ${source.licenseStatus}`
                : `- ${source.id} — unresolved`,
            )
          : ["- No source references in the canonical pack."]),
        "",
      ]),
    ];
    const markdown = `${lines.join("\n")}\n\nEach destination is evaluated by the same manifest loader, canonical schemas, provenance checks, RAG corpus generator, and readiness evaluator. No city-specific success override is applied.\n`;
    const output = path.join(
      root,
      "docs/data-quality/destination-comparison.md",
    );
    const { writeFile, mkdir } = await import("node:fs/promises");
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, markdown, "utf8");
    process.stdout.write(markdown);
    return;
  }

  if (!destinationId)
    throw new Error(`Usage: destination:${command} <destinationId>`);
  const report = await inspectDestination(destinationId);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (command === "ingest") {
    if (!report.schemaValid)
      throw new Error(
        "Destination structural validation failed; RAG ingestion aborted.",
      );
    const args = [
      "--experimental-strip-types",
      path.join(root, "scripts/ingest-travel-knowledge.mjs"),
      `--destination=${destinationId}`,
      ...(process.argv.includes("--apply") ? ["--apply"] : []),
    ];
    const result = spawnSync(process.execPath, args, {
      cwd: root,
      env: process.env,
      stdio: "inherit",
    });
    if (result.status !== 0)
      throw new Error(
        `Destination RAG ingestion exited with status ${result.status}`,
      );
    return;
  }
  if (command !== "validate") throw new Error(`Unknown command: ${command}`);
  if (!report.schemaValid) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Unknown destination engine error"}\n`,
  );
  process.exitCode = 1;
});
