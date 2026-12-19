import { describe, expect, it } from "vitest";
import rawTaxonomy from "../../data/catalogs/travel-taxonomy.json";
import rawSources from "../../data/catalogs/source-registry.json";
import {
  travelDestinationManifestSchema,
  travelDestinationSchema,
  travelEventSchema,
  travelExperienceSchema,
  travelHotelSchema,
  travelPlaceSchema,
  travelProvenanceSchema,
  travelRestaurantSchema,
} from "./travel-data-schemas";
import { validateDestinationBundle } from "./destination-validation";

const verifiedProvenance = {
  status: "VERIFIED" as const,
  provider: "Fixture Official Tourism Board",
  providerRecordId: "fixture-rec-1",
  sourceUrl: "https://www.tourism.rajasthan.gov.in/jaipur.html",
  license: "Attribution required",
  attribution: "Fixture Tourism Board",
  fetchedAt: "2026-11-01T10:00:00Z",
  lastVerifiedAt: "2026-11-01",
  verificationNotes: ["Synthetic test fixture; not a real travel listing."],
};

const aiProvenance = {
  ...verifiedProvenance,
  status: "AI_GENERATED" as const,
  sourceUrl: null,
  providerRecordId: null,
  lastVerifiedAt: null,
};

const baseRecord = {
  id: "fixture-item-1",
  destinationId: "fixture-city",
  categoryIds: ["heritage"],
  sourceRefs: ["rajasthan-tourism-jaipur"],
  verificationStatus: "VERIFIED" as const,
  provenance: verifiedProvenance,
  lastVerifiedAt: "2026-11-01",
};

const validDestination = {
  id: "fixture-city",
  label: "Fixture City, State, Country",
  name: "Fixture City",
  destinationType: "city" as const,
  countryCode: "IN",
  city: "Fixture City",
  state: "Fixture State",
  country: "India",
  parentDestinationId: null,
  aliases: ["Test City"],
  coordinates: { latitude: 26.9124, longitude: 75.7873 },
  timeZone: "Asia/Kolkata",
  shortDescription: "Synthetic fixture destination for contract tests.",
  popularity: 80,
  categoryIds: ["heritage"],
  sourceRefs: ["rajasthan-tourism-jaipur"],
  status: "VERIFIED" as const,
  lastVerifiedAt: "2026-11-01",
  provenance: verifiedProvenance,
};

const validGuide = {
  id: "fixture-city-guide",
  destinationId: "fixture-city",
  overview: "Synthetic travel guide fixture.",
  bestTimeToVisit: [],
  factualClaims: [],
  editorialAdvice: [],
  transportAdvice: [],
  localEtiquette: [],
  safetyGuidance: [],
  accessibilityNotes: [],
  budgetGuidance: [],
  categoryIds: ["heritage"],
  sourceRefs: ["rajasthan-tourism-jaipur"],
  verificationStatus: "VERIFIED" as const,
  provenance: verifiedProvenance,
  lastVerifiedAt: "2026-11-01",
};

function makePlace(index: number) {
  return {
    ...baseRecord,
    id: `fixture-place-${index}`,
    name: `Fixture Monument ${index}`,
    placeType: "attraction" as const,
    description: "Historic monument fixture.",
    address: `${index} Heritage Road, Fixture City`,
    coordinates: {
      latitude: 26.91 + index * 0.01,
      longitude: 75.78 + index * 0.01,
    },
  };
}

function makeHotel(index: number) {
  return {
    ...baseRecord,
    id: `fixture-hotel-${index}`,
    name: `Fixture Stay ${index}`,
    accommodationType: "hotel" as const,
    address: `${index} Stay Avenue, Fixture City`,
    coordinates: { latitude: 26.92, longitude: 75.79 },
    rating: 4.5,
    currency: "INR",
    priceRange: { minimum: 2500, maximum: 5000, status: "estimated" as const },
  };
}

function makeRestaurant(index: number) {
  return {
    ...baseRecord,
    id: `fixture-restaurant-${index}`,
    name: `Fixture Kitchen ${index}`,
    cuisineTags: ["street-food"],
    address: `${index} Spice Lane, Fixture City`,
    coordinates: { latitude: 26.93, longitude: 75.8 },
  };
}

