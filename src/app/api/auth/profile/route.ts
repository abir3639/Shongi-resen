import { z } from "zod";
import { requireServerSession, updateProfileLocal } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const ProfilePatchSchema = z.object({
  displayName: z.string().min(1).max(60).optional(),
  fullName: z.string().min(1).max(120).optional(),
  relationshipLabel: z.string().max(60).optional(),
  language: z.enum(["en", "bn"]).optional(),
  timezone: z.string().min(1).max(80).optional(),
  phone: z.string().max(40).optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireServerSession();
    const body = ProfilePatchSchema.parse(await request.json());
    const profile = await updateProfileLocal(user.id, body);
    return jsonOk({ profile });
  } catch (err) {
    return jsonError(err);
  }
}
