import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  destinationHasCategory,
  findExploreCategory,
  getDestinationCategoryPlaces,
} from "@/lib/data/india-explore";
import { loadDiscoverableIndiaDestinationPacks } from "@/lib/data/india-destination-packs.server";

async function getCategoryCoverage(id: string) {
  const category = findExploreCategory(id);
  if (!category) return { category: null, matches: [] };
  const packs = await loadDiscoverableIndiaDestinationPacks();
  return {
    category,
    matches: packs
      .map((pack) => ({
        pack,
        places: getDestinationCategoryPlaces(pack.catalog.places, category),
        tagged: destinationHasCategory(pack.catalog.destination, category),
      }))
      .filter(({ places, tagged }) => places.length > 0 || tagged),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category: id } = await params;
  const { category, matches } = await getCategoryCoverage(id);
  const hasSourceBackedItems = matches.length > 0;
  return {
    title: category
      ? `${category.name} in India | ExploreX`
      : "Travel theme | ExploreX",
    robots: { index: hasSourceBackedItems, follow: hasSourceBackedItems },
    description: category?.description,
    ...(category
      ? {
          alternates: {
            canonical: `/explore-india/categories/${encodeURIComponent(id)}`,
          },
          openGraph: {
            type: "website" as const,
            title: `${category.name} in India | ExploreX`,
            description: category.description,
            url: `/explore-india/categories/${encodeURIComponent(id)}`,
          },
        }
      : {}),
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category: id } = await params;
  const { category, matches } = await getCategoryCoverage(id);
  if (!category) notFound();
  return (
    <main className="min-h-screen bg-[#080c12] px-5 pb-20 pt-28 text-slate-100 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/explore-india"
          className="text-sm text-orange-200 hover:text-orange-100"
        >
          ← All India themes
        </Link>
        <p className="mt-8 text-sm font-medium text-orange-200">
          Explore India · Taxonomy 1.0.0
        </p>
        <h1 className="mt-2 text-4xl font-semibold">{category.name}</h1>
        <p className="mt-4 max-w-2xl leading-7 text-slate-300">
          {category.description}
        </p>
        {matches.length ? (
          <div className="mt-10 space-y-5">
            {matches.map(({ pack, places }) => (
              <section
                key={pack.catalog.destination.id}
                className="rounded-2xl border border-white/10 bg-white/[0.035] p-6 sm:p-8"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-semibold">
                      {pack.catalog.destination.city ??
                        pack.catalog.destination.name}
                      , {pack.catalog.destination.state}
                    </h2>
                    <p className="mt-1 text-sm text-slate-400">
                      Source-checked destination · {places.length} matching
                      places
                    </p>
                  </div>
                  <Link
                    className="text-sm text-orange-200 underline underline-offset-4"
                    href={`/explore-india/destinations/${pack.catalog.destination.id}`}
                  >
                    Destination details
                  </Link>
                </div>
                {places.length ? (
                  <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                    {places.map((place) => (
                      <li
                        key={place.id}
                        className="rounded-xl border border-white/10 p-4"
                      >
                        <p className="font-medium">{place.name}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Source checked · See destination provenance
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p
                    role="status"
                    className="mt-6 rounded-xl border border-amber-200/20 bg-amber-200/5 p-4 text-sm leading-6 text-slate-300"
                  >
                    This destination is tagged for this travel theme, but no
                    source-backed individual places are listed yet.
                  </p>
                )}
              </section>
            ))}
          </div>
        ) : (
          <section
            role="status"
            className="mt-10 rounded-2xl border border-amber-200/20 bg-amber-200/5 p-6"
          >
            <h2 className="font-semibold text-amber-100">
              No source-backed destination records yet
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
              This travel theme is available for browsing, but no destinations
              or experiences currently pass the source and data checks for it.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
