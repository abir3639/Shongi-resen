/**
 * Deterministic Bangladeshi Prescription Parser & Clinical-Safety Review Evaluator.
 * - Converts Bengali numerals (০-৯) and vulgar fractions (½, ¼, ¾) accurately while preserving original text.
 * - Never invents missing dosages, strengths, food instructions, or treatment durations.
 * - Never silently converts units or turns "as needed" (প্রয়োজনে / PRN) into fixed daily schedules.
 * - Separates Medicines from Investigations, Follow-ups, and General Notes.
 */

import type {
  ExtractionReviewState,
  MedicineDurationType,
  PrescriptionMedicineRecord,
} from "@/lib/domain/medicine-types";

const BENGALI_DIGITS: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

export function normalizeNumerals(input: string): string {
  return input
    .replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch)
    .replace(/½/g, "0.5")
    .replace(/¼/g, "0.25")
    .replace(/¾/g, "0.75");
}

const DOSAGE_FORMS: { pattern: RegExp; canonical: string }[] = [
  { pattern: /\b(?:tab\.?|tablet|ট্যাব(?:লেট)?)\b/i, canonical: "Tablet" },
  { pattern: /\b(?:cap\.?|capsule|ক্যাপ(?:সুল)?)\b/i, canonical: "Capsule" },
  { pattern: /\b(?:syr\.?|syrup|সিরাপ)\b/i, canonical: "Syrup" },
  { pattern: /\b(?:susp\.?|suspension|সাসপেনশন)\b/i, canonical: "Suspension" },
  { pattern: /\b(?:cream|ক্রিম)\b/i, canonical: "Cream" },
  { pattern: /\b(?:oint\.?|ointment|মলম)\b/i, canonical: "Ointment" },
  { pattern: /\b(?:drops?|ড্রপ(?:স)?|ফোঁটা)\b/i, canonical: "Drops" },
  { pattern: /\b(?:inhaler|ইনহেলার)\b/i, canonical: "Inhaler" },
  { pattern: /\b(?:lotion|লোশন)\b/i, canonical: "Lotion" },
  { pattern: /\b(?:inj\.?|injection|ইনজেকশন)\b/i, canonical: "Injection" },
  { pattern: /\b(?:sachet|স্যাশে|প্যাকেট)\b/i, canonical: "Sachet" },
];

export function parseDosageForm(text: string): string | null {
  for (const entry of DOSAGE_FORMS) {
    if (entry.pattern.test(text)) return entry.canonical;
  }
  return null;
}

export function parseStrength(text: string): {
  strengthValue: string | null;
  strengthUnit: string | null;
} {
  const norm = normalizeNumerals(text);
  // Preserve exact visible unit without conversion (mg/5mL, mcg/5mL, IU/mL, mg/mL, mcg, mg, mL, IU, %, g)
  const match = norm.match(
    /(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)?)\s*(mcg\/\d*\s*mL|mcg\/\d*\s*ml|mg\/\d*\s*mL|mg\/\d*\s*ml|IU\/\d*\s*mL|IU\/\d*\s*ml|mcg|mg|mL|ml|IU|%|g)\b/i
  );
  if (!match) return { strengthValue: null, strengthUnit: null };

  const rawUnit = match[2].replace(/\s+/g, "");
  let preservedUnit = rawUnit;
  if (/^mg\/(\d*)ml$/i.test(rawUnit)) {
    preservedUnit = rawUnit.replace(/mg\/(\d*)ml/i, "mg/$1mL");
  } else if (/^mcg\/(\d*)ml$/i.test(rawUnit)) {
    preservedUnit = rawUnit.replace(/mcg\/(\d*)ml/i, "mcg/$1mL");
  } else if (/^iu\/(\d*)ml$/i.test(rawUnit)) {
    preservedUnit = rawUnit.replace(/iu\/(\d*)ml/i, "IU/$1mL");
  } else if (/^ml$/i.test(rawUnit)) preservedUnit = "mL";
  else if (/^iu$/i.test(rawUnit)) preservedUnit = "IU";
  else if (/^mg$/i.test(rawUnit)) preservedUnit = "mg";
  else if (/^mcg$/i.test(rawUnit)) preservedUnit = "mcg";
  else if (/^g$/i.test(rawUnit)) preservedUnit = "g";

  return {
    strengthValue: match[1].replace(/\s+/g, ""),
    strengthUnit: preservedUnit,
  };
}

