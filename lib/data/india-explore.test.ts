import { describe, expect, it } from "vitest";
import placesJson from "../../data/destinations/jaipur-in/places.json";
import { travelPlaceSchema } from "../domain/travel-data-schemas";
import {
  exploreCategories,
  findExploreCategory,
  getDestinationCategoryPlaces,
} from "./india-explore";

describe("India taxonomy discovery", () => {
  it("exposes each category and additional taxonomy tag as an indexable route", () => {
    expect(exploreCategories.length).toBeGreaterThanOrEqual(19);
    expect(findExploreCategory("heritage")?.name).toBe("Heritage");
    expect(findExploreCategory("village_tourism")?.name).toBe(
      "Village tourism",
    );
    expect(findExploreCategory("unlisted-theme")).toBeNull();
  });

  it("filters any destination's places from canonical taxonomy assignments", () => {
    const heritage = findExploreCategory("heritage");
    const beaches = findExploreCategory("beaches");
    const places = travelPlaceSchema.array().parse(placesJson);
    expect(heritage).not.toBeNull();
    expect(
      getDestinationCategoryPlaces(places, heritage!).map(({ name }) => name),
    ).toEqual(
      expect.arrayContaining([
        "Amber Palace",
        "City Palace Museum",
        "Jantar Mantar, Jaipur",
        "Hawa Mahal",
        "Nahargarh Fort",
      ]),
    );
    expect(getDestinationCategoryPlaces(places, beaches!)).toEqual([]);
  });
});
