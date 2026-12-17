import { connection } from "next/server";
import { NextResponse } from "next/server";
import { AuthError, checkRateLimit } from "@/lib/server/auth";
import { resolveDoctorVisitShareByToken } from "@/lib/server/caregiver-health-service";
import { generateDoctorVisitPdfBuffer } from "@/lib/server/doctor-visit-pdf";
import { jsonError } from "@/lib/server/http";

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

/**
 * Public, parent-authorized, expiring doctor-visit share.
 *
 * Phase 8: a clinician opening the link now receives the printable Bengali/
 * English PDF (previously raw JSON). `?format=json` keeps the JSON payload for
 * programmatic use. Requests are rate-limited per client address to slow down
 * token guessing (tokens are 24 random bytes and stored only as hashes).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  await connection();
  try {
    const forwarded = request.headers.get("x-forwarded-for") ?? "";
    const clientKey =
      forwarded.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";
    const rl = await checkRateLimit(`dv-share:${clientKey}`, 30, 300);
    if (!rl.allowed) {
      throw new AuthError(
        `Too many requests. Please wait ${rl.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const { token } = await context.params;
    const report = await resolveDoctorVisitShareByToken(token);
    const format = new URL(request.url).searchParams.get("format");

    if (format === "json") {
      return NextResponse.json({ report }, { status: 200, headers: PRIVATE_HEADERS });
    }

    const { buffer } = await generateDoctorVisitPdfBuffer(report);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="shongi-doctor-visit-summary.pdf"',
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
