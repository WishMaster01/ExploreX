import { PermanentJobError, TransientJobError } from "./contracts";
import type {
  NotificationProvider,
  ReminderDeliveryReceipt,
} from "./notification-provider";

export type ReminderDeliveryRecord = {
  id: string;
  type: string;
  message: string;
  remindAt: Date;
  status: string;
  user: {
    email: string;
    reminderEmailConsent: boolean;
    reminderEmailConsentAt: Date | null;
  };
};

export type ReminderDeliveryDeps = {
  provider: NotificationProvider | null;
  markReminderCompleted: (reminderId: string) => Promise<void>;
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
    await deps.failJobPermanently(jobId, "REMINDER_CONSENT_REQUIRED");
    throw new PermanentJobError(
      "REMINDER_CONSENT_REQUIRED",
      "Explicit persisted user consent is required for reminder delivery",
    );
  }

  if (!deps.provider) {
    await deps.failJobPermanently(jobId, "REMINDER_PROVIDER_UNAVAILABLE");
    throw new PermanentJobError(
      "REMINDER_PROVIDER_UNAVAILABLE",
      "No reminder notification provider is configured",
    );
  }

  try {
    const receipt = await deps.provider.sendReminderEmail({
      to: reminder.user.email,
      subject: `ExploreX ${reminder.type.toLowerCase()} reminder`,
      text: reminder.message,
      idempotencyKey: `reminder:${reminder.id}`,
    });
    await deps.markReminderCompleted(reminder.id);
    await deps.markJobCompleted(jobId, receipt);
    return { status: "completed", receipt };
  } catch (error) {
    if (error instanceof PermanentJobError) {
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
      await deps.failJobPermanently(jobId, code);
    }
    throw error;
  }
}
