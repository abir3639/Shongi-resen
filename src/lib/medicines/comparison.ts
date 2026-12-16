/**
 * Prescription Comparison Engine.
 * Compares a newly uploaded prescription against a prior confirmed prescription
 * for the same patient. Never auto-discontinues, auto-merges, or replaces active treatment.
 */

import type {
  PrescriptionComparisonItem,
  PrescriptionComparisonResult,
  PrescriptionMedicineRecord,
  PrescriptionRecord,
} from "@/lib/domain/medicine-types";

function normToken(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff]+/g, " ")
    .trim();
}

function summarizeMed(m: PrescriptionMedicineRecord): string {
  const parts: string[] = [];
  if (m.strengthValue && m.strengthUnit) {
    parts.push(`${m.strengthValue} ${m.strengthUnit}`);
  }
  if (m.dosageForm) parts.push(m.dosageForm);
  if (m.asNeeded) {
    parts.push("As needed");
  } else if (m.intervalInstructions) {
    parts.push(m.intervalInstructions);
  } else if (
    m.morningQuantity !== null ||
    m.afternoonQuantity !== null ||
    m.nightQuantity !== null
  ) {
    parts.push(
      `${m.morningQuantity ?? 0}+${m.afternoonQuantity ?? 0}+${m.nightQuantity ?? 0}`
    );
  } else if (m.frequencyRaw) {
    parts.push(m.frequencyRaw);
  }
  if (m.foodInstructions) parts.push(m.foodInstructions);
  if (m.durationType === "ongoing") parts.push("Ongoing");
  else if (m.durationValue && m.durationUnit) {
    parts.push(`${m.durationValue} ${m.durationUnit}`);
  }
  return parts.join(" · ") || m.originalText;
}

function detectDifferences(
  prev: PrescriptionMedicineRecord,
  curr: PrescriptionMedicineRecord
): string[] {
  const diffs: string[] = [];
  const prevStrength = `${prev.strengthValue ?? ""} ${prev.strengthUnit ?? ""}`.trim();
  const currStrength = `${curr.strengthValue ?? ""} ${curr.strengthUnit ?? ""}`.trim();
  if (prevStrength.toLowerCase() !== currStrength.toLowerCase()) {
    diffs.push(
      `Strength changed: ${prevStrength || "unspecified"} → ${currStrength || "unspecified"}`
    );
  }

  const prevFreq = `${prev.morningQuantity ?? ""}+${prev.afternoonQuantity ?? ""}+${prev.eveningQuantity ?? ""}+${prev.nightQuantity ?? ""}|${prev.intervalInstructions ?? ""}|${prev.asNeeded}`;
  const currFreq = `${curr.morningQuantity ?? ""}+${curr.afternoonQuantity ?? ""}+${curr.eveningQuantity ?? ""}+${curr.nightQuantity ?? ""}|${curr.intervalInstructions ?? ""}|${curr.asNeeded}`;
  if (prevFreq !== currFreq) {
    diffs.push(
      `Timing/quantity changed: ${prev.frequencyRaw || "unspecified"} → ${curr.frequencyRaw || "unspecified"}`
    );
  }

  const prevDur = `${prev.durationType}:${prev.durationValue ?? ""}:${prev.durationUnit ?? ""}`;
  const currDur = `${curr.durationType}:${curr.durationValue ?? ""}:${curr.durationUnit ?? ""}`;
  if (prevDur !== currDur) {
    diffs.push("Duration differs between prescriptions");
  }

  if (normToken(prev.foodInstructions) !== normToken(curr.foodInstructions)) {
    diffs.push(
      `Food instruction differs: ${prev.foodInstructions || "none"} → ${curr.foodInstructions || "none"}`
    );
  }

  return diffs;
}

export function comparePrescriptions(
  current: PrescriptionRecord,
  previous: PrescriptionRecord
): PrescriptionComparisonResult {
  const currMeds = current.medicines.filter((m) => m.reviewStatus !== "removed");
  const prevMeds = previous.medicines.filter((m) => m.reviewStatus !== "removed");

  const matchedPrevIds = new Set<string>();
  const items: PrescriptionComparisonItem[] = [];

  for (const curr of currMeds) {
    const currBrand = normToken(curr.brandName);
    const currGeneric = normToken(curr.genericName);

    // 1. Exact brand match
    let matchedPrev = prevMeds.find(
      (p) => !matchedPrevIds.has(p.id) && currBrand && normToken(p.brandName) === currBrand
    );
    let genericOnlyMatch = false;

    // 2. Different brand name sharing a generic active ingredient -> possible duplicate!
    if (!matchedPrev && currGeneric && currGeneric.length >= 4) {
      matchedPrev = prevMeds.find(
        (p) =>
          !matchedPrevIds.has(p.id) &&
          normToken(p.genericName) === currGeneric
      );
      if (matchedPrev) genericOnlyMatch = true;
    }

    if (matchedPrev) {
      matchedPrevIds.add(matchedPrev.id);
      const differences = detectDifferences(matchedPrev, curr);
      if (genericOnlyMatch) {
        differences.unshift(
          `Different brand with matching generic (${curr.genericName}): previous "${matchedPrev.brandName}" vs current "${curr.brandName}"`
        );
      }
      items.push({
        key: `${curr.id}:${matchedPrev.id}`,
        medicineName: curr.brandName || curr.genericName || curr.originalText,
        genericName: curr.genericName || matchedPrev.genericName,
        status: genericOnlyMatch
          ? "possible_duplicate"
          : differences.length > 0
            ? "review_difference"
            : "unchanged",
        previousSummary: summarizeMed(matchedPrev),
        currentSummary: summarizeMed(curr),
        previousEvidence: matchedPrev.originalText,
        currentEvidence: curr.originalText,
        differences,
      });
    } else {
      items.push({
        key: `new:${curr.id}`,
        medicineName: curr.brandName || curr.genericName || curr.originalText,
        genericName: curr.genericName,
        status: "newly_listed",
        previousSummary: null,
        currentSummary: summarizeMed(curr),
        previousEvidence: null,
        currentEvidence: curr.originalText,
        differences: ["Newly listed on current prescription"],
      });
    }
  }

  for (const prev of prevMeds) {
    if (matchedPrevIds.has(prev.id)) continue;
    items.push({
      key: `absent:${prev.id}`,
      medicineName: prev.brandName || prev.genericName || prev.originalText,
      genericName: prev.genericName,
      status: "absent_from_current",
      previousSummary: summarizeMed(prev),
      currentSummary: null,
      previousEvidence: prev.originalText,
      currentEvidence: null,
      differences: [
        "Previously listed; absent from current prescription (does not automatically discontinue treatment — confirm with doctor)",
      ],
    });
  }

  return {
    currentPrescriptionId: current.id,
    previousPrescriptionId: previous.id,
    currentDate: current.prescriptionDate,
    previousDate: previous.prescriptionDate,
    currentDoctor: current.doctorName,
    previousDoctor: previous.doctorName,
    items,
    safetyNoticeEn:
      "Absence from a new prescription does not automatically discontinue a medicine. Confirm any changes or possible duplicates with your doctor or pharmacist.",
    safetyNoticeBn:
      "নতুন প্রেসক্রিপশনে কোনো ওষুধের নাম না থাকা মানেই সেটি বন্ধ হয়ে গেছে তা নয়। যেকোনো পরিবর্তন বা একই উপাদানের ওষুধ সম্পর্কে ডাক্তার বা ফার্মাসিস্টের সাথে নিশ্চিত হোন।",
  };
}
