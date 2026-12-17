/**
 * Shongi Platform-Neutral Caregiver Status Precedence & Currency Utilities.
 * Matches `src/lib/caregiver-status.ts` contract exactly.
 */
import type {
  AppLanguage,
  CaregiverParentSummary,
  SosIncident,
} from "./types";
import {
  formatTimeInTimezone,
  getCityLabelFromTimezone,
  toBanglaDigits,
} from "./timezone";

export type ParentDerivedStatusKind =
  | "active_sos"
  | "overdue_followup"
  | "awaiting_confirmation"
  | "explicit_skip"
  | "future_scheduled"
  | "revoked_or_paused"
  | "sync_error"
  | "unavailable";

export interface ParentStatusEvaluation {
  kind: ParentDerivedStatusKind;
  precedenceRank: number;
  tone: "danger" | "warning" | "accent" | "neutral";
  badgeEn: string;
  badgeBn: string;
  headlineEn: string;
  headlineBn: string;
  detailEn: string;
  detailBn: string;
}

function getLocalHourInTimezone(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hour12: false,
      timeZone,
    }).formatToParts(date);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 12);
    return Number.isNaN(h) ? 12 : h % 24;
  } catch {
    return date.getUTCHours();
  }
}

export function formatLastSyncedLabel(
  syncedAtUtc: string | null,
  parentTz: string,
  lang: AppLanguage
): string {
  if (!syncedAtUtc) {
    return lang === "bn" ? "এখনো সিঙ্ক হয়নি" : "Not synced yet";
  }
  const timeStr = formatTimeInTimezone(syncedAtUtc, parentTz, lang);
  const city = getCityLabelFromTimezone(parentTz, lang);
  return lang === "bn"
    ? `${city} সময় ${timeStr}-এ সর্বশেষ সিঙ্ক হয়েছে।`
    : `Last synced at ${timeStr}, ${city} time.`;
}

