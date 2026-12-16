import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { listNotificationsForUser } from "@/lib/server/push";

export async function GET() {
  try {
    const user = await requireServerSession();
    return jsonOk({ notifications: await listNotificationsForUser(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}
