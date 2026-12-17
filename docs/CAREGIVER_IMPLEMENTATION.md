# Shongi Caregiver Experience — Implementation & Verification Log

Persistent tracking document for the 7-phase Caregiver experience upgrade. Preserves existing Shongi visual identity (`#FF5900` orange, `#FFFFFF` canvas, `#191919` ink, `#626262` secondary, `#F4F4F4` tracks) and all Parent flows.

## Architecture & Migration Decisions

- **Additive Migration Order** (all non-destructive, safe defaults, indexed, RLS-protected):
  1. `20261216000100_core_family_care_schema.sql` *(existing)*
  2. `20261216000200_rls_and_atomic_rpcs.sql` *(existing)*
  3. `20261216000300_realtime_and_schedulers.sql` *(existing)*
  4. `20261216000400_today_experience_schema.sql` *(existing)*
  5. `20261216000500_medicines_osudh_chokh_schema.sql` *(existing)*
  6. `20261217000100_living_veranda_adda_schema.sql` *(existing)*
  7. `20261217000200_caregiver_experience_p1_p3_schema.sql` *(Phase 1–3 additive tables & profile columns)*
  8. `20261217000300_caregiver_experience_p4_p7_schema.sql` *(Phase 4–7 additive tables: appointments/vault/expenses/time-capsule/insights/analytics/entitlements)*
- **Dual Backend Parity**: Every additive column and table is mirrored identically in `src/lib/server/sqlite-db.ts` (local/test SQLite) and `src/lib/server/db.ts` + `supabase/migrations/*.sql` (hosted Postgres + RLS).
- **Rollback Guidance**: Each new migration is strictly additive; rollback drops only the newly added tables and nullable/defaulted columns listed in the bottom rollback comment block of each `.sql` file without touching existing `profiles`, `family_pools`, `pool_memberships`, `guardian_sharing_grants`, `medications`, `dose_occurrences`, `sos_incidents`, or `family_memories` rows.

## Phase-by-Phase Requirement Audit

