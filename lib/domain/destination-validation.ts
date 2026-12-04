import {
  travelDestinationSchema,
  travelEventSchema,
  travelExperienceSchema,
  travelGuideSchema,
  travelHotelSchema,
  travelImageSchema,
  travelPlaceSchema,
  travelRestaurantSchema,
  travelRouteSchema,
  travelSourceRegistrySchema,
  travelTaxonomySchema,
  type DestinationReadiness,
  type TravelDestination,
  type TravelEvent,
  type TravelExperience,
  type TravelGuide,
  type TravelHotel,
  type TravelImage,
  type TravelPlace,
  type TravelRestaurant,
  type TravelRoute,
  type TravelSourceRegistry,
  type TravelTaxonomy,
} from "./travel-data-schemas.ts";

export type ValidationIssue = {
  file: string;
  id: string | null;
  path: string;
  message: string;
};

export type DestinationBundleInput = {
  destinationId: string;
  destination: unknown;
  places: unknown;
  restaurants: unknown;
  hotels: unknown;
  experiences: unknown;
  events: unknown;
  routes: unknown;
  travelGuide: unknown;
  images?: unknown;
  taxonomy: unknown;
  sources: unknown;
  knownDestinationIds?: ReadonlySet<string>;
  staleAfterDays?: number;
  nowMs?: number;
};

export type DestinationValidationResult = {
  destinationId: string;
  valid: boolean;
  issues: ValidationIssue[];
  staleRecordIds: string[];
  duplicates: Array<{
    dataset: string;
    normalizedName: string;
    recordId: string;
  }>;
  readiness: DestinationReadiness;
  data: {
    destination: TravelDestination;
    places: TravelPlace[];
    restaurants: TravelRestaurant[];
    hotels: TravelHotel[];
    experiences: TravelExperience[];
    events: TravelEvent[];
    routes: TravelRoute[];
    images: TravelImage[];
    travelGuide: TravelGuide;
    taxonomy: TravelTaxonomy;
    sources: TravelSourceRegistry;
  } | null;
};

const TRUSTED_STATUSES = new Set(["VERIFIED", "PROVIDER_SOURCED"]);

export function normalizeEntityName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isValidCoordinatePair(
  coordinates: { latitude: number; longitude: number } | null | undefined,
): boolean {
  if (!coordinates) return false;
  const { latitude, longitude } = coordinates;
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return false;
  }
  // Reject Null Island (0, 0) placeholder coordinates.
  if (latitude === 0 && longitude === 0) return false;
  return true;
}

