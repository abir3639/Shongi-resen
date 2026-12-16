import { requireServerSession } from "@/lib/server/auth";
import { listGrantsForUser } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET() {
  try {
    const user = await requireServerSession();
    return jsonOk({ grants: await listGrantsForUser(user) });
  } catch (err) {
    return jsonError(err);
  }
}
