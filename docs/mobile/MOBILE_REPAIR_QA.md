# Shongi Mobile Repair QA & Verification Report

Date: 2026-12-17  
Scope: Native Android/Expo mobile application repairs (`apps/mobile/` + `packages/shared/`) against the approved Shongi web reference (`src/` — untouched).  
Build artifact: `apps/mobile/artifacts/shongi-v0.1.0.apk` (`com.shongi.app`, version `0.1.0`, target `https://shongi-resen.vercel.app`, `usesCleartextTraffic="false"`).

---

## 1. Root Causes & Implemented Repairs

### Area 1 — Application-Wide Keyboard Visibility & Navigation Ergonomics
- **Root causes observed in user screenshots & audit**:
  - `apps/mobile/app.config.ts` defaulted to pan/uncontrolled IME overlap without a unified scroll-to-focused-input contract; long forms and `BottomSheetModal` forms allowed the Android software keyboard to obscure focused inputs and primary submit actions.
  - Bottom tab bars stayed pinned above the keyboard during typing and `bn.parentTabs.today` (`"আজকের দিন"`) clipped to `"আজকের ..."` on `360dp` phones.
  - `SlidingSegmentTrack` clipped the rightmost tab pill on narrow screens (`360dp`) instead of scrolling cleanly with end clearance.
  - `Adda` Leisure stories had insufficient bottom scroll padding behind the floating tab bar.
- **Fixes implemented**:
  - Created `apps/mobile/src/components/KeyboardAware.tsx` providing `computeKeyboardOverlap`, `useKeyboardOverlap`, `KeyboardAwareScrollView`, and `useTabBarScrollPadding` with a single-owner IME inset model (zero double-padding).
  - Configured `android.softwareKeyboardLayoutMode: "resize"` in `apps/mobile/app.config.ts` (verified `windowSoftInputMode=0x00000010` / `adjustResize` in compiled APK manifest).
  - Updated `apps/mobile/app/(parent)/_layout.tsx` and `apps/mobile/app/(caregiver)/_layout.tsx` with `tabBarHideOnKeyboard: true`, explicit `tabBarAccessibilityLabel`, and `tabBarAllowFontScaling: false`; shortened `bn.parentTabs.today` in `packages/shared/i18n.ts` to `"আজ"`.
  - Upgraded `BottomSheetModal` in `apps/mobile/src/components/ShongiUI.tsx` to lift cleanly by `keyboardOverlap`, wrap body content in an internal `KeyboardAwareScrollView` (`disableOverlapPadding`), and handle hardware Back by dismissing the software keyboard first before closing the sheet.
  - Upgraded `SlidingSegmentTrack` with rounded outer track, automatic scroll-into-view of the active pill, and explicit right-edge clearance.
  - Rolled out `KeyboardAwareScrollView` and `useTabBarScrollPadding()` across all Auth (`sign-in`, `sign-up`, `verify`, `recover`, `onboarding`, `invite`), Parent (`today`, `medicines`, `adda`, `health`, `bazar`, `family`, `profile`, `more`, `nutrition`), and Caregiver (`overview`, `health`, `family`, `alerts`, `profile`) screens.

### Area 2 — Parent Today Dashboard Restoration (Website `/parent` Parity)
- **Root causes observed in user screenshot 4 & audit**:
  - The previous native `today.tsx` rendered a bare greeting + two pills + an always-visible medicine card + a redundant `"Today's medicines"` list, diverging sharply from the approved mobile-width website `/parent` experience (`src/features/parent/GuardianTodayView.tsx`).
  - It lacked the warm peach atmospheric Greeting & Weather card, the signature Family Moments hero card, the unified `"Your day"` schedule with dose-scoped Undo receipt, Mood check-in, My Family circle, Living Family Garden, Shongi AI Companion, Daily Fun, Today's Memory, and Sharing Transparency.
