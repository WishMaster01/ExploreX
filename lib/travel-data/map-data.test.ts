import { describe, expect, it } from "vitest";
import type { TripInfo } from "@/lib/domain/types";
import { buildMapMarkers } from "@/lib/trip-transform";
import { providerRouteLines } from "./map-data";

describe("verified itinerary map data", () => {
  it("creates markers only for coordinates with verified source references", () => {
    const trip = {
      hotels: [],
      restaurants: [],
      itinerary: [
        {
          day: 1,
          activities: [
            {
              place_name: "Sourced Museum",
              geo_coordinates: { latitude: 26.9, longitude: 75.8 },
              source_metadata: {
                source: "PROVIDER_SOURCED",
                trustLevel: "PROVIDER_SOURCED",
                provider: "test-source",
                retrievedAt: new Date().toISOString(),
                sourceRefs: ["museum-record"],
              },
            },
            {
              place_name: "Generated Coordinates",
              geo_coordinates: { latitude: 26.91, longitude: 75.81 },
              source_metadata: {
                source: "AI_GENERATED",
                trustLevel: "AI_GENERATED",
                provider: "test-model",
                retrievedAt: null,
                sourceRefs: [],
              },
            },
          ],
        },
      ],
    } as unknown as TripInfo;
    expect(buildMapMarkers(trip)).toMatchObject([
      {
        label: "Sourced Museum",
        trustLevel: "PROVIDER_SOURCED",
        sourceRefs: ["museum-record"],
      },
    ]);
  });

  it("keeps provider route lines in their day and itinerary sequence", () => {
    const lines = providerRouteLines([
      {
        day: 1,
        title: "Day one",
        best: "Morning",
        route: "",
        segments: [
          {
            period: "Morning",
            title: "First",
            image: "",
            detail: "",
            cost: "",
            duration: "",
            address: "",
            routeStatus: "PROVIDER_ROUTE",
            routeGeometry: [
              { latitude: 26.9, longitude: 75.8 },
              { latitude: 26.91, longitude: 75.81 },
            ],
          },
          {
            period: "Afternoon",
            title: "Second",
            image: "",
            detail: "",
            cost: "",
            duration: "",
            address: "",
            routeStatus: "FALLBACK",
            routeGeometry: [{ latitude: 26.92, longitude: 75.82 }],
          },
        ],
      },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.id).toContain("First");
    expect(lines[0]?.coordinates[0]).toEqual({
      latitude: 26.9,
      longitude: 75.8,
    });
  });
});
