import { describe, expect, it } from "vitest";
import {
  emptyPersonalizationProfile,
  feedbackSignalFor,
  inferredTravelSignals,
  personalizationPreferenceScore,
  personalizationProfileSchema,
  passiveTravelSignal,
  profileEmbeddingText,
  profileEmbeddingVersionMatches,
} from "./personalization";

describe("personalization domain", () => {
  it("validates profile fields and rejects inconsistent budget and duration ranges", () => {
    expect(
      personalizationProfileSchema.safeParse({ preferredThemes: ["heritage"] })
        .success,
    ).toBe(true);
    expect(
      personalizationProfileSchema.safeParse({
        budget: { minimumMinor: 900, maximumMinor: 100, currency: "INR" },
      }).success,
    ).toBe(false);
    expect(
      personalizationProfileSchema.safeParse({
        tripDurationDays: { min: 9, max: 2 },
      }).success,
    ).toBe(false);
    expect(
      personalizationProfileSchema.safeParse({ medicalCondition: "..." })
        .success,
    ).toBe(false);
  });

  it("embeds only the allowlisted travel interests, excluding sensitive and account details", () => {
    const profile = personalizationProfileSchema.parse({
      preferredThemes: ["heritage"],
      preferredActivities: ["walking tours"],
      dietaryPreferences: ["gluten-free"],
      accessibilityPreferences: ["wheelchair access"],
      budget: { minimumMinor: 5000, maximumMinor: 10000, currency: "INR" },
    });
    const text = profileEmbeddingText(profile);
    expect(text).toContain("heritage");
    expect(text).toContain("walking tours");
    expect(text).not.toContain("gluten-free");
    expect(text).not.toContain("wheelchair");
    expect(text).not.toContain("10000");
    expect(emptyPersonalizationProfile().preferredThemes).toEqual([]);
  });

  it("weights explicit ratings more than dismissals and decays old signals", () => {
    const now = Date.now();
    const signals = inferredTravelSignals(
      [
        {
          category: "heritage",
          polarity: 1,
          confidence: 0.85,
          occurredAt: new Date(now),
        },
        {
          category: "crowds",
          polarity: -1,
          confidence: 0.3,
          occurredAt: new Date(now),
        },
        {
          category: "food",
          polarity: 1,
          confidence: 0.85,
          occurredAt: new Date(now - 365 * 86_400_000),
        },
      ],
      now,
    );
    expect(
      signals.find((item) => item.category === "heritage")!.score,
    ).toBeGreaterThan(0.2);
    expect(
      Math.abs(signals.find((item) => item.category === "crowds")!.score),
    ).toBeLessThan(0.2);
    expect(
      signals.find((item) => item.category === "food")!.score,
    ).toBeLessThan(signals.find((item) => item.category === "heritage")!.score);
  });

  it("changes only preference ordering with a capped preference tie-break score", () => {
    const base = {
      title: "Heritage museum",
      content: "Gallery and historic collection",
      categoryIds: ["museum"],
    };
    expect(
      personalizationPreferenceScore(base, ["heritage"], []),
    ).toBeGreaterThan(0);
    expect(personalizationPreferenceScore(base, [], ["museum"])).toBeLessThan(
      0,
    );
    expect(
      personalizationPreferenceScore(base, Array(20).fill("museum"), []),
    ).toBeLessThanOrEqual(0.15);
  });

  it("invalidates embeddings when model, dimensions, or profile hash changes", () => {
    const expected = {
      contentHash: "new-content",
      model: "model-v2",
      dimensions: 1536,
    };
    expect(profileEmbeddingVersionMatches(expected, expected)).toBe(true);
    expect(
      profileEmbeddingVersionMatches(
        { ...expected, model: "model-v1" },
        expected,
      ),
    ).toBe(false);
    expect(
      profileEmbeddingVersionMatches(
        { ...expected, dimensions: 768 },
        expected,
      ),
    ).toBe(false);
    expect(profileEmbeddingVersionMatches(null, expected)).toBe(false);
  });

  it("keeps explicit ratings stronger than passive dismissal signals", () => {
    expect(feedbackSignalFor("rating", 5).confidence).toBeGreaterThan(
      feedbackSignalFor("dismissed").confidence,
    );
    expect(feedbackSignalFor("rating", 1).polarity).toBe(-1);
    expect(feedbackSignalFor("rating", 3).polarity).toBe(0);
  });

  it("weights saved trips and community discoveries as weak explicit signals", () => {
    expect(passiveTravelSignal("SAVED_TRIP").confidence).toBeLessThan(
      feedbackSignalFor("rating", 5).confidence,
    );
    expect(passiveTravelSignal("COMMUNITY_SAVED").confidence).toBeLessThan(
      feedbackSignalFor("rating", 5).confidence,
    );
  });
});
