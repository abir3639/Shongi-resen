"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Gamepad2,
  Heart,
  HeartHandshake,
  Pill,
  Plus,
  RotateCcw,
  Utensils,
  Volume2,
  X,
} from "lucide-react";
import { PillOrganizerArt } from "@/components/kivo/KivoDimensionalArt";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { ReadDayAloudButton } from "@/features/home/ReadDayAloud";
import { speakWarmFemaleVoice } from "@/lib/bangla-voice";
import type {
  AppLanguage,
  CheckInRecord,
  DoseOccurrence,
  MealAdequacy,
  MealLog,
  MealSlot,
} from "@/lib/domain/types";
import { t } from "@/lib/i18n";
import { formatTimeInTimezone } from "@/lib/timezone";
import styles from "./TodayExperience.module.css";

interface YourDayTimelineProps {
  displayName: string;
  lang: AppLanguage;
  timezone: string;
  doses: DoseOccurrence[];
  meals: MealLog[];
  checkIns: CheckInRecord[];
  dueOrSnoozedDose: DoseOccurrence | null;
  lastConfirmedUndoId: string | null;
  doseActionBusy: boolean;
  onTakeDose: (occurrenceId: string) => Promise<void>;
  onSnoozeDose: (occurrenceId: string) => Promise<void>;
  onSkipDose: (occurrenceId: string) => Promise<void>;
  onUndoDose: (occurrenceId: string) => Promise<void>;
  onLogMeal: (input: {
    mealSlot: MealSlot;
    adequacy: MealAdequacy;
    foodNote: string;
  }) => Promise<void>;
  onSendImOkay: () => Promise<void>;
  onOpenSendLove: () => void;
  onJumpToFun: () => void;
  /** When true, only renders the high-priority due medicine action hero (for above-the-fold priority). */
  priorityDoseOnly?: boolean;
  /** When true, omits the due medicine hero because it was already rendered above Moments. */
  hidePriorityDoseHero?: boolean;
}

