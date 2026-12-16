"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Clock,
  FileText,
  Info,
  Package,
  Plus,
  RotateCcw,
  ScanEye,
  ShoppingBasket,
  Volume2,
  X,
} from "lucide-react";
import { speakWarmFemaleVoice } from "@/lib/bangla-voice";
import type {
  ExtendedMedicationSchedule,
  MedicineInventoryRecord,
  MedicinesHubPayload,
} from "@/lib/domain/medicine-types";
import type { AppLanguage, DoseOccurrence } from "@/lib/domain/types";
import { formatDateInTimezone, formatTimeInTimezone } from "@/lib/timezone";
import { MedicineCourseStrip } from "./MedicineCourseStrip";
import {
  DimensionalOsudhChokhEye,
  DimensionalPillOrganizerArt,
  TimePeriodIcon,
} from "./MedicinesArtwork";
import styles from "./MedicinesModule.module.css";

type DaySlotKey = "morning" | "afternoon" | "evening" | "night";

function classifyTimeSlot(hhmm: string): DaySlotKey {
  const hh = Number(hhmm.split(":")[0]);
  if (hh >= 4 && hh < 12) return "morning";
  if (hh >= 12 && hh < 17) return "afternoon";
  if (hh >= 17 && hh < 21) return "evening";
  return "night";
}

const PERIOD_LABELS: Record<DaySlotKey, { en: string; bn: string }> = {
  morning: { en: "Morning", bn: "সকাল" },
  afternoon: { en: "Afternoon", bn: "দুপুর" },
  evening: { en: "Evening", bn: "সন্ধ্যা" },
  night: { en: "Night", bn: "রাত" },
};

interface MedicinesDailyViewProps {
  hub: MedicinesHubPayload;
  lang: AppLanguage;
  nowMs: number;
  onDoseAction: (
    occurrenceId: string,
    action: "take" | "skip" | "snooze" | "undo"
  ) => Promise<void>;
  onOpenScan: () => void;
  onOpenAddManual: () => void;
  onOpenTab: (tab: "today" | "my-medicines" | "osudh-chokh" | "prescriptions" | "history") => void;
  onInspectSchedule: (schedule: ExtendedMedicationSchedule) => void;
  onInspectPrescription: (prescriptionId: string) => void;
  onQuickAddBazar: (item: MedicineInventoryRecord) => Promise<void>;
  onOpenVoiceAssistant: () => void;
}

