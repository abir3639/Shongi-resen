import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { submitCaregiverFeedback } from "@/lib/server/caregiver-profile-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const FeedbackSchema = z.object({
  category: z.enum(["general", "bug", "accessibility", "feature"]).default("general"),
  message: z.string().min(4).max(1200),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = FeedbackSchema.parse(await request.json());
    const saved = await submitCaregiverFeedback(user, body);
    return jsonOk({ feedback: saved }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
