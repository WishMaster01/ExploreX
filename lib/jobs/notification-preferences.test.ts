import { describe, expect, it } from "vitest";
import { isWithinQuietHours } from "./notification-preferences";
import { notificationPreferencesSchema } from "../domain/notification-preferences";

describe("timezone-aware quiet hours", () => {
  it("converts instants into the user's timezone", () => {
    const quietHours = {
      start: "22:00",
      end: "07:00",
      timeZone: "Asia/Kolkata",
    };
    expect(
      isWithinQuietHours(new Date("2026-12-18T18:00:00Z"), quietHours),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date("2026-12-18T04:00:00Z"), quietHours),
    ).toBe(false);
  });

  it("handles quiet-hour ranges that do not cross midnight", () => {
    expect(
      isWithinQuietHours(new Date("2026-12-18T10:30:00Z"), {
        start: "10:00",
        end: "12:00",
        timeZone: "UTC",
      }),
    ).toBe(true);
    expect(
      isWithinQuietHours(new Date("2026-12-18T12:00:00Z"), {
        start: "10:00",
        end: "12:00",
        timeZone: "UTC",
      }),
    ).toBe(false);
  });

  it("fails open for invalid historical timezone settings instead of indefinitely blocking transactional reminders", () => {
    expect(
      isWithinQuietHours(new Date(), {
        start: "22:00",
        end: "07:00",
        timeZone: "invalid-zone",
      }),
    ).toBe(false);
  });
});

describe("notification preference contract", () => {
  const base = {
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

  it("keeps transactional reminder choice distinct from marketing consent", () => {
    expect(notificationPreferencesSchema.safeParse(base).success).toBe(true);
  });

  it("prevents re-enabling marketing notices while unsubscribed", () => {
    expect(
      notificationPreferencesSchema.safeParse({
        ...base,
        unsubscribed: true,
        festivalNotifications: true,
      }).success,
    ).toBe(false);
  });

  it("requires a real timezone for quiet hours", () => {
    expect(
      notificationPreferencesSchema.safeParse({
        ...base,
        quietHours: { start: "22:00", end: "07:00", timeZone: "Asia/Kolkata" },
      }).success,
    ).toBe(true);
    expect(
      notificationPreferencesSchema.safeParse({
        ...base,
        quietHours: {
          start: "22:00",
          end: "07:00",
          timeZone: "Not/A_Timezone",
        },
      }).success,
    ).toBe(false);
  });
});
