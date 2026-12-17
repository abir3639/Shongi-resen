/**
 * Shared dual-backend harness for service-level tests.
 *
 * Runs the same scenario against:
 *   - "sqlite":   the local/test SQLite adapter (src/lib/server/sqlite-db.ts)
 *   - "postgres": an in-process PGlite instance loaded with every real
 *                 supabase/migrations/*.sql file verbatim (hosted parity).
 *
 * Accounts on Postgres are seeded the same way Supabase Auth would create
 * them (auth.users + public.profiles) because password auth is owned by
 * Supabase on hosted deployments.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { AppLanguage, AuthProfile, UserRole } from "@/lib/domain/types";
import { createAccountLocal } from "@/lib/server/auth";
import { setTestPgExecutor } from "@/lib/server/db";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";

export type TestBackend = "sqlite" | "postgres";
export const TEST_BACKENDS: TestBackend[] = ["sqlite", "postgres"];

export interface TestAccountInput {
  email: string;
  password: string;
  role: UserRole;
  fullName: string;
  displayName?: string;
  relationshipLabel?: string;
  language?: AppLanguage;
  timezone?: string;
  phone?: string;
}

export async function loadAllMigrationsInto(pg: PGlite): Promise<void> {
  await pg.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
    END $$;
  `);
  const migDir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = fs
      .readFileSync(path.join(migDir, file), "utf8")
      .replace(/^create extension if not exists pgcrypto;\s*$/im, "");
    await pg.exec(sql);
  }
}

export function createBackendHarness(backend: TestBackend, label: string) {
  const dbPath = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-${label}-${backend}-${process.pid}.sqlite`
  );
  let pg: PGlite | null = null;

  async function start(): Promise<void> {
    if (backend === "sqlite") {
      setTestPgExecutor(null);
      process.env.SHONGI_LOCAL_DB_PATH = dbPath;
      resetDbConnectionForTests();
      return;
    }
    pg = new PGlite();
    await loadAllMigrationsInto(pg);
    const instance = pg;
    setTestPgExecutor({
      async query(sql: string, params?: unknown[]) {
        const res = await instance.query(sql, params);
        return {
          rows: res.rows as Record<string, unknown>[],
          affectedRows: res.affectedRows,
        };
      },
    });
  }

  async function stop(): Promise<void> {
    if (backend === "sqlite") {
      resetDbConnectionForTests();
      for (const suffix of ["", "-wal", "-shm"]) {
        try {
          fs.unlinkSync(`${dbPath}${suffix}`);
        } catch {
          // ignore missing sidecar files
        }
      }
      return;
    }
    setTestPgExecutor(null);
    await pg?.close();
    pg = null;
  }

  async function createAccount(
    input: TestAccountInput
  ): Promise<{ profile: AuthProfile }> {
    if (backend === "sqlite") {
      const res = await createAccountLocal(input);
      return { profile: res.profile };
    }
    if (!pg) throw new Error("Postgres harness not started");
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const displayName =
      input.displayName?.trim() || input.fullName.split(/\s+/)[0] || "Friend";
    const timezone = input.timezone || "Asia/Dhaka";
    const language: AppLanguage = input.language === "bn" ? "bn" : "en";
    await pg.query("INSERT INTO auth.users (id) VALUES ($1)", [id]);
    await pg.query(
      `INSERT INTO public.profiles (
        id, role, relationship_label, display_name, full_name, email,
        verified_email_at, phone, language, timezone, onboarding_completed,
        avatar_color, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, '#FFF1E6', $7, $7)`,
      [
        id,
        input.role,
        input.relationshipLabel ?? "",
        displayName,
        input.fullName,
        input.email.toLowerCase(),
        nowIso,
        input.phone ?? "",
        language,
        timezone,
      ]
    );
    return {
      profile: {
        id,
        role: input.role,
        relationshipLabel: input.relationshipLabel ?? "",
        displayName,
        fullName: input.fullName,
        email: input.email.toLowerCase(),
        emailVerified: true,
        phone: input.phone ?? "",
        phoneVerified: false,
        language,
        timezone,
        onboardingCompleted: true,
        avatarColor: "#FFF1E6",
        createdAt: nowIso,
      },
    };
  }

  return { start, stop, createAccount, backend };
}
