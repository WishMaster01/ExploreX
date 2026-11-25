"use client";

import { useUser } from "@clerk/nextjs";
import { Bookmark, Compass, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

type SavedCity = {
  slug: string;
  name: string;
  country: string;
  createdAt: string;
  detailsStatus: "UNVERIFIED_LEGACY_GUIDE";
};

export function SavedCities() {
  const { isLoaded, isSignedIn } = useUser();
  const [cities, setCities] = useState<SavedCity[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;
    fetch("/api/saved-cities")
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load saved cities");
        return response.json();
      })
      .then((data) => {
        if (active)
          setCities(Array.isArray(data.savedCities) ? data.savedCities : []);
      })
      .catch(() => {
        if (active)
          setNotice("Saved city names could not be loaded. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSignedIn]);

  const remove = async (slug: string) => {
    const response = await fetch(
      `/api/saved-cities?slug=${encodeURIComponent(slug)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setNotice("This saved city could not be removed. Please try again.");
      return;
    }
    setCities((current) => current.filter((city) => city.slug !== slug));
    setNotice("Saved city removed.");
  };

  return (
    <main className="min-h-screen bg-[#070b14] px-4 pb-24 pt-32 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-teal-400/25 bg-teal-400/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-teal-200">
            <Bookmark className="size-3.5" /> Your destination collection
          </span>
          <h1 className="mt-5 font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            Saved Cities
          </h1>
          <p className="mt-4 text-sm leading-7 text-slate-300 sm:text-base">
            Older bookmarks are shown as names only. Their legacy guide details
            have not been source-verified, and new city bookmarks are paused
            until reviewed guides are available.
          </p>
        </header>

        {notice && (
          <p role="status" className="mt-8 text-center text-sm text-teal-200">
            {notice}
          </p>
        )}

        {!isLoaded || (isSignedIn && loading) ? (
          <div
            className="mt-12 h-36 animate-pulse rounded-3xl border border-white/10 bg-white/5"
            role="status"
            aria-label="Loading saved cities"
          />
        ) : !isSignedIn ? (
          <section className="mt-12 rounded-3xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-10 text-center">
            <Compass className="mx-auto size-8 text-teal-200" aria-hidden="true" />
            <h2 className="mt-4 font-display text-2xl font-semibold">
              Sign in to view your saved city names
            </h2>
            <Link
              href="/sign-in"
              className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-teal-400 px-5 text-sm font-bold text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-200"
            >
              Sign in
            </Link>
          </section>
        ) : cities.length ? (
          <section className="mt-12" aria-labelledby="saved-city-list">
            <h2 id="saved-city-list" className="text-xl font-semibold">
              Saved city names ({cities.length})
            </h2>
            <ul className="mt-5 divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03]">
              {cities.map((city) => (
                <li
                  key={city.slug}
                  className="flex flex-wrap items-center justify-between gap-4 p-5"
                >
                  <div>
                    <p className="font-semibold">
                      {city.name}
                      {city.country ? `, ${city.country}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-amber-200">
                      Legacy guide details are unverified
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void remove(city.slug)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-rose-300/20 px-3 text-sm text-rose-200 hover:bg-rose-300/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
                    aria-label={`Remove ${city.name} from saved cities`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" /> Remove
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="mt-12 rounded-3xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-10 text-center">
            <Compass className="mx-auto size-8 text-teal-200" aria-hidden="true" />
            <h2 className="mt-4 font-display text-2xl font-semibold">
              No saved city names
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-400">
              New city bookmarks are paused while destination guides are
              reviewed. You can browse the source-backed India catalog.
            </p>
            <Link
              href="/explore-india"
              className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-teal-400 px-5 text-sm font-bold text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-200"
            >
              Browse India data
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}
