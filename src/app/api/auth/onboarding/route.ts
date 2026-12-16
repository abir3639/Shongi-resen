import { z } from "zod";
import { requireServerSession, updateProfileLocal } from "@/lib/server/auth";
import { createFamilyPool } from "@/lib/server/care-service";
import { jsonError, jsonOk } from "@/lib/server/http";

const OnboardingSchema = z.object({
  displayName: z.string().min(1).max(60),
  fullName: z.string().min(1).max(120).optional(),
  relationshipLabel: z.string().max(60).optional(),
  language: z.enum(["en", "bn"]),
  timezone: z.string().min(1).max(80),
  phone: z.string().max(40).optional(),
  poolAction: z.enum(["create", "none"]).default("none"),
  poolName: z.string().max(100).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = OnboardingSchema.parse(await request.json());

    const profile = await updateProfileLocal(user.id, {
      displayName: body.displayName,
      fullName: body.fullName || body.displayName,
      relationshipLabel: body.relationshipLabel ?? "",
      language: body.language,
      timezone: body.timezone,
      phone: body.phone ?? "",
      onboardingCompleted: true,
    });

    let pool = null;
    if (body.poolAction === "create") {
      pool = await createFamilyPool(
        profile,
        body.poolName || `${profile.displayName}'s Family Pool`
      );
    }

    return jsonOk({ profile, pool });
  } catch (err) {
    return jsonError(err);
  }
}
