"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Bluetooth,
  Contrast,
  Download,
  Globe,
  Languages,
  LogOut,
  PauseCircle,
  ShieldCheck,
  Type,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { usePwa } from "@/components/pwa/PwaProvider";
import { SosModal } from "@/features/sos/SosModal";
import { t } from "@/lib/i18n";
import {
  connectBluetoothHeartRateMonitor,
  isWebBluetoothSupported,
} from "@/lib/sos/bluetooth-hr";
import { useShongi } from "@/lib/store";

const TIMEZONES = [
  "Asia/Dhaka",
  "Europe/London",
  "America/New_York",
  "America/Toronto",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
];

export function ProfileView() {
  const router = useRouter();
  const {
    sessionProfile,
    guardianData,
    state,
    setLanguage,
    updateA11y,
    signOutReal,
    refreshSessionAndData,
    updateMedicalProfile,
    legacyCandidate,
    importLegacyCandidate,
    dismissLegacyCandidate,
    notify,
  } = useShongi();
  const { canInstall, isInstalled, promptInstall } = usePwa();

  const lang = state.profile.language;
  const isBn = lang === "bn";
  const dict = t(lang);

  const [sosOpen, setSosOpen] = useState(false);
  const [timezone, setTimezone] = useState(
    sessionProfile?.timezone || "Asia/Dhaka"
  );
  const [bloodGroup, setBloodGroup] = useState(
    guardianData?.medicalProfile.bloodGroup ?? ""
  );
  const [homeAddress, setHomeAddress] = useState(
    guardianData?.medicalProfile.homeAddress ?? ""
  );
  const [allergiesText, setAllergiesText] = useState(
    (guardianData?.medicalProfile.allergies ?? []).join(", ")
  );
  const [btTestStatus, setBtTestStatus] = useState<string | null>(null);
  const [manualBpm, setManualBpm] = useState("");

  async function handleSaveTimezone(nextTz: string) {
    setTimezone(nextTz);
    await fetch("/api/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone: nextTz }),
    });
    await refreshSessionAndData();
    notify(isBn ? "সময় অঞ্চল সংরক্ষিত হয়েছে।" : "Timezone saved.");
  }

  function handleSaveMedSafety(e: React.FormEvent) {
    e.preventDefault();
    updateMedicalProfile({
      bloodGroup,
      homeAddress,
      allergies: allergiesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    });
  }

  async function handleTestBluetooth() {
    setBtTestStatus(null);
    try {
      const conn = await connectBluetoothHeartRateMonitor(
        (reading) => {
          setBtTestStatus(`${reading.deviceName}: ${reading.bpm} BPM`);
          void fetch("/api/sos", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(reading),
          }).then(() => refreshSessionAndData());
        },
        () => setBtTestStatus("Bluetooth HR disconnected.")
      );
      setBtTestStatus(`Paired with ${conn.deviceName}`);
    } catch (err) {
      setBtTestStatus(
        err instanceof Error ? err.message : "Bluetooth unavailable."
      );
    }
  }

  async function handleManualHr(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(manualBpm);
    if (!Number.isFinite(val) || val < 25 || val > 250) return;
    await fetch("/api/sos", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bpm: Math.round(val),
        source: "manual",
        deviceName: "Manual entry",
        measuredAtUtc: new Date().toISOString(),
      }),
    });
    setManualBpm("");
    await refreshSessionAndData();
    notify(isBn ? "হৃদস্পন্দন সংরক্ষিত হয়েছে।" : "Heart rate logged.");
  }

  async function handleInstall() {
    const res = await promptInstall();
    if (res === "accepted") {
      notify("Installing Shongi...");
    } else if (res === "unavailable") {
      notify(dict.profile.pwaHint);
    }
  }

  async function handleSignOut() {
    await signOutReal();
    router.push("/welcome");
  }

  const a11yControls = [
    {
      key: "largeText" as const,
      title: dict.profile.largeText,
      desc: dict.profile.largeTextDesc,
      Icon: Type,
      checked: state.a11y.largeText,
    },
    {
      key: "highContrast" as const,
      title: dict.profile.highContrast,
      desc: dict.profile.highContrastDesc,
      Icon: Contrast,
      checked: state.a11y.highContrast,
    },
    {
      key: "reducedMotion" as const,
      title: dict.profile.reducedMotion,
      desc: dict.profile.reducedMotionDesc,
      Icon: PauseCircle,
      checked: state.a11y.reducedMotion,
    },
  ];

  return (
    <AppShell mobileTitle={dict.profile.title} showMobileBack>
      <div className="space-y-6">
        <div>
          <h1 className="font-serif text-[clamp(1.6rem,6vw,2.1rem)] font-semibold text-ink">
            {dict.profile.title}
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary mt-1">
            {isBn
              ? "অ্যাকাউন্ট, ভাষা, পড়ার সুবিধা, সময় অঞ্চল এবং নিরাপত্তা সেটিংস।"
              : "Account details, reading comfort, timezone, and safety preferences."}
          </p>
        </div>

        {/* Reviewed legacy import banner (only if user has non-mock local data from v1) */}
        {legacyCandidate && sessionProfile?.role === "guardian" && (
          <section className="shongi-peach-card rounded-[20px] p-5 space-y-3">
            <h2 className="font-serif text-lg font-semibold text-ink flex items-center gap-2">
              <Upload className="h-5 w-5 text-brand" />
              <span>
                {isBn
                  ? "এই ডিভাইসে সংরক্ষিত পুরনো তথ্য পাওয়া গেছে"
                  : "Saved local records found on this device"}
              </span>
            </h2>
            <p className="text-sm text-ink-secondary">
              {legacyCandidate.medications.length} medicine(s)
              {legacyCandidate.homeAddress
                ? ` · Address: ${legacyCandidate.homeAddress}`
                : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void importLegacyCandidate()}
                className="min-h-11 px-4 rounded-full bg-brand text-white text-sm font-bold cursor-pointer"
              >
                {isBn ? "অ্যাকাউন্টে আনুন" : "Import reviewed records"}
              </button>
              <button
                type="button"
                onClick={dismissLegacyCandidate}
                className="min-h-11 px-4 rounded-full bg-surface border border-border-soft text-sm font-bold text-ink cursor-pointer"
              >
                {isBn ? "এখন নয়" : "Dismiss"}
              </button>
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            {/* Account Summary */}
            <section className="shongi-peach-card rounded-[20px] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <span className="inline-block px-3 py-0.5 rounded-full bg-surface text-xs font-extrabold text-brand mb-1">
                  {sessionProfile?.role === "guardian"
                    ? "Guardian (Parent)"
                    : "Caregiver"}
                </span>
                <h2 className="font-serif text-2xl font-semibold text-ink break-words">
                  {sessionProfile?.fullName}
                </h2>
                <p className="text-sm text-ink-secondary break-all">
                  {sessionProfile?.email} ·{" "}
                  {sessionProfile?.emailVerified
                    ? isBn
                      ? "যাচাইকৃত"
                      : "Verified"
                    : isBn
                      ? "যাচাই বাকি"
                      : "Unverified"}
                </p>
              </div>
              <button
                type="button"
                data-testid="signout-btn"
                onClick={() => void handleSignOut()}
                className="min-h-12 px-5 rounded-full bg-surface border border-border-soft text-sm font-bold text-ink inline-flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="h-4 w-4 text-danger" />
                <span>{dict.common.signOut}</span>
              </button>
            </section>

            {/* Reading & Comfort */}
            <section className="shongi-card rounded-[20px] p-5 space-y-3">
              <h2 className="font-serif text-xl font-semibold text-ink">
                {dict.profile.readingComfort}
              </h2>
              {a11yControls.map(({ key, title, desc, Icon, checked }) => (
                <button
                  key={key}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => updateA11y({ [key]: !checked })}
                  className={`w-full min-h-15 rounded-2xl border p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer ${
                    checked
                      ? "bg-sage-soft border-brand"
                      : "bg-canvas border-border-soft"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Icon className="h-5 w-5 text-brand mt-0.5 shrink-0" />
                    <div>
                      <p className="font-bold text-base text-ink">{title}</p>
                      <p className="text-xs sm:text-sm text-ink-secondary">
                        {desc}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`h-6 w-11 rounded-full p-0.5 flex items-center shrink-0 ${
                      checked ? "bg-brand justify-end" : "bg-[#C7C2B8] justify-start"
                    }`}
                  >
                    <span className="h-5 w-5 rounded-full bg-white" />
                  </span>
                </button>
              ))}
            </section>

            {/* Medical Safety Profile (Guardian) */}
            {sessionProfile?.role === "guardian" && (
              <section className="shongi-card rounded-[20px] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-semibold text-ink flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-brand" />
                    <span>
                      {isBn ? "জরুরি চিকিৎসা ও ঠিকানা তথ্য" : "Medical & Home Safety"}
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSosOpen(true)}
                    className="text-sm font-bold text-danger underline underline-offset-4 cursor-pointer"
                  >
                    {dict.guardian.emergencySos}
                  </button>
                </div>

                <form onSubmit={handleSaveMedSafety} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-ink">
                        {isBn ? "রক্তের গ্রুপ" : "Blood Group"}
                      </span>
                      <input
                        value={bloodGroup}
                        onChange={(e) => setBloodGroup(e.target.value)}
                        placeholder="e.g. B+"
                        className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm text-ink"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-bold text-ink">
                        {isBn ? "অ্যালার্জি (কমা দিয়ে)" : "Allergies (comma separated)"}
                      </span>
                      <input
                        value={allergiesText}
                        onChange={(e) => setAllergiesText(e.target.value)}
                        placeholder="Penicillin, Sulfa"
                        className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm text-ink"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-ink">
                      {isBn ? "বাসার ঠিকানা" : "Saved Home Address"}
                    </span>
                    <input
                      value={homeAddress}
                      onChange={(e) => setHomeAddress(e.target.value)}
                      placeholder="House 18, Road 7, Dhanmondi, Dhaka"
                      className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm text-ink"
                    />
                  </label>

                  <button
                    type="submit"
                    className="min-h-12 px-5 rounded-2xl bg-brand text-white text-sm font-bold cursor-pointer"
                  >
                    {dict.common.save}
                  </button>
                </form>
              </section>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Language & Timezone */}
            <section className="shongi-card rounded-[20px] p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Languages className="h-5 w-5 text-brand" />
                <h2 className="font-serif text-xl font-semibold text-ink">
                  {dict.profile.languageTitle} & Timezone
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setLanguage("en")}
                  className={`min-h-12 rounded-2xl font-bold border cursor-pointer ${
                    lang === "en"
                      ? "bg-brand text-white border-brand"
                      : "bg-canvas border-border-soft text-ink"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("bn")}
                  className={`min-h-12 rounded-2xl font-bold border cursor-pointer ${
                    lang === "bn"
                      ? "bg-brand text-white border-brand"
                      : "bg-canvas border-border-soft text-ink"
                  }`}
                >
                  বাংলা
                </button>
              </div>

              <label className="block space-y-1.5">
                <span className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <Globe className="h-4 w-4 text-brand" />
                  <span>{isBn ? "সময় অঞ্চল" : "Timezone"}</span>
                </span>
                <select
                  value={timezone}
                  onChange={(e) => void handleSaveTimezone(e.target.value)}
                  className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm font-semibold text-ink"
                >
                  {!TIMEZONES.includes(timezone) && (
                    <option value={timezone}>{timezone}</option>
                  )}
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>
            </section>

            {/* Bluetooth Heart Rate Setup & Test (Guardian) */}
            {sessionProfile?.role === "guardian" && (
              <section className="shongi-card rounded-[20px] p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-brand" />
                  <h2 className="font-serif text-xl font-semibold text-ink">
                    {isBn ? "হার্ট রেট সেন্সর পরীক্ষা" : "Heart Rate Sensor Setup"}
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-ink-secondary">
                  {isBn
                    ? "সমর্থিত ব্লুটুথ (0x180D) ডিভাইস যুক্ত করুন অথবা ম্যানুয়াল পালস লিখুন। ক্রোম/এজ ও HTTPS বা localhost প্রয়োজন।"
                    : "Pair a compatible Bluetooth Heart Rate Service (0x180D) monitor before emergencies, or log a manual BPM check. Requires Chrome/Edge over HTTPS/localhost."}
                </p>

                {isWebBluetoothSupported() ? (
                  <button
                    type="button"
                    onClick={() => void handleTestBluetooth()}
                    className="w-full min-h-12 rounded-2xl bg-peach border border-[#EBC9AF] text-ink font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Bluetooth className="h-4 w-4 text-brand" />
                    <span>
                      {isBn ? "ব্লুটুথ সেন্সর যুক্ত ও পরীক্ষা করুন" : "Connect & Test Bluetooth HR"}
                    </span>
                  </button>
                ) : (
                  <p className="text-xs font-semibold text-ink-muted bg-canvas rounded-xl p-2.5 border border-border-soft">
                    {isBn
                      ? "এই ব্রাউজারে Web Bluetooth সমর্থিত নয় — প্রয়োজনে ম্যানুয়াল BPM ব্যবহার করুন।"
                      : "Web Bluetooth is unavailable in this browser or context; manual BPM entry remains available."}
                  </p>
                )}

                <form onSubmit={(e) => void handleManualHr(e)} className="flex gap-2">
                  <input
                    type="number"
                    min={25}
                    max={250}
                    value={manualBpm}
                    onChange={(e) => setManualBpm(e.target.value)}
                    placeholder={isBn ? "ম্যানুয়াল BPM" : "Manual BPM"}
                    className="flex-1 min-h-12 rounded-2xl bg-canvas border border-border-soft px-3.5 text-sm text-ink"
                  />
                  <button
                    type="submit"
                    className="min-h-12 px-4 rounded-2xl bg-brand text-white text-sm font-bold cursor-pointer"
                  >
                    {dict.common.save}
                  </button>
                </form>

                {btTestStatus && (
                  <p className="text-xs font-semibold text-brand">{btTestStatus}</p>
                )}
              </section>
            )}

            {/* PWA Install */}
            <section className="shongi-card rounded-[20px] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Download className="h-5 w-5 text-brand" />
                <h2 className="font-serif text-xl font-semibold text-ink">
                  {dict.profile.pwaTitle}
                </h2>
              </div>
              <p className="text-sm text-ink-secondary">{dict.profile.pwaDesc}</p>
              <button
                type="button"
                onClick={() => void handleInstall()}
                disabled={isInstalled}
                className="w-full min-h-12 rounded-2xl bg-brand text-white font-bold text-sm cursor-pointer disabled:opacity-60"
              >
                {isInstalled
                  ? dict.profile.pwaInstalled
                  : canInstall
                    ? dict.profile.pwaInstallBtn
                    : dict.profile.pwaInstallBtn}
              </button>
              <p className="text-xs text-ink-muted">{dict.profile.pwaHint}</p>
            </section>
          </div>
        </div>
      </div>

      <SosModal open={sosOpen} onClose={() => setSosOpen(false)} />
    </AppShell>
  );
}
