"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  NOTIFICATION_PRESET_MATRICES,
  type NotificationEventMatrix,
  type NotificationPreset,
} from "@/lib/domain/caregiver-types";
import type {
  AppLanguage,
  CaregiverOverviewPayload,
  NotificationPreference,
} from "@/lib/domain/types";
import { useShongi } from "@/lib/store";
import { formatTimeInTimezone } from "@/lib/timezone";

const MATRIX_GROUPS: {
  groupKey: "routine" | "action" | "emergency";
  titleEn: string;
  titleBn: string;
  items: { key: keyof NotificationEventMatrix; en: string; bn: string }[];
}[] = [
  {
    groupKey: "routine",
    titleEn: "Routine updates",
    titleBn: "দৈনন্দিন আপডেট",
    items: [
      { key: "medicines", en: "Medicine confirmations", bn: "ওষুধের নিশ্চিতকরণ" },
      { key: "meals", en: "Meal check-ins", bn: "খাবারের খোঁজ" },
      { key: "readings", en: "Blood sugar & health readings", bn: "সুগার ও স্বাস্থ্য রিডিং" },
      { key: "mood", en: "Mood check-ins", bn: "মনের অবস্থা" },
      { key: "photos", en: "Shared family photos", bn: "পরিবারের ছবি" },
      { key: "daily_digest", en: "Daily digest summary", bn: "দৈনিক সারাংশ" },
      { key: "weekly_digest", en: "Weekly summary", bn: "সাপ্তাহিক সারাংশ" },
    ],
  },
  {
    groupKey: "action",
    titleEn: "Action requests",
    titleBn: "করণীয় ও অনুসরণ",
    items: [
      { key: "appointments", en: "Doctor appointments & handovers", bn: "ডাক্তার অ্যাপয়েন্টমেন্ট" },
      { key: "refills", en: "Low stock & refill reminders", bn: "ওষুধের মজুত ও রিফিল" },
      { key: "family_messages", en: "Family messages & replies", bn: "পরিবারের বার্তা ও উত্তর" },
      { key: "inactivity_followup", en: "Optional inactivity follow-up", bn: "ঐচ্ছিক অনুপস্থিতি ফলো-আপ" },
    ],
  },
  {
    groupKey: "emergency",
    titleEn: "Emergencies",
    titleBn: "জরুরি সতর্কতা",
    items: [
      { key: "sos", en: "Emergency SOS alerts", bn: "জরুরি SOS সতর্কতা" },
    ],
  },
];

const TRAVEL_TIMEZONES = [
  "",
  "Asia/Dhaka",
  "Europe/London",
  "America/New_York",
  "America/Toronto",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
];

