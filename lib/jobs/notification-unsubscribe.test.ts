import { describe, expect, it } from "vitest";
import {
  createMarketingUnsubscribeToken,
  createMarketingUnsubscribeUrl,
  marketingUnsubscribeHeaders,
  verifyMarketingUnsubscribeToken,
} from "./notification-unsubscribe";

describe("signed marketing unsubscribe links", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  const secret = "phase10-notification-unsubscribe-test-secret";

  it("creates an HTTPS one-click URL and verifies its account binding", () => {
    const url = new URL(
      createMarketingUnsubscribeUrl(
        "user_123",
        "https://explorex.example",
        secret,
        now,
      ),
    );
    expect(url.pathname).toBe("/api/notifications/unsubscribe");
    expect(
      verifyMarketingUnsubscribeToken(
        url.searchParams.get("token")!,
        secret,
        now,
      ),
    ).toBe("user_123");
    expect(marketingUnsubscribeHeaders(url.toString())).toMatchObject({
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });

  it("rejects tampering, expired tokens, and insecure public origins", () => {
    const token = createMarketingUnsubscribeToken("user_123", secret, now);
    expect(
      verifyMarketingUnsubscribeToken(`${token}x`, secret, now),
    ).toBeNull();
    expect(
      verifyMarketingUnsubscribeToken(
        token,
        secret,
        new Date("2028-01-01T00:00:00Z"),
      ),
    ).toBeNull();
    expect(() =>
      createMarketingUnsubscribeUrl(
        "user_123",
        "http://explorex.example",
        secret,
        now,
      ),
    ).toThrow("HTTPS");
  });
});
