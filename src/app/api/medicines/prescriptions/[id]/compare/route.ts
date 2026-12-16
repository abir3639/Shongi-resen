import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { comparePrescriptionWithPrevious } from "@/lib/server/medicines-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const previousId = searchParams.get("previousId");
    const comparison = await comparePrescriptionWithPrevious(
      user,
      id,
      previousId
    );
    return jsonOk({ comparison });
  } catch (err) {
    return jsonError(err);
  }
}
