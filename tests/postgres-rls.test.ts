import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashSecret } from "@/lib/server/auth";

let db: PGlite;

const MA_ID = "11111111-1111-4111-8111-111111111111";
const DAUGHTER_ID = "22222222-2222-4222-8222-222222222222";
const SIBLING_ID = "33333333-3333-4333-8333-333333333333";
const OUTSIDER_ID = "44444444-4444-4444-8444-444444444444";

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec("BEGIN");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await db.exec("SET LOCAL ROLE authenticated");
    const result = await fn();
    await db.exec("COMMIT");
    return result;
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
}

beforeAll(async () => {
  db = new PGlite();

  // Bootstrap minimal Supabase auth & role primitives inside embedded Postgres
  await db.exec(`
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY,
      email text UNIQUE NOT NULL
    );
    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS uuid
    LANGUAGE sql
    STABLE
    AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
  `);

  const migrationFiles = [
    "20261216000100_core_family_care_schema.sql",
    "20261216000200_rls_and_atomic_rpcs.sql",
    "20261216000300_realtime_and_schedulers.sql",
  ];

  for (const file of migrationFiles) {
    const sql = fs
      .readFileSync(
        path.join(process.cwd(), "supabase", "migrations", file),
        "utf8"
      )
      .replace(/^create extension if not exists pgcrypto;\s*$/im, "");
    await db.exec(sql);
  }

  // Match Supabase authenticated privileges so RLS policies govern row visibility
  await db.exec(`
    GRANT USAGE ON SCHEMA public, auth TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
  `);

  // Seed 4 test identities via superuser setup
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${MA_ID}', 'ma@pg.local'),
      ('${DAUGHTER_ID}', 'daughter@pg.local'),
      ('${SIBLING_ID}', 'sibling@pg.local'),
      ('${OUTSIDER_ID}', 'outsider@pg.local');

    INSERT INTO public.profiles (id, role, relationship_label, display_name, full_name, email, timezone, onboarding_completed) VALUES
      ('${MA_ID}', 'guardian', 'Ma', 'Ma', 'Amina Begum', 'ma@pg.local', 'Asia/Dhaka', true),
      ('${DAUGHTER_ID}', 'caregiver', 'Daughter', 'Nadia', 'Nadia Rahman', 'daughter@pg.local', 'America/Toronto', true),
      ('${SIBLING_ID}', 'caregiver', 'Son', 'Tariq', 'Tariq Rahman', 'sibling@pg.local', 'Europe/London', true),
      ('${OUTSIDER_ID}', 'caregiver', 'Other', 'Stranger', 'Stranger User', 'outsider@pg.local', 'UTC', true);
  `);
});

afterAll(async () => {
  await db.close();
});

describe("PostgreSQL Row Level Security & atomic invitation RPC (PGlite)", () => {
  it("enforces role boundaries, per-category grants, atomic single-use invites, and instant revocation", async () => {
    const poolId = "aaaa1111-1111-4111-8111-111111111111";
    const schedId = "bbbb1111-1111-4111-8111-111111111111";
    const doseId = "cccc1111-1111-4111-8111-111111111111";
    const mealId = "dddd1111-1111-4111-8111-111111111111";

    // Mother creates Family Pool & schedules medication + logs dose & meal as Guardian
    await asUser(MA_ID, async () => {
      await db.query(
        "INSERT INTO public.family_pools (id, name, created_by) VALUES ($1, $2, $3)",
        [poolId, "Rahman Care", MA_ID]
      );
      await db.query(
        "INSERT INTO public.pool_memberships (pool_id, user_id, member_role, status) VALUES ($1, $2, 'guardian', 'active')",
        [poolId, MA_ID]
      );
      await db.query(
        "INSERT INTO public.medication_schedules (id, guardian_id, label, generic_name, dosage, reminder_time) VALUES ($1, $2, 'Napa', 'Paracetamol', '500mg', '08:00')",
        [schedId, MA_ID]
      );
      await db.query(
        "INSERT INTO public.dose_occurrences (id, schedule_id, guardian_id, local_date, scheduled_time, scheduled_for_utc, label_snapshot, dosage_snapshot, status) VALUES ($1, $2, $3, '2026-12-16', '08:00', '2026-12-16T02:00:00Z', 'Napa', '500mg', 'taken')",
        [doseId, schedId, MA_ID]
      );
      await db.query(
        "INSERT INTO public.meal_logs (id, guardian_id, local_date, meal_slot, adequacy, food_note) VALUES ($1, $2, '2026-12-16', 'breakfast', 'full', 'Khichuri')",
        [mealId, MA_ID]
      );
    });

    // Mother creates bound invite for Daughter and another for Sibling
    const rawTokenDaughter = "tok-daughter-secret";
    const rawTokenSibling = "tok-sibling-secret";
    await asUser(MA_ID, async () => {
      await db.query(
        `INSERT INTO public.pool_invitations (
          pool_id, inviter_id, intended_role, is_bound, token_hash, code_hash, status, expires_at
        ) VALUES ($1, $2, 'caregiver', true, $3, $4, 'pending', now() + interval '48 hours')`,
        [poolId, MA_ID, hashSecret(rawTokenDaughter), hashSecret("CODE1111")]
      );
      await db.query(
        `INSERT INTO public.pool_invitations (
          pool_id, inviter_id, intended_role, is_bound, token_hash, code_hash, status, expires_at
        ) VALUES ($1, $2, 'caregiver', true, $3, $4, 'pending', now() + interval '48 hours')`,
        [poolId, MA_ID, hashSecret(rawTokenSibling), hashSecret("CODE2222")]
      );
    });

    // Self-join rejected by RPC
    await expect(
      asUser(MA_ID, async () => {
        await db.query("SELECT public.redeem_family_invitation($1, NULL)", [
          hashSecret(rawTokenDaughter),
        ]);
      })
    ).rejects.toThrow();

    // Daughter redeems invite atomically
    await asUser(DAUGHTER_ID, async () => {
      const res = await db.query<{
        redeem_family_invitation: { status: string };
      }>("SELECT public.redeem_family_invitation($1, NULL)", [
        hashSecret(rawTokenDaughter),
      ]);
      expect(res.rows[0].redeem_family_invitation.status).toBe("accepted");
    });

    // Replay rejected by RPC
    await expect(
      asUser(OUTSIDER_ID, async () => {
        await db.query("SELECT public.redeem_family_invitation($1, NULL)", [
          hashSecret(rawTokenDaughter),
        ]);
      })
    ).rejects.toThrow();

    // Sibling joins pool too, but remains unapproved
    await asUser(SIBLING_ID, async () => {
      await db.query("SELECT public.redeem_family_invitation($1, NULL)", [
        hashSecret(rawTokenSibling),
      ]);
    });

    // Sibling (unapproved) and Outsider see 0 doses and 0 meals
    await asUser(SIBLING_ID, async () => {
      const d = await db.query("SELECT * FROM public.dose_occurrences");
      const m = await db.query("SELECT * FROM public.meal_logs");
      expect(d.rows).toHaveLength(0);
      expect(m.rows).toHaveLength(0);
    });
    await asUser(OUTSIDER_ID, async () => {
      const d = await db.query("SELECT * FROM public.dose_occurrences");
      expect(d.rows).toHaveLength(0);
    });

    // Mother grants Daughter medicines = true, meals = false
    await asUser(MA_ID, async () => {
      await db.query(
        `UPDATE public.guardian_sharing_grants
         SET status = 'approved', share_medicines = true, share_meals = false, approved_at = now()
         WHERE guardian_id = $1 AND caregiver_id = $2`,
        [MA_ID, DAUGHTER_ID]
      );
    });

    // Daughter sees Mother's dose, 0 meals, and CANNOT update/insert parent dose
    await asUser(DAUGHTER_ID, async () => {
      const d = await db.query("SELECT * FROM public.dose_occurrences");
      const m = await db.query("SELECT * FROM public.meal_logs");
      expect(d.rows).toHaveLength(1);
      expect(m.rows).toHaveLength(0);
    });

    await expect(
      asUser(DAUGHTER_ID, async () => {
        await db.query(
          "INSERT INTO public.dose_occurrences (id, guardian_id, local_date, scheduled_time, scheduled_for_utc, label_snapshot, dosage_snapshot, status) VALUES (gen_random_uuid(), $1, '2026-12-16', '10:00', now(), 'Fake', '1x', 'taken')",
          [MA_ID]
        );
      })
    ).rejects.toThrow();

    // Instant revocation: Mother revokes Daughter -> Daughter immediately sees 0 rows
    await asUser(MA_ID, async () => {
      await db.query(
        `UPDATE public.guardian_sharing_grants
         SET status = 'revoked', share_medicines = false, revoked_at = now()
         WHERE guardian_id = $1 AND caregiver_id = $2`,
        [MA_ID, DAUGHTER_ID]
      );
    });

    await asUser(DAUGHTER_ID, async () => {
      const d = await db.query("SELECT * FROM public.dose_occurrences");
      expect(d.rows).toHaveLength(0);
    });
  });
});
