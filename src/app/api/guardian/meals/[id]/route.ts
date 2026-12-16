import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { deleteMealEntry, updateMealEntry } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const MealPatchSchema = z.object({
  mealSlot: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional(),
  adequacy: z.enum(["full", "light", "skipped", "unsure"]).optional(),
  foodNote: z.string().max(300).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = MealPatchSchema.parse(await request.json());
    const meal = await updateMealEntry(user, id, body);
    return jsonOk({ meal });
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
    await deleteMealEntry(user, id);
    return jsonOk({ deleted: true });
  } catch (err) {
    return jsonError(err);
  }
}
