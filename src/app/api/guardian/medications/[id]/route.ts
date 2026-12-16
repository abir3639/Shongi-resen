import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  archiveMedicationSchedule,
  updateMedicationSchedule,
} from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const PatchMedSchema = z.object({
  label: z.string().min(1).max(120).optional(),
  genericName: z.string().max(120).optional(),
  dosage: z.string().max(80).optional(),
  instructions: z.string().max(200).optional(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  recordedAudioUrl: z.string().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = PatchMedSchema.parse(await request.json());
    const schedule = await updateMedicationSchedule(user, id, body);
    return jsonOk({ schedule });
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
    await archiveMedicationSchedule(user, id);
    return jsonOk({ archived: true });
  } catch (err) {
    return jsonError(err);
  }
}
