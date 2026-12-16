import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import {
  deleteFamilyMemory,
  updateFamilyMemory,
} from "@/lib/server/today-service";

const PatchMemorySchema = z.object({
  toggleReaction: z.boolean().optional(),
  isFavorite: z.boolean().optional(),
  commentBody: z.string().max(300).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = PatchMemorySchema.parse(await request.json());
    const memory = await updateFamilyMemory(user, id, body);
    return jsonOk({ memory });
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
    await deleteFamilyMemory(user, id);
    return jsonOk({ deleted: true });
  } catch (err) {
    return jsonError(err);
  }
}