export function CaregiverAlertsView({
  payload,
  lang,
}: {
  payload: CaregiverOverviewPayload;
  lang: AppLanguage;
}) {
  const { refreshSessionAndData, notify } = useShongi();
  const isBn = lang === "bn";
  const [pushState, setPushState] = useState<string | null>(null);
  const [selfTestBusy, setSelfTestBusy] = useState(false);
  const [savingPrefId, setSavingPrefId] = useState<string | null>(null);
  const [expandedMatrixParent, setExpandedMatrixParent] = useState<
    string | null
  >(payload.availableParents[0]?.id ?? null);
  const [quietDrafts, setQuietDrafts] = useState<
    Record<string, { start: string; end: string }>
  >({});
  const quietTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  async function handleMarkRead(id: string) {
    try {
      const res = await fetch(`/api/notifications/${id}/read`, { method: "POST" });
      if (!res.ok) {
        notify(isBn ? "আপডেট করা যায়নি।" : "Could not mark notification as read.");
        return;
      }
      await refreshSessionAndData();
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    }
  }

  async function handleSafeSelfTest() {
    setSelfTestBusy(true);
    try {
      const res = await fetch("/api/notifications/self-test", {
        method: "POST",
      });
      if (res.ok) {
        await refreshSessionAndData();
        notify(
          isBn
            ? "নিরাপদ পরীক্ষামূলক বিজ্ঞপ্তি আপনার ইনবক্সে পাঠানো হয়েছে।"
            : "Safe self-test sent to your inbox only (no parent notified)."
        );
      } else {
        notify(
          isBn
            ? "পরীক্ষামূলক বিজ্ঞপ্তি পাঠানো যায়নি।"
            : "Could not send self-test notification."
        );
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই।" : "No connection.");
    } finally {
      setSelfTestBusy(false);
    }
  }

  async function handleEnablePush() {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      typeof Notification === "undefined"
    ) {
      setPushState(
        isBn
          ? "এই ব্রাউজারে ওয়েব পুশ সমর্থিত নয় — অ্যাপের ভেতরের ইনবক্স ও লাইভ আপডেট সক্রিয় আছে।"
          : "Web Push is unsupported on this device/browser — in-app inbox and live updates remain active."
      );
      return;
    }

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      setPushState(
        isBn
          ? "ওয়েব পুশের জন্য NEXT_PUBLIC_VAPID_PUBLIC_KEY কনফিগার করা প্রয়োজন। ইন-অ্যাপ ইনবক্স ও লাইভ আপডেট সক্রিয় আছে।"
          : "Browser push requires VAPID keys in environment settings. In-app inbox & realtime alerts are active now."
      );
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setPushState(
        isBn
          ? "ব্রাউজার নোটিফিকেশন অনুমতি প্রত্যাখ্যান করা হয়েছে। ব্রাউজার সেটিংস থেকে অনুমতি দিন অথবা ইন-অ্যাপ ইনবক্স ব্যবহার করুন।"
          : "Notification permission was denied. Enable it in browser settings or continue using your in-app inbox."
      );
      return;
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKey,
      });
      const json = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      if (!res.ok) {
        throw new Error(`Status ${res.status}`);
      }
      setPushState(
        isBn
          ? "ওয়েব পুশ সাবস্ক্রিপশন সক্রিয় হয়েছে। লক-স্ক্রিনে ব্যক্তিগত তথ্য লুকানো থাকবে।"
          : "Browser push enabled. Lock-screen previews keep private health details hidden."
      );
    } catch {
      setPushState(
        isBn
          ? "ওয়েব পুশ সক্রিয় করা যায়নি। অ্যাপের ইনবক্স ও লাইভ আপডেট সক্রিয় আছে।"
          : "Could not enable browser push right now. In-app inbox and live updates remain active."
      );
    }
  }

  async function savePref(pref: NotificationPreference) {
    setSavingPrefId(pref.guardianId);
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pref),
      });
      if (res.ok) {
        await refreshSessionAndData();
        notify(
          isBn ? "বিজ্ঞপ্তি পছন্দ সংরক্ষিত হয়েছে।" : "Notification preferences saved."
        );
      } else {
        notify(
          isBn ? "পছন্দ সংরক্ষণ করা যায়নি।" : "Could not save notification preferences."
        );
      }
    } finally {
      setSavingPrefId(null);
    }
  }

  return (
    <section className="space-y-6">
      {/* Delivery channels, lock-screen privacy & safe self-test */}
      <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 flex flex-wrap items-start justify-between gap-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="space-y-1.5 max-w-xl">
          <h2 className="text-xl font-semibold text-[#191919] flex items-center gap-2">
            <BellRing className="h-5 w-5 text-[#FF5900]" />
            <span>
              {isBn
                ? "বিজ্ঞপ্তি চ্যানেল ও গোপনীয়তা"
                : "Alert Channels & Lock-Screen Privacy"}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-[#626262] leading-relaxed">
            {isBn
              ? "সক্রিয় চ্যানেল: ইন-অ্যাপ ইনবক্স এবং লাইভ সিঙ্ক। লক-স্ক্রিন পুশ বার্তায় কখনো ওষুধের নাম, রোগ বা অবস্থান দেখানো হয় না। আপনার নিজস্ব সময় অঞ্চলে নীরব সময় ও সারাংশ চলে, আর অভিভাবকের সময় অঞ্চলে ওষুধের সূচী চলে।"
              : "Active channels: In-app inbox & live sync. Lock-screen push previews omit medicine names, symptoms, and locations by default. Care schedules run in your parent's timezone while your quiet hours & digests follow your own timezone."}
          </p>
          {pushState && (
            <p
              role="status"
              className="text-xs font-bold text-[#C84400] pt-1"
            >
              {pushState}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selfTestBusy}
            onClick={() => void handleSafeSelfTest()}
            data-testid="alerts-self-test-btn"
            className="min-h-12 px-4 rounded-[14px] bg-[#FFF1E6] border border-[#F3D9C4] text-[#C84400] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {selfTestBusy
                ? isBn
                  ? "পাঠানো হচ্ছে..."
                  : "Sending..."
                : isBn
                  ? "নিরাপদ স্ব-পরীক্ষা"
                  : "Send safe self-test"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleEnablePush()}
            className="kivo-primary-cta min-h-12 px-4 rounded-[14px] text-xs sm:text-sm font-bold cursor-pointer"
          >
            {isBn ? "ব্রাউজার পুশ চালু করুন" : "Enable browser push"}
          </button>
        </div>
      </div>

      {/* Per-Parent Presets, Event Matrix, Quiet Hours & Explicit Emergency Setting */}
      {payload.availableParents.length > 0 && (
        <div className="space-y-4">
          {payload.availableParents.map((p) => {
            const existing = payload.preferences.find(
              (item) => item.guardianId === p.id
            );
            const pref: NotificationPreference = existing ?? {
              caregiverId: payload.profile.id,
              guardianId: p.id,
              routineMode: "immediate",
              quietHoursEnabled: true,
              quietStartHhmm: "22:00",
              quietEndHhmm: "07:00",
              preset: "balanced",
              eventMatrix: { ...NOTIFICATION_PRESET_MATRICES.balanced },
              emergencyBypassQuiet: true,
              digestTimeHhmm: "20:00",
              travelTimezone: "",
            };
            const matrix =
              pref.eventMatrix ?? NOTIFICATION_PRESET_MATRICES.balanced;
            const preset = pref.preset ?? "balanced";
            const busy = savingPrefId === p.id;
            const expanded = expandedMatrixParent === p.id;

            return (
              <div
                key={p.id}
                data-testid={`alert-pref-${p.id}`}
                className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-base sm:text-lg text-[#191919]">
                      {p.displayName}{" "}
                      <span className="font-normal text-[#626262]">
                        ({p.relationshipLabel} · {p.timezone})
                      </span>
                    </h3>
                    <p className="text-xs text-[#626262] mt-0.5">
                      {(() => {
                        const presetLabel =
                          preset === "essential"
                            ? isBn
                              ? "জরুরি মাত্র"
                              : "Essential"
                            : preset === "balanced"
                              ? isBn
                                ? "সুষম"
                                : "Balanced"
                              : preset === "detailed"
                                ? isBn
                                  ? "বিস্তারিত"
                                  : "Detailed"
                                : isBn
                                  ? "নিজস্ব"
                                  : "Custom";
                        return isBn
                          ? `সক্রিয় প্রিসেট: ${presetLabel} · নীরব সময় (${pref.travelTimezone || payload.profile.timezone}): ${pref.quietHoursEnabled ? `${pref.quietStartHhmm}–${pref.quietEndHhmm}` : "বন্ধ"}`
                          : `Active preset: ${presetLabel} · Quiet hours (${pref.travelTimezone || payload.profile.timezone}): ${pref.quietHoursEnabled ? `${pref.quietStartHhmm}–${pref.quietEndHhmm}` : "Off"}`;
                      })()}
                    </p>
                  </div>

                  {/* Preset Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "essential", en: "Essential", bn: "জরুরি মাত্র" },
                        { id: "balanced", en: "Balanced", bn: "সুষম" },
                        { id: "detailed", en: "Detailed", bn: "বিস্তারিত" },
                        { id: "custom", en: "Custom", bn: "নিজস্ব" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const nextMatrix =
                            opt.id === "custom"
                              ? matrix
                              : { ...NOTIFICATION_PRESET_MATRICES[opt.id] };
                          void savePref({
                            ...pref,
                            preset: opt.id as NotificationPreset,
                            eventMatrix: nextMatrix,
                          });
                        }}
                        className={`min-h-10 px-3 rounded-[12px] border text-xs font-bold cursor-pointer ${
                          preset === opt.id
                            ? "bg-[#FF5900] text-white border-[#FF5900]"
                            : "bg-[#F6F6F6] text-[#191919] border-[#EAEAEA]"
                        }`}
                      >
                        {isBn ? opt.bn : opt.en}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Routine Delivery, Quiet Hours & Temporary Travel Timezone */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <label className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-3 space-y-1.5 block">
                    <span className="font-bold text-[#191919] block">
                      {isBn ? "রুটিন ডেলিভারি" : "Routine delivery"}
                    </span>
                    <select
                      disabled={busy}
                      value={pref.routineMode}
                      onChange={(e) =>
                        void savePref({
                          ...pref,
                          routineMode: e.target.value as
                            | "immediate"
                            | "digest"
                            | "muted",
                        })
                      }
                      className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5 text-xs font-semibold text-[#191919]"
                    >
                      <option value="immediate">
                        {isBn ? "তাৎক্ষণিক" : "Immediate"}
                      </option>
                      <option value="digest">
                        {isBn ? "দৈনিক সারাংশ" : "Daily digest"}
                      </option>
                      <option value="muted">
                        {isBn ? "রুটিন নীরব (SOS চালু)" : "Muted (SOS stays on)"}
                      </option>
                    </select>
                  </label>

                  <div className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#191919] flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#FF5900]" />
                        <span>{isBn ? "রাতের নীরব সময়" : "Quiet hours"}</span>
                      </span>
                      <input
                        type="checkbox"
                        aria-label={isBn ? "রাতের নীরব সময় চালু করুন" : "Enable quiet hours"}
                        disabled={busy}
                        checked={pref.quietHoursEnabled}
                        onChange={(e) =>
                          void savePref({
                            ...pref,
                            quietHoursEnabled: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-[#FF5900]"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        aria-label={isBn ? "নীরব সময় শুরু" : "Quiet hours start"}
                        disabled={!pref.quietHoursEnabled}
                        value={quietDrafts[p.id]?.start ?? pref.quietStartHhmm}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          const nextEnd = quietDrafts[p.id]?.end ?? pref.quietEndHhmm;
                          setQuietDrafts((prev) => ({
                            ...prev,
                            [p.id]: { start: nextStart, end: nextEnd },
                          }));
                          if (quietTimersRef.current[p.id]) {
                            clearTimeout(quietTimersRef.current[p.id]);
                          }
                          quietTimersRef.current[p.id] = setTimeout(() => {
                            void savePref({
                              ...pref,
                              quietStartHhmm: nextStart,
                              quietEndHhmm: nextEnd,
                            });
                          }, 450);
                        }}
                        className="flex-1 min-h-9 rounded-[8px] bg-white border border-[#EAEAEA] px-2 text-xs"
                      />
                      <span>–</span>
                      <input
                        type="time"
                        aria-label={isBn ? "নীরব সময় শেষ" : "Quiet hours end"}
                        disabled={!pref.quietHoursEnabled}
                        value={quietDrafts[p.id]?.end ?? pref.quietEndHhmm}
                        onChange={(e) => {
                          const nextEnd = e.target.value;
                          const nextStart = quietDrafts[p.id]?.start ?? pref.quietStartHhmm;
                          setQuietDrafts((prev) => ({
                            ...prev,
                            [p.id]: { start: nextStart, end: nextEnd },
                          }));
                          if (quietTimersRef.current[p.id]) {
                            clearTimeout(quietTimersRef.current[p.id]);
                          }
                          quietTimersRef.current[p.id] = setTimeout(() => {
                            void savePref({
                              ...pref,
                              quietStartHhmm: nextStart,
                              quietEndHhmm: nextEnd,
                            });
                          }, 450);
                        }}
                        className="flex-1 min-h-9 rounded-[8px] bg-white border border-[#EAEAEA] px-2 text-xs"
                      />
                    </div>
                  </div>

                  <label className="rounded-[16px] bg-[#F8F8F8] border border-[#EAEAEA] p-3 space-y-1.5 block">
                    <span className="font-bold text-[#191919] block">
                      {isBn ? "ভ্রমণকালীন সময় অঞ্চল" : "Temporary travel timezone"}
                    </span>
                    <select
                      disabled={busy}
                      value={pref.travelTimezone ?? ""}
                      onChange={(e) =>
                        void savePref({
                          ...pref,
                          travelTimezone: e.target.value,
                        })
                      }
                      className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5 text-xs font-semibold text-[#191919]"
                    >
                      <option value="">
                        {isBn
                          ? `ডিফল্ট (${payload.profile.timezone})`
                          : `Default (${payload.profile.timezone})`}
                      </option>
                      {TRAVEL_TIMEZONES.filter(Boolean).map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Explicit Emergency Setting Separate from Routine Quiet Hours */}
                <div className="rounded-[16px] bg-[#FFF5F5] border border-[#F5C2C2] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2 max-w-xl">
                    <ShieldAlert className="h-4 w-4 text-[#C62828] shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-bold text-[#9B1C1C]">
                        {isBn
                          ? "জরুরি SOS নীরব সময়েও তাৎক্ষণিক আসবে"
                          : "Emergency SOS bypasses routine quiet hours"}
                      </p>
                      <p className="text-[#7F1D1D]">
                        {isBn
                          ? "রুটিন বিজ্ঞপ্তি নীরব করলেও SOS কখনো নীরবে বন্ধ হয় না।"
                          : "Routine muting never silences urgent SOS alerts unless you explicitly disable this."}
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={busy}
                    aria-label={`${p.displayName} SOS bypass quiet hours`}
                    checked={pref.emergencyBypassQuiet ?? true}
                    onChange={(e) =>
                      void savePref({
                        ...pref,
                        emergencyBypassQuiet: e.target.checked,
                      })
                    }
                    className="h-5 w-5 accent-[#C62828]"
                  />
                </div>

                {/* Expandable Event Matrix */}
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedMatrixParent(expanded ? null : p.id)
                    }
                    className="min-h-10 px-3 rounded-[10px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>
                      {isBn
                        ? "ইভেন্ট ম্যাট্রিক্স কাস্টমাইজ করুন"
                        : "Customize event matrix"}
                    </span>
                    {expanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {expanded && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
                      {MATRIX_GROUPS.map((group) => (
                        <div
                          key={group.groupKey}
                          className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5 space-y-2"
                        >
                          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C84400]">
                            {isBn ? group.titleBn : group.titleEn}
                          </p>
                          <div className="space-y-2">
                            {group.items.map((item) => (
                              <label
                                key={item.key}
                                className="flex items-center justify-between gap-2 text-xs text-[#191919] cursor-pointer"
                              >
                                <span>{isBn ? item.bn : item.en}</span>
                                <input
                                  type="checkbox"
                                  disabled={busy}
                                  checked={Boolean(matrix[item.key])}
                                  onChange={(e) => {
                                    const nextMatrix: NotificationEventMatrix =
                                      {
                                        ...matrix,
                                        [item.key]: e.target.checked,
                                      };
                                    void savePref({
                                      ...pref,
                                      preset: "custom",
                                      eventMatrix: nextMatrix,
                                    });
                                  }}
                                  className="h-4 w-4 accent-[#FF5900]"
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-app Notification Inbox */}
      <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#FF5900]" />
          <span>{isBn ? "বিজ্ঞপ্তি ইনবক্স" : "Notification Inbox"}</span>
        </h3>

        {payload.notifications.length === 0 ? (
          <p className="text-sm text-[#626262] py-4">
            {isBn ? "কোনো বিজ্ঞপ্তি নেই।" : "Your notification inbox is empty."}
          </p>
        ) : (
          <div className="divide-y divide-[#EAEAEA]">
            {payload.notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3.5 flex flex-wrap items-start justify-between gap-3 ${
                  n.readAtUtc ? "opacity-75" : ""
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    {!n.readAtUtc && (
                      <span className="h-2 w-2 rounded-full bg-[#FF5900] shrink-0" />
                    )}
                    <p className="font-bold text-sm text-[#191919]">
                      {isBn ? n.titleBn : n.titleEn}
                    </p>
                    {n.priority === "urgent" && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FDECEC] text-[#C62828] text-[10px] font-extrabold uppercase">
                        {isBn ? "জরুরি" : "Urgent"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-[#626262]">
                    {isBn ? n.bodyBn : n.bodyEn}
                  </p>
                  <p className="text-[11px] text-[#727272]">
                    {formatTimeInTimezone(
                      n.createdAtUtc,
                      payload.profile.timezone,
                      lang
                    )}
                    {n.deliveryStatus === "muted"
                      ? isBn
                        ? " · নীরব সময়ে ইনবক্সে সংরক্ষিত"
                        : " · Saved quietly during quiet hours"
                      : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {n.deepLink && n.deepLink.startsWith("/caregiver") && (
                    <Link
                      href={n.deepLink}
                      className="min-h-10 px-3 rounded-full bg-[#FFF1E6] text-[#C84400] text-xs font-bold inline-flex items-center"
                    >
                      {isBn ? "খুলুন" : "Open"}
                    </Link>
                  )}
                  {!n.readAtUtc && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id)}
                      className="min-h-10 px-3 rounded-full bg-[#F4F4F4] border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5 text-[#FF5900]" />
                      <span>{isBn ? "পড়া হয়েছে" : "Mark read"}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
