import { requireServerSession } from "@/lib/server/auth";
import { getGuardianTodayPayload } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET() {
  try {
    const user = await requireServerSession();
    const payload = await getGuardianTodayPayload(user);
    return jsonOk(payload);
  } catch (err) {
    return jsonError(err);
  }
}
