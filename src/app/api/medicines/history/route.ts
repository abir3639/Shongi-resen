import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { getMedicineHistoryReport } from "@/lib/server/medicines-service";

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const rangeParam = searchParams.get("range");
    const range =
      rangeParam === "today" ||
      rangeParam === "7d" ||
      rangeParam === "30d" ||
      rangeParam === "custom"
        ? rangeParam
        : "7d";
    const report = await getMedicineHistoryReport(user, {
      patientId: searchParams.get("patientId"),
      range,
      fromDate: searchParams.get("from"),
      toDate: searchParams.get("to"),
      scheduleId: searchParams.get("scheduleId"),
    });
    return jsonOk({ report });
  } catch (err) {
    return jsonError(err);
  }
}
