import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { testPlan } from "@/lib/agent-planner/test-fixtures";
import { transformTripToDisplay } from "@/lib/trip-transform";
import { BudgetPanel } from "@/app/create-new-trip/_components/itinerary-panels/budget";
import {
  explanationForActivity,
  hasImageAttribution,
  priceLabel,
  trustLabel,
} from "./provenance-display";

describe("itinerary evidence presentation", () => {
  it("uses user-facing trust and price labels", () => {
    expect(
      trustLabel({ source: "VERIFIED", provider: null, retrievedAt: null }),
    ).toBe("Verified source");
    expect(
      trustLabel({
        source: "PROVIDER_SOURCED",
        provider: "Maps",
        retrievedAt: null,
      }),
    ).toBe("Provider sourced");
    expect(
      trustLabel({
        source: "COMMUNITY_VERIFIED",
        provider: "Uncovered",
        retrievedAt: null,
      }),
    ).toBe("Community verified");
    expect(
      trustLabel({ source: "AI_GENERATED", provider: null, retrievedAt: null }),
    ).toBe("Needs verification");
    expect(priceLabel("DYNAMIC")).toContain("Dynamic");
    expect(priceLabel("UNAVAILABLE")).toBe("Price unavailable");
  });

  it("shows concise factors and requires attribution metadata for photos", () => {
    expect(
      explanationForActivity({
        interests: ["heritage"],
        name: "Old Heritage Fort",
        details: "Museum",
        previousDistanceKm: 2,
      }),
    ).toContain("heritage");
    expect(
      hasImageAttribution({
        sourceUrl: "https://images.example.org/fort.jpg",
        attribution: "Photographer",
        license: "CC BY 4.0",
        subjectId: "fort-1",
      }),
    ).toBe(true);
    expect(
      hasImageAttribution({ sourceUrl: "https://images.example.org/fort.jpg" }),
    ).toBe(false);
  });

  it("does not invent imagery and presents budget values as estimates", () => {
    const display = transformTripToDisplay(testPlan);
    expect(display.heroImage).toBe("");
    expect(display.days[0]?.segments[0]?.image).toBe("");
    expect(display.hotels[0]?.image).toBe("");
    expect(display.estimatedTotal).toMatch(/0/);
    expect(display.budgetBreakdown).toEqual([]);
    const markup = renderToStaticMarkup(
      React.createElement(BudgetPanel, { trip: display }),
    );
    expect(markup).toContain("Estimated total allocation");
    expect(markup).toContain("A category breakdown is unavailable");
    expect(markup).toContain("not a live quote");
  });
});