export function formatMinorAmount(minor: number, currency: string): string {
  const sym =
    currency === "BDT"
      ? "৳"
      : currency === "GBP"
        ? "£"
        : currency === "USD"
          ? "$"
          : `${currency} `;
  return `${sym}${(minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function evaluateParentStatus(input: {
  summary: CaregiverParentSummary;
  activeSosForParent: SosIncident | null;
  syncStatus: "idle" | "syncing" | "synced" | "offline" | "error";
  now: Date;
}): ParentStatusEvaluation {
  const { summary, activeSosForParent, syncStatus, now } = input;
  const p = summary.guardian;
  const grant = summary.grant;

  if (activeSosForParent && activeSosForParent.status === "active") {
    return {
      kind: "active_sos",
      precedenceRank: 1,
      tone: "danger",
      badgeEn: "Active SOS",
      badgeBn: "সক্রিয় জরুরি SOS",
      headlineEn: `${p.displayName} triggered an urgent SOS alert.`,
      headlineBn: `${p.displayName} জরুরি SOS সতর্কতা পাঠিয়েছেন।`,
      detailEn: "Open the SOS banner above to call or coordinate response.",
      detailBn: "সরাসরি কল বা সাড়া জানাতে উপরের SOS ব্যানার দেখুন।",
    };
  }

  const overdueDoses =
    grant.shareMedicines && summary.doses
      ? summary.doses.filter((d) => d.derivedState === "overdue")
      : [];
  if (overdueDoses.length > 0) {
    const first = overdueDoses[0];
    const schedTimeEn = formatTimeInTimezone(first.scheduledForUtc, p.timezone, "en");
    const schedTimeBn = formatTimeInTimezone(first.scheduledForUtc, p.timezone, "bn");
    return {
      kind: "overdue_followup",
      precedenceRank: 2,
      tone: "warning",
      badgeEn: "Unconfirmed dose",
      badgeBn: "ওষুধ এখনো নিশ্চিত নয়",
      headlineEn: `${first.labelSnapshot} (${schedTimeEn}) hasn’t been confirmed yet.`,
      headlineBn: `${first.labelSnapshot} (${schedTimeBn}) এখনো নিশ্চিত হয়নি।`,
      detailEn:
        overdueDoses.length > 1
          ? `${overdueDoses.length} doses past scheduled time without confirmation — missing data does not confirm a missed dose.`
          : "No confirmation recorded yet — send a gentle reminder or call if helpful.",
      detailBn:
        overdueDoses.length > 1
          ? `${toBanglaDigits(overdueDoses.length)}টি ডোজের নিশ্চিতকরণ এখনো পাওয়া যায়নি — তথ্য না থাকা মানেই ওষুধ বাদ পড়েছে তা নয়।`
          : "এখনো নিশ্চিতকরণ নথিভুক্ত হয়নি — চাইলে কোমল খোঁজ নিতে পারেন।",
    };
  }

  const snoozedDoses =
    grant.shareMedicines && summary.doses
      ? summary.doses.filter((d) => d.derivedState === "snoozed")
      : [];
  if (snoozedDoses.length > 0) {
    const first = snoozedDoses[0];
    return {
      kind: "awaiting_confirmation",
      precedenceRank: 3,
      tone: "accent",
      badgeEn: "Awaiting confirmation",
      badgeBn: "নিশ্চিতকরণের অপেক্ষায়",
      headlineEn: `${first.labelSnapshot} was snoozed for later.`,
      headlineBn: `${first.labelSnapshot} পরে নেওয়ার জন্য রাখা হয়েছে।`,
      detailEn: "Waiting for parent confirmation.",
      detailBn: "অভিভাবকের নিশ্চিতকরণের অপেক্ষায়।",
    };
  }

  const localHour = getLocalHourInTimezone(now, p.timezone);
  if (grant.shareMeals && summary.meals !== null) {
    const hasDinner = summary.meals.some((m) => m.mealSlot === "dinner");
    const hasLunch = summary.meals.some((m) => m.mealSlot === "lunch");
    if (localHour >= 20 && !hasDinner) {
      return {
        kind: "awaiting_confirmation",
        precedenceRank: 3,
        tone: "neutral",
        badgeEn: "Awaiting confirmation",
        badgeBn: "তথ্য এখনো আসেনি",
        headlineEn: "Dinner hasn’t been confirmed yet.",
        headlineBn: "রাতের খাবারের তথ্য এখনো পাওয়া যায়নি।",
        detailEn: "No dinner entry yet — this does not mean dinner was missed.",
        detailBn: "রাতের খাবার নথিভুক্ত হয়নি — এর অর্থ এই নয় যে খাবার খাওয়া হয়নি।",
      };
    }
    if (localHour >= 14 && localHour < 18 && !hasLunch) {
      return {
        kind: "awaiting_confirmation",
        precedenceRank: 3,
        tone: "neutral",
        badgeEn: "Awaiting confirmation",
        badgeBn: "তথ্য এখনো আসেনি",
        headlineEn: "Lunch hasn’t been confirmed yet.",
        headlineBn: "দুপুরের খাবারের তথ্য এখনো পাওয়া যায়নি।",
        detailEn: "No lunch entry yet — absence of a log does not mean lunch was skipped.",
        detailBn: "দুপুরের খাবার এখনো নথিভুক্ত হয়নি।",
      };
    }
  }

  const skippedDoses =
    grant.shareMedicines && summary.doses
      ? summary.doses.filter((d) => d.derivedState === "skipped")
      : [];
  const skippedMeals =
    grant.shareMeals && summary.meals
      ? summary.meals.filter((m) => m.adequacy === "skipped")
      : [];
  if (skippedDoses.length > 0 || skippedMeals.length > 0) {
    return {
      kind: "explicit_skip",
      precedenceRank: 4,
      tone: "neutral",
      badgeEn: "Explicitly skipped",
      badgeBn: "বাদ দেওয়া হয়েছে",
      headlineEn:
        skippedDoses.length > 0
          ? `${skippedDoses[0].labelSnapshot} was explicitly marked skipped.`
          : `${skippedMeals[0].mealSlot} was explicitly marked skipped.`,
      headlineBn:
        skippedDoses.length > 0
          ? `${skippedDoses[0].labelSnapshot} আজ বাদ দেওয়া হয়েছে।`
          : "একটি খাবার বাদ দেওয়া হয়েছে বলে নথিভুক্ত আছে।",
      detailEn: "Recorded directly by your parent.",
      detailBn: "অভিভাবক নিজে এটি নথিভুক্ত করেছেন।",
    };
  }

  const upcomingDose =
    grant.shareMedicines && summary.doses
      ? summary.doses.find((d) => d.derivedState === "upcoming")
      : null;
  if (upcomingDose) {
    const nextEn = formatTimeInTimezone(upcomingDose.scheduledForUtc, p.timezone, "en");
    const nextBn = formatTimeInTimezone(upcomingDose.scheduledForUtc, p.timezone, "bn");
    return {
      kind: "future_scheduled",
      precedenceRank: 5,
      tone: "accent",
      badgeEn: `Next at ${nextEn}`,
      badgeBn: `পরবর্তী ${nextBn}`,
      headlineEn: `Next scheduled medicine: ${upcomingDose.labelSnapshot} at ${nextEn}.`,
      headlineBn: `পরবর্তী নির্ধারিত ওষুধ: ${upcomingDose.labelSnapshot} (${nextBn})।`,
      detailEn: summary.lastConfirmedActivityLabelEn,
      detailBn: summary.lastConfirmedActivityLabelBn,
    };
  }

  const anyRoutineShared =
    grant.shareMedicines ||
    grant.shareMeals ||
    grant.shareGames ||
    grant.shareCheckIns;
  if (grant.status !== "approved" || !anyRoutineShared) {
    return {
      kind: "revoked_or_paused",
      precedenceRank: 6,
      tone: "neutral",
      badgeEn: "Sharing paused",
      badgeBn: "শেয়ারিং বন্ধ",
      headlineEn: `Routine activity categories are not shared by ${p.displayName}.`,
      headlineBn: `${p.displayName} বর্তমানে দৈনন্দিন বিভাগগুলো শেয়ার করেননি।`,
      detailEn: "Missing permission is not missing activity — only approved categories appear.",
      detailBn: "অনুমতি না থাকা মানে কার্যক্রম অনুপস্থিত নয় — কেবল অনুমোদিত বিভাগ দেখানো হয়।",
    };
  }

  if (syncStatus === "error" || syncStatus === "offline") {
    return {
      kind: "sync_error",
      precedenceRank: 7,
      tone: "warning",
      badgeEn: syncStatus === "offline" ? "Offline cache" : "Sync issue",
      badgeBn: syncStatus === "offline" ? "অফলাইন" : "সিঙ্ক সমস্যা",
      headlineEn:
        syncStatus === "offline"
          ? "Showing last synced information while offline."
          : "Could not refresh latest updates right now.",
      headlineBn:
        syncStatus === "offline"
          ? "অফলাইনে থাকায় সর্বশেষ সিঙ্ক করা তথ্য দেখাচ্ছে।"
          : "সর্বশেষ আপডেট রিফ্রেশ করা যায়নি।",
      detailEn: "Direct calling remains available anytime.",
      detailBn: "যেকোনো সময় সরাসরি ফোন কল করা যাবে।",
    };
  }

  const confirmedCount =
    summary.doses?.filter((d) => d.derivedState === "confirmed").length ?? 0;
  const totalDoses = summary.doses?.length ?? 0;
  if (summary.lastConfirmedActivityAt || (totalDoses > 0 && confirmedCount > 0)) {
    return {
      kind: "unavailable",
      precedenceRank: 8,
      tone: "neutral",
      badgeEn:
        totalDoses > 0
          ? `${confirmedCount} of ${totalDoses} recorded`
          : "Latest update recorded",
      badgeBn:
        totalDoses > 0
          ? `${toBanglaDigits(totalDoses)}টির মধ্যে ${toBanglaDigits(confirmedCount)}টি নথিভুক্ত`
          : "সর্বশেষ তথ্য নথিভুক্ত",
      headlineEn: summary.lastConfirmedActivityLabelEn,
      headlineBn: summary.lastConfirmedActivityLabelBn,
      detailEn: "Based solely on confirmed records shared today.",
      detailBn: "আজকের শেয়ারকৃত নিশ্চিত তথ্যের ভিত্তিতে।",
    };
  }

  return {
    kind: "unavailable",
    precedenceRank: 8,
    tone: "neutral",
    badgeEn: "No entries yet",
    badgeBn: "এখনো তথ্য নেই",
    headlineEn: "No shared activity recorded yet today.",
    headlineBn: "আজ এখনো কোনো শেয়ারকৃত তথ্য নথিভুক্ত হয়নি।",
    detailEn: "No entries yet does not imply a problem — send a gentle hello anytime.",
    detailBn: "কোনো তথ্য না থাকা মানে কোনো সমস্যা নয় — চাইলে খোঁজ নিতে পারেন।",
  };
}

export const ALLOWED_DEEP_LINK_PREFIXES = [
  "/parent",
  "/parent/medicines",
  "/adda",
  "/health",
  "/connect",
  "/profile",
  "/bazar",
  "/nutrition",
  "/scan",
  "/caregiver",
  "/invite/",
  "/join",
  "/onboarding",
] as const;

export function sanitizeShongiDeepLink(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  let cleaned = rawPath.trim();
  if (!cleaned) return null;
  // Strip custom scheme or https host if present
  cleaned = cleaned
    .replace(/^shongi(?:-dev)?:\/\//i, "/")
    .replace(/^https?:\/\/[^/]+/i, "");
  if (!cleaned.startsWith("/")) cleaned = `/${cleaned}`;
  // Reject protocol-relative or traversal paths
  if (cleaned.startsWith("//") || cleaned.includes("..")) return null;
  const pathname = cleaned.split("?")[0] ?? "";
  const allowed = ALLOWED_DEEP_LINK_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
  return allowed ? cleaned : null;
}
