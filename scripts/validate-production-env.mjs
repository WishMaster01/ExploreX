import "dotenv/config";
import { assertProductionConfiguration } from "../lib/production-config.ts";

try {
  // This script is only wired to production startup; validate even when the
  // hosting platform did not set NODE_ENV before npm ran its prestart hook.
  assertProductionConfiguration({ ...process.env, NODE_ENV: "production" });
  console.info("Production configuration validation passed.");
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : "Production configuration validation failed.",
  );
  process.exitCode = 1;
}
