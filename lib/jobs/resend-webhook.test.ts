import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validResendWebhookSignature } from "./resend-webhook";

describe("Resend webhook verification", () => {
  it("accepts a correct Svix signature with a fresh timestamp", () => {
    const payload = JSON.stringify({ type: "email.delivered" });
    const now = new Date("2026-12-18T12:00:00Z");
    const id = "evt_123";
    const timestamp = String(now.getTime() / 1000);
    const secret = Buffer.from("phase10-test-webhook-key").toString("base64");
    const signature = createHmac("sha256", Buffer.from(secret, "base64"))
      .update(`${id}.${timestamp}.${payload}`)
      .digest("base64");
    const headers = new Headers({
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
    });
    expect(
      validResendWebhookSignature(payload, headers, `whsec_${secret}`, now),
    ).toBe(true);
  });

  it("rejects bad signatures and stale replays", () => {
    const now = new Date("2026-12-18T12:00:00Z");
    const payload = "{}";
    const headers = new Headers({
      "svix-id": "evt",
      "svix-timestamp": String(now.getTime() / 1000),
      "svix-signature": "v1,wrong",
    });
    expect(
      validResendWebhookSignature(payload, headers, "whsec_dGVzdA==", now),
    ).toBe(false);
    headers.set("svix-timestamp", String(now.getTime() / 1000 - 600));
    expect(
      validResendWebhookSignature(payload, headers, "whsec_dGVzdA==", now),
    ).toBe(false);
  });
});