| Phase | Area | Existing Implementation | Gap Identified | Work Completed | Test Evidence | Status / Unresolved Dependencies |
|---|---|---|---|---|---|---|
| **Baseline** | Visual & Automated Baseline | `tsc`, `eslint`, Vitest (`25/25`), Playwright (`6/6` suites) | Need baseline screenshots of Caregiver Overview, Profile & Parent at `360px` & `1440px` | Captured baseline screenshots (`docs/screenshots/caregiver-baseline/*.png`) & verified baseline Vitest (`25/25`) | `docs/screenshots/caregiver-baseline/` | Verified |
| **Phase 1** | Profile Header, Edit Profile & Avatar | Basic `CaregiverProfileTab` (mint badge `#EDF9F1` bug) | Missing avatar upload/remove, location, verified badges, My Parents per-link relationship & nickname (`মীম`) + preview, unlink confirm, 8 grouped settings, availability/backup, scoped export, reauth deletion | Added Migration #1 (`20261217000200`) + SQLite/Postgres mirror, `caregiver-profile-service.ts`, 5 `/api/caregiver/*` routes, `CaregiverProfileView.tsx` (warm orange-peach badge, optimistic rollback retaining edits, 7 visible grouped settings + gated #8, multi-household support), parent-facing nickname in nudges, fixed unverified phone status on onboarding (`auth.ts`) | `tsc` 0 errors, `eslint` 0 errors, Vitest `15/15` (`35/35`, SQLite + real PGlite Postgres), Playwright `caregiver-7phase.spec.mjs`, `docs/screenshots/caregiver-final/profile-*.png` | Verified |
| **Phase 1** | 5-Tab Caregiver Navigation & First Use | Tabs were `Overview / Activity / Alerts / Family / Profile` | Reorder to `Overview / Health / Family / Alerts / Profile`; embed full Activity inside Overview, preserve `/caregiver?tab=activity` & `?parent=`; setup checklist + post-link first greeting | Updated `i18n.ts`, `CaregiverShell.tsx`, `src/app/caregiver/page.tsx` (`router.push` history + legacy `?tab=activity` mapping), `CaregiverFirstUseCard.tsx`, `CaregiverHealthTab.tsx`, `CaregiverDashboard.tsx` | `tsc`, `eslint`, Vitest `27/27` | Verified |
| **Phase 2** | Overview Status Precedence & Dual Timezones | `CaregiverDashboard` with All/individual switcher, 7-day table, nudges | Need explicit separate Last Check-in vs Last Synced, deterministic status precedence engine (SOS > overdue > awaiting > skipped > future > revoked > sync error), London/Dhaka midnight handling, helpful add-phone path | Implemented `src/lib/caregiver-status.ts` (8-tier deterministic status engine, midnight-crossing London/Dhaka formatter, prioritized next action) & upgraded Overview cards with separate Last Check-in vs Last Synced + Call/Add-Phone/Voice/Reminder/View Day | `tsc` 0 errors, Vitest `tests/caregiver-phase2.test.ts` passed (`29/29`) | Verified |
| **Phase 2** | Per-Parent Notification Matrix, Availability & SOS Coordination | Simple `routineMode` + quiet hours toggle; basic SOS `responding/arrived/called` + `resolve` | Need Essential/Balanced/Detailed/Custom presets + editable event matrix, caregiver-TZ quiet hours & overnight DST support, safe self-test; SOS atomic responder acceptance, contact attempts, confirmed contact, local help requested, handover, simultaneous SOS | Upgraded `push.ts`, `/api/notifications/preferences`, `/api/notifications/self-test`, stale overdue cancellation on late confirm (`care-service.ts`), atomic `coordinateSosIncident` + `/api/sos/[id]/coordinate`, `CaregiverAlertsView.tsx`, `CaregiverSosPanel.tsx` | `tsc`, Vitest `tests/caregiver-phase2.test.ts` (simultaneous SOS, competing responder 409 conflict, handover, quiet hours, late confirm cancellation, self-test) | Verified |
| **Phase 3** | Family Circle Role Templates, Shared Tasks, Coverage & Good Time to Call | `FamilyInviteCard` + per-category `guardian_sharing_grants` | Need per-parent role templates previewed pre-accept; shared task list & calendar with atomic claim/accept/decline/reschedule/complete/reopen; planned travel coverage with expiry; family-only coordination notes; "Good time to call" overlap calculator | Implemented `caregiver-family-service.ts`, 5 API routes (`/api/caregiver/tasks`, `/tasks/[id]`, `/coverage`, `/notes`, `/call-window`), and `CaregiverFamilyView.tsx` (6 role templates guide, atomic task claim, strict `local_helper` isolation, auto-expiring travel coverage, pre-join note isolation, shared call-window overlap) | `tsc` 0 errors, Vitest `tests/caregiver-phase3.test.ts` passed (`30/30`) | Verified |
| **Phase 4** | Health Tab, Appointments, Doctor Visit PDF, Private Vault & Stock Ledger | `CaregiverMedicinesSection` + `CaregiverDashboard` meals/7-day | Consolidate under dedicated `Health` tab for 1 selected parent; add synchronized Appointments + linked tasks; "Prepare for doctor visit" printable + embedded Bengali-font PDF export + expiring revocable share link; Private Health Vault; stock ledger reconciliation | Added Migration #2 (`20261217000300` + SQLite mirror), `caregiver-health-service.ts`, `doctor-visit-pdf.ts` (real embedded `NotoSansBengali-Regular.ttf` / Kalpurush PDFKit multi-page generator), 7 `/api/caregiver/*` Health/Vault/PDF routes, and upgraded `CaregiverHealthTab.tsx` | `tsc` 0 errors, Vitest `tests/caregiver-phase4.test.ts` passed (`31/31`), real exported 2-page Bengali PDF visually inspected (`docs/screenshots/doctor-visit-bn-sample.pdf`) | Verified |
| **Phase 5** | Family Connection, Voice Reminders, Time Capsule & Expense Ledger | `FamilyMomentsCard`, `CaregiverFamilyConnectionSection`, `CaregiverMedicinesSection` | Surface 1 prioritized connection prompt on Overview + complete tools in Family; "Thinking of you" with Bengali/English replies & idempotent retries; Voice reminder record/preview/retake/share (no autoplay); Celebrations/Eid with cancel before send; Private Family Expense Ledger (BDT minor units, multi-currency, reimbursements, CSV, independent financial permission) | Implemented `caregiver-expenses-service.ts`, 4 API routes (`/api/caregiver/thinking-of-you`, `/celebrations`, `/expenses`, `/expenses/csv`), `CaregiverExpensesAndConnectionPanel.tsx`, and decluttered Overview to 1 warm Family Moments prompt | `tsc` 0 errors, Vitest `tests/caregiver-phase5.test.ts` passed (`32/32`) | Verified |
| **Phase 6** | Shongi Insights AI Assistant, Offline Queue & Local Usability | `/api/companion`, `pendingWrites` | Deterministic daily + 7-day summary; read-only scoped bilingual/Banglish Caregiver Insights (permission-invalidated cache, AI-off fallback); account-scoped idempotent offline queue + sign-out clear; opt-in Bengali calendar & Ramadan non-medical preferences; safe WhatsApp share preview | Implemented `caregiver-insights-service.ts`, `/api/caregiver/insights`, `bengali-calendar.ts`, `caregiver-offline-queue.ts` (wired into `signOutReal` in `store.tsx`), and `CaregiverInsightsPanel.tsx` | `tsc` 0 errors, Vitest `tests/caregiver-phase6.test.ts` passed (`34/34`) | Verified |
| **Phase 7** | Commercial Readiness (Disabled Flag), Consented Analytics & Usability Script | None yet | Configurable Free / Family Plus / Family Premium (`৳0 / ৳249 / ৳499`) behind disabled-by-default `NEXT_PUBLIC_SHONGI_BILLING_PREVIEW`; privacy-safe consented analytics adapter; usability test script | Implemented `caregiver-plans.ts` (disabled by default, checkout hidden, free core guaranteed), `consented-analytics.ts` + `/api/caregiver/analytics` (strict allowlist + PII/health sanitizer), gated preview modal in `CaregiverProfileView.tsx`, updated `.env.example`, documented usability script below | `tsc` 0 errors, Vitest `tests/caregiver-phase7.test.ts` passed (`35/35`) | Verified (Billing Preview deliberately disabled by default) |

