import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  createMedicineVoiceReminder,
  updateOrDeleteMedicineVoiceReminder,
} from "@/lib/server/medicines-service";

const CreateVoiceSchema = z.object({
  patientId: z.string().nullable().optional(),
  scheduleId: z.string().nullable().optional(),
  medicineLabel: z.string().max(160).optional(),
  scriptBn: z.string().max(500).optional(),
  audioDataUrl: z.string().min(20),
});

const PatchVoiceSchema = z.object({
  reminderId: z.string().min(1),
  enabled: z.boolean().optional(),
  remove: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateVoiceSchema.parse(await request.json());
    const reminder = await createMedicineVoiceReminder(user, body);
    return jsonOk({ reminder }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchVoiceSchema.parse(await request.json());
    await updateOrDeleteMedicineVoiceReminder(user, body.reminderId, {
      enabled: body.enabled,
      remove: body.remove,
    });
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
