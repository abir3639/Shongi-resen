import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  addSugarReadingForGuardian,
  deleteSugarReadingForGuardian,
} from "@/lib/server/guardian-extras";
import { jsonError, jsonOk } from "@/lib/server/http";

const SugarSchema = z.object({
  mmol: z.number().min(1).max(35),
  timing: z.enum(["Fasting", "After Meal", "Bedtime"]),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = SugarSchema.parse(await request.json());
    const reading = await addSugarReadingForGuardian(user, body.mmol, body.timing);
    return jsonOk({ reading }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return jsonOk({ error: "Reading id required" }, 400);
    await deleteSugarReadingForGuardian(user, id);
    return jsonOk({ deleted: true });
  } catch (err) {
    return jsonError(err);
  }
}
