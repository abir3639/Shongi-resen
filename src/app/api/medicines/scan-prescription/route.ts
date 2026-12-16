import { z } from "zod";
import { checkRateLimit, requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { scanAndCreatePrescriptionDraft } from "@/lib/server/medicines-service";

const QualityWarningSchema = z.object({
  code: z.enum([
    "blur",
    "low_light",
    "glare",
    "low_resolution",
    "orientation",
    "cropped",
  ]),
  en: z.string(),
  bn: z.string(),
});

const QualitySchema = z
  .object({
    resolutionOk: z.boolean(),
    width: z.number(),
    height: z.number(),
    brightnessScore: z.number(),
    blurScore: z.number(),
    glareRatio: z.number(),
    warnings: z.array(QualityWarningSchema),
    overall: z.enum(["good", "caution", "poor"]),
  })
  .nullable()
  .optional();

const ScanPrescriptionSchema = z.object({
  patientId: z.string().nullable().optional(),
  pages: z
    .array(
      z.object({
        dataUrl: z.string().min(20),
        processedDataUrl: z.string().nullable().optional(),
        mimeType: z.string().optional(),
        fileName: z.string().max(160).optional(),
        width: z.number().int().positive().nullable().optional(),
        height: z.number().int().positive().nullable().optional(),
        qualityReport: QualitySchema,
      })
    )
    .max(6)
    .optional(),
  manualRawText: z.string().max(12000).optional(),
  doctorName: z.string().max(140).nullable().optional(),
  hospitalName: z.string().max(180).nullable().optional(),
  prescriptionDate: z.string().max(30).nullable().optional(),
  sharedWithFamily: z.boolean().optional(),
  consentToAiProcessing: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    checkRateLimit(`rx-scan:${user.id}`, 12, 10 * 60_000);
    const body = ScanPrescriptionSchema.parse(await request.json());
    const result = await scanAndCreatePrescriptionDraft(user, body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
