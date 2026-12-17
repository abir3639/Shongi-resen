# Shongi Mobile App — Store Release & Production Readiness Checklist

Use this checklist before promoting `apps/mobile/` from internal preview (`com.shongi.app.preview`) to production Google Play (`com.shongi.app`) and Apple App Store (`com.shongi.app`).

---

## 1. Environments, Secrets & Signing

- [ ] Apply database migration `supabase/migrations/20261217000600_mobile_push_devices.sql` to staging and production Supabase projects and verify RLS (`relrowsecurity = true`, 0 public PostgREST policies).
- [ ] Generate a dedicated Android release upload keystore stored ONLY outside git (e.g., EAS Secrets / hardware-backed CI vault). Never commit `.jks` or `.keystore` files.
- [ ] Enroll in **Google Play App Signing** and upload signed `.aab` (`eas build --platform android --profile production`).
- [ ] Configure Apple Developer Distribution Certificate, App Store Provisioning Profile, and APNs `.p8` key for `com.shongi.app` (on macOS / EAS).
- [ ] Verify production build runs with `EXPO_PUBLIC_SHONGI_ENV=production` and `EXPO_PUBLIC_SHONGI_API_BASE_URL=https://<production-domain>` (`usesCleartextTraffic` is automatically `false` in `app.config.ts` when `production`).
- [ ] Confirm in-app Server URL override UI is hidden in production builds.
- [ ] Confirm `billingPreviewEnabled` remains `false` unless real Play Billing / StoreKit integration is shipped.

---

## 2. Native Push Notifications (FCM / APNs)

- [ ] Create Firebase project for Android (`com.shongi.app`), upload FCM v1 service account JSON to EAS (`eas credentials`), and configure `EXPO_PUBLIC_EAS_PROJECT_ID`.
- [ ] Upload Apple APNs key (`.p8`) to EAS for iOS push delivery.
- [ ] Verify Android notification channels on a real physical Android device:
  - `shongi-sos-urgent` (`MAX` importance, sound, vibration, DND bypass)
  - `shongi-routine` (`DEFAULT` importance)
- [ ] Verify lock-screen privacy: confirm push payloads NEVER contain private medicine names, blood sugar values, or Health Vault titles on lock screens.
- [ ] Verify account switch and sign-out deactivate prior user's device token on `mobile_push_devices` and cancel all local scheduled medicine reminders.

---

## 3. Permissions & Store Privacy Disclosures

All requested OS permissions are minimal and runtime-prompted only when the user opens the relevant feature:

| Permission | Android / iOS | Justification for Store Review |
| --- | --- | --- |
| Camera | `CAMERA` / `NSCameraUsageDescription` | Scanning prescriptions in Osudh Chokh & adding family photos |
| Photos / Files | Photo picker / `NSPhotoLibraryUsageDescription` | Selecting prescription images, lab reports for Private Health Vault, and family memories |
| Microphone | `RECORD_AUDIO` / `NSMicrophoneUsageDescription` | Recording AponKontho voice reminders and voice notes (graceful text fallback when denied) |
| Foreground Location | `ACCESS_FINE_LOCATION` / `NSLocationWhenInUseUsageDescription` | Attached ONLY when a Parent intentionally activates Emergency SOS (no background tracking) |
| Notifications | `POST_NOTIFICATIONS` | Medicine reminders, family moments, and urgent Emergency SOS alerts |

- [ ] Complete Google Play Data Safety form and Apple App Privacy Nutrition Labels accurately reflecting health logs, optional voice/photo uploads, and encrypted in-transit/at-rest storage.
- [ ] Verify **In-App Account Deletion** (`Caregiver Profile → Delete Caregiver Account` with password reauthentication + `DELETE` confirmation phrase) works cleanly on production as required by Apple App Store Guideline 5.1.1(v) and Google Play Account Deletion Policy.
- [ ] Verify **Emergency SOS Disclaimer** clearly states Shongi notifies approved family caregivers and does not dispatch 999 emergency services automatically; keep direct `tel:999` call button accessible offline.

---

## 4. Mandatory Physical-Device QA Before Public Launch

- [ ] **Android Physical Phone (e.g. Samsung / Xiaomi / Pixel on Wi-Fi & 4G)**:
  - Install preview APK, test Bengali (`Noto Sans Bengali`) rendering at Normal, `A+`, `A++`, and OS 200% font scale with zero clipped Bangla conjuncts (`কার`/`ফলা`).
  - Test Parent confirm -> Caregiver Web live update -> Undo -> Offline airplane-mode confirm -> Reconnect auto-sync with 0 duplicates.
  - Test Osudh Chokh real camera capture, review confirmation gate, and Bengali read-aloud (`expo-speech`).
  - Test Private Health Vault upload with progress bar, signed URL open, and Parent `"Make private"` instant revocation.
  - Test AponKontho real microphone record/playback and permission-denied text fallback.
  - Test Emergency SOS in Test Mode AND offline airplane-mode direct `999` dialer launch.
  - Test background/killed app push tap deep linking to the exact target screen.
- [ ] **Physical iPhone (macOS / TestFlight build)**:
  - Repeat all flows above on iOS, including Dynamic Type scaling, VoiceOver labels, Safe Area notch/Dynamic Island margins, Share Sheet PDF export, and APNs push delivery.

---

## 5. Staged Rollout & Rollback Plan

1. **Internal Testing Track** (Play Console Internal Testing + TestFlight Internal): family beta cohort (5–15 testers) for 7 days.
2. **Closed Beta** (10% -> 50% staged rollout): monitor `/api/health`, API 5xx logs, Expo push receipt errors (`DeviceNotRegistered`), and crash logs.
3. **Rollback**:
   - Mobile backend API changes are strictly backwards-compatible with cookie-based web sessions; rolling back the web deployment does not break existing database schemas.
   - Halt Play Console / App Store phased release immediately if critical crash or sync defect emerges; ship patched version code (`versionCode` increment in `app.config.ts`).
