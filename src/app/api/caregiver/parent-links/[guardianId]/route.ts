import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import {
  unlinkParentLink,
  updateParentLinkDetails,
} from "@/lib/server/caregiver-profile-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const PatchParentLinkSchema = z.object({
  relationshipToParent: z.string().min(1).max(60).optional(),
  parentFacingNickname: z.string().min(1).max(60).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ guardianId: string }> }
) {
  try {
    const user = await requireServerSession();
    const { guardianId } = await context.params;
    const body = PatchParentLinkSchema.parse(await request.json());
    const link = await updateParentLinkDetails(user, guardianId, body);
    return jsonOk({ link });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ guardianId: string }> }
) {
  try {
    const user = await requireServerSession();
    const { guardianId } = await context.params;
    const result = await unlinkParentLink(user, guardianId);
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
