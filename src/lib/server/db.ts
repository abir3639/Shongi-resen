import crypto from "node:crypto";
import { Pool, types, type PoolClient } from "pg";
import {
  getPostgresConnectionString,
  isPostgresConfigured,
} from "@/lib/supabase/env";
import { getDb, plainRow, plainRows } from "./sqlite-db";

// Ensure PostgreSQL returns identical JS scalar types as SQLite:
// - DATE (1082) stays raw 'YYYY-MM-DD' string
// - TIMESTAMPTZ (1184) & TIMESTAMP (1114) become UTC ISO strings
// - NUMERIC (1700) & INT8/BIGINT (20) become JS numbers
types.setTypeParser(1082, (val: string) => val);
types.setTypeParser(1184, (val: string) => new Date(val).toISOString());
types.setTypeParser(1114, (val: string) =>
  new Date(val.endsWith("Z") ? val : `${val}Z`).toISOString()
);
types.setTypeParser(1700, (val: string) => Number(val));
types.setTypeParser(20, (val: string) => Number(val));

export interface DbClient {
  readonly dialect: "sqlite" | "postgres";
  queryOne<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T | null>;
  queryAll<T extends Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
}

export interface TestPgExecutor {
  query(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: Record<string, unknown>[]; affectedRows?: number }>;
}

const globalForPg = globalThis as unknown as {
  __shongiPgPool?: Pool;
  __shongiPgConnKey?: string;
  __shongiPgBootstrapped?: Promise<void>;
  __shongiTestPgExecutor?: TestPgExecutor | null;
};

export function setTestPgExecutor(executor: TestPgExecutor | null) {
  globalForPg.__shongiTestPgExecutor = executor;
  globalForPg.__shongiPgBootstrapped = undefined;
}

export function isUsingPostgres(): boolean {
  return Boolean(globalForPg.__shongiTestPgExecutor) || isPostgresConfigured();
}

/**
 * Safely converts positional `?` SQL placeholders into PostgreSQL `$1, $2, ...`
 * while preserving any `?` characters inside single-quoted string literals.
 */
export function convertPlaceholdersToPg(sql: string): string {
  let out = "";
  let index = 0;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += sql[i + 1];
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (ch === "?" && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function normalizeSqliteParam(val: unknown): string | number | null | Uint8Array {
  if (val === undefined || val === null) return null;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "number" || typeof val === "string") return val;
  if (val instanceof Uint8Array) return val;
  return String(val);
}

function normalizePgParam(val: unknown): unknown {
  if (val === undefined) return null;
  return val;
}

function normalizeRowValues<T extends Record<string, unknown>>(
  row: Record<string, unknown> | null | undefined
): T | null {
  if (!row || typeof row !== "object") return null;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row)) {
    if (val instanceof Date) {
      // Preserve DATE-only columns (local_date) as YYYY-MM-DD and timestamps as ISO UTC
      if (key === "local_date") {
        out[key] = val.toISOString().slice(0, 10);
      } else {
        out[key] = val.toISOString();
      }
    } else if (typeof val === "bigint") {
      out[key] = Number(val);
    } else {
      out[key] = val;
    }
  }
  return out as T;
}

function buildPgPoolConfig(rawConnString: string) {
  let cleanConnString = rawConnString;
  let isLocalHost = false;
  try {
    const parsed = new URL(rawConnString);
    isLocalHost =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";
    // Strip sslmode / pgbouncer / supa params that conflict with node-postgres ssl option
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("supa");
    parsed.searchParams.delete("pgbouncer");
    cleanConnString = parsed.toString();
  } catch {
    // Keep raw string if non-standard URL format
  }

  return {
    connectionString: cleanConnString,
    ssl: isLocalHost ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  };
}

function getPgPool(): Pool {
  const connStr = getPostgresConnectionString();
  if (!connStr) {
    throw new Error("PostgreSQL connection string (POSTGRES_URL) is not configured.");
  }
  if (globalForPg.__shongiPgPool && globalForPg.__shongiPgConnKey === connStr) {
    return globalForPg.__shongiPgPool;
  }
  const pool = new Pool(buildPgPoolConfig(connStr));
  globalForPg.__shongiPgPool = pool;
  globalForPg.__shongiPgConnKey = connStr;
  globalForPg.__shongiPgBootstrapped = undefined;
  return pool;
}

