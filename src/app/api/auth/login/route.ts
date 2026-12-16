import { z } from "zod";
import { loginLocal, setSessionCookie } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const body = LoginSchema.parse(await request.json());
    const result = await loginLocal(body.email, body.password);
    if (!result.managedBySupabase) {
      await setSessionCookie(result.rawSessionToken, result.sessionExpiresAt);
    }
    return jsonOk({ profile: result.profile });
  } catch (err) {
    return jsonError(err);
  }
}
