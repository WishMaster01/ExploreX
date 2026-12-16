import { getServerEnvironment } from "@/lib/env";
import { fetchWithTimeout } from "@/lib/travel-data/fetch-with-timeout";
import { PermanentJobError, TransientJobError } from "./contracts";

export type ReminderEmailInput = {
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
};

export type ReminderDeliveryReceipt = {
  provider: string;
  messageId: string;
  deliveredAt: string;
};

export interface NotificationProvider {
  readonly name: string;
  sendReminderEmail(
    input: ReminderEmailInput,
  ): Promise<ReminderDeliveryReceipt>;
}

export class ResendNotificationProvider implements NotificationProvider {
  readonly name = "resend";

  constructor(
    private readonly apiKey: string,
    private readonly fromEmail: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async sendReminderEmail(
    input: ReminderEmailInput,
  ): Promise<ReminderDeliveryReceipt> {
    let response: Response;
    try {
      response = await fetchWithTimeout(
        this.fetcher,
        "https://api.resend.com/emails",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": input.idempotencyKey,
          },
          body: JSON.stringify({
            from: this.fromEmail,
            to: [input.to],
            subject: input.subject,
            text: input.text,
          }),
        },
        10_000,
      );
    } catch {
      throw new TransientJobError(
        "NOTIFICATION_PROVIDER_TIMEOUT",
        "Notification provider request failed or timed out",
      );
    }

    if (response.status === 429 || response.status >= 500) {
      throw new TransientJobError(
        "NOTIFICATION_PROVIDER_TRANSIENT",
        `Notification provider returned ${response.status}`,
      );
    }
    if (!response.ok) {
      throw new PermanentJobError(
        "NOTIFICATION_PROVIDER_REJECTED",
        `Notification provider rejected delivery with ${response.status}`,
      );
    }
    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
    };
    return {
      provider: this.name,
      messageId: payload.id ?? input.idempotencyKey,
      deliveredAt: new Date().toISOString(),
    };
  }
}

export function getNotificationProvider(
  env = getServerEnvironment(),
): NotificationProvider | null {
  if (!env.RESEND_API_KEY || !env.REMINDER_FROM_EMAIL) return null;
  return new ResendNotificationProvider(
    env.RESEND_API_KEY,
    env.REMINDER_FROM_EMAIL,
  );
}
