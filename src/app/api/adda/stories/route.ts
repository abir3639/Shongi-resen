import { z } from "zod";
import {
  createMemoryVoiceStory,
  deleteMemoryVoiceStory,
} from "@/lib/server/adda-service";
import { AuthError, requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const CreateStorySchema = z.object({
  memoryId: z.string().min(1),
  audioDataUrl: z.string().min(20),
  durationSeconds: z.number().min(0).max(600).optional(),
  transcriptNote: z.string().max(320).optional(),
  sharedWithFamily: z.boolean().optional(),
  recipientIds: z.array(z.string()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateStorySchema.parse(await request.json());
    const story = await createMemoryVoiceStory(user, body);
    return jsonOk({ story }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireServerSession();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return jsonError(
        new AuthError("Story id is required.", 400, "BAD_REQUEST")
      );
    }
    await deleteMemoryVoiceStory(user, id);
    return jsonOk({ deletedId: id });
  } catch (err) {
    return jsonError(err);
  }
}
