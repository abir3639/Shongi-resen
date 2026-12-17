# Shongi 2 — Phase 8 Independent Production Readiness Audit

**Audit Date**: 2026-12-17  
**Repository Baseline Audited**: `main` at commit `38f6c7e` (post Phase 1–7 Caregiver delivery)  
**Environment**: Local Windows checkout (`Next.js 16.5.0` App Router, `React 19.3.1`, `TypeScript`, `Tailwind CSS v4`, isolated local SQLite + embedded `PGlite` PostgreSQL running all 10 Supabase migrations verbatim)  
**Production Safety**: Zero production data touched, zero hosted deployments triggered, all E2E servers pinned to isolated synthetic SQLite files with hosted credentials blanked.

---

## 1. Executive Summary & Audit Methodology

`docs/CAREGIVER_IMPLEMENTATION.md` was treated strictly as a set of claims requiring independent verification rather than fact. We conducted:
1. **Static & Security Code Audit** across every API route (`src/app/api/**`), server service (`src/lib/server/**`), SQL migration (`supabase/migrations/*.sql`), and UI module (`src/features/**`, `src/components/**`).
2. **Dual-Backend Execution Parity Audit**: Converted Caregiver Phase 2–7 test suites (which previously ran only on SQLite!) to execute identically against both **SQLite** and **PostgreSQL (`PGlite`)** loaded with all real `supabase/migrations/*.sql` files. This immediately exposed **two P0 PostgreSQL check-constraint failures** that passed on SQLite but crashed with HTTP `500` on Postgres.
3. **Direct PostgREST / RLS Penetration Audit**: Tested every Phase 1–7 table as the `authenticated` Postgres role with simulated user JWTs (`tests/postgres-rls-caregiver.test.ts`), exposing overly permissive `FOR ALL` RLS policies.
4. **Live Headless Browser & Responsive Audit** (`tests/e2e/production-audit.spec.mjs --matrix`): Exercised real browser typing, multi-sibling SOS concurrency, offline/reconnect transitions, denied microphone & push permissions, mid-session permission revocation, elderly Bengali enlarged-text (`A+`) mode, `prefers-reduced-motion`, throttled slow-3G loading, and a **154-combination responsive matrix** (`11` Parent & Caregiver screens × `7` widths: `320px`, `360px`, `390px`, `430px`, `768px`, `1024px`, `1440px` × `EN` & `BN`).

### Summary of Findings by Severity

| Severity | Count Found | Fixed & Verified in Phase 8 | Remaining Code Open |
|---|---:|---:|---:|
| **P0 — Critical release blocker** | 6 | **6** *(Commit 1: `01391dd`)* | 0 |
| **P1 — Major functionality or privacy issue** | 8 | **8** *(7 in Commit 1 + `P1-8` Private Health Vault Storage in Commit 2)* | 0 |
| **P2 — Usability or reliability problem** | 8 | **8** *(Commit 1: `01391dd`)* | 0 |
| **P3 — Minor visual or maintainability improvement** | 6 | **6** *(2 in Commit 1 + `P3-3`..`P3-6` in Commit 2)* | 0 |

---

## 2. Independent Verification of Previous Implementation Claims

| Claim in `docs/CAREGIVER_IMPLEMENTATION.md` | Independent Audit Finding |
|---|---|
| *"Dual Backend Parity: Every additive column and table is mirrored identically in SQLite and Postgres"* | **Partially false at baseline (Fixed in Phase 8)**. While Phases 1–7 tables existed in both, Phase 2–7 Vitest suites only ran on SQLite. Running them on real Postgres (`PGlite`) exposed two P0 `CHECK` constraint crashes (`notifications_category_check` rejecting `'tasks'`/`'system_test'`, and `medicine_inventory_transactions_reason_check` rejecting `'manual_adjustment'`). Both are now fixed and verified on Postgres. |
| *"Reauthenticated account deletion preserving parent records"* | **False at baseline (Fixed in Phase 8)**. `deleteCaregiverAccountSafely` previously executed `DELETE FROM profiles WHERE id = ?`, cascading via `ON DELETE CASCADE` across ~80 foreign keys and destroying tasks created for siblings, SOS coordination audit rows, nudges, appointments, and vault uploads — and lacked a `role === 'caregiver'` guard. Replaced with profile anonymization + `deleted_at` tombstone. |
| *"Expiring revocable parent-authorized doctor-visit shares"* | **Incomplete at baseline (Fixed in Phase 8)**. Server token hashing, expiry, and `parent_authorized_at` checks worked, **but** no Parent screen rendered pending share requests for approval, no notification was sent to the parent, the link was relative, and opening it returned raw JSON instead of a printable PDF. All four gaps are now fixed and browser-verified end-to-end. |
| *"RLS-protected additive migrations"* | **Overstated at baseline (Fixed in Phase 8)**. RLS was enabled on all 16 new tables, but several policies used `FOR ALL` without `WITH CHECK`, permitting a caregiver to self-authorize their own doctor-visit share via PostgREST or a `local_helper` to mutate records. Hardened to least-privilege read-only PostgREST policies in migration `20261217000400` and verified with `tests/postgres-rls-caregiver.test.ts`. |
| *"5-tab Caregiver navigation, atomic SOS claim, deterministic status precedence, minor-unit expense ledger, Banglish Insights cache invalidation, disabled-by-default billing flag"* | **Verified true**. Confirmed in code, unit/Postgres tests, and live browser tests. |

---

## 3. Categorized Findings & Resolution Log

### P0 — Critical Release Blockers

#### P0-1: Modal Focus Stolen on Every Keystroke Across All 17 Caregiver Dialogs
- **Affected feature**: Shared `Modal` component (`Create Shared Care Task`, `Edit Profile`, `Schedule Appointment`, `Health Vault Upload`, `Prepare for Doctor Visit`, `Schedule Celebration`, `Add Expense`, `Travel Coverage`, `Account Deletion`, etc.).
- **Evidence**: `src/components/ui/Modal.tsx:18-39` (`useEffect(..., [open, onClose])` calling `dialogRef.current?.focus()`). Reproduced in live Chromium (`tests/e2e/production-audit.spec.mjs` baseline run `task-3689`): typing `"Pharmacy pickup Thursday"` into Task Title produced `value="P"` (`1` character) and typing `"Manchester"` into City produced `value=""`.
- **Root cause**: All 17 caregiver `<Modal>` call sites pass inline arrow callbacks (`onClose={() => setOpen(false)}`), and React Compiler is not enabled. Every keystroke re-rendered the parent component with a new `onClose` reference, re-running the modal effect cleanup (`prevActive.focus()`) and re-focusing the dialog container away from the `<input>`.
- **User impact**: Caregivers could not type more than one character at a time into any modal form without re-clicking the input after every letter.
- **Recommended correction**: Store `onClose` in a ref (`onCloseRef`), depend only on `[open]` for initial focus/restore, and add a `Tab`/`Shift+Tab` focus trap plus localized `closeLabel`.
- **Implementation status**: **Fixed** in `src/components/ui/Modal.tsx`.
- **Verification result**: **Verified** in live Chromium (`production-audit.spec.mjs`: `Typing in a caregiver modal keeps focus` -> `value="Pharmacy pickup Thursday"`, `Typing in Edit Profile keeps focus` -> `value="Manchester"`, persisted across full page refresh).

