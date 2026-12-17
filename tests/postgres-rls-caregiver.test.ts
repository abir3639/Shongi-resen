/**
 * Phase 8 — RLS regression tests for caregiver-experience tables.
 *
 * Loads every real Supabase migration into PGlite, seeds synthetic users as the
 * superuser, then acts as each user through the `authenticated` role exactly
 * like a PostgREST request carrying that user's JWT. Direct API access must be
 * read-only and least-privilege; all writes go through the Next.js server.
 */
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadAllMigrationsInto } from "./helpers/test-backend";

let db: PGlite;

const MA = "11111111-1111-4111-8111-111111111111";
const DAUGHTER = "22222222-2222-4222-8222-222222222222";
const HELPER = "33333333-3333-4333-8333-333333333333";
const OUTSIDER = "44444444-4444-4444-8444-444444444444";
const POOL = "aaaa1111-1111-4111-8111-111111111111";
const SHARE = "bbbb1111-1111-4111-8111-111111111111";
const VAULT = "cccc1111-1111-4111-8111-111111111111";
const APPT = "dddd1111-1111-4111-8111-111111111111";
const CELEB = "eeee1111-1111-4111-8111-111111111111";
const TASK = "ffff1111-1111-4111-8111-111111111111";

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

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const res = await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM (${sql}) q`, params);
  return Number(res.rows[0]?.n ?? 0);
}

beforeAll(async () => {
  db = new PGlite();
  await loadAllMigrationsInto(db);
  await db.exec(`
    GRANT USAGE ON SCHEMA public, auth, private TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;
  `);
  await db.exec(`
    INSERT INTO auth.users (id) VALUES ('${MA}'), ('${DAUGHTER}'), ('${HELPER}'), ('${OUTSIDER}');
    INSERT INTO public.profiles (id, role, relationship_label, display_name, full_name, email, timezone, onboarding_completed) VALUES
      ('${MA}', 'guardian', 'Mother', 'Ma', 'Amina Begum', 'ma@rls.local', 'Asia/Dhaka', true),
      ('${DAUGHTER}', 'caregiver', 'Daughter', 'Nadia', 'Nadia Rahman', 'nadia@rls.local', 'Europe/London', true),
      ('${HELPER}', 'caregiver', 'Helper', 'Kamal', 'Kamal Helper', 'kamal@rls.local', 'Asia/Dhaka', true),
      ('${OUTSIDER}', 'caregiver', 'Other', 'Stranger', 'Stranger User', 'x@rls.local', 'UTC', true);
    INSERT INTO public.family_pools (id, name, created_by) VALUES ('${POOL}', 'Rahman Care', '${MA}');
    INSERT INTO public.pool_memberships (pool_id, user_id, member_role, status) VALUES
      ('${POOL}', '${MA}', 'guardian', 'active'),
      ('${POOL}', '${DAUGHTER}', 'caregiver', 'active'),
      ('${POOL}', '${HELPER}', 'caregiver', 'active');
    INSERT INTO public.guardian_sharing_grants (pool_id, guardian_id, caregiver_id, status, role_template, share_medicines, share_financial) VALUES
      ('${POOL}', '${MA}', '${DAUGHTER}', 'approved', 'co_caregiver', true, false),
      ('${POOL}', '${MA}', '${HELPER}', 'approved', 'local_helper', true, false);
    INSERT INTO public.doctor_visit_shares (id, guardian_id, created_by, token_hash, date_from, date_to, expires_at_utc)
      VALUES ('${SHARE}', '${MA}', '${DAUGHTER}', 'hash-1', '2026-12-01', '2026-12-31', now() + interval '1 day');
    INSERT INTO public.health_vault_documents (id, pool_id, guardian_id, uploaded_by, title, category, shared_with_caregivers)
      VALUES ('${VAULT}', '${POOL}', '${MA}', '${DAUGHTER}', 'Lipid profile', 'test_report', true);
    INSERT INTO public.doctor_appointments (id, pool_id, guardian_id, title, scheduled_at_utc, created_by)
      VALUES ('${APPT}', '${POOL}', '${MA}', 'Cardiology', now() + interval '3 days', '${DAUGHTER}');
    INSERT INTO public.family_celebrations (id, pool_id, guardian_id, created_by, title, local_date)
      VALUES ('${CELEB}', '${POOL}', '${MA}', '${DAUGHTER}', 'Eid greeting', '2026-12-25');
    INSERT INTO public.care_tasks (id, pool_id, guardian_id, title, created_by)
      VALUES ('${TASK}', '${POOL}', '${MA}', 'Pharmacy pickup', '${DAUGHTER}');
    INSERT INTO public.care_task_events (task_id, actor_id, action) VALUES ('${TASK}', '${DAUGHTER}', 'created');
  `);
});

afterAll(async () => {
  await db.close();
});

describe("Phase 8 — caregiver-experience RLS is read-only and least-privilege via the public API", () => {
  it("prevents a caregiver from self-authorizing a doctor-visit share", async () => {
    const visible = await asUser(DAUGHTER, () =>
      count("SELECT id FROM public.doctor_visit_shares")
    );
    expect(visible).toBe(1);
    const updated = await asUser(DAUGHTER, async () => {
      const res = await db.query(
        "UPDATE public.doctor_visit_shares SET parent_authorized_at = now(), parent_authorized_by = $1 WHERE id = $2",
        [DAUGHTER, SHARE]
      );
      return res.affectedRows ?? 0;
    });
    expect(updated).toBe(0);
    const row = await db.query<{ parent_authorized_at: string | null }>(
      "SELECT parent_authorized_at FROM public.doctor_visit_shares WHERE id = $1",
      [SHARE]
    );
    expect(row.rows[0].parent_authorized_at).toBeNull();
  });

  it("keeps local helpers out of the vault and appointments and blocks edits", async () => {
    expect(await asUser(HELPER, () => count("SELECT id FROM public.health_vault_documents"))).toBe(0);
    expect(await asUser(HELPER, () => count("SELECT id FROM public.doctor_appointments"))).toBe(0);
    expect(await asUser(DAUGHTER, () => count("SELECT id FROM public.health_vault_documents"))).toBe(1);
    const edited = await asUser(DAUGHTER, async () => {
      const res = await db.query(
        "UPDATE public.health_vault_documents SET title = 'tampered' WHERE id = $1",
        [VAULT]
      );
      return res.affectedRows ?? 0;
    });
    expect(edited).toBe(0);
  });

  it("hides family records from outsiders and blocks direct writes and audit-log deletion", async () => {
    expect(await asUser(OUTSIDER, () => count("SELECT id FROM public.family_celebrations"))).toBe(0);
    expect(await asUser(OUTSIDER, () => count("SELECT id FROM public.care_tasks"))).toBe(0);
    await expect(
      asUser(DAUGHTER, () =>
        db.query(
          "INSERT INTO public.care_tasks (pool_id, guardian_id, title, created_by) VALUES ($1, $2, 'direct insert', $3)",
          [POOL, MA, DAUGHTER]
        )
      )
    ).rejects.toThrow(/row-level security/i);
    const deletedEvents = await asUser(DAUGHTER, async () => {
      const res = await db.query("DELETE FROM public.care_task_events WHERE task_id = $1", [TASK]);
      return res.affectedRows ?? 0;
    });
    expect(deletedEvents).toBe(0);
    const cancelled = await asUser(HELPER, async () => {
      const res = await db.query(
        "UPDATE public.family_celebrations SET status = 'cancelled' WHERE id = $1",
        [CELEB]
      );
      return res.affectedRows ?? 0;
    });
    expect(cancelled).toBe(0);
  });

  it("requires financial sharing for expense visibility", async () => {
    await db.query(
      `INSERT INTO public.family_expenses (pool_id, guardian_id, created_by, title, category, expense_date, currency, amount_minor, payer_name)
       VALUES ($1, $2, $3, 'Pharmacy', 'medicine', '2026-12-16', 'BDT', 125000, 'Nadia')`,
      [POOL, MA, DAUGHTER]
    );
    expect(await asUser(DAUGHTER, () => count("SELECT id FROM public.family_expenses"))).toBe(0);
    expect(await asUser(MA, () => count("SELECT id FROM public.family_expenses"))).toBe(1);
  });

  it("blocks all direct PostgREST access to health_vault_upload_intents", async () => {
    await db.query(
      `INSERT INTO public.health_vault_upload_intents (
        guardian_id, uploaded_by, storage_provider, storage_bucket,
        storage_object_path, expected_mime_type, expected_size_bytes, expires_at_utc
      ) VALUES ($1, $2, 'supabase_storage', 'health-vault', 'ma/test/intent.pdf', 'application/pdf', 1024, now() + interval '10 minutes')`,
      [MA, DAUGHTER]
    );
    expect(
      await asUser(DAUGHTER, () =>
        count("SELECT id FROM public.health_vault_upload_intents")
      )
    ).toBe(0);
    expect(
      await asUser(MA, () =>
        count("SELECT id FROM public.health_vault_upload_intents")
      )
    ).toBe(0);
    await expect(
      asUser(DAUGHTER, () =>
        db.query(
          `INSERT INTO public.health_vault_upload_intents (
            guardian_id, uploaded_by, storage_provider, storage_bucket,
            storage_object_path, expected_mime_type, expected_size_bytes, expires_at_utc
          ) VALUES ($1, $2, 'supabase_storage', 'health-vault', 'ma/test/bad.pdf', 'application/pdf', 1024, now() + interval '10 minutes')`,
          [MA, DAUGHTER]
        )
      )
    ).rejects.toThrow(/row-level security/i);
  });
});
