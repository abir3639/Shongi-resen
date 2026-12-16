import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { markNotificationRead } from "@/lib/server/push";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    await markNotificationRead(user.id, id);
    return jsonOk({ read: true });
  } catch (err) {
    return jsonError(err);
  }
}
