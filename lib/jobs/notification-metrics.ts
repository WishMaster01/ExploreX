import "server-only";
import { prisma } from "@/lib/db";

/** Aggregate-only operational delivery metrics; contains no recipient or message data. */
export async function getNotificationDeliveryMetrics(
  since = new Date(Date.now() - 30 * 86_400_000),
) {
  const groups = await prisma.reminder.groupBy({
    by: ["deliveryStatus"],
    where: { updatedAt: { gte: since } },
    _count: { _all: true },
  });
  return Object.fromEntries(
    groups.map(({ deliveryStatus, _count }) => [deliveryStatus, _count._all]),
  );
}