describe("universal destination contracts and validation", () => {
  it("validates destination schema, coordinates, and timezone", () => {
    expect(travelDestinationSchema.safeParse(validDestination).success).toBe(
      true,
    );
    expect(
      travelDestinationSchema.safeParse({
        ...validDestination,
        coordinates: { latitude: 95, longitude: 75 },
      }).success,
    ).toBe(false);
    expect(
      travelDestinationSchema.safeParse({
        ...validDestination,
        timeZone: "Mars/Olympus_Mons",
      }).success,
    ).toBe(false);
  });

  it("validates place schema and detects contradictory openingHours and closedDays", () => {
    const place = {
      ...makePlace(1),
      openingHours: { monday: "09:00-17:00" },
      closedDays: ["tuesday"],
      ticketPrice: { amount: 200, currency: "INR", status: "quoted" as const },
    };
    expect(travelPlaceSchema.safeParse(place).success).toBe(true);
    expect(
      travelPlaceSchema.safeParse({
        ...place,
        closedDays: ["Monday"],
      }).success,
    ).toBe(false);
    expect(
      travelPlaceSchema.safeParse({
        ...place,
        openingHours: { monday: "09:00-09:00" },
      }).success,
    ).toBe(false);
    expect(
      travelPlaceSchema.safeParse({
        ...place,
        officialUrl: "http://insecure.example.com",
      }).success,
    ).toBe(false);
  });

  it("validates hotel pricing, currency, and availability rules", () => {
    expect(
      travelHotelSchema.safeParse({
        ...makeHotel(1),
        priceRange: null,
        sourceRefs: [],
      }).success,
    ).toBe(true);
    expect(
      travelHotelSchema.safeParse({
        ...makeHotel(1),
        priceSource: "rajasthan-tourism-jaipur",
        priceFetchedAt: "2026-11-01T10:00:00Z",
        sourceRefs: ["rajasthan-tourism-jaipur"],
        currency: null,
      }).success,
    ).toBe(false);
    expect(
      travelHotelSchema.safeParse({
        ...makeHotel(1),
        priceSource: "rajasthan-tourism-jaipur",
        priceFetchedAt: "2026-11-01T10:00:00Z",
        sourceRefs: ["rajasthan-tourism-jaipur"],
        priceRange: { minimum: 6000, maximum: 3000, status: "estimated" },
      }).success,
    ).toBe(false);
    expect(
      travelHotelSchema.safeParse({
        ...makeHotel(1),
        priceSource: "rajasthan-tourism-jaipur",
        priceFetchedAt: "2026-11-01T10:00:00Z",
        sourceRefs: [],
        bookingUrl: "https://example.com/book",
      }).success,
    ).toBe(false);
  });

  it("validates restaurant schema, prices, and contradictory hours", () => {
    const restaurant = {
      ...makeRestaurant(1),
      openingHours: { fri: "11:00-23:00" },
      priceRange: { minimum: 300, maximum: 800, status: "estimated" as const },
      currency: "INR",
    };
    expect(travelRestaurantSchema.safeParse(restaurant).success).toBe(true);
    expect(
      travelRestaurantSchema.safeParse({
        ...restaurant,
        currency: null,
      }).success,
    ).toBe(false);
    expect(
      travelRestaurantSchema.safeParse({
        ...restaurant,
        openingHours: { fri: "25:00-26:00" },
      }).success,
    ).toBe(false);
  });

  it("validates experience and event schemas", () => {
    expect(
      travelExperienceSchema.safeParse({
        ...baseRecord,
        id: "fixture-exp-1",
        title: "Heritage Walk",
        activityType: "walking_tour",
        durationMinutes: 120,
        price: { amount: 500, currency: "INR", status: "quoted" },
      }).success,
    ).toBe(true);

    expect(
      travelEventSchema.safeParse({
        ...baseRecord,
        id: "fixture-evt-1",
        title: "Literature Festival",
        startsAt: "2026-11-10T09:00:00Z",
        endsAt: "2026-11-12T18:00:00Z",
        timeZone: "Asia/Kolkata",
        venueRef: null,
        venue: "Diggi Palace Grounds",
        coordinates: { latitude: 26.905, longitude: 75.81 },
        organizer: "Fixture Arts",
        eventStatus: "confirmed",
        dateClassification: "one_time",
      }).success,
    ).toBe(true);
  });

  it("enforces provenance rules and rejects unsupported trust statuses", () => {
    expect(
      travelProvenanceSchema.safeParse({
        ...verifiedProvenance,
        sourceUrl: null,
        providerRecordId: null,
      }).success,
    ).toBe(false);
    expect(
      travelProvenanceSchema.safeParse({
        ...verifiedProvenance,
        status: "TRUSTED_MAGIC",
      }).success,
    ).toBe(false);
    expect(
      travelPlaceSchema.safeParse({
        ...makePlace(1),
        verificationStatus: "VERIFIED",
        provenance: aiProvenance,
      }).success,
    ).toBe(false);
  });

  it("detects duplicate places, hotels, restaurants, invalid coordinates, stale dates, and unknown categories", () => {
    const result = validateDestinationBundle({
      destinationId: "fixture-city",
      destination: validDestination,
      places: [
        makePlace(1),
        { ...makePlace(2), name: "Fixture Monument 1" },
        {
          ...makePlace(3),
          coordinates: { latitude: 0, longitude: 0 },
          categoryIds: ["nonexistent_category"],
          lastVerifiedAt: "2020-01-01",
          provenance: { ...verifiedProvenance, lastVerifiedAt: "2020-01-01" },
        },
      ],
      hotels: [
        {
          ...makeHotel(1),
          priceSource: "rajasthan-tourism-jaipur",
          priceFetchedAt: "2026-11-01T10:00:00Z",
          sourceRefs: ["rajasthan-tourism-jaipur"],
        },
        {
          ...makeHotel(2),
          name: "fixture-stay 1",
          priceSource: "rajasthan-tourism-jaipur",
          priceFetchedAt: "2026-11-01T10:00:00Z",
          sourceRefs: ["rajasthan-tourism-jaipur"],
        },
      ],
      restaurants: [
        makeRestaurant(1),
        { ...makeRestaurant(2), name: "FIXTURE KITCHEN 1" },
      ],
      experiences: [],
      events: [],
      routes: [],
      travelGuide: validGuide,
      taxonomy: rawTaxonomy,
      sources: rawSources,
      nowMs: Date.parse("2026-12-04T00:00:00Z"),
    });

    expect(result.valid).toBe(false);
    expect(result.duplicates).toHaveLength(3);
    expect(result.staleRecordIds).toContain("fixture-place-3");
    expect(result.issues.some((i) => i.path === "coordinates")).toBe(true);
    expect(result.issues.some((i) => i.path === "categoryIds")).toBe(true);
    expect(result.readiness.planner).toBe("not_ready");
  });

  it("blocks AI_GENERATED records from achieving rag or planner_ready status", () => {
    const aiPlaces = [1, 2, 3].map((idx) => ({
      ...makePlace(idx),
      verificationStatus: "AI_GENERATED" as const,
      provenance: aiProvenance,
      lastVerifiedAt: null,
      sourceRefs: [],
    }));
    const aiHotels = [
      {
        ...makeHotel(1),
        priceRange: null,
        verificationStatus: "AI_GENERATED" as const,
        provenance: aiProvenance,
        lastVerifiedAt: null,
        sourceRefs: [],
      },
    ];
    const result = validateDestinationBundle({
      destinationId: "fixture-city",
      destination: validDestination,
      places: aiPlaces,
      hotels: aiHotels,
      restaurants: [],
      experiences: [],
      events: [],
      routes: [],
      travelGuide: validGuide,
      taxonomy: rawTaxonomy,
      sources: rawSources,
    });

    expect(result.valid).toBe(true);
    expect(result.readiness.attractions).toBe("partial");
    expect(result.readiness.accommodation).toBe("partial");
    expect(result.readiness.rag).toBe("fail");
    expect(result.readiness.planner).toBe("not_ready");
  });

  it("computes granular planner_ready status when all required datasets are verified and valid", () => {
    const result = validateDestinationBundle({
      destinationId: "fixture-city",
      destination: validDestination,
      places: [makePlace(1), makePlace(2), makePlace(3)],
      hotels: [
        {
          ...makeHotel(1),
          priceSource: "rajasthan-tourism-jaipur",
          priceFetchedAt: "2026-11-01T10:00:00Z",
          sourceRefs: ["rajasthan-tourism-jaipur"],
        },
      ],
      restaurants: [makeRestaurant(1)],
      experiences: [
        {
          ...baseRecord,
          id: "fixture-exp-1",
          title: "Heritage Walk",
          activityType: "walking_tour",
        },
      ],
      events: [],
      routes: [],
      images: [
        {
          ...baseRecord,
          id: "fixture-img-1",
          entityType: "place",
          entityId: "fixture-place-1",
          url: "https://www.tourism.rajasthan.gov.in/images/fixture.jpg",
          alt: "Fixture monument exterior",
          attribution: "Fixture Tourism Board",
          license: "Attribution required",
        },
      ],
      travelGuide: validGuide,
      taxonomy: rawTaxonomy,
      sources: rawSources,
      nowMs: Date.parse("2026-12-04T00:00:00Z"),
    });

    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.readiness).toEqual({
      identity: "pass",
      coordinates: "pass",
      attractions: "pass",
      accommodation: "pass",
      restaurants: "pass",
      experiences: "pass",
      events: "fail",
      sources: "pass",
      images: "pass",
      rag: "pass",
      planner: "planner_ready",
    });

    const manifestCandidate = {
      schemaVersion: "1.0.0",
      destinationId: "fixture-city",
      generatedAt: "2026-12-04T04:00:00.000Z",
      datasets: {},
      recordCounts: { destination: 1, places: 3, hotels: 1, restaurants: 1 },
      sourceRefs: ["rajasthan-tourism-jaipur"],
      coverageStatus: "good",
      validationStatus: "valid",
      issues: [],
      lastSuccessfulImportAt: null,
      readiness: result.readiness,
    };
    expect(
      travelDestinationManifestSchema.safeParse(manifestCandidate).success,
    ).toBe(true);
  });
});
