import { NextResponse } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { buildDoctorVisitReport } from "@/lib/server/caregiver-health-service";
import { generateDoctorVisitPdfBuffer } from "@/lib/server/doctor-visit-pdf";
import { jsonError } from "@/lib/server/http";

const PdfSchema = z.object({
  guardianId: z.string().min(1),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sections: z.array(z.string()).min(1),
  lang: z.enum(["en", "bn"]).default("en"),
  clinicianNotes: z.string().max(1000).optional(),
  questions: z.array(z.string().max(240)).max(20).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PdfSchema.parse(await request.json());
    const report = await buildDoctorVisitReport(user, body);
    const { buffer } = await generateDoctorVisitPdfBuffer(report);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="shongi-doctor-visit-${body.dateFrom}-to-${body.dateTo}.pdf"`,
        "Cache-Control": "no-store, private",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
