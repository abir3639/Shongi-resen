import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { recordGameSessionEvent } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const GameEventSchema = z.object({
  sessionId: z.string().optional(),
  gameKind: z.string().min(1).max(60),
  gameTitle: z.string().min(1).max(100),
  action: z.enum(["start", "heartbeat", "pause", "complete", "abandon"]),
  activeSecondsDelta: z.number().min(0).max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = GameEventSchema.parse(await request.json());
    const session = await recordGameSessionEvent(user, body);
    return jsonOk({ session });
  } catch (err) {
    return jsonError(err);
  }
}
