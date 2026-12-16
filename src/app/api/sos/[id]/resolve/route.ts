import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { resolveSosIncident } from "@/lib/server/sos-service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const incident = await resolveSosIncident(user, id);
    return jsonOk({ incident });
  } catch (err) {
    return jsonError(err);
  }
}
