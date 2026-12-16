import { requireServerSession } from "@/lib/server/auth";
import { leaveFamilyPool } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function POST() {
  try {
    const user = await requireServerSession();
    await leaveFamilyPool(user);
    return jsonOk({ left: true });
  } catch (err) {
    return jsonError(err);
  }
}
