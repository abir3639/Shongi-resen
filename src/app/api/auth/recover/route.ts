import { z } from "zod";
import {
  consumePasswordResetLocal,
  requestPasswordResetLocal,
} from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const RecoverSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("request"),
    email: z.string().email(),
  }),
  z.object({
    action: z.literal("reset"),
    token: z.string().min(8),
    newPassword: z.string().min(6).max(128),
  }),
]);

export async function POST(request: Request) {
  try {
    const body = RecoverSchema.parse(await request.json());
    if (body.action === "request") {
      const { resetToken } = requestPasswordResetLocal(body.email);
      return jsonOk({
        sent: true,
        ...(resetToken &&
        (process.env.NODE_ENV !== "production" ||
          process.env.SHONGI_BACKEND_MODE !== "supabase")
          ? { localResetToken: resetToken }
          : {}),
      });
    }

    consumePasswordResetLocal(body.token, body.newPassword);
    return jsonOk({ reset: true });
  } catch (err) {
    return jsonError(err);
  }
}
