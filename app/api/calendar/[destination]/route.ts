import { withRequestMetrics } from "@/lib/observability/request-metrics";
import { apiError, apiOk } from "@/lib/api";
import { getTravelCalendar } from "@/lib/travel-calendar";
import { APP_CONFIG } from "@/lib/config";
import { enforceRateLimit } from "@/lib/rate-limit";

async function __route_GET(
  request: Request,
  context: { params: Promise<{ destination: string }> },
) {
  const { destination } = await context.params;
  const denied = await enforceRateLimit(request, {
    ...APP_CONFIG.rateLimits.destination,
    userId: "public-calendar",
    keyByIp: true,
  });
  if (denied) return denied;
  const url = new URL(request.url);
  const startsAt = new Date(url.searchParams.get("startsAt") ?? "");
  const endsAt = new Date(url.searchParams.get("endsAt") ?? "");
  const latitude = url.searchParams.has("latitude")
    ? Number(url.searchParams.get("latitude"))
    : undefined;
  const longitude = url.searchParams.has("longitude")
    ? Number(url.searchParams.get("longitude"))
    : undefined;
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    endsAt < startsAt ||
    endsAt.getTime() - startsAt.getTime() > 31 * 86400000
  )
    return apiError(
      "Provide a valid calendar range of at most 31 days",
      400,
      "VALIDATION_ERROR",
    );
  if (
    (latitude === undefined) !== (longitude === undefined) ||
    (latitude !== undefined &&
      (!Number.isFinite(latitude) ||
        Math.abs(latitude) > 90 ||
        !Number.isFinite(longitude) ||
        Math.abs(longitude!) > 180))
  )
    return apiError(
      "Provide valid latitude and longitude together",
      400,
      "VALIDATION_ERROR",
    );
  try {
    const calendar = await getTravelCalendar({
      destinationId: destination,
      startsAt,
      endsAt,
      ...(latitude === undefined
        ? {}
        : { near: { latitude, longitude: longitude! } }),
    });
    return calendar
      ? apiOk(calendar)
      : apiError("Destination was not found", 404, "NOT_FOUND");
  } catch {
    return apiError(
      "Travel calendar is unavailable",
      503,
      "SERVICE_UNAVAILABLE",
    );
  }
}

export function GET(...args: Parameters<typeof __route_GET>) {
  const request =
    args[0] instanceof Request
      ? args[0]
      : new Request("http://localhost/api/calendar/destination");
  return withRequestMetrics(request, "GET /api/calendar/[destination]", () =>
    __route_GET(...args),
  );
}