- **Fixes implemented**:
  - Added `packages/shared/daily-fun-catalog.ts` (exported via `packages/shared/index.ts`) for shared bilingual riddles and memory-pair definitions.
  - Built modular native components mirroring the approved mobile website layout and Shongi `#FFFFFF` / `#F4F4F4` / `#FF5900` / `#191919` / `#626262` visual identity:
    - `apps/mobile/src/components/today/NativeTodayGreeting.tsx`: warm peach atmospheric greeting card, date dot, custom SVG sun/cloud/moon/rain illustration, and `"Set city for weather"` / `"আবহাওয়ার শহর বাছাই করুন"` selector calling `/api/today/weather` and `/api/today/preferences`.
    - `apps/mobile/src/components/today/NativeYourDaySection.tsx`: conditional `NativePriorityDoseCard` (shown only when an actual `overdue` or `upcoming` dose exists) plus unified `NativeYourDayCard` with chronological numbered schedule rows, dose-scoped Undo receipt bar (never showing a fake hero or redundant `"Today's medicines"` list), `"I'm okay"`, `"Read my day"`, and collapsible Meals & Hydration.
    - `apps/mobile/src/components/today/NativeFamilyMomentsCard.tsx`: dimensional SVG heart artwork, high-contrast sender avatar badge, wrapping badge row, quick reactions, 7-type composer supporting photo and voice attachments, and full moments history modal.
    - `apps/mobile/src/components/today/NativeTodayCommunitySections.tsx`: Mood check-in + 7-day dots, My Family horizontal circle with Call/Love/Letters sheet, Stage 1–5 SVG Living Family Garden, Shongi AI Companion chat modal (sending `voiceLanguage: "bn-BD" | "en-US"` to `/api/companion`), Daily Fun riddle & mini memory game, Today's Memory photo frame + upload, and Sharing Transparency + Alert preferences + Daily Voice Check-In.
  - Rebuilt `apps/mobile/app/(parent)/today.tsx` following the exact vertical hierarchy and conditional due-dose prioritization of `GuardianTodayView.tsx`.
  - Updated `apps/mobile/src/lib/AuthProvider.tsx` to clear stale offline flags (`setIsOnline(true)`) upon successful `fetchFreshPayload`.

### Area 3 — Functional Photo Uploads & Display in Memories (`স্মৃতির অ্যালবাম`) & Family Letters (`আজকের চিঠি`)
- **Root causes observed in user screenshot 1 & audit**:
  - Both `"স্মৃতির অ্যালবাম"` and `"আজকের চিঠি"` routed to one merged voice-only tab with zero camera/gallery picker, zero `POST /api/adda/albums` photo upload, and zero photo display in memories or family letters.
  - `VoiceRecorderCard` discarded recorded audio and typed text when an upload or file read failed, and sent `durationSeconds` even when no audio was recorded.
- **Fixes implemented**:
  - Created `apps/mobile/src/lib/photo-picker.ts` using `expo-image-picker` with minimal camera/library permission prompts, `exif: false`, upright JPEG data URL encoding constrained below `4,200,000` characters, `getPendingResultAsync` Android activity-destruction recovery, and zero base64 logging.
  - Created `apps/mobile/src/components/PhotoAttachmentField.tsx` with Take photo / Choose from gallery / Cancel actions, live thumbnail preview, `FullScreenPhotoModal` tap-to-enlarge viewer, and Replace / Remove controls.
  - Fixed `apps/mobile/src/components/VoiceRecorderCard.tsx` to preserve draft audio & text on upload error, omit `durationSeconds` when `!recordedUri`, and expose `InlineVoiceAttachment`.
  - Created `apps/mobile/src/components/adda/AddaMemoriesPanel.tsx` (`POST /api/adda/albums` with `kind: "photo"`, explicit default `audienceScope: "private"` with toggle to `"family"`, optional follow-up `POST /api/adda/stories` linked via `memoryId` with partial-failure retry that never duplicates the saved photo).
  - Created `apps/mobile/src/components/adda/AddaLettersPanel.tsx` (`POST /api/adda/letters` with optional photo + voice attachment, `PATCH /api/adda/letters` `{ letterId, markRead: true }`, `POST /api/adda/letters/[id]/reply` `{ bodyText, audioDataUrl }`, draft preservation on failure, and tap-to-enlarge letter photos).
  - Separated Veranda destinations in `apps/mobile/app/(parent)/adda.tsx` (`memories` vs `letters` tabs with automatic scroll-to-section) and wired two-way Caregiver photo/letter parity in `apps/mobile/app/(caregiver)/family.tsx`.

