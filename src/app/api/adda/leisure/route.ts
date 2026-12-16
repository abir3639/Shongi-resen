import { z } from "zod";
import { updateLeisurePlayback } from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const LeisureSchema = z.object({
  itemId: z.string().min(1).max(80),
  isFavorite: z.boolean().optional(),
  lastPositionSec: z.number().min(0).max(86400).optional(),
  incrementPlay: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = LeisureSchema.parse(await request.json());
    const state = await updateLeisurePlayback(user, body);
    return jsonOk({ state });
  } catch (err) {
    return jsonError(err);
  }
}
