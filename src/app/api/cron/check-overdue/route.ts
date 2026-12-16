import { jsonError, jsonOk } from "@/lib/server/http";
import { runOverdueDoseCheck } from "@/lib/server/sos-service";

async function handleCron(request: Request) {
  try {
    const secret =
      process.env.CRON_SECRET?.trim() ||
      process.env.SHONGI_CRON_SECRET?.trim();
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

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
