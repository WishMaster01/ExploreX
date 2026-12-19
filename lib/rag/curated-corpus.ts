import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import {
  knowledgeDocumentInputSchema,
  ragSourcesRegistrySchema,
} from "./schemas.ts";
import type { RagSource } from "./schemas.ts";
import type { KnowledgeDocumentInput } from "./core.ts";
import {
  travelDestinationCatalogSchema,
  travelPlaceSchema,
  travelEventSchema,
  travelExperienceSchema,
  travelGuideSchema,
  travelHotelSchema,
  travelRestaurantSchema,
  travelSeasonalSchema,
  type TravelDestination,
} from "../domain/travel-data-schemas.ts";
import sourceRegistryJson from "../../data/catalogs/source-registry.json" with { type: "json" };
import destinationCatalogJson from "../../data/catalogs/destinations.json" with { type: "json" };

const registry = ragSourcesRegistrySchema.parse(sourceRegistryJson).sources;
const destinationCatalog = travelDestinationCatalogSchema.parse(
  destinationCatalogJson,
).destinations;

export const ragSources: RagSource[] = registry;

export function isIndexableRagSource(source: RagSource) {
  const policy = source.storagePolicy.toLowerCase();
  const allowedPolicy =
    /^(factual names only|name and stable identifier only|factual coordinates and independently phrased metadata only|factual names and independently phrased factual summaries only|store date rows with calendar year and source|store factual route and location references only)/.test(
      policy,
    );
  return (
    source.currentUse === "used" &&
    source.licenseStatus === "attribution_required" &&
    allowedPolicy
  );
}

function findSource(sourceId: string) {
  return registry.find((source) => source.id === sourceId);
}

function curateInput(input: KnowledgeDocumentInput): KnowledgeDocumentInput {
  return knowledgeDocumentInputSchema.parse(input);
}

function loadPlacesForDestination(destinationId: string) {
  const placesPath = path.join(
    process.cwd(),
    "data",
    "destinations",
    destinationId,
    "places.json",
  );
  if (!existsSync(placesPath)) return [];
  try {
    const raw = JSON.parse(readFileSync(placesPath, "utf8"));
    return travelPlaceSchema.array().parse(raw);
  } catch {
    return [];
  }
}

function loadEventsForDestination(destinationId: string) {
  const eventsPath = path.join(
    process.cwd(),
    "data",
    "destinations",
    destinationId,
    "events.json",
  );
  if (!existsSync(eventsPath)) return [];
  try {
    return travelEventSchema
      .array()
      .parse(JSON.parse(readFileSync(eventsPath, "utf8")));
  } catch {
    return [];
  }
}

function loadCollectionForDestination(
  destinationId: string,
  collection: "hotels" | "restaurants" | "experiences",
) {
  const collectionSchemas = {
    hotels: travelHotelSchema,
    restaurants: travelRestaurantSchema,
    experiences: travelExperienceSchema,
  };
  const filePath = path.join(
    process.cwd(),
    "data",
    "destinations",
    destinationId,
    `${collection}.json`,
  );
  if (!existsSync(filePath)) return [];
  try {
    return collectionSchemas[collection]
      .array()
      .parse(JSON.parse(readFileSync(filePath, "utf8")));
  } catch {
    return [];
  }
}

