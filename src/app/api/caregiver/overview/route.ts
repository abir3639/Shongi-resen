import { requireServerSession } from "@/lib/server/auth";
import { getCaregiverOverviewPayload } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET(request: Request) {
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent") || undefined;
    const payload = await getCaregiverOverviewPayload(user, parentId);
    return jsonOk(payload);
  } catch (err) {
    return jsonError(err);
  }
}
