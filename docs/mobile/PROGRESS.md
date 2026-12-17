# Shongi Mobile App — Milestone Progress & Verification Log

Updated: 2026-12-17

---

## Standalone Android Preview APK Deliverable

- **Artifact Path**: `apps/mobile/artifacts/shongi-preview-v0.1.0.apk` (gitignored binary artifact ready for local phone testing)
- **Package ID**: `com.shongi.app.preview` (`EXPO_PUBLIC_SHONGI_ENV=staging`)
- **Version**: `0.1.0` (`versionCode: 1`, `minSdkVersion: 24`, `targetSdkVersion: 35`, `compileSdkVersion: 35`)
- **Size**: `77,708,544 bytes` (`74.11 MB`)
- **SHA-256**: `2ED0A666E3B3C28BDA87B07E7920C46D7263D0149EF41C7052E85E042DE2083A`
- **Verified APK Internals (Zip Inspection)**:
  - `AndroidManifest.xml`: Present
  - Standalone Hermes JS Bundle (`assets/index.android.bundle`): Present (no Metro dev server required at runtime)
  - Embedded Bengali Font (`NotoSansBengali-Regular.ttf`): Present
  - DEX Files: `3` (`classes.dex` .. `classes3.dex`)
  - Native ABIs: `arm64-v8a`, `armeabi-v7a`, `x86_64`

---

## Milestone Execution Summary

| Milestone | Scope | Status | Verification Evidence |
|---|---|---|---|
| **Step 0 / Foundation** | Workspace isolation (`tsconfig.json`, `eslint.config.mjs`, `.gitignore`), `packages/shared/` pure-TS contracts | **DONE** | `tests/mobile-shared-contracts.test.ts` PASS (`3/3`) |
| **Backend Mobile Auth & Push** | `Authorization: Bearer` auth & atomic refresh rotation, `20261217000600_mobile_push_devices.sql` + RLS, `/api/push/mobile-register`, lock-screen privacy scrubbing, cross-account takeover cleanup | **DONE** | `tests/mobile-auth-and-push.test.ts` PASS across SQLite & Postgres (PGlite + RLS verified `relrowsecurity=true`, 0 public PostgREST policies) |
| **M1 — End-to-End First Proof** | Expo SDK 54 scaffold (`apps/mobile/`), Parent Today (`ওষুধ খেয়েছি` / Undo / repeat-tap lock / idempotencyKey), Caregiver Overview (read-only meds, dual clocks, separate Check-in vs Synced), encrypted SQLite cache & offline queue | **DONE** | `apps/mobile/__tests__/m1-journey.test.tsx` PASS (`3/3`) + Live Mobile+Chromium Web proof (`node scripts/verify-m1-cross-platform.mjs` -> `M1_CROSS_PLATFORM_PROOF=PASS`) |
| **M2 — Accounts, Invites & Profiles** | Role welcome, explicit dev/preview Server URL switcher + `/api/health` tester, sign-up/verify/recover/onboarding, bidirectional invites + wrong-role guard, Parent More (Family 1st), consent toggles & revoke, Caregiver Profile export & safe deletion | **DONE** | `apps/mobile/__tests__/m2-onboarding-invites.test.tsx` PASS (`5/5`) |
| **M3 — Medicines, Osudh Chokh, Health, Bazar & SOS** | 5-tab Medicines Hub, Osudh Chokh native camera/gallery/PDF + non-blocking review gate + default `08:30` + MedEx lookup, Health meals & blood sugar (offline queue), Recipes, Bazar health guard, intentional SOS (Test Mode, GPS, BPM, offline `tel:999` never queued) | **DONE** | `apps/mobile/__tests__/m3-medicines-health-sos.test.tsx` PASS (`3/3`) |
| **M4 — Caregiver Suite, Private Vault & PDFs** | Private Health Vault (`upload-intent` -> XHR binary `PUT` with progress/cancel/retry, signed URLs, parent Make Private), authenticated Bengali Doctor-Visit PDF (`POST` + `expo-sharing`), shared sibling tasks (`accept`/`complete`), celebrations, private multi-currency expenses + CSV, Alerts presets & quiet hours (`emergencyBypassQuiet: true`), Shongi Insights | **DONE** | `apps/mobile/__tests__/m4-caregiver-vault-insights.test.tsx` PASS (`3/3`) + Live M7 9-scenario matrix (`32,211`-byte Bengali PDF + Vault binary upload & 403 revocation verified) |
| **M5 — Adda Living Veranda, Games & Voice** | Living Veranda SVG + Simple View toggle, AI Companion (Tuni), Family Ludo, 9 nostalgic Bengali Courtyard games, Leisure stories, Memories & Family Letters, `VoiceRecorderCard` (`expo-av` cleanup + mic-denied text fallback), Today lazy Family Moments/Mood/Garden | **DONE** | `apps/mobile/__tests__/m5-adda-voice-games.test.tsx` PASS (`2/2`) + Live M7 matrix Scenario 1 |
| **M6 — Native Push & Local Medicine Alarms** | Android `shongi-sos-urgent` (`MAX`) & `shongi-routine` channels, `/api/push/mobile-register`, notification tap deep links (`sanitizeShongiDeepLink`), privacy-safe on-device local daily medicine alarms reconciled on confirm/skip/snooze/logout | **DONE** | `apps/mobile/__tests__/m6-sync-notifications-offline.test.tsx` PASS (`2/2`) |
| **M7 — Regressions, Matrix, Preview APK & Docs** | Full mobile `typecheck`/`lint`/`test`, live 9-scenario multi-account cross-platform matrix, full existing website regression checks, standalone Android Preview APK build & inspection, `SETUP.md`, `RELEASE_CHECKLIST.md`, `PARITY.md`, `PROGRESS.md` | **DONE** | `6/6` Mobile Jest suites (`18/18`), `20/20` Web/Backend Vitest suites (`58/58`), `next build` (113 routes), `npm run test:e2e` (`ALL_E2E_FLOWS_AND_SCREENSHOTS_PASSED`), `caregiver-7phase.spec.mjs` (`ALL 7-PHASE CROSS-ROLE E2E & VISUAL SCREENSHOT CHECKS PASSED!`), `M7_9_SCENARIO_MATRIX=PASS`, Standalone APK built & verified |

