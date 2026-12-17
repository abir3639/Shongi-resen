# Shongi Mobile App — Milestone Progress & Verification Log

Updated: 2026-12-17

---

## Standalone Production Android APK Deliverable

- **Artifact Path**: `apps/mobile/artifacts/shongi-v0.1.0.apk` (standalone release APK tracked directly on GitHub for one-click Android testing)
- **App Name**: `Shongi`
- **Package ID**: `com.shongi.app` (`EXPO_PUBLIC_SHONGI_ENV=production`)
- **Connected Backend & Database**: `https://shongi-resen.vercel.app` (Supabase Auth + PostgreSQL, all 18 verified module groups / 51 tables live via `GET /api/health` -> `allTablesReady: true`)
- **Version**: `0.1.0` (`versionCode: 1`, `minSdkVersion: 24`, `targetSdkVersion: 35`, `compileSdkVersion: 35`)
- **Size**: `77,930,816 bytes` (`74.32 MB`)
- **SHA-256**: `322F2D7851020631789502C427F287A488B17EEBCA6B5FC4827F80C8F74114BA`
- **Verified APK Internals (`aapt2 dump badging`, `xmltree` & Zip Inspection)**:
  - `package: name='com.shongi.app'`, `application-label:'Shongi'`, `usesCleartextTraffic="false"`, `windowSoftInputMode="adjustResize"`, `android.intent.action.DIAL` present under `<queries>`
  - Standalone Hermes JS Bundle (`assets/index.android.bundle`, `2,790,836 bytes`): Verified contains `https://shongi-resen.vercel.app` with zero local QA URLs (`10.0.2.2:3105`)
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
| **M8 — Native Opening Animation, Kivo Welcome Page & Production Live DB Connection** | Native `react-native-svg` Cyera 8-beat purple opening sequence (`MobileCyeraOpeningStage` + 3D rotating cel-shaded Care Pod + diagonal wipe + replayable story), full Kivo-inspired native Welcome page (`MobileKivoWelcomeOverview`), shared `packages/shared/opening-copy.ts`, full 51-table Postgres bootstrap + RLS (`ensurePgBootstrap`) & web-account profile auto-healing in `loginLocal`, production `Shongi` APK (`com.shongi.app`, `shongi-v0.1.0.apk`) locked to `https://shongi-resen.vercel.app` | **DONE** | `7/7` Mobile Jest suites (`24/24`), Backend SQLite + Postgres PGlite tests PASS, mobile & root `typecheck` & `lint` PASS, live hosted `GET /api/health` verified `allTablesReady: true` (`18/18` module tables) + `POST /api/auth/login` live (`1.49s`), production APK `shongi-v0.1.0.apk` built & verified (`74.19 MB`, `com.shongi.app`) |
| **M9 — Mobile Repairs & Real Android 35 Emulator Verification** | App-wide single-owner IME keyboard visibility & `BottomSheetModal` Back-dismissal, Parent Today restoration matching mobile-web `/parent` (Greeting/Weather, conditional Priority Dose, unified `Your day` + Undo, Family Moments, Mood, Family Circle, Garden, Companion, Daily Fun, Today's Memory), real camera/gallery photo uploads & full-screen display in Memories (`স্মৃতির অ্যালবাম`) and Family Letters (`আজকের চিঠি`) with Caregiver two-way parity, playable 15×15 SVG Family Ludo board (`packages/shared/ludo-board.ts` + live multiplayer sync), Android 15 Fabric Bengali text clipping fix | **DONE** | `8/8` Mobile Jest suites (`31/31`), `20/20` Web/Backend Vitest suites (`58/58`), `tsc --noEmit` & `eslint` 0 errors, isolated 3rd-account HTTP 403 privacy test PASS, 4 mobile-web reference PNGs + 19 real Android 35 emulator PNGs (`360dp`/`411dp`, live Gboard IME, cold restart) in `docs/mobile/evidence/` + `docs/mobile/MOBILE_REPAIR_QA.md`, fresh production APK (`74.32 MB`) verified |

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
| **Mobile TypeScript, Logic, UI & Offline Flows** | Verified via `tsc --noEmit`, `eslint .`, `8/8` Jest/RNTL suites (`31/31` tests), and live Mobile+Web E2E scripts | — |
| **Android Standalone Production APK** | Compiled as `Shongi` (`com.shongi.app`, `EXPO_PUBLIC_SHONGI_ENV=production`), bundled with Hermes + live `https://shongi-resen.vercel.app`, verified on real Android 35 emulator (`360dp`/`411dp`, live Gboard IME, 19 screenshots in `docs/mobile/evidence/`), and verified via `aapt2 dump badging`, `xmltree` (`usesCleartextTraffic=false`), & ZIP/SHA-256 inspection (`74.32 MB`) | Physical Android phone install & live hardware camera/OEM-keyboard test (see `docs/mobile/MOBILE_REPAIR_QA.md`) |
| **iOS Native App** | Complete Expo Router + iOS permission descriptions (`app.config.ts`) + iOS-safe APIs & Safe Area handling authored and typechecked | Requires macOS + Xcode + Apple Developer signing (or EAS Build cloud) and physical iPhone / TestFlight testing |
