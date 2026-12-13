import type { MetadataRoute } from "next";
import { travelSignals } from "@/lib/data/travel-signals";
import {
  exploreCategories,
  getDestinationCategoryPlaces,
  destinationHasCategory,
} from "@/lib/data/india-explore";
import { getPublicSiteUrl } from "@/lib/site-url";
import { loadDiscoverableIndiaDestinationPacks } from "@/lib/data/india-destination-packs.server";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getPublicSiteUrl();
  if (!siteUrl) return [];
  const destinationPacks = await loadDiscoverableIndiaDestinationPacks();

  const publicRoutes = [
    "/",
    "/explore-india",
    "/ai-features",
    ...destinationPacks.map(
      ({ catalog }) => `/explore-india/destinations/${catalog.destination.id}`,
    ),
  ];
  return [
    ...publicRoutes.map((route) => ({
      url: new URL(route, siteUrl).toString(),
    })),
    ...exploreCategories
      .filter((category) =>
        destinationPacks.some(
          (pack) =>
            getDestinationCategoryPlaces(pack.catalog.places, category).length >
              0 || destinationHasCategory(pack.catalog.destination, category),
        ),
      )
      .map((category) => ({
        url: new URL(
          `/explore-india/categories/${encodeURIComponent(category.id)}`,
          siteUrl,
        ).toString(),
      })),
    ...travelSignals.map((signal) => ({
      url: new URL(
        `/travel-signals/${encodeURIComponent(signal.slug)}`,
        siteUrl,
      ).toString(),
    })),
  ];
}
