import { describe, expect, it } from "vitest";
import destination from "../../data/destinations/jaipur-in/destination.json";
import places from "../../data/destinations/jaipur-in/places.json";
import hotels from "../../data/destinations/jaipur-in/hotels.json";
import restaurants from "../../data/destinations/jaipur-in/restaurants.json";
import experiences from "../../data/destinations/jaipur-in/experiences.json";
import events from "../../data/destinations/jaipur-in/events.json";
import routes from "../../data/destinations/jaipur-in/routes.json";
import images from "../../data/destinations/jaipur-in/images.json";
import guide from "../../data/destinations/jaipur-in/travel-guide.json";
import seasonal from "../../data/destinations/jaipur-in/seasonal.json";
import manifest from "../../data/destinations/jaipur-in/manifest.json";
import taxonomy from "../../data/catalogs/travel-taxonomy.json";
import sources from "../../data/catalogs/source-registry.json";
import { validateDestinationBundle } from "./destination-validation";
import {
  travelEventSchema,
  travelExperienceSchema,
  travelHotelSchema,
  travelImageSchema,
  travelPlaceSchema,
  travelRestaurantSchema,
  travelSeasonalSchema,
} from "./travel-data-schemas";
import { curatedKnowledgeDocuments } from "../rag/curated-corpus";
import {
  chunkKnowledgeText,
  duplicateKnowledgeDocumentKeys,
} from "../rag/core";

describe("Jaipur canonical destination pack", () => {
  it("validates structured, source-backed destination records and preserves readiness gaps", () => {
    expect(places).toHaveLength(6);
    expect(hotels).toHaveLength(2);
    expect(restaurants).toHaveLength(2);
    expect(experiences).toHaveLength(1);
    expect(events).toHaveLength(2);
    expect(images).toHaveLength(2);
    expect(seasonal.seasons.length).toBeGreaterThan(0);
    expect(travelPlaceSchema.array().safeParse(places).success).toBe(true);
    expect(travelHotelSchema.array().safeParse(hotels).success).toBe(true);
    expect(travelRestaurantSchema.array().safeParse(restaurants).success).toBe(
      true,
    );
    expect(travelExperienceSchema.array().safeParse(experiences).success).toBe(
      true,
    );
    expect(travelEventSchema.array().safeParse(events).success).toBe(true);
    expect(travelImageSchema.array().safeParse(images).success).toBe(true);
    expect(travelSeasonalSchema.safeParse(seasonal).success).toBe(true);
    expect(places.every((place) => place.sourceRefs.length > 0)).toBe(true);
    expect(
      images.every(
        (image) =>
          image.sourceRefs.length > 0 &&
          image.attribution.includes("Wikimedia Commons"),
      ),
    ).toBe(true);
    expect(hotels.every((hotel) => hotel.sourceRefs.length > 0)).toBe(true);
    expect(
      hotels.every((hotel) => hotel.priceSource && hotel.priceFetchedAt),
    ).toBe(true);
    expect(hotels.every((hotel) => hotel.priceRange?.status === "quoted")).toBe(
      true,
    );
    expect(places.every((place) => place.description && place.name)).toBe(true);
    expect(
      events.every((event) => event.eventStatus === "dates_unconfirmed"),
    ).toBe(true);
    expect(
      events.every((event) =>
        event.occurrences.some((occurrence) =>
          occurrence.startsAt.startsWith("2030-"),
        ),
      ),
    ).toBe(true);

    const result = validateDestinationBundle({
      destinationId: "jaipur-in",
      destination,
      places,
      hotels,
      restaurants,
      experiences,
      events,
      routes,
      images,
      travelGuide: guide,
      taxonomy,
      sources,
      knownDestinationIds: new Set(["jaipur-in"]),
    });
    expect(result.issues).toEqual([]);
    expect(result.duplicates).toEqual([]);
    expect(result.readiness.planner).toBe("not_ready");
    expect(manifest.readiness.planner).toBe("not_ready");
    expect(result.readiness.rag).toBe("partial");
    expect(result.readiness.attractions).toBe("pass");
    expect(result.readiness.images).toBe("pass");
  });

  it("generates unique source-backed Jaipur RAG documents and ingestible chunks", () => {
    const documents = curatedKnowledgeDocuments.filter(
      (document) => document.destinationId === "jaipur-in",
    );
    expect(documents.length).toBeGreaterThanOrEqual(12);
    expect(
      documents.some((document) =>
        document.factTypes.includes("place_coordinates"),
      ),
    ).toBe(true);
    expect(
      documents.some(
        (document) => document.verificationStatus === "AI_GENERATED",
      ),
    ).toBe(false);
    expect(duplicateKnowledgeDocumentKeys(documents).size).toBe(0);
    expect(
      documents.every(
        (document) => chunkKnowledgeText(document.content).length > 0,
      ),
    ).toBe(true);
  });
});
