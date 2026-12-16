import { jsonError, jsonOk } from "@/lib/server/http";
import { runOverdueDoseCheck } from "@/lib/server/sos-service";

export async function POST(request: Request) {
  try {
    const secret = process.env.SHONGI_CRON_SECRET?.trim();
    if (secret) {
      const authHeader = request.headers.get("authorization") ?? "";
      if (authHeader !== `Bearer ${secret}`) {
        return jsonOk({ error: "Unauthorized" }, 401);
      }
    }
    const summary = await runOverdueDoseCheck();
    return jsonOk(summary);
  } catch (err) {
    return jsonError(err);
  }
}
