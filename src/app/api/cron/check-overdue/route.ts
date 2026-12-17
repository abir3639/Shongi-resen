import { dispatchDueCelebrations } from "@/lib/server/caregiver-expenses-service";
import { jsonError, jsonOk } from "@/lib/server/http";
import { runOverdueDoseCheck } from "@/lib/server/sos-service";
import { reconcileVaultStorageOrphans } from "@/lib/server/vault-storage";

/**
 * Scheduled maintenance: overdue-dose follow-ups + due family greetings.
 *
 * Phase 8:
 * - Fails closed on hosted/production deployments when no CRON_SECRET (or
 *   SHONGI_CRON_SECRET) is configured, so the public cannot trigger a scan of
 *   every parent and a notification fan-out. Local development without a
 *   secret keeps working.
 * - Must be invoked by an external scheduler (Vercel Cron on a plan that allows
 *   sub-daily schedules, Supabase pg_cron + pg_net, or any uptime pinger) with
 *   `Authorization: Bearer <CRON_SECRET>`. See docs/PRODUCTION_READINESS_AUDIT.md.
 */
async function handleCron(request: Request) {
  try {
    const secret =
      process.env.CRON_SECRET?.trim() ||
      process.env.SHONGI_CRON_SECRET?.trim();
    const isHosted =
      Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
    if (!secret && isHosted && process.env.SHONGI_ALLOW_UNAUTHENTICATED_CRON !== "true") {
      return jsonOk(
        { error: "Scheduled job is not configured (CRON_SECRET missing)." },
        503
      );
    }
    if (secret) {
      const authHeader = request.headers.get("authorization") ?? "";
      if (authHeader !== `Bearer ${secret}`) {
        return jsonOk({ error: "Unauthorized" }, 401);
      }
    }
    const summary = await runOverdueDoseCheck();
    const celebrations = await dispatchDueCelebrations();
    const vaultCleanup = await reconcileVaultStorageOrphans({
      graceWindowMinutes: 60,
      dryRun: false,
    }).catch(() => ({
      expiredIntentsMarked: 0,
      orphansDeleted: [] as string[],
    }));
    return jsonOk({
      ...summary,
      celebrationsSent: celebrations.sent,
      vaultExpiredIntents: vaultCleanup.expiredIntentsMarked,
      vaultOrphansCleaned: vaultCleanup.orphansDeleted.length,
    });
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
