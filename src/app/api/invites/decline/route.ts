import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { declineInvitation } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const DeclineSchema = z.object({
  token: z.string().optional(),
  code: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = DeclineSchema.parse(await request.json());
    await declineInvitation(user, body);
    return jsonOk({ declined: true });
  } catch (err) {
    return jsonError(err);
  }
}
