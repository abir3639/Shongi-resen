import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { respondToNudge } from "@/lib/server/sos-service";

const RespondSchema = z.object({
  responseKey: z.enum(["okay", "took_it", "call_later"]),
  note: z.string().max(200).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = RespondSchema.parse(await request.json());
    const nudge = await respondToNudge(user, id, body);
    return jsonOk({ nudge });
  } catch (err) {
    return jsonError(err);
  }
}