async function ensurePgBootstrap(
  runRaw: (sql: string) => Promise<unknown>
): Promise<void> {
  if (!globalForPg.__shongiPgBootstrapped) {
    globalForPg.__shongiPgBootstrapped = (async () => {
      await runRaw("CREATE SCHEMA IF NOT EXISTS private");
      await runRaw(`
        CREATE TABLE IF NOT EXISTS private.realtime_events (
          seq BIGSERIAL PRIMARY KEY,
          target_user_id UUID NOT NULL,
          event_type TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await runRaw(`
        CREATE INDEX IF NOT EXISTS idx_private_realtime_user_seq
          ON private.realtime_events (target_user_id, seq)
      `);
      // Idempotently ensure additive Today Experience tables exist on hosted Postgres
      await runRaw(`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.notifications'::regclass
              AND conname = 'notifications_category_check'
          ) THEN
            ALTER TABLE public.notifications DROP CONSTRAINT notifications_category_check;
          END IF;
          ALTER TABLE public.notifications ADD CONSTRAINT notifications_category_check
            CHECK (category IN (
              'sos', 'medicines', 'meals', 'games', 'check_ins', 'invites', 'nudges',
              'moments', 'memories', 'garden', 'fun'
            ));
        EXCEPTION WHEN undefined_table THEN NULL;
        END $$;
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_moments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid NOT NULL REFERENCES public.family_pools(id) ON DELETE CASCADE,
          sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          moment_type text NOT NULL CHECK (moment_type IN ('love', 'hug', 'good_morning', 'good_night', 'voice', 'photo', 'note')),
          message_text text NOT NULL DEFAULT '',
          audio_data_url text,
          photo_data_url text,
          reply_to_moment_id uuid REFERENCES public.family_moments(id) ON DELETE SET NULL,
          read_at_utc timestamptz,
          idempotency_key text,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.moment_reactions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          moment_id uuid NOT NULL REFERENCES public.family_moments(id) ON DELETE CASCADE,
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          reaction_key text NOT NULL CHECK (reaction_key IN ('heart', 'hug', 'smile', 'pray')),
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (moment_id, user_id)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.mood_entries (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          local_date date NOT NULL,
          mood_level text NOT NULL CHECK (mood_level IN ('great', 'good', 'okay', 'sad', 'unwell')),
          note text NOT NULL DEFAULT '',
          audio_data_url text,
          is_shared boolean NOT NULL DEFAULT false,
          shared_with_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_gardens (
          garden_key text PRIMARY KEY,
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          owner_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
          stage integer NOT NULL DEFAULT 1,
          leaves_count integer NOT NULL DEFAULT 0,
          flowers_count integer NOT NULL DEFAULT 0,
          butterflies_count integer NOT NULL DEFAULT 0,
          plants_count integer NOT NULL DEFAULT 0,
          hearts_count integer NOT NULL DEFAULT 0,
          decorations_json jsonb NOT NULL DEFAULT '[]'::jsonb,
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.garden_events (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          garden_key text NOT NULL REFERENCES public.family_gardens(garden_key) ON DELETE CASCADE,
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          event_kind text NOT NULL,
          reward_type text NOT NULL,
          label_en text NOT NULL,
          label_bn text NOT NULL,
          dedupe_key text NOT NULL UNIQUE,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.family_memories (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          pool_id uuid REFERENCES public.family_pools(id) ON DELETE CASCADE,
          uploader_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          caption text NOT NULL DEFAULT '',
          voice_caption_url text,
          image_data_url text NOT NULL,
          captured_date date NOT NULL,
          audience_scope text NOT NULL DEFAULT 'family',
          audience_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
          is_favorite boolean NOT NULL DEFAULT false,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.memory_reactions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          memory_id uuid NOT NULL REFERENCES public.family_memories(id) ON DELETE CASCADE,
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          reaction_key text NOT NULL DEFAULT 'heart',
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (memory_id, user_id)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.memory_comments (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          memory_id uuid NOT NULL REFERENCES public.family_memories(id) ON DELETE CASCADE,
          author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          body text NOT NULL,
          created_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.daily_fun_progress (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          local_date date NOT NULL,
          activity_id text NOT NULL,
          activity_kind text NOT NULL,
          completed boolean NOT NULL DEFAULT true,
          created_at_utc timestamptz NOT NULL DEFAULT now(),
          UNIQUE (user_id, local_date, activity_id)
        )
      `);
      await runRaw(`
        CREATE TABLE IF NOT EXISTS public.user_today_preferences (
          user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
          preferred_city text NOT NULL DEFAULT '',
          city_lat double precision,
          city_lng double precision,
          companion_voice_lang text NOT NULL DEFAULT 'bn-BD',
          notify_moments boolean NOT NULL DEFAULT true,
          notify_memories boolean NOT NULL DEFAULT true,
          notify_garden boolean NOT NULL DEFAULT true,
          notify_fun boolean NOT NULL DEFAULT false,
          updated_at_utc timestamptz NOT NULL DEFAULT now()
        )
      `);
    })().catch((err) => {
      globalForPg.__shongiPgBootstrapped = undefined;
      throw err;
    });
  }
  await globalForPg.__shongiPgBootstrapped;
}

function wrapPgRunner(
  queryFn: (
    sql: string,
    params?: unknown[]
  ) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null; affectedRows?: number }>
): DbClient {
  return {
    dialect: "postgres",
    async queryOne<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const res = await queryFn(
        convertPlaceholdersToPg(sql),
        params.map(normalizePgParam)
      );
      return normalizeRowValues<T>(res.rows[0]);
    },
    async queryAll<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const res = await queryFn(
        convertPlaceholdersToPg(sql),
        params.map(normalizePgParam)
      );
      return res.rows
        .map((r) => normalizeRowValues<T>(r))
        .filter((r): r is T => r !== null);
    },
    async execute(
      sql: string,
      params: unknown[] = []
    ): Promise<{ rowCount: number }> {
      const res = await queryFn(
        convertPlaceholdersToPg(sql),
        params.map(normalizePgParam)
      );
      return { rowCount: Number(res.rowCount ?? res.affectedRows ?? 0) };
    },
  };
}

function createSqliteClient(): DbClient {
  const db = getDb();
  return {
    dialect: "sqlite",
    async queryOne<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const row = db
        .prepare(sql)
        .get(...params.map(normalizeSqliteParam));
      return plainRow<T>(row);
    },
    async queryAll<T extends Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T[]> {
      const rows = db
        .prepare(sql)
        .all(...params.map(normalizeSqliteParam));
      return plainRows<T>(rows);
    },
    async execute(
      sql: string,
      params: unknown[] = []
    ): Promise<{ rowCount: number }> {
      const info = db
        .prepare(sql)
        .run(...params.map(normalizeSqliteParam));
      return { rowCount: Number(info.changes ?? 0) };
    },
  };
}

export async function getDbClient(): Promise<DbClient> {
  if (globalForPg.__shongiTestPgExecutor) {
    const exec = globalForPg.__shongiTestPgExecutor;
    await ensurePgBootstrap((sql) => exec.query(sql));
    return wrapPgRunner((sql, params) => exec.query(sql, params));
  }

  if (isPostgresConfigured()) {
    const pool = getPgPool();
    await ensurePgBootstrap((sql) => pool.query(sql));
    return wrapPgRunner((sql, params) => pool.query(sql, params));
  }

  return createSqliteClient();
}

export async function dbQueryOne<T extends Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T | null> {
  const client = await getDbClient();
  return client.queryOne<T>(sql, params);
}

export async function dbQueryAll<T extends Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T[]> {
  const client = await getDbClient();
  return client.queryAll<T>(sql, params);
}

export async function dbExecute(
  sql: string,
  params?: unknown[]
): Promise<{ rowCount: number }> {
  const client = await getDbClient();
  return client.execute(sql, params);
}

export async function dbTransaction<T>(
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  if (globalForPg.__shongiTestPgExecutor) {
    const exec = globalForPg.__shongiTestPgExecutor;
    await ensurePgBootstrap((sql) => exec.query(sql));
    await exec.query("BEGIN");
    try {
      const res = await fn(wrapPgRunner((sql, params) => exec.query(sql, params)));
      await exec.query("COMMIT");
      return res;
    } catch (err) {
      try {
        await exec.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  if (isPostgresConfigured()) {
    const pool = getPgPool();
    await ensurePgBootstrap((sql) => pool.query(sql));
    const pgClient: PoolClient = await pool.connect();
    try {
      await pgClient.query("BEGIN");
      const res = await fn(
        wrapPgRunner((sql, params) => pgClient.query(sql, params))
      );
      await pgClient.query("COMMIT");
      return res;
    } catch (err) {
      try {
        await pgClient.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      pgClient.release();
    }
  }

  const db = getDb();
  const sqliteClient = createSqliteClient();
  db.exec("BEGIN IMMEDIATE");
  try {
    const res = await fn(sqliteClient);
    db.exec("COMMIT");
    return res;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function parseJsonValue<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ensureUuid(candidate?: string | null): string {
  if (candidate && UUID_PATTERN.test(candidate.trim())) {
    return candidate.trim();
  }
  return crypto.randomUUID();
}
