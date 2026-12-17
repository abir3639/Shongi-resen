# Shongi Mobile App — Setup, Development & Build Guide

Official native Android & iOS companion application (`apps/mobile/`) built with **Expo SDK 54**, **React Native 0.81**, **Expo Router**, and **TypeScript**, sharing the existing Shongi Next.js 16 backend, PostgreSQL/Supabase (or local SQLite) database, authentication, family pools, and consent rules.

---

## 1. Architecture & Workspace Isolation

- **Web App (preserved untouched at root)**: `src/`, `package.json`, `tsconfig.json`, `eslint.config.mjs`.
- **Shared Pure-TypeScript Contracts**: `packages/shared/` (`types.ts`, `timezone.ts`, `i18n.ts`, `caregiver-rules.ts`). Zero Next.js, Node, or React Native dependencies.
- **Native Mobile App**: `apps/mobile/` with its own isolated `package.json`, `node_modules/`, `tsconfig.json`, `eslint.config.js`, `jest.config.js`, and `metro.config.js`.
  - `apps/mobile/metro.config.js` enables `disableHierarchicalLookup: true` and limits `watchFolders` strictly to `packages/shared/` so Metro never mixes React 19.3.1 from root Next.js with React Native's React 19.1.0.

---

## 2. Prerequisites

| Tool | Recommended Version | Notes |
| --- | --- | --- |
| Node.js | 20+ (verified on 24.19.0) | Matches root Next.js project |
| JDK | OpenJDK 17 (or JDK 21) | Needed for local Android Gradle builds |
| Android SDK | Platform 35, Build Tools 35+, NDK 27+/28+, `platform-tools` | Set `ANDROID_HOME` & `ANDROID_SDK_ROOT` |
| macOS + Xcode | Xcode 16+ & CocoaPods (macOS only) | Required for local iOS `.ipa` / Simulator builds (or use EAS Build cloud) |

---

## 3. Running Backend + Mobile Locally Side-by-Side

### Step A — Start the Shongi Next.js Backend

From the repository root:

```powershell
npm install
npm run dev
```

For testing from a **physical phone on the same Wi-Fi network**, bind Next.js to all interfaces so your phone can reach your computer's LAN IP (for example `http://192.168.1.25:3000`):

```powershell
npx next dev -H 0.0.0.0 -p 3000
```

> Make sure Windows Firewall permits inbound TCP port `3000` on your Private Wi-Fi network.

### Step B — Install & Start `apps/mobile`

```powershell
Set-Location -LiteralPath ".\apps\mobile"
npm install
Copy-Item .env.example .env.local
```

Edit `apps/mobile/.env.local`:

```env
EXPO_PUBLIC_SHONGI_ENV=development
# Android Emulator: http://10.0.2.2:3000
# Physical phone on same Wi-Fi: http://<YOUR_PC_LAN_IP>:3000
# Staging HTTPS server: https://<your-staging-domain>
EXPO_PUBLIC_SHONGI_API_BASE_URL=http://10.0.2.2:3000
```

Start Metro:

```powershell
npm start
```

### Step C — Switching Server URL Directly Inside Dev / Preview Builds

Preview APK builds (`EXPO_PUBLIC_SHONGI_ENV=staging`) and physical devices connect to **`https://shongi-resen.vercel.app`** out of the box (never falling back to the emulator-only `10.0.2.2` loopback IP). Non-production builds also include an explicit **Connected Server → Change** sheet on the **Welcome**, **Sign In**, and **Sign Up** screens:

1. Open **Shongi Preview** on your phone (it plays the native purple opening animation on first visit, then opens the full Kivo-inspired Welcome page).
2. To test against a custom local server instead of `https://shongi-resen.vercel.app`, tap **Change** in the Connected Server card (or **Check / Switch Server** if a connection error occurs on Sign In).
3. Choose a preset (**Hosted Cloud**, **Emulator (10.0.2.2)**, or **Reset**) or enter a custom LAN URL (e.g. `http://192.168.1.25:3000`).
4. Tap **Test connection** — this verifies `GET /api/health` and displays database status and latency.
5. Tap **Save** and sign in with your real (or synthetic test) Shongi account.

