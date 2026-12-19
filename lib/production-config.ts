type Environment = Record<string, string | undefined>;

const criticalSecrets = [
  "DATABASE_URL",
  "DIRECT_URL",
  "ARCJET_KEY",
  "INNGEST_EVENT_KEY",
  "INNGEST_SIGNING_KEY",
  "INNGEST_DEV",
] as const;

function looksPlaceholder(value: string | undefined) {
  const normalized = value?.trim();
  return (
    !normalized || /your_|example|placeholder|replace_me/i.test(normalized)
  );
}

function isDatabaseUrl(value: string | undefined) {
  if (looksPlaceholder(value)) return false;
  try {
    const url = new URL(value!);
    return (
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      Boolean(url.hostname) &&
      Boolean(url.pathname.slice(1))
    );
  } catch {
    return false;
  }
}

/** Returns missing production configuration names without ever exposing values. */
export function missingProductionConfiguration(env: Environment) {
  if (env.NODE_ENV !== "production") return [];
  const missing: string[] = criticalSecrets.filter((name) =>
    name === "DATABASE_URL" || name === "DIRECT_URL"
      ? !isDatabaseUrl(env[name])
      : looksPlaceholder(env[name]),
  );

  const origin = env.NEXT_PUBLIC_APP_URL;
  try {
    const url = origin ? new URL(origin) : null;
    if (
      !url ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      ["localhost", "127.0.0.1", "0.0.0.0"].includes(url.hostname)
    ) {
      missing.push("NEXT_PUBLIC_APP_URL");
    }
  } catch {
    missing.push("NEXT_PUBLIC_APP_URL");
  }

  if (
    !env.CLERK_SECRET_KEY?.startsWith("sk_live_") ||
    looksPlaceholder(env.CLERK_SECRET_KEY)
  ) {
    missing.push("CLERK_SECRET_KEY");
  }
  if (
    !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_") ||
    looksPlaceholder(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)
  ) {
    missing.push("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  }
  if (env.TRAVEL_ADAPTER_MODE === "mock")
    missing.push("TRAVEL_ADAPTER_MODE (must not be mock)");
  if (env.INNGEST_DEV === "1")
    missing.push("INNGEST_DEV (must be disabled in production)");
  if (env.INNGEST_DEV !== "0")
    missing.push("INNGEST_DEV (set to 0 in production)");
  if (env.RESEND_API_KEY && looksPlaceholder(env.REMINDER_FROM_EMAIL))
    missing.push("REMINDER_FROM_EMAIL (required when Resend is configured)");
  if (env.REDIS_URL) {
    try {
      if (new URL(env.REDIS_URL).protocol !== "rediss:")
        missing.push("REDIS_URL (production Redis must use rediss://)");
    } catch {
      missing.push("REDIS_URL");
    }
  }

  const provider = env.AI_AGENT_PROVIDER ?? "openrouter";
  if (provider !== "gemini" && provider !== "openrouter") {
    missing.push("AI_AGENT_PROVIDER");
  }
  const selectedKey =
    provider === "gemini" ? "GEMINI_API_KEY" : "OPENROUTER_API_KEY";
  if (looksPlaceholder(env[selectedKey])) missing.push(selectedKey);
  return [...new Set(missing)];
}

export function assertProductionConfiguration(env: Environment) {
  const missing = missingProductionConfiguration(env);
  if (missing.length) {
    throw new Error(
      `Production configuration is incomplete: ${missing.join(", ")}`,
    );
  }
}