#### P0-2: PostgreSQL `notifications_category_check` Rejected Caregiver Task & Self-Test Notifications (HTTP 500 on Hosted Postgres)
- **Affected feature**: Caregiver shared tasks (`/api/caregiver/tasks`), synchronized appointments (`/api/caregiver/appointments`), stock refill task generation (`/api/caregiver/inventory-reconcile`), and safe notification self-test (`/api/notifications/self-test`).
- **Evidence**: `supabase/migrations/20261217000100_living_veranda_adda_schema.sql:15-18` and `src/lib/server/db.ts:195-199, 584-588` vs `src/lib/server/caregiver-family-service.ts:309,525,648` (`category: "tasks"`) and `src/lib/server/push.ts:472` (`category: "system_test"`). Reproduced immediately when running `caregiver-phase2/3/4.test.ts` on `PGlite` (`task-3589`: `error: new row for relation "notifications" violates check constraint "notifications_category_check"`).
- **Root cause**: SQLite `notifications` had no `CHECK` constraint on `category`, whereas Postgres enforced an older allowlist that was never widened in Phases 1–4. Furthermore, `createAndDispatchNotification` ran unguarded *after* the primary transaction committed, turning successful task creation into a `500` error and causing duplicate tasks on retry.
- **User impact**: Creating or accepting tasks, creating appointments, and running notification self-tests crashed on hosted Supabase/Postgres while passing local SQLite tests.
- **Recommended correction**: Widen `notifications_category_check` in a new additive migration (`20261217000400_production_readiness_fixes.sql`) and in `src/lib/server/db.ts` bootstrap to include `'emergency'`, `'appointments'`, `'refills'`, `'tasks'`, `'system_test'`; update `listNotificationsForUser` inbox filtering; and wrap post-commit notification side effects in `src/lib/server/push.ts` so side-effect errors log cleanly without failing committed user actions.
- **Implementation status**: **Fixed** in `supabase/migrations/20261217000400_production_readiness_fixes.sql`, `src/lib/server/db.ts`, and `src/lib/server/push.ts`.
- **Verification result**: **Verified** across all dual-backend Vitest suites (`caregiver-phase2/3/4.test.ts` & `production-readiness-regressions.test.ts` on both SQLite and `PGlite` Postgres).

#### P0-3: PostgreSQL `medicine_inventory_transactions_reason_check` Crashed Stock Reconciliation
- **Affected feature**: Caregiver manual medicine stock reconciliation (`/api/caregiver/inventory-reconcile`).
- **Evidence**: `src/lib/server/caregiver-health-service.ts:1096` inserted `reason = 'manual_adjustment'`, whereas `supabase/migrations/20261216000500_medicines_osudh_chokh_schema.sql:179` constrains `reason IN ('initial', 'dose_taken', 'dose_undo', 'purchase', 'manual_correction', 'lost_damaged', 'removed')`. Reproduced on `PGlite` (`task-3607`).
- **Root cause**: SQLite lacked the `CHECK` constraint; Postgres rejected `'manual_adjustment'`.
- **User impact**: Reconciling a parent's physical pill count failed with HTTP `500` on hosted Postgres.
- **Recommended correction**: Use `'manual_correction'` in `reconcileMedicineInventory`.
- **Implementation status**: **Fixed** in `src/lib/server/caregiver-health-service.ts`.
- **Verification result**: **Verified** on both SQLite and `PGlite` Postgres (`caregiver-phase4.test.ts` & `production-readiness-regressions.test.ts`).

#### P0-4: Caregiver Account Deletion Cascaded Destructively Across Family Records & Allowed Guardian Calls
- **Affected feature**: Caregiver account deletion (`DELETE /api/caregiver/account`, `deleteCaregiverAccountSafely`).
- **Evidence**: `src/lib/server/caregiver-profile-service.ts:666-748`. Reproduced in baseline browser audit (`task-3679` & `task-3689`): (1) a Guardian calling `DELETE /api/caregiver/account` succeeded (`200`) and wiped their own account, and (2) deleting Caregiver `Farhana` wiped shared tasks she had created for sibling `Rafi` (`FAIL Deleting a caregiver keeps tasks they created visible`).
- **Root cause**: `deleteCaregiverAccountSafely` had no `user.role === "caregiver"` check, skipped password re-verification when `password_hash` was empty (Supabase Auth mode), and ended with `DELETE FROM profiles WHERE id = ?`, triggering `ON DELETE CASCADE` across `care_tasks.created_by`, `sos_coordination_events.actor_id`, `doctor_appointments.created_by`, `health_vault_documents.uploaded_by`, `family_expenses.created_by`, and `caregiver_nudges.sender_id`.
- **User impact**: Contradicted the UI's deletion impact notice and destroyed historical care tasks, vault uploads, expenses, and emergency audit logs needed by the parent and remaining siblings.
- **Recommended correction**: Enforce `user.role === "caregiver"`; reauthenticate via Supabase Auth (`signInWithPassword` on a non-persisting client) when `isSupabaseServerConfigured()`; delete private caregiver rows (`sessions`, `push_subscriptions`, `notifications`, `caregiver_availability`, `notification_preferences`, `consented_analytics_events`), revoke grants, return owned open tasks to unassigned, and **tombstone/anonymize** the `profiles` row (`deleted_at = now`, `display_name = 'Former family member'`, scrubbed email/phone/avatar) while rejecting tombstoned accounts in `auth.ts` and banning the Supabase Auth identity.
- **Implementation status**: **Fixed** in `src/lib/server/caregiver-profile-service.ts`, `src/lib/server/auth.ts`, `src/lib/server/db.ts`, `src/lib/server/sqlite-db.ts`, and `supabase/migrations/20261217000400_production_readiness_fixes.sql`.
- **Verification result**: **Verified** in Vitest (`production-readiness-regressions.test.ts`) and live browser audit (`A parent cannot use the caregiver account-deletion endpoint — status 403`, `Deleting a caregiver keeps tasks they created visible — PASS`, `A deleted caregiver can no longer sign in — status 401`).

#### P0-5: Doctor-Visit Share Links Could Never Be Authorized by the Parent or Opened as a Printable Document
- **Affected feature**: Health tab -> `Prepare for doctor visit` -> Expiring clinician share link (`/api/caregiver/doctor-visit`, `/api/caregiver/doctor-visit/share/[token]`).
- **Evidence**: `src/lib/server/caregiver-health-service.ts:900-965` left `parent_authorized_at = NULL` for caregiver-created shares and `resolveDoctorVisitShareByToken` threw `403 PARENT_AUTHORIZATION_REQUIRED`, while zero Parent UI components fetched or authorized shares, no parent notification was emitted, `CaregiverHealthTab.tsx:476` displayed a relative `/api/...` path, and the public route returned raw JSON.
- **Root cause**: Backend authorization gate was implemented without the corresponding Parent approval UI or printable PDF response on the clinician endpoint.
- **User impact**: Every expiring doctor-visit link created by a son or daughter was permanently dead (`403`), and even if authorized via API, a doctor opening it saw raw JSON text.
- **Recommended correction**: Notify the parent when a share is requested; add `DoctorVisitShareRequests` on the Parent Family & Sharing screen (`/connect`) with large bilingual `"Allow sharing"` / `"Decline"` / `"Stop sharing"` buttons; display the full absolute URL to caregivers; and serve the generated embedded-Bengali-font PDF inline (`Content-Type: application/pdf`, `X-Robots-Tag: noindex`, per-IP rate limit, `?format=json` opt-in) on `/api/caregiver/doctor-visit/share/[token]`.
- **Implementation status**: **Fixed** in `src/features/connect/DoctorVisitShareRequests.tsx`, `src/features/connect/ConnectView.tsx`, `src/lib/server/caregiver-health-service.ts`, `src/app/api/caregiver/doctor-visit/share/[token]/route.ts`, and `src/features/caregiver/CaregiverHealthTab.tsx`.
- **Verification result**: **Verified** in live browser journey (`production-audit.spec.mjs` + screenshot `docs/screenshots/production-audit/parent-doctor-share-approval-390-bn.png`: `403` before parent approval -> Parent taps `"শেয়ার করার অনুমতি দিন"` on `/connect` -> `200 application/pdf` `%PDF-`).

