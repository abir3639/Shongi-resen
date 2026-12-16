"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Info,
} from "lucide-react";
import type { MedicineCourseTrackerSummary } from "@/lib/domain/medicine-types";
import type { AppLanguage } from "@/lib/domain/types";
import { formatTimeInTimezone } from "@/lib/timezone";

interface MedicineCourseStripProps {
  course: MedicineCourseTrackerSummary;
  lang: AppLanguage;
  timezone: string;
  onViewDetails?: () => void;
  onViewPrescription?: (prescriptionId: string) => void;
}

export function MedicineCourseStrip({
  course,
  lang,
  timezone,
  onViewDetails,
  onViewPrescription,
}: MedicineCourseStripProps) {
  const isBn = lang === "bn";
  const [expanded, setExpanded] = useState(false);

  const isOngoing = course.durationType === "ongoing";
  const isAsNeeded = course.durationType === "as_needed" || course.scheduleType === "as_needed";

  return (
    <article
      data-testid={`course-tracker-${course.primaryScheduleId}`}
      className="rounded-[22px] bg-white border border-[#EAEAEA] p-4 sm:p-5 space-y-3.5 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-base sm:text-lg font-bold text-[#191919] break-words">
              {course.medicineName}
            </h3>
            {course.strengthLabel && (
              <span className="rounded-full bg-[#FFF3E8] text-[#C84400] px-2.5 py-0.5 text-xs font-bold">
                {course.strengthLabel}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-0.5">
            {isAsNeeded
              ? isBn
                ? "প্রয়োজনে (নির্দিষ্ট দৈনিক রিমাইন্ডার নেই)"
                : "As needed (no fixed daily reminder)"
              : isOngoing
                ? isBn
                  ? "নিয়মিত চলবে (চলমান চিকিৎসা)"
                  : "Ongoing treatment (no fixed end date)"
                : course.totalDays !== null && course.currentDay !== null
                  ? isBn
                    ? `${course.totalDays} দিনের মধ্যে ${course.currentDay}ম দিন · বাকি ${course.remainingDays ?? 0} দিন`
                    : `Day ${course.currentDay} of ${course.totalDays} · ${course.remainingDays ?? 0} day(s) remaining`
                  : isBn
                    ? "সক্রিয় সময়সূচী"
                    : "Active schedule"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="min-h-10 px-3 rounded-full bg-[#F5F5F5] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <span>{expanded ? (isBn ? "কম দেখুন" : "Less") : (isBn ? "বিস্তারিত" : "Details")}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Dimensional Blister Strip Progress Visualization (color + icon/shape — never color alone) */}
      {course.recentCells.length > 0 && (
        <div
          aria-label={isBn ? "ডোজের অগ্রগতি স্ট্রিপ" : "Dose progress blister strip"}
          className="rounded-[18px] bg-gradient-to-b from-[#FAF7F3] to-[#F3EDE6] border border-[#E7DDD2] p-3 space-y-2"
        >
          <div className="flex flex-wrap gap-1.5">
            {course.recentCells.map((cell, idx) => {
              const styleMap = {
                recorded: {
                  cls: "bg-[#2E7D52] border-[#1F5E3B] text-white shadow-xs",
                  label: isBn ? "নিশ্চিত" : "Recorded",
                },
                upcoming: {
                  cls: "bg-[#FF8A42] border-[#E05300] text-white shadow-xs",
                  label: isBn ? "আসন্ন" : "Upcoming",
                },
                unconfirmed: {
                  cls: "bg-[#FFF1D6] border-[#D98E1F] text-[#7D4B00]",
                  label: isBn ? "অনিশ্চিত" : "Unconfirmed",
                },
                skipped: {
                  cls: "bg-white border-[#CFCFCF] text-[#666666]",
                  label: isBn ? "বাদ" : "Skipped",
                },
                future: {
                  cls: "bg-[#EFEAE4] border-[#DCD4CB] text-[#8A8279]",
                  label: isBn ? "পরবর্তী" : "Later",
                },
              }[cell.state];

              return (
                <span
                  key={`${cell.localDate}-${cell.scheduledTime}-${idx}`}
                  title={`${cell.localDate} ${cell.scheduledTime} — ${styleMap.label}`}
                  className={`h-8 w-8 rounded-full border-2 inline-flex items-center justify-center text-[11px] font-extrabold ${styleMap.cls}`}
                >
                  {cell.state === "recorded" ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  ) : cell.state === "upcoming" ? (
                    <Clock className="h-3.5 w-3.5" />
                  ) : cell.state === "unconfirmed" ? (
                    "?"
                  ) : cell.state === "skipped" ? (
                    "–"
                  ) : (
                    "·"
                  )}
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-[#555555]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2E7D52]" />
              <span>
                {isBn ? "রেকর্ডকৃত" : "Recorded"}: {course.recordedDosesCount}
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D98E1F]" />
              <span>
                {isBn ? "অনিশ্চিত" : "Unconfirmed"}: {course.unconfirmedPastDosesCount}
              </span>
            </span>
            {course.upcomingDosesCount !== null && (
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF8A42]" />
                <span>
                  {isBn ? "আসন্ন" : "Upcoming"}: {course.upcomingDosesCount}
                </span>
              </span>
            )}
            {course.scheduledDosesTotal !== null && (
              <span>
                {isBn ? "মোট নির্ধারিত" : "Scheduled"}: {course.scheduledDosesTotal}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Course Ended Calm Guidance (Never auto-extends!) */}
      {course.courseEnded && (
        <div
          role="status"
          className="rounded-[16px] bg-[#FFF8F1] border border-[#F2D3B8] p-3.5 space-y-2"
        >
          <p className="text-sm font-bold text-[#191919] flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 text-[#FF5900] shrink-0" />
            <span>
              {isBn
                ? "এই প্রেসক্রিপশন কোর্সের নির্ধারিত সময় শেষ হয়েছে।"
                : "You've reached the end of this prescribed course."}
            </span>
          </p>
          <p className="text-xs text-[#555555]">
            {isBn
              ? "পরবর্তী করণীয় সম্পর্কে আপনার ডাক্তারের নির্দেশনা দেখে নিন।"
              : "Review your doctor's instructions before continuing or stopping."}
          </p>
          <div className="flex flex-wrap gap-2">
            {course.prescriptionId && onViewPrescription && (
              <button
                type="button"
                onClick={() => onViewPrescription(course.prescriptionId!)}
                className="min-h-9 px-3 rounded-full bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>{isBn ? "প্রেসক্রিপশন দেখুন" : "View prescription"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Expanded Course Details */}
      {expanded && (
        <div className="pt-2 border-t border-[#F0F0F0] space-y-2.5 text-xs sm:text-sm text-[#555555]">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] p-2.5">
              <p className="text-[11px] font-bold text-[#777777]">
                {isBn ? "শুরুর তারিখ" : "Start date"}
              </p>
              <p className="font-bold text-[#191919] mt-0.5 inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>{course.startDate || (isBn ? "নির্ধারিত নয়" : "Ongoing")}</span>
              </p>
            </div>
            <div className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] p-2.5">
              <p className="text-[11px] font-bold text-[#777777]">
                {isBn ? "নির্ধারিত শেষ তারিখ" : "Scheduled end"}
              </p>
              <p className="font-bold text-[#191919] mt-0.5">
                {course.endDate ||
                  (isOngoing
                    ? isBn
                      ? "চলমান"
                      : "Ongoing"
                    : isBn
                      ? "নির্ধারিত নয়"
                      : "Not fixed")}
              </p>
            </div>
          </div>

          <p>
            <strong className="text-[#191919]">
              {isBn ? "রিমাইন্ডারের সময়:" : "Reminder times:"}
            </strong>{" "}
            {course.reminderTimes.length > 0
              ? course.reminderTimes
                  .map((tm) => formatTimeInTimezone(tm, timezone, lang))
                  .join(" · ")
              : isBn
                ? "প্রয়োজনে"
                : "As needed"}
          </p>

          {course.foodInstruction && (
            <p>
              <strong className="text-[#191919]">
                {isBn ? "খাবারের নিয়ম:" : "Food instructions:"}
              </strong>{" "}
              {course.foodInstruction}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {onViewDetails && (
              <button
                type="button"
                onClick={onViewDetails}
                className="min-h-10 px-3.5 rounded-[12px] bg-[#FFF3E8] border border-[#F3D3B8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Info className="h-3.5 w-3.5" />
                <span>{isBn ? "ওষুধের বিস্তারিত" : "Medicine details"}</span>
              </button>
            )}
            {course.prescriptionId && onViewPrescription && (
              <button
                type="button"
                onClick={() => onViewPrescription(course.prescriptionId!)}
                className="min-h-10 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>{isBn ? "প্রেসক্রিপশন" : "View prescription"}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
