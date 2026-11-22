import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "./robots";

describe("robots indexing policy", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lets crawlers observe noindex pages while withholding API routes", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://beta.example.org");
    const policy = robots();
    expect(policy.rules).toMatchObject({
      userAgent: "*",
      disallow: ["/api/"],
    });
    expect(policy.sitemap).toBe("https://beta.example.org/sitemap.xml");
  });

  it("does not advertise a sitemap without a configured public origin", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(robots().sitemap).toBeUndefined();
  });
});