### Area 4 — Playable & Synchronized 15×15 Family Ludo Board
- **Root causes observed in user screenshot 2 & audit**:
  - The prior native Ludo card rendered four rectangular buttons (`গুটি ১`..`গুটি ৪`) and `"ছক্কা: ০"` without any board, track geometry, safe squares, home lanes, or multiplayer room integration.
  - It ignored `activeLudoRooms` and nested `LudoGameState` from `/api/adda/hub` and `/api/adda/ludo`.
- **Fixes implemented**:
  - Created `packages/shared/ludo-board.ts` (exported via `packages/shared/index.ts`) defining the exact 15×15 coordinate grid, 52-tile `LUDO_OUTER_TRACK`, 8 `LUDO_SAFE_INDICES`, Seat 0 and Seat 1 home lanes and corner yards, `toLudoGlobalTile`, `getLegalLudoTokenIds`, stacking-spread `getLudoTokenBoardCoords`, and `getLudoPreviewTargetCoords`.
  - Created `apps/mobile/src/components/adda/NativeFamilyLudoModal.tsx` rendering the complete 15×15 SVG Ludo board (4 corner yards, 8 safe stars, colored home lanes, center finish triangles, all 8 numbered tokens with distinct solid vs double-ring seat styling, pulsing legal move target hints, direct board tap + accessible numbered token buttons below, SVG 1–6 pipped die with honest roll prompt that never shows `0`, and full-width dice/winner panels).
  - Wired all three play modes: vs Computer, Local Pass-and-Play, and Live Family Multiplayer backed by authoritative `POST`/`PATCH /api/adda/ludo` and live synchronization via `/api/adda/hub` (`activeLudoRooms`) for both Parent (`adda.tsx`) and Caregiver (`(caregiver)/family.tsx`).

### Emulator-Discovered Real-Device Defect Fixed During Visual QA
- **Android 15 (API 35) Fabric Bengali Trailing-Word Clipping**: Real emulator screenshots on API 35 initially exposed trailing-word truncation on bold Bengali labels (`ওষুধ খেয়েছি`, `বাদ দিন`, `ছক্কা চালুন`, `পরবর্তী ওষুধ`) caused by combining a single-weight regular `NotoSansBengali-Regular.ttf` with synthetic `fontWeight: "700"|"800"` under React Native Fabric `MeasureMode.AT_MOST`.
- **Fix**: Updated `ShongiText` in `apps/mobile/src/components/ShongiUI.tsx` to use Android's native multi-weight system Noto Sans Bengali (`fontFamily: useBn && Platform.OS !== "android" ? BENGALI_FONT_FAMILY : undefined`), `textBreakStrategy="simple"`, `android_hyphenationFrequency="none"`, and a trailing `\u00A0\u00A0` measurement guard on Android Bengali strings. Re-verified across all 19 emulator screenshots: 100% crisp, unclipped Bengali across buttons, tabs, badges, and headlines.
- Also corrected minor visual issues caught on emulator screenshots: expanded the Ludo dice card to `width: "100%"`, improved Family Moments sender avatar contrast, and fixed Family Moments badge wrapping.

---

## 2. File Inventory

### Website Protection Check
- **`src/` website files modified**: **0** (confirmed via `git status --short`; approved website UI and backend routes untouched).

### Created Files
- `packages/shared/daily-fun-catalog.ts`
- `packages/shared/ludo-board.ts`
- `apps/mobile/src/components/KeyboardAware.tsx`
- `apps/mobile/src/components/PhotoAttachmentField.tsx`
- `apps/mobile/src/lib/photo-picker.ts`
- `apps/mobile/src/components/today/NativeTodayGreeting.tsx`
- `apps/mobile/src/components/today/NativeYourDaySection.tsx`
- `apps/mobile/src/components/today/NativeFamilyMomentsCard.tsx`
- `apps/mobile/src/components/today/NativeTodayCommunitySections.tsx`
- `apps/mobile/src/components/adda/AddaMemoriesPanel.tsx`
- `apps/mobile/src/components/adda/AddaLettersPanel.tsx`
- `apps/mobile/src/components/adda/NativeFamilyLudoModal.tsx`
- `apps/mobile/__tests__/m9-mobile-repairs.test.tsx`
- `docs/mobile/MOBILE_REPAIR_QA.md`
- `docs/mobile/evidence/` (4 mobile-web PNGs + 19 native Android 35 emulator PNGs)

