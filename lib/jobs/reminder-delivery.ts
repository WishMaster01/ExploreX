import { PermanentJobError, TransientJobError } from "./contracts";
import type {
  NotificationProvider,
  ReminderDeliveryReceipt,
} from "./notification-provider";
import { renderReminderEmail } from "./reminder-email-template";

export type ReminderDeliveryRecord = {
  id: string;
  type: string;
  message: string;
  remindAt: Date;
  timeZone?: string;
  status: string;
  user: {
    email: string;
    reminderEmailConsent: boolean;
    reminderEmailConsentAt: Date | null;
  };
};

export type ReminderDeliveryDeps = {
  provider: NotificationProvider | null;
  confirmCurrentConsent: (reminderId: string) => Promise<boolean>;
  markReminderDelivered: (
    reminderId: string,
    receipt: ReminderDeliveryReceipt,
  ) => Promise<void>;
  markReminderFailed: (
    reminderId: string,
    code: string,
    cancelled?: boolean,
  ) => Promise<void>;
  markJobCompleted: (
    jobId: string,
    receipt: ReminderDeliveryReceipt,
  ) => Promise<void>;
  failJobPermanently: (jobId: string, code: string) => Promise<void>;
  resetJobForRetry: (jobId: string, code: string) => Promise<void>;
};

export async function executeReminderDelivery(
  input: {
    jobId: string;
    attempt: number;
    maxAttempts: number;
    reminder: ReminderDeliveryRecord;
    now?: Date;
  },
  deps: ReminderDeliveryDeps,
): Promise<{ status: "completed"; receipt: ReminderDeliveryReceipt }> {
  const { jobId, attempt, maxAttempts, reminder } = input;
  const now = input.now ?? new Date();

  if (reminder.status !== "SCHEDULED" || reminder.remindAt > now) {
    await deps.markReminderFailed(reminder.id, "REMINDER_NOT_DUE", true);
    await deps.failJobPermanently(jobId, "REMINDER_NOT_DUE");
    throw new PermanentJobError(
      "REMINDER_NOT_DUE",
      "Reminder is not scheduled or not yet due",
    );
  }

  if (
    !reminder.user.reminderEmailConsent ||
    !reminder.user.reminderEmailConsentAt
  ) {
    await deps.markReminderFailed(
      reminder.id,
      "REMINDER_CONSENT_REQUIRED",
      true,
    );
    await deps.failJobPermanently(jobId, "REMINDER_CONSENT_REQUIRED");
    throw new PermanentJobError(
      "REMINDER_CONSENT_REQUIRED",
      "Explicit persisted user consent is required for reminder delivery",
    );
  }

  if (!deps.provider) {
    await deps.markReminderFailed(reminder.id, "REMINDER_PROVIDER_UNAVAILABLE");
    await deps.failJobPermanently(jobId, "REMINDER_PROVIDER_UNAVAILABLE");
    throw new PermanentJobError(
      "REMINDER_PROVIDER_UNAVAILABLE",
      "No reminder notification provider is configured",
    );
  }

  try {
    if (!(await deps.confirmCurrentConsent(reminder.id))) {
      await deps.markReminderFailed(
        reminder.id,
        "REMINDER_CONSENT_WITHDRAWN",
        true,
      );
      await deps.failJobPermanently(jobId, "REMINDER_CONSENT_WITHDRAWN");
      throw new PermanentJobError(
        "REMINDER_CONSENT_WITHDRAWN",
        "Reminder delivery consent was withdrawn",
      );
    }
    const template = renderReminderEmail({
      type: reminder.type,
      message: reminder.message,
      remindAt: reminder.remindAt,
      timeZone: reminder.timeZone ?? "UTC",
    });
    const receipt = await deps.provider.sendReminderEmail({
      to: reminder.user.email,
      ...template,
      idempotencyKey: `reminder:${reminder.id}`,
    });
    await deps.markReminderDelivered(reminder.id, receipt);
    await deps.markJobCompleted(jobId, receipt);
    return { status: "completed", receipt };
  } catch (error) {
    if (error instanceof PermanentJobError) {
      if (
        error.code !== "REMINDER_CONSENT_REQUIRED" &&
        error.code !== "REMINDER_CONSENT_WITHDRAWN" &&
        error.code !== "REMINDER_NOT_DUE"
      )
        await deps.markReminderFailed(reminder.id, error.code);
      await deps.failJobPermanently(jobId, error.code);
      throw error;
    }
    const code =
      error instanceof TransientJobError
        ? error.code
        : "NOTIFICATION_PROVIDER_ERROR";
    if (attempt < maxAttempts) {
      await deps.resetJobForRetry(jobId, code);
    } else {
      await deps.markReminderFailed(reminder.id, code);
      await deps.failJobPermanently(jobId, code);
    }
    throw error;
  }
}
