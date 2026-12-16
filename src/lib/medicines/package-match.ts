/**
 * Medicine Package Match Engine (Osudh Chokh Mode 2).
 * Compares extracted packaging fields against a selected confirmed medicine schedule.
 * STRICT SAFETY:
 * - Never guarantees authenticity from a photograph.
 * - Never approves a different strength as equivalent.
 * - Never infers expiry dates from batch numbers.
 * - Never recommends substitutions or taking an unidentified medicine.
 */

import type {
  PackageScanComparisonResult,
  PackageScanFieldComparison,
} from "@/lib/domain/medicine-types";
import { normalizeNumerals } from "./bd-rx-parser";

function cleanCompare(val: string | null | undefined): string {
  return normalizeNumerals(val ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, "")
    .trim();
}

export function isExpiryDatePastOrNear(expiryRaw: string | null): {
  status: "valid" | "expiring_soon" | "expired" | "unreadable";
  noteEn?: string;
  noteBn?: string;
} {
  if (!expiryRaw || !expiryRaw.trim()) {
    return { status: "unreadable" };
  }
  const norm = normalizeNumerals(expiryRaw).trim();
  const ym = norm.match(/\b(20\d{2})[-/](\d{1,2})\b/);
  const my = norm.match(/\b(\d{1,2})[-/](20\d{2}|\d{2})\b/);
  const monthNames = [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ];
  const mText = norm.match(
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s/-]*(20\d{2}|\d{2})\b/i
  );

  let year: number | null = null;
  let month: number | null = null;
  if (ym) {
    year = Number(ym[1]);
    month = Number(ym[2]);
  } else if (my) {
    month = Number(my[1]);
    year = Number(my[2].length === 2 ? `20${my[2]}` : my[2]);
  } else if (mText) {
    month = monthNames.indexOf(mText[1].toLowerCase().slice(0, 3)) + 1;
    year = Number(mText[2].length === 2 ? `20${mText[2]}` : mText[2]);
  }

  if (!year || !month || month < 1 || month > 12) {
    return { status: "unreadable" };
  }

  // Last day of expiry month
  const expiryEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59));
  const now = new Date();
  if (expiryEnd.getTime() < now.getTime()) {
    return {
      status: "expired",
      noteEn: `Printed expiry date (${expiryRaw}) appears to have passed. Do not take without checking with a pharmacist.`,
      noteBn: `প্যাকেটে লেখা মেয়াদ (${expiryRaw}) শেষ হয়ে গেছে বলে মনে হচ্ছে। ফার্মাসিস্টের সাথে যাচাই না করে এটি খাবেন না।`,
    };
  }
  const daysLeft = Math.ceil((expiryEnd.getTime() - now.getTime()) / 86_400_000);
  if (daysLeft <= 45) {
    return {
      status: "expiring_soon",
      noteEn: `Printed expiry date (${expiryRaw}) is approaching soon (within ${daysLeft} days).`,
      noteBn: `এই ওষুধের মেয়াদ (${expiryRaw}) খুব শীঘ্রই শেষ হবে (প্রায় ${daysLeft} দিন বাকি)।`,
    };
  }
  return { status: "valid" };
}

