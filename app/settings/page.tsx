import type { Metadata } from "next";
import { UserProfile } from "@clerk/nextjs";
import { TravelPreferencesSettings } from "@/components/travel/TravelPreferencesSettings";
import { AccountDeletion } from "./AccountDeletion";
import { DataExportButton } from "./DataExportButton";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { NotificationPreferencesForm } from "@/components/notifications/NotificationPreferencesForm";
import { PersonalizationProfileSettings } from "@/components/travel/PersonalizationProfileSettings";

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
          Manage your account, travel defaults, notification channels, and
          consent.
        </p>
        <section className="mt-6 rounded-2xl border border-white/10 bg-slate-900 p-5">
          <h2 className="text-xl font-semibold">Your data</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Download a JSON copy of your trips, reminders, saved places,
            community contributions, feedback, and private travel documents.
          </p>
          <DataExportButton />
          <p className="mt-2 text-xs text-slate-400">
            The download includes trip preferences and, when available,
            browser-only travel defaults from this device.
          </p>
          <AccountDeletion />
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
        <div className="mt-6">
          <PersonalizationProfileSettings />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <NotificationPreferencesForm />
          <NotificationCenter />
        </div>
      </div>
    </main>
  );
}
