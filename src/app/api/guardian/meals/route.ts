import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { logMealEntry } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const MealSchema = z.object({
  mealSlot: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  adequacy: z.enum(["full", "light", "skipped", "unsure"]),
  foodNote: z.string().max(300).optional(),
  photoUrl: z.string().max(500).nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = MealSchema.parse(await request.json());
    const meal = await logMealEntry(user, body);
    return jsonOk({ meal }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
