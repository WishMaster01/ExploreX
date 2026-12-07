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
  travelGuideSchema,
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
        content: `${event.description ?? event.title} Recurrence: ${event.recurrence ?? "unavailable"}. Published date ranges: ${event.recurrence ?? "unavailable"}. Exact current-year dates require confirmation from the official calendar.`,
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