export interface ParsedFrequency {
  raw: string | null;
  morningQuantity: number | null;
  afternoonQuantity: number | null;
  eveningQuantity: number | null;
  nightQuantity: number | null;
  intervalInstructions: string | null;
  asNeeded: boolean;
  ambiguous: boolean;
  hasFraction: boolean;
}

function parseQtyToken(token: string): number | null {
  const cleaned = normalizeNumerals(token).trim();
  if (/^\d+\/\d+$/.test(cleaned)) {
    const [num, den] = cleaned.split("/").map(Number);
    return den > 0 ? Number((num / den).toFixed(3)) : null;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseBangladeshiFrequency(text: string): ParsedFrequency {
  const norm = normalizeNumerals(text);
  const asNeeded =
    /\b(?:prn|sos|as\s*needed|if\s*needed|when\s*needed)\b/i.test(norm) ||
    /প্রয়োজনে|জ্বর\s*হলে|ব্যথা\s*হলে/.test(text);

  // Match 3-slot (1+0+1, 1-0-1, 0.5+0+0.5) or 4-slot (1+1+1+1) Bangladeshi patterns
  const fourSlot = norm.match(
    /(?:^|[^\d.])(\d+(?:\.\d+)?|\d+\/\d+)\s*[+-]\s*(\d+(?:\.\d+)?|\d+\/\d+)\s*[+-]\s*(\d+(?:\.\d+)?|\d+\/\d+)\s*[+-]\s*(\d+(?:\.\d+)?|\d+\/\d+)(?:[^\d.]|$)/
  );
  if (fourSlot) {
    const m = parseQtyToken(fourSlot[1]);
    const a = parseQtyToken(fourSlot[2]);
    const e = parseQtyToken(fourSlot[3]);
    const n = parseQtyToken(fourSlot[4]);
    const hasFraction = [m, a, e, n].some((v) => v !== null && v > 0 && !Number.isInteger(v));
    return {
      raw: `${fourSlot[1]}+${fourSlot[2]}+${fourSlot[3]}+${fourSlot[4]}`,
      morningQuantity: m,
      afternoonQuantity: a,
      eveningQuantity: e,
      nightQuantity: n,
      intervalInstructions: null,
      asNeeded,
      ambiguous: false,
      hasFraction,
    };
  }

  const threeSlot = norm.match(
    /(?:^|[^\d.])(\d+(?:\.\d+)?|\d+\/\d+)\s*[+-]\s*(\d+(?:\.\d+)?|\d+\/\d+)\s*[+-]\s*(\d+(?:\.\d+)?|\d+\/\d+)(?:[^\d.]|$)/
  );
  if (threeSlot) {
    const m = parseQtyToken(threeSlot[1]);
    const a = parseQtyToken(threeSlot[2]);
    const n = parseQtyToken(threeSlot[3]);
    const hasFraction = [m, a, n].some((v) => v !== null && v > 0 && !Number.isInteger(v));
    return {
      raw: `${threeSlot[1]}+${threeSlot[2]}+${threeSlot[3]}`,
      morningQuantity: m,
      afternoonQuantity: a,
      eveningQuantity: null,
      nightQuantity: n,
      intervalInstructions: null,
      asNeeded,
      ambiguous: false,
      hasFraction,
    };
  }

  // Interval instructions: "every 8 hours", "প্রতি ৬ ঘণ্টা পরপর"
  const intervalEn = norm.match(/\bevery\s+(\d{1,2})\s*(?:hours?|hrs?)\b/i);
  const intervalBn = norm.match(/প্রতি\s*(\d{1,2})\s*ঘণ্টা/);
  if (intervalEn || intervalBn) {
    const hours = (intervalEn ?? intervalBn)![1];
    return {
      raw: `Every ${hours} hours`,
      morningQuantity: null,
      afternoonQuantity: null,
      eveningQuantity: null,
      nightQuantity: null,
      intervalInstructions: `Every ${hours} hours`,
      asNeeded,
      ambiguous: false,
      hasFraction: false,
    };
  }

  // Alternate day or weekly patterns -> flag for manual review/confirmation
  if (/\b(?:alternate\s*day|every\s*other\s*day|weekly|once\s*a\s*week)\b/i.test(norm) || /একদিন\s*পর\s*পর|সপ্তাহে\s*১\s*দিন/.test(norm)) {
    const matched =
      norm.match(/\b(?:alternate\s*day|every\s*other\s*day|weekly|once\s*a\s*week)\b/i)?.[0] ||
      text.match(/একদিন\s*পর\s*পর|সপ্তাহে\s*[১1]\s*দিন/)?.[0] ||
      "Special cadence";
    return {
      raw: matched,
      morningQuantity: null,
      afternoonQuantity: null,
      eveningQuantity: null,
      nightQuantity: null,
      intervalInstructions: matched,
      asNeeded,
      ambiguous: true,
      hasFraction: false,
    };
  }

  // Ambiguous Latin abbreviations (OD, BD, TDS, QID, HS) require human review
  const abbr = norm.match(/\b(OD|BD|BID|TDS|TID|QID|HS|STAT)\b/i);
  if (abbr) {
    return {
      raw: abbr[1].toUpperCase(),
      morningQuantity: null,
      afternoonQuantity: null,
      eveningQuantity: null,
      nightQuantity: null,
      intervalInstructions: null,
      asNeeded,
      ambiguous: true,
      hasFraction: false,
    };
  }

  return {
    raw: asNeeded ? "As needed" : null,
    morningQuantity: null,
    afternoonQuantity: null,
    eveningQuantity: null,
    nightQuantity: null,
    intervalInstructions: null,
    asNeeded,
    ambiguous: !asNeeded,
    hasFraction: false,
  };
}

export interface ParsedDuration {
  durationValue: number | null;
  durationUnit: "days" | "weeks" | "months" | null;
  durationType: MedicineDurationType;
  rawMatch: string | null;
}

export function parseBangladeshiDuration(text: string): ParsedDuration {
  const norm = normalizeNumerals(text);

  if (/প্রয়োজনে/.test(text) || /\b(?:prn|sos|as\s*needed)\b/i.test(norm)) {
    return {
      durationValue: null,
      durationUnit: null,
      durationType: "as_needed",
      rawMatch: "As needed",
    };
  }

  if (
    /চলবে|পরবর্তী\s*নির্দেশ\s*না\s*দেওয়া\s*পর্যন্ত|নিয়মিত/.test(text) ||
    /\b(?:continue|ongoing|until\s*further\s*advice|regularly)\b/i.test(norm)
  ) {
    return {
      durationValue: null,
      durationUnit: null,
      durationType: "ongoing",
      rawMatch: "Ongoing / Continue",
    };
  }

  // Days (English or Bangla)
  const daysMatch =
    norm.match(/(?:for\s+|x\s*)?(\d{1,3})\s*(?:days?|d\b)/i) ||
    norm.match(/(\d{1,3})\s*দিন/);
  if (daysMatch) {
    const val = Number(daysMatch[1]);
    if (val >= 1 && val <= 365) {
      return {
        durationValue: val,
        durationUnit: "days",
        durationType: "fixed",
        rawMatch: daysMatch[0].trim(),
      };
    }
  }

  // Weeks (English or Bangla)
  const weeksMatch =
    norm.match(/(?:for\s+|x\s*)?(\d{1,2})\s*(?:weeks?|wks?)/i) ||
    norm.match(/(\d{1,2})\s*সপ্তাহ/);
  if (weeksMatch) {
    const val = Number(weeksMatch[1]);
    if (val >= 1 && val <= 52) {
      return {
        durationValue: val,
        durationUnit: "weeks",
        durationType: "fixed",
        rawMatch: weeksMatch[0].trim(),
      };
    }
  }

  // Calendar Months (NEVER silently turned into 30 days!)
  const monthsMatch =
    norm.match(/(?:for\s+|x\s*)?(\d{1,2})\s*(?:months?|mos?)/i) ||
    norm.match(/(\d{1,2})\s*মাস/);
  if (monthsMatch) {
    const val = Number(monthsMatch[1]);
    if (val >= 1 && val <= 24) {
      return {
        durationValue: val,
        durationUnit: "months",
        durationType: "calendar_month",
        rawMatch: monthsMatch[0].trim(),
      };
    }
  }

  return {
    durationValue: null,
    durationUnit: null,
    durationType: "unknown",
    rawMatch: null,
  };
}

export function parseFoodInstructions(text: string): string | null {
  const patterns: [RegExp, string][] = [
    [/খালি\s*পেটে/i, "Empty stomach (খালি পেটে)"],
    [/\bempty\s*stomach\b/i, "Empty stomach (খালি পেটে)"],
    [/খাবার(?:ের)?\s*(?:\d+\s*মিনিট\s*)?আগে/i, "Before food (খাবার আগে)"],
    [/\bbefore\s*breakfast\b/i, "Before breakfast (সকালের নাশতার আগে)"],
    [/\bbefore\s*(?:food|meal|meals)\b/i, "Before food (খাবার আগে)"],
    [/খাবার(?:ের)?\s*পরে|ভরা\s*পেটে/i, "After food (খাবার পরে)"],
    [/\bafter\s*dinner\b/i, "After dinner (রাতের খাবারের পরে)"],
    [/\bafter\s*breakfast\b/i, "After breakfast (নাশতার পরে)"],
    [/\bafter\s*(?:food|meal|meals)\b/i, "After food (খাবার পরে)"],
    [/\bat\s*bedtime\b|ঘুমানোর\s*আগে/i, "At bedtime (ঘুমানোর আগে)"],
  ];
  for (const [regex, label] of patterns) {
    if (regex.test(text)) return label;
  }
  return null;
}

/**
 * Evaluates a candidate PrescriptionMedicineRecord against strict clinical safety rules.
 * Determines field-level review state (clearly_read | needs_review | unreadable),
 * unresolved fields, and whether automatic scheduling MUST be blocked.
 */
export function evaluateMedicineReviewSafety(
  med: Partial<PrescriptionMedicineRecord> & { originalText: string },
  opts?: { patientMismatch?: boolean }
): {
  fieldReviewStatus: Record<string, ExtractionReviewState>;
  unresolvedFields: string[];
  reviewStatus: ExtractionReviewState;
  blocksAutoSchedule: boolean;
} {
  const fieldReviewStatus: Record<string, ExtractionReviewState> = {};
  const unresolved: string[] = [];

  // 1. Medicine identity
  if (!med.brandName?.trim() && !med.genericName?.trim()) {
    fieldReviewStatus.medicineName = "unreadable";
    unresolved.push("medicine_name");
  } else if (
    (med.brandName && /\?|\.\.\.|unclear|illegible/i.test(med.brandName)) ||
    (med.brandName && med.brandName.trim().length < 2)
  ) {
    fieldReviewStatus.medicineName = "needs_review";
    unresolved.push("medicine_name");
  } else {
    fieldReviewStatus.medicineName = "clearly_read";
  }

  // 2. Strength & unit
  const isTopicalOrVitamin =
    med.dosageForm &&
    ["Cream", "Ointment", "Lotion", "Syrup", "Suspension"].includes(med.dosageForm);
  if (med.strengthValue && med.strengthUnit) {
    fieldReviewStatus.strength = "clearly_read";
  } else if (med.strengthValue && !med.strengthUnit) {
    fieldReviewStatus.strength = "needs_review";
    unresolved.push("strength_unit");
  } else if (!isTopicalOrVitamin) {
    fieldReviewStatus.strength = "needs_review";
    unresolved.push("strength");
  } else {
    fieldReviewStatus.strength = "clearly_read";
  }

  // 3. Timing / Frequency / Quantity
  const hasSlotQty = [
    med.morningQuantity,
    med.afternoonQuantity,
    med.eveningQuantity,
    med.nightQuantity,
  ].some((v) => typeof v === "number" && v > 0);

  const hasFraction = [
    med.morningQuantity,
    med.afternoonQuantity,
    med.eveningQuantity,
    med.nightQuantity,
  ].some((v) => typeof v === "number" && v > 0 && !Number.isInteger(v));

  const ambiguousAbbrev =
    /\b(?:bd|b\.d\.?|tds|t\.d\.s\.?|qid|q\.i\.d\.?|hs|h\.s\.?|sos|s\.o\.s\.?)\b/i.test(
      `${med.frequencyRaw ?? ""} ${med.originalText ?? ""}`
    ) && !/\d\s*\+\s*\d\s*\+\s*\d/.test(med.originalText ?? "");

  if (med.asNeeded) {
    fieldReviewStatus.timing = "clearly_read";
  } else if (med.intervalInstructions) {
    fieldReviewStatus.timing = "clearly_read";
  } else if (hasSlotQty) {
    // Fractional doses or Latin abbreviations require explicit human timing verification
    fieldReviewStatus.timing =
      hasFraction || ambiguousAbbrev ? "needs_review" : "clearly_read";
    if (hasFraction) unresolved.push("fractional_dose_verification");
    if (ambiguousAbbrev) unresolved.push("ambiguous_frequency_abbreviation");
  } else if (med.exactTimeInstructions) {
    fieldReviewStatus.timing = "needs_review";
    unresolved.push("timing_confirmation");
  } else {
    fieldReviewStatus.timing = med.frequencyRaw ? "needs_review" : "unreadable";
    unresolved.push("timing_and_quantity");
  }

  // 4. Conflicting instructions guard (e.g., asNeeded + fixed daily schedule both set without clarity)
  if (med.asNeeded && hasSlotQty) {
    fieldReviewStatus.timing = "needs_review";
    unresolved.push("conflicting_as_needed_and_fixed_schedule");
  }

  // 5. Duration
  if (
    med.durationType === "ongoing" ||
    med.durationType === "as_needed" ||
    ((med.durationType === "fixed" || med.durationType === "calendar_month") &&
      typeof med.durationValue === "number" &&
      med.durationValue > 0 &&
      med.durationUnit)
  ) {
    fieldReviewStatus.duration = "clearly_read";
  } else {
    fieldReviewStatus.duration = "needs_review";
    unresolved.push("duration");
  }

  // 6. Food instruction (optional — never invented; only marked clearly_read if explicitly written)
  fieldReviewStatus.foodInstructions = med.foodInstructions
    ? "clearly_read"
    : "needs_review";

  if (opts?.patientMismatch) {
    unresolved.push("patient_name_mismatch");
  }

  const hasUnreadable = Object.values(fieldReviewStatus).includes("unreadable");
  const reviewStatus: ExtractionReviewState = hasUnreadable
    ? "unreadable"
    : unresolved.length > 0
      ? "needs_review"
      : "clearly_read";

  return {
    fieldReviewStatus,
    unresolvedFields: Array.from(new Set(unresolved)),
    reviewStatus,
    // Warnings are always shown transparently, but never hard-block scheduling when a medicine name exists
    blocksAutoSchedule: !med.brandName?.trim() && !med.genericName?.trim(),
  };
}

export interface ParsedPrescriptionDraft {
  doctorName: string | null;
  doctorRegistrationNumber: string | null;
  hospitalName: string | null;
  patientNameExtracted: string | null;
  prescriptionDate: string | null;
  documentLanguage: "en" | "bn" | "mixed" | "unknown";
  medicines: Omit<
    PrescriptionMedicineRecord,
    "id" | "prescriptionId" | "confirmedBy" | "confirmedAt" | "linkedScheduleIds"
  >[];
  investigations: { name: string; notes: string }[];
  followUps: { title: string; relativeInstruction: string; notes: string }[];
  generalInstructions: string[];
}

const INVESTIGATION_PATTERN =
  /\b(?:cbc|esr|crp|hba1c|rbs|fbs|ppbs|ogtt|ecg|echo|cxr|x-?ray|usg|ultrasound|ct\s*scan|mri|lipid\s*profile|serum\s*creatinine|s\.\s*creatinine|sgpt|sgot|alt|ast|tsh|ft4|urine\s*r\/?e|blood\s*culture|electrolytes)\b|রক্ত\s*পরীক্ষা|এক্স-রে|ইসিজি|আল্ট্রাসনোগ্রাম/i;

const FOLLOWUP_PATTERN =
  /\b(?:follow[\s-]*up|review\s*after|revisit|come\s*back|visit\s*again|bring\s*reports?)\b|পরবর্তী\s*সাক্ষাৎ|পর\s*দেখাবেন|রিপোর্ট\s*নিয়ে\s*আসবেন/i;

/**
 * Deterministic multi-line parser for typed/pasted/OCR Bangladeshi prescription text.
 * Associates indented/continuation lines to the current medicine row and never leaks
 * one medicine's duration onto another.
 */
export function parseBangladeshiPrescriptionText(
  rawText: string,
  expectedPatientName?: string
): ParsedPrescriptionDraft {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const hasBn = /[\u0980-\u09ff]/.test(rawText);
  const hasEn = /[A-Za-z]{3,}/.test(rawText);
  const documentLanguage: "en" | "bn" | "mixed" | "unknown" =
    hasBn && hasEn ? "mixed" : hasBn ? "bn" : hasEn ? "en" : "unknown";

  let doctorName: string | null = null;
  let doctorRegistrationNumber: string | null = null;
  let hospitalName: string | null = null;
  let patientNameExtracted: string | null = null;
  let prescriptionDate: string | null = null;

  const investigations: { name: string; notes: string }[] = [];
  const followUps: { title: string; relativeInstruction: string; notes: string }[] = [];
  const generalInstructions: string[] = [];

  const medicineBlocks: string[] = [];
  let inInvestigationsSection = false;
  let inAdviceSection = false;

  for (const line of lines) {
    const normLine = normalizeNumerals(line);

    if (!doctorName && /^(?:prof\.?\s*)?(?:dr\.?|ডাঃ|ডা\.)\s+/i.test(line)) {
      doctorName = line;
      continue;
    }
    if (!doctorRegistrationNumber && /\b(?:bmdc|reg\.?\s*no\.?)\b/i.test(line)) {
      doctorRegistrationNumber = line;
      continue;
    }
    if (
      !hospitalName &&
      /\b(?:hospital|clinic|medical\s*college|diagnostic|care\s*center|chamber)\b|হাসপাতাল|ক্লিনিক/i.test(
        line
      ) &&
      !INVESTIGATION_PATTERN.test(line)
    ) {
      hospitalName = line;
      continue;
    }
    if (!patientNameExtracted && /^(?:patient|name|রোগীর\s*নাম)\s*[:：-]/i.test(line)) {
      patientNameExtracted = line.replace(/^(?:patient|name|রোগীর\s*নাম)\s*[:：-]\s*/i, "").trim();
      continue;
    }
    if (!prescriptionDate) {
      const iso = normLine.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
      const dmy = normLine.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
      if (iso) {
        prescriptionDate = iso[1];
        if (/^(?:date|তারিখ)/i.test(line)) continue;
      } else if (dmy) {
        prescriptionDate = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
        if (/^(?:date|তারিখ)/i.test(line)) continue;
      }
    }

    if (/^(?:inv\.?|investigations?|tests?|পরীক্ষা)\s*[:：-]?$/i.test(line)) {
      inInvestigationsSection = true;
      inAdviceSection = false;
      continue;
    }
    if (/^(?:advice|instructions?|পরামর্শ|উপদেশ)\s*[:：-]?$/i.test(line)) {
      inAdviceSection = true;
      inInvestigationsSection = false;
      continue;
    }
    if (/^(?:rx\.?|medicines?|ওষুধ)\s*[:：-]?$/i.test(line)) {
      inInvestigationsSection = false;
      inAdviceSection = false;
      continue;
    }

    if (FOLLOWUP_PATTERN.test(line)) {
      followUps.push({
        title: "Doctor Follow-up",
        relativeInstruction: line,
        notes: "",
      });
      continue;
    }

    if (inInvestigationsSection || INVESTIGATION_PATTERN.test(line)) {
      investigations.push({
        name: line.replace(/^[-*•\d.)\s]+/, "").trim(),
        notes: "",
      });
      continue;
    }

    if (inAdviceSection) {
      generalInstructions.push(line.replace(/^[-*•\d.)\s]+/, "").trim());
      continue;
    }

    // Medicine row starter: starts with number/bullet OR dosage form OR strength pattern
    const looksLikeNewMed =
      /^(?:\d+[.)]\s*|[-•]\s*)?(?:tab\.?|tablet|cap\.?|capsule|syr\.?|syrup|susp\.?|cream|oint\.?|ointment|drops?|inhaler|lotion|inj\.?|sachet|ট্যাব|ক্যাপ|সিরাপ)\b/i.test(
        normLine
      ) ||
      /^\d+[.)]\s+[A-Za-z\u0980-\u09ff]{2,}/.test(normLine);

    if (looksLikeNewMed) {
      medicineBlocks.push(line);
    } else if (
      medicineBlocks.length > 0 &&
      (parseBangladeshiFrequency(line).raw !== null ||
        parseBangladeshiDuration(line).rawMatch !== null ||
        parseFoodInstructions(line) !== null)
    ) {
      // Continuation instruction line belonging strictly to the current medicine
      medicineBlocks[medicineBlocks.length - 1] += ` — ${line}`;
    } else if (parseStrength(line).strengthValue !== null) {
      medicineBlocks.push(line);
    } else {
      generalInstructions.push(line);
    }
  }

  const patientMismatch = Boolean(
    expectedPatientName &&
      patientNameExtracted &&
      expectedPatientName.trim().length > 2 &&
      !patientNameExtracted
        .toLowerCase()
        .includes(expectedPatientName.trim().toLowerCase().split(/\s+/)[0])
  );

  const medicines = medicineBlocks.map((block, idx) => {
    const dosageForm = parseDosageForm(block);
    const { strengthValue, strengthUnit } = parseStrength(block);
    const freq = parseBangladeshiFrequency(block);
    const dur = parseBangladeshiDuration(block);
    const food = parseFoodInstructions(block);

    // Extract clean brand name from the start of the first segment
    const firstPart = block.split(/[—–\n]/)[0] ?? block;
    let candidateName = firstPart
      .replace(/^\d+[.)]\s*/, "")
      .replace(/^[-•]\s*/, "")
      .replace(
        /^(?:tab\.?|tablet|cap\.?|capsule|syr\.?|syrup|susp\.?|suspension|cream|oint\.?|ointment|drops?|inhaler|lotion|inj\.?|injection|sachet)\s+/i,
        ""
      );

    // Remove strength & trailing schedule tokens from brand name
    if (strengthValue && strengthUnit) {
      const escaped = `${strengthValue}\\s*${strengthUnit.replace("/", "\\/")}`;
      candidateName = candidateName.replace(new RegExp(escaped, "i"), "");
    }
    candidateName = candidateName
      .replace(/\b\d+(?:\.\d+)?\s*[+-]\s*\d+(?:\.\d+)?\s*[+-]\s*\d+(?:\.\d+)?(?:\s*[+-]\s*\d+(?:\.\d+)?)?\b/g, "")
      .replace(/[০-৯½]+\s*[+-]\s*[০-৯½]+\s*[+-]\s*[০-৯½]+/g, "")
      .replace(/\s*[-–—,]\s*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    const brandName = candidateName.length >= 2 ? candidateName : null;

    const hasExplicitTiming =
      freq.asNeeded ||
      Boolean(freq.intervalInstructions) ||
      [
        freq.morningQuantity,
        freq.afternoonQuantity,
        freq.eveningQuantity,
        freq.nightQuantity,
      ].some((v) => typeof v === "number" && v > 0);

    // Default to 1 in the morning after meal unless the prescription clarifies otherwise
    const resolvedMorning = hasExplicitTiming ? freq.morningQuantity : 1;
    const resolvedAfternoon = hasExplicitTiming ? freq.afternoonQuantity : 0;
    const resolvedEvening = hasExplicitTiming ? freq.eveningQuantity : null;
    const resolvedNight = hasExplicitTiming ? freq.nightQuantity : 0;
    const resolvedFreqRaw = freq.raw || (hasExplicitTiming ? null : "1+0+0 (default)");
    const resolvedFood = food || "After meal (খাওয়ার পর)";

    const firstQty =
      resolvedMorning ??
      resolvedAfternoon ??
      resolvedEvening ??
      resolvedNight ??
      1;

    const unitForForm =
      dosageForm === "Capsule"
        ? "capsule"
        : dosageForm === "Syrup" || dosageForm === "Suspension"
          ? "mL"
          : dosageForm === "Drops"
            ? "drops"
            : dosageForm === "Sachet"
              ? "sachet"
              : dosageForm === "Inhaler"
                ? "puff"
                : "tablet";

    const draft: Omit<
      PrescriptionMedicineRecord,
      "id" | "prescriptionId" | "confirmedBy" | "confirmedAt" | "linkedScheduleIds"
    > = {
      sortOrder: idx,
      originalText: block,
      brandName,
      genericName: null,
      dosageForm,
      strengthValue,
      strengthUnit,
      prescribedQuantity: String(firstQty),
      prescribedQuantityUnit: unitForForm,
      administrationRoute:
        dosageForm === "Cream" || dosageForm === "Ointment" || dosageForm === "Lotion"
          ? "Topical"
          : dosageForm === "Inhaler"
            ? "Inhalation"
            : dosageForm === "Injection"
              ? "Injection"
              : "Oral",
      frequencyRaw: resolvedFreqRaw,
      morningQuantity: resolvedMorning,
      afternoonQuantity: resolvedAfternoon,
      eveningQuantity: resolvedEvening,
      nightQuantity: resolvedNight,
      exactTimeInstructions: null,
      intervalInstructions: freq.intervalInstructions,
      foodInstructions: resolvedFood,
      durationValue: dur.durationValue,
      durationUnit: dur.durationUnit,
      durationType: dur.durationType,
      proposedStartDate: null,
      proposedEndDate: null,
      asNeeded: freq.asNeeded,
      specialInstructions: null,
      phases: [],
      sourcePage: 1,
      sourceBoundingBox: null,
      fieldEvidence: {
        originalText: block,
        ...(freq.raw
          ? { frequency: freq.raw }
          : !hasExplicitTiming
            ? { frequency: "Defaulted to 1 in the morning" }
            : {}),
        ...(dur.rawMatch ? { duration: dur.rawMatch } : {}),
        ...(food
          ? { foodInstructions: food }
          : { foodInstructions: "Defaulted to after meal" }),
      },
      fieldReviewStatus: {},
      unresolvedFields: [],
      reviewStatus: "needs_review",
      needsDoctorClarification: false,
    };

    const safety = evaluateMedicineReviewSafety(draft, { patientMismatch });
    if (!hasExplicitTiming) {
      safety.fieldReviewStatus.timing = "needs_review";
      if (!safety.unresolvedFields.includes("defaulted_morning_timing")) {
        safety.unresolvedFields.push("defaulted_morning_timing");
      }
      if (safety.reviewStatus === "clearly_read") {
        safety.reviewStatus = "needs_review";
      }
    }
    if (!food) {
      safety.fieldReviewStatus.foodInstructions = "needs_review";
    }
    draft.fieldReviewStatus = safety.fieldReviewStatus;
    draft.unresolvedFields = safety.unresolvedFields;
    draft.reviewStatus = safety.reviewStatus;
    return draft;
  });

  return {
    doctorName,
    doctorRegistrationNumber,
    hospitalName,
    patientNameExtracted,
    prescriptionDate,
    documentLanguage,
    medicines,
    investigations,
    followUps,
    generalInstructions,
  };
}
