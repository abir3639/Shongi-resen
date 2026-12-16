import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { performDoseAction } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const DoseActionSchema = z.object({
  action: z.enum(["take", "skip", "snooze", "undo"]),
  snoozeMinutes: z.number().int().min(5).max(180).optional(),
  reason: z.string().max(200).optional(),
  source: z
    .enum(["guardian_tap", "guardian_voice", "guardian_correction"])
    .optional(),
  idempotencyKey: z.string().max(120).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = DoseActionSchema.parse(await request.json());
    const occurrence = await performDoseAction(user, id, body);
    return jsonOk({ occurrence });
  } catch (err) {
    return jsonError(err);
  }
}
