# Shongi — The Living Veranda (আড্ডা) Implementation Checklist

## Phase 1 — Foundation
- [x] Repository audit (Next.js 16.5.0, React 19, TypeScript, Tailwind CSS v4, Supabase + Postgres + SQLite dual backend, Gemini AI, Bangla Web Speech)
- [x] Verified `/services` is the existing Talk + Brain Games route (renamed nav item to `আড্ডা` / `Adda`, added `/adda` alias while keeping `/services` and `?tab=care|games|companion` backward-compatible)
- [x] Added `Noto Serif Bengali` (`--font-bn-serif`) and `Hind Siliguri` (`--font-bn-body`) fonts to `src/app/layout.tsx`
- [x] Scoped Adda theme tokens (`src/features/adda/AddaTheme.module.css`) without modifying `src/app/globals.css`
- [x] Additive Postgres migration `supabase/migrations/20261217000100_living_veranda_adda_schema.sql` + strict RLS (`(select auth.uid())` + `pool_memberships`) + SQLite/Postgres mirror in `sqlite-db.ts` & `db.ts`
- [x] Domain types (`src/lib/domain/adda-types.ts`) & authoritative server services (`src/lib/server/adda-service.ts`, `src/lib/server/ludo-engine.ts`) + all 11 `/api/adda/*` routes

## Phase 2 — Living Veranda & Companions
- [x] Dynamic timezone-aware environment system (`Asia/Dhaka` default, Morning / Afternoon / Evening / Night / optional Rainy Day with manual-only Web Audio rain ambience)
- [x] Handcrafted layered watercolor SVG Bengali Veranda (`LivingVerandaScene.tsx`) with 7 accessible interactive labeled objects (Teacup, Radio, Photo Album, Game Board, Flowerpot, Letterbox, Doyel Bird) — visually tuned with zero label overlap
- [x] Complete Veranda View & Simple View modes (persisted preference)
- [x] 4 handcrafted SVG companions (`টুনি`, `মিনি`, `মিঠু`, `নিরিবিলি`) across 10 real conversation states with `useId()`-scoped SVG gradients

## Phase 3 — AI Companion & Consent-Based Memory
- [x] Focused voice-first conversation experience (`VoiceConversationExperience.tsx`: `কথা বলুন`, curated suggestions, Interrupt, Repeat, Pause/Resume, Stop, Text fallback, End, AI transparency badge)
- [x] Upgraded `/api/companion` personality (respectful `আপনি`, preferred address, persona voice, `<UNTRUSTED_USER_MEMORY_NOTES>` prompt framing, `mode: "story"`, empathetic Bengali/English fallbacks)
- [x] Consent-based long-term memory extraction (rejects financial/medical secrets), follow-up surfacing, strict privacy isolation from caregivers & `"সঙ্গী আমার সম্পর্কে যা মনে রেখেছে"` (`MemorySettingsPanel.tsx`)

## Phase 4 — Family Memory Album & Letters From Home
- [x] `স্মৃতির অ্যালবাম` (`FamilyMemoryAlbumPanel.tsx`) — Albums, photo upload, zoomable viewer, read-aloud, voice story recorder (`আমার গল্প রেকর্ড করি`), explicit privacy choices (`হ্যাঁ, পাঠিয়ে দিন` / `শুধু আমার কাছে রাখুন` / `আবার রেকর্ড করি`)
- [x] `আজকের চিঠি` (`FamilyLettersPanel.tsx`) — Multimedia letter composer (paper themes, text, voice, photo, video, canvas sketch, drafts) & Parent veranda envelope opening, read-aloud, favorites, archive & voice/text replies

## Phase 5 — Shared Family Garden (`আমাদের বাগান`)
- [x] 8 authentic Bengali flowers (`গোলাপ`, `জবা`, `শিউলি`, `বেলি`, `গাঁদা`, `রজনীগন্ধা`, `সূর্যমুখী`, `অপরাজিতা`), 5 growth stages, persistent plot positions (`BengaliFamilyGardenPanel.tsx`)
- [x] Parent planting/watering + Caregiver remote watering, sending flowers/butterflies & voice notes with idempotent server ledger & realtime SSE sync

