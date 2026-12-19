import { describe, expect, it, vi } from "vitest";
import { PermanentJobError, TransientJobError } from "./contracts";
import { ResendNotificationProvider } from "./notification-provider";
import {
  executeReminderDelivery,
  type ReminderDeliveryRecord,
} from "./reminder-delivery";

function makeReminder(
  overrides: Partial<ReminderDeliveryRecord> = {},
): ReminderDeliveryRecord {
  return {
    id: "rem_1",
    type: "TRIP",
    message: "Check in for your Jaipur heritage walk tomorrow.",
    remindAt: new Date("2026-12-16T10:00:00Z"),
    status: "SCHEDULED",
    user: {
      email: "traveler@example.com",
      reminderEmailConsent: true,
      reminderEmailConsentAt: new Date("2026-12-15T09:00:00Z"),
    },
    ...overrides,
  };
}

function makeDeps(provider: ResendNotificationProvider | null = null) {
  return {
    provider,
    confirmCurrentConsent: vi.fn(async () => true),
    markReminderDelivered: vi.fn(async () => {}),
    markReminderFailed: vi.fn(async () => {}),
    markJobCompleted: vi.fn(async () => {}),
    failJobPermanently: vi.fn(async () => {}),
    resetJobForRetry: vi.fn(async () => {}),
  };
}

describe("reminder delivery with persisted consent and notification provider", () => {
  it("fails closed when the user has not given explicit persisted consent", async () => {
    const provider = new ResendNotificationProvider(
      "re_test_key",
      "reminders@explorex.example",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }),
      ),
    );
    const deps = makeDeps(provider);

    await expect(
      executeReminderDelivery(
        {
          jobId: "job-1",
          attempt: 1,
          maxAttempts: 5,
          now: new Date("2026-12-16T12:00:00Z"),
          reminder: makeReminder({
            user: {
              email: "traveler@example.com",
              reminderEmailConsent: false,
              reminderEmailConsentAt: null,
            },
          }),
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "REMINDER_CONSENT_REQUIRED" });

    expect(deps.failJobPermanently).toHaveBeenCalledWith(
      "job-1",
      "REMINDER_CONSENT_REQUIRED",
    );
    expect(deps.markReminderDelivered).not.toHaveBeenCalled();
  });

  it("fails closed when no notification provider is configured", async () => {
    const deps = makeDeps(null);

    await expect(
      executeReminderDelivery(
        {
          jobId: "job-2",
          attempt: 1,
          maxAttempts: 5,
          now: new Date("2026-12-16T12:00:00Z"),
          reminder: makeReminder(),
        },
        deps,
      ),
    ).rejects.toMatchObject({ code: "REMINDER_PROVIDER_UNAVAILABLE" });

    expect(deps.failJobPermanently).toHaveBeenCalledWith(
      "job-2",
      "REMINDER_PROVIDER_UNAVAILABLE",
    );
  });

  it("delivers via ResendNotificationProvider when consent is persisted and stores delivery separately", async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ id: "resend_msg_123" }), { status: 200 }),
    );
    const provider = new ResendNotificationProvider(
      "re_test_key",
      "reminders@explorex.example",
      fetcher,
    );
    const deps = makeDeps(provider);

    const result = await executeReminderDelivery(
      {
        jobId: "job-3",
        attempt: 1,
        maxAttempts: 5,
        now: new Date("2026-12-16T12:00:00Z"),
        reminder: makeReminder(),
      },
      deps,
    );

    expect(result.status).toBe("completed");
    expect(result.receipt.provider).toBe("resend");
    expect(result.receipt.messageId).toBe("resend_msg_123");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({
      "Idempotency-Key": "reminder:rem_1",
    });
    expect(deps.markReminderDelivered).toHaveBeenCalledWith(
      "rem_1",
      result.receipt,
    );
    expect(deps.markJobCompleted).toHaveBeenCalledWith("job-3", result.receipt);
  });

  it("resets the job for retry on transient provider failures", async () => {
    const fetcher = vi.fn(
      async () => new Response("rate limited", { status: 429 }),
    );
    const provider = new ResendNotificationProvider(
      "re_test_key",
      "reminders@explorex.example",
      fetcher,
    );
    const deps = makeDeps(provider);

    await expect(
      executeReminderDelivery(
        {
          jobId: "job-4",
          attempt: 1,
          maxAttempts: 5,
          now: new Date("2026-12-16T12:00:00Z"),
          reminder: makeReminder(),
        },
        deps,
      ),
    ).rejects.toBeInstanceOf(TransientJobError);

    expect(deps.resetJobForRetry).toHaveBeenCalledWith(
      "job-4",
      "NOTIFICATION_PROVIDER_TRANSIENT",
    );
    expect(deps.markReminderDelivered).not.toHaveBeenCalled();
  });

  it("fails permanently if the provider rejects the delivery with 4xx", async () => {
    const fetcher = vi.fn(
      async () => new Response("invalid recipient", { status: 400 }),
    );
    const provider = new ResendNotificationProvider(
      "re_test_key",
      "reminders@explorex.example",
      fetcher,
    );
    const deps = makeDeps(provider);

    await expect(
      executeReminderDelivery(
        {
          jobId: "job-5",
          attempt: 1,
          maxAttempts: 5,
          now: new Date("2026-12-16T12:00:00Z"),
          reminder: makeReminder(),
        },
        deps,
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);

    expect(deps.failJobPermanently).toHaveBeenCalledWith(
      "job-5",
      "NOTIFICATION_PROVIDER_REJECTED",
    );
  });
});
