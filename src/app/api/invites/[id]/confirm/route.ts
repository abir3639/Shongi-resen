import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { confirmInvitationClaim } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const ConfirmSchema = z.object({
  approve: z.boolean(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = ConfirmSchema.parse(await request.json());
    const invitation = await confirmInvitationClaim(user, id, body.approve);
    return jsonOk({ invitation });
  } catch (err) {
    return jsonError(err);
  }
}
