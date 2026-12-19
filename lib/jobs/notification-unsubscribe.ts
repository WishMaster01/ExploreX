import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 365;

export function createMarketingUnsubscribeToken(
  userId: string,
  secret: string,
  now = new Date(),
) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      exp: Math.floor(now.getTime() / 1000) + TOKEN_TTL_SECONDS,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

export function createMarketingUnsubscribeUrl(
  userId: string,
  appUrl: string,
  secret: string,
  now = new Date(),
) {
  const base = new URL(appUrl);
  if (base.protocol !== "https:" && base.hostname !== "localhost")
    throw new Error("Marketing unsubscribe links require HTTPS");
  const url = new URL("/api/notifications/unsubscribe", base);
  url.searchParams.set(
    "token",
    createMarketingUnsubscribeToken(userId, secret, now),
  );
  return url.toString();
}

export function marketingUnsubscribeHeaders(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:")
    throw new Error("Marketing unsubscribe links require HTTPS");
  return {
    "List-Unsubscribe": `<${parsed.toString()}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export function verifyMarketingUnsubscribeToken(
  token: string,
  secret: string,
  now = new Date(),
): string | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  )
    return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as { sub?: unknown; exp?: unknown };
    if (
      typeof record.sub !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(record.sub)
    )
      return null;
    if (
      typeof record.exp !== "number" ||
      !Number.isInteger(record.exp) ||
      record.exp <= Math.floor(now.getTime() / 1000)
    )
      return null;
    return record.sub;
  } catch {
    return null;
  }
}
