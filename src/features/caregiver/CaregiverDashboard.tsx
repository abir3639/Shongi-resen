"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Bell,
  Clock,
  Gamepad2,
  HeartHandshake,
  Lock,
  Mic,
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
import { toBanglaDigits } from "@/lib/bengali-calendar";
import {
  evaluateParentStatus,
  formatDualTimezoneDates,
  formatLastSyncedLabel,
  pickPrioritizedNextAction,
} from "@/lib/caregiver-status";
import type { CaregiverProfileBundle } from "@/lib/domain/caregiver-types";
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
import { FamilyMomentsCard } from "@/features/today/FamilyMomentsCard";
import { useTodayHub } from "@/features/today/useTodayHub";
import { CaregiverMedicinesSection } from "@/features/medicines/CaregiverMedicinesSection";
import { CaregiverFirstUseCard } from "./CaregiverFirstUseCard";
import { CaregiverShell, type CaregiverTab } from "./CaregiverShell";
import { CaregiverSosPanel } from "./CaregiverSosPanel";

// Phase 8: code-split non-overview caregiver views so Overview initial JS stays lean
const CaregiverAlertsView = dynamic(() =>
  import("./CaregiverAlertsView").then((m) => m.CaregiverAlertsView)
);
const CaregiverFamilyView = dynamic(() =>
  import("./CaregiverFamilyView").then((m) => m.CaregiverFamilyView)
);
const CaregiverHealthTab = dynamic(() =>
  import("./CaregiverHealthTab").then((m) => m.CaregiverHealthTab)
);
const CaregiverInsightsPanel = dynamic(() =>
  import("./CaregiverInsightsPanel").then((m) => m.CaregiverInsightsPanel)
);
const CaregiverProfileView = dynamic(() =>
  import("./CaregiverProfileView").then((m) => m.CaregiverProfileView)
);
const CaregiverActivityTab = dynamic(() =>
  import("./CaregiverTabsSecondary").then((m) => m.CaregiverActivityTab)
);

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
  selectedParentFromUrl = "all",
  showAllActivityFromUrl = false,
  initialActivityFilter = "all",
  onSelectTab,
  onSelectParentUrl,
  onOpenParentTab,
  onToggleAllActivityUrl,
  onActivityFilterChange,
}: {
  activeTab: CaregiverTab;
  selectedParentFromUrl?: string;
  showAllActivityFromUrl?: boolean;
  initialActivityFilter?: string;
  onSelectTab: (tab: CaregiverTab) => void;
  onSelectParentUrl?: (parentId: string) => void;
  /** Phase 8: navigate to a tab for one parent in a single history entry. */
  onOpenParentTab?: (tab: CaregiverTab, parentId: string) => void;
  onToggleAllActivityUrl?: (show: boolean) => void;
  onActivityFilterChange?: (filter: string) => void;
}) {
  const router = useRouter();
  const {
    sessionProfile,
    caregiverData,
    syncStatus,
    lastSyncedAt,
    refreshSessionAndData,
    acknowledgeSos,
    resolveSos,
    notify,
  } = useShongi();

  const {
    hub: todayHub,
    sendMoment,
    patchMoment,
  } = useTodayHub();

  const [selectedParentId, setSelectedParentId] = useState<string>(
    selectedParentFromUrl || "all"
  );
  const [profileBundle, setProfileBundle] =
    useState<CaregiverProfileBundle | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);
  const [inspected, setInspected] = useState<InspectedRecord | null>(null);
  const [nudgeBusyKey, setNudgeBusyKey] = useState<string | null>(null);
  const [nudgeFeedback, setNudgeFeedback] = useState<string | null>(null);
  const [nudgeError, setNudgeError] = useState<string | null>(null);

  // Sync parent selection from URL without calling synchronous setState in effect
  useEffect(() => {
    const next = selectedParentFromUrl || "all";
    const tId = setTimeout(() => {
      setSelectedParentId((cur) => (cur === next ? cur : next));
    }, 0);
    return () => clearTimeout(tId);
  }, [selectedParentFromUrl]);

  // Fetch profile bundle once for first-use setup checklist awareness
  useEffect(() => {
    let active = true;
    const tId = setTimeout(() => {
      void fetch("/api/caregiver/profile", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: CaregiverProfileBundle | null) => {
          if (active && data) setProfileBundle(data);
        })
        .catch(() => {});
    }, 0);
    return () => {
      active = false;
      clearTimeout(tId);
    };
    // Phase 8: once per signed-in caregiver (was refetched on every overview refresh)
  }, [sessionProfile?.id]);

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
    setNudgeFeedback(null);
    setNudgeError(null);
    // Phase 8: selection is URL-driven; the previous extra overview request's
    // response was discarded, so it only added load.
    onSelectParentUrl?.(parentId);
  }

  /** Opens a tab for one parent with a single history entry (was two pushes). */
  function openParentTab(tab: CaregiverTab, parentId: string) {
    setSelectedParentId(parentId);
    if (onOpenParentTab) {
      onOpenParentTab(tab, parentId);
    } else {
      onSelectParentUrl?.(parentId);
      onSelectTab(tab);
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
      } else {
        notify(isBn ? "ফ্যামিলি পুল তৈরি করা যায়নি। আবার চেষ্টা করুন।" : "Could not create the Family Pool. Please try again.");
      }
    } catch {
      notify(isBn ? "ইন্টারনেট সংযোগ নেই। আবার চেষ্টা করুন।" : "No connection. Please try again.");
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
  ): Promise<boolean> {
    if (nudgeBusyKey) return false;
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
        return false;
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
      return true;
    } catch {
      setNudgeError(isBn ? "নেটওয়ার্ক সমস্যা।" : "Network error sending nudge.");
      return false;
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

  const nowDate = nowMs > 0 ? new Date(nowMs) : new Date(caregiverData.serverTimestampUtc);
  const firstVisibleParent = visibleParents[0] ?? caregiverData.parents[0] ?? null;
  const dualTz = firstVisibleParent
    ? formatDualTimezoneDates(
        nowDate,
        caregiverTz,
        firstVisibleParent.guardian.timezone,
        lang
      )
    : null;
  const prioritizedNextAction = pickPrioritizedNextAction({
    summaries: visibleParents,
    activeSosIncidents: caregiverData.activeSosIncidents,
    syncStatus,
    now: nowDate,
  });

  async function handleCoordinateSos(
    incidentId: string,
    action:
      | "responder_accepted"
      | "contact_attempt"
      | "confirmed_contact"
      | "local_help_requested"
      | "handover_requested"
      | "handover_accepted",
    note?: string
  ) {
    const res = await fetch(`/api/sos/${incidentId}/coordinate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (isBn ? "সমন্বয় সংরক্ষণ করা যায়নি।" : "Could not save SOS update.")
      );
    }
    await refreshSessionAndData();
    notify(
      isBn ? "SOS সমন্বয় আপডেট হয়েছে।" : "SOS coordination updated for family."
    );
  }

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
                  ? `শুভ সময়, ${sessionProfile?.displayName || ""}`
                  : `Hello, ${sessionProfile?.displayName || ""}`
                : dict.caregiverNav[activeTab]}
            </h1>
            <p
              data-testid="caregiver-dual-timezone"
              className="text-xs sm:text-sm text-[#626262] mt-1"
            >
              {dualTz
                ? isBn
                  ? dualTz.labelBn
                  : dualTz.labelEn
                : `${todayLabel} · ${caregiverTz}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sliding Parent Switcher (hidden on Profile where My Parents shows all links) */}
            {availableParents.length > 0 && activeTab !== "profile" && (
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
                    ? `${toBanglaDigits(unreadCount)}টি নতুন বিজ্ঞপ্তি`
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
          currentUserId={sessionProfile?.id ?? ""}
          caregiverTz={caregiverTz}
          lang={lang}
          nowMs={nowMs}
          onAcknowledge={async (id) => {
            await acknowledgeSos(id);
          }}
          onCoordinate={handleCoordinateSos}
          onResolve={async (id) => {
            await resolveSos(id);
          }}
        />

        {/* Secondary Tabs */}
        {activeTab === "health" && (
          <CaregiverHealthTab
            payload={caregiverData}
            selectedParentId={effectiveSelectedId}
            onSelectParent={(id) => void handleSelectParent(id)}
            lang={lang}
            caregiverTz={caregiverTz}
            nowMs={nowMs}
            onInspect={setInspected}
          />
        )}
        {activeTab === "alerts" && (
          <CaregiverAlertsView payload={caregiverData} lang={lang} />
        )}
        {activeTab === "family" && (
          <CaregiverFamilyView
            payload={caregiverData}
            selectedParentId={effectiveSelectedId}
            lang={lang}
            caregiverTz={caregiverTz}
          />
        )}
        {activeTab === "profile" && (
          <CaregiverProfileView
            payload={caregiverData}
            lang={lang}
            nowMs={nowMs}
            onSelectTab={onSelectTab}
          />
        )}

        {/* Overview Tab */}
        {activeTab === "overview" && (
          <>
            {/* Expanded Full Activity Timeline (embedded inside Overview; supports legacy /caregiver?tab=activity links!) */}
            {showAllActivityFromUrl ? (
              <div
                id="caregiver-activity-timeline"
                data-testid="caregiver-expanded-activity"
                className="space-y-4"
              >
                <button
                  type="button"
                  onClick={() => onToggleAllActivityUrl?.(false)}
                  className="min-h-11 px-4 rounded-[14px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4 text-[#FF5900]" />
                  <span>
                    {isBn ? "সারসংক্ষেপে ফিরে যান" : "Back to Overview"}
                  </span>
                </button>
                <CaregiverActivityTab
                  payload={filteredPayload}
                  lang={lang}
                  caregiverTz={caregiverTz}
                  initialFilter={initialActivityFilter}
                  onFilterChange={onActivityFilterChange}
                />
              </div>
            ) : (
              <>
                <CaregiverFirstUseCard
                  payload={caregiverData}
                  bundle={profileBundle}
                  lang={lang}
                  onSelectTab={onSelectTab}
                  onSendFirstGreeting={(guardianId) =>
                    handleSendNudge(guardianId, "check_in")
                  }
                />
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
                {/* One Prioritized Next Action (deduplicated when post-link first greeting is already shown) */}
                {prioritizedNextAction &&
                  prioritizedNextAction.kind !== "sos" &&
                  !(
                    prioritizedNextAction.kind === "warm_checkin" &&
                    !caregiverData.parents.some((p) => p.nudges.length > 0)
                  ) && (
                    <section
                      aria-label={isBn ? "পরবর্তী করণীয়" : "Next suggested action"}
                      data-testid="caregiver-next-action"
                      className="rounded-[24px] bg-[#FFF7F1] border border-[#F3D9C4] p-5 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="space-y-1 max-w-2xl">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C84400]">
                          {isBn ? "এই মুহূর্তে করণীয়" : "Suggested next action"}
                        </p>
                        <h2 className="text-lg sm:text-xl font-semibold text-[#191919]">
                          {isBn
                            ? prioritizedNextAction.titleBn
                            : prioritizedNextAction.titleEn}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#4D4D4D]">
                          {isBn
                            ? prioritizedNextAction.descBn
                            : prioritizedNextAction.descEn}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(nudgeBusyKey)}
                        onClick={() =>
                          void handleSendNudge(
                            prioritizedNextAction.guardianId,
                            prioritizedNextAction.kind === "overdue_med"
                              ? "medicine_gentle"
                              : prioritizedNextAction.kind === "awaiting_meal"
                                ? "water_meal"
                                : "check_in"
                          )
                        }
                        className="kivo-primary-cta min-h-12 px-5 rounded-[14px] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Send className="h-4 w-4" />
                        <span>
                          {isBn
                            ? prioritizedNextAction.ctaBn
                            : prioritizedNextAction.ctaEn}
                        </span>
                      </button>
                    </section>
                  )}

                {/* Compact Summary Cards (separate Last Check-in vs Last Synced + deterministic status precedence) */}
                {effectiveSelectedId === "all" && (
                  <section
                    aria-label={isBn ? "অভিভাবকদের সংক্ষিপ্ত অবস্থা" : "Connected parent summaries"}
                    className="grid grid-cols-1 xl:grid-cols-2 gap-4"
                  >
                    {visibleParents.map((p) => {
                      const parentSos =
                        caregiverData.activeSosIncidents.find(
                          (s) => s.guardianId === p.guardian.id
                        ) ?? null;
                      const statusEval = evaluateParentStatus({
                        summary: p,
                        activeSosForParent: parentSos,
                        syncStatus,
                        now: nowDate,
                      });
                      const syncedAt =
                        lastSyncedAt ?? caregiverData.serverTimestampUtc;
                      const syncedText = formatLastSyncedLabel(
                        syncedAt,
                        p.guardian.timezone,
                        lang
                      );
                      const parentDualTz = formatDualTimezoneDates(
                        nowDate,
                        caregiverTz,
                        p.guardian.timezone,
                        lang
                      );
                      const doseCount = p.doses?.length ?? 0;
                      const confirmedCount =
                        p.doses?.filter((d) => d.derivedState === "confirmed")
                          .length ?? 0;
                      const statusChipClass =
                        statusEval.tone === "danger"
                          ? "bg-[#FDECEC] text-[#C62828] border border-[#F5C2C2]"
                          : statusEval.tone === "warning"
                            ? "bg-[#FFF6E5] text-[#7A4F01] border border-[#E6CE9A]"
                            : statusEval.tone === "accent"
                              ? "bg-[#FFF1E6] text-[#C84400] border border-[#F3D9C4]"
                              : "bg-[#F4F4F4] text-[#4D4D4D] border border-[#EAEAEA]";

                      return (
                        <article
                          key={p.guardian.id}
                          data-testid={`parent-summary-card-${p.guardian.id}`}
                          className="kivo-peach-bloom rounded-[24px] border border-[#EAEAEA] p-5 space-y-3.5 shadow-[0_4px_18px_rgba(25,25,25,0.03)]"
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
                                  {isBn
                                    ? parentDualTz.labelBn
                                    : parentDualTz.labelEn}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`px-3 py-1 rounded-full text-[11px] font-extrabold shrink-0 ${statusChipClass}`}
                            >
                              {isBn ? statusEval.badgeBn : statusEval.badgeEn}
                            </span>
                          </div>

                          {/* Status headline + Separate Last Check-in vs Last Synced */}
                          <div className="kivo-stipple rounded-[18px] border border-[#EAEAEA] px-3.5 py-3 text-xs sm:text-sm space-y-1.5">
                            <p className="font-bold text-[#191919]">
                              {isBn
                                ? statusEval.headlineBn
                                : statusEval.headlineEn}
                            </p>
                            <p className="text-xs text-[#626262]">
                              <strong className="text-[#191919]">
                                {isBn ? "সর্বশেষ নিশ্চিত খোঁজ:" : "Last actual check-in:"}
                              </strong>{" "}
                              {p.lastConfirmedActivityAt
                                ? `${isBn ? p.lastConfirmedActivityLabelBn : p.lastConfirmedActivityLabelEn} · ${formatTimeInTimezone(
                                    p.lastConfirmedActivityAt,
                                    p.guardian.timezone,
                                    lang
                                  )}`
                                : isBn
                                  ? "আজ এখনো নিশ্চিত কোনো খোঁজ নেই"
                                  : "No confirmed check-in yet today"}
                            </p>
                            <p className="text-[11px] text-[#727272]">
                              {syncedText}
                              {p.grant.shareMedicines && doseCount > 0
                                ? isBn
                                  ? ` · ওষুধ ${toBanglaDigits(`${confirmedCount}/${doseCount}`)}`
                                  : ` · Medicines ${confirmedCount}/${doseCount}`
                                : ""}
                            </p>
                          </div>

                          {/* Direct Actions: Call (or Request Phone), Voice, Gentle Reminder, View Day */}
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {p.guardian.phone ? (
                              <a
                                href={safeTelHref(p.guardian.phone)}
                                className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] hover:border-[#FF5900] inline-flex items-center gap-1.5"
                              >
                                <Phone className="h-3.5 w-3.5 text-[#FF5900]" />
                                <span>{dict.caregiver.callParent}</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(nudgeBusyKey)}
                                onClick={() =>
                                  void handleSendNudge(
                                    p.guardian.id,
                                    "call_soon"
                                  )
                                }
                                className="min-h-11 px-3.5 rounded-[12px] bg-[#FFF6E5] border border-[#E6CE9A] text-xs font-bold text-[#5C3D00] inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Phone className="h-3.5 w-3.5" />
                                <span>
                                  {isBn ? "কল করতে বলুন" : "Ask to call"}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openParentTab("health", p.guardian.id)}
                              className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Mic className="h-3.5 w-3.5 text-[#FF5900]" />
                              <span>{isBn ? "ভয়েস বার্তা" : "Voice message"}</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(nudgeBusyKey)}
                              onClick={() =>
                                void handleSendNudge(p.guardian.id, "check_in")
                              }
                              className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5 text-[#FF5900]" />
                              <span>{isBn ? "কোমল খোঁজ" : "Gentle reminder"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openParentTab("health", p.guardian.id)}
                              className="min-h-11 px-3 rounded-[12px] text-xs font-bold text-[#C84400] hover:underline ml-auto cursor-pointer"
                            >
                              {isBn ? "দিনটি দেখুন →" : "View day →"}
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
                                      <span className="block font-bold text-[#C84400] mt-0.5">
                                        ↳{" "}
                                        {n.responseNote ||
                                          (n.responseKey === "took_it"
                                            ? isBn
                                              ? "ওষুধ খেয়েছি"
                                              : "Took medicine"
                                            : n.responseKey === "call_later"
                                              ? isBn
                                                ? "পরে কথা বলব"
                                                : "Let's talk soon"
                                              : isBn
                                                ? "আমি ভালো আছি"
                                                : "I'm okay")}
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
                          data-testid="see-all-activity-btn"
                          onClick={() => onToggleAllActivityUrl?.(true)}
                          className="min-h-9 px-3 rounded-full bg-[#FFF1E6] text-xs font-bold text-[#C84400] hover:bg-[#FFE3CD] cursor-pointer"
                        >
                          {isBn ? "সব কার্যক্রম দেখুন" : "See all activity"}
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

                {/* Shongi Insights & Daily Briefing (Read-only, bilingual + Banglish, opt-in calendar & safe share) */}
                <CaregiverInsightsPanel
                  payload={caregiverData}
                  bundle={profileBundle}
                  selectedParentId={effectiveSelectedId}
                  lang={lang}
                  onSelectTab={onSelectTab}
                  onSelectParent={(id) => void handleSelectParent(id)}
                />

                {/* Surface one warm family connection prompt on Overview; complete tools live in Family */}
                <section
                  aria-label={
                    isBn
                      ? "পারিবারিক ভালোবাসার মুহূর্ত"
                      : "Family warmth prompt"
                  }
                  className="pt-2 max-w-2xl"
                >
                  <FamilyMomentsCard
                    currentUserId={sessionProfile?.id ?? ""}
                    lang={lang}
                    nowMs={nowMs}
                    moments={todayHub?.moments ?? []}
                    familyCircle={todayHub?.familyCircle ?? []}
                    connectHref="/caregiver?tab=family"
                    onSendMoment={sendMoment}
                    onPatchMoment={patchMoment}
                  />
                </section>
              </div>
            )}
              </>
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
              : isBn
                ? "নথি"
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
                {inspected.dose.derivedState === "confirmed"
                  ? isBn
                    ? "নিশ্চিত"
                    : "Confirmed"
                  : inspected.dose.derivedState === "overdue"
                    ? isBn
                      ? "বিলম্বিত"
                      : "Overdue"
                    : inspected.dose.derivedState === "skipped"
                      ? isBn
                        ? "বাদ দেওয়া হয়েছে"
                        : "Skipped"
                      : inspected.dose.derivedState === "snoozed"
                        ? isBn
                          ? "স্থগিত"
                          : "Snoozed"
                        : inspected.dose.derivedState === "upcoming"
                          ? isBn
                            ? "আসন্ন"
                            : "Upcoming"
                          : isBn
                            ? "অজানা"
                            : "Unknown"}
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
                  (
                  {inspected.dose.confirmedSource === "offline_sync"
                    ? isBn
                      ? "অফলাইন সিঙ্ক"
                      : "offline sync"
                    : isBn
                      ? "অভিভাবক"
                      : inspected.dose.confirmedSource || "guardian"}
                  )
                </p>
              )}
              {inspected.corrections.length > 0 && (
                <div className="pt-2 border-t border-border-soft space-y-1">
                  <p className="font-bold text-xs text-ink">
                    {isBn ? "সংশোধনের ইতিহাস:" : "Correction history:"}
                  </p>
                  {inspected.corrections.map((c) => {
                    const fmtStatus = (s: string) => {
                      if (!isBn) return s;
                      if (s === "taken" || s === "confirmed") return "খাওয়া হয়েছে";
                      if (s === "skipped") return "বাদ দেওয়া";
                      if (s === "snoozed") return "স্থগিত";
                      if (s === "pending" || s === "upcoming") return "অপেক্ষমাণ";
                      return s;
                    };
                    return (
                      <p key={c.id} className="text-xs text-ink-secondary">
                        {fmtStatus(c.previousStatus)} → {fmtStatus(c.newStatus)}
                        {c.reason ? ` (${c.reason})` : ""} ·{" "}
                        {formatTimeInTimezone(c.correctedAtUtc, inspected.tz, lang)}
                      </p>
                    );
                  })}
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
