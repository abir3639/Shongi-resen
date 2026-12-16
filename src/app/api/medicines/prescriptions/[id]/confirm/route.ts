import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { confirmPrescriptionSelection } from "@/lib/server/medicines-service";

const ConfirmSchema = z.object({
  confirmItems: z
    .array(
      z.object({
        medicineId: z.string().min(1),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reminderTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).max(8),
        scheduleType: z
          .enum(["daily", "weekdays", "interval", "as_needed", "ongoing", "phased"])
          .optional(),
        weekdays: z.array(z.number().int().min(0).max(6)).nullable().optional(),
        intervalHours: z.number().int().min(1).max(24).nullable().optional(),
        skipElapsedOnStart: z.boolean().optional(),
        overridePatientMismatchConfirmed: z.boolean().optional(),
        initialInventoryQuantity: z.number().min(0).max(5000).nullable().optional(),
        inventoryUnit: z
          .enum([
            "tablets",
            "capsules",
            "bottles",
            "ml",
            "sachets",
            "puffs",
            "drops",
            "tubes",
            "units",
          ])
          .optional(),
      })
    )
    .default([]),
  confirmInvestigationIds: z.array(z.string()).optional(),
  confirmFollowUps: z
    .array(
      z.object({
        id: z.string(),
        scheduledDate: z.string().nullable().optional(),
      })
    )
    .optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = ConfirmSchema.parse(await request.json());
    const result = await confirmPrescriptionSelection(user, id, body);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
