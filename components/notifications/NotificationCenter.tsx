"use client";

import { useCallback, useEffect, useState } from "react";

type NotificationRecord = {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
};

export function NotificationCenter() {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok)
        throw new Error("Notifications are unavailable right now.");
      setItems((await response.json()) as NotificationRecord[]);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Notifications are unavailable right now.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/notifications", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Notifications are unavailable right now.");
        return (await response.json()) as NotificationRecord[];
      })
      .then((records) => {
        if (active) setItems(records);
      })
      .catch((cause: unknown) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Notifications are unavailable right now.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function markRead(id: string) {
    const response = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (!response.ok) {
      setError("Could not update that notification. Please try again.");
      return;
    }
    const readAt = new Date().toISOString();
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, readAt } : item)),
    );
  }

  return (
    <section
      aria-labelledby="notifications-title"
      className="rounded-2xl border border-white/10 bg-slate-900 p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="notifications-title" className="text-xl font-semibold">
            In-app notifications
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            Trip reminders and updates for your account.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5"
        >
          Refresh
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-amber-200">
          {error}
        </p>
      )}
      {loading ? (
        <p className="mt-4 text-sm text-slate-400">Loading notifications…</p>
      ) : items.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-300">
          You’re all caught up. New in-app reminders will appear here.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-white/10">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
            >
              <div>
                <p className="font-medium">
                  {item.title}
                  {!item.readAt && (
                    <span className="ml-2 rounded-full bg-orange-300/15 px-2 py-0.5 text-xs text-orange-100">
                      New
                    </span>
                  )}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                  {item.body}
                </p>
                <time
                  className="mt-2 block text-xs text-slate-500"
                  dateTime={item.createdAt}
                >
                  {new Date(item.createdAt).toLocaleString()}
                </time>
              </div>
              {!item.readAt && (
                <button
                  type="button"
                  onClick={() => void markRead(item.id)}
                  className="shrink-0 rounded-lg border border-white/15 px-3 py-2 text-xs hover:bg-white/5"
                >
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
