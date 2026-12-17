import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { sendThinkingOfYouMessage } from "@/lib/server/caregiver-expenses-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const Schema = z.object({
  guardianId: z.string().min(1),
  noteEn: z.string().max(220).optional(),
  noteBn: z.string().max(220).optional(),
  idempotencyKey: z.string().max(80).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = Schema.parse(await request.json());
    const result = await sendThinkingOfYouMessage(user, body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
