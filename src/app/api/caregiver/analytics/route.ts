import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  ALLOWED_ANALYTICS_EVENTS,
  recordConsentedAnalyticsEvent,
} from "@/lib/server/consented-analytics";
import { jsonError, jsonOk } from "@/lib/server/http";

const Schema = z.object({
  eventName: z.enum(ALLOWED_ANALYTICS_EVENTS),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = Schema.parse(await request.json());
    const result = await recordConsentedAnalyticsEvent(
      user,
      body.eventName,
      body.metadata
    );
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
