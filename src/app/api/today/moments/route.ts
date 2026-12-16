import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { sendFamilyMoment } from "@/lib/server/today-service";

const SendMomentSchema = z.object({
  recipientId: z.string().min(1),
  momentType: z.enum([
    "love",
    "hug",
    "good_morning",
    "good_night",
    "voice",
    "photo",
    "note",
  ]),
  messageText: z.string().max(400).optional(),
  audioDataUrl: z.string().nullable().optional(),
  photoDataUrl: z.string().nullable().optional(),
  replyToMomentId: z.string().nullable().optional(),
  idempotencyKey: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = SendMomentSchema.parse(await request.json());
    const result = await sendFamilyMoment(user, body);
    return jsonOk(result, result.created ? 201 : 200);
  } catch (err) {
    return jsonError(err);
  }
}
