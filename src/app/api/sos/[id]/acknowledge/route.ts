import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { acknowledgeSosIncident } from "@/lib/server/sos-service";

const AckSchema = z.object({
  status: z.enum(["responding", "arrived", "called"]).optional(),
  note: z.string().max(200).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = AckSchema.parse(await request.json().catch(() => ({})));
    const incident = await acknowledgeSosIncident(user, id, body);
    return jsonOk({ incident });
  } catch (err) {
    return jsonError(err);
  }
}
