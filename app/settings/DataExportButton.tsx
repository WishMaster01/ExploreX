"use client";

import { useState } from "react";
import {
  TRAVEL_PREFERENCES_KEY,
  travelPreferencesSchema,
} from "@/lib/domain/travel-preferences";

export function DataExportButton() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/users/export", {
        credentials: "same-origin",
      });
      if (!response.ok)
        throw new Error("Your account export could not be prepared.");
      const payload = (await response.json()) as Record<string, unknown>;
      let browserPreferences = null;
      try {
        const raw = localStorage.getItem(TRAVEL_PREFERENCES_KEY);
        if (raw) {
          const parsed = travelPreferencesSchema.safeParse(JSON.parse(raw));
          if (parsed.success) browserPreferences = parsed.data;
        }
      } catch {
        // Browser storage may be disabled; the account export remains available.
      }
      const blob = new Blob(
        [
          JSON.stringify(
            {
              ...payload,
              browserPreferences,
              browserPreferencesNote:
                "These defaults are stored only in this browser; this download includes the copy available here.",
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      );
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = "explorex-account-export.json";
      anchor.click();
      URL.revokeObjectURL(href);
      setMessage("Your account export has been downloaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy}
        className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-orange-200 px-4 font-semibold text-slate-950 disabled:opacity-60"
      >
        {busy ? "Preparing export…" : "Download my data"}
      </button>
      {message && (
        <p role="status" className="mt-2 text-xs text-slate-300">
          {message}
        </p>
      )}
    </div>
  );
}
