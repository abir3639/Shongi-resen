import type {
  AppLanguage,
  CaregiverParentSummary,
  SosIncident,
} from "@/lib/domain/types";
import {
  formatDateInTimezone,
  formatTimeInTimezone,
  getLocalDateInTimezone,
} from "@/lib/timezone";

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
  precedenceRank: number; // 1 = highest priority (SOS), 8 = lowest
  tone: "danger" | "warning" | "accent" | "neutral";
  badgeEn: string;
  badgeBn: string;
  headlineEn: string;
  headlineBn: string;
  detailEn: string;
  detailBn: string;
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

export interface PrioritizedNextAction {
  kind: "sos" | "overdue_med" | "awaiting_meal" | "warm_checkin" | "add_phone";
  guardianId: string;
  guardianName: string;
  titleEn: string;
  titleBn: string;
  descEn: string;
  descBn: string;
  ctaEn: string;
  ctaBn: string;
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

export function formatDualTimezoneDates(
  now: Date,
  caregiverTz: string,
  parentTz: string,
  lang: AppLanguage
): DualTimezoneSummary {
  const cgIsoDate = getLocalDateInTimezone(now, caregiverTz);
  const pIsoDate = getLocalDateInTimezone(now, parentTz);
  const crossesMidnight = cgIsoDate !== pIsoDate;

  const nowIso = now.toISOString();
  const cgTime = formatTimeInTimezone(nowIso, caregiverTz, lang);
  const pTime = formatTimeInTimezone(nowIso, parentTz, lang);
  const cgDate = formatDateInTimezone(now, caregiverTz, lang);
  const pDate = formatDateInTimezone(now, parentTz, lang);
  const cgCity = getCityLabelFromTimezone(caregiverTz, lang);
  const pCity = getCityLabelFromTimezone(parentTz, lang);

  if (caregiverTz === parentTz) {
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

export function formatLastSyncedLabel(
  syncedAtUtc: string | null,
  parentTz: string,
  lang: AppLanguage
): string {
  if (!syncedAtUtc) {
    return lang === "bn"
      ? "এখনো সিঙ্ক হয়নি"
      : "Not synced yet";
  }
  const timeStr = formatTimeInTimezone(syncedAtUtc, parentTz, lang);
  const city = getCityLabelFromTimezone(parentTz, lang);
  return lang === "bn"
    ? `${city} সময় ${timeStr}-এ সর্বশেষ তথ্য আপডেট হয়েছে।`
    : `Last synced at ${timeStr}, ${city} time.`;
}

/**
 * Deterministic status precedence engine for a single parent.
 *
 * Strict Precedence:
 * 1. active_sos (NEVER obscured by offline, sync error, or stale status)
 * 2. overdue_followup (overdue unconfirmed medicine dose)
 * 3. awaiting_confirmation (expected meal window unconfirmed or snoozed dose — NEVER claims missed)
 * 4. explicit_skip (parent explicitly skipped a dose or meal)
 * 5. future_scheduled (next scheduled dose upcoming today)
 * 6. revoked_or_paused (sharing paused or revoked — NEVER presented as missing activity)
 * 7. sync_error (sync failure when no active SOS)
 * 8. unavailable (no shared records yet — NEVER shows a green "safe" badge or opaque score)
 */
export function evaluateParentStatus(input: {
  summary: CaregiverParentSummary;
  activeSosForParent: SosIncident | null;
  syncStatus: "idle" | "syncing" | "synced" | "offline" | "error";
  now: Date;
}): ParentStatusEvaluation {
  const { summary, activeSosForParent, syncStatus, now } = input;
  const p = summary.guardian;
  const grant = summary.grant;

  // 1. Active SOS ALWAYS takes highest priority (even offline or sync_error!)
  if (activeSosForParent && activeSosForParent.status === "active") {
    return {
      kind: "active_sos",
      precedenceRank: 1,
      tone: "danger",
      badgeEn: "Active SOS",
      badgeBn: "সক্রিয় জরুরি SOS",
      headlineEn: `${p.displayName} triggered an urgent SOS alert.`,
      headlineBn: `${p.displayName} জরুরি SOS সতর্কতা পাঠিয়েছেন।`,
      detailEn: "Open the SOS panel above to call or coordinate a responder.",
      detailBn: "সরাসরি কল বা সাড়া জানাতে উপরের SOS প্যানেল দেখুন।",
    };
  }

  // 2. Overdue unconfirmed medicine dose (when medicines shared)
  const overdueDoses =
    grant.shareMedicines && summary.doses
      ? summary.doses.filter((d) => d.derivedState === "overdue")
      : [];
  if (overdueDoses.length > 0) {
    const first = overdueDoses[0];
    const schedTimeEn = formatTimeInTimezone(
      first.scheduledForUtc,
      p.timezone,
      "en"
    );
    const schedTimeBn = formatTimeInTimezone(
      first.scheduledForUtc,
      p.timezone,
      "bn"
    );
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
          ? `${overdueDoses.length} doses past scheduled time without confirmation — absence of a record does not confirm a missed dose.`
          : "No confirmation recorded yet — send a gentle check-in or call if helpful.",
      detailBn:
        overdueDoses.length > 1
          ? `${overdueDoses.length}টি ডোজের নিশ্চিতকরণ এখনো পাওয়া যায়নি — তথ্য না থাকা মানেই ওষুধ বাদ পড়েছে তা নয়।`
          : "এখনো নিশ্চিতকরণ নথিভুক্ত হয়নি — চাইলে কোমল খোঁজ নিতে পারেন।",
    };
  }

  // 3. Awaiting confirmation (snoozed dose OR unconfirmed meal window without assuming missed)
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
      headlineBn: `${first.labelSnapshot} একটু পরে নেওয়ার জন্য রাখা হয়েছে।`,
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
        detailEn:
          "No dinner entry yet — this does not mean dinner was missed.",
        detailBn:
          "রাতের খাবার নথিভুক্ত হয়নি — এর অর্থ এই নয় যে খাবার খাওয়া হয়নি।",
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

  // 4. Explicit skip (parent explicitly marked skipped)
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
          : `একটি খাবার বাদ দেওয়া হয়েছে বলে নথিভুক্ত আছে।`,
      detailEn: "Recorded directly by your parent.",
      detailBn: "অভিভাবক নিজে এটি নথিভুক্ত করেছেন।",
    };
  }

