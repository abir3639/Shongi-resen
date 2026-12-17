import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { computeGoodTimeToCall } from "@/lib/server/caregiver-family-service";
import { jsonError, jsonOk } from "@/lib/server/http";

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const guardianId = searchParams.get("parent");
    if (!guardianId) {
      return jsonOk({ result: null });
    }
    const result = await computeGoodTimeToCall(user.id, guardianId);
    return jsonOk({ result });
  } catch (err) {
    return jsonError(err);
  }
}
