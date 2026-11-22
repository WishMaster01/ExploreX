import type { Metadata } from "next";
import { UserProfile } from "@clerk/nextjs";
import { TravelPreferencesSettings } from "@/components/travel/TravelPreferencesSettings";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Profile and settings | ExploreX",
  robots: { index: false, follow: false },
};

export default function SettingsPage() {
  return (
    <main className="min-h-screen bg-[#080c12] px-4 pb-16 pt-28 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <p className="text-sm font-medium text-orange-200">Your account</p>
        <h1 className="mt-2 text-3xl font-semibold">Profile and settings</h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          Manage your account with Clerk and set private travel defaults for
          this browser.
        </p>
        <section className="mt-6 rounded-2xl border border-white/10 bg-slate-900 p-5">
          <h2 className="text-xl font-semibold">Your data</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Download a JSON copy of your trips, reminders, saved places,
            community contributions, feedback, and private travel documents.
          </p>
          <Link
            href="/api/users/export"
            className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-orange-200 px-4 font-semibold text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-200"
          >
            Download my data
          </Link>
          <p className="mt-3 text-xs leading-5 text-slate-400">
            Clerk account deletion is available only if enabled in ExploreX
            account settings. That production setting has not yet been verified.
            Deleting an account removes linked application records under the
            configured database cascades; some operational metrics are retained
            without an account link.
          </p>
        </section>
        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <section className="rounded-2xl border border-white/10 bg-slate-900 p-5">
            <h2 className="mb-5 text-xl font-semibold">
              Profile and account security
            </h2>
            <UserProfile />
          </section>
          <TravelPreferencesSettings />
        </div>
      </div>
    </main>
  );
}
