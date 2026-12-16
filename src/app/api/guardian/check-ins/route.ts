import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { recordCheckIn } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const CheckInSchema = z.object({
  kind: z.enum(["im_okay", "mood", "symptom"]),
  mood: z.string().max(40).nullable().optional(),
  symptomCode: z.string().max(40).nullable().optional(),
  note: z.string().max(400).optional(),
  isUrgent: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = CheckInSchema.parse(await request.json());
    const checkIn = await recordCheckIn(user, body);
    return jsonOk({ checkIn }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