export function MedicinesDailyView({
  hub,
  lang,
  nowMs,
  onDoseAction,
  onOpenScan,
  onOpenAddManual,
  onOpenTab,
  onInspectSchedule,
  onInspectPrescription,
  onQuickAddBazar,
  onOpenVoiceAssistant,
}: MedicinesDailyViewProps) {
  const isBn = lang === "bn";
  const [busyDoseId, setBusyDoseId] = useState<string | null>(null);
  const [undoBannerId, setUndoBannerId] = useState<string | null>(null);
  const [bazarBusyId, setBazarBusyId] = useState<string | null>(null);

  const doses = hub.todayDoses;
  const recordedCount = doses.filter((d) => d.status === "taken").length;
  const dueOrNextDose =
    doses.find((d) => d.derivedState === "overdue") ??
    doses.find((d) => d.derivedState === "upcoming") ??
    doses.find((d) => d.derivedState === "snoozed") ??
    null;

  const lowStockItems = hub.inventory.filter((i) => i.isLowStock);
  const upcomingFollowUps = hub.followUps.filter(
    (f) => f.status === "confirmed" || f.status === "proposed"
  );

  const dateLabel =
    nowMs > 0
      ? formatDateInTimezone(new Date(nowMs), hub.timezone, lang)
      : hub.localDate;

  async function runDoseAction(
    id: string,
    action: "take" | "skip" | "snooze" | "undo"
  ) {
    if (busyDoseId) return;
    setBusyDoseId(id);
    try {
      await onDoseAction(id, action);
      if (action === "take") setUndoBannerId(id);
      if (action === "undo" && undoBannerId === id) setUndoBannerId(null);
    } finally {
      setTimeout(() => setBusyDoseId(null), 450);
    }
  }

  function speakDoseInstruction(dose: DoseOccurrence) {
    const timeStr = formatTimeInTimezone(dose.scheduledTime, hub.timezone, lang);
    const text = isBn
      ? `${hub.patientName}, ${dose.labelSnapshot}, ${dose.dosageSnapshot}। নির্ধারিত সময় ${timeStr}। ${dose.instructionsSnapshot || ""}`
      : `${hub.patientName}, ${dose.labelSnapshot}, ${dose.dosageSnapshot}, scheduled at ${timeStr}. ${dose.instructionsSnapshot || ""}`;
    speakWarmFemaleVoice(text, { lang });
  }

  // Group doses into Morning / Afternoon / Evening / Night
  const periodGroups: { key: DaySlotKey; items: DoseOccurrence[] }[] = (
    ["morning", "afternoon", "evening", "night"] as DaySlotKey[]
  )
    .map((key) => ({
      key,
      items: doses.filter((d) => classifyTimeSlot(d.scheduledTime) === key),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-5">
      {/* 01 & 02. Compact Personalized Medicines Hero + Daily Progress */}
      <section
        aria-labelledby="med-home-heading"
        className={`${styles.heroBanner} ${styles.enterUp} p-4 sm:p-6`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <p className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#666666]">
              <span className="h-2 w-2 rounded-full bg-[#FF5900]" aria-hidden="true" />
              <span>{dateLabel}</span>
            </p>
            <h2
              id="med-home-heading"
              className="text-[clamp(1.65rem,5.2vw,2.5rem)] font-normal tracking-[-0.035em] text-[#191919] leading-[1.12]"
            >
              {isBn ? (
                <>
                  আপনার ওষুধ,{" "}
                  <span className="text-[#666666]">একদম সহজ।</span>
                </>
              ) : (
                <>
                  Your medicines,{" "}
                  <span className="text-[#666666]">made simple.</span>
                </>
              )}
            </h2>
            <p className="text-sm sm:text-base font-medium text-[#555555]">
              {doses.length > 0
                ? isBn
                  ? `আজ ${doses.length}টি নির্ধারিত ডোজের মধ্যে ${recordedCount}টি রেকর্ড করা হয়েছে।`
                  : `${recordedCount} of ${doses.length} scheduled doses recorded today.`
                : hub.courses.length > 0
                  ? isBn
                    ? `আপনার ${hub.courses.length}টি সক্রিয় ওষুধের কোর্স চালু আছে। আজকের আর কোনো ডোজ বাকি নেই।`
                    : `${hub.courses.length} active medicine course${hub.courses.length > 1 ? "s" : ""} ready — no more doses remaining today.`
                  : isBn
                    ? "প্রেসক্রিপশন স্ক্যান করে অথবা হাতে লিখে আপনার ওষুধের তালিকা শুরু করুন।"
                    : "Scan a prescription or add your medicines to begin."}
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                data-testid="med-home-scan-btn"
                onClick={onOpenScan}
                className="kivo-primary-cta min-h-12 px-4 sm:px-5 rounded-[14px] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <ScanEye className="h-4 w-4" />
                <span>{isBn ? "প্রেসক্রিপশন স্ক্যান করুন" : "Scan Prescription"}</span>
              </button>

              <button
                type="button"
                data-testid="med-home-add-btn"
                onClick={onOpenAddManual}
                className="min-h-12 px-4 rounded-[14px] bg-white border border-[#EAEAEA] hover:border-[#FFBB82] text-sm font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "ওষুধ যোগ করুন" : "Add medicine"}</span>
              </button>

              <button
                type="button"
                onClick={onOpenVoiceAssistant}
                className="min-h-12 px-4 rounded-[14px] bg-white/85 border border-[#F0D6C1] text-sm font-bold text-[#C84400] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="h-4 w-4" />
                <span>{isBn ? "সঙ্গীকে জিজ্ঞাসা" : "Ask Shongi"}</span>
              </button>
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-center shrink-0">
            <DimensionalPillOrganizerArt className="w-44 h-32" />
          </div>
        </div>
      </section>

      {/* Desktop 12-col Asymmetric Composition / Mobile Prioritized Single Column */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* PRIMARY LEFT/MAIN COLUMN (lg:col-span-7): Next Due Medicine + Interactive Daily Timeline + Active Courses */}
        <div className="lg:col-span-7 space-y-5">
          {/* 03. Next Scheduled / Currently Due Medicine */}
          {dueOrNextDose && (
            <section
              aria-labelledby="next-med-heading"
              data-testid="next-scheduled-med-card"
              className={`${styles.enterUp} ${styles.stagger1} kivo-peach-bloom rounded-[26px] border border-[#F2D5BF] p-4 sm:p-6 shadow-[0_10px_28px_rgba(255,89,0,0.08)] space-y-4`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3
                  id="next-med-heading"
                  className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.14em] text-[#C84400]"
                >
                  <span className="h-2 w-2 rounded-full bg-[#FF5900]" />
                  <span>
                    {dueOrNextDose.derivedState === "overdue"
                      ? isBn
                        ? "এখন ওষুধের সময়"
                        : "Medicine due now"
                      : isBn
                        ? "পরবর্তী ওষুধ"
                        : "Next scheduled medicine"}
                  </span>
                </h3>
                <span className="rounded-full bg-white border border-[#F0D6C1] px-3 py-1 text-xs font-bold text-[#C84400]">
                  {formatTimeInTimezone(
                    dueOrNextDose.scheduledTime,
                    hub.timezone,
                    lang
                  )}
                </span>
              </div>

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-[#191919] break-words">
                    {dueOrNextDose.labelSnapshot}
                  </p>
                  <p className="text-sm sm:text-base text-[#555555] mt-0.5">
                    {dueOrNextDose.dosageSnapshot}
                    {dueOrNextDose.instructionsSnapshot
                      ? ` · ${dueOrNextDose.instructionsSnapshot}`
                      : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => speakDoseInstruction(dueOrNextDose)}
                  aria-label={isBn ? "বাংলায় শুনুন" : "Listen in Bangla"}
                  className="min-h-12 min-w-12 rounded-full bg-[#FFF1E6] text-[#C84400] hover:bg-[#FFE3CC] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>

              {hub.canRecordDose && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    data-testid="med-due-take-btn"
                    disabled={busyDoseId === dueOrNextDose.id}
                    onClick={() => void runDoseAction(dueOrNextDose.id, "take")}
                    className="kivo-primary-cta sm:col-span-3 min-h-14 rounded-[16px] font-extrabold text-base sm:text-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="h-5 w-5" strokeWidth={2.8} />
                    <span>{isBn ? "খেয়েছি" : "I took it"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyDoseId === dueOrNextDose.id}
                    onClick={() => void runDoseAction(dueOrNextDose.id, "snooze")}
                    className="sm:col-span-2 min-h-12 rounded-[14px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#191919] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Clock className="h-4 w-4 text-[#FF5900]" />
                    <span>{isBn ? "পরে মনে করিয়ে দিন" : "Remind me later"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyDoseId === dueOrNextDose.id}
                    onClick={() => void runDoseAction(dueOrNextDose.id, "skip")}
                    className="min-h-12 rounded-[14px] bg-white border border-[#EAEAEA] text-[#666666] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                    <span>{isBn ? "বাদ দিন" : "Skip"}</span>
                  </button>
                </div>
              )}
            </section>
          )}

          {undoBannerId && (
            <div
              role="status"
              className="rounded-[18px] bg-[#EDF9F1] border border-[#C2E6CE] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-[#116638]"
            >
              <span className="inline-flex items-center gap-2">
                <Check className={`h-4 w-4 ${styles.checkPop}`} />
                <span>
                  {isBn
                    ? "ওষুধ খাওয়া রেকর্ড করা হয়েছে।"
                    : "Medicine recorded as taken."}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void runDoseAction(undoBannerId, "undo")}
                className="min-h-9 px-3.5 rounded-full bg-white border border-[#BFE6CE] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isBn ? "পূর্বাবস্থায় ফেরান" : "Undo"}</span>
              </button>
            </div>
          )}

          {/* 05. Interactive Daily Medicine Timeline */}
          <section
            aria-labelledby="daily-timeline-heading"
            data-testid="daily-medicine-timeline"
            className={`${styles.enterUp} ${styles.stagger2} bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 shadow-[0_4px_18px_rgba(25,25,25,0.03)] space-y-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id="daily-timeline-heading"
                className="text-xl font-semibold tracking-tight text-[#191919]"
              >
                {isBn ? "আজকের ওষুধের সময়রেখা" : "Today's medicine timeline"}
              </h3>
              <button
                type="button"
                onClick={() => onOpenTab("my-medicines")}
                className="text-xs sm:text-sm font-bold text-[#C84400] hover:underline underline-offset-4 cursor-pointer"
              >
                {isBn ? "সব দেখুন" : "View all"}
              </button>
            </div>

            {doses.length === 0 ? (
              <div
                data-testid="meds-empty-state"
                className="rounded-[20px] bg-[#FFF8F2] border border-[#F3D8C0] p-5 text-center space-y-3"
              >
                <p className="text-lg font-semibold text-[#191919]">
                  {hub.courses.length > 0
                    ? isBn
                      ? "আজকের সব নির্ধারিত সময় শেষ — পরবর্তী ডোজ আগামীকাল।"
                      : "All set for today — next doses start tomorrow."
                    : isBn
                      ? "এখনো কোনো ওষুধ যোগ করা হয়নি।"
                      : "No medicines scheduled yet."}
                </p>
                <p className="text-sm text-[#666666]">
                  {hub.courses.length > 0
                    ? isBn
                      ? "নিচে আপনার সক্রিয় ওষুধের কোর্স ও সময়সূচী দেখতে পারবেন।"
                      : "Your active prescription courses are listed below."
                    : isBn
                      ? "প্রেসক্রিপশন স্ক্যান করুন অথবা নিজ হাতে আপনার ওষুধের সময়সূচী যোগ করুন।"
                      : "Add your medicines or scan a prescription to get started."}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenScan}
                    className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ScanEye className="h-4 w-4" />
                    <span>{isBn ? "প্রেসক্রিপশন স্ক্যান করুন" : "Scan Prescription"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAddManual}
                    className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-sm font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-4 w-4 text-[#FF5900]" />
                    <span>{isBn ? "হাতে যোগ করুন" : "Add Manually"}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className={`${styles.timelineRail} space-y-5`}>
                {periodGroups.map((group) => (
                  <div key={group.key} className="space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <TimePeriodIcon period={group.key} />
                      <h4 className="text-base font-bold text-[#191919]">
                        {isBn
                          ? PERIOD_LABELS[group.key].bn
                          : PERIOD_LABELS[group.key].en}
                      </h4>
                      <span className="h-px flex-1 bg-[#EFEFEF]" />
                    </div>

                    <div className="space-y-2.5 pl-2 sm:pl-4 border-l-2 border-[#F3E3D5]">
                      {group.items.map((dose) => {
                        const matchedSched = hub.schedules.find(
                          (s) => s.id === dose.scheduleId
                        );
                        const statusPill =
                          dose.status === "taken"
                            ? {
                                text: isBn ? "খেয়েছি" : "Recorded as taken",
                                cls: "bg-[#EDF9F1] text-[#116638] border-[#C2E6CE]",
                              }
                            : dose.status === "skipped"
                              ? {
                                  text: isBn ? "বাদ দেওয়া হয়েছে" : "Skipped by user",
                                  cls: "bg-[#F4F4F4] text-[#555555] border-[#E0E0E0]",
                                }
                              : dose.derivedState === "snoozed"
                                ? {
                                    text: isBn ? "পরে মনে করানো হবে" : "Snoozed",
                                    cls: "bg-[#FFF6E5] text-[#7D4B00] border-[#F0D399]",
                                  }
                                : dose.derivedState === "overdue"
                                  ? {
                                      text: isBn ? "নিশ্চিত করা হয়নি" : "Unconfirmed",
                                      cls: "bg-[#FFF1E6] text-[#C84400] border-[#F4C4A0]",
                                    }
                                  : {
                                      text: isBn ? "আসন্ন" : "Upcoming",
                                      cls: "bg-[#FAFAFA] text-[#555555] border-[#EAEAEA]",
                                    };

                        return (
                          <div
                            key={dose.id}
                            className={`rounded-[20px] border p-3.5 sm:p-4 space-y-3 transition-colors ${
                              dose.status === "taken"
                                ? "bg-[#F6FCF8] border-[#CBEBD6]"
                                : "bg-[#FAFAFA] border-[#EAEAEA]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-extrabold text-[#C84400] tabular-nums">
                                    {formatTimeInTimezone(
                                      dose.scheduledTime,
                                      hub.timezone,
                                      lang
                                    )}
                                  </span>
                                  <span
                                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusPill.cls}`}
                                  >
                                    {statusPill.text}
                                  </span>
                                </div>
                                <p className="text-base sm:text-lg font-bold text-[#191919] mt-1 break-words">
                                  {dose.labelSnapshot}
                                </p>
                                <p className="text-xs sm:text-sm text-[#666666]">
                                  {dose.dosageSnapshot}
                                  {dose.instructionsSnapshot
                                    ? ` · ${dose.instructionsSnapshot}`
                                    : ""}
                                </p>
                                {dose.confirmedAtUtc && (
                                  <p className="text-xs font-semibold text-[#116638] mt-0.5">
                                    {isBn ? "নিশ্চিতকরণের সময়: " : "Recorded at "}
                                    {formatTimeInTimezone(
                                      dose.confirmedAtUtc,
                                      hub.timezone,
                                      lang
                                    )}
                                  </p>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => speakDoseInstruction(dose)}
                                aria-label={isBn ? "বাংলায় শুনুন" : "Listen in Bangla"}
                                className="min-h-10 min-w-10 rounded-full bg-white border border-[#EAEAEA] text-[#C84400] flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <Volume2 className="h-4 w-4" />
                              </button>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {hub.canRecordDose && dose.status === "scheduled" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyDoseId === dose.id}
                                    onClick={() => void runDoseAction(dose.id, "take")}
                                    className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Check className="h-4 w-4" />
                                    <span>{isBn ? "খেয়েছি" : "I took it"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyDoseId === dose.id}
                                    onClick={() => void runDoseAction(dose.id, "snooze")}
                                    className="min-h-11 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs sm:text-sm font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Clock className="h-3.5 w-3.5 text-[#FF5900]" />
                                    <span>{isBn ? "পরে মনে করিয়ে দিন" : "Remind later"}</span>
                                  </button>
                                </>
                              )}
                              {hub.canRecordDose && dose.status !== "scheduled" && (
                                <button
                                  type="button"
                                  disabled={busyDoseId === dose.id}
                                  onClick={() => void runDoseAction(dose.id, "undo")}
                                  className="min-h-10 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>{isBn ? "সংশোধন / পূর্বাবস্থা" : "Undo"}</span>
                                </button>
                              )}
                              {matchedSched && (
                                <button
                                  type="button"
                                  onClick={() => onInspectSchedule(matchedSched)}
                                  className="min-h-10 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#555555] hover:text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Info className="h-3.5 w-3.5 text-[#FF5900]" />
                                  <span>{isBn ? "বিস্তারিত" : "View details"}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 06. Active Prescription Courses */}
          {hub.courses.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg sm:text-xl font-semibold text-[#191919]">
                  {isBn ? "চলমান ওষুধের কোর্স" : "Active prescription courses"}
                </h3>
              </div>
              <div className="space-y-3">
                {hub.courses.slice(0, 4).map((course) => {
                  const sched = hub.schedules.find(
                    (s) => s.id === course.primaryScheduleId
                  );
                  return (
                    <MedicineCourseStrip
                      key={course.courseKey}
                      course={course}
                      lang={lang}
                      timezone={hub.timezone}
                      onViewDetails={
                        sched ? () => onInspectSchedule(sched) : undefined
                      }
                      onViewPrescription={onInspectPrescription}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* SECONDARY RIGHT COLUMN (lg:col-span-5): Osudh Chokh Feature Card, Low-Stock Reminders, Recent Prescriptions & Follow-ups */}
        <div className="lg:col-span-5 space-y-5">
          {/* 04. Osudh Chokh Quick Scanning Feature Card */}
          <section
            className={`${styles.scannerHero} ${styles.enterUp} ${styles.stagger2} p-5 space-y-3.5`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C84400]">
                  <span className="h-2 w-2 rounded-full bg-[#FF5900]" />
                  <span>{isBn ? "ওষুধ চোখ" : "Osudh Chokh"}</span>
                </p>
                <h3 className="text-xl font-semibold text-[#191919] leading-snug">
                  {isBn
                    ? "আপনার প্রেসক্রিপশন সহজে বুঝুন।"
                    : "Understand your prescription."}
                </h3>
                <p className="text-xs sm:text-sm text-[#5A3A24]">
                  {isBn
                    ? "প্রেসক্রিপশন বা ওষুধের পাতা স্ক্যান করে যাচাইকৃত সময়সূচী তৈরি করুন।"
                    : "Scan a prescription or medicine strip to prepare a reviewed schedule."}
                </p>
              </div>
              <DimensionalOsudhChokhEye className="w-28 h-24 sm:w-32 sm:h-26 shrink-0" />
            </div>

            <button
              type="button"
              onClick={onOpenScan}
              className="kivo-primary-cta w-full min-h-12 rounded-[14px] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ScanEye className="h-4 w-4" />
              <span>{isBn ? "ওষুধ চোখ খুলুন" : "Open Osudh Chokh Scanner"}</span>
            </button>
          </section>

          {/* 07. Low-Stock Reminders with Bazar Integration */}
          <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
                <Package className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "ওষুধের মজুদ ও রিফিল" : "Low-stock reminders"}</span>
              </h3>
              <button
                type="button"
                onClick={() => onOpenTab("my-medicines")}
                className="text-xs font-bold text-[#C84400] hover:underline cursor-pointer"
              >
                {isBn ? "সব মজুদ" : "Manage stock"}
              </button>
            </div>

            {lowStockItems.length === 0 ? (
              <p className="text-sm text-[#666666]">
                {isBn
                  ? "এই মুহূর্তে কোনো ওষুধ কমে আসার সতর্কতা নেই। আমার ওষুধ ট্যাবে মজুদ যোগ করতে পারবেন।"
                  : "No low-stock alerts right now. Track available tablets or bottles inside My Medicines."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {lowStockItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-[18px] bg-[#FFF8F0] border border-[#F3D3B8] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#191919]">
                          {item.medicineName}
                        </p>
                        <p className="text-xs text-[#7A3A12] font-semibold inline-flex items-center gap-1 mt-0.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-[#FF5900]" />
                          <span>
                            {isBn
                              ? `ওষুধ কমে আসছে · ${item.availableQuantity} ${item.quantityUnit} বাকি`
                              : `Running low · ${item.availableQuantity} ${item.quantityUnit} left`}
                            {item.estimatedDaysRemaining !== null
                              ? isBn
                                ? ` (প্রায় ${item.estimatedDaysRemaining} দিন)`
                                : ` (~${item.estimatedDaysRemaining} days)`
                              : ""}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={bazarBusyId === item.id}
                        onClick={async () => {
                          setBazarBusyId(item.id);
                          try {
                            await onQuickAddBazar(item);
                          } finally {
                            setBazarBusyId(null);
                          }
                        }}
                        className="kivo-primary-cta min-h-10 px-3.5 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <ShoppingBasket className="h-3.5 w-3.5" />
                        <span>{isBn ? "বাজারে যোগ করুন" : "Add to Bazar"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTab("my-medicines")}
                        className="min-h-10 px-3 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
                      >
                        {isBn ? "মজুদ আপডেট" : "Update stock"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 08. Recent Prescriptions */}
          <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "সাম্প্রতিক প্রেসক্রিপশন" : "Recent prescriptions"}</span>
              </h3>
              <button
                type="button"
                onClick={() => onOpenTab("prescriptions")}
                className="text-xs font-bold text-[#C84400] hover:underline cursor-pointer"
              >
                {isBn ? "ভল্ট দেখুন" : "Open vault"}
              </button>
            </div>

            {hub.prescriptions.length === 0 ? (
              <p className="text-sm text-[#666666]">
                {isBn
                  ? "এখনো কোনো প্রেসক্রিপশন সংরক্ষণ করা হয়নি।"
                  : "No prescriptions stored yet. Scan or upload one with Osudh Chokh."}
              </p>
            ) : (
              <ul className="space-y-2">
                {hub.prescriptions.slice(0, 3).map((rx) => (
                  <li key={rx.id}>
                    <button
                      type="button"
                      onClick={() => onInspectPrescription(rx.id)}
                      className="w-full text-left rounded-[16px] bg-[#FAFAFA] hover:bg-[#FFF8F2] border border-[#EAEAEA] p-3 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#191919] truncate">
                          {rx.doctorName || (isBn ? "সংরক্ষিত প্রেসক্রিপশন" : "Saved Prescription")}
                        </p>
                        <p className="text-xs text-[#666666]">
                          {rx.prescriptionDate || rx.createdAt.slice(0, 10)} ·{" "}
                          {rx.medicines.filter((m) => m.reviewStatus !== "removed").length}{" "}
                          {isBn ? "ওষুধ" : "medicine(s)"}
                        </p>
                      </div>
                      <span className="rounded-full bg-white border border-[#EAEAEA] px-2.5 py-0.5 text-[11px] font-bold text-[#C84400] shrink-0">
                        {rx.reviewStatus === "confirmed"
                          ? isBn
                            ? "নিশ্চিত"
                            : "Confirmed"
                          : isBn
                            ? "যাচাই বাকি"
                            : "Review"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 09. Upcoming Follow-Ups & Medical Investigations */}
          {(upcomingFollowUps.length > 0 || hub.investigations.length > 0) && (
            <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 shadow-[0_4px_16px_rgba(25,25,25,0.03)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-[#FF5900]" />
                  <span>{isBn ? "পরবর্তী সাক্ষাৎ ও পরীক্ষা" : "Upcoming follow-ups"}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onOpenTab("prescriptions")}
                  className="text-xs font-bold text-[#C84400] hover:underline cursor-pointer"
                >
                  {isBn ? "সব দেখুন" : "Manage"}
                </button>
              </div>
              <ul className="space-y-2 text-xs sm:text-sm">
                {upcomingFollowUps.slice(0, 3).map((fu) => (
                  <li
                    key={fu.id}
                    className="rounded-[14px] bg-[#FFF8F2] border border-[#F3D8C0] px-3.5 py-2.5"
                  >
                    <p className="font-bold text-[#191919]">{fu.title}</p>
                    <p className="text-xs text-[#666666]">
                      {fu.doctorName ? `${fu.doctorName} · ` : ""}
                      {fu.scheduledDate || fu.relativeInstruction}
                    </p>
                  </li>
                ))}
                {hub.investigations.slice(0, 3).map((inv) => (
                  <li
                    key={inv.id}
                    className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-[#191919]">{inv.name}</span>
                    <span className="text-[11px] font-bold text-[#666666]">
                      {inv.status === "completed"
                        ? isBn
                          ? "সম্পন্ন"
                          : "Done"
                        : isBn
                          ? "পরীক্ষা"
                          : "Test"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
