"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellRing,
  Check,
  Globe,
  LogOut,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { FamilyInviteCard } from "@/components/shared/FamilyInviteCard";
import type {
  AppLanguage,
  CaregiverOverviewPayload,
  CaregiverTimelineEvent,
  SharingCategory,
} from "@/lib/domain/types";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import { formatDateInTimezone, formatTimeInTimezone } from "@/lib/timezone";

export function CaregiverActivityTab({
  payload,
  lang,
  caregiverTz,
  initialFilter = "all",
  onFilterChange,
}: {
  payload: CaregiverOverviewPayload;
  lang: AppLanguage;
  caregiverTz: string;
  initialFilter?: string;
  onFilterChange?: (nextFilter: string) => void;
}) {
  const isBn = lang === "bn";
  const allowedFilters: ("all" | SharingCategory | "nudges")[] = [
    "all",
    "medicines",
    "meals",
    "games",
    "check_ins",
    "nudges",
  ];
  const validInitial: "all" | SharingCategory | "nudges" =
    allowedFilters.includes(initialFilter as "all" | SharingCategory | "nudges")
      ? (initialFilter as "all" | SharingCategory | "nudges")
      : "all";
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | SharingCategory | "nudges"
  >(validInitial);

  const filtered = payload.timeline.filter(
    (item) => categoryFilter === "all" || item.category === categoryFilter
  );

  // Group events by Caregiver local day
  const grouped = new Map<string, CaregiverTimelineEvent[]>();
  for (const item of filtered) {
    const dayLabel = formatDateInTimezone(item.timestampUtc, caregiverTz, lang);
    const list = grouped.get(dayLabel) ?? [];
    list.push(item);
    grouped.set(dayLabel, list);
  }

  const filterChips: {
    id: "all" | SharingCategory | "nudges";
    en: string;
    bn: string;
  }[] = [
    { id: "all", en: "All updates", bn: "সব আপডেট" },
    { id: "medicines", en: "Medicines", bn: "ওষুধ" },
    { id: "meals", en: "Meals", bn: "খাবার" },
    { id: "games", en: "Games", bn: "খেলা" },
    { id: "check_ins", en: "Check-ins", bn: "চেক-ইন" },
    { id: "nudges", en: "Reminders", bn: "রিমাইন্ডার" },
  ];

  return (
    <section className="space-y-5">
      <div className="bg-surface rounded-[22px] border border-border-soft p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-ink">
            {isBn ? "পরিবারের টাইমলাইন" : "Family Activity Timeline"}
          </h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            {isBn
              ? `সময় দেখানো হচ্ছে আপনার স্থানীয় সময় অনুযায়ী (${caregiverTz})`
              : `Grouped by your local day (${caregiverTz})`}
          </p>
        </div>

        <SlidingTrack
          variant="secondary-pills"
          roleMode="tablist"
          ariaLabel={isBn ? "আপডেট ফিল্টার" : "Filter timeline"}
          activeId={categoryFilter}
          onChange={(id) => {
            const next = id as "all" | SharingCategory | "nudges";
            setCategoryFilter(next);
            onFilterChange?.(next);
          }}
          items={filterChips.map((chip) => ({
            id: chip.id,
            label: isBn ? chip.bn : chip.en,
          }))}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-surface rounded-[22px] border border-border-soft p-8 text-center text-sm font-semibold text-ink-secondary">
          {isBn
            ? "এই ফিল্টারে এখনো কোনো অনুমোদিত কার্যক্রম নেই।"
            : "No consented activity events match this filter yet."}
        </div>
      ) : (
        Array.from(grouped.entries()).map(([day, events]) => (
          <div key={day} className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-secondary px-1">
              {day}
            </h3>
            <div className="bg-surface rounded-[22px] border border-border-soft divide-y divide-border-soft">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm sm:text-base font-bold text-ink">
                      {isBn ? ev.titleBn : ev.titleEn}
                    </p>
                    <p className="text-xs sm:text-sm text-ink-secondary">
                      {isBn ? ev.detailBn : ev.detailEn}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-bold text-[#C84400] block">
                      {formatTimeInTimezone(ev.timestampUtc, caregiverTz, lang)}
                    </span>
                    <span className="text-[11px] text-ink-muted block">
                      {ev.guardianName}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  );
}

export function CaregiverAlertsTab({
  payload,
  lang,
}: {
  payload: CaregiverOverviewPayload;
  lang: AppLanguage;
}) {
  const { refreshSessionAndData, notify } = useShongi();
  const isBn = lang === "bn";
  const [pushState, setPushState] = useState<string | null>(null);
  const [savingPrefId, setSavingPrefId] = useState<string | null>(null);

  async function handleMarkRead(id: string) {
    await fetch(`/api/notifications/${id}/read`, { method: "POST" });
    await refreshSessionAndData();
  }

  async function handleEnablePush() {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setPushState(
        isBn
          ? "এই ব্রাউজারে ওয়েব পুশ সমর্থিত নয় — অ্যাপের ভেতরের ইনবক্স ও লাইভ আপডেট সক্রিয় আছে।"
          : "Web Push is unsupported in this browser — in-app inbox and live updates remain active."
      );
      return;
    }

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      setPushState(
        isBn
          ? "ব্রাউজার পুশ চালুর জন্য NEXT_PUBLIC_VAPID_PUBLIC_KEY কনফিগার করা প্রয়োজন। অ্যাপ ইনবক্স সক্রিয় আছে।"
          : "Web Push requires NEXT_PUBLIC_VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY configuration. In-app inbox & SSE alerts work now."
      );
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setPushState(
        isBn
          ? "নোটিফিকেশন অনুমতি প্রত্যাখ্যান করা হয়েছে।"
          : "Notification permission was not granted."
      );
      return;
    }

    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: vapidKey,
    });
    const json = sub.toJSON();
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: json.keys,
      }),
    });
    setPushState(
      isBn ? "ওয়েব পুশ সাবস্ক্রিপশন সক্রিয় হয়েছে।" : "Web Push enabled for this browser."
    );
  }

  async function handleUpdatePref(
    guardianId: string,
    patch: {
      routineMode: "immediate" | "digest" | "muted";
      quietHoursEnabled: boolean;
      quietStartHhmm: string;
      quietEndHhmm: string;
    }
  ) {
    setSavingPrefId(guardianId);
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guardianId, ...patch }),
      });
      if (res.ok) {
        await refreshSessionAndData();
        notify(
          isBn ? "নোটিফিকেশন পছন্দ সংরক্ষিত হয়েছে।" : "Alert preference saved."
        );
      }
    } finally {
      setSavingPrefId(null);
    }
  }

  return (
    <section className="space-y-6">
      {/* Web Push Opt-in */}
      <div className="bg-surface rounded-[22px] border border-border-soft p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <h2 className="font-serif text-xl font-bold text-ink flex items-center gap-2">
            <BellRing className="h-5 w-5 text-[#C84400]" />
            <span>{isBn ? "বিজ্ঞপ্তি ও পুশ সেটিংস" : "Alerts & Push Notifications"}</span>
          </h2>
          <p className="text-xs sm:text-sm text-ink-secondary">
            {isBn
              ? "গোপনীয়তা সুরক্ষায় লক-স্ক্রিন পুশ বিজ্ঞপ্তিতে কোনো ব্যক্তিগত স্বাস্থ্য তথ্য দেখানো হয় না।"
              : "Lock-screen Web Push messages omit private health details and deep-link securely into Shongi."}
          </p>
          {pushState && (
            <p className="text-xs font-bold text-[#C84400] pt-1">{pushState}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleEnablePush()}
          className="min-h-12 px-5 rounded-2xl bg-[#C84400] text-white text-sm font-bold hover:bg-[#A83600] cursor-pointer"
        >
          {isBn ? "ওয়েব পুশ চালু করুন" : "Enable browser push"}
        </button>
      </div>

      {/* Per-Parent Routine Preferences */}
      {payload.availableParents.length > 0 && (
        <div className="bg-surface rounded-[22px] border border-border-soft p-5 space-y-4">
          <h3 className="font-bold text-base text-ink">
            {isBn
              ? "অভিভাবক অনুযায়ী রুটিন বিজ্ঞপ্তির ধরন"
              : "Per-Parent Routine Notification Preferences"}
          </h3>
          <div className="space-y-3">
            {payload.availableParents.map((p) => {
              const pref = payload.preferences.find(
                (item) => item.guardianId === p.id
              ) ?? {
                caregiverId: payload.profile.id,
                guardianId: p.id,
                routineMode: "immediate" as const,
                quietHoursEnabled: true,
                quietStartHhmm: "22:00",
                quietEndHhmm: "07:00",
              };
              const busy = savingPrefId === p.id;
              return (
                <div
                  key={p.id}
                  className="rounded-2xl bg-[#F6F6F6] border border-border-soft p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-sm text-ink">
                      {p.displayName} ({p.relationshipLabel})
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {isBn
                        ? "নীরব সময়েও জরুরি SOS সবসময় তাৎক্ষণিক আসবে।"
                        : "Urgent SOS always delivers immediately, even during quiet hours."}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`${p.displayName} routine notifications`}
                      disabled={busy}
                      value={pref.routineMode}
                      onChange={(e) =>
                        void handleUpdatePref(p.id, {
                          ...pref,
                          routineMode: e.target.value as
                            | "immediate"
                            | "digest"
                            | "muted",
                        })
                      }
                      className="min-h-11 rounded-xl bg-white border border-border-soft px-3 text-xs font-bold text-ink"
                    >
                      <option value="immediate">
                        {isBn ? "তাৎক্ষণিক" : "Immediate"}
                      </option>
                      <option value="digest">
                        {isBn ? "সংক্ষিপ্ত সারাংশ" : "Digest"}
                      </option>
                      <option value="muted">
                        {isBn ? "নীরব (শুধু SOS)" : "Muted (SOS only)"}
                      </option>
                    </select>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleUpdatePref(p.id, {
                          ...pref,
                          quietHoursEnabled: !pref.quietHoursEnabled,
                        })
                      }
                      className={`min-h-11 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                        pref.quietHoursEnabled
                          ? "bg-[#FF5900] text-white border-[#FF5900]"
                          : "bg-white text-ink border-border-soft"
                      }`}
                    >
                      {isBn
                        ? `নীরব সময় (${pref.quietStartHhmm}–${pref.quietEndHhmm})`
                        : `Quiet hours ${pref.quietHoursEnabled ? "On" : "Off"}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* In-app Inbox */}
      <div className="bg-surface rounded-[22px] border border-border-soft p-5 space-y-3">
        <h3 className="font-bold text-base text-ink flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#C84400]" />
          <span>{isBn ? "বিজ্ঞপ্তি ইনবক্স" : "Notification Inbox"}</span>
        </h3>

        {payload.notifications.length === 0 ? (
          <p className="text-sm text-ink-secondary py-4">
            {isBn ? "কোনো বিজ্ঞপ্তি নেই।" : "Your notification inbox is empty."}
          </p>
        ) : (
          <div className="divide-y divide-border-soft">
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
                      <span className="h-2 w-2 rounded-full bg-[#C84400]" />
                    )}
                    <p className="font-bold text-sm text-ink">
                      {isBn ? n.titleBn : n.titleEn}
                    </p>
                  </div>
                  <p className="text-xs sm:text-sm text-ink-secondary">
                    {isBn ? n.bodyBn : n.bodyEn}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {formatTimeInTimezone(
                      n.createdAtUtc,
                      payload.profile.timezone,
                      lang
                    )}
                  </p>
                </div>

                {!n.readAtUtc && (
                  <button
                    type="button"
                    onClick={() => void handleMarkRead(n.id)}
                    className="min-h-10 px-3 rounded-full bg-[#F6F6F6] border border-border-soft text-xs font-bold text-ink inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5 text-[#C84400]" />
                    <span>{isBn ? "পড়া হয়েছে" : "Mark read"}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function CaregiverFamilyTab({
  payload,
  lang,
}: {
  payload: CaregiverOverviewPayload;
  lang: AppLanguage;
}) {
  const isBn = lang === "bn";
  const dict = t(lang);

  return (
    <section className="space-y-6">
      <FamilyInviteCard
        pool={payload.pool}
        memberships={payload.memberships}
        invitations={payload.pendingInvitations}
        userRole="caregiver"
      />

      {payload.pendingGrants.length > 0 && (
        <div className="bg-surface rounded-[22px] border border-border-soft p-5 space-y-3">
          <h3 className="font-bold text-base text-ink flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#C84400]" />
            <span>
              {isBn
                ? "অভিভাবকের অনুমোদনের অপেক্ষায়"
                : "Parent Consent & Access Status"}
            </span>
          </h3>
          <div className="space-y-2.5">
            {payload.pendingGrants.map((g) => (
              <div
                key={g.id}
                className="rounded-2xl bg-[#F6F6F6] border border-border-soft p-3.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-sm text-ink">
                    {g.guardianName || "Parent"}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {dict.caregiver.pendingApprovalDesc}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-white border border-border-soft text-xs font-bold text-ink-secondary">
                  {g.status === "revoked"
                    ? dict.consent.revoked
                    : dict.consent.pending}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

const TIMEZONES = [
  "Asia/Dhaka",
  "Europe/London",
  "America/New_York",
  "America/Toronto",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Singapore",
  "Australia/Sydney",
];

export function CaregiverProfileTab({
  payload,
  lang,
}: {
  payload: CaregiverOverviewPayload;
  lang: AppLanguage;
}) {
  const router = useRouter();
  const {
    state,
    updateA11y,
    setLanguage,
    refreshSessionAndData,
    signOutReal,
    notify,
  } = useShongi();
  const isBn = lang === "bn";
  const [tz, setTz] = useState(payload.profile.timezone || "Asia/Dhaka");
  const [saving, setSaving] = useState(false);

  async function handleSaveTimezone(nextTz: string) {
    setTz(nextTz);
    setSaving(true);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: nextTz }),
      });
      if (res.ok) {
        await refreshSessionAndData();
        notify(isBn ? "সময় অঞ্চল আপডেট হয়েছে।" : "Timezone updated.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="max-w-2xl space-y-5">
      <div className="bg-surface rounded-[22px] border border-border-soft p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="px-2.5 py-1 rounded-full bg-[#FFF1E6] text-[#C84400] border border-[#F3D9C4] text-xs font-extrabold uppercase">
              {isBn ? "যত্নকারী" : "Caregiver"}
            </span>
            <h2 className="font-serif text-2xl font-bold text-ink mt-2">
              {payload.profile.displayName}
            </h2>
            <p className="text-sm text-ink-secondary">
              {payload.profile.relationshipLabel} · {payload.profile.email}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOutReal();
              router.replace("/welcome");
            }}
            className="min-h-12 px-4 rounded-2xl bg-[#F6F6F6] border border-border-soft text-sm font-bold text-danger inline-flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>{isBn ? "সাইন আউট" : "Sign out"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border-soft">
          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-ink flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-[#C84400]" />
              <span>{isBn ? "আপনার সময় অঞ্চল" : "Your timezone"}</span>
            </span>
            <select
              disabled={saving}
              value={tz}
              onChange={(e) => void handleSaveTimezone(e.target.value)}
              className="w-full min-h-12 rounded-2xl bg-[#F6F6F6] border border-border-soft px-3.5 text-sm font-semibold text-ink"
            >
              {!TIMEZONES.includes(tz) && <option value={tz}>{tz}</option>}
              {TIMEZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="text-sm font-bold text-ink block">
              {isBn ? "ভাষা" : "Language"}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLanguage("en")}
                className={`flex-1 min-h-12 rounded-2xl border text-sm font-bold cursor-pointer ${
                  lang === "en"
                    ? "bg-[#FF5900] text-white border-[#FF5900]"
                    : "bg-[#F6F6F6] border-border-soft text-ink"
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage("bn")}
                className={`flex-1 min-h-12 rounded-2xl border text-sm font-bold cursor-pointer ${
                  lang === "bn"
                    ? "bg-[#FF5900] text-white border-[#FF5900]"
                    : "bg-[#F6F6F6] border-border-soft text-ink"
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Accessibility settings */}
      <div className="bg-surface rounded-[22px] border border-border-soft p-5 sm:p-6 space-y-4">
        <h3 className="font-bold text-base text-ink flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[#C84400]" />
          <span>{isBn ? "সহজ পাঠ ও প্রদর্শন" : "Reading & Display Preferences"}</span>
        </h3>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => updateA11y({ largeText: !state.a11y.largeText })}
            className={`min-h-11 px-4 rounded-xl border text-xs font-bold cursor-pointer ${
              state.a11y.largeText
                ? "bg-[#C84400] text-white border-[#C84400]"
                : "bg-[#F6F6F6] border-border-soft text-ink"
            }`}
          >
            {isBn ? "বড় লেখা" : "Large text"}:{" "}
            {state.a11y.largeText ? "ON" : "OFF"}
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => updateA11y({ highContrast: !state.a11y.highContrast })}
              className={`min-h-11 px-4 rounded-xl border text-xs font-bold cursor-pointer ${
                state.a11y.highContrast
                  ? "bg-[#191919] text-white border-[#191919]"
                  : "bg-[#F4F4F4] border-[#EAEAEA] text-[#191919]"
              }`}
            >
              {isBn ? "উচ্চ কনট্রাস্ট" : "High contrast"}:{" "}
              {state.a11y.highContrast ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              onClick={() => updateA11y({ reducedMotion: !state.a11y.reducedMotion })}
              className={`min-h-11 px-4 rounded-xl border text-xs font-bold cursor-pointer ${
                state.a11y.reducedMotion
                  ? "bg-[#191919] text-white border-[#191919]"
                  : "bg-[#F4F4F4] border-[#EAEAEA] text-[#191919]"
              }`}
            >
              {isBn ? "কম অ্যানিমেশন" : "Reduced motion"}:{" "}
              {state.a11y.reducedMotion ? "ON" : "OFF"}
            </button>
        </div>
      </div>
    </section>
  );
}