### Modified Files
- `packages/shared/i18n.ts`, `packages/shared/index.ts`
- `apps/mobile/app.config.ts`, `apps/mobile/jest.setup.js`
- `apps/mobile/src/components/ShongiUI.tsx`, `apps/mobile/src/components/VoiceRecorderCard.tsx`, `apps/mobile/src/lib/AuthProvider.tsx`
- `apps/mobile/app/(auth)/sign-in.tsx`, `sign-up.tsx`, `verify.tsx`, `recover.tsx`, `onboarding.tsx`, `invite.tsx`
- `apps/mobile/app/(parent)/_layout.tsx`, `today.tsx`, `medicines.tsx`, `adda.tsx`, `health.tsx`, `bazar.tsx`, `family.tsx`, `profile.tsx`, `more.tsx`, `nutrition.tsx`
- `apps/mobile/app/(caregiver)/_layout.tsx`, `overview.tsx`, `health.tsx`, `family.tsx`, `alerts.tsx`, `profile.tsx`
- `apps/mobile/__tests__/m5-adda-voice-games.test.tsx`
- `apps/mobile/android/app/src/main/AndroidManifest.xml` (gitignored native folder; added `<intent><action android:name="android.intent.action.DIAL"/></intent>` and verified `android:usesCleartextTraffic="false"` for release)

---

## 3. Before & After Visual Evidence (`docs/mobile/evidence/`)

### Reference Baselines (Before / Target)
| Reference | Source | What It Captures |
|---|---|---|
| User Phone Screenshot 1 (`media_1797501934973_22159972.webp`) | Physical Android phone (Before) | Merged voice-only Memories/Letters tab, no photo upload, clipped `"আজকের ..."` tab |
| User Phone Screenshot 2 (`media_1797501934974_f4c62ae7.webp`) | Physical Android phone (Before) | 4-button Ludo placeholder (`গুটি ১–৪`, `"ছক্কা: ০"`), clipped right segment tab |
| User Phone Screenshot 3 (`media_1797501934988_3396cc8a.webp`) | Physical Android phone (Before) | Leisure story clipped behind bottom bar, clipped `"আজকের ..."` tab |
| User Phone Screenshot 4 (`media_1797501934991_f5f3e632.webp`) | Physical Android phone (Before) | Bare Today screen with redundant `"Today's medicines"` list and missing website modules |
| `docs/mobile/evidence/web-360-today-due-en.png` | Mobile-web `/parent` (`360px`, EN, due dose) | Approved website target layout with due dose |
| `docs/mobile/evidence/web-360-today-due-bn.png` | Mobile-web `/parent` (`360px`, BN, due dose) | Approved website target layout in Bengali |
| `docs/mobile/evidence/web-390-today-quiet-en.png` | Mobile-web `/parent` (`390px`, EN, quiet state) | Approved website layout with no due dose |
| `docs/mobile/evidence/web-390-today-quiet-bn.png` | Mobile-web `/parent` (`390px`, BN, quiet state) | Approved website layout in Bengali quiet state |

