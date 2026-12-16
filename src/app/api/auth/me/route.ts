import { getServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET() {
  try {
    const profile = await getServerSession();
    return jsonOk({ profile });
  } catch (err) {
    return jsonError(err);
  }
}
