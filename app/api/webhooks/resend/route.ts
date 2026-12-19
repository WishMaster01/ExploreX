import { prisma } from "@/lib/db";
import { getServerEnvironment } from "@/lib/env";
import { withRequestMetrics } from "@/lib/observability/request-metrics";
import { validResendWebhookSignature } from "@/lib/jobs/resend-webhook";

async function __route_POST(request: Request) {
  const secret = getServerEnvironment().RESEND_WEBHOOK_SECRET;
  if (!secret)
    return new Response("Webhook is not configured", { status: 503 });
  const raw = await request.text();
  if (!validResendWebhookSignature(raw, request.headers, secret))
    return new Response("Invalid signature", { status: 400 });
  let data: { type?: string; data?: { email_id?: string } };
  try {
    data = JSON.parse(raw);
  } catch {
    return new Response("Invalid payload", { status: 400 });
  }
  const eventId = request.headers.get("svix-id")!;
  const type = data.type ?? "";
  const messageId = data.data?.email_id;
  if (
    !/^email\.(sent|delivered|delivery_delayed|bounced|complained|failed|suppressed)$/.test(
      type,
    )
  )
    return new Response(null, { status: 204 });
  try {
    await prisma.$transaction(async (tx) => {
      await tx.notificationProviderEvent.create({
        data: { id: eventId, type },
      });
      if (!messageId) return;
      const deliveryStatus = [
        "email.bounced",
        "email.complained",
        "email.failed",
        "email.suppressed",
      ].includes(type)
        ? "FAILED"
        : null;
      if (deliveryStatus)
        await tx.reminder.updateMany({
          where: { emailProviderMessageId: messageId },
          data: { deliveryStatus, deliveryFailureCode: type },
        });
      if (type === "email.delivered")
        await tx.reminder.updateMany({
          where: { emailProviderMessageId: messageId },
          data: {
            deliveryStatus: "SENT",
            deliveredAt: new Date(),
            deliveryFailureCode: null,
          },
        });
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002")
      return new Response(null, { status: 204 });
    throw error;
  }
  return new Response(null, { status: 204 });
}

export function POST(...args: Parameters<typeof __route_POST>) {
  const request =
    args[0] instanceof Request
      ? args[0]
      : new Request("http://localhost/api/webhooks/resend", { method: "POST" });
  return withRequestMetrics(request, "POST /api/webhooks/resend", () =>
    __route_POST(...args),
  );
}
