import { connection } from "next/server";
import { dbQueryOne, isUsingPostgres } from "@/lib/server/db";
import { jsonOk } from "@/lib/server/http";
import {
  getPostgresConnectionString,
  getSupabaseAnonKey,
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
  isSupabaseAuthConfigured,
} from "@/lib/supabase/env";

export async function GET() {
  await connection();
  const usingPostgres = isUsingPostgres();
  const supabaseAuth = isSupabaseAuthConfigured();
  let dbConnected = false;
  let profilesTableReady = false;
  let dbErrorCode: string | null = null;

  try {
    await dbQueryOne<{ ok: number }>("SELECT 1 AS ok");
    dbConnected = true;
    await dbQueryOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM profiles"
    );
    profilesTableReady = true;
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