---

## M1 Live Cross-Platform Proof Details (`scripts/verify-m1-cross-platform.mjs`)

- **Database**: Isolated temporary SQLite database (`SHONGI_DISABLE_EXTERNAL_PUSH=true`).
- **Parent Mobile Confirm**:
  - `occurrenceId`: `fc553790-4bba-4b14-baa2-7fe4cc261f42` (`Napa Extra`, `500mg`, `08:00`)
  - `confirmedAtUtc`: `2026-12-17T08:03:11.816Z`
  - Caregiver Web (real headless Chromium signed in via `/auth?mode=login`) verified confirmed display immediately.
- **Cold Restart + Dropped-Response Idempotent Retry**:
  - `GET /api/auth/me?include=initial` (Bearer auth) returned `status: "taken"`.
  - Replaying `POST /api/guardian/doses/:id/action` with identical `idempotencyKey` produced **0 duplicates**.
- **Parent Mobile Undo -> Caregiver Web Corrected**:
  - `correctionId`: `8d3c71b6-3a3e-4667-a861-635f630c5097`, `correctionsCount: 1`, Caregiver saw reverted `scheduled` state.
- **Reverse Direction (Parent Web -> Caregiver Mobile)**:
  - Parent confirmed dose via Web browser session; Caregiver Mobile Bearer SSE stream (`/api/realtime/stream` with `Authorization: Bearer`) received live update (`sseTransportReceivedEvent: true`, `finalConfirmedAtUtc: 2026-12-17T08:03:18.990Z`).

---

## Honest Platform Verification Status

| Surface | Verification Level Achieved | What Remains Outside This Windows Machine |
|---|---|---|
| **Shared Contracts & Backend APIs** | Verified live on SQLite + Postgres (PGlite + RLS) + real Next.js server | Applying `20261217000600_mobile_push_devices.sql` to hosted Supabase (user-controlled) |
| **Mobile TypeScript, Logic, UI & Offline Flows** | Verified via `tsc --noEmit`, `eslint .`, `6/6` Jest/RNTL suites (`18/18` tests), and live Mobile+Web E2E scripts | — |
| **Android Standalone Preview APK** | Compiled, bundled with Hermes + `NotoSansBengali-Regular.ttf`, signed for preview install, and verified via ZIP/SHA-256 inspection (`74.11 MB`) | Physical Android phone install & live hardware test (`adb devices` returned 0 connected devices and 0 local AVD images installed) |
| **iOS Native App** | Complete Expo Router + iOS permission descriptions (`app.config.ts`) + iOS-safe APIs & Safe Area handling authored and typechecked | Requires macOS + Xcode + Apple Developer signing (or EAS Build cloud) and physical iPhone / TestFlight testing |
