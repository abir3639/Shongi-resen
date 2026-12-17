"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Bell,
  MessageSquareHeart,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import {
  resolveDayPeriod,
  TodayGreeting,
} from "@/features/today/TodayGreeting";
import styles from "@/features/today/TodayExperience.module.css";
import { useTodayHub } from "@/features/today/useTodayHub";
import { YourDayTimeline } from "@/features/today/YourDayTimeline";
import type {
  AuthProfile,
  FamilyMomentType,
  GuardianTodayPayload,
} from "@/lib/domain/types";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import { formatDateInTimezone } from "@/lib/timezone";

function DeferredCardSkeleton({ height = "h-44" }: { height?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`${height} rounded-[24px] bg-[#FAFAFA] border border-[#EAEAEA]/80`}
    />
  );
}

const DailyVoiceCheckInPanel = dynamic(
  () =>
    import("@/features/parent/DailyVoiceCheckInPanel").then(
      (m) => m.DailyVoiceCheckInPanel
    ),
  { ssr: false }
);

const SosModal = dynamic(
  () => import("@/features/sos/SosModal").then((m) => m.SosModal),
  { ssr: false }
);

const FamilyMomentsCard = dynamic(
  () =>
    import("@/features/today/FamilyMomentsCard").then(
      (m) => m.FamilyMomentsCard
    ),
  { ssr: false, loading: () => <DeferredCardSkeleton height="h-56" /> }
);

const DailyMoodCheckIn = dynamic(
  () =>
    import("@/features/today/DailyMoodCheckIn").then(
      (m) => m.DailyMoodCheckIn
    ),
  { ssr: false, loading: () => <DeferredCardSkeleton height="h-44" /> }
);

const FamilyGardenCard = dynamic(
  () =>
    import("@/features/today/FamilyGardenCard").then(
      (m) => m.FamilyGardenCard
    ),
  { ssr: false, loading: () => <DeferredCardSkeleton height="h-56" /> }
);

const DailyFunSection = dynamic(
  () =>
    import("@/features/today/DailyFunSection").then((m) => m.DailyFunSection),
  { ssr: false, loading: () => <DeferredCardSkeleton height="h-44" /> }
);

const FamilyCircleSection = dynamic(
  () =>
    import("@/features/today/FamilyCircleSection").then(
      (m) => m.FamilyCircleSection
    ),
  { ssr: false, loading: () => <DeferredCardSkeleton height="h-40" /> }
);

const ShongiCompanionCard = dynamic(
  () =>
    import("@/features/today/ShongiCompanionCard").then(
      (m) => m.ShongiCompanionCard
    ),
  { ssr: false, loading: () => <DeferredCardSkeleton height="h-44" /> }
);

const TodaysMemoryFrame = dynamic(
  () =>
    import("@/features/today/TodaysMemoryFrame").then(
      (m) => m.TodaysMemoryFrame
    ),
  { ssr: false, loading: () => <DeferredCardSkeleton height="h-48" /> }
);

