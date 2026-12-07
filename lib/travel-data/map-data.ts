import type { DisplayDay } from "@/lib/types/trip";

export type ProviderRouteLine = {
  id: string;
  day: number;
  coordinates: { latitude: number; longitude: number }[];
};

/** Keeps itinerary order and excludes straight-line fallback geometry. */
export function providerRouteLines(days: DisplayDay[]): ProviderRouteLine[] {
  return days.flatMap((day) =>
    day.segments.flatMap((segment, index) =>
      segment.routeStatus === "PROVIDER_ROUTE" && segment.routeGeometry?.length
        ? [
            {
              id: `${day.day}-${index}-${segment.title}`,
              day: day.day,
              coordinates: segment.routeGeometry,
            },
          ]
        : [],
    ),
  );
}
