import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { getTodayHubPayload } from "@/lib/server/today-service";

export async function GET() {
  try {
    const user = await requireServerSession();
    const hub = await getTodayHubPayload(user);
    return jsonOk(hub);
  } catch (err) {
    return jsonError(err);
  }
}
