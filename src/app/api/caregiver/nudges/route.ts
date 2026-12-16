import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { sendCaregiverNudge } from "@/lib/server/sos-service";

const NudgeSchema = z.object({
  guardianId: z.string().min(1),
  presetKey: z.enum(["check_in", "medicine_gentle", "water_meal", "call_soon"]),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = NudgeSchema.parse(await request.json());
    const result = await sendCaregiverNudge(user, body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