export function validateDestinationBundle(
  input: DestinationBundleInput,
): DestinationValidationResult {
  const issues: ValidationIssue[] = [];
  const staleRecordIds: string[] = [];
  const duplicates: DestinationValidationResult["duplicates"] = [];
  const dir = `data/destinations/${input.destinationId}`;
  const staleAfterDays = input.staleAfterDays ?? 365;
  const nowMs = input.nowMs ?? Date.now();
  const staleThresholdMs = nowMs - staleAfterDays * 86_400_000;

  const taxonomyParsed = travelTaxonomySchema.safeParse(input.taxonomy);
  if (!taxonomyParsed.success) {
    for (const issue of taxonomyParsed.error.issues) {
      issues.push({
        file: "data/catalogs/travel-taxonomy.json",
        id: null,
        path: issue.path.join("."),
        message: issue.message,
      });
    }
  }

  const sourcesParsed = travelSourceRegistrySchema.safeParse(input.sources);
  if (!sourcesParsed.success) {
    for (const issue of sourcesParsed.error.issues) {
      issues.push({
        file: "data/catalogs/source-registry.json",
        id: null,
        path: issue.path.join("."),
        message: issue.message,
      });
    }
  }

  const destinationParsed = travelDestinationSchema.safeParse(
    input.destination,
  );
  if (!destinationParsed.success) {
    for (const issue of destinationParsed.error.issues) {
      issues.push({
        file: `${dir}/destination.json`,
        id: input.destinationId,
        path: issue.path.join("."),
        message: issue.message,
      });
    }
  }

  const guideParsed = travelGuideSchema.safeParse(input.travelGuide);
  if (!guideParsed.success) {
    for (const issue of guideParsed.error.issues) {
      issues.push({
        file: `${dir}/travel-guide.json`,
        id: input.destinationId,
        path: issue.path.join("."),
        message: issue.message,
      });
    }
  }

  const collectionSchemas = {
    places: travelPlaceSchema,
    restaurants: travelRestaurantSchema,
    hotels: travelHotelSchema,
    experiences: travelExperienceSchema,
    events: travelEventSchema,
    routes: travelRouteSchema,
    images: travelImageSchema,
  } as const;

  const parsedCollections: {
    places: TravelPlace[];
    restaurants: TravelRestaurant[];
    hotels: TravelHotel[];
    experiences: TravelExperience[];
    events: TravelEvent[];
    routes: TravelRoute[];
    images: TravelImage[];
  } = {
    places: [],
    restaurants: [],
    hotels: [],
    experiences: [],
    events: [],
    routes: [],
    images: [],
  };

  const rawCollections: Record<keyof typeof collectionSchemas, unknown> = {
    places: input.places,
    restaurants: input.restaurants,
    hotels: input.hotels,
    experiences: input.experiences,
    events: input.events,
    routes: input.routes,
    images: input.images ?? [],
  };

  for (const [name, schema] of Object.entries(collectionSchemas) as Array<
    [
      keyof typeof collectionSchemas,
      (typeof collectionSchemas)[keyof typeof collectionSchemas],
    ]
  >) {
    const file = `${dir}/${name}.json`;
    const raw = rawCollections[name];
    if (!Array.isArray(raw)) {
      issues.push({
        file,
        id: null,
        path: "",
        message: "Expected a JSON array",
      });
      continue;
    }
    const validItems: unknown[] = [];
    for (const item of raw) {
      const result = schema.safeParse(item);
      if (!result.success) {
        const itemId =
          typeof item === "object" &&
          item !== null &&
          "id" in item &&
          typeof item.id === "string"
            ? item.id
            : null;
        for (const issue of result.error.issues) {
          issues.push({
            file,
            id: itemId,
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        validItems.push(result.data);
      }
    }
    parsedCollections[name] = validItems as never;
  }

  const taxonomy = taxonomyParsed.success ? taxonomyParsed.data : null;
  const sources = sourcesParsed.success ? sourcesParsed.data : null;
  const destination = destinationParsed.success ? destinationParsed.data : null;
  const guide = guideParsed.success ? guideParsed.data : null;

  const taxonomyIds = new Set(
    taxonomy
      ? [
          ...taxonomy.categories.flatMap((c) => [
            c.id,
            ...c.subcategories.map((s) => s.id),
          ]),
          ...taxonomy.tags.map((t) => t.id),
        ]
      : [],
  );
  const sourcesById = new Map(
    sources ? sources.sources.map((s) => [s.id, s]) : [],
  );
  const knownDestinationIds =
    input.knownDestinationIds ?? new Set([input.destinationId]);

  const checkStale = (
    id: string,
    status: string,
    lastVerifiedAt: string | null,
  ) => {
    if (!lastVerifiedAt || !TRUSTED_STATUSES.has(status)) return;
    const ts = Date.parse(`${lastVerifiedAt}T00:00:00Z`);
    if (Number.isFinite(ts) && ts < staleThresholdMs) {
      staleRecordIds.push(id);
    }
  };

  const checkSourceRefs = (
    file: string,
    id: string,
    status: string,
    refs: string[],
    sourceUrl: string | null | undefined,
  ) => {
    if (status === "VERIFIED" && refs.length === 0) {
      issues.push({
        file,
        id,
        path: "sourceRefs",
        message: "Verified record has no source reference",
      });
    }
    for (const sourceId of refs) {
      const source = sourcesById.get(sourceId);
      if (!source) {
        issues.push({
          file,
          id,
          path: "sourceRefs",
          message: `Unknown source reference ${sourceId}`,
        });
      } else if (source.currentUse !== "used") {
        issues.push({
          file,
          id,
          path: "sourceRefs",
          message: `Source ${sourceId} is not permitted for current use`,
        });
      }
    }
    if (
      status === "VERIFIED" &&
      sourceUrl &&
      !refs.some((sourceId) => sourcesById.get(sourceId)?.url === sourceUrl)
    ) {
      issues.push({
        file,
        id,
        path: "provenance.sourceUrl",
        message:
          "Provenance URL is not represented by a referenced registry source",
      });
    }
  };

  const checkCategories = (file: string, id: string, ids: string[]) => {
    if (!taxonomy) return;
    for (const categoryId of ids) {
      if (!taxonomyIds.has(categoryId)) {
        issues.push({
          file,
          id,
          path: "categoryIds",
          message: `Unknown taxonomy ID ${categoryId}`,
        });
      }
    }
  };

  if (destination) {
    if (destination.id !== input.destinationId) {
      issues.push({
        file: `${dir}/destination.json`,
        id: destination.id,
        path: "id",
        message: `Expected ${input.destinationId}, received ${destination.id}`,
      });
    }
    if (
      destination.coordinates &&
      !isValidCoordinatePair(destination.coordinates)
    ) {
      issues.push({
        file: `${dir}/destination.json`,
        id: destination.id,
        path: "coordinates",
        message: "Invalid coordinates",
      });
    }
    checkSourceRefs(
      `${dir}/destination.json`,
      destination.id,
      destination.status,
      destination.sourceRefs,
      destination.provenance.sourceUrl,
    );
    checkCategories(
      `${dir}/destination.json`,
      destination.id,
      destination.categoryIds,
    );
    checkStale(destination.id, destination.status, destination.lastVerifiedAt);
  }

  const localEntityIds = new Set<string>();
  if (destination) localEntityIds.add(destination.id);

  for (const [name, records] of Object.entries(parsedCollections)) {
    const file = `${dir}/${name}.json`;
    const seenIds = new Set<string>();
    const seenNames = new Map<string, string>();
    for (const record of records) {
      if (seenIds.has(record.id)) {
        issues.push({
          file,
          id: record.id,
          path: "id",
          message: "Duplicate stable ID in this dataset",
        });
      }
      seenIds.add(record.id);
      localEntityIds.add(record.id);

      if (
        "destinationId" in record &&
        record.destinationId !== input.destinationId
      ) {
        issues.push({
          file,
          id: record.id,
          path: "destinationId",
          message: `Expected ${input.destinationId}, received ${record.destinationId}`,
        });
      }
      if ("coordinates" in record && record.coordinates) {
        if (!isValidCoordinatePair(record.coordinates)) {
          issues.push({
            file,
            id: record.id,
            path: "coordinates",
            message: "Invalid latitude or longitude",
          });
        }
      }
      if ("categoryIds" in record) {
        checkCategories(file, record.id, record.categoryIds);
      }
      const provenanceUrl =
        "provenance" in record ? record.provenance.sourceUrl : null;
      checkSourceRefs(
        file,
        record.id,
        record.verificationStatus,
        record.sourceRefs,
        provenanceUrl,
      );
      if ("lastVerifiedAt" in record) {
        checkStale(record.id, record.verificationStatus, record.lastVerifiedAt);
      }

      const rawName =
        "name" in record && typeof record.name === "string"
          ? record.name
          : "title" in record && typeof record.title === "string"
            ? record.title
            : "";
      if (rawName) {
        const normalized = normalizeEntityName(rawName);
        if (normalized) {
          const existingId = seenNames.get(normalized);
          if (existingId) {
            duplicates.push({
              dataset: name,
              normalizedName: normalized,
              recordId: record.id,
            });
            issues.push({
              file,
              id: record.id,
              path: "name",
              message: `Duplicate normalized ${name} name also found in ${existingId}`,
            });
          } else {
            seenNames.set(normalized, record.id);
          }
        }
      }
    }
  }

  for (const experience of parsedCollections.experiences) {
    if (experience.locationRef && !localEntityIds.has(experience.locationRef)) {
      issues.push({
        file: `${dir}/experiences.json`,
        id: experience.id,
        path: "locationRef",
        message: `Unknown place reference ${experience.locationRef}`,
      });
    }
  }
  for (const event of parsedCollections.events) {
    if (event.venueRef && !localEntityIds.has(event.venueRef)) {
      issues.push({
        file: `${dir}/events.json`,
        id: event.id,
        path: "venueRef",
        message: `Unknown venue reference ${event.venueRef}`,
      });
    }
  }
  for (const route of parsedCollections.routes) {
    if (!knownDestinationIds.has(route.originDestinationId)) {
      issues.push({
        file: `${dir}/routes.json`,
        id: route.id,
        path: "originDestinationId",
        message: `Unknown route origin ${route.originDestinationId}`,
      });
    }
    if (!knownDestinationIds.has(route.destinationDestinationId)) {
      issues.push({
        file: `${dir}/routes.json`,
        id: route.id,
        path: "destinationDestinationId",
        message: `Unknown route destination ${route.destinationDestinationId}`,
      });
    }
  }
  for (const image of parsedCollections.images) {
    if (!localEntityIds.has(image.entityId)) {
      issues.push({
        file: `${dir}/images.json`,
        id: image.id,
        path: "entityId",
        message: `Unknown entity reference ${image.entityId}`,
      });
    }
  }

  if (guide) {
    if (guide.destinationId !== input.destinationId) {
      issues.push({
        file: `${dir}/travel-guide.json`,
        id: guide.id,
        path: "destinationId",
        message: `Expected ${input.destinationId}, received ${guide.destinationId}`,
      });
    }
    checkCategories(`${dir}/travel-guide.json`, guide.id, guide.categoryIds);
    checkSourceRefs(
      `${dir}/travel-guide.json`,
      guide.id,
      guide.verificationStatus,
      guide.sourceRefs,
      guide.provenance.sourceUrl,
    );
    checkStale(guide.id, guide.verificationStatus, guide.lastVerifiedAt);
  }

  const readiness = computeDestinationReadiness({
    destination,
    places: parsedCollections.places,
    hotels: parsedCollections.hotels,
    restaurants: parsedCollections.restaurants,
    experiences: parsedCollections.experiences,
    events: parsedCollections.events,
    images: parsedCollections.images,
    issues,
  });

  return {
    destinationId: input.destinationId,
    valid: issues.length === 0,
    issues,
    staleRecordIds,
    duplicates,
    readiness,
    data:
      destination && guide && taxonomy && sources
        ? {
            destination,
            ...parsedCollections,
            travelGuide: guide,
            taxonomy,
            sources,
          }
        : null,
  };
}

export function computeDestinationReadiness(input: {
  destination: TravelDestination | null;
  places: TravelPlace[];
  hotels: TravelHotel[];
  restaurants: TravelRestaurant[];
  experiences: TravelExperience[];
  events: TravelEvent[];
  images: TravelImage[];
  issues: ValidationIssue[];
}): DestinationReadiness {
  const {
    destination,
    places,
    hotels,
    restaurants,
    experiences,
    events,
    images,
    issues,
  } = input;

  const identity: DestinationReadiness["identity"] =
    destination &&
    destination.name &&
    destination.country &&
    destination.destinationType
      ? "pass"
      : "fail";

  const coordinates: DestinationReadiness["coordinates"] =
    destination && isValidCoordinatePair(destination.coordinates)
      ? "pass"
      : "fail";

  const trustedPlaces = places.filter(
    (p) =>
      TRUSTED_STATUSES.has(p.verificationStatus) &&
      p.sourceRefs.length > 0 &&
      isValidCoordinatePair(p.coordinates) &&
      Boolean(p.address) &&
      Boolean(p.description),
  );
  const attractions: DestinationReadiness["attractions"] =
    places.length === 0
      ? "fail"
      : trustedPlaces.length >= 3
        ? "pass"
        : "partial";

  const trustedHotels = hotels.filter(
    (h) =>
      TRUSTED_STATUSES.has(h.verificationStatus) &&
      h.sourceRefs.length > 0 &&
      isValidCoordinatePair(h.coordinates) &&
      Boolean(h.address) &&
      h.rating !== undefined &&
      h.rating !== null &&
      Boolean(h.price || h.priceRange),
  );
  const accommodation: DestinationReadiness["accommodation"] =
    hotels.length === 0
      ? "fail"
      : trustedHotels.length >= 1
        ? "pass"
        : "partial";

  const trustedRestaurants = restaurants.filter(
    (r) =>
      TRUSTED_STATUSES.has(r.verificationStatus) &&
      r.sourceRefs.length > 0 &&
      isValidCoordinatePair(r.coordinates) &&
      Boolean(r.address),
  );
  const restaurantsStatus: DestinationReadiness["restaurants"] =
    restaurants.length === 0
      ? "fail"
      : trustedRestaurants.length >= 1
        ? "pass"
        : "partial";

  const trustedExperiences = experiences.filter(
    (e) =>
      TRUSTED_STATUSES.has(e.verificationStatus) && e.sourceRefs.length > 0,
  );
  const experiencesStatus: DestinationReadiness["experiences"] =
    experiences.length === 0
      ? "fail"
      : trustedExperiences.length >= 1
        ? "pass"
        : "partial";

  const trustedEvents = events.filter(
    (e) =>
      TRUSTED_STATUSES.has(e.verificationStatus) && e.sourceRefs.length > 0,
  );
  const eventsStatus: DestinationReadiness["events"] =
    events.length === 0
      ? "fail"
      : trustedEvents.length >= 1
        ? "pass"
        : "partial";

  const hasAnySources = Boolean(
    destination?.sourceRefs.length ||
    places.some((p) => p.sourceRefs.length > 0) ||
    hotels.some((h) => h.sourceRefs.length > 0) ||
    restaurants.some((r) => r.sourceRefs.length > 0),
  );
  const sourcesStatus: DestinationReadiness["sources"] = hasAnySources
    ? "pass"
    : "fail";

  const trustedImages = images.filter(
    (img) =>
      TRUSTED_STATUSES.has(img.verificationStatus) && img.sourceRefs.length > 0,
  );
  const imagesStatus: DestinationReadiness["images"] =
    images.length === 0
      ? "fail"
      : trustedImages.length >= 1
        ? "pass"
        : "partial";

  const destinationTrusted =
    destination !== null &&
    TRUSTED_STATUSES.has(destination.status) &&
    destination.sourceRefs.length > 0;

  const rag: DestinationReadiness["rag"] =
    destinationTrusted &&
    identity === "pass" &&
    coordinates === "pass" &&
    attractions === "pass" &&
    accommodation === "pass" &&
    sourcesStatus === "pass"
      ? "pass"
      : destinationTrusted &&
          places.some((p) => TRUSTED_STATUSES.has(p.verificationStatus))
        ? "partial"
        : "fail";

  const planner: DestinationReadiness["planner"] =
    rag === "pass" && issues.length === 0 ? "planner_ready" : "not_ready";

  return {
    identity,
    coordinates,
    attractions,
    accommodation,
    restaurants: restaurantsStatus,
    experiences: experiencesStatus,
    events: eventsStatus,
    sources: sourcesStatus,
    images: imagesStatus,
    rag,
    planner,
  };
}
