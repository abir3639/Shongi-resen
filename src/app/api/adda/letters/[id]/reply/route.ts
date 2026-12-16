import { z } from "zod";
import { replyToFamilyLetter } from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const ReplySchema = z.object({
  bodyText: z.string().max(1500).optional(),
  audioDataUrl: z.string().nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = ReplySchema.parse(await request.json());
    const reply = await replyToFamilyLetter(user, id, body);
    return jsonOk({ reply }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