function buildEntityDocuments(
  destination: TravelDestination,
  records: Array<{
    id: string;
    destinationId: string;
    name?: string;
    title?: string;
    description?: string;
    sourceRefs: string[];
    categoryIds: string[];
    verificationStatus: string;
    lastVerifiedAt: string | null;
    [key: string]: unknown;
  }>,
  entityType: "hotel" | "restaurant" | "experience",
): KnowledgeDocumentInput[] {
  const documents: KnowledgeDocumentInput[] = [];
  for (const record of records) {
    if (
      record.verificationStatus !== "VERIFIED" &&
      record.verificationStatus !== "PROVIDER_SOURCED"
    )
      continue;
    const sources = record.sourceRefs
      .map(findSource)
      .filter((source): source is NonNullable<typeof source> =>
        Boolean(
          source &&
          source.currentUse === "used" &&
          isIndexableRagSource(source),
        ),
      );
    const name = record.name ?? record.title;
    if (!name) continue;
    const nameSource = sources.find((source) =>
      /^(factual names only|name and stable identifier only|factual names and independently phrased)/i.test(
        source.storagePolicy,
      ),
    );
    if (nameSource) {
      documents.push(
        curateInput({
          sourceId: nameSource.id,
          sourceDocumentId: `${entityType}:${record.id}:name`,
          title: name,
          content: `${entityType}: ${name}. Destination: ${destination.name} (${destination.id}).`,
          destinationId: record.destinationId,
          categoryIds: record.categoryIds,
          factTypes: [`${entityType}_name`],
          language: "en",
          verificationStatus: record.verificationStatus,
          sourceUrl: nameSource.url,
          attribution: nameSource.attribution,
          license: nameSource.license,
          storagePolicy: nameSource.storagePolicy,
          lastVerifiedAt: record.lastVerifiedAt ?? undefined,
        }),
      );
    }
    const detailSource = sources.find((source) =>
      /independently phrased factual summaries/i.test(source.storagePolicy),
    );
    if (!detailSource) continue;
    const safeDetails = [
      `Name: ${name}`,
      `Destination: ${destination.name} (${destination.id})`,
      typeof record.description === "string" && record.description
        ? `Description: ${record.description}`
        : null,
      typeof record.locality === "string"
        ? `Locality: ${record.locality}`
        : null,
      typeof record.accommodationType === "string"
        ? `Accommodation type: ${record.accommodationType}`
        : null,
      Array.isArray(record.cuisineTags)
        ? `Cuisine: ${record.cuisineTags.join(", ")}`
        : null,
      Array.isArray(record.mealTypes)
        ? `Meal types: ${record.mealTypes.join(", ")}`
        : null,
      typeof record.activityType === "string"
        ? `Activity type: ${record.activityType}`
        : null,
      Number.isInteger(record.durationMinutes)
        ? `Duration: ${record.durationMinutes} minutes`
        : null,
    ].filter(Boolean);
    documents.push(
      curateInput({
        sourceId: detailSource.id,
        sourceDocumentId: `${entityType}:${record.id}:details`,
        title: name,
        content: safeDetails.join(". "),
        destinationId: record.destinationId,
        categoryIds: record.categoryIds,
        factTypes: [`${entityType}_details`],
        language: "en",
        verificationStatus: record.verificationStatus,
        sourceUrl: detailSource.url,
        attribution: detailSource.attribution,
        license: detailSource.license,
        storagePolicy: detailSource.storagePolicy,
        lastVerifiedAt: record.lastVerifiedAt ?? undefined,
      }),
    );
  }
  return documents;
}

function loadGuideForDestination(destinationId: string) {
  const guidePath = path.join(
    process.cwd(),
    "data",
    "destinations",
    destinationId,
    "travel-guide.json",
  );
  if (!existsSync(guidePath)) return null;
  try {
    return travelGuideSchema.parse(JSON.parse(readFileSync(guidePath, "utf8")));
  } catch {
    return null;
  }
}

function loadSeasonalForDestination(destinationId: string) {
  const seasonalPath = path.join(
    process.cwd(),
    "data",
    "destinations",
    destinationId,
    "seasonal.json",
  );
  if (!existsSync(seasonalPath)) return null;
  try {
    return travelSeasonalSchema.parse(
      JSON.parse(readFileSync(seasonalPath, "utf8")),
    );
  } catch {
    return null;
  }
}