## Phase 6 — Courtyard Games (`খেলার উঠান` — All 10 Games + Remote Ludo)
- [x] Lazy-loaded game architecture (`GamesCourtyard.tsx` with `React.lazy` + custom SVG emblems) and universal accessible `GameLayout.tsx` (bilingual tutorial, voice instructions, pause/resume, difficulty, hints, gentle Bengali encouragement)
- [x] Game 1: `আম কুড়ানো` (`AamKuranoGame.tsx` — Bengali Mango Orchard)
- [x] Game 2: `হাটে বাজারে` (`HateBajareGame.tsx` — Bazaar Grocery Memory + voice shopping list)
- [x] Game 3: `পুরোনো দিনের সুর` (`PuronoSurGame.tsx` — Original Web Audio folk/pentatonic melodies + visual note accessibility)
- [x] Game 4: `প্রবাদের আসর` (`ProbaderAshorGame.tsx` — Curated Bengali Proverbs with voice & cultural meanings)
- [x] Game 5: `আমাদের গ্রাম` (`AmaderGramGame.tsx` — Original Bengali Village SVG Spot-the-Difference with zoom, hints & accessible selector)
- [x] Game 6: `ঘুড়ি উৎসব` (`GhuriUtshobGame.tsx` — Relaxed Bengali Kite Festival)
- [x] Game 7: `রান্নাঘর` (`RannaghorGame.tsx` — Traditional Bengali Cooking Memory)
- [x] Game 8: `ছবির মেলা` (`ChobirMelaGame.tsx` — Photo Pairs with permitted family photos/watercolor motifs + live `"Playing now"` presence & `pagehide` beacon)
- [x] Game 9: `লুডু` (`FamilyLudoGame.tsx` — Classic 15×15 board + authoritative server-validated Ludo: Computer, Local, Remote Family Multiplayer with room codes & live SSE sync)
- [x] Game 10: `ফুলের বাগান` (`FulerBaganGame.tsx` — Flower seed nurturing linked directly to Shared Family Garden)

## Phase 7 — Leisure Radio (`অবসর`) & Caregiver Integration (`পরিবারের সাথে সংযোগ`)
- [x] `LeisureRadioPanel.tsx` — Traditional Bengali wooden radio with all 10 categories, Play/Pause/Prev/Next/Replay/Speed/Volume/Progress/Sleep Timer/Favorites, Web Audio nature soundscapes (never autoplay), curated Bengali stories/poems/riddles, labeled AI Storyteller, and separated Family Recordings
- [x] `CaregiverFamilyConnectionSection.tsx` integrated into `CaregiverDashboard.tsx` (`পরিবারের সাথে সংযোগ` / `Family Connection`: Send Letter, Photos & Stories, Shared Family Garden, Play Ludo Together)

## Phase 8 — Verification & Visual Quality
- [x] TypeScript (`tsc --noEmit`): **0 errors**
- [x] ESLint across all new & modified files: **0 errors, 0 warnings**
- [x] Vitest + real Postgres (`PGlite` loading all 6 SQL migrations): **8/8 suites, 25/25 tests passed** (`tests/living-veranda-adda.test.ts` + all 7 existing suites)
- [x] Production Next.js 16 build (`next build`): **88/88 routes built cleanly**
- [x] Playwright E2E — **6/6 full suites passed**:
  - `tests/e2e/living-veranda-adda.spec.mjs` (Tests 1–10 + 320/360/390/430/768/1024/1366/1440px zero overflow + SOS accessibility + 14 visually inspected screenshots in `docs/screenshots/adda/`)
  - `tests/e2e/family-care.spec.mjs` (zero regressions; live game presence verified)
  - `tests/e2e/opening-page.spec.mjs` (zero regressions; Cyera/Kivo untouched)
  - `tests/e2e/mobile-responsive.spec.mjs` (zero regressions; mobile 390 Web Vitals LCP 344ms, CLS 0)
  - `tests/e2e/today-redesign.spec.mjs` (zero regressions)
  - `tests/e2e/medicines-osudh-chokh.spec.mjs` (zero regressions)
