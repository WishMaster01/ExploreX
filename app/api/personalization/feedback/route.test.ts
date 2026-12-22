import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-user", () => ({ getOrCreateCurrentUser: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    trip: { findFirst: vi.fn() },
    personalizationSignal: { create: vi.fn(), deleteMany: vi.fn() },
    $transaction: vi.fn(async (operation: (tx: unknown) => unknown) =>
      operation({
        personalizationSignal: {
          create: vi.fn().mockResolvedValue({}),
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        $executeRaw: vi.fn().mockResolvedValue(0),
      }),
    ),
  },
}));

import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import { POST } from "./route";

describe("personalization feedback ownership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrCreateCurrentUser).mockResolvedValue({
      id: "owner-a",
    } as Awaited<ReturnType<typeof getOrCreateCurrentUser>>);
  });

  it("rejects a trip reference that is not owned by the current user", async () => {
    vi.mocked(prisma.trip.findFirst).mockResolvedValueOnce(null);
    const response = await POST(
      new Request("https://example.test/api/personalization/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category: "heritage",
          action: "completed_trip",
          tripId: "other-user-trip",
        }),
      }),
    );
    expect(response.status).toBe(404);
    expect(prisma.trip.findFirst).toHaveBeenCalledWith({
      where: { id: "other-user-trip", userId: "owner-a" },
      select: { id: true },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("persists an explicit high-confidence rating in a bounded transaction", async () => {
    const response = await POST(
      new Request("https://example.test/api/personalization/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category: "heritage",
          action: "rating",
          rating: 5,
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });
});