> Production builds (`EXPO_PUBLIC_SHONGI_ENV=production`) lock to HTTPS production URLs and hide the server override control completely.

---

## 4. Installing the Standalone Production Android APK

The standalone production APK (`apps/mobile/artifacts/shongi-v0.1.0.apk`, app name **Shongi**, package `com.shongi.app`) bundles its own Hermes JavaScript bytecode, requires **no Metro dev server**, and connects directly to **`https://shongi-resen.vercel.app`** (sharing your live Supabase Auth accounts and PostgreSQL database with the web app).

### Option A — Direct Phone Install
1. Copy `apps/mobile/artifacts/shongi-v0.1.0.apk` to your Android phone (USB, Google Drive, or local share).
2. Tap the APK file on Android and enable **Install unknown apps** if prompted.
3. Launch **Shongi**, enjoy the native opening animation & Welcome page, and sign in with any account you already created on the web.

### Option B — Install via ADB (USB Debugging / Emulator)

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices -l
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r "apps\mobile\artifacts\shongi-v0.1.0.apk"
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" shell monkey -p com.shongi.app -c android.intent.category.LAUNCHER 1
```

---

## 5. Rebuilding the Standalone Android Preview APK Locally on Windows

Because Windows workspace paths containing spaces (such as `New folder`) can cause Android NDK/CMake builds to fail, build through a temporary NTFS junction:

```powershell
$ws = "C:\Users\$env:USERNAME\.shongi-build-ws"
if (Test-Path -LiteralPath $ws) { cmd /c rmdir $ws }
New-Item -ItemType Junction -Path $ws -Target (Get-Location).Path | Out-Null

$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
$env:EXPO_PUBLIC_SHONGI_ENV = "staging"
# Optional: bake a default staging backend URL into the APK
# $env:EXPO_PUBLIC_SHONGI_API_BASE_URL = "https://your-staging-shongi.vercel.app"

Set-Location -LiteralPath "$ws\apps\mobile"
npx expo prebuild --platform android --no-install --clean
"sdk.dir=$($env:ANDROID_HOME -replace '\\','\\')" | Set-Content -Path "android\local.properties" -Encoding ASCII

Set-Location -LiteralPath "$ws\apps\mobile\android"
.\gradlew.bat assembleRelease --no-daemon

Copy-Item "app\build\outputs\apk\release\app-release.apk" "$ws\apps\mobile\artifacts\shongi-preview-v0.1.0.apk" -Force
Set-Location -LiteralPath "C:\"
cmd /c rmdir $ws
```

> **WARNING**: Always remove the NTFS junction with `cmd /c rmdir`, NEVER `Remove-Item -Recurse`!

---

## 6. Building for iOS (macOS / EAS Build)

Native iOS builds cannot be signed or compiled directly on Windows:

- **Cloud build via EAS**: From `apps/mobile/`, run `npx eas build --platform ios --profile preview` (internal TestFlight/Ad-Hoc) or `--profile production` (App Store).
- **Local build on macOS**: Run `npx expo prebuild --platform ios && npx expo run:ios` in Xcode 16+ on macOS with an Apple Developer Team configured.

---

## 7. Running Automated Tests

```powershell
# Mobile unit, integration, offline, push & accessibility suites
Set-Location -LiteralPath ".\apps\mobile"
npm run typecheck
npm run lint
npm test

# Root backend mobile auth, push registry & shared contract tests (SQLite + Postgres)
Set-Location -LiteralPath "..\.."
npx vitest run tests/mobile-shared-contracts.test.ts tests/mobile-auth-and-push.test.ts

# Live cross-platform Mobile + Chromium Web proofs (uses isolated temp SQLite DB)
node scripts/verify-m1-cross-platform.mjs
node scripts/verify-mobile-m7-matrix.mjs
```
