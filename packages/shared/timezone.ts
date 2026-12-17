/**
 * Shongi Platform-Neutral Timezone, Date & Dose State Utilities.
 * Zero React / Next.js / Node dependencies — safe for both Web and React Native (Hermes).
 */
import type {
  AppLanguage,
  DoseDerivedState,
  DoseOccurrence,
  GameSession,
} from "./types";

export const DEFAULT_GUARDIAN_TIMEZONE = "Asia/Dhaka";

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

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
    const formatted = new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(d);
    return lang === "bn" ? toBanglaDigits(formatted) : formatted;
  }
  const date = new Date(isoOrHhmm);
  if (Number.isNaN(date.getTime())) return isoOrHhmm;
  const formatted = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: tz,
  }).format(date);
  return lang === "bn" ? toBanglaDigits(formatted) : formatted;
}

export function formatDateInTimezone(
  dateOrIso: Date | string,
  timeZone: string,
  lang: AppLanguage = "en"
): string {
  const tz = normalizeTimezone(timeZone);
  const d = typeof dateOrIso === "string" ? new Date(dateOrIso) : dateOrIso;
  if (Number.isNaN(d.getTime())) return String(dateOrIso);
  const formatted = new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: tz,
  }).format(d);
  return lang === "bn" ? toBanglaDigits(formatted) : formatted;
}

export function formatTimezoneDiffLabel(
  guardianTz: string,
  viewerTz: string,
  lang: AppLanguage = "en",
  now = new Date()
): string | null {
  const gTz = normalizeTimezone(guardianTz);
  const vTz = normalizeTimezone(viewerTz);
  const gOff = getTimezoneOffsetMinutes(now, gTz);
  const vOff = getTimezoneOffsetMinutes(now, vTz);
  const diffMin = gOff - vOff;
  if (diffMin === 0) return null;

  const absHours = Math.floor(Math.abs(diffMin) / 60);
  const remMins = Math.abs(diffMin) % 60;
  const city = getCityLabelFromTimezone(gTz, lang);
  const amountRaw = remMins > 0 ? `${absHours}h ${remMins}m` : `${absHours}h`;

  if (lang === "bn") {
    const dir = diffMin > 0 ? "এগিয়ে" : "পিছিয়ে";
    return `${city} সময় · আপনার থেকে ${toBanglaDigits(amountRaw)} ${dir}`;
  }
  const dir = diffMin > 0 ? "ahead of you" : "behind you";
  return `${city} time · ${amountRaw} ${dir}`;
}

export function getCityLabelFromTimezone(
  timeZone: string,
  lang: AppLanguage
): string {
  if (timeZone === "Asia/Dhaka") return lang === "bn" ? "ঢাকা" : "Dhaka";
  if (timeZone === "Europe/London") return lang === "bn" ? "লন্ডন" : "London";
  if (timeZone === "America/New_York")
    return lang === "bn" ? "নিউ ইয়র্ক" : "New York";
  if (timeZone === "America/Toronto")
    return lang === "bn" ? "টরন্টো" : "Toronto";
  const parts = timeZone.split("/");
  return (parts[parts.length - 1] || timeZone).replace(/_/g, " ");
}

export interface DualTimezoneSummary {
  caregiverLocalTime: string;
  caregiverLocalDate: string;
  parentLocalTime: string;
  parentLocalDate: string;
  crossesMidnight: boolean;
  labelEn: string;
  labelBn: string;
}

export function formatDualTimezoneDates(
  now: Date,
  caregiverTz: string,
  parentTz: string,
  lang: AppLanguage
): DualTimezoneSummary {
  const cgTz = normalizeTimezone(caregiverTz);
  const pTz = normalizeTimezone(parentTz);
  const cgIsoDate = getLocalDateInTimezone(now, cgTz);
  const pIsoDate = getLocalDateInTimezone(now, pTz);
  const crossesMidnight = cgIsoDate !== pIsoDate;

  const nowIso = now.toISOString();
  const cgTime = formatTimeInTimezone(nowIso, cgTz, lang);
  const pTime = formatTimeInTimezone(nowIso, pTz, lang);
  const cgDate = formatDateInTimezone(now, cgTz, lang);
  const pDate = formatDateInTimezone(now, pTz, lang);
  const cgCity = getCityLabelFromTimezone(cgTz, lang);
  const pCity = getCityLabelFromTimezone(pTz, lang);

  if (cgTz === pTz) {
    return {
      caregiverLocalTime: cgTime,
      caregiverLocalDate: cgDate,
      parentLocalTime: pTime,
      parentLocalDate: pDate,
      crossesMidnight: false,
      labelEn: `${pCity}: ${pTime} · ${pDate}`,
      labelBn: `${pCity}: ${pTime} · ${pDate}`,
    };
  }

  return {
    caregiverLocalTime: cgTime,
    caregiverLocalDate: cgDate,
    parentLocalTime: pTime,
    parentLocalDate: pDate,
    crossesMidnight,
    labelEn: crossesMidnight
      ? `${pCity}: ${pTime} (${pDate}) · Your time (${cgCity}): ${cgTime} (${cgDate})`
      : `${pCity}: ${pTime} · Your time (${cgCity}): ${cgTime}`,
    labelBn: crossesMidnight
      ? `${pCity}: ${pTime} (${pDate}) · আপনার সময় (${cgCity}): ${cgTime} (${cgDate})`
      : `${pCity}: ${pTime} · আপনার সময় (${cgCity}): ${cgTime}`,
  };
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
    return lang === "bn" ? `${toBanglaDigits(mins)} মিনিট আগে` : `${mins}m ago`;
  }
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return lang === "bn" ? `${toBanglaDigits(hrs)} ঘণ্টা আগে` : `${hrs}h ago`;
  }
  const days = Math.floor(hrs / 24);
  return lang === "bn" ? `${toBanglaDigits(days)} দিন আগে` : `${days}d ago`;
}

export function getGreetingPeriod(date: Date, timeZone: string): "morning" | "afternoon" | "evening" | "night" {
  const tz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour12: false,
    hour: "2-digit",
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 9) % 24;
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}
