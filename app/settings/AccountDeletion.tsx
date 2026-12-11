"use client";

import { useState } from "react";

export function AccountDeletion() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function deleteAccount() {
    if (
      !window.confirm(
        "Delete your ExploreX account and linked application data? This cannot be undone.",
      )
    )
      return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/users", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok)
        throw new Error(
          "Account deletion could not be completed. Try again or contact support.",
        );
      window.location.assign("/");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Account deletion could not be completed.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 border-t border-white/10 pt-5">
      <h3 className="font-semibold text-red-200">Delete account</h3>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        This deletes your Clerk sign-in and linked ExploreX records. Operational
        analytics may remain without an account link.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void deleteAccount()}
        className="mt-3 min-h-11 rounded-lg border border-red-300/50 px-4 text-sm font-semibold text-red-100 hover:bg-red-950/50 disabled:opacity-60"
      >
        {busy ? "Deleting…" : "Delete my account"}
      </button>
      {message && (
        <p role="alert" className="mt-2 text-sm text-red-200">
          {message}
        </p>
      )}
    </div>
  );
}
