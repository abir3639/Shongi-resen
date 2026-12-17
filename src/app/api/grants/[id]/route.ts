import { z } from "zod";
import { requireServerSession } from "@/lib/server/auth";
import { updateGuardianGrant } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const GrantPatchSchema = z.object({
  status: z.enum(["approved", "revoked"]).optional(),
  shareMedicines: z.boolean().optional(),
  shareMeals: z.boolean().optional(),
  shareGames: z.boolean().optional(),
  shareCheckIns: z.boolean().optional(),
  shareEmergency: z.boolean().optional(),
  shareFinancial: z.boolean().optional(),
  roleTemplate: z
    .enum([
      "primary_caregiver",
      "co_caregiver",
      "emergency_contact",
      "local_helper",
      "limited_family",
      "professional_caregiver",
    ])
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireServerSession();
    const { id } = await context.params;
    const body = GrantPatchSchema.parse(await request.json());
    const grant = await updateGuardianGrant(user, id, body);
    return jsonOk({ grant });
  } catch (err) {
    return jsonError(err);
  }
}