### Native Android 35 Emulator Verification Captures (After)
| Gate | Evidence File (`docs/mobile/evidence/`) | Verified Behavior |
|---|---|---|
| Gate 1 — Today & Layout | `android-360-today-due-bn.png` | Warm peach greeting, weather pill, conditional priority due dose (`পরবর্তী ওষুধ`), unclipped `"আজ"` tab |
| Gate 1 — Today & Layout | `android-360-today-due-en.png` | English parity for Greeting, Priority Dose, and bottom tabs |
| Gate 1 — Today & Layout | `android-360-today-large-bn.png` | Enlarged text mode (`A+`) in Bengali with zero overlap or clipping |
| Gate 1 — Today & Layout | `android-360-today-after-confirm-bn.png` | Dose confirmed → priority card clears, Undo receipt shown cleanly inside `Your day` |
| Gate 1 — Today & Layout | `android-360-today-yourday-scroll-bn.png` | Unified `Your day`, Family Moments (glossy heart + high-contrast avatar), Mood, Family Circle, Garden |
| Gate 1 — Today & Layout | `android-360-adda-leisure-bottom-bn.png` | Leisure story scrolls cleanly with full bottom clearance above tab bar |
| Gate 1 — Today & Layout | `android-411-today-bn.png` | Standard modern phone width (`411dp`) Bengali layout parity |
| Gate 2 — Real Photos | `android-360-memories-photos-bn.png` | Dedicated `স্মৃতির অ্যালবাম` tab rendering uploaded real photo + Bengali caption |
| Gate 2 — Real Photos | `android-360-letters-list-bn.png` | Dedicated `আজকের চিঠি` tab listing photo-attached family letter & composer |
| Gate 2 — Real Photos | `android-360-letter-photo-detail-bn.png` | Letter detail displaying full uploaded photo with reply composer |
| Gate 2 — Real Photos | `android-411-memories-after-restart-bn.png` | Cold app restart (`am force-stop` + relaunch) preserving uploaded photos from backend |
| Gate 3 — 15×15 Ludo | `android-360-ludo-board-initial-bn.png` | Complete 15×15 SVG Ludo board, 4 yards, 8 safe stars, 8 numbered tokens, full-width roll card (no `0`) |
| Gate 3 — 15×15 Ludo | `android-360-ludo-board-after-roll-bn.png` | Die face rendered with pips (`1–6`), legal move highlighted, interactive token controls |
| Gate 3 — 15×15 Ludo | `android-411-ludo-board-bn.png` | Full 15×15 Ludo board geometry & controls at `411dp` |
| Gate 4 — Live Gboard IME | `android-360-keyboard-signin.png` | Sign-in form visible above live Gboard keyboard |
| Gate 4 — Live Gboard IME | `android-360-keyboard-bottom-sheet.png` | `BottomSheetModal` lifted above live Gboard (`IME shown: true`), inputs & submit unobstructed |
| Gate 4 — Live Gboard IME | `android-360-keyboard-dismissed.png` | 1st Back press dismissed keyboard (`IME shown: false`) leaving zero blank gap while sheet stayed open |
| Gate 4 — Live Gboard IME | `android-360-keyboard-letter-composer.png` | Family Letter composer text field & Send button accessible above live Gboard (`IME shown: true`) |
| Gate 4 — Live Gboard IME | `android-360-keyboard-long-form.png` | Long screen form scrolling cleanly above live Gboard (`IME shown: true`) with bottom tab bar hidden |

---

## 4. Automated Test & API Security Verification

| Check | Command | Result |
|---|---|---|
| Mobile TypeScript | `npm --prefix apps/mobile run typecheck` (`tsc --noEmit`) | **PASS** — 0 errors (re-run after final edits) |
| Mobile ESLint | `npm --prefix apps/mobile run lint` (`eslint .`) | **PASS** — 0 errors, 0 warnings (re-run after final edits) |
| Mobile Jest Suite | `npm --prefix apps/mobile test` (`jest --watchAll=false`) | **PASS** — 8/8 suites, 31/31 tests passed (including `m9-mobile-repairs.test.tsx`) |
| Web / Shared TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** — 0 errors |
| Web / Shared ESLint | `npm run lint` | **PASS** — 0 errors |
| Root Vitest Suite | `npx vitest run` | **PASS** — 20/20 files, 58/58 tests passed |
| Next.js Production Build | `npm run build` | **PASS** — compiled cleanly |
| Isolated Multi-Account Privacy QA | Isolated local server `:3105` with 3 synthetic accounts (Parent, Connected Caregiver, Unrelated 3rd Account) | **PASS** — Parent's `"private"` memory hidden from Caregiver; `"family"` memory visible to Caregiver; Unrelated 3rd account received `0` photos, `0` letters, and HTTP `403` on unauthorized letter reply |

---

## 5. Honest Verification Matrix

