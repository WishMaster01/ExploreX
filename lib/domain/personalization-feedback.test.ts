import { describe, expect, it } from "vitest";
import { travelFeedbackSchema } from "./personalization";

describe("personalization feedback contract", () => {
  it("requires explicit rating values and trip reference for completion feedback", () => {
    expect(
      travelFeedbackSchema.safeParse({ category: "food", action: "rating" })
        .success,
    ).toBe(false);
    expect(
      travelFeedbackSchema.safeParse({
        category: "food",
        action: "rating",
        rating: 5,
      }).success,
    ).toBe(true);
    expect(
      travelFeedbackSchema.safeParse({
        category: "heritage",
        action: "completed_trip",
      }).success,
    ).toBe(false);
    expect(
      travelFeedbackSchema.safeParse({
        category: "heritage",
        action: "completed_trip",
        tripId: "owned-trip",
      }).success,
    ).toBe(true);
  });
});
