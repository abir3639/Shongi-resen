import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { exportCaregiverScopedData } from "@/lib/server/caregiver-profile-service";
import { jsonError, PRIVATE_NO_STORE_HEADERS } from "@/lib/server/http";

export async function GET() {
  await connection();
  try {
    const user = await requireServerSession();
    const payload = await exportCaregiverScopedData(user);
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        ...PRIVATE_NO_STORE_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="shongi-caregiver-export-${user.id.slice(0, 8)}.json"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
