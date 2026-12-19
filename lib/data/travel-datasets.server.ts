import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { serverLogger } from "@/lib/observability/server-logger";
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
} from "@/lib/domain/travel-data-schemas";
import destinationCatalogRaw from "../../data/catalogs/destinations.json";
import taxonomyRaw from "../../data/catalogs/travel-taxonomy.json";
import sourceRegistryRaw from "../../data/catalogs/source-registry.json";

const datasetSchemas = {
  places: travelPlaceSchema,
  restaurants: travelRestaurantSchema,
  hotels: travelHotelSchema,
  experiences: travelExperienceSchema,
  events: travelEventSchema,
  routes: travelRouteSchema,
} as const;

async function readLocalJson(
  destinationId: string,
  fileName: string,
): Promise<unknown> {
  const file = path.join(
    process.cwd(),
    "data",
    "destinations",
    destinationId,
    fileName,
  );
  return JSON.parse(await readFile(file, "utf8"));
}

function validateDataset(
  destinationId: string,
  values: Record<string, unknown>,
) {
  const destination = travelDestinationSchema.parse(values.destination);
  if (destination.id !== destinationId)
    throw new Error("Destination record identity mismatch");
  const taxonomy = travelTaxonomySchema.parse(values.taxonomy);
  const sources = travelSourceRegistrySchema.parse(values.sources);
  const manifest = travelDestinationManifestSchema.parse(values.manifest);
  if (manifest.destinationId !== destinationId)
    throw new Error("Manifest destination identity mismatch");
  const knownTaxonomy = new Set([
    ...taxonomy.categories.flatMap((category) => [
      category.id,
      ...category.subcategories.map((subcategory) => subcategory.id),
    ]),
    ...taxonomy.tags.map((tag) => tag.id),
  ]);
  const sourceById = new Map(
    sources.sources.map((source) => [source.id, source]),
  );
  const validateSourceRefs = (sourceRefs: string[], label: string) => {
    for (const sourceId of sourceRefs) {
      const source = sourceById.get(sourceId);
      if (!source) throw new Error(`${label} has an unknown source`);
      if (source.currentUse !== "used")
        throw new Error(
          `${label} cites a source not approved for curated storage`,
        );
    }
  };
  const validateCategories = (categoryIds: string[], label: string) => {
    if (categoryIds.some((categoryId) => !knownTaxonomy.has(categoryId)))
      throw new Error(`${label} has an unknown category`);
  };
  const knownDestinationIds = new Set(
    travelDestinationCatalogSchema
      .parse(destinationCatalogRaw)
      .destinations.map(({ id }) => id),
  );
  validateSourceRefs(destination.sourceRefs, "Destination");
  validateCategories(destination.categoryIds, "Destination");
  const records = {
    places: travelPlaceSchema.array().parse(values.places),
    restaurants: travelRestaurantSchema.array().parse(values.restaurants),
    hotels: travelHotelSchema.array().parse(values.hotels),
    experiences: travelExperienceSchema.array().parse(values.experiences),
    events: travelEventSchema.array().parse(values.events),
    routes: travelRouteSchema.array().parse(values.routes),
  };
  const images = travelImageSchema.array().parse(values.images);
  for (const [name, parsed] of Object.entries(records)) {
    for (const record of parsed) {
      if ("destinationId" in record && record.destinationId !== destinationId)
        throw new Error(`${name} record destination mismatch`);
      if ("categoryIds" in record)
        validateCategories(record.categoryIds, `${name} record`);
      validateSourceRefs(record.sourceRefs, `${name} record`);
      if (
        "originDestinationId" in record &&
        !knownDestinationIds.has(record.originDestinationId)
      )
        throw new Error(`${name} record has an unknown route origin`);
      if (
        "destinationDestinationId" in record &&
        !knownDestinationIds.has(record.destinationDestinationId)
      )
        throw new Error(`${name} record has an unknown route destination`);
    }
  }
  for (const image of images) {
    if (image.destinationId !== destinationId)
      throw new Error("Image destination mismatch");
    validateSourceRefs(image.sourceRefs, "Image");
    if (
      image.entityType === "place" &&
      !records.places.some(({ id }) => id === image.entityId)
    )
      throw new Error("Image refers to an unknown place");
  }
  const guide = travelGuideSchema.parse(values.travelGuide);
  if (guide.destinationId !== destinationId)
    throw new Error("Travel guide destination identity mismatch");
  validateCategories(guide.categoryIds, "Travel guide");
  validateSourceRefs(guide.sourceRefs, "Travel guide");
  const guideClaims = [
    ...guide.factualClaims,
    ...guide.bestTimeToVisit,
    ...guide.transportAdvice,
    ...guide.localEtiquette,
    ...guide.safetyGuidance,
    ...guide.accessibilityNotes,
    ...guide.budgetGuidance,
  ];
  for (const claim of guideClaims)
    validateSourceRefs(claim.sourceRefs, "Travel guide claim");
  const seasonal = values.seasonal
    ? travelSeasonalSchema.parse(values.seasonal)
    : undefined;
  if (seasonal) {
    if (seasonal.destinationId !== destinationId)
      throw new Error("Seasonal record destination identity mismatch");
    validateSourceRefs(seasonal.sourceRefs, "Seasonal data");
    for (const season of seasonal.seasons)
      validateSourceRefs(season.sourceRefs, "Seasonal record");
    for (const item of [
      ...seasonal.climatePeriods,
      ...seasonal.travelAdvisories,
      ...seasonal.seasonalClosures,
    ])
      validateSourceRefs(item.sourceRefs, "Seasonal intelligence");
  }
  const recordCounts = {
    destination: 1,
    ...Object.fromEntries(
      Object.entries(records).map(([name, value]) => [name, value.length]),
    ),
    // Manifests count stored guide objects, including explicit unavailable
    // placeholders. Availability is represented by the guide status itself.
    travelGuide: 1,
  };
  if (JSON.stringify(manifest.recordCounts) !== JSON.stringify(recordCounts))
    throw new Error("Manifest record counts do not match loaded datasets");
  for (const [name, count] of Object.entries(recordCounts))
    if (manifest.datasets[name]?.recordCount !== count)
      throw new Error(
        `Manifest ${name} dataset count does not match loaded data`,
      );
  if (
    JSON.stringify(Object.keys(manifest.datasets).sort()) !==
    JSON.stringify(Object.keys(recordCounts).sort())
  )
    throw new Error("Manifest dataset list does not match loaded datasets");
  const referencedSources = new Set([
    ...destination.sourceRefs,
    ...Object.values(records).flatMap((value) =>
      value.flatMap((record) => record.sourceRefs),
    ),
    ...guide.sourceRefs,
    ...guideClaims.flatMap((claim) => claim.sourceRefs),
    ...(seasonal?.sourceRefs ?? []),
    ...(seasonal?.seasons.flatMap((season) => season.sourceRefs) ?? []),
    ...(seasonal?.climatePeriods.flatMap((item) => item.sourceRefs) ?? []),
    ...(seasonal?.travelAdvisories.flatMap((item) => item.sourceRefs) ?? []),
    ...(seasonal?.seasonalClosures.flatMap((item) => item.sourceRefs) ?? []),
    ...records.events.flatMap((event) =>
      event.occurrences.flatMap((occurrence) => occurrence.sourceRefs),
    ),
    ...images.flatMap((image) => image.sourceRefs),
  ]);
  if (
    JSON.stringify(manifest.sourceRefs) !==
    JSON.stringify([...referencedSources].sort())
  )
    throw new Error("Manifest source references do not match loaded datasets");
  return {
    catalog: {
      destination,
      ...records,
      images,
      travelGuide: guide,
      ...(seasonal ? { seasonal } : {}),
    },
    taxonomy,
    sources,
    manifest,
  };
}

