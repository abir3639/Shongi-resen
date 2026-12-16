import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { updateFamilyMoment } from "@/lib/server/today-service";

const PatchMomentSchema = z.object({
  markRead: z.boolean().optional(),
  reactionKey: z.enum(["heart", "hug", "smile", "pray"]).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = PatchMomentSchema.parse(await request.json());
    const moment = await updateFamilyMoment(user, id, body);
    return jsonOk({ moment });
  } catch (err) {
    return jsonError(err);
  }
}
