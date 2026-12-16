import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { updateUserTodayPreferences } from "@/lib/server/today-service";

const PrefsSchema = z.object({
  preferredCity: z.string().max(80).optional(),
  cityLat: z.number().min(-90).max(90).nullable().optional(),
  cityLng: z.number().min(-180).max(180).nullable().optional(),
  companionVoiceLang: z.enum(["bn-BD", "en-US"]).optional(),
  notifyMoments: z.boolean().optional(),
  notifyMemories: z.boolean().optional(),
  notifyGarden: z.boolean().optional(),
  notifyFun: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PrefsSchema.parse(await request.json());
    const preferences = await updateUserTodayPreferences(user.id, body);
    return jsonOk({ preferences });
  } catch (err) {
    return jsonError(err);
  }
}
