import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-user", () => ({ getOrCreateCurrentUser: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    communityDiscovery: { findFirst: vi.fn() },
    savedDiscovery: { upsert: vi.fn(), deleteMany: vi.fn(), count: vi.fn() },
    personalizationSignal: {
      findFirst: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import { POST } from "./route";

describe("community discovery personalization signals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrCreateCurrentUser).mockResolvedValue({
      id: "owner-a",
    } as Awaited<ReturnType<typeof getOrCreateCurrentUser>>);
    vi.mocked(prisma.communityDiscovery.findFirst).mockResolvedValue({
      id: "discovery-a",
      category: "food",
    } as never);
    vi.mocked(prisma.personalizationSignal.findFirst).mockResolvedValue(null);
  });

  it("records an approved saved discovery as a low-confidence signal", async () => {
    const response = await POST(
      new Request("https://example.test/api/discoveries/discovery-a/signals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "save" }),
      }),
      { params: Promise.resolve({ id: "discovery-a" }) },
    );
    expect(response.status).toBe(200);
    expect(prisma.personalizationSignal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "owner-a",
        source: "COMMUNITY_SAVED",
        category: "food",
        confidence: 0.2,
      }),
    });
  });
});
