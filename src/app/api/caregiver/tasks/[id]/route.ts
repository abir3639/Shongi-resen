import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { performCareTaskAction } from "@/lib/server/caregiver-family-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const ActionSchema = z.object({
  action: z.enum([
    "accept",
    "decline",
    "reschedule",
    "complete",
    "reopen",
    "cancel",
    "assign",
  ]),
  dueAtUtc: z.string().nullable().optional(),
  dueTimezone: z.string().max(80).optional(),
  ownerId: z.string().nullable().optional(),
  note: z.string().max(240).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = ActionSchema.parse(await request.json());
    const task = await performCareTaskAction(user, id, body);
    return jsonOk({ task });
  } catch (err) {
    return jsonError(err);
  }
}
