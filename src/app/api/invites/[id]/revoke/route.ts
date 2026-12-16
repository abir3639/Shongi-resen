import { requireServerSession } from "@/lib/server/auth";
import { revokeInvitation } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    await revokeInvitation(user, id);
    return jsonOk({ revoked: true });
  } catch (err) {
    return jsonError(err);
  }
}
