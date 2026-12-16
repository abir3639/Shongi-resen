import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { getAddaHubPayload } from "@/lib/server/adda-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    const hub = await getAddaHubPayload(user);
    return jsonOk(hub);
  } catch (err) {
    return jsonError(err);
  }
}
