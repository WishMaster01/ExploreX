import { describe, expect, it } from "vitest";
import {
  isPlannerEligibleDiscovery,
  rankCommunityEvidence,
  toPlannerDiscoveryEvidence,
  type PlannerDiscoveryRow,
} from "./planner-candidates";

const eligible: PlannerDiscoveryRow = {
  id: "discovery-1",
  title: "Community courtyard walk",
  description: "A user submitted walk with source corroboration.",
  destinationId: "jaipur-in",
  category: "heritage",
  latitude: 26.9,
  longitude: 75.8,
  locationLabel: "Old City",
  estimatedCostMinor: null,
  currencyCode: null,
  durationMinutes: 45,
  sourceUrl: "https://example.org/source",
  accessRestrictions: null,
  sensitiveLocation: false,
  sourceCorroborated: true,
  moderationStatus: "APPROVED",
  moderatedAt: new Date("2026-01-01T00:00:00.000Z"),
  recommendationCount: 3,
  visitReportedCount: 1,
};

describe("planner community candidate trust boundary", () => {
  it("accepts only approved, reviewed, corroborated and located items", () => {
    expect(isPlannerEligibleDiscovery(eligible)).toBe(true);
    expect(
      isPlannerEligibleDiscovery({ ...eligible, moderationStatus: "PENDING" }),
    ).toBe(false);
    expect(
      isPlannerEligibleDiscovery({ ...eligible, sensitiveLocation: true }),
    ).toBe(false);
    expect(
      isPlannerEligibleDiscovery({ ...eligible, sourceCorroborated: false }),
    ).toBe(false);
    expect(isPlannerEligibleDiscovery({ ...eligible, latitude: null })).toBe(
      false,
    );
    expect(toPlannerDiscoveryEvidence(eligible)?.verificationStatus).toBe(
      "COMMUNITY_VERIFIED",
    );
  });

  it("ranks preference-matched discoveries first while retaining provenance", () => {
    const heritage = toPlannerDiscoveryEvidence(eligible)!;
    const food = toPlannerDiscoveryEvidence({
      ...eligible,
      id: "discovery-food",
      title: "Community food walk",
      category: "food",
    })!;
    expect(rankCommunityEvidence([food, heritage], ["heritage"])[0]?.id).toBe(
      heritage.id,
    );
    expect(heritage.sourceUrl).toBe("https://example.org/source");
    expect(heritage.verificationStatus).toBe("COMMUNITY_VERIFIED");
  });
});
