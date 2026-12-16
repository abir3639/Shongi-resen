# Shongi 2 • Family Care Companion

A bilingual (**English & বাংলা**) family care Progressive Web App built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, and **Tailwind CSS v4**. Shongi provides two role-separated experiences under one warm editorial identity:

- **Guardian (`/parent`)** — Calm, dignified daily companion for mothers and fathers: large `56px` next-action medicine card (`I took it`, `Remind me later`, `Skip`, `Undo`), honest meal check-in (`Full meal`, `Light meal`, `Skipped`, `Unsure`), chronological day plan, *Read my day aloud* voice summary, AponKontho voice clips, Daily Bangla Voice Check-In, OshudhChokh prescription tools, Brain Games, Bazar, and per-Guardian category sharing controls (`/connect`).
- **Caregiver (`/caregiver`)** — Coordination workspace for adult children: deep-forest sidebar on desktop (`12-column` daily overview + attention rail), 5-tab phone navigation (`Overview`, `Activity`, `Alerts`, `Family`, `Profile`), All/Parent switcher, parent local-time & abroad timezone difference labels, read-only medicine schedules with correction history, honest 7-day summaries, gentle preset nudges, and prioritized multi-parent SOS handling.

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
