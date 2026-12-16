import type { AppLanguage, DoseDerivedState, DoseOccurrence, GameSession } from "@/lib/domain/types";

export const DEFAULT_GUARDIAN_TIMEZONE = "Asia/Dhaka";

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz?: string | null): string {
  const clean = (tz ?? "").trim();
  if (clean && isValidTimezone(clean)) return clean;
  return DEFAULT_GUARDIAN_TIMEZONE;
}

/**
 * Returns YYYY-MM-DD in the specified IANA timezone.
 */
export function getLocalDateInTimezone(date: Date, timeZone: string): string {
  const tz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getLastNDatesInTimezone(
  days: number,
  timeZone: string,
  now = new Date()
): string[] {
  const tz = normalizeTimezone(timeZone);
  const todayStr = getLocalDateInTimezone(now, tz);
  const [y, m, d] = todayStr.split("-").map(Number);
  const results: string[] = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d - i, 12, 0, 0));
    results.push(dt.toISOString().slice(0, 10));
  }
  return results;
}

/**
 * Returns offset in minutes (UTC + offsetMinutes = localTime) for a given UTC instant and IANA zone.
 */
export function getTimezoneOffsetMinutes(date: Date, timeZone: string): number {
  const tz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = get("hour") === 24 ? 0 : get("hour");
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    hour,
    get("minute"),
    get("second")
  );
  return Math.round((asUtc - date.getTime()) / 60000);
}

/**
 * Converts a local date ("YYYY-MM-DD") and time ("HH:mm") in `timeZone` into a UTC ISO string.
 */
export function localDateTimeToUtcIso(
  localDate: string,
  hhmm: string,
  timeZone: string
): string {
  const tz = normalizeTimezone(timeZone);
  const [year, month, day] = localDate.split("-").map(Number);
  const [hour, minute] = hhmm.split(":").map(Number);

  // First approximation treating local components as UTC
  const approxUtcMs = Date.UTC(year, (month || 1) - 1, day || 1, hour || 0, minute || 0, 0);
  const offset1 = getTimezoneOffsetMinutes(new Date(approxUtcMs), tz);
  const candidateMs = approxUtcMs - offset1 * 60_000;
  // Re-evaluate offset at candidate instant for DST transitions
  const offset2 = getTimezoneOffsetMinutes(new Date(candidateMs), tz);
  const finalMs = approxUtcMs - offset2 * 60_000;
  return new Date(finalMs).toISOString();
}

export function formatTimeInTimezone(
  isoOrHhmm: string,
  timeZone: string,
  lang: AppLanguage = "en"
): string {
  const tz = normalizeTimezone(timeZone);
  const locale = lang === "bn" ? "bn-BD" : "en-US";
  if (/^\d{1,2}:\d{2}$/.test(isoOrHhmm.trim())) {
    const [h, m] = isoOrHhmm.split(":").map(Number);
    const d = new Date(Date.UTC(2026, 0, 1, h || 0, m || 0));
    return new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(d);
  }
  const date = new Date(isoOrHhmm);
  if (Number.isNaN(date.getTime())) return isoOrHhmm;
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: tz,
  }).format(date);
}

export function formatDateInTimezone(
  dateOrIso: Date | string,
  timeZone: string,
  lang: AppLanguage = "en"
): string {
  const tz = normalizeTimezone(timeZone);
  const d = typeof dateOrIso === "string" ? new Date(dateOrIso) : dateOrIso;
  if (Number.isNaN(d.getTime())) return String(dateOrIso);
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: tz,
  }).format(d);
}

export function formatTimezoneDiffLabel(
  guardianTz: string,
  viewerTz: string,
  lang: AppLanguage = "en"
): string | null {
  const gTz = normalizeTimezone(guardianTz);
  const vTz = normalizeTimezone(viewerTz);
  const now = new Date();
  const gOff = getTimezoneOffsetMinutes(now, gTz);
  const vOff = getTimezoneOffsetMinutes(now, vTz);
  const diffMin = gOff - vOff;
  if (diffMin === 0) return null;

  const absHours = Math.floor(Math.abs(diffMin) / 60);
  const remMins = Math.abs(diffMin) % 60;
  const city = gTz.split("/").pop()?.replace(/_/g, " ") ?? gTz;
  const amount =
    remMins > 0 ? `${absHours}h ${remMins}m` : `${absHours}h`;

  if (lang === "bn") {
    const dir = diffMin > 0 ? "এগিয়ে" : "পিছিয়ে";
    return `${city} সময় · আপনার থেকে ${amount} ${dir}`;
  }
  const dir = diffMin > 0 ? "ahead of you" : "behind you";
  return `${city} time · ${amount} ${dir}`;
}

export function isWithinQuietHours(
  now: Date,
  timeZone: string,
  startHhmm: string,
  endHhmm: string
): boolean {
  const tz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(now);

  const curH = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const curM = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const curMins = curH * 60 + curM;

  const [sh, sm] = startHhmm.split(":").map(Number);
  const [eh, em] = endHhmm.split(":").map(Number);
  const startMins = (sh || 0) * 60 + (sm || 0);
  const endMins = (eh || 0) * 60 + (em || 0);

  if (startMins === endMins) return false;
  if (startMins < endMins) {
    return curMins >= startMins && curMins < endMins;
  }
  // Overnight quiet hours e.g. 22:00 to 07:00
  return curMins >= startMins || curMins < endMins;
}

export const DOSE_OVERDUE_GRACE_MS = 30 * 60 * 1000;

export function deriveDoseState(
  occurrence: Pick<DoseOccurrence, "status" | "scheduledForUtc" | "snoozedUntilUtc">,
  nowMs = Date.now(),
  graceMs = DOSE_OVERDUE_GRACE_MS
): DoseDerivedState {
  if (occurrence.status === "taken") return "confirmed";
  if (occurrence.status === "skipped") return "skipped";

  if (occurrence.snoozedUntilUtc) {
    const snoozeMs = Date.parse(occurrence.snoozedUntilUtc);
    if (!Number.isNaN(snoozeMs) && snoozeMs > nowMs) {
      return "snoozed";
    }
  }

  const schedMs = Date.parse(occurrence.scheduledForUtc);
  if (!Number.isNaN(schedMs) && nowMs > schedMs + graceMs) {
    return "overdue";
  }

  return "upcoming";
}

export const GAME_ACTIVE_PRESENCE_MS = 90_000;

export function isGameActivelyPlaying(
  session: Pick<GameSession, "status" | "lastActivityAtUtc">,
  nowMs = Date.now()
): boolean {
  if (session.status !== "playing") return false;
  const lastMs = Date.parse(session.lastActivityAtUtc);
  if (Number.isNaN(lastMs)) return false;
  return nowMs - lastMs <= GAME_ACTIVE_PRESENCE_MS;
}

export function formatRelativeAge(
  iso: string | null | undefined,
  lang: AppLanguage = "en",
  nowMs = Date.now()
): string {
  if (!iso) return lang === "bn" ? "তথ্য নেই" : "No data";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 45) return lang === "bn" ? "এইমাত্র" : "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) {
    return lang === "bn" ? `${mins} মিনিট আগে` : `${mins}m ago`;
  }
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return lang === "bn" ? `${hrs} ঘণ্টা আগে` : `${hrs}h ago`;
  }
  const days = Math.floor(hrs / 24);
  return lang === "bn" ? `${days} দিন আগে` : `${days}d ago`;
}