  // 5. Future scheduled event
  const upcomingDose =
    grant.shareMedicines && summary.doses
      ? summary.doses.find((d) => d.derivedState === "upcoming")
      : null;
  if (upcomingDose) {
    const nextEn = formatTimeInTimezone(
      upcomingDose.scheduledForUtc,
      p.timezone,
      "en"
    );
    const nextBn = formatTimeInTimezone(
      upcomingDose.scheduledForUtc,
      p.timezone,
      "bn"
    );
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

  // 6. Revoked or all routine sharing paused (NEVER misrepresented as missing activity!)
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
      detailEn:
        "Missing permission is not missing activity — only categories approved by your parent appear.",
      detailBn:
        "অনুমতি না থাকা মানে কার্যক্রম অনুপস্থিত নয় — কেবল অনুমোদিত বিভাগ দেখানো হয়।",
    };
  }

  // 7. Sync error or offline (ONLY when no active SOS!)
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

  // 8. Neutral / recorded or unavailable — NEVER a blanket green "safe" indicator!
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
          ? `${totalDoses}টির মধ্যে ${confirmedCount}টি নথিভুক্ত`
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

export function pickPrioritizedNextAction(input: {
  summaries: CaregiverParentSummary[];
  activeSosIncidents: SosIncident[];
  syncStatus: "idle" | "syncing" | "synced" | "offline" | "error";
  now: Date;
}): PrioritizedNextAction | null {
  const { summaries, activeSosIncidents, syncStatus, now } = input;
  if (activeSosIncidents.length > 0) {
    const sos = activeSosIncidents[0];
    const name = sos.guardianName || "Parent";
    return {
      kind: "sos",
      guardianId: sos.guardianId,
      guardianName: name,
      titleEn: `Respond to ${name}'s active SOS`,
      titleBn: `${name}-এর সক্রিয় জরুরি SOS-এ সাড়া দিন`,
      descEn: "Coordinate with siblings or call directly immediately.",
      descBn: "তাৎক্ষণিকভাবে কল করুন বা পরিবারের অন্যদের সাথে সমন্বয় করুন।",
      ctaEn: "View SOS panel",
      ctaBn: "SOS প্যানেল দেখুন",
    };
  }

  const evaluated = summaries
    .map((s) => ({
      summary: s,
      status: evaluateParentStatus({
        summary: s,
        activeSosForParent: null,
        syncStatus,
        now,
      }),
    }))
    .sort((a, b) => a.status.precedenceRank - b.status.precedenceRank);

  const top = evaluated[0];
  if (!top) return null;

  if (top.status.kind === "overdue_followup") {
    return {
      kind: "overdue_med",
      guardianId: top.summary.guardian.id,
      guardianName: top.summary.guardian.displayName,
      titleEn: `Check in with ${top.summary.guardian.displayName}`,
      titleBn: `${top.summary.guardian.displayName}-এর খোঁজ নিন`,
      descEn: top.status.headlineEn,
      descBn: top.status.headlineBn,
      ctaEn: "Send gentle reminder",
      ctaBn: "কোমল রিমাইন্ডার পাঠান",
    };
  }

  if (top.status.kind === "awaiting_confirmation") {
    return {
      kind: "awaiting_meal",
      guardianId: top.summary.guardian.id,
      guardianName: top.summary.guardian.displayName,
      titleEn: `Ask ${top.summary.guardian.displayName} how their evening is going`,
      titleBn: `${top.summary.guardian.displayName}-কে সন্ধ্যার খোঁজ জানান`,
      descEn: top.status.headlineEn,
      descBn: top.status.headlineBn,
      ctaEn: "Send warm check-in",
      ctaBn: "খোঁজ পাঠান",
    };
  }

  const missingPhoneParent = summaries.find((s) => !s.guardian.phone.trim());
  if (missingPhoneParent) {
    return {
      kind: "add_phone",
      guardianId: missingPhoneParent.guardian.id,
      guardianName: missingPhoneParent.guardian.displayName,
      titleEn: `Add or request ${missingPhoneParent.guardian.displayName}'s phone number`,
      titleBn: `${missingPhoneParent.guardian.displayName}-এর ফোন নম্বর যুক্ত করতে বলুন`,
      descEn: "Having a phone number saved enables one-tap calling even offline.",
      descBn: "ফোন নম্বর সংরক্ষিত থাকলে অফলাইনেও এক ট্যাপে সরাসরি কল করা যাবে।",
      ctaEn: "Request via message",
      ctaBn: "বার্তা পাঠান",
    };
  }

  return {
    kind: "warm_checkin",
    guardianId: top.summary.guardian.id,
    guardianName: top.summary.guardian.displayName,
    titleEn: `Send a quick hello to ${top.summary.guardian.displayName}`,
    titleBn: `${top.summary.guardian.displayName}-কে একটু ভালোবাসার খোঁজ পাঠান`,
    descEn: "Even on quiet days, a warm hello means the world.",
    descBn: "সাধারণ দিনেও একটি আন্তরিক বার্তা অনেক আনন্দ দেয়।",
    ctaEn: "Send “Checking in”",
    ctaBn: "“কেমন আছেন?” পাঠান",
  };
}