#### P0-6: SSE Fan-Out Opened 4–6 Simultaneous Streams per Tab & Offline->Online Transition Never Cleared Offline State
- **Affected feature**: Real-time synchronization & offline recovery across Caregiver and Parent screens (`store.tsx`, `useTodayHub.ts`, `useMedicinesHub.ts`, `useAddaHub.ts`, `/api/realtime/stream`).
- **Evidence**: Baseline browser audit (`task-3689`): `Caregiver overview opens at most 2 realtime streams per tab — FAIL (4 streams)` and `Caregiver UI recovers after reconnecting — FAIL`. `store.tsx:538-542` called `flushPendingQueue(sessionProfile)` on `window` `"online"`, which returned immediately at line 457 when `pendingRef.current.length === 0` without refreshing data or resetting `syncStatus` from `"offline"`!
- **Root cause**: Four hooks each instantiated `new EventSource("/api/realtime/stream")` independently (and `CaregiverMedicinesSection` mounted once per visible parent). Each stream ran a 1000ms server DB poll, and hub hooks also depended on `lastSyncedAt` and `sessionProfile` object identity, triggering refetch cascades. On reconnect without queued writes, nothing refetched overview or reopened a closed Chromium `EventSource`.
- **User impact**: Near-exhaustion of HTTP/1.1 6-connection browser limits with 2+ parents, 4× idle server DB load, and a stuck `"You appear offline"` banner even after internet returned.
- **Recommended correction**: Introduce a reference-counted single-tab SSE client (`src/lib/realtime-client.ts`) with `?since=` / `Last-Event-ID` resume and automatic `"online"` re-open; clean up server timers on `abort`, `cancel()`, and enqueue errors in `/api/realtime/stream/route.ts`; drop `lastSyncedAt` from hub hook deps; debounce & order `fetchRolePayload` with `AbortController`; and always trigger `fetchRolePayload` on `"online"` / `"visibilitychange"`.
- **Implementation status**: **Fixed** in `src/lib/realtime-client.ts`, `src/app/api/realtime/stream/route.ts`, `src/lib/server/realtime.ts`, `src/lib/store.tsx`, `src/features/today/useTodayHub.ts`, `src/features/medicines/useMedicinesHub.ts`, and `src/features/adda/useAddaHub.ts`.
- **Verification result**: **Verified** in live browser audit (`realtimeStreamsOpened` dropped from **4 -> 1**, `Caregiver UI recovers after reconnecting — PASS`).

---

### P1 — Major Functionality or Privacy Issues

#### P1-1: IDOR on `/api/caregiver/call-window` Exposed Any Profile's Timezone, Display Name & Call Window
- **Affected feature**: `"Good time to call"` endpoint (`GET /api/caregiver/call-window?parent=<id>`).
- **Evidence**: `src/lib/server/caregiver-family-service.ts:881-901`. Confirmed in baseline browser audit (`task-3679`: stranger got HTTP `200`).
- **Root cause**: `computeGoodTimeToCall` queried `profiles` and `caregiver_availability` directly without calling `getCaregiverAccessForGuardian`.
- **User impact**: Any authenticated caregiver could query an arbitrary user UUID and read their display name, timezone, and shared call window.
- **Recommended correction**: Require an approved, active parent grant via `getCaregiverAccessForGuardian` before reading parent profile/availability.
- **Implementation status**: **Fixed** in `src/lib/server/caregiver-family-service.ts`.
- **Verification result**: **Verified** (`Stranger cannot read a parent's call window (IDOR) — PASS, status 403`).

#### P1-2: Unvalidated User IDs Allowed Cross-Family Task, Coverage & Appointment Assignment
- **Affected feature**: Shared tasks (`createCareTask`, `performCareTaskAction` assign), travel coverage (`createCoverageRequest`), and appointments (`createDoctorAppointment`).
- **Evidence**: `src/lib/server/caregiver-family-service.ts:239-240, 485-490, 636` and `caregiver-health-service.ts:314,343`. Confirmed in baseline browser audit (`task-3689`: assigning a task to `stranger.profile.id` returned `201` and sent the stranger a notification containing the task title and instructions!).
- **Root cause**: Client-supplied `ownerId`, `backupId`, `assigneeId`, and `assignedToId` were inserted and notified without checking membership in the parent's approved care circle, and `'tasks'` notifications bypassed the grant check in `push.ts`.
- **User impact**: Cross-family notification injection and care-task leakage if a user supplied an external user UUID.
- **Recommended correction**: Enforce `assertSameCareCircle(guardianId, poolId, targetUserId)` on task owner/backup, task reassignment, coverage assignee, and appointment assignee, and require an approved grant for `'tasks'` inbox visibility in `push.ts`.
- **Implementation status**: **Fixed** in `src/lib/server/caregiver-family-service.ts`, `src/lib/server/caregiver-health-service.ts`, and `src/lib/server/push.ts`.
- **Verification result**: **Verified** (`Tasks cannot be assigned to someone outside the parent's care circle — PASS, status 400`).

#### P1-3: Overly Permissive `FOR ALL` RLS Policies on Caregiver Tables (PostgREST Self-Authorization & Mutation)
- **Affected feature**: Supabase Row Level Security in `20261217000200` and `20261217000300`.
- **Evidence**: `doctor_visit_shares_access` (`FOR ALL USING (guardian_id = auth.uid() OR created_by = auth.uid())`), `health_vault_access`, `doctor_appointments_access`, `family_celebrations_access`, `care_tasks_write`, `care_task_events_access`, `family_coord_notes_select`.
- **Root cause**: Because `NEXT_PUBLIC_SUPABASE_ANON_KEY` is public on Supabase deployments, a signed-in user can call PostgREST directly with their JWT. `FOR ALL` policies without `WITH CHECK` or `local_helper` exclusions allowed a caregiver to set `parent_authorized_at` on their own share, delete task audit events, or view vault/appointments as a `local_helper`.
- **User impact**: Bypass of parent authorization and audit integrity if a technical user queried Supabase PostgREST directly.
- **Recommended correction**: Replace `FOR ALL` policies on server-managed caregiver tables with least-privilege `FOR SELECT` policies backed by `private.has_guardian_grant_ext` (checking active pool memberships, category flags, and `role_template <> 'local_helper'`), keeping all writes routed through the Next.js server's atomic validation.
- **Implementation status**: **Fixed** in `supabase/migrations/20261217000400_production_readiness_fixes.sql`.
- **Verification result**: **Verified** in `tests/postgres-rls-caregiver.test.ts` (confirmed 3/4 tests failed without migration `000400` and 4/4 pass with it).

#### P1-4: Scheduled Celebrations / Eid Greetings Had No Automatic Delivery Worker or `"Send now"` Button
- **Affected feature**: Family tab -> `Celebrations, Visits, Eid & Scheduled Greetings` (`family_celebrations`).
- **Evidence**: `src/lib/server/caregiver-expenses-service.ts:377` implemented `dispatch_now`, but neither `/api/cron/check-overdue` nor `CaregiverExpensesAndConnectionPanel.tsx:608-617` invoked it, and non-creators could cancel/edit greetings.
- **Root cause**: Scheduler hook and manual `"Send now"` control were omitted during Phase 5 UI wiring.
- **User impact**: Scheduled Eid/birthday greetings remained in `'scheduled'` state indefinitely.
- **Recommended correction**: Add `dispatchDueCelebrations()` (atomic compare-and-set delivery when `local_date <= today` in parent timezone for still-approved links) to `/api/cron/check-overdue`, restrict edit/cancel/send to `created_by`, and add a `"Send now"` (`"এখনই পাঠান"`) button next to `"Cancel"` in `CaregiverExpensesAndConnectionPanel.tsx`.
- **Implementation status**: **Fixed** in `src/lib/server/caregiver-expenses-service.ts`, `src/app/api/cron/check-overdue/route.ts`, and `src/features/caregiver/CaregiverExpensesAndConnectionPanel.tsx`.
- **Verification result**: **Verified** in `tests/production-readiness-regressions.test.ts` (SQLite + Postgres).

#### P1-5: Cron Endpoint `/api/cron/check-overdue` Failed Open When `CRON_SECRET` Was Unset & Had No `vercel.json` Note
- **Affected feature**: Background overdue-dose & scheduled-greeting worker (`/api/cron/check-overdue`).
- **Evidence**: `src/app/api/cron/check-overdue/route.ts:6-15` skipped `Authorization` verification whenever `CRON_SECRET` and `SHONGI_CRON_SECRET` were empty.
- **Root cause**: Conditional `if (secret)` check failed open in production if the env var was forgotten. (Note: Vercel Hobby rejects sub-daily crons in `vercel.json` during deployment, which is why `vercel.json` crons are intentionally omitted unless on Vercel Pro or triggered externally via Supabase `pg_cron` / cron pinger.)
- **User impact**: Unauthenticated callers could trigger full-database overdue scans if `CRON_SECRET` was omitted on a hosted deployment; conversely, without a configured cron trigger, overdue escalation notifications only fire when triggered.
- **Recommended correction**: Fail closed (`503`) on hosted/production environments (`VERCEL` or `NODE_ENV === "production"`) when `CRON_SECRET` is unset, while preserving local test ergonomics, and document the exact hosted scheduler setup in Section 8 below.
- **Implementation status**: **Fixed** in `src/app/api/cron/check-overdue/route.ts`.
- **Verification result**: **Verified** in `tests/production-readiness-regressions.test.ts` (`503` when unconfigured on Vercel, `401` on wrong secret, `200` on valid `Bearer` secret).

