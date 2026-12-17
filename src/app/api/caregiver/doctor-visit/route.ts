import { connection } from "next/server";
import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  authorizeDoctorVisitShare,
  buildDoctorVisitReport,
  createDoctorVisitShare,
  listDoctorVisitShares,
  revokeDoctorVisitShare,
} from "@/lib/server/caregiver-health-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const ReportInputSchema = z.object({
  guardianId: z.string().min(1),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sections: z.array(z.string()).min(1),
  lang: z.enum(["en", "bn"]).default("en"),
  clinicianNotes: z.string().max(1000).optional(),
  questions: z.array(z.string().max(240)).max(20).optional(),
  createShare: z.boolean().optional(),
  recipientLabel: z.string().max(100).optional(),
  expiresInHours: z.number().int().min(1).max(168).optional(),
});

const PatchShareSchema = z.object({
  shareId: z.string().min(1),
  action: z.enum(["authorize", "revoke"]),
});

export async function GET(request: Request) {
  await connection();
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const parentId = searchParams.get("parent");
    if (!parentId) return jsonOk({ shares: [] });
    const shares = await listDoctorVisitShares(user, parentId);
    return jsonOk({ shares });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = ReportInputSchema.parse(await request.json());
    if (body.createShare) {
      const created = await createDoctorVisitShare(user, {
        guardianId: body.guardianId,
        recipientLabel: body.recipientLabel || "Clinician",
        dateFrom: body.dateFrom,
        dateTo: body.dateTo,
        sections: body.sections,
        lang: body.lang,
        expiresInHours: body.expiresInHours,
        clinicianNotes: body.clinicianNotes,
        questions: body.questions,
      });
      return jsonOk(created, 201);
    }
    const report = await buildDoctorVisitReport(user, body);
    return jsonOk({ report });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchShareSchema.parse(await request.json());
    if (body.action === "authorize") {
      await authorizeDoctorVisitShare(user, body.shareId);
    } else {
      await revokeDoctorVisitShare(user, body.shareId);
    }
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
