"use client";

import { useEffect, useState } from "react";
import {
  emptyPersonalizationProfile,
  personalizationProfileSchema,
  type PersonalizationProfile,
} from "@/lib/domain/personalization";

const input =
  "mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";
const toList = (value: string) =>
  value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
const fromList = (value: string[]) => value.join(", ");

export function PersonalizationProfileSettings() {
  const [profile, setProfile] = useState<PersonalizationProfile>(
    emptyPersonalizationProfile(),
  );
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState("");
  const [embedding, setEmbedding] = useState("pending");
  const [inferred, setInferred] = useState<
    Array<{
      category: string;
      confidence: number;
      direction: string;
      lastSeenAt: string;
    }>
  >([]);
  const [feedbackCategory, setFeedbackCategory] = useState("");
  const [feedbackRating, setFeedbackRating] = useState("5");

  useEffect(() => {
    let active = true;
    void fetch("/api/personalization/profile", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Travel profile could not be loaded.");
        return response.json() as Promise<{
          profile: unknown;
          embedding?: { status?: string };
          inferredSignals?: typeof inferred;
        }>;
      })
      .then((data) => {
        if (!active) return;
        const parsed = personalizationProfileSchema.safeParse(data.profile);
        if (!parsed.success)
          throw new Error("Travel profile has an invalid format.");
        setProfile(parsed.data);
        setEmbedding(data.embedding?.status ?? "pending");
        setInferred(data.inferredSignals ?? []);
        setLoaded(true);
      })
      .catch(() => {
        if (active) {
          setStatus("Sign in to load or save account travel preferences.");
          setLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const setList = (
    key: keyof Pick<
      PersonalizationProfile,
      | "preferredThemes"
      | "preferredDestinationTypes"
      | "preferredActivities"
      | "dietaryPreferences"
      | "accommodationPreferences"
      | "accessibilityPreferences"
      | "preferredSeasons"
      | "dislikedExperiences"
    >,
    value: string,
  ) => setProfile((current) => ({ ...current, [key]: toList(value) }));
  const listField = (
    label: string,
    key: keyof Pick<
      PersonalizationProfile,
      | "preferredThemes"
      | "preferredDestinationTypes"
      | "preferredActivities"
      | "dietaryPreferences"
      | "accommodationPreferences"
      | "accessibilityPreferences"
      | "preferredSeasons"
      | "dislikedExperiences"
    >,
    hint: string,
  ) => (
    <label className="text-sm font-medium">
      {label}
      <input
        className={input}
        value={fromList(profile[key])}
        onChange={(event) => setList(key, event.target.value)}
        placeholder={hint}
        maxLength={600}
      />
    </label>
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = personalizationProfileSchema.safeParse(profile);
    if (!parsed.success) {
      setStatus("Check the preference values and try again.");
      return;
    }
    setStatus("Saving preferences…");
    try {
      const response = await fetch("/api/personalization/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json()) as {
        error?: { message?: string };
        embeddingStatus?: string;
      };
      if (!response.ok)
        throw new Error(
          data.error?.message ?? "Preferences could not be saved.",
        );
      setEmbedding(data.embeddingStatus ?? "pending");
      setStatus(
        "Account travel preferences saved. You can edit or clear them any time.",
      );
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Preferences could not be saved.",
      );
    }
  }

  async function correctSignal(category: string) {
    try {
      const response = await fetch(
        `/api/personalization/feedback?category=${encodeURIComponent(category)}`,
        { method: "DELETE" },
      );
      if (!response.ok)
        throw new Error("Could not remove this inferred preference.");
      setInferred((current) =>
        current.filter((signal) => signal.category !== category),
      );
      setStatus(`Removed inferred preference: ${category}.`);
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Could not update inferred preferences.",
      );
    }
  }

  async function recordFeedback(action: "rating" | "dismissed") {
    const category = feedbackCategory.trim();
    if (!category) {
      setStatus("Enter a travel category first.");
      return;
    }
    try {
      const response = await fetch("/api/personalization/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          action,
          ...(action === "rating" ? { rating: Number(feedbackRating) } : {}),
        }),
      });
      if (!response.ok) throw new Error("Feedback could not be recorded.");
      setStatus("Feedback saved as a recency-weighted travel signal.");
      const updated = await fetch("/api/personalization/profile", {
        cache: "no-store",
      });
      if (updated.ok) {
        const data = (await updated.json()) as {
          inferredSignals?: typeof inferred;
        };
        setInferred(data.inferredSignals ?? []);
      }
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Feedback could not be recorded.",
      );
    }
  }

  async function clearPersonalization() {
    if (
      !window.confirm(
        "Clear your saved travel profile, feedback signals, and private preference embedding? Your trips will remain.",
      )
    )
      return;
    const response = await fetch("/api/personalization/profile", {
      method: "DELETE",
    });
    if (!response.ok) {
      setStatus("Personalization data could not be cleared.");
      return;
    }
    setProfile(emptyPersonalizationProfile());
    setInferred([]);
    setEmbedding("pending");
    setStatus(
      "Personalization data cleared. Your trips remain in your account.",
    );
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-slate-900 p-5 text-white sm:p-7">
      <h2 className="text-xl font-semibold">Personal travel profile</h2>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        Preferences you enter here are kept on your account and can prefill
        future trip planning. We do not infer sensitive traits. Embeddings use
        only your travel themes, destination types, activities, seasons and
        dislikes; dietary, accessibility, budget and group details are excluded.
      </p>
      {!loaded ? (
        <p className="mt-4 text-sm text-slate-300">Loading travel profile…</p>
      ) : (
        <form onSubmit={save} className="mt-6 grid gap-4 sm:grid-cols-2">
          {listField(
            "Travel themes",
            "preferredThemes",
            "heritage, food, nature",
          )}
          {listField(
            "Destination types",
            "preferredDestinationTypes",
            "coastal, historic city",
          )}
          {listField(
            "Preferred activities",
            "preferredActivities",
            "walking tours, museums",
          )}
          {listField(
            "Preferred seasons",
            "preferredSeasons",
            "winter, shoulder season",
          )}
          {listField(
            "Experiences to avoid",
            "dislikedExperiences",
            "crowds, strenuous hikes",
          )}
          {listField("Dietary preferences", "dietaryPreferences", "optional")}
          {listField(
            "Accommodation preferences",
            "accommodationPreferences",
            "quiet, central",
          )}
          {listField(
            "Accessibility preferences",
            "accessibilityPreferences",
            "optional",
          )}
          <label className="text-sm font-medium">
            Travel pace
            <select
              className={input}
              value={profile.pace}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  pace: event.target.value as PersonalizationProfile["pace"],
                }))
              }
            >
              <option value="relaxed">Relaxed</option>
              <option value="balanced">Balanced</option>
              <option value="active">Active</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            Group composition
            <select
              className={input}
              value={profile.groupComposition}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  groupComposition: event.target
                    .value as PersonalizationProfile["groupComposition"],
                }))
              }
            >
              <option value="any">No preference</option>
              <option value="solo">Solo</option>
              <option value="couple">Couple</option>
              <option value="family">Family</option>
              <option value="friends">Friends</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            Currency
            <input
              className={input}
              maxLength={3}
              value={profile.budget.currency}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  budget: {
                    ...current.budget,
                    currency: event.target.value.toUpperCase(),
                  },
                }))
              }
            />
          </label>
          <label className="text-sm font-medium">
            Minimum budget (minor currency units)
            <input
              className={input}
              type="number"
              min={0}
              value={profile.budget.minimumMinor ?? ""}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  budget: {
                    ...current.budget,
                    minimumMinor: event.target.value
                      ? Number(event.target.value)
                      : null,
                  },
                }))
              }
            />
          </label>
          <label className="text-sm font-medium">
            Maximum budget (minor currency units)
            <input
              className={input}
              type="number"
              min={1}
              value={profile.budget.maximumMinor ?? ""}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  budget: {
                    ...current.budget,
                    maximumMinor: event.target.value
                      ? Number(event.target.value)
                      : null,
                  },
                }))
              }
            />
          </label>
          <label className="text-sm font-medium">
            Typical trip duration (days, minimum)
            <input
              className={input}
              type="number"
              min={1}
              max={60}
              value={profile.tripDurationDays.min ?? ""}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  tripDurationDays: {
                    ...current.tripDurationDays,
                    min: event.target.value ? Number(event.target.value) : null,
                  },
                }))
              }
            />
          </label>
          <label className="text-sm font-medium">
            Typical trip duration (days, maximum)
            <input
              className={input}
              type="number"
              min={1}
              max={60}
              value={profile.tripDurationDays.max ?? ""}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  tripDurationDays: {
                    ...current.tripDurationDays,
                    max: event.target.value ? Number(event.target.value) : null,
                  },
                }))
              }
            />
          </label>
          <div className="sm:col-span-2">
            <button className="min-h-11 rounded-lg bg-teal-300 px-5 font-semibold text-slate-950 hover:bg-teal-200">
              Save profile
            </button>
            <p className="mt-2 text-xs text-slate-400">
              Private preference embedding:{" "}
              {embedding === "ready"
                ? "ready"
                : embedding === "current"
                  ? "current"
                  : "not generated (provider may be unavailable)"}
              .
            </p>
            {status && (
              <p role="status" className="mt-3 text-sm text-slate-300">
                {status}
              </p>
            )}
          </div>
        </form>
      )}
      {inferred.length > 0 && (
        <section
          className="mt-7 border-t border-white/10 pt-5"
          aria-labelledby="inferred-preferences-title"
        >
          <h3 id="inferred-preferences-title" className="font-semibold">
            Recent inferred signals
          </h3>
          <p className="mt-1 text-sm text-slate-300">
            These are temporary ranking hints from ratings and feedback. Remove
            any category to correct the signal.
          </p>
          <ul className="mt-3 space-y-2">
            {inferred.map((signal) => (
              <li
                key={signal.category}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-800 p-3 text-sm"
              >
                <span>
                  {signal.category} · {signal.direction} · confidence{" "}
                  {signal.confidence} ·{" "}
                  {new Date(signal.lastSeenAt).toLocaleDateString()}
                </span>
                <button
                  type="button"
                  onClick={() => void correctSignal(signal.category)}
                  className="min-h-10 rounded border border-white/20 px-3"
                >
                  Remove signal
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section
        className="mt-6 border-t border-white/10 pt-5"
        aria-labelledby="feedback-title"
      >
        <h3 id="feedback-title" className="font-semibold">
          Travel feedback
        </h3>
        <p className="mt-1 text-sm text-slate-300">
          Ratings count more than dismissals. A single dismissal is only a weak,
          temporary signal.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <input
            className={input}
            aria-label="Activity category"
            value={feedbackCategory}
            onChange={(event) => setFeedbackCategory(event.target.value)}
            maxLength={60}
            placeholder="heritage, food, museums"
          />
          <select
            className={input}
            aria-label="Travel rating"
            value={feedbackRating}
            onChange={(event) => setFeedbackRating(event.target.value)}
          >
            {[1, 2, 3, 4, 5].map((rating) => (
              <option key={rating} value={rating}>
                {rating} / 5
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void recordFeedback("rating")}
              className="min-h-11 rounded-lg bg-teal-300 px-4 font-semibold text-slate-950"
            >
              Rate
            </button>
            <button
              type="button"
              onClick={() => void recordFeedback("dismissed")}
              className="min-h-11 rounded-lg border border-white/20 px-3"
            >
              Dismiss
            </button>
          </div>
        </div>
      </section>
      <button
        type="button"
        onClick={() => void clearPersonalization()}
        className="mt-5 min-h-10 rounded border border-rose-300/50 px-3 text-sm text-rose-100"
      >
        Clear saved profile and inferred signals
      </button>
    </section>
  );
}
