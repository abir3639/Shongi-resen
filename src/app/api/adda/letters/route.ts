import { z } from "zod";
import {
  createOrSendFamilyLetter,
  updateFamilyLetter,
} from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateLetterSchema = z.object({
  recipientId: z.string().min(1),
  title: z.string().max(140).optional(),
  bodyText: z.string().max(4000).optional(),
  paperStyle: z.enum(["ivory", "floral", "vintage", "sage"]).optional(),
  audioDataUrl: z.string().nullable().optional(),
  photoDataUrl: z.string().nullable().optional(),
  videoDataUrl: z.string().nullable().optional(),
  drawingDataUrl: z.string().nullable().optional(),
  asDraft: z.boolean().optional(),
});

const PatchLetterSchema = z.object({
  letterId: z.string().min(1),
  markRead: z.boolean().optional(),
  isFavorite: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  sendDraft: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateLetterSchema.parse(await request.json());
    const letter = await createOrSendFamilyLetter(user, body);
    return jsonOk({ letter }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = PatchLetterSchema.parse(await request.json());
    const letter = await updateFamilyLetter(user, body.letterId, body);
    return jsonOk({ letter });
  } catch (err) {
    return jsonError(err);
  }
}