## Parent & Caregiver Usability Test Script (Phase 7)

> **Important distinction**: Automated Vitest and Playwright results verify technical behavior, permissions, state transitions, and layout responsiveness; they do **not** replace human usability testing with real parents and adult children. Record actual human participant observations separately below when conducting moderated sessions.

### Session Setup (20–25 minutes, moderated with synthetic test accounts)
- **Participants**: 1 older adult parent (Guardian, Bengali preferred) on a 360px phone + 1 adult child (Caregiver, English or Bengali) on a phone or laptop in a different timezone.
- **Ground Rules**: Do not coach taps; ask participants to think aloud; observe hesitation, misreads, or anxiety triggers.

### Core Tasks & Success Criteria
1. **Link Accounts Without Coaching**:
   - *Caregiver*: Create or join a Family Pool and send an invite code/link to the parent.
   - *Parent*: Open the invite, accept it, and approve Medicines + Meals while leaving Games unshared.
   - *Measure*: Completed without facilitator intervention? Time taken? Did the parent understand what they chose to share?
2. **Understand an Unknown / Unconfirmed Status Without Panic**:
   - *Caregiver*: View Overview when dinner has no entry yet (`“Dinner hasn’t been confirmed yet.”` / `“রাতের খাবারের তথ্য এখনো পাওয়া যায়নি।”`) and when Last Synced differs from Last Check-in.
   - *Measure*: Does the caregiver correctly distinguish "no record yet" from "parent skipped dinner" or "medical emergency"?
3. **Ask a Sibling for Help & Coordinate**:
   - *Caregiver*: Create a Thursday doctor appointment task in `Family` and check how a sibling accepting it appears.
   - *Measure*: Can the caregiver tell immediately who accepted the visit and whether their parent sees family-only coordination notes?
4. **Change a Permission Mid-Session**:
   - *Parent*: Revoke meal sharing from Family / Consent settings.
   - *Caregiver*: Refresh Overview, Health, and Shongi Insights.
   - *Measure*: Can the parent revoke sharing in under 30 seconds, and does the caregiver understand why meal records now show "Sharing paused" rather than "No meals eaten"?

### Human Feedback Log
- *Status*: Pending real participant sessions (not yet executed; automated E2E results are tracked separately below).

## Final Automated Release Verification (2026-12-17)

- `npm run lint` (`eslint`): **PASS** (0 errors, 0 warnings)
- `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors)
- `npm test` (`vitest run`): **PASS** (15/15 files, 35/35 tests across SQLite & PGlite PostgreSQL + RLS)
- `npm run build` (`next build` Next.js 16.5.0 Turbopack): **PASS** (0 errors, 0 warnings, 109/109 routes)
- `npm run test:e2e` (`tests/e2e/family-care.spec.mjs`): **PASS** (`ALL_E2E_FLOWS_AND_SCREENSHOTS_PASSED`)
- `node tests/e2e/caregiver-7phase.spec.mjs`: **PASS** (`ALL 7-PHASE CROSS-ROLE E2E & VISUAL SCREENSHOT CHECKS PASSED!`)
- Visual screenshot set: `docs/screenshots/caregiver-final/` (21 screenshots across `360px` & `1440px` EN & BN, plus `320px`, `768px`, and `720px` 200%-zoom overflow checks and Parent Today regression check)
- Real Bengali PDF output: `docs/screenshots/doctor-visit-bn-sample.pdf` (2-page embedded `NotoSansBengali-Regular.ttf` / Kalpurush PDF visually verified)
