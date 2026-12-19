"use client";

import { useEffect, useState, type FormEvent } from "react";

type Preferences = {
  marketingConsent: boolean;
  travelRecommendations: boolean;
  festivalNotifications: boolean;
  tripReminders: boolean;
  emailChannel: boolean;
  inAppChannel: boolean;
  quietHours: { start: string; end: string; timeZone: string } | null;
  frequencyLimitPerDay: number;
  unsubscribed: boolean;
};

const initialPreferences: Preferences = {
  marketingConsent: false,
  travelRecommendations: false,
  festivalNotifications: false,
  tripReminders: true,
  emailChannel: true,
  inAppChannel: true,
  quietHours: null,
  frequencyLimitPerDay: 3,
  unsubscribed: false,
};

export function NotificationPreferencesForm() {
  const [preferences, setPreferences] = useState(initialPreferences);
  const [emailConsent, setEmailConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/users/notification-preferences", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Could not load your notification settings.");
        return response.json() as Promise<{
          preferences: Preferences;
          reminderEmailConsent: boolean;
        }>;
      })
      .then((data) => {
        if (!active) return;
        setPreferences({ ...initialPreferences, ...data.preferences });
        setEmailConsent(data.reminderEmailConsent);
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load your notification settings.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setNotice(null);
    setError(null);
    setPreferences((current) => ({
      ...current,
      [key]: value,
      ...(key === "marketingConsent" ||
      key === "travelRecommendations" ||
      key === "festivalNotifications"
        ? { unsubscribed: false }
        : {}),
      ...(key === "unsubscribed" && value === true
        ? {
            marketingConsent: false,
            travelRecommendations: false,
            festivalNotifications: false,
          }
        : {}),
    }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const preferenceResponse = await fetch(
        "/api/users/notification-preferences",
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(preferences),
        },
      );
      if (!preferenceResponse.ok)
        throw new Error("Could not save your notification preferences.");
      const consentResponse = await fetch("/api/users", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reminderEmailConsent:
            emailConsent &&
            preferences.tripReminders &&
            preferences.emailChannel,
        }),
      });
      if (!consentResponse.ok)
        throw new Error(
          "Preferences were saved, but reminder email consent could not be updated.",
        );
      setNotice("Notification settings saved.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save your notification settings.",
      );
    } finally {
      setSaving(false);
    }
  }

  const toggle = (
    key: keyof Pick<
      Preferences,
      | "marketingConsent"
      | "travelRecommendations"
      | "festivalNotifications"
      | "tripReminders"
      | "emailChannel"
      | "inAppChannel"
    >,
    label: string,
    detail: string,
  ) => (
    <label className="flex items-start gap-3 rounded-xl border border-white/10 p-3">
      <input
        type="checkbox"
        checked={preferences[key]}
        onChange={(event) => update(key, event.target.checked)}
        className="mt-1 accent-orange-300"
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-1 block text-xs leading-5 text-slate-400">
          {detail}
        </span>
      </span>
    </label>
  );

  if (loading)
    return (
      <section className="rounded-2xl border border-white/10 bg-slate-900 p-5 text-sm text-slate-300">
        Loading notification settings…
      </section>
    );

  return (
    <form
      onSubmit={save}
      className="rounded-2xl border border-white/10 bg-slate-900 p-5"
    >
      <h2 className="text-xl font-semibold">Notifications and consent</h2>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        Trip reminders are transactional. Marketing and travel updates are
        optional and off until you choose them.
      </p>

      <fieldset className="mt-5 grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-orange-100">
          What you receive
        </legend>
        {toggle(
          "tripReminders",
          "Trip reminders",
          "Allow reminders you scheduled in ExploreX.",
        )}
        {toggle(
          "travelRecommendations",
          "Travel recommendations",
          "Optional future destination recommendations.",
        )}
        {toggle(
          "festivalNotifications",
          "Festival notifications",
          "Optional updates about sourced destination events.",
        )}
        {toggle(
          "marketingConsent",
          "Product news and offers",
          "Optional marketing email. This is separate from trip reminders.",
        )}
        <label className="flex items-start gap-3 rounded-xl border border-white/10 p-3">
          <input
            type="checkbox"
            checked={preferences.unsubscribed}
            onChange={(event) => update("unsubscribed", event.target.checked)}
            className="mt-1 accent-orange-300"
          />
          <span>
            <span className="block text-sm font-medium">
              Unsubscribe from all marketing updates
            </span>
            <span className="mt-1 block text-xs leading-5 text-slate-400">
              This does not cancel trip reminders you requested.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="mt-5 grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold text-orange-100">
          Delivery channels
        </legend>
        {toggle(
          "emailChannel",
          "Email",
          "Email channel for opted-in reminders and any future opted-in updates.",
        )}
        {toggle(
          "inAppChannel",
          "In-app inbox",
          "Show reminders in your ExploreX notification inbox.",
        )}
      </fieldset>

      <fieldset className="mt-5 rounded-xl border border-white/10 p-3">
        <legend className="px-1 text-sm font-semibold text-orange-100">
          Reminder email consent
        </legend>
        <label className="flex items-start gap-3 text-sm text-slate-200">
          <input
            type="checkbox"
            checked={emailConsent}
            disabled={!preferences.tripReminders || !preferences.emailChannel}
            onChange={(event) => setEmailConsent(event.target.checked)}
            className="mt-1 accent-orange-300"
          />
          <span>
            I agree to receive email for trip reminders I schedule. This does
            not sign me up for marketing.
          </span>
        </label>
      </fieldset>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <label className="text-sm text-slate-200">
          Daily notification limit
          <input
            type="number"
            min={1}
            max={20}
            value={preferences.frequencyLimitPerDay}
            onChange={(event) =>
              update("frequencyLimitPerDay", Number(event.target.value))
            }
            className="mt-2 w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2"
          />
        </label>
        <label className="text-sm text-slate-200">
          Quiet hours start
          <input
            type="time"
            value={preferences.quietHours?.start ?? "22:00"}
            onChange={(event) =>
              update("quietHours", {
                start: event.target.value,
                end: preferences.quietHours?.end ?? "07:00",
                timeZone:
                  preferences.quietHours?.timeZone ??
                  Intl.DateTimeFormat().resolvedOptions().timeZone ??
                  "UTC",
              })
            }
            className="mt-2 w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2"
          />
        </label>
        <label className="text-sm text-slate-200">
          Quiet hours end
          <input
            type="time"
            value={preferences.quietHours?.end ?? "07:00"}
            onChange={(event) =>
              update("quietHours", {
                start: preferences.quietHours?.start ?? "22:00",
                end: event.target.value,
                timeZone:
                  preferences.quietHours?.timeZone ??
                  Intl.DateTimeFormat().resolvedOptions().timeZone ??
                  "UTC",
              })
            }
            className="mt-2 w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2"
          />
        </label>
      </div>
      <label className="mt-4 flex items-center gap-3 text-sm text-slate-200">
        <input
          type="checkbox"
          checked={preferences.quietHours !== null}
          onChange={(event) =>
            update(
              "quietHours",
              event.target.checked
                ? {
                    start: "22:00",
                    end: "07:00",
                    timeZone:
                      Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
                  }
                : null,
            )
          }
          className="accent-orange-300"
        />
        Respect quiet hours in{" "}
        {preferences.quietHours?.timeZone ?? "your local timezone"}
      </label>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-200">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 text-sm text-emerald-200">
          {notice}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="mt-5 rounded-xl bg-orange-300 px-4 py-2.5 font-semibold text-slate-950 disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save notification settings"}
      </button>
    </form>
  );
}