export function YourDayTimeline({
  displayName,
  lang,
  timezone,
  doses,
  meals,
  checkIns,
  dueOrSnoozedDose,
  lastConfirmedUndoId,
  doseActionBusy,
  onTakeDose,
  onSnoozeDose,
  onSkipDose,
  onUndoDose,
  onLogMeal,
  onSendImOkay,
  onOpenSendLove,
  onJumpToFun,
  priorityDoseOnly = false,
  hidePriorityDoseHero = false,
}: YourDayTimelineProps) {
  const isBn = lang === "bn";
  const dict = t(lang);
  const [mealSlot, setMealSlot] = useState<MealSlot>("lunch");
  const [mealNote, setMealNote] = useState("");
  const [mealCheckInOpen, setMealCheckInOpen] = useState(true);
  const [imOkayDone, setImOkayDone] = useState(false);

  const confirmedCount = doses.filter((d) => d.status === "taken").length;

  const dueDoseHero = dueOrSnoozedDose ? (
    <section
      aria-labelledby="due-medicine-heading"
      data-testid="priority-due-dose-card"
      className={`${styles.enterUp} kivo-peach-bloom rounded-[26px] border border-[#F2D5BF] p-4 sm:p-6 shadow-[0_10px_28px_rgba(255,89,0,0.08)] space-y-4`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2
          id="due-medicine-heading"
          className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C84400]"
        >
          <span
            className="h-2 w-2 rounded-full bg-[#FF5900]"
            aria-hidden="true"
          />
          <span>
            {dueOrSnoozedDose.derivedState === "overdue"
              ? isBn
                ? "এখন ওষুধের সময়"
                : "Medicine due now"
              : dict.guardian.nextActionTitle}
          </span>
        </h2>
        <span className="rounded-full bg-white/90 border border-[#F0D7C5] px-3 py-1 text-xs font-bold text-[#191919]">
          {confirmedCount} / {doses.length} {isBn ? "নিশ্চিত" : "confirmed"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div className="md:col-span-4 relative aspect-[4/3] max-h-[170px] w-full rounded-[20px] overflow-hidden bg-[#FFF7F1] border border-[#F0D7C5] flex items-center justify-center">
          {dueOrSnoozedDose.stripImageSnapshot ? (
            <Image
              src={dueOrSnoozedDose.stripImageSnapshot}
              alt={dueOrSnoozedDose.labelSnapshot}
              fill
              sizes="(max-width: 768px) 100vw, 280px"
              className="object-cover"
            />
          ) : (
            <PillOrganizerArt className="w-36 h-28" />
          )}
        </div>

        <div className="md:col-span-8 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-[#FFF1E6] text-[#C84400] text-sm font-bold">
                  {formatTimeInTimezone(
                    dueOrSnoozedDose.scheduledTime,
                    timezone,
                    lang
                  )}
                </span>
                {dueOrSnoozedDose.derivedState === "snoozed" && (
                  <span className="px-3 py-1 rounded-full bg-[#FFF6E5] text-[#6A4512] text-xs font-bold">
                    {isBn ? "পরে মনে করানো হবে" : "Snoozed"}
                  </span>
                )}
              </div>
              <h3 className="text-2xl sm:text-[1.7rem] font-semibold tracking-tight text-[#191919] mt-1.5 break-words">
                {dueOrSnoozedDose.labelSnapshot}
              </h3>
              <p className="text-base sm:text-lg text-[#555555] mt-0.5">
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
                    ? `${displayName}, এখন ${dueOrSnoozedDose.labelSnapshot}, ${dueOrSnoozedDose.dosageSnapshot} খাওয়ার সময় হয়েছে।`
                    : `${displayName}, it is time for ${dueOrSnoozedDose.labelSnapshot}, ${dueOrSnoozedDose.dosageSnapshot}.`,
                  { lang }
                )
              }
              className="min-h-12 min-w-12 rounded-full bg-[#FFF1E6] text-[#C84400] hover:bg-[#FFE3CC] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <Volume2 className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              data-testid="next-action-take-btn"
              disabled={doseActionBusy}
              onClick={() => void onTakeDose(dueOrSnoozedDose.id)}
              className="kivo-primary-cta sm:col-span-3 min-h-14 rounded-[16px] font-extrabold text-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Check className="h-6 w-6" strokeWidth={2.8} />
              <span>{dict.guardian.tookIt}</span>
            </button>

            <button
              type="button"
              data-testid="next-action-snooze-btn"
              onClick={() => void onSnoozeDose(dueOrSnoozedDose.id)}
              className="sm:col-span-2 min-h-12 rounded-[14px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-[#191919] font-bold text-sm sm:text-base flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Clock className="h-4 w-4 text-[#C84400]" />
              <span>{dict.guardian.remindLater}</span>
            </button>

            <button
              type="button"
              data-testid="next-action-skip-btn"
              onClick={() => void onSkipDose(dueOrSnoozedDose.id)}
              className="min-h-12 rounded-[14px] bg-white border border-[#EAEAEA] hover:bg-[#F7F7F7] text-[#555555] font-bold text-sm sm:text-base flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>{dict.guardian.skipDose}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  ) : null;

  if (priorityDoseOnly) {
    return dueDoseHero;
  }

  return (
    <section
      aria-labelledby="your-day-heading"
      data-testid="your-day-section"
      className={`${styles.enterUp} ${styles.stagger2} space-y-4`}
    >
      {!hidePriorityDoseHero && dueDoseHero}

      {lastConfirmedUndoId && (
        <div
          role="status"
          className="rounded-[18px] bg-[#EDF9F1] border border-[#BFE6CE] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-[#116638]"
        >
          <span>
            {isBn
              ? "ওষুধ খাওয়া সংরক্ষণ করা হয়েছে।"
              : "Dose confirmation recorded."}
          </span>
          <button
            type="button"
            data-testid="undo-dose-btn"
            onClick={() => void onUndoDose(lastConfirmedUndoId)}
            className="min-h-10 px-4 rounded-full bg-white border border-[#BFE6CE] text-[#116638] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{dict.common.undo}</span>
          </button>
        </div>
      )}

      {/* Main "Your day" Unified Card */}
      <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 shadow-[0_4px_18px_rgba(25,25,25,0.03)] space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-full bg-[#FFF3E8] text-[#FF5900] flex items-center justify-center">
              <Pill className="h-4 w-4" />
            </span>
            <h2
              id="your-day-heading"
              className="text-xl font-semibold tracking-tight text-[#191919]"
            >
              {isBn ? "আজকের দিন" : "Your day"}
            </h2>
          </div>

          <Link
            href="/parent/medicines"
            className="text-xs sm:text-sm font-bold text-[#C84400] hover:underline underline-offset-4"
          >
            {isBn ? "ওষুধ পরিচালনা" : "Manage medicines"}
          </Link>
        </div>

        {/* Positive Empty Schedule or Chronological Dose Rows */}
        {doses.length === 0 ? (
          <div
            data-testid="clear-schedule-state"
            className="rounded-[20px] bg-gradient-to-br from-[#FFF9F4] to-[#FFF2E6] border border-[#F4DFCE] p-4 sm:p-5 space-y-3.5"
          >
            <div className="space-y-1">
              <h3 className="text-lg sm:text-xl font-semibold text-[#191919]">
                {isBn
                  ? "আজ কোনো নির্ধারিত ওষুধ নেই।"
                  : "Your schedule is clear."}
              </h3>
              <p className="text-sm sm:text-base text-[#555555]">
                {isBn
                  ? "পরিবারের সাথে একটু সময় কাটাতে চান, নাকি একটি মজার ধাঁধা খেলবেন?"
                  : "Would you like to spend a moment with your family?"}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenSendLove}
                className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Heart className="h-4 w-4" />
                <span>{isBn ? "ভালোবাসা পাঠান" : "Send love"}</span>
              </button>
              <button
                type="button"
                onClick={onJumpToFun}
                className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] hover:border-[#FFBB82] text-sm font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Gamepad2 className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "খেলা খেলুন" : "Play a game"}</span>
              </button>
              <Link
                href="/parent/medicines"
                className="min-h-11 px-3.5 rounded-[14px] bg-white/80 border border-[#EAEAEA] text-xs sm:text-sm font-semibold text-[#555555] hover:text-[#191919] inline-flex items-center gap-1"
              >
                <Plus className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "ওষুধ যোগ করুন" : "Add medicine"}</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {!dueOrSnoozedDose && (
              <div className="rounded-[18px] bg-[#EDF9F1] border border-[#C6E8D2] px-4 py-3 text-sm font-semibold text-[#116638] flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0" />
                <span>{dict.guardian.allMedsDone}</span>
              </div>
            )}

            <ul className="space-y-2">
              {doses.map((dose, idx) => (
                <li
                  key={dose.id}
                  className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#C84400] tabular-nums">
                      {String(idx + 1).padStart(2, "0")} ·{" "}
                      {formatTimeInTimezone(dose.scheduledTime, timezone, lang)}
                    </p>
                    <p className="text-base font-bold text-[#191919] mt-0.5 break-words">
                      {dose.labelSnapshot}
                    </p>
                    <p className="text-xs sm:text-sm text-[#666666]">
                      {dose.dosageSnapshot}
                      {dose.confirmedAtUtc
                        ? ` · ${isBn ? "নিশ্চিত" : "Confirmed"} ${formatTimeInTimezone(dose.confirmedAtUtc, timezone, lang)}`
                        : dose.status === "skipped"
                          ? ` · ${isBn ? "বাদ দেওয়া হয়েছে" : "Skipped"}`
                          : dose.derivedState === "snoozed"
                            ? ` · ${isBn ? "পরে মনে করানো হবে" : "Snoozed"}`
                            : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {dose.status === "scheduled" ? (
                      <button
                        type="button"
                        onClick={() => void onTakeDose(dose.id)}
                        className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-sm font-bold cursor-pointer"
                      >
                        {dict.guardian.tookIt}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onUndoDose(dose.id)}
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
          </div>
        )}

        {/* Quick Warm Check-in + Read Day Aloud */}
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            data-testid="im-okay-btn"
            onClick={async () => {
              await onSendImOkay();
              setImOkayDone(true);
            }}
            className="min-h-12 px-4 rounded-[14px] bg-[#FFF3E8] hover:bg-[#FFE8D4] border border-[#F4D3B8] text-[#191919] font-bold text-sm inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <HeartHandshake className="h-4 w-4 text-[#FF5900]" />
            <span>
              {imOkayDone
                ? isBn
                  ? "ভালো আছি পাঠানো হয়েছে"
                  : "I'm okay — sent"
                : dict.guardian.imOkayBtn}
            </span>
          </button>

          <ReadDayAloudButton className="flex-1 min-h-12" />
        </div>

        {/* Today's Honest Meal Check-In (Collapsible, open by default for quick tap) */}
        <div className="pt-3 border-t border-[#EFEFEF] space-y-3">
          <button
            type="button"
            onClick={() => setMealCheckInOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 text-base font-semibold text-[#191919]">
              <Utensils className="h-4 w-4 text-[#FF5900]" />
              <span>{dict.guardian.mealsTitle}</span>
              {meals.length > 0 && (
                <span className="rounded-full bg-[#F4F4F4] px-2.5 py-0.5 text-xs font-bold text-[#555555]">
                  {meals.length}
                </span>
              )}
            </span>
            {mealCheckInOpen ? (
              <ChevronUp className="h-4 w-4 text-[#666666]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#666666]" />
            )}
          </button>

          {mealCheckInOpen && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-[#555555]">
                {dict.guardian.didEatEnough}
              </p>

              <div className="max-w-full overflow-x-auto no-scrollbar">
                <SlidingTrack
                  variant="secondary-pills"
                  roleMode="group"
                  ariaLabel={isBn ? "খাবারের বেলা" : "Meal slot"}
                  activeId={mealSlot}
                  onChange={(id) => setMealSlot(id as MealSlot)}
                  items={(
                    ["breakfast", "lunch", "dinner", "snack"] as MealSlot[]
                  ).map((slot) => ({
                    id: slot,
                    label: dict.guardian.mealSlots[slot],
                  }))}
                  className="w-full"
                />
              </div>

              <input
                value={mealNote}
                onChange={(e) => setMealNote(e.target.value)}
                placeholder={
                  isBn
                    ? "কী খেয়েছেন? (ঐচ্ছিক, যেমন: ভাত ও ডাল)"
                    : "What did you eat? (optional)"
                }
                className="w-full min-h-11 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
              />

              <div className="grid grid-cols-2 gap-2">
                {(["full", "light", "skipped", "unsure"] as MealAdequacy[]).map(
                  (adequacy) => (
                    <button
                      key={adequacy}
                      type="button"
                      data-testid={`meal-adequacy-${adequacy}`}
                      onClick={() => {
                        void onLogMeal({
                          mealSlot,
                          adequacy,
                          foodNote: mealNote.trim(),
                        });
                        setMealNote("");
                      }}
                      className="min-h-11 px-3 rounded-[14px] bg-[#FFF8F2] hover:bg-[#FFF0E2] border border-[#F2D9C4] text-sm font-bold text-[#191919] cursor-pointer transition-colors"
                    >
                      {dict.guardian.mealAdequacy[adequacy]}
                    </button>
                  )
                )}
              </div>

              {meals.length > 0 && (
                <ul className="space-y-1.5 pt-2 border-t border-[#F0F0F0] text-sm">
                  {meals.slice(0, 3).map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-2 text-[#666666]"
                    >
                      <span className="font-semibold text-[#191919]">
                        {dict.guardian.mealSlots[m.mealSlot]} ·{" "}
                        {dict.guardian.mealAdequacy[m.adequacy]}
                      </span>
                      <span className="text-xs truncate max-w-[140px]">
                        {m.foodNote ||
                          formatTimeInTimezone(m.loggedAtUtc, timezone, lang)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {checkIns.length > 0 && (
                <p className="text-xs text-[#666666] pt-1">
                  {isBn
                    ? `আজ ${checkIns.length}টি চেক-ইন সংরক্ষিত হয়েছে।`
                    : `${checkIns.length} check-in${checkIns.length > 1 ? "s" : ""} recorded today.`}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
