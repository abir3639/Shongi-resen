"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Check,
  Clock,
  HeartHandshake,
  MessageSquareHeart,
  Phone,
  Pill,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Utensils,
  Volume2,
  X,
} from "lucide-react";
import { PillOrganizerArt } from "@/components/kivo/KivoDimensionalArt";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { AppShell } from "@/components/layout/AppShell";
import { DailyVoiceCheckInPanel } from "@/features/parent/DailyVoiceCheckInPanel";
import { ReadDayAloudButton } from "@/features/home/ReadDayAloud";
import { SosModal } from "@/features/sos/SosModal";
import { speakWarmFemaleVoice } from "@/lib/bangla-voice";
import type { MealAdequacy, MealSlot } from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import {
  formatDateInTimezone,
  formatTimeInTimezone,
} from "@/lib/timezone";

export function GuardianTodayView() {
  const {
    sessionProfile,
    guardianData,
    performDoseAction,
    logMeal,
    sendQuickImOkay,
    refreshSessionAndData,
    notify,
  } = useShongi();

  const [sosOpen, setSosOpen] = useState(false);
  const [lastConfirmedUndoId, setLastConfirmedUndoId] = useState<string | null>(
    null
  );
  const [mealSlot, setMealSlot] = useState<MealSlot>("lunch");
  const [mealNote, setMealNote] = useState("");
  const [voiceCheckInOpen, setVoiceCheckInOpen] = useState(false);
  const [doseActionBusy, setDoseActionBusy] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      clearTimeout(id);
      clearInterval(interval);
    };
  }, []);

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);
  const tz = sessionProfile?.timezone ?? "Asia/Dhaka";

  const doses = guardianData?.doses ?? [];
  const meals = guardianData?.meals ?? [];
  const checkIns = guardianData?.checkIns ?? [];
  const nudges = guardianData?.nudges ?? [];
  const grants = guardianData?.grants ?? [];
  const approvedGrants = grants.filter((g) => g.status === "approved");
  const emergencyContacts = guardianData?.emergencyContacts ?? [];
  const activeSos = guardianData?.activeSos ?? null;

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
  const greeting =
    hour < 12
      ? dict.guardian.greetingMorning
      : hour < 17
        ? dict.guardian.greetingAfternoon
        : dict.guardian.greetingEvening;

  const dateLabel =
    nowMs > 0
      ? formatDateInTimezone(new Date(nowMs), tz, lang)
      : guardianData?.localDate ?? "";

  // Single Next Action selection from real scheduled doses
  const dueOrSnoozedDose =
    doses.find((d) => d.derivedState === "overdue") ??
    doses.find((d) => d.derivedState === "upcoming") ??
    doses.find((d) => d.derivedState === "snoozed") ??
    null;

  const confirmedCount = doses.filter((d) => d.status === "taken").length;
  const openNudge = nudges.find((n) => !n.respondedAtUtc) ?? null;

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
    responseKey: "okay" | "took_it" | "call_later"
  ) {
    await fetch(`/api/guardian/nudges/${nudgeId}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responseKey }),
    });
    await refreshSessionAndData();
    notify(isBn ? "উত্তর পাঠানো হয়েছে।" : "Reply sent to family.");
  }

  return (
    <AppShell>
      <div className="space-y-5 sm:space-y-6">
        {/* Top Greeting, Date & Prominent Separate Emergency SOS */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#626262]">
              <span className="h-2 w-2 rounded-full bg-[#FF5900]" aria-hidden="true" />
              <span>{dateLabel}</span>
            </p>
            <h1 className="text-[clamp(1.9rem,5vw,2.75rem)] font-normal tracking-[-0.04em] text-[#191919] leading-[1.08] break-words mt-1">
              {greeting},{" "}
              <span className="text-[#626262]">{sessionProfile?.displayName}</span>
            </h1>
          </div>

          <button
            type="button"
            data-testid="guardian-sos-cta"
            onClick={() => setSosOpen(true)}
            className="min-h-14 px-6 rounded-[16px] bg-[#C62828] hover:bg-[#A61E1E] text-white font-extrabold text-base sm:text-lg inline-flex items-center justify-center gap-2.5 shadow-[0_8px_22px_rgba(198,40,40,0.28)] cursor-pointer shrink-0"
          >
            <ShieldAlert className="h-6 w-6 shrink-0" />
            <span>
              {activeSos
                ? isBn
                  ? "SOS চালু আছে — দেখুন"
                  : "SOS Active — View"
                : dict.guardian.emergencySos}
            </span>
          </button>
        </section>

        {/* Active Caregiver Gentle Nudge Banner */}
        {openNudge && (
          <section
            aria-label="Family reminder"
            className="shongi-peach-card rounded-[24px] p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-start gap-3">
              <MessageSquareHeart className="h-6 w-6 text-[#FF5900] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#C84400]">
                  {isBn
                    ? `${openNudge.senderName} বার্তা পাঠিয়েছেন`
                    : `Gentle note from ${openNudge.senderName}`}
                </p>
                <p className="text-lg font-bold text-[#191919] mt-1">
                  {isBn ? openNudge.messageBn : openNudge.messageEn}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleNudgeRespond(openNudge.id, "okay")}
                className="kivo-primary-cta min-h-12 px-5 rounded-[14px] text-sm font-bold cursor-pointer"
              >
                {isBn ? "আমি ভালো আছি" : "I'm okay"}
              </button>
              <button
                type="button"
                onClick={() => void handleNudgeRespond(openNudge.id, "took_it")}
                className="min-h-12 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-[#191919] text-sm font-bold cursor-pointer"
              >
                {isBn ? "ওষুধ খেয়েছি" : "Took medicine"}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleNudgeRespond(openNudge.id, "call_later")
                }
                className="min-h-12 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-[#191919] text-sm font-bold cursor-pointer"
              >
                {isBn ? "পরে কথা বলব" : "Call soon"}
              </button>
            </div>
          </section>
        )}

        {/* Primary Card: "What should I do next?" */}
        <section
          aria-labelledby="next-action-heading"
          className="kivo-peach-bloom rounded-[28px] border border-[#EAEAEA] p-5 sm:p-7 shadow-[0_6px_24px_rgba(25,25,25,0.04)] space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="next-action-heading"
              className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C84400]"
            >
              <span className="h-2 w-2 rounded-full bg-[#FF5900]" aria-hidden="true" />
              <span>{dict.guardian.nextActionTitle}</span>
            </h2>
            {doses.length > 0 && (
              <span className="rounded-full bg-[#F4F4F4] px-3 py-1 text-xs font-bold text-[#191919]">
                {confirmedCount} / {doses.length}{" "}
                {isBn ? "নিশ্চিত" : "confirmed"}
              </span>
            )}
          </div>

          {dueOrSnoozedDose ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-4 relative aspect-[4/3] rounded-[22px] overflow-hidden bg-[#FFF7F1] border border-[#F0D7C5] flex items-center justify-center">
                {dueOrSnoozedDose.stripImageSnapshot ? (
                  <Image
                    src={dueOrSnoozedDose.stripImageSnapshot}
                    alt={dueOrSnoozedDose.labelSnapshot}
                    fill
                    sizes="(max-width: 768px) 100vw, 300px"
                    className="object-cover"
                  />
                ) : (
                  <PillOrganizerArt className="w-40 h-32" />
                )}
              </div>

              <div className="md:col-span-8 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-3 py-1 rounded-full bg-[#FFF1E6] text-[#C84400] text-sm font-bold">
                        {formatTimeInTimezone(
                          dueOrSnoozedDose.scheduledTime,
                          tz,
                          lang
                        )}
                      </span>
                      {dueOrSnoozedDose.derivedState === "snoozed" && (
                        <span className="px-3 py-1 rounded-full bg-[#FFF6E5] text-[#6A4512] text-xs font-bold">
                          {isBn ? "পরে মনে করানো হবে" : "Snoozed"}
                        </span>
                      )}
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#191919] mt-2">
                      {dueOrSnoozedDose.labelSnapshot}
                    </h3>
                    <p className="text-base sm:text-lg text-[#626262] mt-1">
                      {dueOrSnoozedDose.dosageSnapshot}
                      {dueOrSnoozedDose.instructionsSnapshot
                        ? ` · ${dueOrSnoozedDose.instructionsSnapshot}`
                        : ""}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-label={isBn ? "মনে করানো শুনুন" : "Listen reminder"}
                    onClick={() =>
                      speakWarmFemaleVoice(
                        isBn
                          ? `${sessionProfile?.displayName}, এখন ${dueOrSnoozedDose.labelSnapshot}, ${dueOrSnoozedDose.dosageSnapshot} খাওয়ার সময় হয়েছে।`
                          : `${sessionProfile?.displayName}, it is time for ${dueOrSnoozedDose.labelSnapshot}, ${dueOrSnoozedDose.dosageSnapshot}.`,
                        { lang }
                      )
                    }
                    className="min-h-12 min-w-12 rounded-full bg-[#FFF1E6] text-[#C84400] hover:bg-[#FFE3CC] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <Volume2 className="h-5 w-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    data-testid="next-action-take-btn"
                    disabled={doseActionBusy}
                    onClick={() => void handleTakeNextDose(dueOrSnoozedDose.id)}
                    className="kivo-primary-cta sm:col-span-3 min-h-14 rounded-[16px] font-extrabold text-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="h-6 w-6" strokeWidth={2.8} />
                    <span>{dict.guardian.tookIt}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="next-action-snooze-btn"
                    onClick={() =>
                      void performDoseAction(dueOrSnoozedDose.id, "snooze", {
                        snoozeMinutes: 15,
                      })
                    }
                    className="sm:col-span-2 min-h-12 rounded-[14px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#191919] font-bold text-base flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Clock className="h-4 w-4 text-[#C84400]" />
                    <span>{dict.guardian.remindLater}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="next-action-skip-btn"
                    onClick={() =>
                      void performDoseAction(dueOrSnoozedDose.id, "skip")
                    }
                    className="min-h-12 rounded-[14px] bg-white border border-[#EAEAEA] hover:bg-[#F7F7F7] text-[#626262] font-bold text-base flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                    <span>{dict.guardian.skipDose}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-[22px] bg-[#FFF7F1] border border-[#F3D9C4] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-xl sm:text-2xl font-semibold text-[#191919]">
                  {doses.length === 0
                    ? dict.guardian.noMedsScheduled
                    : dict.guardian.allMedsDone}
                </h3>
                <p className="text-base text-[#626262]">
                  {dict.guardian.imOkayPrompt}
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                <button
                  type="button"
                  data-testid="im-okay-btn"
                  onClick={() => void sendQuickImOkay()}
                  className="kivo-primary-cta min-h-14 px-6 rounded-[14px] font-extrabold text-base inline-flex items-center gap-2 cursor-pointer"
                >
                  <HeartHandshake className="h-5 w-5" />
                  <span>{dict.guardian.imOkayBtn}</span>
                </button>
                {doses.length === 0 && (
                  <Link
                    href="/parent/medicines"
                    className="min-h-14 px-5 rounded-[14px] bg-white border border-[#EAEAEA] text-[#191919] font-bold text-base inline-flex items-center gap-1.5 hover:border-[#FF5900]"
                  >
                    <Plus className="h-5 w-5 text-[#FF5900]" />
                    <span>{dict.guardian.addFirstMed}</span>
                  </Link>
                )}
              </div>
            </div>
          )}

          {lastConfirmedUndoId && (
            <div
              role="status"
              className="rounded-[16px] bg-[#EDF9F1] border border-[#BFE6CE] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-[#116638]"
            >
              <span>
                {isBn
                  ? "ওষুধ খাওয়া সংরক্ষণ করা হয়েছে।"
                  : "Dose confirmation recorded."}
              </span>
              <button
                type="button"
                data-testid="undo-dose-btn"
                onClick={() => void handleUndoDose(lastConfirmedUndoId)}
                className="min-h-10 px-4 rounded-full bg-white border border-[#BFE6CE] text-[#116638] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{dict.common.undo}</span>
              </button>
            </div>
          )}
        </section>

        {/* Chronological Day Plan + Meals Check-In */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Today's Plan */}
          <section className="lg:col-span-7 bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold tracking-tight text-[#191919] flex items-center gap-2">
                <Pill className="h-5 w-5 text-[#FF5900]" />
                <span>{dict.guardian.dayPlan}</span>
              </h2>
              <Link
                href="/parent/medicines"
                className="text-sm font-bold text-[#C84400] hover:underline underline-offset-4"
              >
                {isBn ? "সব ওষুধ" : "Manage meds"}
              </Link>
            </div>

            {doses.length === 0 ? (
              <p className="text-base text-[#626262] py-2">
                {isBn
                  ? "আজকের তালিকায় কোনো ওষুধ নেই। ওষুধ পাতায় গিয়ে যোগ করতে পারেন।"
                  : "No medicines scheduled yet. Open Medicines to add your prescription schedule."}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {doses.map((dose, idx) => (
                  <li
                    key={dose.id}
                    className="kivo-stipple rounded-[20px] border border-[#EAEAEA] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#C84400] tabular-nums">
                        {String(idx + 1).padStart(2, "0")} ·{" "}
                        {formatTimeInTimezone(dose.scheduledTime, tz, lang)}
                      </p>
                      <p className="text-base sm:text-lg font-bold text-[#191919] mt-0.5">
                        {dose.labelSnapshot}
                      </p>
                      <p className="text-sm text-[#626262]">
                        {dose.dosageSnapshot}
                        {dose.confirmedAtUtc
                          ? ` · ${isBn ? "নিশ্চিত" : "Confirmed"} ${formatTimeInTimezone(dose.confirmedAtUtc, tz, lang)}`
                          : dose.status === "skipped"
                            ? ` · ${isBn ? "বাদ দেওয়া হয়েছে" : "Skipped"}`
                            : dose.derivedState === "snoozed"
                              ? ` · ${isBn ? "পরে মনে করানো হবে (Snoozed)" : "Snoozed"}`
                              : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {dose.status === "scheduled" ? (
                        <button
                          type="button"
                          onClick={() => void handleTakeNextDose(dose.id)}
                          className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-sm font-bold cursor-pointer"
                        >
                          {dict.guardian.tookIt}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleUndoDose(dose.id)}
                          className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>{dict.common.edit}</span>
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="pt-2 flex flex-wrap gap-2.5">
              <ReadDayAloudButton className="flex-1 min-h-12" />
              <button
                type="button"
                onClick={() => void sendQuickImOkay()}
                className="min-h-12 px-5 rounded-[14px] bg-[#FFF1E6] border border-[#F3D9C4] text-[#191919] font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <HeartHandshake className="h-4 w-4 text-[#FF5900]" />
                <span>{dict.guardian.imOkayBtn}</span>
              </button>
            </div>
          </section>

          {/* Honest Meal Check-In */}
          <section className="lg:col-span-5 bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold tracking-tight text-[#191919] flex items-center gap-2">
                <Utensils className="h-5 w-5 text-[#FF5900]" />
                <span>{dict.guardian.mealsTitle}</span>
              </h2>
              <Link
                href="/health"
                className="text-sm font-bold text-[#C84400] hover:underline underline-offset-4"
              >
                {isBn ? "বিস্তারিত" : "Meal log"}
              </Link>
            </div>

            <p className="text-base font-semibold text-[#191919]">
              {dict.guardian.didEatEnough}
            </p>

            <SlidingTrack
              variant="secondary-pills"
              roleMode="group"
              ariaLabel={isBn ? "খাবারের বেলা" : "Meal slot"}
              activeId={mealSlot}
              onChange={(id) => setMealSlot(id as MealSlot)}
              items={(["breakfast", "lunch", "dinner", "snack"] as MealSlot[]).map(
                (slot) => ({
                  id: slot,
                  label: dict.guardian.mealSlots[slot],
                })
              )}
              className="w-full"
            />

            <input
              value={mealNote}
              onChange={(e) => setMealNote(e.target.value)}
              placeholder={
                isBn
                  ? "কী খেয়েছেন? (ঐচ্ছিক, যেমন: ভাত ও ডাল)"
                  : "What did you eat? (optional)"
              }
              className="w-full min-h-12 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
            />

            <div className="grid grid-cols-2 gap-2">
              {(["full", "light", "skipped", "unsure"] as MealAdequacy[]).map(
                (adequacy) => (
                  <button
                    key={adequacy}
                    type="button"
                    data-testid={`meal-adequacy-${adequacy}`}
                    onClick={() => {
                      void logMeal({
                        mealSlot,
                        adequacy,
                        foodNote: mealNote.trim(),
                      });
                      setMealNote("");
                    }}
                    className="min-h-12 px-3 rounded-[14px] bg-[#FFF7F1] hover:bg-[#FFF1E6] border border-[#F3D9C4] text-sm font-bold text-[#191919] cursor-pointer transition-colors"
                  >
                    {dict.guardian.mealAdequacy[adequacy]}
                  </button>
                )
              )}
            </div>

            {meals.length > 0 && (
              <ul className="space-y-1.5 pt-2 border-t border-[#EAEAEA] text-sm">
                {meals.slice(0, 3).map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-2 text-[#626262]"
                  >
                    <span className="font-semibold text-[#191919]">
                      {dict.guardian.mealSlots[m.mealSlot]} ·{" "}
                      {dict.guardian.mealAdequacy[m.adequacy]}
                    </span>
                    <span className="text-xs truncate max-w-[140px]">
                      {m.foodNote}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Call Family + Sharing Transparency */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold tracking-tight text-[#191919]">
                {dict.guardian.callFamily}
              </h2>
              <Link
                href="/connect"
                className="text-sm font-bold text-[#C84400] underline underline-offset-4"
              >
                {isBn ? "পরিবার পরিচালনা" : "Manage family"}
              </Link>
            </div>

            {emergencyContacts.length === 0 && approvedGrants.length === 0 ? (
              <p className="text-sm sm:text-base text-[#626262]">
                {isBn
                  ? "এখনো কোনো পরিবারের সদস্য যুক্ত হয়নি। চাইলে পরিবার পাতা থেকে আমন্ত্রণ পাঠাতে পারেন।"
                  : "No family members connected yet. You can use all daily tools alone, or invite family anytime."}
              </p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {emergencyContacts.map((c) => (
                  <a
                    key={c.id}
                    href={safeTelHref(c.phone) || undefined}
                    className="min-h-14 px-4 py-2.5 rounded-[16px] bg-[#FFF7F1] border border-[#F3D9C4] flex items-center gap-3 hover:bg-[#FFF1E6] transition-colors"
                  >
                    <span className="h-10 w-10 rounded-full bg-[#191919] text-white font-bold flex items-center justify-center text-sm shrink-0">
                      {c.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <p className="font-bold text-base text-[#191919] leading-tight">
                        {c.name}
                      </p>
                      <p className="text-xs text-[#626262]">
                        {c.relationship || "Family"} · {c.phone}
                      </p>
                    </div>
                    <Phone className="h-4 w-4 text-[#FF5900] shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </section>

          <section className="lg:col-span-5 bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold tracking-tight text-[#191919] flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#FF5900]" />
                <span>{dict.guardian.whoReceivesTitle}</span>
              </h2>
              <Link
                href="/connect"
                className="text-sm font-bold text-[#C84400] underline underline-offset-4"
              >
                {dict.common.edit}
              </Link>
            </div>

            {approvedGrants.length === 0 ? (
              <p className="text-sm text-[#626262]">
                {dict.guardian.noApprovedCaregivers}
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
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
                      className="rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] p-3"
                    >
                      <p className="font-bold text-[#191919]">
                        {g.caregiverName} ({g.caregiverRelationship || "Family"})
                      </p>
                      <p className="text-xs text-[#626262] mt-0.5">
                        {cats.join(" · ") ||
                          (isBn ? "কিছুই শেয়ার করা হচ্ছে না" : "No categories shared")}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}

            <button
              type="button"
              onClick={() => setVoiceCheckInOpen((v) => !v)}
              className="w-full min-h-11 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
            >
              {voiceCheckInOpen
                ? isBn
                  ? "ভয়েস চেক-ইন বন্ধ করুন"
                  : "Hide Voice Check-In"
                : isBn
                  ? `বাংলা ভয়েস চেক-ইন (${checkIns.length} আজ)`
                  : `Open Bangla Voice Check-In (${checkIns.length} today)`}
            </button>
          </section>
        </div>

        {voiceCheckInOpen && <DailyVoiceCheckInPanel />}
      </div>

      <SosModal open={sosOpen} onClose={() => setSosOpen(false)} />
    </AppShell>
  );
}