export function comparePackageToConfirmedMedicine(input: {
  aiConfigured: boolean;
  aiStatus: "extracted" | "unconfigured" | "provider_error";
  extracted: PackageScanComparisonResult["extracted"];
  expected?: {
    brandName: string;
    genericName?: string | null;
    strength?: string | null;
    dosageForm?: string | null;
  } | null;
}): PackageScanComparisonResult {
  const { extracted, expected } = input;
  const warningsEn: string[] = [];
  const warningsBn: string[] = [];

  const fields: PackageScanFieldComparison[] = [];

  const compareField = (
    field: PackageScanFieldComparison["field"],
    labelEn: string,
    labelBn: string,
    scanned: string | null,
    exp: string | null | undefined,
    strictStrength = false
  ) => {
    if (!scanned || !scanned.trim()) {
      fields.push({
        field,
        labelEn,
        labelBn,
        scannedValue: null,
        expectedValue: exp ?? null,
        status: "unreadable",
      });
      return;
    }
    if (!exp || !exp.trim()) {
      fields.push({
        field,
        labelEn,
        labelBn,
        scannedValue: scanned,
        expectedValue: null,
        status: "info",
      });
      return;
    }

    const sClean = cleanCompare(scanned);
    const eClean = cleanCompare(exp);
    const matches = strictStrength
      ? sClean === eClean
      : sClean === eClean || sClean.includes(eClean) || eClean.includes(sClean);

    fields.push({
      field,
      labelEn,
      labelBn,
      scannedValue: scanned,
      expectedValue: exp,
      status: matches ? "matches" : "difference",
    });

    if (!matches) {
      warningsEn.push(
        `${labelEn} differs: package shows "${scanned}", confirmed record has "${exp}".`
      );
      warningsBn.push(
        `${labelBn} মিলছে না: প্যাকেটে আছে "${scanned}", কিন্তু আপনার নিশ্চিত তালিকায় আছে "${exp}"।`
      );
    }
  };

  compareField("brandName", "Brand name", "ব্র্যান্ডের নাম", extracted.brandName, expected?.brandName);
  compareField("genericName", "Generic name", "জেনেরিক নাম", extracted.genericName, expected?.genericName);
  compareField("strength", "Strength", "মাত্রা (Strength)", extracted.strength, expected?.strength, true);
  compareField("dosageForm", "Medicine form", "ধরন (Form)", extracted.dosageForm, expected?.dosageForm);

  fields.push({
    field: "manufacturer",
    labelEn: "Manufacturer",
    labelBn: "প্রস্তুতকারক",
    scannedValue: extracted.manufacturer,
    expectedValue: null,
    status: extracted.manufacturer ? "info" : "unreadable",
  });

  fields.push({
    field: "batchNumber",
    labelEn: "Batch number",
    labelBn: "ব্যাচ নম্বর",
    scannedValue: extracted.batchNumber,
    expectedValue: null,
    status: extracted.batchNumber ? "info" : "unreadable",
  });

  const expiryEval = isExpiryDatePastOrNear(extracted.expiryDate);
  fields.push({
    field: "expiryDate",
    labelEn: "Expiry date",
    labelBn: "মেয়াদোত্তীর্ণের তারিখ",
    scannedValue: extracted.expiryDate,
    expectedValue: null,
    status:
      expiryEval.status === "valid"
        ? "matches"
        : expiryEval.status === "unreadable"
          ? "unreadable"
          : "requires_review",
  });
  if (expiryEval.noteEn) warningsEn.push(expiryEval.noteEn);
  if (expiryEval.noteBn) warningsBn.push(expiryEval.noteBn);

  fields.push({
    field: "packageQuantity",
    labelEn: "Package quantity",
    labelBn: "প্যাকেটের পরিমাণ",
    scannedValue: extracted.packageQuantity,
    expectedValue: null,
    status: extracted.packageQuantity ? "info" : "unreadable",
  });

  const hasDiff = fields.some((f) => f.status === "difference");
  const hasCoreReadable = Boolean(extracted.brandName || extracted.genericName);
  const expiryReview =
    expiryEval.status === "expired" || expiryEval.status === "expiring_soon";

  let overallStatus: PackageScanComparisonResult["overallStatus"] =
    "unable_to_verify";
  if (hasDiff) overallStatus = "difference_detected";
  else if (expiryReview) overallStatus = "expiry_review_required";
  else if (hasCoreReadable && expected) overallStatus = "matches_visible";
  else if (!hasCoreReadable) overallStatus = "unable_to_verify";

  const nameLabel = extracted.brandName || extracted.genericName || "this package";
  const spokenSummaryEn =
    overallStatus === "difference_detected"
      ? `Attention: differences were found comparing ${nameLabel} to your confirmed medicine record. Please check with a pharmacist before taking.`
      : overallStatus === "expiry_review_required"
        ? `Please review the expiry date printed on ${nameLabel} carefully before taking.`
        : overallStatus === "matches_visible"
          ? `Visible label details for ${nameLabel} match your selected record. Always double-check the physical package and expiry date.`
          : `Could not verify all details from this photo. Please check the physical package or ask a pharmacist.`;

  const spokenSummaryBn =
    overallStatus === "difference_detected"
      ? `সতর্কতা: ${nameLabel}-এর প্যাকেটের তথ্যের সাথে আপনার নিশ্চিত ওষুধের তথ্যের অমিল পাওয়া গেছে। খাওয়ার আগে অনুগ্রহ করে ফার্মাসিস্ট বা ডাক্তারের সাথে যাচাই করুন।`
      : overallStatus === "expiry_review_required"
        ? `অনুগ্রহ করে ${nameLabel}-এর গায়ে লেখা মেয়াদোত্তীর্ণের তারিখ ভালোভাবে দেখে নিন।`
        : overallStatus === "matches_visible"
          ? `${nameLabel}-এর প্যাকেটের দৃশ্যমান তথ্য আপনার নিশ্চিত তালিকার সাথে মিলেছে। তবুও খাওয়ার আগে হাতে নিয়ে নাম, মাত্রা ও মেয়াদ দেখে নেবেন।`
          : `এই ছবি থেকে প্যাকেটের সব তথ্য পরিষ্কারভাবে যাচাই করা যায়নি। অনুগ্রহ করে সরাসরি প্যাকেট দেখুন বা ফার্মাসিস্টকে জিজ্ঞেস করুন।`;

  return {
    aiConfigured: input.aiConfigured,
    aiStatus: input.aiStatus,
    overallStatus,
    extracted,
    fields,
    warningsEn,
    warningsBn,
    spokenSummaryBn,
    spokenSummaryEn,
    safetyNoticeEn:
      "A photograph cannot guarantee medicine authenticity or replace a pharmacist check. Never take an unidentified medicine or assume a different strength is equivalent.",
    safetyNoticeBn:
      "শুধুমাত্র ছবি দেখে ওষুধের আসল-নকল নিশ্চিত করা যায় না। অচেনা ওষুধ খাবেন না এবং ভিন্ন মাত্রার ওষুধকে এক মনে করবেন না।",
  };
}
