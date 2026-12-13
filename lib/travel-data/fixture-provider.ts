import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  travelPlaceSchema,
  type TravelPlace as CanonicalTravelPlace,
} from "@/lib/domain/travel-data-schemas";
import type {
  TravelDataProvider,
  TravelPlace,
  TravelProviderResult,
} from "./types";

const defaultPlaces: TravelPlace[] = loadCheckedInPlaceRecords();

function loadCheckedInPlaceRecords(): TravelPlace[] {
  try {
    const root = path.join(process.cwd(), "data", "destinations");
    return readdirSync(root, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name),
      )
      .flatMap((entry) => {
        try {
          const file = path.join(root, entry.name, "places.json");
          return travelPlaceSchema
            .array()
            .parse(JSON.parse(readFileSync(file, "utf8")))
            .map(toProviderPlace);
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

export function toProviderPlace(place: CanonicalTravelPlace): TravelPlace {
  return {
    id: place.id,
    name: place.name,
    ...(place.address ? { address: place.address } : {}),
    ...(place.coordinates
      ? {
          latitude: place.coordinates.latitude,
          longitude: place.coordinates.longitude,
        }
      : {}),
  };
}

function emptyResult(
  provider: string,
  note: string,
): TravelProviderResult<TravelPlace[]> {
  return {
    status: "unavailable",
    data: [],
    source: { source: "UNAVAILABLE", provider, retrievedAt: null, note },
  };
}

/** Offline fixture adapter over canonical, source-reviewed place records. */
export class LocalFixtureTravelDataProvider implements TravelDataProvider {
  readonly name = "local_fixture";
  private readonly places: TravelPlace[];

  constructor(places: TravelPlace[] = defaultPlaces) {
    this.places = places;
  }

  async searchPlaces(
    query: string,
  ): Promise<TravelProviderResult<TravelPlace[]>> {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized)
      return emptyResult(this.name, "A non-empty place query is required.");
    const matches = this.places.filter(
      (place) =>
        normalized.includes(place.name.toLocaleLowerCase()) ||
        place.name.toLocaleLowerCase().includes(normalized),
    );
    if (!matches.length)
      return emptyResult(
        this.name,
        "No matching checked-in place fixture exists; no results were generated.",
      );
    return {
      status: "available",
      data: matches,
      source: {
        source: "PROVIDER_SOURCED",
        provider: this.name,
        retrievedAt: null,
        note: "Checked-in canonical place records only; unverified fields are omitted.",
      },
    };
  }

  searchHotels = async () =>
    emptyResult(this.name, "No accommodation fixtures are available.");
  searchRestaurants = async () =>
    emptyResult(this.name, "No restaurant fixtures are available.");
  getRoute = async () => ({
    status: "unavailable" as const,
    data: null,
    source: {
      source: "UNAVAILABLE" as const,
      provider: this.name,
      retrievedAt: null,
      note: "No route fixtures are available.",
    },
  });
  getWeather = async () => ({
    status: "unavailable" as const,
    data: null,
    source: {
      source: "UNAVAILABLE" as const,
      provider: this.name,
      retrievedAt: null,
      note: "No weather fixtures are available.",
    },
  });
  getCurrencyRate = async () => ({
    status: "unavailable" as const,
    data: null,
    source: {
      source: "UNAVAILABLE" as const,
      provider: this.name,
      retrievedAt: null,
      note: "No currency fixtures are available.",
    },
  });
}
