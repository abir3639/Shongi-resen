import { z } from "zod";
import { performSharedGardenAction } from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const GardenActionSchema = z.object({
  actionKind: z.enum([
    "plant",
    "water",
    "send_flower",
    "send_butterfly",
    "decorate",
  ]),
  variety: z
    .enum([
      "golap",
      "joba",
      "shiuli",
      "beli",
      "ganda",
      "rojonigondha",
      "surjomukhi",
      "oporajita",
    ])
    .optional(),
  plantId: z.string().optional(),
  plotX: z.number().min(5).max(95).optional(),
  plotY: z.number().min(15).max(90).optional(),
  decoration: z.string().max(40).optional(),
  messageText: z.string().max(260).optional(),
  voiceNoteUrl: z.string().nullable().optional(),
  idempotencyKey: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = GardenActionSchema.parse(await request.json());
    const garden = await performSharedGardenAction(user, body);
    return jsonOk({ garden });
  } catch (err) {
    return jsonError(err);
  }
}
