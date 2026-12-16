"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  Bell,
  Clock,
  Gamepad2,
  HeartHandshake,
  Lock,
  Phone,
  Pill,
  Plus,
  Send,
  Sparkles,
  UserPlus,
  Utensils,
} from "lucide-react";
import { CaregiverChoiceIllustration } from "@/components/illustrations/BrandArtwork";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { Modal } from "@/components/ui/Modal";
import type {
  CaregiverParentSummary,
  DoseCorrection,
  DoseOccurrence,
  MealLog,
} from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import {
  formatDateInTimezone,
  formatTimeInTimezone,
  formatTimezoneDiffLabel,
  isGameActivelyPlaying,
} from "@/lib/timezone";
import { FamilyGardenCard } from "@/features/today/FamilyGardenCard";
import { FamilyMomentsCard } from "@/features/today/FamilyMomentsCard";
import { resolveDayPeriod } from "@/features/today/TodayGreeting";
import { TodaysMemoryFrame } from "@/features/today/TodaysMemoryFrame";
import { useTodayHub } from "@/features/today/useTodayHub";
import { CaregiverMedicinesSection } from "@/features/medicines/CaregiverMedicinesSection";
import { CaregiverFamilyConnectionSection } from "@/features/adda/CaregiverFamilyConnectionSection";
import { CaregiverShell, type CaregiverTab } from "./CaregiverShell";
import { CaregiverSosPanel } from "./CaregiverSosPanel";
import {
  CaregiverActivityTab,
  CaregiverAlertsTab,
  CaregiverFamilyTab,
  CaregiverProfileTab,
} from "./CaregiverTabsSecondary";

type InspectedRecord =
  | {
      kind: "dose";
      parentName: string;
      tz: string;
      dose: DoseOccurrence;
      corrections: DoseCorrection[];
    }
  | { kind: "meal"; parentName: string; tz: string; meal: MealLog };

