import { z } from "zod";
import { logoutCurrentSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

const LogoutBodySchema = z
  .object({
    installationId: z.string().min(1).max(120).optional(),
  })
  .optional();

export async function POST(request?: Request) {
  try {
    let installationId: string | undefined;
    if (request) {
      const raw = await request.text().catch(() => "");
      if (raw.trim()) {
        const parsed = LogoutBodySchema.safeParse(JSON.parse(raw));
        if (parsed.success && parsed.data?.installationId) {
          installationId = parsed.data.installationId;
        }
      }
    }
    await logoutCurrentSession({ installationId });
    return jsonOk({ signedOut: true });
  } catch (err) {
    return jsonError(err);
  }
}
