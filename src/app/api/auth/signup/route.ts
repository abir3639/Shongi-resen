import { z } from "zod";
import {
  createAccountLocal,
  setSessionCookie,
} from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  role: z.enum(["guardian", "caregiver"]),
  fullName: z.string().min(1).max(120),
  displayName: z.string().max(60).optional(),
  relationshipLabel: z.string().max(60).optional(),
  language: z.enum(["en", "bn"]).optional(),
  timezone: z.string().max(80).optional(),
  phone: z.string().max(40).optional(),
});

export async function POST(request: Request) {
  try {
    const body = SignupSchema.parse(await request.json());
    const result = createAccountLocal(body);
    await setSessionCookie(result.rawSessionToken, result.sessionExpiresAt);

    return jsonOk(
      {
        profile: result.profile,
        verificationRequired: true,
        // Returned only in non-production / local mode so developers & automated tests can verify email without an external SMTP server
        ...(process.env.NODE_ENV !== "production" ||
        process.env.SHONGI_BACKEND_MODE !== "supabase"
          ? { localVerificationCode: result.verificationCode }
          : {}),
      },
      201
    );
  } catch (err) {
    return jsonError(err);
  }
}
