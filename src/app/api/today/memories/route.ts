import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { createFamilyMemory } from "@/lib/server/today-service";

const CreateMemorySchema = z.object({
  imageDataUrl: z.string().min(20),
  caption: z.string().max(300).optional(),
  voiceCaptionUrl: z.string().nullable().optional(),
  capturedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  audienceScope: z.enum(["family", "selected", "private"]).optional(),
  audienceUserIds: z.array(z.string()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CreateMemorySchema.parse(await request.json());
    const result = await createFamilyMemory(user, body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
