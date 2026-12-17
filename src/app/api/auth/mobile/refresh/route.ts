import { z } from "zod";
import {
  AuthError,
  checkRateLimit,
  readAuthorizationHeader,
  refreshMobileSession,
} from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const RefreshSchema = z
  .object({
    refreshToken: z.string().min(10).max(4096).optional(),
  })
  .optional();

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rl = await checkRateLimit(`mobile_refresh:${ip}`, 30, 300);
    if (!rl.allowed) {
      throw new AuthError(
        `Too many refresh attempts. Please wait ${rl.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const rawText = await request.text().catch(() => "");
    let refreshToken: string | null = null;
    if (rawText.trim()) {
      const parsed = RefreshSchema.parse(JSON.parse(rawText));
      refreshToken = parsed?.refreshToken ?? null;
    }

    const authHdr = await readAuthorizationHeader();
    if (authHdr.present && !authHdr.token) {
      throw new AuthError("Invalid authorization header.", 401, "UNAUTHORIZED");
    }

    const result = await refreshMobileSession({
      refreshToken,
      bearerToken: authHdr.token,
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
