import { z } from "zod";
import { updateAddaPreferences } from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const PrefsSchema = z.object({
  viewMode: z.enum(["veranda", "simple"]).optional(),
  companionId: z.enum(["tuni", "mini", "mithu", "niribili"]).optional(),
  preferredAddress: z.string().max(60).optional(),
  atmosphereOverride: z
    .enum(["auto", "morning", "afternoon", "evening", "night", "rainy"])
    .optional(),
  ambientSoundEnabled: z.boolean().optional(),
  animationsEnabled: z.boolean().optional(),
  memoryConsentEnabled: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PrefsSchema.parse(await request.json());
    const preferences = await updateAddaPreferences(user, body);
    return jsonOk({ preferences });
  } catch (err) {
    return jsonError(err);
  }
}