export function GuardianTodayView({
  initialProfile = null,
  initialGuardianData = null,
}: {
  initialProfile?: AuthProfile | null;
  initialGuardianData?: GuardianTodayPayload | null;
} = {}) {
  const {
    sessionProfile,
    guardianData,
    seedInitialSession,
    performDoseAction,
    logMeal,
    sendQuickImOkay,
    refreshSessionAndData,
    notify,
  } = useShongi();

  useEffect(() => {
    if (initialProfile) {
      seedInitialSession({
        profile: initialProfile,
        guardianData: initialGuardianData,
      });
    }
  }, [initialGuardianData, initialProfile, seedInitialSession]);

  const effectiveProfile = sessionProfile ?? initialProfile;
  const effectiveGuardianData = guardianData ?? initialGuardianData;

  const {
    hub,
    error: hubError,
    weather,
    refreshHub,
    loadWeather,
    sendMoment,
    patchMoment,
    saveMood,
    logGardenEvent,
    uploadMemory,
    patchMemory,
    removeMemory,
    completeDailyFun,
    savePreferences,
  } = useTodayHub();

  const [sosOpen, setSosOpen] = useState(false);
  const [lastConfirmedUndoId, setLastConfirmedUndoId] = useState<string | null>(
    null
  );
  const [voiceCheckInOpen, setVoiceCheckInOpen] = useState(false);
  const [notifPrefsOpen, setNotifPrefsOpen] = useState(false);
  const [doseActionBusy, setDoseActionBusy] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [belowFoldReady, setBelowFoldReady] = useState(false);
  const [companionSignal, setCompanionSignal] = useState(0);
  const [externalCompose, setExternalCompose] = useState<{
    open: boolean;
    recipientId?: string;
    initialType?: FamilyMomentType;
  } | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setNowMs(Date.now());
      setBelowFoldReady(true);
    }, 0);
    const interval = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      clearTimeout(id);
      clearInterval(interval);
    };
  }, []);

  const lang = effectiveProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);
  const tz = effectiveProfile?.timezone ?? "Asia/Dhaka";

  const doses = effectiveGuardianData?.doses ?? [];
  const meals = effectiveGuardianData?.meals ?? [];
  const checkIns = effectiveGuardianData?.checkIns ?? [];
  const nudges = effectiveGuardianData?.nudges ?? [];
  const grants = effectiveGuardianData?.grants ?? [];
  const approvedGrants = grants.filter((g) => g.status === "approved");
  const emergencyContacts = effectiveGuardianData?.emergencyContacts ?? [];
  const activeSos = effectiveGuardianData?.activeSos ?? null;

  const hour =
    nowMs > 0
      ? Number(
          new Intl.DateTimeFormat("en-GB", {
            hour: "2-digit",
            hour12: false,
            timeZone: tz,
          }).format(new Date(nowMs))
        )
      : 9;
  const dayPeriod = resolveDayPeriod(hour);

  const dateLabel =
    nowMs > 0
      ? formatDateInTimezone(new Date(nowMs), tz, lang)
      : effectiveGuardianData?.localDate ?? "";

  const localDate =
    effectiveGuardianData?.localDate ??
    (nowMs > 0 ? new Date(nowMs).toISOString().slice(0, 10) : "");

  // Real scheduled dose priority selection
  const dueOrSnoozedDose =
    doses.find((d) => d.derivedState === "overdue") ??
    doses.find((d) => d.derivedState === "upcoming") ??
    doses.find((d) => d.derivedState === "snoozed") ??
    null;

  // When a medicine is genuinely due/overdue/upcoming, prioritize it directly beneath the greeting
  const prioritizeDueDoseAboveMoments = Boolean(
    dueOrSnoozedDose &&
      (dueOrSnoozedDose.derivedState === "overdue" ||
        dueOrSnoozedDose.derivedState === "upcoming")
  );

  const openNudge = nudges.find((n) => !n.respondedAtUtc) ?? null;

  const weatherSummary =
    weather.available && weather.temperatureC !== null
      ? `${weather.temperatureC}°C in ${weather.city}`
      : "";

  async function handleTakeNextDose(occurrenceId: string) {
    if (doseActionBusy) return;
    setDoseActionBusy(true);
    try {
      setLastConfirmedUndoId(occurrenceId);
      await performDoseAction(occurrenceId, "take");
      notify(
        isBn
          ? "ওষুধ খাওয়া নিশ্চিত হয়েছে।"
          : "Medicine confirmed. You can undo if needed."
      );
    } finally {
      setTimeout(() => setDoseActionBusy(false), 600);
    }
  }

  async function handleUndoDose(occurrenceId: string) {
    await performDoseAction(occurrenceId, "undo", {
      reason: "Guardian tapped undo",
    });
    if (lastConfirmedUndoId === occurrenceId) setLastConfirmedUndoId(null);
    notify(isBn ? "পূর্বাবস্থায় ফেরানো হয়েছে।" : "Dose status reverted.");
  }

  async function handleNudgeRespond(
    nudgeId: string,
    responseKey: "okay" | "took_it" | "call_later",
    note?: string
  ) {
    try {
      const res = await fetch(`/api/guardian/nudges/${nudgeId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseKey, note }),
      });
      if (!res.ok) {
        notify(
          isBn
            ? "উত্তর পাঠানো যায়নি। আবার চেষ্টা করুন।"
            : "Could not send reply. Please try again."
        );
        return;
      }
      await refreshSessionAndData();
      notify(isBn ? "উত্তর পাঠানো হয়েছে।" : "Reply sent to family.");
    } catch {
      notify(
        isBn
          ? "ইন্টারনেট সংযোগ নেই। আবার চেষ্টা করুন।"
          : "No connection. Please try again."
      );
    }
  }

  async function handleSaveCity(
    city: string,
    lat?: number | null,
    lng?: number | null
  ) {
    await savePreferences({
      preferredCity: city,
      cityLat: lat ?? null,
      cityLng: lng ?? null,
    });
    await loadWeather({ city, lat, lng });
  }

  async function handleSendImOkayWithGarden() {
    await sendQuickImOkay();
    await logGardenEvent("daily_checkin", {
      labelEn: "Shared a warm daily check-in",
      labelBn: "ভালো থাকার খবর জানিয়েছেন",
    });
  }

  function handleCallMember(memberName: string) {
    void logGardenEvent("family_call", {
      labelEn: `Called ${memberName}`,
      labelBn: `${memberName}-কে কল করেছেন`,
    });
  }

  function handleJumpToFun() {
    if (typeof document === "undefined") return;
    document
      .getElementById("daily-fun-section")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <AppShell initialProfile={initialProfile}>
      <div className={`${styles.todayRoot} space-y-4 sm:space-y-5`}>
        {/* Active SOS Live Banner (ONLY visible when an actual SOS emergency is currently active — top header SOS always handles starting SOS) */}
        {activeSos && (
          <section
            aria-label={isBn ? "সক্রিয় জরুরি SOS" : "Active emergency SOS"}
            className="rounded-[20px] bg-[#C62828] text-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_8px_22px_rgba(198,40,40,0.28)]"
          >
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <p className="text-sm sm:text-base font-bold">
                {isBn
                  ? "জরুরি SOS এখন চালু আছে।"
                  : "An emergency SOS alert is currently active."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSosOpen(true)}
              className="min-h-10 px-4 rounded-full bg-white text-[#C62828] text-xs sm:text-sm font-extrabold cursor-pointer"
            >
              {isBn ? "SOS দেখুন" : "View SOS"}
            </button>
          </section>
        )}

        {/* 02. Personalized Animated Greeting */}
        <TodayGreeting
          displayName={effectiveProfile?.displayName ?? ""}
          dateLabel={dateLabel}
          hour={hour}
          lang={lang}
          weather={weather}
          savedCity={hub?.preferences.preferredCity ?? ""}
          onSaveCity={handleSaveCity}
        />

        {/* Priority Important Task: When a medicine is due/upcoming, show directly beneath greeting */}
        {prioritizeDueDoseAboveMoments && (
          <YourDayTimeline
            displayName={effectiveProfile?.displayName ?? ""}
            lang={lang}
            timezone={tz}
            doses={doses}
            meals={meals}
            checkIns={checkIns}
            dueOrSnoozedDose={dueOrSnoozedDose}
            lastConfirmedUndoId={lastConfirmedUndoId}
            doseActionBusy={doseActionBusy}
            onTakeDose={handleTakeNextDose}
            onSnoozeDose={async (id) => {
              await performDoseAction(id, "snooze", { snoozeMinutes: 15 });
            }}
            onSkipDose={async (id) => {
              await performDoseAction(id, "skip");
            }}
            onUndoDose={handleUndoDose}
            onLogMeal={logMeal}
            onSendImOkay={handleSendImOkayWithGarden}
            onOpenSendLove={() =>
              setExternalCompose({ open: true, initialType: "love" })
            }
            onJumpToFun={handleJumpToFun}
            priorityDoseOnly
          />
        )}

        {/* Active Caregiver Gentle Nudge Banner (when a family member sent a reminder) */}
        {openNudge && (
          <section
            aria-label="Family reminder"
            className="shongi-peach-card rounded-[24px] p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-start gap-3">
              <MessageSquareHeart className="h-6 w-6 text-[#FF5900] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#C84400]">
                  {isBn
                    ? `${openNudge.senderName} বার্তা পাঠিয়েছেন`
                    : `Gentle note from ${openNudge.senderName}`}
                </p>
                <p className="text-lg font-bold text-[#191919] mt-0.5">
                  {isBn ? openNudge.messageBn : openNudge.messageEn}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {openNudge.presetKey === "thinking_of_you" ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void handleNudgeRespond(
                        openNudge.id,
                        "okay",
                        isBn ? "ভালো আছি" : "I'm doing well"
                      )
                    }
                    className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "ভালো আছি" : "I'm doing well"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleNudgeRespond(
                        openNudge.id,
                        "call_later",
                        isBn ? "কথা বলতে চাই" : "I'd love to talk"
                      )
                    }
                    className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-[#191919] text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "কথা বলতে চাই" : "I'd love to talk"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleNudgeRespond(
                        openNudge.id,
                        "okay",
                        isBn ? "দোয়া রইলো" : "Sending blessings"
                      )
                    }
                    className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-[#191919] text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "দোয়া রইলো" : "Sending blessings"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleNudgeRespond(openNudge.id, "okay")}
                    className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "আমি ভালো আছি" : "I'm okay"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleNudgeRespond(openNudge.id, "took_it")}
                    className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-[#191919] text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "ওষুধ খেয়েছি" : "Took medicine"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleNudgeRespond(openNudge.id, "call_later")
                    }
                    className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-[#191919] text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "পরে কথা বলব" : "Call soon"}
                  </button>
                </>
              )}
            </div>
          </section>
        )}

        {/* Non-blocking error notice if Today Hub had a transient hiccup */}
        {hubError && (
          <div
            role="status"
            className="rounded-[18px] bg-[#FFF8F2] border border-[#F3D8C0] px-4 py-3 flex items-center justify-between gap-3 text-sm text-[#7A3A12]"
          >
            <span>{hubError}</span>
            <button
              type="button"
              onClick={() => void refreshHub()}
              className="min-h-9 px-3 rounded-full bg-white border border-[#F3D8C0] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isBn ? "আবার চেষ্টা" : "Retry"}</span>
            </button>
          </div>
        )}

        {/* Responsive Today Hub Composition:
            - Mobile (<768px): Exact single-column emotional flow (Moments → Your Day → Mood → Family Circle → Garden → Companion → Fun → Memory → Privacy)
            - Tablet (768–1279px): Clean 2-column balanced flow
            - Desktop (>=1280px): Editorial 3-column layout (Left: Moments + Your Day | Center: Mood + Garden + Daily Fun | Right: Family Circle + Companion + Memory + Privacy) */}
        <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:gap-5 xl:grid-cols-12 xl:items-start">
          {/* LEFT DESKTOP COLUMN (xl:col-span-4): Family Moments + Your Day */}
          <div className="contents xl:block xl:col-span-4 xl:space-y-5">
            {/* 03. Family Moments */}
            <div className="order-1">
              {belowFoldReady ? (
                <FamilyMomentsCard
                  currentUserId={effectiveProfile?.id ?? ""}
                  lang={lang}
                  nowMs={nowMs}
                  moments={hub?.moments ?? []}
                  familyCircle={hub?.familyCircle ?? []}
                  onSendMoment={sendMoment}
                  onPatchMoment={patchMoment}
                  externalCompose={externalCompose}
                  onClearExternalCompose={() => setExternalCompose(null)}
                />
              ) : (
                <DeferredCardSkeleton height="h-56" />
              )}
            </div>

            {/* 04. Today's Important Activities & Your Day Timeline */}
            <div className="order-2">
              <YourDayTimeline
                displayName={effectiveProfile?.displayName ?? ""}
                lang={lang}
                timezone={tz}
                doses={doses}
                meals={meals}
                checkIns={checkIns}
                dueOrSnoozedDose={dueOrSnoozedDose}
                lastConfirmedUndoId={lastConfirmedUndoId}
                doseActionBusy={doseActionBusy}
                onTakeDose={handleTakeNextDose}
                onSnoozeDose={async (id) => {
                  await performDoseAction(id, "snooze", { snoozeMinutes: 15 });
                }}
                onSkipDose={async (id) => {
                  await performDoseAction(id, "skip");
                }}
                onUndoDose={handleUndoDose}
                onLogMeal={logMeal}
                onSendImOkay={handleSendImOkayWithGarden}
                onOpenSendLove={() =>
                  setExternalCompose({ open: true, initialType: "love" })
                }
                onJumpToFun={handleJumpToFun}
                hidePriorityDoseHero={prioritizeDueDoseAboveMoments}
              />
            </div>
          </div>

          {/* CENTER DESKTOP COLUMN (xl:col-span-4): Mood Check-In + Family Garden + Daily Fun */}
          <div className="contents xl:block xl:col-span-4 xl:space-y-5">
            {/* 05. Daily Mood Check-In */}
            <div className="order-3">
              {belowFoldReady ? (
                <DailyMoodCheckIn
                  lang={lang}
                  todayMood={hub?.moodToday ?? null}
                  moodHistory={hub?.moodHistory7d ?? []}
                  familyCircle={hub?.familyCircle ?? []}
                  onSaveMood={saveMood}
                  onTalkToSomeone={() => setCompanionSignal((n) => n + 1)}
                />
              ) : (
                <DeferredCardSkeleton height="h-44" />
              )}
            </div>

            {/* 07. Living Family Garden */}
            <div className="order-5">
              {belowFoldReady ? (
                <FamilyGardenCard
                  lang={lang}
                  nowMs={nowMs}
                  timeOfDay={dayPeriod}
                  garden={hub?.garden ?? null}
                />
              ) : (
                <DeferredCardSkeleton height="h-56" />
              )}
            </div>

            {/* 09. Daily Fun */}
            <div className="order-7">
              {belowFoldReady ? (
                <DailyFunSection
                  lang={lang}
                  localDate={localDate}
                  completedIds={hub?.dailyFunCompletedIds ?? []}
                  onCompleteFun={completeDailyFun}
                />
              ) : (
                <DeferredCardSkeleton height="h-44" />
              )}
            </div>
          </div>

          {/* RIGHT DESKTOP COLUMN (xl:col-span-4): Family Circle + Shongi AI Companion + Today's Memory + Sharing Transparency */}
          <div className="contents xl:block xl:col-span-4 xl:space-y-5">
            {/* 06. Family Circle */}
            <div className="order-4">
              {belowFoldReady ? (
                <FamilyCircleSection
                  lang={lang}
                  members={hub?.familyCircle ?? []}
                  emergencyContacts={emergencyContacts}
                  onStartMoment={(recipientId, type) =>
                    setExternalCompose({
                      open: true,
                      recipientId,
                      initialType: type,
                    })
                  }
                  onCallMember={handleCallMember}
                />
              ) : (
                <DeferredCardSkeleton height="h-40" />
              )}
            </div>

            {/* 08. Shongi AI Companion */}
            <div className="order-6">
              {belowFoldReady ? (
                <ShongiCompanionCard
                  lang={lang}
                  weatherSummary={weatherSummary}
                  externalOpenSignal={companionSignal}
                  onOpenMoments={(recipientId) =>
                    setExternalCompose({
                      open: true,
                      recipientId,
                      initialType: "love",
                    })
                  }
                />
              ) : (
                <DeferredCardSkeleton height="h-44" />
              )}
            </div>

            {/* 10. Today's Memory */}
            <div className="order-8">
              {belowFoldReady ? (
                <TodaysMemoryFrame
                  currentUserId={effectiveProfile?.id ?? ""}
                  lang={lang}
                  nowMs={nowMs}
                  memories={hub?.memories ?? []}
                  familyCircle={hub?.familyCircle ?? []}
                  onUploadMemory={uploadMemory}
                  onPatchMemory={patchMemory}
                  onDeleteMemory={removeMemory}
                />
              ) : (
                <DeferredCardSkeleton height="h-48" />
              )}
            </div>

            {/* Sharing Transparency, Bangla Voice Check-In & Notification Preferences */}
            <section className="order-9 bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#191919] flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#FF5900]" />
                  <span>{dict.guardian.whoReceivesTitle}</span>
                </h2>
                <Link
                  href="/connect"
                  className="text-xs sm:text-sm font-bold text-[#C84400] underline underline-offset-4"
                >
                  {dict.common.edit}
                </Link>
              </div>

              {approvedGrants.length === 0 ? (
                <p className="text-xs sm:text-sm text-[#666666]">
                  {dict.guardian.noApprovedCaregivers}
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs sm:text-sm">
                  {approvedGrants.map((g) => {
                    const cats = [
                      g.shareMedicines && dict.consent.medicines,
                      g.shareMeals && dict.consent.meals,
                      g.shareGames && dict.consent.games,
                      g.shareCheckIns && dict.consent.check_ins,
                      g.shareEmergency && "SOS",
                    ].filter(Boolean);
                    return (
                      <li
                        key={g.id}
                        className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] px-3 py-2"
                      >
                        <p className="font-bold text-[#191919]">
                          {g.caregiverName} (
                          {g.caregiverRelationship || "Family"})
                        </p>
                        <p className="text-xs text-[#666666] mt-0.5">
                          {cats.join(" · ") ||
                            (isBn
                              ? "কিছুই শেয়ার করা হচ্ছে না"
                              : "No categories shared")}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setVoiceCheckInOpen((v) => !v)}
                  className="flex-1 min-h-10 px-3 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
                >
                  {voiceCheckInOpen
                    ? isBn
                      ? "ভয়েস চেক-ইন বন্ধ করুন"
                      : "Hide Voice Check-In"
                    : isBn
                      ? `বাংলা ভয়েস চেক-ইন (${checkIns.length})`
                      : `Bangla Voice Check-In (${checkIns.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setNotifPrefsOpen(true)}
                  aria-label={
                    isBn
                      ? "আজকের নোটিফিকেশন সেটিংস"
                      : "Today notification settings"
                  }
                  className="min-h-10 px-3 rounded-[12px] bg-white border border-[#EAEAEA] hover:border-[#FFBB82] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Bell className="h-3.5 w-3.5 text-[#FF5900]" />
                  <span>{isBn ? "বিজ্ঞপ্তি" : "Alerts"}</span>
                </button>
              </div>
            </section>
          </div>
        </div>

        {voiceCheckInOpen && <DailyVoiceCheckInPanel />}
      </div>

      {/* Today Notification Category Preferences Modal */}
      <Modal
        open={notifPrefsOpen}
        onClose={() => setNotifPrefsOpen(false)}
        title={isBn ? "আজকের নোটিফিকেশন পছন্দ" : "Today Notification Preferences"}
      >
        <div className="space-y-3">
          <p className="text-sm text-[#666666]">
            {isBn
              ? "কোন কোন পারিবারিক আপডেটের জন্য নোটিফিকেশন পেতে চান তা বেছে নিন।"
              : "Choose which family updates gently notify you."}
          </p>
          {(
            [
              {
                key: "notifyMoments",
                en: "Family Moments (love, hugs, voice notes)",
                bn: "পারিবারিক ভালোবাসা ও ভয়েস বার্তা",
              },
              {
                key: "notifyMemories",
                en: "New family photos & memories",
                bn: "নতুন পারিবারিক ছবি ও স্মৃতি",
              },
              {
                key: "notifyGarden",
                en: "Family Garden milestones",
                bn: "পারিবারিক বাগানের মাইলফলক",
              },
              {
                key: "notifyFun",
                en: "Daily Fun suggestions",
                bn: "দৈনিক ধাঁধা ও আনন্দ",
              },
            ] as const
          ).map((item) => {
            const checked = hub?.preferences[item.key] ?? true;
            return (
              <label
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-[16px] bg-[#FAFAFA] border border-[#EAEAEA] p-3.5 cursor-pointer"
              >
                <span className="text-sm font-semibold text-[#191919]">
                  {isBn ? item.bn : item.en}
                </span>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    void savePreferences({ [item.key]: e.target.checked })
                  }
                  className="h-5 w-5 accent-[#FF5900]"
                />
              </label>
            );
          })}
        </div>
      </Modal>

      {sosOpen && <SosModal open={sosOpen} onClose={() => setSosOpen(false)} />}
    </AppShell>
  );
}
