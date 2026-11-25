import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-user", () => ({
  getOrCreateCurrentUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    savedCity: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/observability/server-logger", () => ({
  serverLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { Role } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db";
import { GET, POST } from "./route";

describe("saved city route ownership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrCreateCurrentUser).mockResolvedValue({
      id: "user-a",
      clerkUserId: "clerk-a",
      email: "a@example.com",
      name: "User A",
      imageUrl: null,
      subscription: "free",
      role: Role.USER,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as Awaited<ReturnType<typeof getOrCreateCurrentUser>>);
    vi.mocked(prisma.savedCity.findMany).mockResolvedValue([]);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("only reads saved cities for the authenticated account", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(prisma.savedCity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user-a" } }),
    );
  });

  it("returns legacy city names without unverified guide content", async () => {
    vi.mocked(prisma.savedCity.findMany).mockResolvedValueOnce([
      {
        citySlug: "rome",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        city: { name: "Rome", country: "Italy" },
      },
    ] as never);
    const response = await GET();
    const body = await response.json();
    expect(body.savedCities).toEqual([
      expect.objectContaining({
        slug: "rome",
        name: "Rome",
        detailsStatus: "UNVERIFIED_LEGACY_GUIDE",
      }),
    ]);
    expect(body.savedCities[0]).not.toHaveProperty("tagline");
    expect(body.savedCities[0]).not.toHaveProperty("places");
  });

  it("does not persist unreviewed city-guide content in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await POST(
      new Request("https://example.test/api/saved-cities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: "rome" }),
      }),
    );
    expect(response.status).toBe(503);
  });
});
