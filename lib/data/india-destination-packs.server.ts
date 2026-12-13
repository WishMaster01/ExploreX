import "server-only";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { DESTINATIONS } from "@/lib/data/destinations";
import { loadTravelDataset } from "@/lib/data/travel-datasets.server";

export async function loadDiscoverableIndiaDestinationPacks() {
  const countryDestinations = DESTINATIONS.filter(
    (destination) => destination.countryCode === "IN",
  );
  const root = path.join(process.cwd(), "data", "destinations");
  const directories = new Set(await readdir(root).catch(() => []));
  const available = countryDestinations.filter(({ id }) => directories.has(id));
  const loaded = await Promise.all(
    available.map(async (destination) => {
      try {
        const dataset = await loadTravelDataset(destination.id);
        if (!dataset) return null;
        const trustedRecords = [
          ...dataset.catalog.places,
          ...dataset.catalog.hotels,
          ...dataset.catalog.restaurants,
          ...dataset.catalog.experiences,
          ...dataset.catalog.events,
        ].filter(
          (record) =>
            ["VERIFIED", "PROVIDER_SOURCED"].includes(
              record.verificationStatus,
            ) && record.sourceRefs.length > 0,
        );
        if (!trustedRecords.length) return null;
        return dataset;
      } catch {
        return null;
      }
    }),
  );
  return loaded.filter((dataset): dataset is NonNullable<typeof dataset> =>
    Boolean(dataset),
  );
}