#### P1-6: Health Vault Returned Full Base64 Files in List Endpoints, Allowed `local_helper` Reads & Allowed Revoked Uploader Deletes
- **Affected feature**: Private Health Vault (`/api/caregiver/vault`, `/api/caregiver/health-summary`).
- **Evidence**: `src/lib/server/caregiver-health-service.ts:467, 496, 556, 611`.
- **Root cause**: `listHealthVaultDocuments` returned `file_data_url` inline for every document (exceeding Vercel's 4.5 MB serverless response limit after 2–3 files), accepted 4 MB files whose base64 representation (~5.3 MB) exceeded Vercel's 4.5 MB request limit, didn't exclude `local_helper` on reads, and `deleteHealthVaultDocument` checked `user.id === row.uploaded_by` without re-verifying active grant approval.
- **User impact**: Large vault lists would fail on Vercel; local helpers could view shared medical documents; a revoked caregiver could still delete parent documents they had previously uploaded.
- **Recommended correction**: Return metadata only (`fileDataUrl: ""`, `hasFile: true`) in list endpoints and fetch single attachments on demand via `GET /api/caregiver/vault?id=<docId>`; cap inline uploads to 3 MB; block `local_helper` across vault/appointments/doctor-visit reports; and require active `getAuthorizedHealthGrant` before an uploader can delete a parent's document.
- **Implementation status**: **Fixed** in `src/lib/server/caregiver-health-service.ts`, `src/app/api/caregiver/vault/route.ts`, and `src/features/caregiver/CaregiverHealthTab.tsx`. *(Architectural follow-up tracked as **P1-8** below: migrate base64 DB columns to Supabase Storage private buckets before scaling beyond small family beta).*
- **Verification result**: **Verified** in `tests/production-readiness-regressions.test.ts` (SQLite + Postgres).

#### P1-7: CSV Formula Injection & Unvalidated Media Data-URLs in Family Expense Ledger / Celebrations
- **Affected feature**: Expense CSV export (`/api/caregiver/expenses/csv`) and receipt/audio fields (`createFamilyExpense`, `createFamilyCelebration`).
- **Evidence**: `src/lib/server/caregiver-expenses-service.ts:336, 656, 712-715`.
- **Root cause**: `buildExpensesCsv` escaped quotes/commas but did not neutralize leading `=`, `+`, `-`, `@`, `\t`, `\r` spreadsheet formula triggers; `receiptDataUrl` and `audioDataUrl` checked length only without MIME prefix validation.
- **User impact**: Opening an exported CSV in Excel/Sheets with a crafted title/note could execute formulas; arbitrary non-media data strings could be stored in media columns.
- **Recommended correction**: Prefix cells starting with `[=+\-@\t\r]` with `'` in `buildExpensesCsv` and validate `audioDataUrl` / `receiptDataUrl` against strict `data:audio/...;base64,` and `data:(image/...|application/pdf);base64,` regexes.
- **Implementation status**: **Fixed** in `src/lib/server/caregiver-expenses-service.ts`.
- **Verification result**: **Verified** in `tests/production-readiness-regressions.test.ts`.

#### P1-8: Health Vault Private Storage Migration & Resumable Legacy Migration
- **Affected feature**: Private Health Vault attachments (`/api/caregiver/vault`, `/api/caregiver/vault/upload-intent`, `/api/caregiver/vault/blob`, `CaregiverHealthTab.tsx`, `ParentVaultPrivacyCard` on `/connect`, `scripts/migrate-health-vault-storage.mjs`).
- **Evidence**: Previously stored multi-megabyte PDFs and images as base64 `TEXT` columns in `health_vault_documents.file_data_url`, risking database bloat and serverless payload limits.
- **Root cause**: Initial dual-backend design stored inline base64 strings directly inside SQLite/Postgres rows.
- **User impact**: Multi-megabyte uploads could degrade database backup/restore performance and lacked direct binary progress/retry uploads or short-lived signed download URLs.
- **Recommended correction**: Migrate Health Vault attachments to private object storage (`health-vault` bucket, `public = false`, `10 MB` limit, MIME + magic-byte validation, single-use upload intents, 90-second server-minted signed URLs that re-verify live grants & parent sharing on every access, parent-controlled privacy toggle on `/connect`, real XHR upload progress/cancel/retry, metadata-only list queries, backward compatibility for existing inline base64 rows, safe 3-stage resumable migration that preserves `file_data_url` until cryptographic SHA-256 verification completes, and hourly orphan/stale-intent cleanup).
- **Implementation status**: **Fixed & Verified** in `supabase/migrations/20261217000500_health_vault_storage_migration.sql`, `src/lib/server/vault-storage.ts`, `src/lib/server/caregiver-health-service.ts`, `src/app/api/caregiver/vault/{route,upload-intent/route,blob/route}.ts`, `src/app/api/cron/check-overdue/route.ts`, `src/features/caregiver/CaregiverHealthTab.tsx`, `src/features/connect/DoctorVisitShareRequests.tsx`, `src/features/connect/ConnectView.tsx`, and `scripts/migrate-health-vault-storage.mjs`. Local dev/test uses isolated private disk storage (`.shongi-local/vault-storage`, outside `public/`) while hosted deployments automatically use private Supabase Storage (`SUPABASE_SERVICE_ROLE_KEY` + `SHONGI_VAULT_BUCKET=health-vault`). *(Note: non-vault small thumbnails/avatars/voice clips remain inline for beta and can reuse the same adapter pattern in future phases.)*
- **Verification result**: **Verified** across `tests/health-vault-storage.test.ts` (SQLite + `PGlite` Postgres + mocked Supabase Storage adapter contract), `tests/postgres-rls-caregiver.test.ts` (confirming `health_vault_upload_intents` blocks all direct PostgREST access), and live browser E2E (`production-audit.spec.mjs`: Caregiver uploads PDF -> metadata-only list has zero inline blob -> 90s signed URL streams `%PDF-1.4` -> Parent toggles `"Make private"` on `/connect` -> active signed URL immediately returns `403` -> authorized delete removes stored object). Live hosted Supabase Storage round-trip remains a hosted staging checklist item (see Section 8).

---

### P2 — Usability or Reliability Problems

#### P2-1: Silent Error Swallowing & Optimistic False Success on Failed Network Requests
- **Affected feature**: First greeting (`CaregiverFirstUseCard`), Web Push enablement (`CaregiverAlertsView`), Parent nudge replies (`GuardianTodayView`), pool creation (`CaregiverDashboard`), coverage actions (`CaregiverFamilyView`), health appointments/shares/vault (`CaregiverHealthTab`), celebrations/expenses (`CaregiverExpensesAndConnectionPanel`), and profile preferences/feedback (`CaregiverProfileView`).
- **Evidence**: `CaregiverFirstUseCard.tsx:250-257` marked `sentFirst = true` even when `handleSendNudge` failed; `CaregiverAlertsView.tsx:154-172` lacked `try/catch` and `res.ok` check around `pushManager.subscribe` + `/api/push/subscribe`; `GuardianTodayView.tsx:171-177` toasted `"Reply sent"` without checking `res.ok`.
- **Root cause**: Missing `res.ok` checks and `try/catch` blocks around `fetch` calls.
- **User impact**: Users on spotty mobile connections could believe a reminder, reply, appointment, or push subscription succeeded when it actually failed.
- **Recommended correction**: Return boolean confirmation from `handleSendNudge`, wrap every mutating `fetch` in `try/catch` + `res.ok` checks, and surface clear bilingual failure notices without clearing user input.
- **Implementation status**: **Fixed** across all 8 components (`CaregiverFirstUseCard.tsx`, `CaregiverDashboard.tsx`, `CaregiverAlertsView.tsx`, `GuardianTodayView.tsx`, `CaregiverFamilyView.tsx`, `CaregiverHealthTab.tsx`, `CaregiverExpensesAndConnectionPanel.tsx`, `CaregiverProfileView.tsx`, `ConnectView.tsx`).
- **Verification result**: **Verified** in live browser offline & permission-denied tests (`Offline nudge never claims it was sent — PASS`, `Push enablement never shows success when push is unavailable/denied — PASS`).

#### P2-2: Double `router.push` on `"View day"` / `"Voice message"` Dropped `?parent=` Selection & Wasted Overview Fetch
- **Affected feature**: Caregiver Overview parent cards -> `"View day →"` and `"Voice message"`, plus `handleSelectParent`.
- **Evidence**: `CaregiverDashboard.tsx:240-258, 859-860, 882-883` and `src/app/caregiver/page.tsx:85-90`.
- **Root cause**: `handleSelectParent` pushed `?parent=<id>` and synchronously fired a second `onSelectTab("health")` using stale `searchParams`, overwriting the URL without `parent` and creating two history entries — while also firing a `fetch("/api/caregiver/overview?parent=...")` whose response body was never read.
- **User impact**: Tapping `"View day →"` for `Ma` could open the `Health` tab defaulted to `Baba` and broke single-click browser Back navigation.
- **Recommended correction**: Combine tab + parent navigation into one `onOpenParentTab(tab, parentId)` push and remove the discarded fetch in `handleSelectParent`.
- **Implementation status**: **Fixed** in `src/features/caregiver/CaregiverDashboard.tsx` and `src/app/caregiver/page.tsx`.
- **Verification result**: **Verified** (`typecheck` + build + E2E navigation checks).

#### P2-3: Serial N+1 Queries in `getCaregiverOverviewPayload` & Redundant Profile Refetches
- **Affected feature**: `/api/caregiver/overview` server latency and Caregiver Overview client network activity.
- **Evidence**: `src/lib/server/care-service.ts:2493-2991` ran ~12 sequential queries per approved parent (even for unselected parents when `?parent=` was passed, and queried `meal_logs`, `game_sessions`, and `check_ins` twice each for today + 7d); `CaregiverDashboard.tsx:132-146` refetched `/api/caregiver/profile` on every `serverTimestampUtc` tick; secondary tabs (`101 KB` ProfileView, `65 KB` HealthTab, `54 KB` FamilyView, `28 KB` AlertsView) were statically bundled into initial Overview load.
- **Root cause**: Unbatched sequential awaits and eager static imports.
- **User impact**: Slower load on high-latency Supabase connections and larger initial JS parse on budget Android devices.
- **Recommended correction**: Batch parent profile lookup once, filter early when `selectedGuardianId` is provided, run per-parent read queries concurrently via `Promise.all` while deriving today's meals/games/check-ins from 7-day rows, fetch `/api/caregiver/profile` once per user session, and `next/dynamic` code-split non-overview tabs.
- **Implementation status**: **Fixed** in `src/lib/server/care-service.ts` and `src/features/caregiver/CaregiverDashboard.tsx`.
- **Verification result**: **Verified** — initial Caregiver Overview transfer dropped from `868 KB` -> `802 KB`, `domContentLoaded` improved `140ms` -> `120ms`, `load` improved `324ms` -> `291ms`, and per-parent DB round-trips dropped from 12 serial waves to 2 waves.

#### P2-4: Hardcoded Default `"Dr. Rahman"`, Hardcoded Fallback Date `"2026-12-16"`, & UTC Expense Default Date
- **Affected feature**: `CaregiverHealthTab.tsx` (`Prepare for doctor visit`) and `CaregiverExpensesAndConnectionPanel.tsx` (`Add Expense`).
- **Evidence**: `CaregiverHealthTab.tsx:152, 172` (`useState("Dr. Rahman")`, `"2026-12-16"`); `CaregiverExpensesAndConnectionPanel.tsx:98-100` (`new Date().toISOString().slice(0, 10)`).
- **Root cause**: Leftover placeholder defaults and UTC date slicing (which shows yesterday between midnight and 6:00 AM Dhaka time).
- **User impact**: Real shares could be labeled `"Dr. Rahman"` unintentionally, and early-morning Dhaka entries defaulted to the wrong calendar day.
- **Recommended correction**: Default `shareRecipient` to `""` (keeping placeholder text only) and compute default dates in the parent's IANA timezone (`Asia/Dhaka` fallback), resetting when switching parents.
- **Implementation status**: **Fixed** in `CaregiverHealthTab.tsx` and `CaregiverExpensesAndConnectionPanel.tsx`.
- **Verification result**: **Verified**.

#### P2-5: Parent Reply Options Mismatch, Raw `responseKey` Shown to Caregiver & Green Text Accent
- **Affected feature**: `"Thinking of you"` / gentle nudge replies between Parent Today (`GuardianTodayView.tsx`) and Caregiver Overview (`CaregiverDashboard.tsx`).
- **Evidence**: `CaregiverExpensesAndConnectionPanel.tsx:417-419` promised warm replies (`ভালো আছি / কথা বলতে চাই / দোয়া রইলো`), whereas `GuardianTodayView.tsx:303-325` only offered `I'm okay / Took medicine / Call soon`, and `CaregiverDashboard.tsx:1093-1095` rendered raw `n.responseKey` (`okay`, `took_it`, `call_later`) in green `text-[#116638]`.
- **Root cause**: `presetKey === "thinking_of_you"` shared the generic nudge banner without tailored reply presets, and the caregiver view lacked a localized label map for `responseKey`.
- **User impact**: Confusing `"Took medicine"` reply option on an affectionate `"Thinking of you"` note, raw English enum strings (`took_it`) shown to Bengali caregivers, and off-palette green text.
- **Recommended correction**: Show the three warm replies when `openNudge.presetKey === "thinking_of_you"`, map `responseKey` to localized human phrases on Caregiver Overview, and use Shongi's warm `#C84400` accent.
- **Implementation status**: **Fixed** in `src/features/parent/GuardianTodayView.tsx` and `src/features/caregiver/CaregiverDashboard.tsx`.
- **Verification result**: **Verified**.

#### P2-6: Emergency SOS Resolution Could Be Queued Offline & Lacked Single-Tap Confirmation Guard
- **Affected feature**: Caregiver SOS resolution (`store.tsx:resolveSos`, `CaregiverSosPanel.tsx`, `CaregiverHealthTab.tsx` vault delete).
- **Evidence**: `src/lib/store.tsx:958-963` routed `resolveSos` through `mutateWithOfflineQueue`, and `CaregiverSosPanel.tsx:539-553` + `CaregiverHealthTab.tsx:368` fired destructive actions on a single tap without confirmation.
- **Root cause**: Reusing generic offline mutation helper for an emergency lifecycle transition.
- **User impact**: An offline tap on `"Resolve incident"` could queue locally and replay later without live verification; an accidental tap could close an active SOS or delete a vault record.
- **Recommended correction**: Require live connectivity for `resolveSos` (showing an immediate offline warning instead of queueing) and add explicit confirmation prompts before resolving an active SOS or deleting a Health Vault document.
- **Implementation status**: **Fixed** in `src/lib/store.tsx`, `src/features/caregiver/CaregiverSosPanel.tsx`, and `src/features/caregiver/CaregiverHealthTab.tsx`.
- **Verification result**: **Verified**.

#### P2-7: Quiet-Hours Time Inputs Fired Unthrottled `PUT` Requests & Disabled Mid-Edit; Alerts Inbox Ignored `deepLink`; Appointments & Coordination Notes Missing Recipient Notifications
- **Affected feature**: `CaregiverAlertsView.tsx`, `caregiver-health-service.ts`, `caregiver-family-service.ts`, `CaregiverFirstUseCard.tsx`, and `CaregiverDashboard.tsx` (`"Request phone #"` label).
- **Evidence**: `CaregiverAlertsView.tsx:392-416, 564-611`; `caregiver-health-service.ts:269-353`; `caregiver-family-service.ts:847`; `CaregiverFirstUseCard.tsx:54-59`; `CaregiverDashboard.tsx:851`.
- **Root cause**: Direct `savePref` on every `onChange` tick while `disabled={busy}`; missing `<Link href={n.deepLink}>` in inbox; missing inbox notifications when a caregiver added an appointment for a parent or sent a family coordination note to siblings; `hasProfileDetails` evaluating `true` before `bundle` loaded; and `"Request phone #"` actually sending `"I'd love to call soon"`.
- **User impact**: Lost edits in quiet-hours time inputs, unclickable alert items, offline parents/siblings missing new appointments or coordination notes, prematurely checked onboarding step, and a misleading button label.
- **Recommended correction**: Buffer quiet-hours drafts locally with a 450ms debounce without disabling inputs; render an `"Open"` / `"খুলুন"` link on caregiver notifications; notify the parent on caregiver-created appointments and notify selected siblings on coordination notes; fix `hasProfileDetails` in `CaregiverFirstUseCard`; and rename `"Request phone #"` to `"Ask to call"` / `"কল করতে বলুন"`.
- **Implementation status**: **Fixed** across all 5 files.
- **Verification result**: **Verified** (visible in `docs/screenshots/production-audit/offline-caregiver-1440.png` and `caregiver-overview-768-bn.png`).

#### P2-8: E2E Test Scripts Inherited Host `process.env` Without Blanking Hosted Credentials
- **Affected feature**: All 7 Playwright E2E scripts under `tests/e2e/*.spec.mjs`.
- **Evidence**: `family-care.spec.mjs:139`, `mobile-responsive.spec.mjs:90`, `opening-page.spec.mjs:90` did not set `SHONGI_BACKEND_MODE`, and all 7 spread `...process.env` when spawning `next start`.
- **Root cause**: Reliance on `.env.local` remaining set to `SHONGI_BACKEND_MODE=local` with empty Supabase/Gemini keys.
- **User impact**: If a developer populated `.env.local` with live Supabase or Gemini credentials and ran E2E tests, test accounts and uploads could reach hosted services.
- **Recommended correction**: Explicitly pin `SHONGI_BACKEND_MODE` to local SQLite and blank `POSTGRES_URL`, `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and `VAPID_PRIVATE_KEY` in every E2E child-process environment.
- **Implementation status**: **Fixed** across all 7 `tests/e2e/*.spec.mjs` files.
- **Verification result**: **Verified** (`family-care.spec.mjs`, `caregiver-7phase.spec.mjs`, and `production-audit.spec.mjs` all pass in strict isolation).

---

### P3 — Minor Visual or Maintainability Improvements

| ID | Affected Feature | Evidence & Root Cause | User Impact | Recommended Correction | Status & Verification |
|---|---|---|---|---|---|
| **P3-1** | Language switch accessibility & Arabic comma in Bengali share card | `CaregiverShell.tsx:180,224` lacked `aria-label` on `EN / বাংলা` button; `DoctorVisitShareRequests.tsx:139` used `،` (`U+060C`) instead of `,` | Screen readers read `"EN"` without context; slightly unusual comma glyph in BN | Add bilingual `aria-label` and standard `, ` separator | **Fixed & Verified** |
| **P3-2** | Bengali numeral consistency on Caregiver Overview medicine counter & mobile Alerts badge | `CaregiverDashboard.tsx:822` and `CaregiverShell.tsx:299` rendered ASCII digits in Bengali mode | Mixed ASCII/Bengali numerals (`0/1` next to Bengali time) | Convert via `toBanglaDigits` (`ওষুধ ০/১`, badge `৪`/`৫`) | **Fixed & Verified** (confirmed in `caregiver-overview-768-bn.png`) |
| **P3-3** | Ultra-narrow `320px` Bengali truncation on 1 bottom-nav label & Profile settings subtitle | `parent-adda-320-bn.png`: `আজকের দিন` truncated to `আজকের ...` at `320px`; `CaregiverProfileView` settings subtitles used single-line `truncate` on mobile | Cosmetic ellipsis on `320px` phones | Tightened mobile bottom-nav gap/font fluid clamp (`clamp(9.5px,2.75vw,12px)`) in `AppShell.tsx` and switched Profile settings subtitles to `line-clamp-2` in `CaregiverProfileView.tsx` | **Fixed & Verified** (browser assertion `all 5 labels unclipped` at `320px` BN + visual inspection of `parent-parent-320-bn.png`) |
| **P3-4** | Dead legacy tab components & unused client offline-queue helper | `CaregiverAlertsTab`, `CaregiverFamilyTab`, and `CaregiverProfileTab` in `CaregiverTabsSecondary.tsx` had zero imports; `enqueueCaregiverOfflineAction` was only called in unit tests | Dead code & unhooked offline retry banner | Removed dead tab exports from `CaregiverTabsSecondary.tsx` (retaining `CaregiverActivityTab`), wired `enqueueCaregiverOfflineAction` on offline `"Thinking of you"` send in `CaregiverExpensesAndConnectionPanel.tsx`, and added live queue sync listeners in `CaregiverInsightsPanel.tsx` | **Fixed & Verified** (`lint`, `typecheck`, `caregiver-phase6.test.ts`, and production build clean) |
| **P3-5** | Oversized static JPEGs in `public/images/` (`7.33 MB`) & eager Google Font preloads in `src/app/layout.tsx` | 12 JPEGs (`475 KB`–`749 KB`, including `med-strip-bp.jpg` at `642.5 KB` on Parent Today) + 5 preloaded Google Font families competed with hydration JS on slow 3G | Slow cold load over 3G (`14.07s` baseline on Parent Today) | Recompressed all 12 JPEGs with progressive MozJPEG via `sharp` (`7,333 KB` -> `684.5 KB`, `-90.7%`; `med-strip-bp.jpg` `642.5 KB` -> `34.7 KB`) and set `preload: false` with `display: "swap"` on font faces in `src/app/layout.tsx` | **Fixed & Verified** (visually inspected sharp image quality + verified `-43.3%` transfer & `-82.4%` visual slow-3G improvement on Parent Today) |
| **P3-6** | Remaining secondary English status tokens & `medicines-osudh-chokh.test.ts` live MedEx fetch | Secondary status badges (`toyStatus`, celebration `kind`/`status`, expense `category`/`reimbursementStatus`, dose inspection `derivedState`/`confirmedSource`, `preset`, `TEST MODE`, SOS log notes) showed English tokens in BN mode; unit test queried live `medex.com.bd` | Minor mixed-language chips in secondary cards; external network dependency in unit tests | Localized all remaining secondary status chips/notes across `CaregiverExpensesAndConnectionPanel.tsx`, `CaregiverDashboard.tsx`, `CaregiverAlertsView.tsx`, and `CaregiverSosPanel.tsx`; mocked `globalThis.fetch` deterministically in `tests/medicines-osudh-chokh.test.ts` (testing both live HTML parsing and offline curated fallback) | **Fixed & Verified** (`medicines-osudh-chokh.test.ts` 5/5 deterministic with zero network calls) |

---

## 4. Database, Migration History & Dual-Backend Verification

### Complete Ordered Migration Chain (Verified Verbatim on Embedded Postgres `PGlite`)
1. `20261216000100_core_family_care_schema.sql` — Core `profiles`, `family_pools`, `pool_memberships`, `pool_invitations`, `guardian_sharing_grants`, `medication_schedules`, `dose_occurrences`, `dose_corrections`, `meal_logs`, `game_sessions`, `check_ins`, `caregiver_nudges`, `sos_incidents`, `notifications`, `notification_preferences`, `push_subscriptions`, `rate_limits`.
2. `20261216000200_rls_and_atomic_rpcs.sql` — Base RLS policies, `private.has_guardian_grant`, atomic invitation redemption RPC.
3. `20261216000300_realtime_and_schedulers.sql` — `private.realtime_events` + Realtime publication + scheduler helper.
4. `20261216000400_today_experience_schema.sql` — `family_moments`, `moment_reactions`, `mood_entries`, `family_gardens`, `family_memories`.
5. `20261216000500_medicines_osudh_chokh_schema.sql` — `prescriptions`, `prescription_items`, `medicine_inventory`, `medicine_inventory_transactions`, `medicine_voice_reminders`, `follow_up_appointments`.
6. `20261217000100_living_veranda_adda_schema.sql` — `adda_preferences`, `family_letters`, `memory_albums`, `ludo_rooms`, `courtyard_game_progress`, `companion_memories`.
7. `20261217000200_caregiver_experience_p1_p3_schema.sql` — Additive Caregiver profile/grant columns, `caregiver_availability`, `sos_coordination_events`, `care_tasks`, `care_task_events`, `caregiver_coverage_requests`, `family_coordination_notes`, `caregiver_feedback`.
8. `20261217000300_caregiver_experience_p4_p7_schema.sql` — `doctor_appointments`, `doctor_visit_shares`, `health_vault_documents`, `family_celebrations`, `family_expenses`, `family_expense_contributions`, `caregiver_ai_cache`, `consented_analytics_events`, `family_entitlements`.
9. **[Phase 8 Commit 1]** [20261217000400_production_readiness_fixes.sql](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/supabase/migrations/20261217000400_production_readiness_fixes.sql) — Widens `notifications_category_check`, adds `profiles.deleted_at` tombstone column, defines `private.has_guardian_grant_ext`, and hardens Phase 1–7 RLS policies to least-privilege read-only PostgREST access.
10. **[Phase 8 Commit 2]** [20261217000500_health_vault_storage_migration.sql](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/supabase/migrations/20261217000500_health_vault_storage_migration.sql) — Adds private object-storage metadata & verification columns on `health_vault_documents`, creates RLS-locked `health_vault_upload_intents` (zero public PostgREST access), and provisions private Supabase Storage bucket `'health-vault'` (`public = false`, `10 MB` limit, allowed MIME types).

---

## 5. Real-World User Scenario Verification

All 9 scenarios were executed using isolated synthetic test accounts in headless Chromium ([production-audit.spec.mjs](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/tests/e2e/production-audit.spec.mjs), [family-care.spec.mjs](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/tests/e2e/family-care.spec.mjs), and [caregiver-7phase.spec.mjs](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/tests/e2e/caregiver-7phase.spec.mjs)):

| Real-World Scenario | Tested Setup & Actions | Verified Outcome |
|---|---|---|
| **1. 70-year-old Bengali-speaking parent** | `মা` (`Asia/Dhaka`, `bn`) on `360px` mobile: views Today due medicine (`Metformin XR`), confirms dose, receives affectionate note, reviews & approves doctor-visit summary on `/connect`, opens Adda Living Veranda | **PASS** — Calm single-decision card, 66.5px primary `"খেয়েছি"` button, natural Bangla copy, zero duplicate SOS button below greeting. ([parent-today-bn-largetext-360.png](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/screenshots/production-audit/parent-today-bn-largetext-360.png), [parent-doctor-share-approval-390-bn.png](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/screenshots/production-audit/parent-doctor-share-approval-390-bn.png)) |
| **2. Caregiver living abroad** | `Farhana` (`Europe/London`) caring for `মা` & `Baba` (`Asia/Dhaka`): checks midnight-crossing dual clocks, `"Good time to call"` overlap, quiet hours in London time, GBP/BDT expenses | **PASS** — Explicit `Dhaka: ... · Your time (London): ...` labels with day-of-week when crossing midnight; separate `Last actual check-in` vs `Last synced`; GBP and BDT totals never silently summed without explicit exchange rate + date. |
| **3. Multiple siblings caring for one parent** | `Farhana` (London) + `Rafi` (Dhaka) + `Kamal` (`local_helper`): `মা` triggers SOS; `Farhana` taps `"I’m responding"`; `Rafi` views live SOS banner and attempts competing claim; tasks claimed concurrently | **PASS** — `Rafi` sees `Lead responder: Farhana` + `Take over (Handover)` live without reload ([sos-sibling-sees-leader-1440.png](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/screenshots/production-audit/sos-sibling-sees-leader-1440.png)); competing responder claim & competing task accept return `409`; `local_helper` sees zero unassigned tasks, zero vault docs, zero pre-join notes. |
| **4. One caregiver managing multiple parents** | `Farhana` linked to `মা` (`Chowdhury Bari`, meals shared) and `Baba` (`Sylhet Home`, meals private) | **PASS** — Multi-household switcher (`All Parents / Baba / মা`), independent nicknames (`"মীম"` vs `"Farhana"`), single-parent Health tab isolation, zero meal leakage for `Baba` in Overview, Health, Insights, or JSON export. |
| **5. Parent using large text (`A+`) & reduced motion** | Toggled `A+` (`a11y-large-text`) at `360px` BN + `prefers-reduced-motion: reduce` + `200%` effective zoom (`720px`) | **PASS** — `0px` horizontal overflow, `66.5px` primary action height, `0` running infinite animations under reduced motion. |
| **6. User with unstable internet / offline** | Dropped Chromium network offline on Caregiver Overview, attempted gentle reminder, then restored network online; throttled slow-3G (`500 Kbps`, `400ms` RTT) cold load on Parent Today with real dose tap confirmation | **PASS** — Amber offline banner shown ([offline-caregiver-1440.png](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/screenshots/production-audit/offline-caregiver-1440.png)), offline nudge never claims `"Gentle reminder sent"`, reconnecting automatically clears offline state and reopens the single SSE stream; Parent Today shows due medicine in **`2.47s`** and completes a live hydrated `"খেয়েছি"` dose confirmation in **`8.77s`** on slow-3G. |
| **7. User denying microphone permission** | Overrode `navigator.mediaDevices.getUserMedia` to reject with `NotAllowedError` and clicked `"Start recording"` on Family tab | **PASS** — Displays clear non-crashing message (`"Microphone permission was denied."` / `"মাইক্রোফোন অনুমতি পাওয়া যায়নি।"`) while keeping text reminders active ([mic-denied-family-1440.png](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/screenshots/production-audit/mic-denied-family-1440.png)). |
| **8. User denying / lacking notification permission** | Clicked `"Enable browser push"` with denied/unconfigured push environment | **PASS** — Never claims `"Browser push enabled"`; clearly explains fallback to active in-app inbox & live updates. |
| **9. Family member losing previously granted access** | `মা` revokes `Rafi`'s grant mid-session while `Rafi` has Caregiver Health open | **PASS** — `Rafi`'s open screen clears `Metformin XR` live **without reload** and stays cleared after reload (`403` on `/api/caregiver/health-summary`, [revoked-sibling-health-1440.png](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/screenshots/production-audit/revoked-sibling-health-1440.png)); Insights cache invalidates via `grant_version_stamp`; revoked uploader blocked from deleting vault files. |

---

## 6. Performance & Responsive Design Measurements

### Before vs. After Phase 8 Optimization (Production Build `next start`, Identical Playwright CDP Conditions)

| Metric | Baseline (`38f6c7e`) | After Commit 1 (`01391dd`) | Final Phase 8 (Commit 2) | Total Improvement |
|---|---:|---:|---:|---|
| **Concurrent SSE `/api/realtime/stream` streams (Caregiver Overview)** | `4` streams | `1` stream | **`1` stream** | **-75% open connections** |
| **Concurrent SSE streams (Parent Today)** | `2` streams | `1` stream | **`1` stream** | **-50% open connections** |
| **Idle server DB realtime polls per open Caregiver tab** | `~4.0` q/s | `0.5` q/s | **`0.5` q/s** | **-87.5% idle DB load** |
| **Caregiver Overview initial transfer (`1440px`)** | `868 KB` | `802 KB` | **`403 KB`** | **-465 KB (-53.6%)** |
| **Caregiver Overview `domContentLoaded` / `load` (`1440px`)** | `140 ms` / `324 ms` | `120 ms` / `291 ms` | **`83 ms` / `217 ms`** | **-41% DCL / -33% load** |
| **Parent Today initial API requests on mount (`360px`)** | `4` requests | `3` requests | **`2` requests** | **-50%** (eliminated cold `/api/auth/me` + `/api/guardian/today` waterfall via SSR props) |
| **Static `public/images/*.jpg` total footprint (12 assets)** | `7,333 KB` | `7,333 KB` | **`684.5 KB`** | **-90.7%** (`med-strip-bp.jpg`: `642.5 KB` -> `34.7 KB`) |
| **Slow-3G (`500 Kbps`, `400ms` RTT) transfer size on Parent Today (`360px`)** | `~800 KB` | `800 KB` | **`454 KB`** | **-346 KB (-43.3%)** |
| **Slow-3G Parent Today `domContentLoaded` / `load` (`360px`)** | `3,520 ms` / `14,560 ms` | `3,438 ms` / `14,029 ms` | **`2,421 ms` / `8,532 ms`** | **-31% DCL / -41% load** |
| **Slow-3G time to visible due medicine button (`360px`)** | `14,563 ms` | `14,071 ms` | **`2,470 ms`** | **-11.6s (-82.4% vs Commit 1)** |
| **Slow-3G true hydrated interactive dose confirmation (`click` -> server `200`)** | `>14,563 ms` | `>14,071 ms` | **`8,766 ms`** | **-5.3s+ (-37.7%) end-to-end including 400ms RTT write** |

*What eliminated the 14.07s slow-3G bottleneck:* (1) Direct dynamic SSR (`export const instant = false`) on `src/app/parent/page.tsx` streaming `initialProfile` + `initialGuardianData` and seeding `ShongiProvider` on mount without a client `/api/auth/me` -> `/api/guardian/today` waterfall (plus `/api/auth/me?include=initial` single-RTT bootstrap for all other routes); (2) `next/dynamic(..., { ssr: false })` + post-hydration mounting for the 7 below-the-fold Today widgets and modals (`SosModal`, `DailyVoiceCheckInPanel`, `FamilyMomentsCard`, `DailyMoodCheckIn`, `FamilyGardenCard`, `DailyFunSection`, `FamilyCircleSection`, `ShongiCompanionCard`, `TodaysMemoryFrame`) so `TodayGreeting` + `YourDayTimeline` (`"খেয়েছি"` button) hydrate first; (3) removing blocking `<link rel="preload" as="font">` contention in `src/app/layout.tsx` while keeping `display: "swap"`; (4) compressing `med-strip-bp.jpg` (`642.5 KB` -> `34.7 KB`); and (5) deferring Service Worker registration until after `window.load` (`+1200ms`) and secondary `/api/today/hub` fetches by `250ms`. Medicine confirmation reliability (optimistic state, offline queue, atomic server confirmation, and Undo) remains completely unchanged.

### Responsive Matrix Verification (`320px`, `360px`, `390px`, `430px`, `768px`, `1024px`, `1440px` × EN & BN)
- **Pages tested (`11` routes/tabs × `7` widths × `2` languages = `154` combinations)**:
  - Parent: `/parent`, `/parent/medicines`, `/adda`, `/health`, `/connect`, `/profile`
  - Caregiver: `Overview`, `Health`, `Family`, `Alerts`, `Profile`
- **Horizontal overflow (`scrollWidth - clientWidth`)**: **`0px` across all 154 combinations** (`max = 0px`).
- **Design consistency**: Confirmed Shongi warm orange (`#FF5900`), peach (`#FFF1E6` / `#FFF7F1`), crisp white (`#FFFFFF`), neutral tracks (`#F4F4F4`), hairline borders (`#EAEAEA`), zero off-brand green badges/text, and intact Parent 5-tab navigation (`Today / Medicines / Adda / Health / More` -> `Family` first).

---

## 7. Independent Test Verification Summary

All required commands were executed cleanly against the final codebase:

| Command | Outcome | Notes on Test Meaningfulness |
|---|---|---|
| `npm run lint` | **PASS** (`0` errors, `0` warnings) | Strict ESLint 10 + React 19 hooks purity & set-state-in-effect rules |
| `npm run typecheck` | **PASS** (`0` errors) | Full TypeScript strict check across `src/` and `tests/` |
| `npm test` | **PASS** (**`18/18` files, `53/53` tests**) | Expanded from `15` files / `35` tests -> **`18` files / `53` tests**: Phases 1–7 run on **both SQLite and `PGlite` Postgres**, plus [health-vault-storage.test.ts](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/tests/health-vault-storage.test.ts) (`2` dual-backend private storage & 3-stage migration suites), [postgres-rls-caregiver.test.ts](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/tests/postgres-rls-caregiver.test.ts) (`5` PostgREST RLS tests including `health_vault_upload_intents`), [production-readiness-regressions.test.ts](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/tests/production-readiness-regressions.test.ts) (`4` dual-backend security/parity tests), and deterministic mocked MedEx parsing in `medicines-osudh-chokh.test.ts` |
| `npm run build` | **PASS** (`111/111` routes, `0` warnings) | Production Next.js 16.5.0 Turbopack build (`ƒ /parent` direct dynamic SSR, zero Turbopack tracing warnings) |
| `npm run test:e2e` | **PASS** (`family-care.spec.mjs`) | Real HTTP + 2-context Chromium E2E: `401`/`403` role guards, invite replay rejection, live cross-tab dose & SOS sync, offline queue flush |
| `node tests/e2e/caregiver-7phase.spec.mjs` | **PASS** | 6-account 2-household cross-role E2E, `local_helper` isolation, Bengali PDF bytes, mid-session meal revocation, Parent 5-tab regression |
| `node tests/e2e/production-audit.spec.mjs --matrix` | **PASS** (**`37/37` checks + `154` responsive checks**) | Modal focus retention, IDOR/cross-family `403`/`400` probes, parent doctor-visit share approval -> PDF delivery, Health Vault private storage upload + signed URL + immediate `403` parent cutoff + deletion, `320px` BN bottom-nav non-truncation, offline recovery, mic/push denial, `A+` large text, reduced motion, true hydrated slow-3G dose confirmation, account deletion preservation |

---

## 8. Honest Beta Readiness Assessment & Clear Separation of Remaining Prerequisites

### Verdict: **READY FOR A CONTROLLED FAMILY BETA** *(all 28 code findings resolved; hosted setup & physical-device checks below are required before onboarding real families)*

#### A. Completed & Verified in This Codebase (Commits 1 & 2)
- All **6 P0 blockers**, **8 P1 privacy/storage/functional issues** (including `P1-8` Private Health Vault Storage + safe 3-stage resumable migration), **8 P2 reliability issues**, and **6 P3 polish/maintainability items** (`P3-1` through `P3-6`) are implemented and verified locally across SQLite, embedded PostgreSQL (`PGlite`), and live headless Chromium E2E suites.
- Parent Today slow-3G usability improved from `14,071 ms` (`800 KB`) to **`2,470 ms` visible / `8,766 ms` true hydrated server-confirmed dose tap (`454 KB`)**.
- Hosted environment documentation ([`.env.example`](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/.env.example) and [`docs/HOSTED_DEPLOYMENT_RUNBOOK.md`](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/HOSTED_DEPLOYMENT_RUNBOOK.md)) and operator CLI ([`scripts/migrate-health-vault-storage.mjs`](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/scripts/migrate-health-vault-storage.mjs)) are prepared without modifying production infrastructure or exposing secrets.

#### B. Hosted Environment Configuration Required Before Beta Traffic *(Not Executed Locally)*
Follow [`docs/HOSTED_DEPLOYMENT_RUNBOOK.md`](file:///c:/Users/abdul/Documents/New%20folder/Shongi-2/docs/HOSTED_DEPLOYMENT_RUNBOOK.md) step by step on the target staging/beta project:
1. **Apply Ordered Supabase SQL Migrations**: Apply migrations `20261216000100` through `20261217000500` in order and run the post-migration SQL verification queries (`health-vault` bucket `public = false`, RLS enabled on all public tables, zero public policies on `health_vault_upload_intents`).
2. **Verify Hosted Private Supabase Storage & Migrate Legacy Rows (If Any)**: Confirm `SUPABASE_SERVICE_ROLE_KEY` and `SHONGI_VAULT_BUCKET=health-vault` are set server-only, test one upload/preview/revoke/delete on staging, and if legacy inline vault attachments exist, run the 3-stage CLI (`--migrate` -> `--verify` -> `--purge-legacy`).
3. **Configure `CRON_SECRET` & External Scheduler**: Set `CRON_SECRET` on Vercel and configure Supabase `pg_cron` + `pg_net` (or Vercel Pro `vercel.json`) to invoke `GET /api/cron/check-overdue` every 10 minutes with `Authorization: Bearer <CRON_SECRET>`.
4. **Configure Web Push VAPID Keys & Feature Flags**: Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`, and confirm `NEXT_PUBLIC_SHONGI_BILLING_PREVIEW=false`.

#### C. Physical-Device & Human Verification Required Before Inviting Real Families *(Cannot Be Verified in Local Headless Chromium)*
1. **Real Mobile Web Push Delivery**: Verify lock-screen Web Push delivery (confirming zero leaked health text and accurate deep-linking) on at least one physical **Android Chrome** handset and one physical **iOS Safari (16.4+) Home-Screen PWA**.
2. **Real Low-End Android & Cellular 3G Handset Check**: Confirm smooth touch scrolling, camera/file-picker uploads for Health Vault & Osudh Chokh, microphone permissions for AponKontho, and real cellular latency on a budget Android phone.
3. **Live Cross-Phone Family Sync Smoke Test**: Confirm real-time dose confirmation, SOS responder claim, and instant consent revocation across two separate physical phones connected to the hosted Supabase project.
4. **Moderated Older-Adult Usability Sessions**: Complete the 20-minute moderated usability script in `docs/CAREGIVER_IMPLEMENTATION.md` with 3–5 real older Bengali-speaking parents and their adult children before expanding beyond the initial beta cohort.