export async function loadTravelDataset(destinationId: string) {
  const catalogResult = travelDestinationCatalogSchema.safeParse(
    destinationCatalogRaw,
  );
  const knownDestination =
    catalogResult.success &&
    catalogResult.data.destinations.find(({ id }) => id === destinationId);
  if (!knownDestination) return null;

  try {
    const { prisma } = await import("@/lib/db");
    const keys = [
      `travel:${destinationId}:destination`,
      ...Object.keys(datasetSchemas).map(
        (name) => `travel:${destinationId}:${name}`,
      ),
      `travel:${destinationId}:images`,
      `travel:${destinationId}:seasonal`,
      `travel:${destinationId}:travel-guide`,
      `travel:${destinationId}:manifest`,
      "travel:taxonomy",
      "travel:sources",
    ];
    const rows = await prisma.siteDataset.findMany({
      where: { key: { in: keys } },
      select: { key: true, content: true },
    });
    const byKey = new Map(rows.map((row) => [row.key, row.content]));
    const values: Record<string, unknown> = {
      destination: byKey.get(`travel:${destinationId}:destination`),
      taxonomy: byKey.get("travel:taxonomy"),
      sources: byKey.get("travel:sources"),
      manifest: byKey.get(`travel:${destinationId}:manifest`),
      travelGuide: byKey.get(`travel:${destinationId}:travel-guide`),
      images: byKey.get(`travel:${destinationId}:images`),
      seasonal: byKey.get(`travel:${destinationId}:seasonal`),
    };
    for (const name of Object.keys(datasetSchemas))
      values[name] = byKey.get(`travel:${destinationId}:${name}`);
    if (
      Object.entries(values)
        .filter(([key]) => key !== "seasonal")
        .every(([, value]) => value !== undefined)
    ) {
      return {
        ...validateDataset(destinationId, values),
        source: "database" as const,
      };
    }
  } catch {
    // Checked-in datasets remain available while PostgreSQL is unavailable or unseeded.
  }

  try {
    const values: Record<string, unknown> = {
      destination: await readLocalJson(destinationId, "destination.json"),
      taxonomy: taxonomyRaw,
      sources: sourceRegistryRaw,
      manifest: await readLocalJson(destinationId, "manifest.json"),
      travelGuide: await readLocalJson(destinationId, "travel-guide.json"),
      images: await readLocalJson(destinationId, "images.json"),
      seasonal: await readLocalJson(destinationId, "seasonal.json").catch(
        () => undefined,
      ),
    };
    for (const name of Object.keys(datasetSchemas))
      values[name] = await readLocalJson(destinationId, `${name}.json`);
    return {
      ...validateDataset(destinationId, values),
      source: "checked_in" as const,
    };
  } catch (error) {
    serverLogger.error("travel_catalog.dataset_invalid", {
      destinationId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    throw new Error("Travel dataset is unavailable");
  }
}
