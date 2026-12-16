import { z } from "zod";
import {
  createLudoRoom,
  joinLudoRoom,
  submitLudoAction,
} from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateOrJoinSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("create"),
    mode: z.enum(["family", "local", "computer"]).default("computer"),
    invitedUserId: z.string().nullable().optional(),
    localGuestName: z.string().max(40).optional(),
  }),
  z.object({
    intent: z.literal("join"),
    roomIdOrCode: z.string().min(1).max(80),
  }),
]);

const ActionSchema = z.object({
  roomId: z.string().min(1),
  action: z.enum(["roll", "move"]),
  tokenId: z.number().int().min(0).max(3).optional(),
  forcedDice: z.number().int().min(1).max(6).optional(),
  idempotencyKey: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateOrJoinSchema.parse(await request.json());
    const room =
      body.intent === "create"
        ? await createLudoRoom(user, body)
        : await joinLudoRoom(user, body.roomIdOrCode);
    return jsonOk({ room }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = ActionSchema.parse(await request.json());
    const room = await submitLudoAction(user, body.roomId, body);
    return jsonOk({ room });
  } catch (err) {
    return jsonError(err);
  }
}
