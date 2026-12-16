import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  createMedicationSchedule,
  listMedicationSchedules,
} from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateMedSchema = z.object({
  label: z.string().min(1).max(120),
  genericName: z.string().max(120).optional(),
  dosage: z.string().max(80).optional(),
  instructions: z.string().max(200).optional(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/),
  stripImage: z.string().max(300).optional(),
  childVoiceScriptBn: z.string().max(500).optional(),
});

export async function GET() {
  try {
    const user = await requireServerSession();
    return jsonOk({ schedules: await listMedicationSchedules(user.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateMedSchema.parse(await request.json());
    const schedule = await createMedicationSchedule(user, body);
    return jsonOk({ schedule }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
