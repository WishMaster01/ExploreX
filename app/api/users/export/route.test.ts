import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-user", () => ({ getOrCreateCurrentUser: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    trip: { findMany: vi.fn().mockResolvedValue([]) },
    analyticsEvent: { findMany: vi.fn().mockResolvedValue([]) },
    reminder: { findMany: vi.fn().mockResolvedValue([]) },
    savedCity: { findMany: vi.fn().mockResolvedValue([]) },
    communityDiscovery: { findMany: vi.fn().mockResolvedValue([]) },
    savedDiscovery: { findMany: vi.fn().mockResolvedValue([]) },
    discoverySignal: { findMany: vi.fn().mockResolvedValue([]) },
    discoveryFeedback: { findMany: vi.fn().mockResolvedValue([]) },
    communityTripFeedback: { findMany: vi.fn().mockResolvedValue([]) },
    knowledgeDocument: { findMany: vi.fn().mockResolvedValue([]) },
    agentRun: { findMany: vi.fn().mockResolvedValue([]) },
    personalizationProfile: { findUnique: vi.fn().mockResolvedValue(null) },
    personalizationSignal: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock("@/lib/observability/server-logger", () => ({
  serverLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import { GET } from "./route";

describe("account data export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrCreateCurrentUser).mockResolvedValue({
      id: "user-a",
      email: "a@example.com",
      name: "A",
      imageUrl: null,
      subscription: "free",
      createdAt: new Date("2026-01-01T00:00:00Z"),
    } as Awaited<ReturnType<typeof getOrCreateCurrentUser>>);
  });

  it("exports only owner-scoped records and prevents caching", async () => {
    vi.mocked(prisma.trip.findMany).mockResolvedValueOnce([
      {
        id: "trip-a",
        destination: "Jaipur",
        origin: "Delhi",
        budget: "15000 INR",
        duration: "3 days",
        groupSize: "2",
        plan: {
          travel_style: "budget",
          interests: ["heritage"],
          dietary_preferences: ["vegetarian"],
        },
      },
    ] as never);
    const response = await GET(
      new Request("https://example.test/api/users/export"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    for (const model of [
      prisma.trip,
      prisma.reminder,
      prisma.savedCity,
      prisma.savedDiscovery,
      prisma.discoverySignal,
      prisma.discoveryFeedback,
      prisma.communityTripFeedback,
      prisma.agentRun,
    ]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: "user-a" } }),
      );
    }
    expect(prisma.communityDiscovery.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { contributorId: "user-a" } }),
    );
    expect(prisma.knowledgeDocument.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerId: "user-a", visibility: "PRIVATE" },
      }),
    );
    expect(prisma.analyticsEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user-a" } }),
    );
    const tripQuery = vi.mocked(prisma.trip.findMany).mock.calls.at(-1)?.[0];
    expect(tripQuery?.select).toMatchObject({
      hotels: true,
      days: { include: { activities: true } },
      itineraryItems: true,
    });
    expect(tripQuery?.select).not.toHaveProperty("shareTokenHash");
    const body = await response.json();
    expect(body.excluded).toContain("shared-link token hashes");
    expect(JSON.stringify(body)).not.toContain("shareTokenHash");
    expect(body.excluded).not.toContain("analytics events");
    expect(body.preferences).toMatchObject([
      {
        tripId: "trip-a",
        travelStyle: "budget",
        interests: ["heritage"],
        dietaryPreferences: ["vegetarian"],
      },
    ]);
  });

  it("rejects unauthenticated export requests", async () => {
    vi.mocked(getOrCreateCurrentUser).mockResolvedValueOnce(null);
    const response = await GET(
      new Request("https://example.test/api/users/export"),
    );
    expect(response.status).toBe(401);
    expect(prisma.trip.findMany).not.toHaveBeenCalled();
  });
});
