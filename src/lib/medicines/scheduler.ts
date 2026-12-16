/**
 * Deterministic Medicine Schedule & Calendar Preview Engine.
 * - Generates schedules exclusively from explicitly confirmed structured inputs.
 * - Handles fixed-day courses, calendar-month courses (safe month-end clamping),
 *   ongoing courses, specific weekdays, interval-based regimens (every N hours),
 *   as-needed records (0 fixed daily reminders), and partial first days.
 * - Never guesses start dates, never fires elapsed first-day slots as overdue,
 *   and never converts interval regimens into meal times.
 */

import type {
  MedicineDurationType,
  MedicineScheduleType,
} from "@/lib/domain/medicine-types";
import { getLocalDateInTimezone, localDateTimeToUtcIso } from "@/lib/timezone";

function parseIsoDateParts(isoDate: string): { y: number; m: number; d: number } {
  const [y, m, d] = isoDate.split("-").map(Number);
  return { y, m, d };
}

function formatIsoDateParts(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const { y, m, d } = parseIsoDateParts(isoDate);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return formatIsoDateParts(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate()
  );
}

/**
 * Adds exact calendar months with safe month-end clamping
 * (e.g., 2026-01-31 + 1 month -> 2026-02-28; 2028-01-31 + 1 month -> 2028-02-29).
 * Never treats "1 month" as a hardcoded 30 days.
 */
export function addCalendarMonthsSafe(isoDate: string, months: number): string {
  const { y, m, d } = parseIsoDateParts(isoDate);
  const zeroBasedMonth = m - 1 + months;
  const targetYear = y + Math.floor(zeroBasedMonth / 12);
  const targetMonth = ((zeroBasedMonth % 12) + 12) % 12; // 0..11
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfTargetMonth);
  return formatIsoDateParts(targetYear, targetMonth + 1, clampedDay);
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = parseIsoDateParts(startIso);
  const e = parseIsoDateParts(endIso);
  const ms =
    Date.UTC(e.y, e.m - 1, e.d) - Date.UTC(s.y, s.m - 1, s.d);
  return Math.floor(ms / 86_400_000) + 1;
}

export function getDayOfWeekIso(isoDate: string): number {
  const { y, m, d } = parseIsoDateParts(isoDate);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function calculateCourseEndDate(input: {
  startDate: string;
  durationType: MedicineDurationType;
  durationValue: number | null;
  durationUnit: "days" | "weeks" | "months" | null;
}): string | null {
  if (
    input.durationType === "ongoing" ||
    input.durationType === "as_needed" ||
    input.durationType === "unknown"
  ) {
    return null;
  }
  if (!input.durationValue || input.durationValue <= 0 || !input.durationUnit) {
    return null;
  }

  if (input.durationUnit === "days") {
    return addDaysToIsoDate(input.startDate, input.durationValue - 1);
  }
  if (input.durationUnit === "weeks") {
    return addDaysToIsoDate(input.startDate, input.durationValue * 7 - 1);
  }
  // Calendar month: inclusive end date is one day before the calendar anniversary
  const anniversary = addCalendarMonthsSafe(input.startDate, input.durationValue);
  return addDaysToIsoDate(anniversary, -1);
}

/**
 * Generates exact HH:mm reminder times for an interval-based prescription
 * starting from the user's chosen first clock time (never substituting meal times).
 */
export function buildIntervalReminderTimes(
  firstTimeHhmm: string,
  intervalHours: number
): string[] {
  const safeHours = Math.max(1, Math.min(24, Math.round(intervalHours)));
  const [hStr, mStr] = firstTimeHhmm.split(":");
  const startMinutes = (Number(hStr) || 8) * 60 + (Number(mStr) || 0);
  const times: string[] = [];
  const count = Math.floor(24 / safeHours);
  for (let i = 0; i < count; i++) {
    const totalMin = (startMinutes + i * safeHours * 60) % (24 * 60);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, "0");
    const mm = String(totalMin % 60).padStart(2, "0");
    times.push(`${hh}:${mm}`);
  }
  return Array.from(new Set(times)).sort();
}

export interface SchedulePreviewInput {
  medicineName: string;
  strengthLabel?: string;
  scheduleType: MedicineScheduleType;
  startDate: string; // YYYY-MM-DD
  durationType: MedicineDurationType;
  durationValue: number | null;
  durationUnit: "days" | "weeks" | "months" | null;
  reminderTimes: string[]; // HH:mm
  weekdays?: number[] | null; // 0..6
  intervalHours?: number | null;
  timezone: string;
  skipElapsedOnStart?: boolean;
  now?: Date;
}