function buildDestinationDocuments(
  destination: TravelDestination,
): KnowledgeDocumentInput[] {
  const documents: KnowledgeDocumentInput[] = [];
  if (
    destination.status !== "VERIFIED" &&
    destination.status !== "PROVIDER_SOURCED"
  ) {
    return documents;
  }

  const identitySource = destination.sourceRefs
    .map(findSource)
    .find(
      (candidate) =>
        candidate?.currentUse === "used" &&
        isIndexableRagSource(candidate) &&
        !candidate.storagePolicy.toLowerCase().includes("coordinate"),
    );

  if (identitySource) {
    documents.push(
      curateInput({
        sourceId: identitySource.id,
        sourceDocumentId: `destination:${destination.id}:identity`,
        title: destination.name,
        content: destination.shortDescription ?? destination.name,
        destinationId: destination.id,
        categoryIds: destination.categoryIds,
        factTypes: ["destination_identity"],
        language: "en",
        verificationStatus: destination.status,
        sourceUrl: identitySource.url,
        attribution: identitySource.attribution,
        license: identitySource.license,
        storagePolicy: identitySource.storagePolicy,
        lastVerifiedAt: destination.lastVerifiedAt ?? undefined,
      }),
    );
  }

  const coordinateSource = destination.sourceRefs
    .map(findSource)
    .find(
      (candidate) =>
        candidate?.currentUse === "used" &&
        isIndexableRagSource(candidate) &&
        candidate.storagePolicy.toLowerCase().includes("coordinate"),
    );

  if (coordinateSource && destination.coordinates) {
    const content = `City-center coordinate: latitude ${destination.coordinates.latitude}, longitude ${destination.coordinates.longitude}. This identifies the city center, not an attraction.`;
    documents.push(
      curateInput({
        sourceId: coordinateSource.id,
        sourceDocumentId: `destination:${destination.id}:city-center-coordinate`,
        title: `${destination.name} city-center coordinate`,
        content,
        destinationId: destination.id,
        categoryIds: [],
        factTypes: ["city_center_coordinate"],
        language: "en",
        verificationStatus: destination.status,
        sourceUrl: coordinateSource.url,
        attribution: coordinateSource.attribution,
        license: coordinateSource.license,
        storagePolicy: coordinateSource.storagePolicy,
        lastVerifiedAt: destination.lastVerifiedAt ?? undefined,
        latitude: destination.coordinates.latitude,
        longitude: destination.coordinates.longitude,
      }),
    );
  }

  const places = loadPlacesForDestination(destination.id);
  for (const place of places) {
    if (
      place.verificationStatus !== "VERIFIED" &&
      place.verificationStatus !== "PROVIDER_SOURCED"
    ) {
      continue;
    }
    const linkedSources = place.sourceRefs
      .map(findSource)
      .filter(
        (candidate): candidate is NonNullable<typeof candidate> =>
          candidate?.currentUse === "used" && isIndexableRagSource(candidate),
      );
    const addPlaceFact = (
      suffix: string,
      source: (typeof linkedSources)[number],
      factType: string,
      content: string,
      coordinates?: { latitude: number; longitude: number },
    ) => {
      if (!source) return;
      documents.push(
        curateInput({
          sourceId: source.id,
          sourceDocumentId: `place:${place.id}:${suffix}`,
          title: place.name,
          content,
          destinationId: place.destinationId,
          categoryIds: place.categoryIds,
          factTypes: [factType],
          language: "en",
          verificationStatus: place.verificationStatus,
          sourceUrl: source.url,
          attribution: source.attribution,
          license: source.license,
          storagePolicy: source.storagePolicy,
          lastVerifiedAt: place.lastVerifiedAt ?? undefined,
          ...(coordinates ?? {}),
        }),
      );
    };
    const nameSource = linkedSources.find((source) =>
      /^(factual names only|name and stable identifier only|factual names and independently phrased)/i.test(
        source.storagePolicy,
      ),
    );
    if (nameSource) addPlaceFact("name", nameSource, "place_name", place.name);
    const detailSource = linkedSources.find((source) =>
      /independently phrased factual summaries/i.test(source.storagePolicy),
    );
    if (detailSource && place.description) {
      const description = [
        `Place: ${place.name}`,
        `Destination: ${destination.name} (${destination.id})`,
        `Place type: ${place.placeType}`,
        `Categories: ${place.categoryIds.join(", ") || "unavailable"}`,
        `Description: ${place.description}`,
      ].join(". ");
      addPlaceFact("details", detailSource, "place_details", description);
      if (place.indoorOutdoor && place.indoorOutdoor !== "unknown")
        addPlaceFact(
          "environment",
          detailSource,
          "place_environment",
          `Indoor/outdoor setting for ${place.name}: ${place.indoorOutdoor}.`,
        );
    }
    const coordinateSource = linkedSources.find(
      (source) =>
        isIndexableRagSource(source) &&
        /factual coordinates/i.test(source.storagePolicy),
    );
    if (coordinateSource && place.coordinates)
      addPlaceFact(
        "coordinates",
        coordinateSource,
        "place_coordinates",
        `Verified site coordinate for ${place.name}: latitude ${place.coordinates.latitude}, longitude ${place.coordinates.longitude}.`,
        place.coordinates,
      );
    const addressSource = linkedSources.find(
      (source) =>
        isIndexableRagSource(source) &&
        /store factual route and location references only/i.test(
          source.storagePolicy,
        ),
    );
    if (addressSource && place.address)
      addPlaceFact("address", addressSource, "place_address", place.address);
  }

  for (const event of loadEventsForDestination(destination.id)) {
    if (
      event.verificationStatus !== "VERIFIED" &&
      event.verificationStatus !== "PROVIDER_SOURCED"
    )
      continue;
    const source = event.sourceRefs
      .map(findSource)
      .find(
        (candidate) =>
          candidate !== undefined &&
          isIndexableRagSource(candidate) &&
          /^store date rows with calendar year and source/i.test(
            candidate.storagePolicy,
          ),
      );
    if (!source) continue;
    documents.push(
      curateInput({
        sourceId: source.id,
        sourceDocumentId: `event:${event.id}:dates`,
        title: event.title,
        content: `${event.description ?? event.title} Date classification: ${event.dateClassification}. Recurrence: ${event.recurrence ?? "unavailable"}. Officially published, year-specific occurrences: ${event.occurrences.map((occurrence) => `${occurrence.startsAt} through ${occurrence.endsAt} (${occurrence.verificationStatus}; checked ${occurrence.lastVerifiedAt})`).join("; ") || "none available"}. Do not infer dates for years without a published occurrence.`,
        destinationId: event.destinationId,
        categoryIds: event.categoryIds,
        factTypes: ["event_recurrence", "event_seasonality"],
        language: "en",
        verificationStatus: event.verificationStatus,
        sourceUrl: source.url,
        attribution: source.attribution,
        license: source.license,
        storagePolicy: source.storagePolicy,
        lastVerifiedAt: event.lastVerifiedAt ?? undefined,
      }),
    );
  }

  documents.push(
    ...buildEntityDocuments(
      destination,
      loadCollectionForDestination(destination.id, "hotels"),
      "hotel",
    ),
    ...buildEntityDocuments(
      destination,
      loadCollectionForDestination(destination.id, "restaurants"),
      "restaurant",
    ),
    ...buildEntityDocuments(
      destination,
      loadCollectionForDestination(destination.id, "experiences"),
      "experience",
    ),
  );

  const seasonal = loadSeasonalForDestination(destination.id);
  if (
    seasonal &&
    (seasonal.verificationStatus === "VERIFIED" ||
      seasonal.verificationStatus === "PROVIDER_SOURCED")
  ) {
    for (const season of seasonal.seasons) {
      const source = season.sourceRefs
        .map(findSource)
        .find(
          (candidate) =>
            candidate !== undefined &&
            isIndexableRagSource(candidate) &&
            /independently phrased factual summaries/i.test(
              candidate.storagePolicy,
            ),
        );
      if (!source) continue;
      documents.push(
        curateInput({
          sourceId: source.id,
          sourceDocumentId: `seasonal:${destination.id}:${season.id}`,
          title: `${destination.name} ${season.id} seasonal information`,
          content: [
            `${destination.name} season: ${season.id}`,
            `Months: ${season.months.join(", ")}`,
            `Source context: ${season.weatherContext}`,
            `Activity suitability: ${season.activitySuitability}`,
            season.weatherSensitiveActivities.length
              ? `Weather-sensitive activities: ${season.weatherSensitiveActivities.join(", ")}`
              : null,
            season.indoorAlternatives.length
              ? `Indoor alternatives: ${season.indoorAlternatives.join(", ")}`
              : null,
          ]
            .filter(Boolean)
            .join(". "),
          destinationId: destination.id,
          categoryIds: [],
          factTypes: ["seasonal_information"],
          language: "en",
          verificationStatus: season.verificationStatus,
          sourceUrl: source.url,
          attribution: source.attribution,
          license: source.license,
          storagePolicy: source.storagePolicy,
          lastVerifiedAt: seasonal.lastVerifiedAt ?? undefined,
        }),
      );
    }
  }

  const guide = loadGuideForDestination(destination.id);
  if (
    guide &&
    (guide.verificationStatus === "VERIFIED" ||
      guide.verificationStatus === "PROVIDER_SOURCED")
  ) {
    for (const [index, claim] of guide.factualClaims.entries()) {
      const source = claim.sourceRefs
        .map(findSource)
        .find(
          (candidate) =>
            candidate !== undefined && isIndexableRagSource(candidate),
        );
      if (!source) continue;
      documents.push(
        curateInput({
          sourceId: source.id,
          sourceDocumentId: `guide:${guide.id}:claim:${index + 1}`,
          title: `${destination.name} travel guide fact ${index + 1}`,
          content: claim.text,
          destinationId: guide.destinationId,
          categoryIds: guide.categoryIds,
          factTypes: ["travel_guide_claim"],
          language: "en",
          verificationStatus: guide.verificationStatus,
          sourceUrl: source.url,
          attribution: source.attribution,
          license: source.license,
          storagePolicy: source.storagePolicy,
          lastVerifiedAt: guide.lastVerifiedAt ?? undefined,
        }),
      );
    }
  }

  return documents;
}

export const curatedKnowledgeDocuments: KnowledgeDocumentInput[] =
  destinationCatalog.flatMap(buildDestinationDocuments).filter((document) => {
    const source = findSource(document.sourceId);
    return Boolean(source && isIndexableRagSource(source));
  });

export const supportedKnowledgeDestinations = destinationCatalog.map(
  (destination) => ({
    id: destination.id,
    name: destination.name,
    coordinates: destination.coordinates,
    timeZone: destination.timeZone,
    aliases: [
      ...new Set(
        [
          ...(destination.city ? [destination.city] : []),
          ...destination.aliases,
        ].filter(Boolean),
      ),
    ],
  }),
);
