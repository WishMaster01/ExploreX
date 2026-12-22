import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("personalization account lifecycle migration", () => {
  it("cascades profile, signal, and private embedding deletion from the owning account", async () => {
    const migration = await readFile(
      new URL(
        "../../prisma/migrations/20261219000000_phase11_personalization/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    expect(
      (migration.match(/REFERENCES "users"\("id"\) ON DELETE CASCADE/g) ?? [])
        .length,
    ).toBe(3);
    expect(migration).toContain('REFERENCES "trips"("id") ON DELETE CASCADE');
    expect(migration).toContain("CHECK (\"privacyScope\" = 'USER_PRIVATE')");
    expect(migration).toContain('CHECK ("embeddingDimension" = 1536)');
  });
});
