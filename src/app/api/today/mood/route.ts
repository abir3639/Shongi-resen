import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";
import { saveDailyMoodEntry } from "@/lib/server/today-service";

const MoodSchema = z.object({
  moodLevel: z.enum(["great", "good", "okay", "sad", "unwell"]),
  note: z.string().max(400).optional(),
  audioDataUrl: z.string().nullable().optional(),
  isShared: z.boolean().optional().default(false),
  sharedWithUserIds: z.array(z.string()).optional().default([]),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = MoodSchema.parse(await request.json());
    const result = await saveDailyMoodEntry(user, body);
    return jsonOk(result, 201);
  } catch (err) {
    return jsonError(err);
  }
}
