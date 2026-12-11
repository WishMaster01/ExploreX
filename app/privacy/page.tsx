import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy | ExploreX",
  description:
    "How ExploreX handles account, trip, community, and operational data.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 pb-20 pt-28 text-slate-900">
      <p className="text-sm font-semibold text-teal-800">
        ExploreX data practices
      </p>
      <h1 className="mt-2 text-4xl font-bold">Privacy</h1>
      <p className="mt-4 text-sm text-slate-600">
        This page explains the current prototype’s data handling in plain
        language. It is product information, not a legal compliance statement;
        have counsel review it before public production use.
      </p>
      <div className="mt-8 space-y-7 text-sm leading-7">
        <section>
          <h2 className="text-xl font-semibold">What we store</h2>
          <p>
            When you sign in, ExploreX stores basic profile details needed for
            your account. If you use trip planning, we store trip requests and
            itineraries, saved trips, reminders, preference feedback, and
            operational status such as whether a planning run succeeded. Travel
            preferences may also be saved in your browser. Community
            submissions, moderation status, and interactions are stored when you
            use ExploreX Uncovered.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">How trip planning works</h2>
          <p>
            Trip information needed to answer a request is sent to the
            configured language-model provider. Destination retrieval may use
            our travel knowledge database. Maps, weather, and currency features
            may contact the configured providers. Their handling of requests is
            governed by their own terms and privacy notices. ExploreX
            operational logs are intended to contain timing, status, task names,
            and provider failure codes rather than conversation text or
            credentials.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Community information</h2>
          <p>
            Submissions are reviewed before publication. Approved submissions
            may be visible to other users with their source links, category, and
            community trust signals. Sensitive locations are withheld from
            public location output. Reports, moderation and source-corroboration
            signals help maintain quality.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Your choices</h2>
          <p>
            Use Profile and settings to download an account export or request
            account deletion. Deletion removes the linked account and records
            governed by database cascades, including trips, reminders, and
            contributed community records. Some operational analytics can remain
            with the account link removed; task records are deleted with their
            planning run. Provider-side copies and legally required retention
            are outside the application database and may follow provider
            policies.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Security and contact</h2>
          <p>
            ExploreX uses authenticated, owner-scoped application routes,
            database ownership constraints, provider secrets on the server, and
            request limits. No internet service can promise perfect security.
            For privacy or account questions, contact the ExploreX operator
            through the support channel provided with your deployment.
          </p>
        </section>
      </div>
    </main>
  );
}
