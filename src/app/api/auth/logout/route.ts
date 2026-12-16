import { logoutCurrentSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function POST() {
  try {
    await logoutCurrentSession();
    return jsonOk({ signedOut: true });
  } catch (err) {
    return jsonError(err);
  }
}
