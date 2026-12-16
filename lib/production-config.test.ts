import { describe, expect, it } from "vitest";
import {
  assertProductionConfiguration,
  missingProductionConfiguration,
} from "./production-config";

const validProductionEnvironment = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://db.internal/travel?sslmode=require",
  DIRECT_URL: "postgresql://db.internal/travel?sslmode=require",
  NEXT_PUBLIC_APP_URL: "https://travel.example.org",
  CLERK_SECRET_KEY: "sk_live_private",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_public",
  ARCJET_KEY: "ajkey_private",
  INNGEST_EVENT_KEY: "evtkey-private",
  INNGEST_SIGNING_KEY: "signkey-private",
  INNGEST_DEV: "0",
  OPENROUTER_API_KEY: "sk-or-private",
  AI_AGENT_PROVIDER: "openrouter",
  TRAVEL_ADAPTER_MODE: "auto",
};

describe("production configuration", () => {
  it("accepts a complete HTTPS production configuration", () => {
    expect(missingProductionConfiguration(validProductionEnvironment)).toEqual(
      [],
    );
    expect(() =>
      assertProductionConfiguration(validProductionEnvironment),
    ).not.toThrow();
  });

  it("rejects missing and test-mode critical configuration without echoing values", () => {
    const missing = missingProductionConfiguration({
      ...validProductionEnvironment,
      DATABASE_URL: "",
      CLERK_SECRET_KEY: "sk_test_secret_value",
      NEXT_PUBLIC_APP_URL: "http://travel.example.org",
    });
    expect(missing).toContain("DATABASE_URL");
    expect(missing).toContain("CLERK_SECRET_KEY");
    expect(missing).toContain("NEXT_PUBLIC_APP_URL");
    expect(missing.join(" ")).not.toContain("secret_value");
  });

  it("rejects non-PostgreSQL connection strings", () => {
    const missing = missingProductionConfiguration({
      ...validProductionEnvironment,
      DATABASE_URL: "not-a-database-url",
    });
    expect(missing).toContain("DATABASE_URL");
  });

  it("requires the configured AI provider key and rejects mock travel mode", () => {
    const missing = missingProductionConfiguration({
      ...validProductionEnvironment,
      AI_AGENT_PROVIDER: "gemini",
      GEMINI_API_KEY: "",
      TRAVEL_ADAPTER_MODE: "mock",
    });
    expect(missing).toContain("GEMINI_API_KEY");
    expect(missing).toContain("TRAVEL_ADAPTER_MODE (must not be mock)");
  });

  it("requires TLS when Redis is configured for production", () => {
    expect(
      missingProductionConfiguration({
        ...validProductionEnvironment,
        REDIS_URL: "redis://redis.internal:6379",
      }),
    ).toContain("REDIS_URL (production Redis must use rediss://)");
    expect(
      missingProductionConfiguration({
        ...validProductionEnvironment,
        REDIS_URL: "rediss://redis.internal:6379",
      }),
    ).toEqual([]);
  });

  it("requires Inngest signing and event keys for production jobs", () => {
    const missing = missingProductionConfiguration({
      ...validProductionEnvironment,
      INNGEST_EVENT_KEY: "",
      INNGEST_SIGNING_KEY: "",
    });
    expect(missing).toContain("INNGEST_EVENT_KEY");
    expect(missing).toContain("INNGEST_SIGNING_KEY");
  });

  it("does not gate local development", () => {
    expect(missingProductionConfiguration({ NODE_ENV: "development" })).toEqual(
      [],
    );
  });
});