export interface SchedulePreviewResult {
  startDate: string;
  endDate: string | null;
  totalDays: number | null;
  reminderTimes: string[];
  totalScheduledOccurrences: number | null;
  previewDays: {
    localDate: string;
    times: string[];
    skippedElapsedTimes: string[];
  }[];
}

export function shouldGenerateOccurrenceOnDate(opts: {
  localDate: string;
  scheduleType: MedicineScheduleType;
  startDate: string | null;
  endDate: string | null;
  weekdays: number[] | null;
  reminderTime: string;
  timezone: string;
  skipElapsedOnStart: boolean;
  courseStatus?: string;
  now?: Date;
}): boolean {
  if (opts.courseStatus && opts.courseStatus !== "active") return false;
  if (opts.scheduleType === "as_needed") return false;
  if (opts.startDate && opts.localDate < opts.startDate) return false;
  if (opts.endDate && opts.localDate > opts.endDate) return false;

  if (
    opts.scheduleType === "weekdays" &&
    Array.isArray(opts.weekdays) &&
    opts.weekdays.length > 0
  ) {
    const dow = getDayOfWeekIso(opts.localDate);
    if (!opts.weekdays.includes(dow)) return false;
  }

  // Partial first day: do not create already-elapsed doses on start date as if due now
  if (
    opts.skipElapsedOnStart &&
    opts.startDate &&
    opts.localDate === opts.startDate
  ) {
    const now = opts.now ?? new Date();
    const todayLocal = getLocalDateInTimezone(now, opts.timezone);
    if (opts.localDate === todayLocal) {
      const slotUtcMs = Date.parse(
        localDateTimeToUtcIso(opts.localDate, opts.reminderTime, opts.timezone)
      );
      if (slotUtcMs < now.getTime() - 5 * 60_000) {
        return false;
      }
    }
  }

  return true;
}

export function buildDeterministicSchedulePreview(
  input: SchedulePreviewInput
): SchedulePreviewResult {
  const now = input.now ?? new Date();
  const todayLocal = getLocalDateInTimezone(now, input.timezone);

  if (input.scheduleType === "as_needed" || input.durationType === "as_needed") {
    return {
      startDate: input.startDate,
      endDate: null,
      totalDays: null,
      reminderTimes: [],
      totalScheduledOccurrences: 0,
      previewDays: [],
    };
  }

  const effectiveTimes =
    input.scheduleType === "interval" && input.intervalHours
      ? buildIntervalReminderTimes(
          input.reminderTimes[0] || "08:00",
          input.intervalHours
        )
      : Array.from(new Set(input.reminderTimes)).sort();

  const endDate = calculateCourseEndDate({
    startDate: input.startDate,
    durationType: input.durationType,
    durationValue: input.durationValue,
    durationUnit: input.durationUnit,
  });

  const totalDays = endDate ? diffDaysInclusive(input.startDate, endDate) : null;
  const horizonDays = totalDays ? Math.min(totalDays, 366) : 14;
  const previewDays: SchedulePreviewResult["previewDays"] = [];
  let countedTotal = 0;

  for (let offset = 0; offset < horizonDays; offset++) {
    const localDate = addDaysToIsoDate(input.startDate, offset);
    if (endDate && localDate > endDate) break;

    if (
      input.scheduleType === "weekdays" &&
      input.weekdays &&
      input.weekdays.length > 0 &&
      !input.weekdays.includes(getDayOfWeekIso(localDate))
    ) {
      continue;
    }

    const activeTimes: string[] = [];
    const skippedElapsedTimes: string[] = [];

    for (const time of effectiveTimes) {
      if (
        input.skipElapsedOnStart &&
        localDate === input.startDate &&
        localDate === todayLocal
      ) {
        const slotUtc = Date.parse(
          localDateTimeToUtcIso(localDate, time, input.timezone)
        );
        if (slotUtc < now.getTime() - 5 * 60_000) {
          skippedElapsedTimes.push(time);
          continue;
        }
      }
      activeTimes.push(time);
    }

    countedTotal += activeTimes.length;
    if (previewDays.length < 14) {
      previewDays.push({
        localDate,
        times: activeTimes,
        skippedElapsedTimes,
      });
    }
  }

  return {
    startDate: input.startDate,
    endDate,
    totalDays,
    reminderTimes: effectiveTimes,
    totalScheduledOccurrences: totalDays !== null ? countedTotal : null,
    previewDays,
  };
}
