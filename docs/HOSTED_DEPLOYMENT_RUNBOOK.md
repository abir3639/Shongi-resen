# Shongi 2 — Hosted Environment & Beta Deployment Runbook

This runbook prepares a hosted **Vercel + Supabase** environment for a controlled Shongi family beta without touching or mutating production data automatically. Every step below is additive, idempotent, and reversible.

> **Important:** No production database, storage bucket, or live deployment has been modified by automation. An operator must apply these steps manually against the target staging or beta project using real credentials stored only in Vercel/Supabase secret managers (never in Git).

---

## 1. Environment Variables Matrix

Configure the following variables in Vercel Project Settings (**Production / Preview** as appropriate). See [`.env.example`](../.env.example) for exact variable names.

| Variable | Visibility | Required for Beta | Purpose & Notes |
|---|---|---|---|
| `SHONGI_BACKEND_MODE` | Server | Yes (`supabase`) | Forces Supabase Auth + PostgreSQL + private Supabase Storage (`local` is for local SQLite dev). |
| `NEXT_PUBLIC_APP_URL` | Client & Server | Yes | Canonical HTTPS origin (e.g. `https://shongi.example.com`) for invite deep links and Web Push URLs. |
| `SHONGI_SESSION_SECRET` | **Server only** | Yes | 32-byte random hex (`openssl rand -hex 32`) used for HMAC signing of short-lived Health Vault URLs and local session cookies. |
| `CRON_SECRET` | **Server only** | Yes | 32-byte random hex required in `Authorization: Bearer <CRON_SECRET>` for `/api/cron/check-overdue`. Fails closed (`503`) on hosted environments if unset. |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Yes | Supabase project URL (`https://<ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Yes | Supabase anon/publishable key (also accepts `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`). |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server only** | Yes | Used strictly inside Next.js server routes & migration scripts for private Storage uploads/signed URLs (also accepts `SUPABASE_SECRET_KEY`). **Never prefix with `NEXT_PUBLIC_`.** |
| `POSTGRES_URL` | **Server only** | Yes | Supabase pooled PostgreSQL connection string (also accepts `POSTGRES_PRISMA_URL`, `DATABASE_URL`, `POSTGRES_URL_NON_POOLING`). |
| `SHONGI_VAULT_BUCKET` | Server | Optional (default: `health-vault`) | Name of the private Supabase Storage bucket (`public = false`). |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Client & Server | Recommended | Web Push public VAPID key (generated via `npx web-push generate-vapid-keys`). |
| `VAPID_PRIVATE_KEY` | **Server only** | Recommended | Matching Web Push private VAPID key. |
| `VAPID_SUBJECT` | Server | Recommended | Contact URI (`mailto:care@yourdomain.example`). |
| `GEMINI_API_KEY` | **Server only** | Optional | Enables Gemini-backed Osudh Chokh prescription extraction, Adda Companion, and Caregiver Insights (deterministic fallbacks operate when unset). |
| `GEMINI_MODEL` | Server | Optional | Defaults to `gemini-3.5-flash-lite`. |
| `NEXT_PUBLIC_SHONGI_BILLING_PREVIEW` | Client | Must be `false` | Keeps the non-transactional internal billing comparison sheet hidden in beta/production. |

---

## 2. Ordered Supabase SQL Migrations

Apply every migration in strict chronological order in the **Supabase SQL Editor** or via `supabase db push` (every file is idempotent with `IF NOT EXISTS` / `CREATE OR REPLACE` / `DO $$`):

| Order | Migration File | What It Provisions |
|---:|---|---|
| 1 | `supabase/migrations/20261216000100_core_family_care_schema.sql` | Core `profiles`, `family_pools`, `pool_memberships`, `pool_invitations`, `guardian_sharing_grants`, `medication_schedules`, `dose_occurrences`, `dose_corrections`, `meal_logs`, `game_sessions`, `check_ins`, `caregiver_nudges`, `sos_incidents`, `notifications`, `notification_preferences`, `push_subscriptions`, `rate_limits`. |
| 2 | `supabase/migrations/20261216000200_rls_and_atomic_rpcs.sql` | Base RLS policies, `private.has_guardian_grant`, atomic single-use invitation redemption RPC. |
| 3 | `supabase/migrations/20261216000300_realtime_and_schedulers.sql` | `private.realtime_events`, Realtime publication, scheduler helper. |
| 4 | `supabase/migrations/20261216000400_today_experience_schema.sql` | `family_moments`, `moment_reactions`, `mood_entries`, `family_gardens`, `family_memories`. |
| 5 | `supabase/migrations/20261216000500_medicines_osudh_chokh_schema.sql` | `prescriptions`, `prescription_items`, `medicine_inventory`, `medicine_inventory_transactions`, `medicine_voice_reminders`, `follow_up_appointments`. |
| 6 | `supabase/migrations/20261217000100_living_veranda_adda_schema.sql` | `adda_preferences`, `family_letters`, `memory_albums`, `ludo_rooms`, `courtyard_game_progress`, `companion_memories`. |
| 7 | `supabase/migrations/20261217000200_caregiver_experience_p1_p3_schema.sql` | Caregiver profile/grant extensions, `caregiver_availability`, `sos_coordination_events`, `care_tasks`, `care_task_events`, `caregiver_coverage_requests`, `family_coordination_notes`, `caregiver_feedback`. |
| 8 | `supabase/migrations/20261217000300_caregiver_experience_p4_p7_schema.sql` | `doctor_appointments`, `doctor_visit_shares`, `health_vault_documents`, `family_celebrations`, `family_expenses`, `family_expense_contributions`, `caregiver_ai_cache`, `consented_analytics_events`, `family_entitlements`. |
| 9 | `supabase/migrations/20261217000400_production_readiness_fixes.sql` | Widens `notifications_category_check`, adds `profiles.deleted_at` tombstone column, defines `private.has_guardian_grant_ext`, locks Phase 1–7 RLS policies to least-privilege PostgREST access. |
| 10 | `supabase/migrations/20261217000500_health_vault_storage_migration.sql` | Adds private object-storage metadata columns on `health_vault_documents`, creates RLS-locked `health_vault_upload_intents`, and provisions private bucket `health-vault` (`public = false`, `10 MB` limit, allowed MIME types). |

### Post-Migration SQL Verification Queries

Run in Supabase SQL Editor after applying migrations `1`–`10`:

```sql
-- 1. Confirm private storage bucket exists and is NOT public
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'health-vault';
-- Expected: 1 row, public = false, file_size_limit = 10485760

-- 2. Confirm RLS is enabled on all public tables (expect 0 rows with relrowsecurity = false)
SELECT relname
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;

-- 3. Confirm health_vault_upload_intents has zero anon/authenticated policies (service-role only)
SELECT policyname, roles, cmd
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'health_vault_upload_intents';
-- Expected: 0 rows
```

---

## 3. Private Supabase Storage Configuration & Legacy Vault Migration (`P1-8`)

### Bucket Security Policy
- Bucket name: `health-vault` (overridable via `SHONGI_VAULT_BUCKET`).
- **`public` MUST remain `false`** at all times.
- **Do NOT add permissive `storage.objects` SELECT/INSERT/DELETE policies for `anon` or `authenticated`.** All uploads, reads, and deletions go through Shongi's server-side API routes using `SUPABASE_SERVICE_ROLE_KEY`, which re-check live authentication, parent ownership, `shared_with_family`, and `guardian_sharing_grants` on every single access before issuing a **90-second** signed URL or streaming the blob.

### Safe, Resumable 3-Stage Migration of Legacy Inline Base64 Rows

Existing documents stored in `health_vault_documents.file_data_url` remain readable without downtime during and after deployment. Migrate them cleanly using [`scripts/migrate-health-vault-storage.mjs`](../scripts/migrate-health-vault-storage.mjs):

```powershell
# Stage 0 — Inspect current migration & verification counts (read-only)
npx tsx scripts/migrate-health-vault-storage.mjs --status

# Stage 1 — Copy legacy inline files to private Supabase Storage (PRESERVES file_data_url)
npx tsx scripts/migrate-health-vault-storage.mjs --migrate --batch-size 50 --dry-run
npx tsx scripts/migrate-health-vault-storage.mjs --migrate --batch-size 50

# Stage 2 — Download every migrated object from Storage & verify exact SHA-256 + byte equality
npx tsx scripts/migrate-health-vault-storage.mjs --verify --batch-size 50

# Stage 3 — ONLY AFTER Stage 2 verifies 100% integrity: clear inline file_data_url
# (Never touches unverified rows — guarded in SQL with `WHERE verified_at_utc IS NOT NULL`)
npx tsx scripts/migrate-health-vault-storage.mjs --purge-legacy --batch-size 50 --dry-run
npx tsx scripts/migrate-health-vault-storage.mjs --purge-legacy --batch-size 50

# Orphan & stale upload-intent cleanup (also runs hourly via /api/cron/check-overdue)
npx tsx scripts/migrate-health-vault-storage.mjs --reconcile --grace-minutes 60 --dry-run
npx tsx scripts/migrate-health-vault-storage.mjs --reconcile --grace-minutes 60
```

> **Guarantee:** Running `--purge-legacy` before `--verify` clears **0** rows. Every stage is resumable and idempotent.

---

## 4. Scheduled Maintenance Cron Configuration

`/api/cron/check-overdue` runs three maintenance jobs in one authenticated request:
1. Overdue medication dose follow-ups (respecting caregiver quiet hours & preferences)
2. Scheduled Eid / birthday / family visit greetings (`dispatchDueCelebrations`)
3. Private Health Vault stale upload-intent & orphan object cleanup (`reconcileVaultStorageOrphans`)

### Option A — Supabase `pg_cron` + `pg_net` (Works on Vercel Hobby & Pro)

Enable `pg_cron` and `pg_net` in Supabase Extensions, store secrets in Supabase Vault, and schedule every 10 minutes:

```sql
SELECT cron.schedule(
  'shongi-maintenance-every-10m',
  '*/10 * * * *',
  $$
  SELECT net.http_get(
    url := 'https://<YOUR_APP_DOMAIN>/api/cron/check-overdue',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <YOUR_CRON_SECRET>'
    ),
    timeout_milliseconds := 15000
  );
  $$
);
```

### Option B — Vercel Cron (Vercel Pro Plan)

Create `vercel.json` at repo root if deploying on Vercel Pro (Vercel Hobby limits crons to once/day):

```json
{
  "crons": [
    {
      "path": "/api/cron/check-overdue",
      "schedule": "*/10 * * * *"
    }
  ]
}
```
Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is set in Project Settings.

### Cron Smoke Verification

```bash
# Must return HTTP 401 when Authorization header is missing/wrong:
curl -i "https://<YOUR_APP_DOMAIN>/api/cron/check-overdue"

