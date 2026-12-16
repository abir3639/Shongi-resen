import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { completeDailyFunActivity } from "@/lib/server/today-service";

const CompleteFunSchema = z.object({
  activityId: z.string().min(1).max(80),
  activityKind: z.string().min(1).max(40),
  activityTitle: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CompleteFunSchema.parse(await request.json());
    const result = await completeDailyFunActivity(user, body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
