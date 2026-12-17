import { connection } from "next/server";
import { NextResponse } from "next/server";
import { resolveDoctorVisitShareByToken } from "@/lib/server/caregiver-health-service";
import { jsonError } from "@/lib/server/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  await connection();
  try {
    const { token } = await context.params;
    const report = await resolveDoctorVisitShareByToken(token);
    return NextResponse.json(
      { report },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, private",
          "X-Robots-Tag": "noindex, nofollow",
        },
      }
    );
  } catch (err) {
    return jsonError(err);
  }
}
