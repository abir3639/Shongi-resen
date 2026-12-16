import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  deletePrescriptionForViewer,
  getPrescriptionByIdForViewer,
  updatePrescriptionDraft,
} from "@/lib/server/medicines-service";

const UpdatePrescriptionSchema = z.object({
  doctorName: z.string().max(140).nullable().optional(),
  hospitalName: z.string().max(180).nullable().optional(),
  prescriptionDate: z.string().max(30).nullable().optional(),
  sharedWithFamily: z.boolean().optional(),
  reviewStatus: z
    .enum(["draft", "needs_review", "partially_confirmed", "confirmed", "archived"])
    .optional(),
  addMedicine: z
    .object({
      brandName: z.string().min(1).max(140),
      genericName: z.string().max(140).nullable().optional(),
      dosageForm: z.string().max(60).nullable().optional(),
      strengthValue: z.string().max(40).nullable().optional(),
      strengthUnit: z.string().max(20).nullable().optional(),
      morningQuantity: z.number().min(0).max(20).nullable().optional(),
      afternoonQuantity: z.number().min(0).max(20).nullable().optional(),
      eveningQuantity: z.number().min(0).max(20).nullable().optional(),
      nightQuantity: z.number().min(0).max(20).nullable().optional(),
      foodInstructions: z.string().max(160).nullable().optional(),
      durationValue: z.number().int().min(1).max(365).nullable().optional(),
      durationUnit: z.enum(["days", "weeks", "months"]).nullable().optional(),
      durationType: z
        .enum(["fixed", "calendar_month", "ongoing", "as_needed", "unknown"])
        .optional(),
      asNeeded: z.boolean().optional(),
      specialInstructions: z.string().max(240).nullable().optional(),
    })
    .optional(),
  updateMedicine: z
    .object({
      id: z.string().min(1),
      brandName: z.string().max(140).nullable().optional(),
      genericName: z.string().max(140).nullable().optional(),
      dosageForm: z.string().max(60).nullable().optional(),
      strengthValue: z.string().max(40).nullable().optional(),
      strengthUnit: z.string().max(20).nullable().optional(),
      morningQuantity: z.number().min(0).max(20).nullable().optional(),
      afternoonQuantity: z.number().min(0).max(20).nullable().optional(),
      eveningQuantity: z.number().min(0).max(20).nullable().optional(),
      nightQuantity: z.number().min(0).max(20).nullable().optional(),
      intervalInstructions: z.string().max(120).nullable().optional(),
      foodInstructions: z.string().max(160).nullable().optional(),
      durationValue: z.number().int().min(1).max(365).nullable().optional(),
      durationUnit: z.enum(["days", "weeks", "months"]).nullable().optional(),
      durationType: z
        .enum(["fixed", "calendar_month", "ongoing", "as_needed", "unknown"])
        .optional(),
      asNeeded: z.boolean().optional(),
      specialInstructions: z.string().max(240).nullable().optional(),
      needsDoctorClarification: z.boolean().optional(),
      remove: z.boolean().optional(),
    })
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const prescription = await getPrescriptionByIdForViewer(user, id);
    return jsonOk({ prescription });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = UpdatePrescriptionSchema.parse(await request.json());
    const prescription = await updatePrescriptionDraft(user, id, body);
    return jsonOk({ prescription });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    await deletePrescriptionForViewer(user, id);
    return jsonOk({ deleted: true });
  } catch (err) {
    return jsonError(err);
  }
}