export function CaregiverDashboard({
  activeTab,
  onSelectTab,
}: {
  activeTab: CaregiverTab;
  onSelectTab: (tab: CaregiverTab) => void;
}) {
  const router = useRouter();
  const {
    sessionProfile,
    caregiverData,
    syncStatus,
    refreshSessionAndData,
    acknowledgeSos,
    resolveSos,
    notify,
  } = useShongi();

  const {
    hub: todayHub,
    sendMoment,
    patchMoment,
    uploadMemory,
    patchMemory,
    removeMemory,
  } = useTodayHub();

  const [selectedParentId, setSelectedParentId] = useState<string>("all");
  const [nowMs, setNowMs] = useState<number>(0);
  const [inspected, setInspected] = useState<InspectedRecord | null>(null);
  const [nudgeBusyKey, setNudgeBusyKey] = useState<string | null>(null);
  const [nudgeFeedback, setNudgeFeedback] = useState<string | null>(null);
  const [nudgeError, setNudgeError] = useState<string | null>(null);

  // Unconnected Caregiver actions
  const [creatingPool, setCreatingPool] = useState(false);
  const [newPoolName, setNewPoolName] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [joinCodeError, setJoinCodeError] = useState<string | null>(null);

  useEffect(() => {
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      clearTimeout(init);
      clearInterval(interval);
    };
  }, []);

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);
  const caregiverTz = sessionProfile?.timezone ?? "Asia/Dhaka";

  // Loading state
  if (!caregiverData && syncStatus !== "error") {
    return (
      <CaregiverShell activeTab={activeTab} onSelectTab={onSelectTab}>
        <div className="space-y-4">
          <div className="h-28 rounded-[22px] bg-white border border-border-soft animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 h-64 rounded-[22px] bg-white border border-border-soft animate-pulse" />
            <div className="lg:col-span-4 h-64 rounded-[22px] bg-white border border-border-soft animate-pulse" />
          </div>
        </div>
      </CaregiverShell>
    );
  }

  // Error with no cached payload
  if (!caregiverData) {
    return (
      <CaregiverShell activeTab={activeTab} onSelectTab={onSelectTab}>
        <div className="bg-surface rounded-[24px] border border-border-soft p-8 text-center space-y-4 max-w-lg mx-auto my-8">
          <AlertCircle className="h-10 w-10 text-danger mx-auto" />
          <h1 className="font-serif text-2xl font-bold text-ink">
            {isBn ? "তথ্য লোড করা যায়নি" : "Unable to load family workspace"}
          </h1>
          <p className="text-sm text-ink-secondary">
            {isBn
              ? "দয়া করে আপনার ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।"
              : "Please check your connection and try refreshing."}
          </p>
          <button
            type="button"
            onClick={() => void refreshSessionAndData()}
            className="kivo-primary-cta min-h-12 px-6 rounded-[14px] font-bold text-sm cursor-pointer"
          >
            {isBn ? "আবার চেষ্টা করুন" : "Retry loading"}
          </button>
        </div>
      </CaregiverShell>
    );
  }

  const availableParents = caregiverData.availableParents;
  const effectiveSelectedId =
    selectedParentId !== "all" &&
    availableParents.some((p) => p.id === selectedParentId)
      ? selectedParentId
      : "all";

  const visibleParents =
    effectiveSelectedId === "all"
      ? caregiverData.parents
      : caregiverData.parents.filter(
          (p) => p.guardian.id === effectiveSelectedId
        );

  const visibleTimeline =
    effectiveSelectedId === "all"
      ? caregiverData.timeline
      : caregiverData.timeline.filter(
          (ev) => ev.guardianId === effectiveSelectedId
        );

  const filteredPayload = {
    ...caregiverData,
    parents: visibleParents,
    timeline: visibleTimeline,
  };

  const unreadCount = caregiverData.notifications.filter(
    (n) => !n.readAtUtc
  ).length;

  async function handleSelectParent(parentId: string) {
    setSelectedParentId(parentId);
    // Request scoped overview to ensure server-side filter consistency
    try {
      const url =
        parentId === "all"
          ? "/api/caregiver/overview"
          : `/api/caregiver/overview?parent=${encodeURIComponent(parentId)}`;
      await fetch(url);
    } catch {
      // handled gracefully by reactive state
    }
  }

  async function handleCreatePoolQuick(e: React.FormEvent) {
    e.preventDefault();
    setCreatingPool(true);
    try {
      const res = await fetch("/api/pools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name:
            newPoolName.trim() ||
            `${sessionProfile?.displayName || "Family"}'s Family Pool`,
        }),
      });
      if (res.ok) {
        setNewPoolName("");
        await refreshSessionAndData();
        onSelectTab("family");
        notify(isBn ? "ফ্যামিলি পুল তৈরি হয়েছে।" : "Family Pool created.");
      }
    } finally {
      setCreatingPool(false);
    }
  }

  function handleJoinByCodeQuick(e: React.FormEvent) {
    e.preventDefault();
    setJoinCodeError(null);
    const clean = joinCodeInput.trim();
    if (!clean) {
      setJoinCodeError(isBn ? "আমন্ত্রণ কোড লিখুন।" : "Enter an invite code.");
      return;
    }
    router.push(`/join?code=${encodeURIComponent(clean)}`);
  }

  async function handleSendNudge(
    guardianId: string,
    presetKey: "check_in" | "medicine_gentle" | "water_meal" | "call_soon"
  ) {
    setNudgeBusyKey(`${guardianId}:${presetKey}`);
    setNudgeError(null);
    setNudgeFeedback(null);
    try {
      const res = await fetch("/api/caregiver/nudges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guardianId, presetKey }),
      });
      const data = (await res.json()) as {
        error?: string;
        deferredForQuietHours?: boolean;
      };
      if (!res.ok) {
        setNudgeError(
          data.error ||
            (isBn ? "রিমাইন্ডার পাঠানো যায়নি।" : "Could not send reminder.")
        );
        return;
      }
      setNudgeFeedback(
        data.deferredForQuietHours
          ? isBn
            ? "সংরক্ষিত হয়েছে — অভিভাবকের নীরব সময়ের পর পুশ পাঠানো হবে।"
            : "Saved — scheduled gently outside parent quiet hours."
          : isBn
            ? "রিমাইন্ডার পাঠানো হয়েছে।"
            : "Gentle reminder sent."
      );
      await refreshSessionAndData();
    } catch {
      setNudgeError(isBn ? "নেটওয়ার্ক সমস্যা।" : "Network error sending nudge.");
    } finally {
      setNudgeBusyKey(null);
    }
  }

  const todayLabel =
    nowMs > 0
      ? formatDateInTimezone(new Date(nowMs), caregiverTz, lang)
      : isBn
        ? "আজ"
        : "Today";

  return (
    <CaregiverShell activeTab={activeTab} onSelectTab={onSelectTab}>
      <div className="space-y-6">
        {/* Top Header */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C84400]">
              <span className="h-2 w-2 rounded-full bg-[#FF5900]" aria-hidden="true" />
              <span>{caregiverData.pool?.name || dict.caregiver.title}</span>
            </p>
            <h1 className="text-[clamp(1.75rem,3.6vw,2.6rem)] font-normal tracking-[-0.04em] text-[#191919] leading-[1.08] mt-1">
              {activeTab === "overview"
                ? isBn
                  ? "এখন কি কারও সাহায্য প্রয়োজন?"
                  : "Does anyone need you right now?"
                : dict.caregiverNav[activeTab]}
            </h1>
            <p className="text-xs sm:text-sm text-[#626262] mt-1">
              {todayLabel} · {caregiverTz}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sliding Parent Switcher */}
            {availableParents.length > 0 && (
              <SlidingTrack
                variant="header-rail"
                roleMode="tablist"
                ariaLabel={isBn ? "অভিভাবক নির্বাচন" : "Filter by parent"}
                activeId={effectiveSelectedId}
                onChange={(id) => void handleSelectParent(id)}
                items={[
                  { id: "all", label: dict.caregiver.allParents },
                  ...availableParents.map((p) => ({
                    id: p.id,
                    label: p.displayName,
                  })),
                ]}
              />
            )}

            <button
              type="button"
              onClick={() => onSelectTab("alerts")}
              className="min-h-11 px-3.5 rounded-[14px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-2 cursor-pointer"
            >
              <Bell className="h-4 w-4 text-[#FF5900]" />
              <span>
                {unreadCount > 0
                  ? isBn
                    ? `${unreadCount}টি নতুন বিজ্ঞপ্তি`
                    : `${unreadCount} unread`
                  : isBn
                    ? "বিজ্ঞপ্তি"
                    : "Inbox"}
              </span>
            </button>
          </div>
        </header>

        {/* Active SOS Priority Panel: ALWAYS visible for all emergency-approved parents */}
        <CaregiverSosPanel
          incidents={caregiverData.activeSosIncidents}
          lang={lang}
          nowMs={nowMs}
          onAcknowledge={async (id) => {
            await acknowledgeSos(id);
          }}
          onResolve={async (id) => {
            await resolveSos(id);
          }}
        />

        {/* Secondary Tabs */}
        {activeTab === "activity" && (
          <CaregiverActivityTab
            payload={filteredPayload}
            lang={lang}
            caregiverTz={caregiverTz}
          />
        )}
        {activeTab === "alerts" && (
          <CaregiverAlertsTab payload={caregiverData} lang={lang} />
        )}
        {activeTab === "family" && (
          <CaregiverFamilyTab payload={caregiverData} lang={lang} />
        )}
        {activeTab === "profile" && (
          <CaregiverProfileTab payload={caregiverData} lang={lang} />
        )}

        {/* Overview Tab */}
        {activeTab === "overview" && (
          <>
            {/* Unconnected Caregiver Screen */}
            {!caregiverData.pool && (
              <section className="bg-surface rounded-[24px] border border-border-soft p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-5 flex justify-center">
                  <CaregiverChoiceIllustration className="w-56 h-auto" />
                </div>
                <div className="lg:col-span-7 space-y-5">
                  <div className="space-y-2">
                    <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink">
                      {dict.caregiver.noPoolTitle}
                    </h2>
                    <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
                      {dict.caregiver.noPoolDesc}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <form
                      onSubmit={(e) => void handleCreatePoolQuick(e)}
                      className="rounded-[20px] kivo-stipple border border-[#EAEAEA] p-4 space-y-2.5"
                    >
                      <p className="font-bold text-sm text-[#191919] flex items-center gap-1.5">
                        <Plus className="h-4 w-4 text-[#FF5900]" />
                        <span>{dict.caregiver.createPool}</span>
                      </p>
                      <input
                        value={newPoolName}
                        onChange={(e) => setNewPoolName(e.target.value)}
                        placeholder={
                          isBn
                            ? "যেমন: রহমান পরিবার"
                            : "e.g. Rahman Family"
                        }
                        className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm text-[#191919]"
                      />
                      <button
                        type="submit"
                        disabled={creatingPool}
                        className="kivo-primary-cta w-full min-h-12 rounded-[14px] font-bold text-sm cursor-pointer disabled:opacity-50"
                      >
                        {creatingPool
                          ? isBn
                            ? "তৈরি হচ্ছে..."
                            : "Creating..."
                          : dict.caregiver.createPool}
                      </button>
                    </form>

                    <form
                      onSubmit={(e) => void handleJoinByCodeQuick(e)}
                      className="rounded-[20px] bg-[#FFF7F1] border border-[#F3D9C4] p-4 space-y-2.5"
                    >
                      <p className="font-bold text-sm text-[#191919] flex items-center gap-1.5">
                        <UserPlus className="h-4 w-4 text-[#FF5900]" />
                        <span>{dict.caregiver.joinByCode}</span>
                      </p>
                      <input
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value)}
                        placeholder="ABCD-2345"
                        className="w-full min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm font-mono uppercase text-[#191919]"
                      />
                      {joinCodeError && (
                        <p className="text-xs text-[#C62828] font-semibold">
                          {joinCodeError}
                        </p>
                      )}
                      <button
                        type="submit"
                        className="w-full min-h-12 rounded-[14px] bg-[#191919] hover:bg-[#2B2B2B] text-white font-bold text-sm cursor-pointer"
                      >
                        {isBn ? "কোড যাচাই করুন" : "Continue with code"}
                      </button>
                    </form>
                  </div>
                </div>
              </section>
            )}

            {/* Pool exists, waiting for Parent approval or connection */}
            {caregiverData.pool && availableParents.length === 0 && (
              <section className="bg-surface rounded-[24px] border border-border-soft p-6 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 max-w-xl">
                    <h2 className="font-serif text-2xl font-bold text-ink">
                      {caregiverData.pendingGrants.length > 0
                        ? dict.caregiver.pendingApprovalTitle
                        : isBn
                          ? "এখনো কোনো অভিভাবক যুক্ত হননি"
                          : "No parent connected yet"}
                    </h2>
                    <p className="text-sm text-ink-secondary">
                      {caregiverData.pendingGrants.length > 0
                        ? dict.caregiver.pendingApprovalDesc
                        : isBn
                          ? "বাবা বা মা-কে আমন্ত্রণ পাঠান অথবা তাঁদের পাঠানো আমন্ত্রণ কোড ব্যবহার করুন।"
                          : "Send a Guardian invitation to Ma or Baba from the Family tab, or redeem their code."}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectTab("family")}
                      className="kivo-primary-cta min-h-12 px-5 rounded-[14px] font-bold text-sm cursor-pointer"
                    >
                      {isBn ? "মা বা বাবাকে আমন্ত্রণ জানান" : "Invite a parent"}
                    </button>
                    <Link
                      href="/join"
                      className="min-h-12 px-5 rounded-[14px] bg-[#F4F4F4] border border-[#EAEAEA] text-[#191919] font-bold text-sm inline-flex items-center"
                    >
                      {dict.caregiver.joinByCode}
                    </Link>
                  </div>
                </div>
              </section>
            )}

            {/* Connected Parents Overview */}
            {availableParents.length > 0 && (
              <div className="space-y-6">
                {/* Compact Summary Cards in All view */}
                {effectiveSelectedId === "all" && (
                  <section
                    aria-label={isBn ? "অভিভাবকদের সংক্ষিপ্ত অবস্থা" : "Connected parent summaries"}
                    className="grid grid-cols-1 xl:grid-cols-2 gap-4"
                  >
                    {visibleParents.map((p) => {
                      const tzDiff = formatTimezoneDiffLabel(
                        p.guardian.timezone,
                        caregiverTz,
                        lang
                      );
                      const doseCount = p.doses?.length ?? 0;
                      const confirmedCount =
                        p.doses?.filter((d) => d.derivedState === "confirmed")
                          .length ?? 0;
                      const dueOrOverdueCount =
                        p.doses?.filter(
                          (d) =>
                            d.derivedState === "overdue" ||
                            d.derivedState === "upcoming"
                        ).length ?? 0;
                      const nextUpcoming = p.doses?.find(
                        (d) => d.derivedState === "upcoming"
                      );

                      return (
                        <article
                          key={p.guardian.id}
                          className="kivo-peach-bloom rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_18px_rgba(25,25,25,0.03)]"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                style={{
                                  backgroundColor:
                                    p.guardian.avatarColor || "#FFF1E6",
                                }}
                                className="h-12 w-12 rounded-2xl flex items-center justify-center font-bold text-lg text-[#191919] shrink-0 border border-[#EAEAEA]"
                              >
                                {p.guardian.displayName.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <h2 className="text-xl font-semibold tracking-tight text-[#191919] truncate">
                                  {p.guardian.displayName}{" "}
                                  <span className="text-sm font-normal text-[#626262]">
                                    ({p.guardian.relationshipLabel})
                                  </span>
                                </h2>
                                <p className="text-xs text-[#626262]">
                                  {nowMs > 0
                                    ? formatTimeInTimezone(
                                        new Date(nowMs).toISOString(),
                                        p.guardian.timezone,
                                        lang
                                      )
                                    : p.guardian.localDate}{" "}
                                  ({p.guardian.timezone})
                                  {tzDiff ? ` · ${tzDiff}` : ""}
                                </p>
                              </div>
                            </div>

                            {p.guardian.phone && (
                              <a
                                href={safeTelHref(p.guardian.phone)}
                                className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] hover:border-[#FF5900] inline-flex items-center gap-1.5 shrink-0"
                              >
                                <Phone className="h-3.5 w-3.5 text-[#FF5900]" />
                                <span>{dict.caregiver.callParent}</span>
                              </a>
                            )}
                          </div>

                          <div className="kivo-stipple rounded-[18px] border border-[#EAEAEA] px-3.5 py-2.5 text-xs sm:text-sm space-y-1">
                            <p className="font-bold text-[#191919]">
                              {isBn
                                ? p.lastConfirmedActivityLabelBn
                                : p.lastConfirmedActivityLabelEn}
                            </p>
                            {p.grant.shareMedicines && doseCount > 0 && (
                              <p className="text-[#626262]">
                                {isBn
                                  ? `${doseCount}টির মধ্যে ${confirmedCount}টি ডোজ নিশ্চিত`
                                  : `${confirmedCount} of ${doseCount} doses confirmed`}
                                {nextUpcoming
                                  ? isBn
                                    ? ` · পরবর্তী ${formatTimeInTimezone(
                                        nextUpcoming.scheduledForUtc,
                                        p.guardian.timezone,
                                        "bn"
                                      )}`
                                    : ` · next at ${formatTimeInTimezone(
                                        nextUpcoming.scheduledForUtc,
                                        p.guardian.timezone,
                                        "en"
                                      )}`
                                  : ""}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#626262] font-semibold">
                              {dueOrOverdueCount > 0
                                ? isBn
                                  ? `${dueOrOverdueCount}টি ডোজ বাকি`
                                  : `${dueOrOverdueCount} dose(s) remaining today`
                                : isBn
                                  ? "সর্বশেষ অবস্থা আপ-টু-ডেট"
                                  : "Feed synced"}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleSelectParent(p.guardian.id)}
                              className="font-bold text-[#C84400] hover:underline cursor-pointer"
                            >
                              {isBn ? "বিস্তারিত দেখুন →" : "Focus parent →"}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </section>
                )}

                {/* Main 12-Column Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left 8 Columns: Daily Parent Records */}
                  <div className="lg:col-span-8 space-y-6">
                    {visibleParents.map((parentSummary) => (
                      <ParentDetailColumn
                        key={parentSummary.guardian.id}
                        summary={parentSummary}
                        lang={lang}
                        caregiverTz={caregiverTz}
                        nowMs={nowMs}
                        onInspect={setInspected}
                      />
                    ))}
                  </div>

                  {/* Right 4 Columns: Needs Attention & Gentle Nudges + Recent Activity */}
                  <aside className="lg:col-span-4 space-y-5">
                    <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
                      <h2 className="text-xl font-semibold tracking-tight text-[#191919]">
                        {dict.caregiver.needsAttention}
                      </h2>

                      {nudgeFeedback && (
                        <p
                          role="status"
                          className="rounded-xl bg-[#EDF9F1] text-[#116638] border border-[#BFE6CE] p-3 text-xs font-bold"
                        >
                          {nudgeFeedback}
                        </p>
                      )}
                      {nudgeError && (
                        <p
                          role="alert"
                          className="rounded-xl bg-[#FDECEC] text-[#C62828] p-3 text-xs font-bold"
                        >
                          {nudgeError}
                        </p>
                      )}

                      {visibleParents.map((p) => {
                        const overdueDoses =
                          p.doses?.filter((d) => d.derivedState === "overdue") ??
                          [];
                        const skippedDoses =
                          p.doses?.filter((d) => d.derivedState === "skipped") ??
                          [];
                        const tzDiff = formatTimezoneDiffLabel(
                          p.guardian.timezone,
                          caregiverTz,
                          lang
                        );

                        return (
                          <div
                            key={p.guardian.id}
                            className="kivo-stipple rounded-[18px] border border-[#EAEAEA] p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="font-bold text-sm text-[#191919]">
                                  {p.guardian.displayName}
                                </p>
                                {tzDiff && (
                                  <p className="text-[11px] text-[#626262]">
                                    {tzDiff}
                                  </p>
                                )}
                              </div>
                              {p.guardian.phone && (
                                <a
                                  href={safeTelHref(p.guardian.phone)}
                                  className="min-h-9 px-3 rounded-[10px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] hover:border-[#FF5900] inline-flex items-center gap-1"
                                >
                                  <Phone className="h-3.5 w-3.5 text-[#FF5900]" />
                                  <span>{dict.caregiver.callParent}</span>
                                </a>
                              )}
                            </div>

                            {overdueDoses.length === 0 &&
                            skippedDoses.length === 0 ? (
                              <p className="text-xs text-[#626262]">
                                {dict.caregiver.nothingUrgent}
                              </p>
                            ) : (
                              <div className="space-y-1.5 text-xs">
                                {overdueDoses.map((d) => (
                                  <div
                                    key={d.id}
                                    className="rounded-xl bg-[#FFF6E5] border border-[#E6C280] px-3 py-2 font-semibold text-[#5C3D00]"
                                  >
                                    {isBn
                                      ? `${d.labelSnapshot} — নির্ধারিত সময়ের পরও নিশ্চিত নয় (${formatTimeInTimezone(
                                          d.scheduledForUtc,
                                          p.guardian.timezone,
                                          "bn"
                                        )})`
                                      : `${d.labelSnapshot} — overdue without confirmation (${formatTimeInTimezone(
                                          d.scheduledForUtc,
                                          p.guardian.timezone,
                                          "en"
                                        )})`}
                                  </div>
                                ))}
                                {skippedDoses.map((d) => (
                                  <div
                                    key={d.id}
                                    className="rounded-xl bg-white border border-[#EAEAEA] px-3 py-2 text-[#626262]"
                                  >
                                    {isBn
                                      ? `${d.labelSnapshot} — আজ বাদ দেওয়া হয়েছে`
                                      : `${d.labelSnapshot} — skipped explicitly`}
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Gentle Preset Reminders */}
                            <div className="space-y-1.5 pt-1 border-t border-[#EAEAEA]">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-[#626262]">
                                {dict.caregiver.sendReminder}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                                {(
                                  [
                                    {
                                      key: "check_in",
                                      en: "Checking in",
                                      bn: "কেমন আছেন?",
                                    },
                                    {
                                      key: "medicine_gentle",
                                      en: "Medicine nudge",
                                      bn: "ওষুধের কথা",
                                    },
                                    {
                                      key: "water_meal",
                                      en: "Water & meal",
                                      bn: "পানি ও খাবার",
                                    },
                                    {
                                      key: "call_soon",
                                      en: "Call when free",
                                      bn: "সুবিধামতো কল",
                                    },
                                  ] as const
                                ).map((btn) => {
                                  const key = `${p.guardian.id}:${btn.key}`;
                                  return (
                                    <button
                                      key={btn.key}
                                      type="button"
                                      disabled={nudgeBusyKey === key}
                                      onClick={() =>
                                        void handleSendNudge(
                                          p.guardian.id,
                                          btn.key
                                        )
                                      }
                                      className="min-h-10 px-3 py-1.5 rounded-[12px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-xs font-bold text-[#191919] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                    >
                                      <Send className="h-3.5 w-3.5 text-[#FF5900] shrink-0" />
                                      <span>
                                        {isBn ? btn.bn : btn.en}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Sibling coordination visibility */}
                            {p.nudges.length > 0 && (
                              <div className="space-y-1 pt-1 border-t border-[#EAEAEA]">
                                <p className="text-[11px] font-bold text-[#626262]">
                                  {isBn
                                    ? "সাম্প্রতিক পরিবার রিমাইন্ডার"
                                    : "Recent family check-ins"}
                                </p>
                                {p.nudges.slice(0, 2).map((n) => (
                                  <div
                                    key={n.id}
                                    className="text-xs text-[#626262] bg-white rounded-xl p-2 border border-[#EAEAEA]"
                                  >
                                    <span className="font-bold text-[#191919]">
                                      {n.senderName}:
                                    </span>{" "}
                                    {isBn ? n.messageBn : n.messageEn}
                                    {n.responseKey && (
                                      <span className="block font-bold text-[#116638] mt-0.5">
                                        ↳ {n.responseNote || n.responseKey}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </section>

                    {/* Recent Activity Preview */}
                    <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-lg font-semibold text-[#191919]">
                          {isBn ? "সাম্প্রতিক কার্যক্রম" : "Recent Activity"}
                        </h2>
                        <button
                          type="button"
                          onClick={() => onSelectTab("activity")}
                          className="text-xs font-bold text-[#C84400] hover:underline cursor-pointer"
                        >
                          {isBn ? "সব দেখুন" : "View all"}
                        </button>
                      </div>

                      {visibleTimeline.length === 0 ? (
                        <p className="text-xs text-[#626262]">
                          {isBn
                            ? "এখনো কোনো শেয়ারকৃত কার্যক্রম নেই।"
                            : "No shared activity yet."}
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {visibleTimeline.slice(0, 6).map((ev) => (
                            <div
                              key={ev.id}
                              className="kivo-stipple rounded-[14px] border border-[#EAEAEA] p-3 space-y-0.5"
                            >
                              <p className="text-xs font-bold text-[#191919]">
                                {isBn ? ev.titleBn : ev.titleEn}
                              </p>
                              <p className="text-[11px] text-[#626262]">
                                {formatTimeInTimezone(
                                  ev.timestampUtc,
                                  caregiverTz,
                                  lang
                                )}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </aside>
                </div>

                {/* Shared Family Warmth: Bidirectional Family Moments, Living Garden & Photo Memories */}
                <section
                  aria-label={
                    isBn
                      ? "পারিবারিক ভালোবাসা, বাগান ও স্মৃতি"
                      : "Family Moments, Living Garden and Memories"
                  }
                  className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pt-2"
                >
                  <div className="lg:col-span-4">
                    <FamilyMomentsCard
                      currentUserId={sessionProfile?.id ?? ""}
                      lang={lang}
                      nowMs={nowMs}
                      moments={todayHub?.moments ?? []}
                      familyCircle={todayHub?.familyCircle ?? []}
                      connectHref="/caregiver/family"
                      onSendMoment={sendMoment}
                      onPatchMoment={patchMoment}
                    />
                  </div>
                  <div className="lg:col-span-4">
                    <FamilyGardenCard
                      lang={lang}
                      nowMs={nowMs}
                      timeOfDay={resolveDayPeriod(
                        nowMs > 0
                          ? Number(
                              new Intl.DateTimeFormat("en-GB", {
                                hour: "2-digit",
                                hour12: false,
                                timeZone: caregiverTz,
                              }).format(new Date(nowMs))
                            )
                          : 10
                      )}
                      garden={todayHub?.garden ?? null}
                    />
                  </div>
                  <div className="lg:col-span-4">
                    <TodaysMemoryFrame
                      currentUserId={sessionProfile?.id ?? ""}
                      lang={lang}
                      nowMs={nowMs}
                      memories={todayHub?.memories ?? []}
                      familyCircle={todayHub?.familyCircle ?? []}
                      onUploadMemory={uploadMemory}
                      onPatchMemory={patchMemory}
                      onDeleteMemory={removeMemory}
                    />
                  </div>
                </section>

                {/* Living Veranda Family Connection: Letters, Albums, Shared Garden & Remote Ludo */}
                <CaregiverFamilyConnectionSection lang={lang} />
              </div>
            )}
          </>
        )}
      </div>

      {/* Record Inspection Modal */}
      <Modal
        open={Boolean(inspected)}
        onClose={() => setInspected(null)}
        title={
          inspected?.kind === "dose"
            ? inspected.dose.labelSnapshot
            : inspected?.kind === "meal"
              ? dict.guardian.mealSlots[inspected.meal.mealSlot]
              : "Record"
        }
      >
        {inspected?.kind === "dose" && (
          <div className="space-y-3 text-sm">
            <p className="text-ink-secondary">
              {inspected.parentName} · {inspected.dose.dosageSnapshot}
              {inspected.dose.genericNameSnapshot
                ? ` (${inspected.dose.genericNameSnapshot})`
                : ""}
            </p>
            <div className="rounded-2xl bg-canvas border border-border-soft p-4 space-y-1.5">
              <p>
                <strong>{isBn ? "নির্ধারিত সময়:" : "Scheduled:"}</strong>{" "}
                {formatTimeInTimezone(
                  inspected.dose.scheduledForUtc,
                  inspected.tz,
                  lang
                )}{" "}
                ({inspected.tz})
              </p>
              <p>
                <strong>{isBn ? "অবস্থা:" : "State:"}</strong>{" "}
                {inspected.dose.derivedState}
              </p>
              {inspected.dose.confirmedAtUtc && (
                <p>
                  <strong>
                    {isBn ? "নিশ্চিতকরণের সময়:" : "Confirmed at:"}
                  </strong>{" "}
                  {formatTimeInTimezone(
                    inspected.dose.confirmedAtUtc,
                    inspected.tz,
                    lang
                  )}{" "}
                  ({inspected.dose.confirmedSource || "guardian"})
                </p>
              )}
              {inspected.corrections.length > 0 && (
                <div className="pt-2 border-t border-border-soft space-y-1">
                  <p className="font-bold text-xs text-ink">
                    {isBn ? "সংশোধনের ইতিহাস:" : "Correction history:"}
                  </p>
                  {inspected.corrections.map((c) => (
                    <p key={c.id} className="text-xs text-ink-secondary">
                      {c.previousStatus} → {c.newStatus}
                      {c.reason ? ` (${c.reason})` : ""} ·{" "}
                      {formatTimeInTimezone(c.correctedAtUtc, inspected.tz, lang)}
                    </p>
                  ))}
                </div>
              )}
            </div>
            <p className="text-xs text-ink-secondary">
              {dict.caregiver.cannotMarkMed}
            </p>
          </div>
        )}

        {inspected?.kind === "meal" && (
          <div className="space-y-3 text-sm">
            <p className="text-ink-secondary">{inspected.parentName}</p>
            <div className="rounded-2xl bg-canvas border border-border-soft p-4 space-y-1.5">
              <p>
                <strong>{isBn ? "স্ব-প্রতিবেদিত অবস্থা:" : "Self-report:"}</strong>{" "}
                {dict.guardian.mealAdequacy[inspected.meal.adequacy]}
              </p>
              <p>
                <strong>{isBn ? "সময়:" : "Logged at:"}</strong>{" "}
                {formatTimeInTimezone(
                  inspected.meal.loggedAtUtc,
                  inspected.tz,
                  lang
                )}
              </p>
              {inspected.meal.foodNote && (
                <p>
                  <strong>{isBn ? "খাবার:" : "Food note:"}</strong>{" "}
                  {inspected.meal.foodNote}
                </p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </CaregiverShell>
  );
}

function ParentDetailColumn({
  summary,
  lang,
  caregiverTz,
  nowMs,
  onInspect,
}: {
  summary: CaregiverParentSummary;
  lang: "en" | "bn";
  caregiverTz: string;
  nowMs: number;
  onInspect: (rec: InspectedRecord) => void;
}) {
  const isBn = lang === "bn";
  const dict = t(lang);
  const p = summary.guardian;
  const tzDiff = formatTimezoneDiffLabel(p.timezone, caregiverTz, lang);

  return (
    <div className="space-y-4">
      {/* Parent Banner */}
      <div className="kivo-peach-bloom rounded-[24px] border border-[#EAEAEA] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#191919]">
            {p.displayName}{" "}
            <span className="font-normal text-[#626262]">
              ({p.relationshipLabel})
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-[#626262] mt-0.5">
            {p.timezone} ·{" "}
            {nowMs > 0
              ? formatTimeInTimezone(new Date(nowMs).toISOString(), p.timezone, lang)
              : p.localDate}
            {tzDiff ? ` · ${tzDiff}` : ""}
          </p>
        </div>
        <span className="text-xs font-semibold text-[#191919] bg-white px-3.5 py-1.5 rounded-full border border-[#EAEAEA] shadow-[0_2px_8px_rgba(25,25,25,0.03)]">
          {isBn
            ? summary.lastConfirmedActivityLabelBn
            : summary.lastConfirmedActivityLabelEn}
        </span>
      </div>

      {/* 1. Today's Medicines */}
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
            <Pill className="h-4 w-4 text-[#FF5900]" />
            <span>{dict.caregiver.medSchedule}</span>
          </h3>
          {summary.doses && summary.doses.length > 0 && (() => {
            const confirmedNum = summary.doses.filter(
              (d) => d.derivedState === "confirmed"
            ).length;
            return (
              <span className="text-xs font-bold text-[#C84400]">
                {isBn
                  ? `${summary.doses.length}টির মধ্যে ${confirmedNum}টি ডোজ নিশ্চিত`
                  : `${confirmedNum} of ${summary.doses.length} doses confirmed`}
              </span>
            );
          })()}
        </div>

        {!summary.grant.shareMedicines || summary.doses === null ? (
          <p className="kivo-stipple rounded-[16px] p-3.5 text-xs sm:text-sm text-[#626262] flex items-center gap-2 border border-[#EAEAEA]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isBn
                ? `${p.displayName} ওষুধের তথ্য শেয়ার করেননি।`
                : `Medicines sharing is paused by ${p.displayName}.`}
            </span>
          </p>
        ) : summary.doses.length === 0 ? (
          <p className="text-sm text-[#626262]">
            {isBn
              ? "আজ কোনো নির্ধারিত ওষুধ নেই।"
              : "No scheduled medicines recorded for today."}
          </p>
        ) : (
          <div className="space-y-2">
            {summary.doses.map((d) => {
              const badgeClass =
                d.derivedState === "confirmed"
                  ? "bg-[#EDF9F1] text-[#116638] border border-[#BFE6CE]"
                  : d.derivedState === "overdue"
                    ? "bg-[#FFF6E5] text-[#7A4F01] border border-[#E6CE9A]"
                    : d.derivedState === "skipped"
                      ? "bg-[#F4F4F4] text-[#626262] border border-[#EAEAEA]"
                      : "bg-[#FFF1E6] text-[#C84400] border border-[#F3D9C4]";

              const stateText =
                d.derivedState === "confirmed"
                  ? isBn
                    ? `নিশ্চিত · ${
                        d.confirmedAtUtc
                          ? formatTimeInTimezone(
                              d.confirmedAtUtc,
                              p.timezone,
                              "bn"
                            )
                          : ""
                      }`
                    : `Confirmed · ${
                        d.confirmedAtUtc
                          ? formatTimeInTimezone(
                              d.confirmedAtUtc,
                              p.timezone,
                              "en"
                            )
                          : ""
                      }`
                  : d.derivedState === "overdue"
                    ? isBn
                      ? "সময় পেরিয়েছে (নিশ্চিত নয়)"
                      : "Overdue without confirmation"
                    : d.derivedState === "snoozed"
                      ? isBn
                        ? "কিছুক্ষণ পর নেওয়া হবে"
                        : "Snoozed"
                      : d.derivedState === "skipped"
                        ? isBn
                          ? "বাদ দেওয়া হয়েছে"
                          : "Skipped"
                        : isBn
                          ? "আসন্ন"
                          : "Upcoming";

              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() =>
                    onInspect({
                      kind: "dose",
                      parentName: p.displayName,
                      tz: p.timezone,
                      dose: d,
                      corrections: (summary.corrections ?? []).filter(
                        (c) => c.occurrenceId === d.id
                      ),
                    })
                  }
                  className="kivo-stipple w-full text-left rounded-[18px] hover:border-[#FF5900] border border-[#EAEAEA] p-3.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div>
                    <p className="font-bold text-sm text-[#191919]">
                      {d.labelSnapshot}{" "}
                      <span className="font-normal text-[#626262]">
                        · {d.dosageSnapshot}
                      </span>
                    </p>
                    <p className="text-xs text-[#626262] flex items-center gap-1 mt-0.5">
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        {formatTimeInTimezone(
                          d.scheduledForUtc,
                          p.timezone,
                          lang
                        )}
                      </span>
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold ${badgeClass}`}
                  >
                    {stateText}
                  </span>
                </button>
              );
            })}
            <p className="text-xs text-[#727272] pt-1">
              {dict.caregiver.cannotMarkMed}
            </p>
          </div>
        )}
      </section>

      {/* 1b. Authorized Courses, Shared Prescriptions, Voice Reminders & Bazar Refills */}
      {summary.grant.shareMedicines && (
        <CaregiverMedicinesSection
          parentId={p.id}
          parentName={p.displayName}
          lang={lang}
        />
      )}

      {/* 2. Today's Meals */}
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
          <Utensils className="h-4 w-4 text-[#FF5900]" />
          <span>{dict.caregiver.mealsCard}</span>
        </h3>

        {!summary.grant.shareMeals || summary.meals === null ? (
          <p className="kivo-stipple rounded-[16px] p-3.5 text-xs sm:text-sm text-[#626262] flex items-center gap-2 border border-[#EAEAEA]">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              {isBn
                ? `${p.displayName} খাবারের তথ্য শেয়ার করেননি।`
                : `Meals sharing is paused by ${p.displayName}.`}
            </span>
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(["breakfast", "lunch", "dinner", "snack"] as const).map((slot) => {
              const latestForSlot = summary.meals?.find(
                (m) => m.mealSlot === slot
              );
              return (
                <div
                  key={slot}
                  className="kivo-stipple rounded-[18px] border border-[#EAEAEA] p-3.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#626262]">
                      {dict.guardian.mealSlots[slot]}
                    </p>
                    {latestForSlot ? (
                      <>
                        <p className="font-bold text-sm text-[#191919] mt-0.5">
                          {dict.guardian.mealAdequacy[latestForSlot.adequacy]}
                        </p>
                        {latestForSlot.foodNote && (
                          <p className="text-xs text-[#626262] truncate">
                            {latestForSlot.foodNote}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-[#727272] mt-0.5">
                        {dict.guardian.mealAdequacy.unlogged}
                      </p>
                    )}
                  </div>
                  {latestForSlot && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspect({
                          kind: "meal",
                          parentName: p.displayName,
                          tz: p.timezone,
                          meal: latestForSlot,
                        })
                      }
                      className="text-xs font-bold text-[#C84400] shrink-0 cursor-pointer"
                    >
                      {formatTimeInTimezone(
                        latestForSlot.loggedAtUtc,
                        p.timezone,
                        lang
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Brain Games & Check-ins */}
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
          <Gamepad2 className="h-4 w-4 text-[#FF5900]" />
          <span>{dict.caregiver.gamesCard}</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Games */}
          <div className="kivo-stipple rounded-[18px] border border-[#EAEAEA] p-3.5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#626262]">
              {dict.consent.games}
            </p>
            {!summary.grant.shareGames || summary.games === null ? (
              <p className="text-xs text-[#626262]">
                {isBn ? "শেয়ার করা হয়নি।" : "Not shared."}
              </p>
            ) : summary.games.length === 0 ? (
              <p className="text-xs text-[#626262]">
                {isBn ? "আজ কোনো খেলা খেলা হয়নি।" : "No game sessions today."}
              </p>
            ) : (
              summary.games.slice(0, 3).map((g) => {
                const live =
                  nowMs > 0 && isGameActivelyPlaying(g, nowMs);
                const mins = Math.max(1, Math.round(g.activeSeconds / 60));
                return (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-2 text-xs bg-white rounded-xl p-2.5 border border-[#EAEAEA]"
                  >
                    <div>
                      <p className="font-bold text-[#191919]">{g.gameTitle}</p>
                      <p className="text-[#626262]">
                        {mins}m ·{" "}
                        {g.status === "completed"
                          ? isBn
                            ? "সম্পন্ন"
                            : "Completed"
                          : live
                            ? dict.caregiver.playingNow
                            : isBn
                              ? "বিরতি/শেষ"
                              : "Paused"}
                      </p>
                    </div>
                    {live && (
                      <span className="px-2 py-0.5 rounded-full bg-[#EDF9F1] text-[#116638] border border-[#BFE6CE] font-extrabold inline-flex items-center gap-1">
                        <Sparkles className="h-3 w-3" />
                        <span>{dict.caregiver.playingNow}</span>
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Check-ins */}
          <div className="kivo-stipple rounded-[18px] border border-[#EAEAEA] p-3.5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#626262] flex items-center gap-1">
              <HeartHandshake className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>{dict.consent.check_ins}</span>
            </p>
            {!summary.grant.shareCheckIns || summary.checkIns === null ? (
              <p className="text-xs text-[#626262]">
                {isBn ? "শেয়ার করা হয়নি।" : "Not shared."}
              </p>
            ) : summary.checkIns.length === 0 ? (
              <p className="text-xs text-[#626262]">
                {isBn ? "আজ কোনো চেক-ইন নেই।" : "No check-ins today."}
              </p>
            ) : (
              summary.checkIns.slice(0, 3).map((c) => (
                <div
                  key={c.id}
                  className="text-xs bg-white rounded-xl p-2.5 border border-[#EAEAEA]"
                >
                  <p className="font-bold text-[#191919]">
                    {c.mood || (c.kind === "im_okay" ? (isBn ? "আমি ভালো আছি" : "I'm okay") : c.kind)} ·{" "}
                    <span className="font-normal text-[#626262]">
                      {formatTimeInTimezone(c.createdAtUtc, p.timezone, lang)}
                    </span>
                  </p>
                  {c.note && (
                    <p className="text-[#626262] mt-0.5">{c.note}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 4. 7-Day Honest Summary */}
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 overflow-x-auto shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#FF5900]" />
          <span>{dict.caregiver.sevenDayTitle}</span>
        </h3>

        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <caption className="sr-only">
            {p.displayName} 7-day honest activity summary
          </caption>
          <thead>
            <tr className="border-b border-border-soft text-ink-secondary">
              <th className="py-2 pr-3 font-bold">
                {isBn ? "তারিখ" : "Day"}
              </th>
              <th className="py-2 pr-3 font-bold">
                {dict.consent.medicines}
              </th>
              <th className="py-2 pr-3 font-bold">
                {dict.consent.meals}
              </th>
              <th className="py-2 pr-3 font-bold">
                {dict.consent.check_ins}
              </th>
              <th className="py-2 font-bold">{dict.consent.games}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-soft">
            {summary.sevenDaySummary.map((row) => (
              <tr key={row.localDate}>
                <td className="py-2 pr-3 font-semibold text-ink whitespace-nowrap">
                  {row.localDate}
                </td>
                <td className="py-2 pr-3 text-ink-secondary">
                  {row.medsConfirmed === null || row.medsScheduled === null
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : row.medsScheduled === 0
                      ? "—"
                      : `${row.medsConfirmed}/${row.medsScheduled}`}
                </td>
                <td className="py-2 pr-3 text-ink-secondary">
                  {row.mealStatusLabel === "not_shared"
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : dict.guardian.mealAdequacy[row.mealStatusLabel]}
                </td>
                <td className="py-2 pr-3 text-ink-secondary">
                  {row.checkInsCount === null
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : row.checkInsCount}
                </td>
                <td className="py-2 text-ink-secondary">
                  {row.gameMinutes === null
                    ? isBn
                      ? "শেয়ার নয়"
                      : "Not shared"
                    : `${row.gameMinutes}m`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
