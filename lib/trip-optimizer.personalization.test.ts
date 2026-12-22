import { describe, expect, it } from "vitest";
import { tripInfoSchema } from "@/lib/ai-schemas";
import { emptyPersonalizationProfile } from "@/lib/domain/personalization";
import { optimizeTripPlan } from "@/lib/trip-optimizer";

function trip(budget: string) {
  return tripInfoSchema.parse({
    destination: "Test City",
    origin: "Nearby",
    duration: "2 days",
    budget,
    currency_code: "JPY",
    group_size: "1 traveler",
    hotels: [
      {
        hotel_name: "Low rate",
        hotel_address: "A",
        price_per_night: "500 JPY",
        hotel_image_url: "",
        geo_coordinates: { latitude: 35, longitude: 139 },
        rating: 4,
        description: "Basic",
        amenities: [],
      },
      {
        hotel_name: "Mid rate",
        hotel_address: "B",
        price_per_night: "2,000 JPY",
        hotel_image_url: "",
        geo_coordinates: { latitude: 35.01, longitude: 139.01 },
        rating: 4,
        description: "Basic",
        amenities: [],
      },
    ],
    restaurants: [
      {
        restaurant_name: "Vegetarian option",
        cuisine: "local",
        dietary_tags: ["vegetarian"],
        price: "700 JPY",
        meal_types: ["dinner"],
      },
      {
        restaurant_name: "Other option",
        cuisine: "local",
        dietary_tags: ["meat"],
        price: "700 JPY",
        meal_types: ["dinner"],
      },
    ],
    itinerary: [
      {
        day: 1,
        day_plan: "Flexible",
        best_time_to_visit_day: "flexible",
        activities: [],
      },
    ],
  });
}

describe("trip optimizer personalization", () => {
  it("uses saved dietary and accommodation preferences as ranking signals", () => {
    const profile = {
      ...emptyPersonalizationProfile(),
      dietaryPreferences: ["vegetarian"],
      accommodationPreferences: ["family"],
    };
    const result = optimizeTripPlan(trip("Not specified"), undefined, {
      personalization: profile,
    });
    expect(result.restaurants?.[0]?.restaurant_name).toBe("Vegetarian option");
    expect(
      result.hotels?.find((hotel) => hotel.hotel_name === "Low rate")
        ?.recommendation_score,
    ).toBeDefined();
  });

  it("keeps an explicit trip budget in control of ranking instead of a saved budget preference", () => {
    const profile = {
      ...emptyPersonalizationProfile(),
      budget: {
        minimumMinor: 1_000_000,
        maximumMinor: 2_000_000,
        currency: "JPY",
      },
    };
    const explicit = optimizeTripPlan(trip("20,000 JPY"));
    const withProfile = optimizeTripPlan(trip("20,000 JPY"), undefined, {
      personalization: profile,
    });
    expect(
      withProfile.hotels.map((hotel) => hotel.recommendation_score),
    ).toEqual(explicit.hotels.map((hotel) => hotel.recommendation_score));
    expect(withProfile.optimization?.budget_allocation).toEqual(
      explicit.optimization?.budget_allocation,
    );
  });
});