# Must return HTTP 200 with JSON counts when bearer secret matches:
curl -i -H "Authorization: Bearer <YOUR_CRON_SECRET>" \
  "https://<YOUR_APP_DOMAIN>/api/cron/check-overdue"
```

---

## 5. Web Push VAPID Configuration

1. Generate a dedicated VAPID keypair locally (do not reuse dev keys in production):
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`mailto:care@yourdomain.example`) to Vercel environment variables and redeploy so the public key is embedded in the client bundle.
3. **Privacy guarantee:** Lock-screen Web Push payloads omit private medication names, blood sugar readings, and health vault titles, and deep-link securely into authenticated Shongi views.
4. **Physical-device verification (required before inviting beta families):**
   - **Android Chrome:** Sign in as Caregiver -> Alerts -> tap `"Enable browser push"` -> send safe self-test -> lock screen and verify arrival & deep-link.
   - **iOS Safari (16.4+):** Tap Share -> `"Add to Home Screen"` -> open installed PWA -> sign in -> Alerts -> tap `"Enable browser push"` -> verify arrival.

---

## 6. Pre-Beta Deployment Checklist

- [ ] All 10 SQL migrations applied cleanly in order and post-migration verification queries passed.
- [ ] Private bucket `health-vault` confirmed `public = false` with `10 MB` size limit and zero permissive `storage.objects` policies.
- [ ] All required Vercel environment variables set; `NEXT_PUBLIC_SHONGI_BILLING_PREVIEW=false`; zero server secrets prefixed with `NEXT_PUBLIC_`.
- [ ] Cron trigger configured and verified (`401` unauthenticated, `200` with `CRON_SECRET`).
- [ ] VAPID keys configured and verified on at least one real Android Chrome device and one real iOS Home-Screen PWA device.
- [ ] Health Vault synthetic smoke test on hosted staging: Caregiver uploads PDF/PNG -> preview works -> Guardian toggles `"Make private"` -> Caregiver receives `403` immediately -> Caregiver deletes test file -> confirm object removed from `health-vault` bucket.
- [ ] Cross-device live sync smoke test between two real phones (Guardian confirms dose -> Caregiver updates within seconds without refresh).
- [ ] Moderated 20-minute usability walkthrough completed with 3–5 older Bengali-speaking parents (`docs/CAREGIVER_IMPLEMENTATION.md`).

---

## 7. Rollback Instructions

### Application Rollback (Zero Data Loss)
1. In Vercel Deployments, click **Promote to Production** on the previous verified deployment.
2. All 10 database migrations are strictly additive (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`), so older builds remain compatible with the database schema without dropping tables or data.

### Health Vault Storage Rollback
- **Before Stage 3 (`--purge-legacy`)**: Every legacy row still retains its original `file_data_url`. Reverting `storage_provider` to `'inline_legacy'` restores inline serving instantly with zero data loss:
  ```sql
  UPDATE public.health_vault_documents
  SET storage_provider = 'inline_legacy'
  WHERE file_data_url <> '' AND storage_provider = 'supabase_storage';
  ```
- **After Stage 3 (`--purge-legacy`)**: Objects remain stored safely in the private `health-vault` bucket with recorded `sha256_checksum` and `storage_object_path`. Do **not** delete the `health-vault` bucket until a full encrypted database & object backup is verified.

### Cron Pause / Rollback
- **Supabase `pg_cron`**: `SELECT cron.unschedule('shongi-maintenance-every-10m');`
- **Vercel Cron**: Remove `vercel.json` or rotate/remove `CRON_SECRET` (endpoint fails closed with `503`).
