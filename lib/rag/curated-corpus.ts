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
  type TravelDestination,
} from "../domain/travel-data-schemas.ts";
import sourceRegistryJson from "../../data/catalogs/source-registry.json" with { type: "json" };
import destinationCatalogJson from "../../data/catalogs/destinations.json" with { type: "json" };

const registry = ragSourcesRegistrySchema.parse(sourceRegistryJson).sources;
const destinationCatalog = travelDestinationCatalogSchema.parse(
  destinationCatalogJson,
).destinations;

export const ragSources: RagSource[] = registry;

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
        candidate.licenseStatus === "attribution_required" &&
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
        candidate.licenseStatus === "attribution_required" &&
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
    const source = place.sourceRefs
      .map(findSource)
      .find(
        (candidate) =>
          candidate?.currentUse === "used" &&
          candidate.licenseStatus === "attribution_required" &&
          /name/i.test(candidate.storagePolicy),
      );
    if (!source) continue;
    documents.push(
      curateInput({
        sourceId: source.id,
        sourceDocumentId: `place:${place.id}:name`,
        title: place.name,
        content: place.description ?? place.name,
        destinationId: place.destinationId,
        categoryIds: place.categoryIds,
        factTypes: ["place_name"],
        language: "en",
        verificationStatus: place.verificationStatus,
        sourceUrl: source.url,
        attribution: source.attribution,
        license: source.license,
        storagePolicy: source.storagePolicy,
        lastVerifiedAt: place.lastVerifiedAt ?? undefined,
        ...(place.coordinates
          ? {
              latitude: place.coordinates.latitude,
              longitude: place.coordinates.longitude,
            }
          : {}),
      }),
    );
  }

  return documents;
}

export const curatedKnowledgeDocuments: KnowledgeDocumentInput[] =
  destinationCatalog.flatMap(buildDestinationDocuments);

export const supportedKnowledgeDestinations = destinationCatalog.map(
  (destination) => ({
    id: destination.id,
    name: destination.name,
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
