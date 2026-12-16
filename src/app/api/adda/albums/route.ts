import { z } from "zod";
import {
  createMemoryAlbum,
  uploadAlbumPhoto,
} from "@/lib/server/adda-service";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const AlbumOrPhotoSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("album"),
    title: z.string().min(1).max(100),
    description: z.string().max(260).optional(),
  }),
  z.object({
    kind: z.literal("photo"),
    imageDataUrl: z.string().min(20),
    caption: z.string().max(320).optional(),
    capturedDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    locationLabel: z.string().max(120).optional(),
    peopleLabels: z.array(z.string().max(50)).max(12).optional(),
    voiceCaptionUrl: z.string().nullable().optional(),
    albumId: z.string().nullable().optional(),
    audienceScope: z.enum(["family", "selected", "private"]).optional(),
    audienceUserIds: z.array(z.string()).optional(),
  }),
]);

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = AlbumOrPhotoSchema.parse(await request.json());
    if (body.kind === "album") {
      const album = await createMemoryAlbum(user, body);
      return jsonOk({ album }, 201);
    }
    const photo = await uploadAlbumPhoto(user, body);
    return jsonOk({ photo }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
