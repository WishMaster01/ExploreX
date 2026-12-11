import { beforeEach, describe, expect, it, vi } from "vitest";

const { deleteClerkUser } = vi.hoisted(() => ({ deleteClerkUser: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: vi.fn(async () => ({ users: { deleteUser: deleteClerkUser } })),
}));
vi.mock("@/lib/auth-user", () => ({ getOrCreateCurrentUser: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/db", () => ({ prisma: { user: { delete: vi.fn() } } }));
vi.mock("@/lib/observability/server-logger", () => ({
  serverLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { getOrCreateCurrentUser } from "@/lib/auth-user";
import { prisma } from "@/lib/db";
import { DELETE } from "./route";

describe("DELETE /api/users ownership and provider boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrCreateCurrentUser).mockResolvedValue({
      id: "local-user-a",
      clerkUserId: "clerk-user-a",
      email: "a@example.test",
    } as never);
  });

  const request = (origin = "https://app.example.test") =>
    new Request("https://app.example.test/api/users", {
      method: "DELETE",
      headers: { origin },
    });

  it("deletes only the signed-in Clerk identity and its local user row", async () => {
    const response = await DELETE(request());
    expect(response.status).toBe(200);
    expect(deleteClerkUser).toHaveBeenCalledWith("clerk-user-a");
    expect(prisma.user.delete).toHaveBeenCalledWith({
      where: { id: "local-user-a" },
    });
  });

  it("rejects cross-origin requests before deletion", async () => {
    const response = await DELETE(request("https://attacker.example"));
    expect(response.status).toBe(403);
    expect(deleteClerkUser).not.toHaveBeenCalled();
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it("does not delete local data if Clerk deletion fails", async () => {
    deleteClerkUser.mockRejectedValueOnce(new Error("provider unavailable"));
    const response = await DELETE(request());
    expect(response.status).toBe(500);
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests", async () => {
    vi.mocked(getOrCreateCurrentUser).mockResolvedValueOnce(null);
    const response = await DELETE(request());
    expect(response.status).toBe(401);
    expect(deleteClerkUser).not.toHaveBeenCalled();
  });
});
