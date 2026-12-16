import "server-only";
import { Inngest } from "inngest";
import { getServerEnvironment } from "@/lib/env";
import { jobEventSchema } from "./contracts";

const environment = getServerEnvironment();

export const inngest = new Inngest({
  id: "explorex",
  eventKey: environment.INNGEST_EVENT_KEY,
  signingKey: environment.INNGEST_SIGNING_KEY,
  isDev: environment.INNGEST_DEV === "1",
});

export const JOB_REQUESTED_EVENT = "explorex/job.requested";
export const JOB_CANCELLED_EVENT = "explorex/job.cancelled";

export async function sendJobRequested(data: unknown, eventId?: string) {
  const parsed = jobEventSchema.parse(data);
  return inngest.send({
    name: JOB_REQUESTED_EVENT,
    data: parsed,
    ...(eventId ? { id: eventId } : {}),
  });
}

export async function sendJobCancelled(data: unknown) {
  const parsed = jobEventSchema.parse(data);
  return inngest.send({ name: JOB_CANCELLED_EVENT, data: parsed });
}
