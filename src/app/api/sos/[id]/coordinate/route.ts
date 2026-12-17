import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { coordinateSosIncident } from "@/lib/server/sos-service";

const CoordinateSchema = z.object({
  action: z.enum([
    "responder_accepted",
    "contact_attempt",
    "confirmed_contact",
    "local_help_requested",
    "handover_requested",
    "handover_accepted",
  ]),
  note: z.string().max(280).optional(),
  targetUserId: z.string().nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = CoordinateSchema.parse(await request.json());
    const incident = await coordinateSosIncident(user, id, body);
    return jsonOk({ incident });
  } catch (err) {
    return jsonError(err);
  }
}
