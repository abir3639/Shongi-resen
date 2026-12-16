import { z } from "zod";
import { comparePackageToConfirmedMedicine } from "@/lib/medicines/package-match";
import { getPrescriptionAiProvider } from "@/lib/server/ai-prescription-provider";
import { checkRateLimit, requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  listExtendedMedicationSchedules,
  resolveAuthorizedMedicinePatient,
} from "@/lib/server/medicines-service";

const ScanPackageSchema = z.object({
  patientId: z.string().nullable().optional(),
  imageDataUrl: z.string().min(20),
  mimeType: z.string().optional(),
  compareScheduleId: z.string().nullable().optional(),
  expectedMedicine: z
    .object({
      brandName: z.string(),
      genericName: z.string().nullable().optional(),
      strength: z.string().nullable().optional(),
      dosageForm: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    checkRateLimit(`pkg-scan:${user.id}`, 20, 10 * 60_000);
    const body = ScanPackageSchema.parse(await request.json());
    const target = await resolveAuthorizedMedicinePatient(user, body.patientId);

    const match = body.imageDataUrl
      .trim()
      .match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      return jsonError(
        new Error("Please upload a JPG, PNG, or WebP photo of the medicine package.")
      );
    }
    const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
    const base64Data = match[2].replace(/\s+/g, "");

    let expected = body.expectedMedicine ?? null;
    if (!expected && body.compareScheduleId) {
      const schedules = await listExtendedMedicationSchedules(target.patientId);
      const found = schedules.find((s) => s.id === body.compareScheduleId);
      if (found) {
        expected = {
          brandName: found.label,
          genericName: found.genericName,
          strength: [found.strengthValue, found.strengthUnit]
            .filter(Boolean)
            .join(" ") || null,
          dosageForm: found.dosageForm,
        };
      }
    }

    const provider = getPrescriptionAiProvider();
    const outcome = await provider.extractPackage({
      pageNumber: 1,
      mimeType,
      base64Data,
    });

    const comparison = comparePackageToConfirmedMedicine({
      aiConfigured: outcome.aiConfigured,
      aiStatus: outcome.aiStatus,
      extracted: outcome.extracted,
      expected,
    });

    return jsonOk({
      ...comparison,
      errorMessageEn: outcome.errorMessageEn,
      errorMessageBn: outcome.errorMessageBn,
    });
  } catch (err) {
    return jsonError(err);
  }
}