### A. Verified on Real Android 35 Emulator (`360dp` & `411dp`, Live Gboard IME)
- Full rendered UI parity for Parent Today (`due`, `after-confirm`, `your-day` scroll, enlarged text `A+`, Bengali & English).
- Live Gboard software keyboard (`hw.keyboard=no`) open/dismissed across Sign-in, BottomSheetModal, Letter Composer, and Long Form (`IME shown: true`, tab bar auto-hidden, 1st Back press dismisses IME cleanly with zero blank gap).
- Dedicated `স্মৃতির অ্যালবাম` and `আজকের চিঠি` views rendering real persisted PNG/JPEG photos, surviving full cold app restart (`am force-stop`).
- Complete 15×15 SVG Family Ludo board, safe stars, home lanes, 8 numbered tokens, SVG pipped die, legal moves, and backend state sync.
- Android 15 Fabric Bengali text rendering unclipped across buttons, pills, tabs (`"আজ"`), and headings.

### B. Verified via Automated Suites & Isolated Local Backend
- `computeKeyboardOverlap` & single-owner IME padding logic (`m9-mobile-repairs.test.tsx`).
- `packages/shared/ludo-board.ts` 52-tile geometry, Seat 0/1 home-lane transitions, legal move calculation, capture/stacking offsets.
- `VoiceRecorderCard` draft preservation on error and omission of `durationSeconds` when no audio is recorded.
- `AddaMemoriesPanel` default `"private"` audience, 2-step photo + optional voice story partial-failure retry without duplicating photos.
- Strict 3rd-account access isolation (HTTP `403` on unauthorized reply, zero leaked photos/letters).

### C. Physical Android Phone Retest Checklist (User Hardware Verification)
Because emulator runs use a virtual camera and isolated local test backend (without touching live production user data), please verify these final hardware/production checks after installing the APK on your phone:
1. Sign in with your existing web Parent and Caregiver accounts against `https://shongi-resen.vercel.app`.
2. In **Adda → Memories (`স্মৃতির অ্যালবাম`)** and **Adda → Letters (`আজকের চিঠি`)**, test both **Take photo** (physical camera shutter + portrait rotation) and **Choose from gallery** (OEM Android photo picker).
3. Tap **Call** on a family contact to confirm the system dialer opens via `android.intent.action.DIAL`.
4. Test physical OEM software keyboard behavior (e.g., Gboard / Samsung Keyboard with gesture navigation bar) on Sign-in, Add Medicine sheet, Family Moments composer, and Letter reply.
5. Test real-time Family Ludo turn sync between Parent (phone APK) and Caregiver (second phone or web browser).
6. Confirm push notification permission prompt and delivery on physical device.

### D. Not Run on This Host
- **iOS Simulator / iOS Build**: Not run (Windows 11 host without Xcode/macOS). All iOS keyboard/safe-area branches (`Platform.OS === "ios"` in `KeyboardAware.tsx` and `ShongiUI.tsx`) are implemented and type-checked, but untested on physical iOS hardware.

---

## 6. Fresh Installable Android APK Details

- **Artifact Path**: `apps/mobile/artifacts/shongi-v0.1.0.apk`
- **Package ID**: `com.shongi.app`
- **Version**: `0.1.0` (`versionCode: 1`)
- **Application Label**: `Shongi`
- **SDK Targets**: `minSdk 24`, `compileSdk 35`, `targetSdk 35` (`arm64-v8a`, `armeabi-v7a`, `x86_64`)
- **Backend Target**: `https://shongi-resen.vercel.app` (verified baked into `assets/index.android.bundle` — `2,790,836` bytes Hermes bytecode; zero local QA `10.0.2.2:3105` references)
- **Manifest Verification (`aapt2 dump xmltree`)**:
  - `android:usesCleartextTraffic="false"` (HTTPS-only release security)
  - `android:windowSoftInputMode="0x00000010"` (`adjustResize`)
  - `<action android:name="android.intent.action.DIAL"/>` present under `<queries>`
- **File Size**: `77,930,816` bytes (`74.32 MB`)
- **SHA-256**: `322F2D7851020631789502C427F287A488B17EEBCA6B5FC4827F80C8F74114BA`

### How to Install on Your Android Phone
1. Copy `apps/mobile/artifacts/shongi-v0.1.0.apk` to your phone (USB transfer, Drive, or ADB: `adb install -r "apps\mobile\artifacts\shongi-v0.1.0.apk"`).
2. If installing directly on the phone, tap the APK file and allow installation from your file manager/browser if prompted.
3. Open **Shongi** and sign in with your existing web account (`https://shongi-resen.vercel.app`).
