import { loadTravelDataset } from "@/lib/data/travel-datasets.server";

const DAY = 24 * 60 * 60 * 1000;
const STALE_AFTER_DAYS = 365;

export type TravelCalendarRequest = {
  destinationId: string;
  startsAt: Date;
  endsAt: Date;
  near?: { latitude: number; longitude: number };
  maxDistanceKm?: number;
  now?: Date;
};

export type CalendarEvent = {
  id: string;
  destinationId: string;
  name: string;
  eventType: string | null;
  eventCategory: string | null;
  venue: string | null;
  coordinates: { latitude: number; longitude: number } | null;
  startsAt: string | null;
  endsAt: string | null;
  dateConfidence: "confirmed" | "unconfirmed";
  stale: boolean;
  distanceKm: number | null;
  sourceRefs: string[];
  verificationStatus: string;
  lastVerifiedAt: string | null;
  officialUrl: string | null;
  expectedSeason?: string;
};

function haversineKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const radians = (degree: number) => (degree * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function isStale(date: string | null | undefined, now: Date) {
  return (
    !date ||
    now.getTime() - Date.parse(`${date}T00:00:00Z`) > STALE_AFTER_DAYS * DAY
  );
}

function monthsInRange(startsAt: Date, endsAt: Date, timeZone: string) {
  const months = new Set<number>();
  const formatter = new Intl.DateTimeFormat("en", {
    timeZone,
    month: "numeric",
  });
  for (
    let timestamp = startsAt.getTime();
    timestamp <= endsAt.getTime();
    timestamp += 12 * 60 * 60 * 1000
  )
    months.add(Number(formatter.format(new Date(timestamp))) - 1);
  months.add(Number(formatter.format(endsAt)) - 1);
  return months;
}

function seasonOverlaps(
  expectedSeason: string | null | undefined,
  months: Set<number>,
) {
  if (!expectedSeason) return false;
  const monthIds: Record<string, number> = {
    january: 0,
    february: 1,
    march: 2,
    april: 3,
    may: 4,
    june: 5,
    july: 6,
    august: 7,
    september: 8,
    october: 9,
    november: 10,
    december: 11,
  };
  const selectedMonths = Object.entries(monthIds)
    .filter(([month]) => expectedSeason.toLowerCase().includes(month))
    .map(([, month]) => month);
  if (!selectedMonths.length) return false;
  return selectedMonths.some((month) => months.has(month));
}

export async function getTravelCalendar(input: TravelCalendarRequest) {
  if (
    !Number.isFinite(input.startsAt.getTime()) ||
    !Number.isFinite(input.endsAt.getTime()) ||
    input.endsAt < input.startsAt
  )
    throw new Error("A valid calendar date range is required");
  const dataset = await loadTravelDataset(input.destinationId);
  if (!dataset) return null;
  const now = input.now ?? new Date();
  const maxDistanceKm = input.maxDistanceKm ?? 30;
  const tripMonths = monthsInRange(
    input.startsAt,
    input.endsAt,
    dataset.catalog.destination.timeZone ?? "UTC",
  );
  const events: CalendarEvent[] = [];
  for (const event of dataset.catalog.events) {
    const distanceKm =
      input.near && event.coordinates
        ? haversineKm(input.near, event.coordinates)
        : null;
    if (distanceKm !== null && distanceKm > maxDistanceKm) continue;
    const currentOccurrences = event.occurrences.filter(
      (occurrence) =>
        new Date(occurrence.endsAt) >= input.startsAt &&
        new Date(occurrence.startsAt) <= input.endsAt,
    );
    const stale =
      isStale(event.lastVerifiedAt, now) ||
      currentOccurrences.some((occurrence) =>
        isStale(occurrence.lastVerifiedAt, now),
      );
    if (currentOccurrences.length) {
      events.push(
        ...currentOccurrences.map((occurrence) => ({
          id: event.id,
          destinationId: event.destinationId,
          name: event.name ?? event.title,
          eventType: event.eventType ?? null,
          eventCategory: event.eventCategory ?? null,
          venue: event.venue ?? null,
          coordinates: event.coordinates ?? null,
          startsAt: occurrence.startsAt,
          endsAt: occurrence.endsAt,
          dateConfidence: "confirmed" as const,
          stale,
          distanceKm,
          sourceRefs: occurrence.sourceRefs,
          verificationStatus: occurrence.verificationStatus,
          lastVerifiedAt: occurrence.lastVerifiedAt,
          officialUrl: event.officialUrl ?? null,
        })),
      );
      continue;
    }
    if (event.eventStatus === "cancelled" || event.eventStatus === "past")
      continue;
    if (
      !seasonOverlaps(
        event.expectedSeason,
        monthsInRange(input.startsAt, input.endsAt, event.timeZone),
      )
    )
      continue;
    events.push({
      id: event.id,
      destinationId: event.destinationId,
      name: event.name ?? event.title,
      eventType: event.eventType ?? null,
      eventCategory: event.eventCategory ?? null,
      venue: event.venue ?? null,
      coordinates: event.coordinates ?? null,
      startsAt: null,
      endsAt: null,
      dateConfidence: "unconfirmed" as const,
      stale,
      distanceKm,
      ...(event.expectedSeason ? { expectedSeason: event.expectedSeason } : {}),
      sourceRefs: event.sourceRefs,
      verificationStatus: event.verificationStatus,
      lastVerifiedAt: event.lastVerifiedAt,
      officialUrl: event.officialUrl ?? null,
    });
  }
  const seasonal = dataset.catalog.seasonal;
  const climatePeriods = (seasonal?.climatePeriods ?? [])
    .filter((period) =>
      period.months.some((month) =>
        tripMonths.has(new Date(`${month} 1, 2000`).getMonth()),
      ),
    )
    .map((period) => ({
      ...period,
      stale: isStale(seasonal?.lastVerifiedAt, now),
    }));
  const travelAdvisories = (seasonal?.travelAdvisories ?? []).filter(
    (advisory) =>
      (!advisory.effectiveFrom ||
        new Date(advisory.effectiveFrom) <= input.endsAt) &&
      (!advisory.effectiveTo ||
        new Date(advisory.effectiveTo) >= input.startsAt) &&
      !isStale(advisory.lastVerifiedAt, now),
  );
  const seasonalClosures = (seasonal?.seasonalClosures ?? []).filter(
    (closure) =>
      closure.months.some((month) =>
        tripMonths.has(new Date(`${month} 1, 2000`).getMonth()),
      ) && !isStale(closure.lastVerifiedAt, now),
  );
  return {
    destinationId: input.destinationId,
    startsAt: input.startsAt.toISOString(),
    endsAt: input.endsAt.toISOString(),
    events,
    climatePeriods,
    travelAdvisories,
    seasonalClosures,
    source: dataset.source,
  };
}
