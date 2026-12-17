# Shongi 2 (সঙ্গী) • Family Care Companion (Web + Native Android/iOS)

A bilingual (**English & বাংলা**) family care ecosystem built with **Next.js 16 (App Router)**, **React 19**, **Expo SDK 54 / React Native**, **TypeScript**, **Tailwind CSS v4**, and **Supabase / PostgreSQL**. Shongi connects elderly Bangladeshi parents (**Guardian**) with their children (**Caregiver**) across web and mobile using one shared backend, authentication system, and real-time sync layer.

> **Live Web App**: [https://shongi-resen.vercel.app](https://shongi-resen.vercel.app)  
> **Download Native Android App (`v0.1.0`)**: [**Download `shongi-v0.1.0.apk`**](https://github.com/abir3639/Shongi-resen/raw/main/apps/mobile/artifacts/shongi-v0.1.0.apk) (`74.32 MB` · `com.shongi.app` · Android 7.0+ / Target SDK 35 · Connects directly to live `https://shongi-resen.vercel.app`)

---

## Native Mobile App (`apps/mobile/`)

| Screen | Visual Preview (Android 15 Emulator) | Highlights |
|---|---|---|
| **Parent Today (`আজ`)** | ![Parent Today](docs/mobile/evidence/android-360-today-due-bn.png) | Warm atmospheric greeting & weather, conditional priority medicine card, Family Moments, Living Family Garden, AI Companion |
| **Memories (`স্মৃতির অ্যালবাম`)** | ![Photo Memories](docs/mobile/evidence/android-360-memories-photos-bn.png) | Camera & gallery photo uploads, default-private audience with family sharing toggle, optional voice story, full-screen viewer |
| **Family Letters (`আজকের চিঠি`)** | ![Family Letters](docs/mobile/evidence/android-360-letter-photo-detail-bn.png) | Two-way Parent ↔ Caregiver photo & voice letters with read receipts and threaded replies |
| **Family Ludo (`পারিবারিক লুডু`)** | ![Family Ludo](docs/mobile/evidence/android-360-ludo-board-after-roll-bn.png) | Full 15×15 interactive SVG Ludo board with Computer, Local Pass-and-Play, and live Family multiplayer sync |
| **Keyboard-Aware Sheets** | ![Keyboard Sheet](docs/mobile/evidence/android-360-keyboard-bottom-sheet.png) | App-wide IME lift, auto-hidden tab bar while typing, Back dismisses keyboard first |

### Quick Install on Android
1. Download [**`shongi-v0.1.0.apk`**](https://github.com/abir3639/Shongi-resen/raw/main/apps/mobile/artifacts/shongi-v0.1.0.apk) (or locate it in [`apps/mobile/artifacts/shongi-v0.1.0.apk`](apps/mobile/artifacts/shongi-v0.1.0.apk)).
2. Tap the APK on your Android device (allow *Install unknown apps* if prompted), or install via ADB:
   ```bash
   adb install -r apps/mobile/artifacts/shongi-v0.1.0.apk
   ```
3. Sign in with any existing Shongi web account (`https://shongi-resen.vercel.app`) or create a new Parent / Caregiver account.
4. **SHA-256**: `322F2D7851020631789502C427F287A488B17EEBCA6B5FC4827F80C8F74114BA`

### Mobile Documentation
- [Mobile Setup & Build Guide](docs/mobile/SETUP.md)
- [Mobile Repair QA & Verification Report (19 Android 35 + 4 Web Proofs)](docs/mobile/MOBILE_REPAIR_QA.md)
- [Web ↔ Mobile Parity Matrix](docs/mobile/PARITY.md)
- [Milestone Progress Log](docs/mobile/PROGRESS.md)
- [Release Checklist](docs/mobile/RELEASE_CHECKLIST.md)

---

## Repository Structure

```text
├── src/                  # Next.js 16 App Router Web PWA + shared REST/SSE API routes
├── apps/mobile/          # Native Expo React Native mobile app (Android & iOS)
│   └── artifacts/        # Standalone production Android APK (shongi-v0.1.0.apk)
├── packages/shared/      # Pure TypeScript contracts, bilingual i18n, Daily Fun & Ludo rules
├── supabase/migrations/  # PostgreSQL schema, Row Level Security (RLS), RPCs & realtime rules
├── tests/                # Vitest backend/RLS/contract suites & Playwright E2E tests
└── docs/                 # Production audit, mobile QA evidence & screenshots
```

---

## Two Role-Separated Experiences

- **Guardian (`/parent` & Mobile Parent Tabs)** — Calm, dignified daily companion for mothers and fathers: warm peach greeting & weather, conditional priority medicine action (`I took it`, `Remind me later`, `Skip`, `Undo`), Family Moments, chronological day plan, *Read my day aloud* summary, Living Veranda (`আড্ডা`) with AI Companion, Photo Memories, Family Letters, 15×15 Family Ludo & nostalgic Courtyard games, OshudhChokh AI prescription scanner, Health meals & blood sugar tracking, Shongi Bazar, and per-Guardian category sharing controls (`/connect`).
- **Caregiver (`/caregiver` & Mobile Caregiver Tabs)** — Coordination workspace for adult children: All/Parent switcher, parent local-time & abroad timezone difference labels, read-only medicine schedules with correction history, honest 7-day summaries, private Health Vault, Bengali doctor-visit PDF reports, shared sibling tasks, two-way Family Letters & Ludo, gentle preset nudges, and prioritized multi-parent SOS handling.

---

## Core Architecture & Security Guarantees

1. **Server-Derived Role Authorization**
   - Authentication stores role (`guardian` | `caregiver`) server-side in `profiles` and verifies sessions cleanly via `src/proxy.ts` and API handlers (`requireServerSession()`). Local switches never grant cross-role privileges.
   - `/` acts as a role-aware entry routing unauthenticated visitors to `/welcome` and authenticated users to `/onboarding`, `/parent`, or `/caregiver` while preserving `?invite=` or `?code=` tokens across signup/login.
2. **Bidirectional Family Pool Invitations & Per-Guardian Consent (`/connect`, `/invite/[token]`, `/join`)**
   - Supports **Parent → Child** and **Child → Parent** invitations via deep links, QR codes, and 8-character manual codes.
   - Cryptographically random single-use expiring tokens and codes are stored strictly as SHA-256 hashes, rate-limited, and redeemed atomically.
   - Unbound links require explicit inviter confirmation before pool membership activates.
   - Membership in a Family Pool is separate from health-record visibility: each Guardian explicitly approves each Caregiver and toggles per-category sharing (`medicines`, `meals`, `games`, `check_ins`, `emergency`). Revocation terminates live updates, clears affected UI state, and hides parent notifications immediately.
   - Caregivers **cannot** mark a parent's medication as taken (enforced in Postgres RLS, Node API services, and Caregiver UI).
3. **Real-Time Sync & Offline Resilience**
   - New accounts start clean with **zero fictional parents, medications, or vitals** (`mock-data.ts` is never loaded into authenticated accounts).
   - Scheduled medications generate per-day `dose_occurrences` in the Guardian's IANA timezone (default `Asia/Dhaka`), storing UTC timestamps alongside confirmation source and correction history (`dose_corrections`).
   - Supports SSE live updates (`/api/realtime/stream`), idempotent double-tap guards, and offline write queueing that flushes automatically when connectivity returns.
   - Public app assets only are cached by `public/sw.js`; authenticated health endpoints emit `Cache-Control: private, no-store`, and lock-screen Web Push payloads omit private health details.
4. **Trustworthy Emergency SOS (`src/features/sos/SosModal.tsx`, `src/lib/server/sos-service.ts`)**
   - Opening the SOS modal never creates an incident. Direct call links (`999` National Emergency and trusted family numbers) remain prominent even offline.
   - Triggering SOS creates a single server incident immediately without blocking on GPS, heart rate, or recipient counts, and distinguishes `active`, `cancelled` (accidental alert), `resolved`, and `Test Mode` (strictly isolated from real family members).
   - **Location**: Zero hard-coded fallback coordinates. Live coordinates (`watchPosition`) are collected only in foreground secure contexts (`HTTPS` or `localhost`) with explicit user consent, labeled cleanly alongside `expires_at_utc` (`24h` retention) and any saved home address, and stop immediately on cancel/resolve/revocation.
   - **Heart Rate**: Supports real paired Bluetooth GATT Heart Rate Service (`0x180D` / `0x2A37`) devices on compatible Chrome/Edge/Android browsers over HTTPS/`localhost`, plus manual BPM entry. Explicitly labels `Recent Bluetooth HR`, `Stale Bluetooth HR`, `Manual entry`, or `Unavailable` — never simulated.
   - **Responder Coordination**: Caregiver SOS alerts stay pinned for all emergency-approved parents regardless of selected parent filter, surface an explicit notice that Shongi does not dispatch emergency services, and broadcast responder acknowledgements (`I'm responding`) without prematurely closing the incident.

---

## Running Locally (Zero-Config SQLite Mode)

Shongi 2 runs out of the box locally using Node 24's built-in `node:sqlite` + HttpOnly cookies + SSE + local `public/sw.js` without requiring external cloud credentials:

```bash
npm install
cp .env.example .env.local
# Optional for dev/E2E email verification preview:
# set SHONGI_EXPOSE_DEV_CODES=true in .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local SQLite state lives under `.shongi-local/shongi.sqlite` (gitignored).

### Production Build & Start Locally

```bash
npm run build
npm run start
```

---

## Hosted / Local Supabase Setup

Versioned SQL schema migrations, Postgres Row Level Security (`(select auth.uid())`, `private.*` security-definer helpers, Caregiver write-denials, atomic `public.redeem_family_invitation` RPC), and Realtime publication rules live in:

- [20261216000100_core_family_care_schema.sql](supabase/migrations/20261216000100_core_family_care_schema.sql)
- [20261216000200_rls_and_atomic_rpcs.sql](supabase/migrations/20261216000200_rls_and_atomic_rpcs.sql)
- [20261216000300_realtime_and_schedulers.sql](supabase/migrations/20261216000300_realtime_and_schedulers.sql)

To switch to Supabase mode:
1. Configure `.env.local` using `.env.example` (`SHONGI_BACKEND_MODE=supabase`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
2. Apply all SQL files in `supabase/migrations/` in order via Supabase CLI (`supabase db push`) or the SQL Editor.

### Scheduled Overdue-Dose & Privacy-Expiry Worker

Invoke `GET /api/cron/check-overdue` on a recurring schedule (e.g. every 5–10 minutes via Vercel Cron or external cron runner) passing:

```
Authorization: Bearer <CRON_SECRET>
```

This checks unconfirmed doses past the 30-minute grace window in each Guardian's timezone (respecting quiet hours and consent) and purges expired SOS GPS location samples (`expires_at_utc <= now()`).

### Web Push (Opt-In Notifications)

Generate VAPID keys (`npx web-push generate-vapid-keys`) and configure `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in `.env.local` over `HTTPS` (or `localhost`). Without VAPID keys, Shongi continues delivering real-time in-app inbox alerts over SSE without crashing.

### Browser & Hardware Constraints

- **Geolocation (`watchPosition`)**: Requires HTTPS (or `http://localhost`) and explicit Guardian consent. Continuous background tracking is not guaranteed when a phone locks or suspends the PWA; the Caregiver view displays exact sample freshness age.
- **Bluetooth Heart Rate (`0x180D` / `0x2A37`)**: Requires Web Bluetooth support (Chromium desktop / Android Chrome over HTTPS or `localhost`) and a compatible BLE chest strap/watch broadcasting standard Heart Rate Measurement packets. Unsupported browsers (iOS Safari, Firefox) gracefully fall back to manual BPM entry or `Unavailable`.

---

## Verification & Tests

```bash
npm run typecheck   # Strict TypeScript (tsc --noEmit)
npm run lint        # ESLint 10 + React 19 Compiler rules
npm run test        # Vitest unit, consent, SOS & PGlite Postgres RLS/RPC suites
npm run build       # Next.js 16 production build (Cache Components + Proxy)
npm run test:e2e    # Playwright multi-context E2E suite against next start
```

Verified screenshots generated from isolated Playwright fixtures are saved under `docs/screenshots/`:
- Role selection: `01-welcome-en-1440.png`, `02-welcome-bn-360.png`
- Guardian Today: `03-guardian-today-en-1440.png`, `04-guardian-today-bn-360.png`, `05-guardian-today-large-768.png`
- Invite acceptance: `06-invite-accept-1440.png`
- Caregiver Overview: `07-caregiver-overview-en-1440.png`, `08-caregiver-overview-bn-360.png`, `09-caregiver-overview-768.png`
- Active SOS: `10-sos-guardian-active-360.png`, `11-sos-caregiver-active-1440.png`
