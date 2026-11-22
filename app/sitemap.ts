import type { MetadataRoute } from "next";
import { travelSignals } from "@/lib/data/travel-signals";
import {
  exploreCategories,
  getJaipurCategoryPlaces,
} from "@/lib/data/india-explore";
import { getPublicSiteUrl } from "@/lib/site-url";
import { loadTravelDataset } from "@/lib/data/travel-datasets.server";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getPublicSiteUrl();
  if (!siteUrl) return [];
  let hasCheckedJaipurDataset = false;
  try {
    hasCheckedJaipurDataset = Boolean(await loadTravelDataset("jaipur-in"));
  } catch {
    hasCheckedJaipurDataset = false;
  }

  const publicRoutes = [
    "/",
    "/explore-india",
    "/ai-features",
    ...(hasCheckedJaipurDataset
      ? ["/explore-india/destinations/jaipur-in"]
      : []),
  ];
  return [
    ...publicRoutes.map((route) => ({
      url: new URL(route, siteUrl).toString(),
    })),
    ...exploreCategories
      .filter(
        (category) =>
          hasCheckedJaipurDataset &&
          getJaipurCategoryPlaces(category).length > 0,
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
