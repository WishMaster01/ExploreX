import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms | ExploreX",
  description: "Terms for using the ExploreX travel planning prototype.",
};

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 pb-20 pt-28 text-slate-900">
      <p className="text-sm font-semibold text-teal-800">Using ExploreX</p>
      <h1 className="mt-2 text-4xl font-bold">Terms</h1>
      <p className="mt-4 text-sm text-slate-600">
        These are plain-language prototype terms and are not a substitute for
        legal review. Have counsel adapt them before offering the service
        publicly.
      </p>
      <div className="mt-8 space-y-7 text-sm leading-7">
        <section>
          <h2 className="text-xl font-semibold">Planning information</h2>
          <p>
            ExploreX provides planning suggestions from available destination
            data and configured providers. Opening hours, prices, availability,
            weather and routes can change. Check important details with the
            attraction, accommodation, restaurant, transport operator, or
            booking provider before relying on them. Estimates are not quotes or
            reservations.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Accounts and data</h2>
          <p>
            Keep your sign-in credentials secure and provide information you are
            entitled to share. Account data can be exported or deleted using the
            available settings controls. Some provider-side processing and
            account-unlinked operational metrics may remain subject to their
            applicable retention practices.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Community submissions</h2>
          <p>
            Submit accurate, lawful information and respect privacy, access
            restrictions, and sensitive locations. Submissions may be reviewed,
            corrected, withheld, or removed by moderators. Publishing consent
            and source details are required where the submission flow asks for
            them. Community signals do not replace official operating
            information.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">
            Acceptable use and availability
          </h2>
          <p>
            Do not misuse the service, attempt unauthorized access, submit
            harmful or deceptive content, or interfere with other users.
            ExploreX may limit or suspend access to protect accounts and service
            integrity. The prototype may change or be unavailable while it is
            maintained.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Third-party services</h2>
          <p>
            Authentication, AI, mapping, weather, currency, and other connected
            services may be supplied by third parties and are subject to their
            own terms. ExploreX does not control their availability or all of
            their data practices.
          </p>
        </section>
      </div>
    </main>
  );
}
