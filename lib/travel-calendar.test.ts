import { describe, expect, it } from "vitest";
import { vi } from "vitest";
import { getTravelCalendar } from "./travel-calendar";

vi.mock("@/lib/db", () => ({
  prisma: {
    siteDataset: {
      findMany: vi
        .fn()
        .mockRejectedValue(
          new Error("database disabled in deterministic calendar test"),
        ),
    },
  },
}));

describe("travel calendar", () => {
  it("matches only explicit sourced occurrences and marks season-only events unconfirmed", async () => {
    const calendar = await getTravelCalendar({
      destinationId: "jaipur-in",
      startsAt: new Date("2027-04-08T00:00:00+05:30"),
      endsAt: new Date("2027-04-12T23:59:59+05:30"),
      now: new Date("2026-12-18T00:00:00Z"),
    });
    expect(calendar).not.toBeNull();
    const gangaur = calendar?.events.find(
      (event) => event.id === "jaipur-gangaur-fair",
    );
    expect(gangaur?.dateConfidence).toBe("confirmed");
    expect(gangaur?.startsAt).toBe("2027-04-09T00:00:00+05:30");
    expect(gangaur?.sourceRefs).toContain("rtdc-fairs-festivals-2024-2030");
    expect(
      calendar?.events.every((event) => event.dateConfidence === "confirmed"),
    ).toBe(true);
  });

  it("returns no fabricated occurrence when a recurring event has no published date in range", async () => {
    const calendar = await getTravelCalendar({
      destinationId: "jaipur-in",
      startsAt: new Date("2031-04-01T00:00:00Z"),
      endsAt: new Date("2031-04-30T23:59:59Z"),
      now: new Date("2031-12-19T00:00:00Z"),
    });
    expect(
      calendar?.events.some((event) => event.id === "jaipur-gangaur-fair"),
    ).toBe(true);
    expect(
      calendar?.events.find((event) => event.id === "jaipur-gangaur-fair")
        ?.dateConfidence,
    ).toBe("unconfirmed");
    expect(
      calendar?.events.find((event) => event.id === "jaipur-gangaur-fair")
        ?.startsAt,
    ).toBeNull();
    expect(
      calendar?.events.find((event) => event.id === "jaipur-gangaur-fair")
        ?.stale,
    ).toBe(true);
  });

  it("exposes source-backed climate periods separately from trip-time forecasts", async () => {
    const calendar = await getTravelCalendar({
      destinationId: "jaipur-in",
      startsAt: new Date("2027-07-01T00:00:00Z"),
      endsAt: new Date("2027-07-03T23:59:59Z"),
      now: new Date("2026-12-18T00:00:00Z"),
    });
    expect(
      calendar?.climatePeriods.some((period) => period.id === "monsoon-rain"),
    ).toBe(true);
    expect(calendar).not.toHaveProperty("forecast");
  });
});
