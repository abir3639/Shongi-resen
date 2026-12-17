import { connection } from "next/server";
import { dbQueryAll, dbQueryOne, isUsingPostgres } from "@/lib/server/db";
import { jsonOk } from "@/lib/server/http";
import {
  getPostgresConnectionString,
  getSupabaseAnonKey,
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
  isSupabaseAuthConfigured,
} from "@/lib/supabase/env";

const REQUIRED_MODULE_TABLES = [
  "profiles",
  "family_pools",
  "pool_memberships",
  "guardian_sharing_grants",
  "medication_schedules",
  "dose_occurrences",
  "meal_logs",
  "sugar_readings",
  "prescriptions",
  "family_moments",
  "adda_preferences",
  "ludo_rooms",
  "care_tasks",
  "doctor_appointments",
  "health_vault_documents",
  "health_vault_upload_intents",
  "family_expenses",
  "mobile_push_devices",
] as const;

export async function GET() {
  await connection();
  const usingPostgres = isUsingPostgres();
  const supabaseAuth = isSupabaseAuthConfigured();
  let dbConnected = false;
  let profilesTableReady = false;
  let verifiedTableCount = 0;
  let allTablesReady = false;
  let dbErrorCode: string | null = null;

  try {
    await dbQueryOne<{ ok: number }>("SELECT 1 AS ok");
    dbConnected = true;
    await dbQueryOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM profiles"
    );
    profilesTableReady = true;

    const existingRows = usingPostgres
      ? await dbQueryAll<{ table_name: string }>(
          "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
        )
      : await dbQueryAll<{ table_name: string }>(
          "SELECT name AS table_name FROM sqlite_master WHERE type = 'table'"
        );
    const present = new Set(existingRows.map((r) => String(r.table_name)));
    verifiedTableCount = REQUIRED_MODULE_TABLES.filter((t) =>
      present.has(t)
    ).length;
    allTablesReady = verifiedTableCount === REQUIRED_MODULE_TABLES.length;
  } catch (err: unknown) {
    dbErrorCode =
      typeof err === "object" && err && "code" in err
        ? String((err as { code?: unknown }).code)
        : "DB_ERROR";
  }

  return jsonOk(
    {
      ok: dbConnected && profilesTableReady,
      database: usingPostgres ? "postgres" : "sqlite",
      supabaseAuth,
      dbConnected,
      profilesTableReady,
      allTablesReady,
      verifiedTableCount,
      requiredTableCount: REQUIRED_MODULE_TABLES.length,
      envPresence: {
        postgresUrl: Boolean(getPostgresConnectionString()),
        supabaseUrl: Boolean(getSupabaseUrl()),
        supabaseAnonOrPublishableKey: Boolean(getSupabaseAnonKey()),
        supabaseServiceOrSecretKey: Boolean(getSupabaseServiceRoleKey()),
        geminiApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      },
      ...(dbErrorCode ? { dbErrorCode } : {}),
    },
    dbConnected && profilesTableReady ? 200 : 503
  );
}
