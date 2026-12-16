import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { lookupMedicineFromMedex } from "@/lib/server/medex-lookup";

export async function GET(request: Request) {
  await connection();
  try {
    await requireServerSession();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim();
    const detail = searchParams.get("detail") === "1";
    const brandUrl = searchParams.get("url");

    const data = await lookupMedicineFromMedex(q, {
      fetchDetail: detail,
      brandUrl,
    });
    return jsonOk(data);
  } catch (err) {
    return jsonError(err);
  }
}
