import { z } from "zod";
import {
  issueFreshVerificationCodeLocal,
  requireServerSession,
  verifyEmailCodeLocal,
} from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const VerifySchema = z.object({
  action: z.enum(["verify", "resend"]).default("verify"),
  code: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireServerSession();
    const body = VerifySchema.parse(await request.json());

    if (body.action === "resend") {
      const code = issueFreshVerificationCodeLocal(user.id);
      return jsonOk({
        resent: true,
        ...(process.env.NODE_ENV !== "production" ||
        process.env.SHONGI_BACKEND_MODE !== "supabase"
          ? { localVerificationCode: code }
          : {}),
      });
    }

    if (!body.code?.trim()) {
      return jsonOk({ error: "Verification code is required." }, 400);
    }

    const profile = verifyEmailCodeLocal(user.id, body.code);
    return jsonOk({ profile });
  } catch (err) {
    return jsonError(err);
  }
}
