import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { updateMedicalSafetyProfile } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const MedSafetySchema = z.object({
  bloodGroup: z.string().max(20).optional(),
  allergies: z.array(z.string().max(80)).max(20).optional(),
  conditions: z.array(z.string().max(120)).max(20).optional(),
  homeAddress: z.string().max(300).optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = MedSafetySchema.parse(await request.json());
    const medicalProfile = await updateMedicalSafetyProfile(user, body);
    return jsonOk({ medicalProfile });
  } catch (err) {
    return jsonError(err);
  }
}
