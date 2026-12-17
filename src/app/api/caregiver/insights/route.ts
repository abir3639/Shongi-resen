import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { answerCaregiverInsightsQuery } from "@/lib/server/caregiver-insights-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const InsightsSchema = z.object({
  guardianId: z.string().nullable().optional(),
  query: z.string().max(400).optional(),
  lang: z.enum(["en", "bn"]).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = InsightsSchema.parse(await request.json());
    const result = await answerCaregiverInsightsQuery(user, body);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
