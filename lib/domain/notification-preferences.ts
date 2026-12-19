import { z } from "zod";

export const notificationPreferencesSchema = z
  .object({
    marketingConsent: z.boolean(),
    travelRecommendations: z.boolean(),
    festivalNotifications: z.boolean(),
    tripReminders: z.boolean(),
    emailChannel: z.boolean(),
    inAppChannel: z.boolean(),
    quietHours: z
      .object({
        start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        timeZone: z.string().min(1).max(80),
      })
      .strict()
      .nullable(),
    frequencyLimitPerDay: z.number().int().min(1).max(20),
    unsubscribed: z.boolean(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.quietHours) {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value.quietHours.timeZone });
      } catch {
        ctx.addIssue({
          code: "custom",
          path: ["quietHours", "timeZone"],
          message: "Expected an IANA timezone",
        });
      }
    }
    if (
      value.unsubscribed &&
      (value.marketingConsent ||
        value.travelRecommendations ||
        value.festivalNotifications)
    )
      ctx.addIssue({
        code: "custom",
        path: ["unsubscribed"],
        message:
          "Unsubscribed users cannot have marketing notification consent enabled",
      });
  });
