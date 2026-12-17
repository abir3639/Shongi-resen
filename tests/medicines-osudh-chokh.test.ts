import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthProfile } from "@/lib/domain/types";
import {
  evaluateMedicineReviewSafety,
  normalizeNumerals,
  parseBangladeshiDuration,
  parseBangladeshiFrequency,
  parseBangladeshiPrescriptionText,
  parseStrength,
} from "@/lib/medicines/bd-rx-parser";
import {
  comparePackageToConfirmedMedicine,
  isExpiryDatePastOrNear,
} from "@/lib/medicines/package-match";
import { lookupMedicineReference } from "@/lib/medicines/reference-catalog";
import {
  addCalendarMonthsSafe,
  buildDeterministicSchedulePreview,
  buildIntervalReminderTimes,
  calculateCourseEndDate,
  shouldGenerateOccurrenceOnDate,
} from "@/lib/medicines/scheduler";
import {
  createPoolInvitation,
  performDoseAction,
  redeemInvitation,
} from "@/lib/server/care-service";
import { setTestPgExecutor } from "@/lib/server/db";
import { lookupMedicineFromMedex } from "@/lib/server/medex-lookup";
import {
  comparePrescriptionWithPrevious,
  confirmPrescriptionSelection,
  createMedicineRefillRequest,
  createMedicineVoiceReminder,
  getMedicineHistoryReport,
  getMedicinesHubPayload,
  getPrescriptionByIdForViewer,
  getPrivatePrescriptionPageData,
  scanAndCreatePrescriptionDraft,
  updateMedicineRefillRequest,
  updatePrescriptionDraft,
  upsertMedicineInventory,
} from "@/lib/server/medicines-service";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let pg: PGlite;

async function seedUser(input: {
  email: string;
  role: "guardian" | "caregiver";
  fullName: string;
  displayName: string;
  relationshipLabel: string;
  timezone?: string;
}): Promise<AuthProfile> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await pg.query("INSERT INTO auth.users (id) VALUES ($1)", [id]);
  await pg.query(
    `INSERT INTO public.profiles (
      id, role, relationship_label, display_name, full_name, email,
      verified_email_at, phone, language, timezone, onboarding_completed,
      avatar_color, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, '', 'en', $8, TRUE, '#FFF3E8', $7, $7)`,
    [
      id,
      input.role,
      input.relationshipLabel,
      input.displayName,
      input.fullName,
      input.email,
      nowIso,
      input.timezone ?? "Asia/Dhaka",
    ]
  );
  return {
    id,
    role: input.role,
    relationshipLabel: input.relationshipLabel,
    displayName: input.displayName,
    fullName: input.fullName,
    email: input.email,
    emailVerified: true,
    phone: "",
    phoneVerified: false,
    language: "en",
    timezone: input.timezone ?? "Asia/Dhaka",
    onboardingCompleted: true,
    avatarColor: "#FFF3E8",
    createdAt: nowIso,
  };
}

beforeAll(async () => {
  pg = new PGlite();

  await pg.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
    END $$;
  `);

  const migDir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = fs
      .readFileSync(path.join(migDir, file), "utf8")
      .replace(/^create extension if not exists pgcrypto;\s*$/im, "");
    await pg.exec(sql);
  }

  setTestPgExecutor({
    async query(sql: string, params?: unknown[]) {
      const res = await pg.query(sql, params);
      return {
        rows: res.rows as Record<string, unknown>[],
        affectedRows: res.affectedRows,
      };
    },
  });
});

afterAll(async () => {
  setTestPgExecutor(null);
  await pg?.close();
});

describe("1. Bangladeshi Prescription Parser & Accuracy Evaluation", () => {
  it("normalizes Bengali numerals, fractions, strengths with preserved units, frequencies, and durations", () => {
    expect(normalizeNumerals("১+০+১ — ৫ দিন")).toBe("1+0+1 — 5 দিন");
    expect(normalizeNumerals("½+0+½")).toBe("0.5+0+0.5");

    expect(parseStrength("Tab. Sergel 20mg")).toEqual({
      strengthValue: "20",
      strengthUnit: "mg",
    });
    expect(parseStrength("Drop Optifresh 500 mcg/5 ml")).toEqual({
      strengthValue: "500",
      strengthUnit: "mcg/5mL",
    });
    expect(parseStrength("Insulatard 100 IU/ml")).toEqual({
      strengthValue: "100",
      strengthUnit: "IU/mL",
    });

    const freqBn = parseBangladeshiFrequency("১+০+১ খাওয়ার পর");
    expect(freqBn.morningQuantity).toBe(1);
    expect(freqBn.afternoonQuantity).toBe(0);
    expect(freqBn.nightQuantity).toBe(1);
    expect(freqBn.asNeeded).toBe(false);

    const freqFrac = parseBangladeshiFrequency("½+0+½");
    expect(freqFrac.morningQuantity).toBe(0.5);
    expect(freqFrac.nightQuantity).toBe(0.5);
    expect(freqFrac.hasFraction).toBe(true);

    const freqInterval = parseBangladeshiFrequency("every 8 hours");
    expect(freqInterval.intervalInstructions).toMatch(/8/i);

    const freqPrn = parseBangladeshiFrequency("জ্বর হলে প্রয়োজনে ১টি");
    expect(freqPrn.asNeeded).toBe(true);

    expect(parseBangladeshiDuration("৫ দিন")).toMatchObject({
      durationType: "fixed",
      durationValue: 5,
      durationUnit: "days",
    });
    expect(parseBangladeshiDuration("2 months")).toMatchObject({
      durationType: "calendar_month",
      durationValue: 2,
      durationUnit: "months",
    });
    expect(parseBangladeshiDuration("চলবে")).toMatchObject({
      durationType: "ongoing",
    });
    expect(parseBangladeshiDuration("PRN as needed")).toMatchObject({
      durationType: "as_needed",
    });
  });

  it("achieves 100% deterministic extraction across diverse synthetic Bangladeshi prescriptions without duration bleed or misclassifying tests", () => {
    let totalChecks = 0;
    let passedChecks = 0;
    const check = (cond: boolean, label: string) => {
      totalChecks += 1;
      if (cond) passedChecks += 1;
      expect(cond, label).toBe(true);
    };

    // Case A: Printed English multi-line with separate durations + investigations + follow-up
    const rxEnglish = parseBangladeshiPrescriptionText(
      [
        "Prof. Dr. Mahmudul Hasan",
        "BMDC Reg No: A-45210",
        "Green Life Hospital, Dhaka",
        "Patient: Amina Begum",
        "Date: 2026-12-16",
        "Rx",
        "1. Cap. Sergel 20mg",
        "   1+0+0 before breakfast — 14 days",
        "2. Tab. Napa 500mg",
        "   1+1+1 after meal — 5 days",
        "3. Tab. Camlo 5mg",
        "   0+0+1 after dinner — continue",
        "Investigations:",
        "- CBC, HbA1c",
        "- Serum Creatinine",
        "Advice:",
        "Follow-up after 14 days with reports",
      ].join("\n"),
      "Amina Begum"
    );

    check(rxEnglish.medicines.length === 3, "English Rx med count");
    check(/Sergel/i.test(rxEnglish.medicines[0].brandName ?? ""), "Med 1 brand Sergel");
    check(
      rxEnglish.medicines[0].strengthValue === "20" &&
        rxEnglish.medicines[0].strengthUnit === "mg",
      "Med 1 strength 20mg"
    );
    check(rxEnglish.medicines[0].durationValue === 14, "Med 1 duration 14d");
    check(/Napa/i.test(rxEnglish.medicines[1].brandName ?? ""), "Med 2 brand Napa");
    check(rxEnglish.medicines[1].durationValue === 5, "Med 2 duration 5d (no bleed)");
    check(/Camlo/i.test(rxEnglish.medicines[2].brandName ?? ""), "Med 3 brand Camlo");
    check(rxEnglish.medicines[2].durationType === "ongoing", "Med 3 ongoing");
    check(rxEnglish.investigations.length >= 2, "Separated investigations");
    check(rxEnglish.followUps.length >= 1, "Separated follow-up");
    check(
      !rxEnglish.medicines.some((m) =>
        /CBC|HbA1c|Creatinine/i.test(m.brandName ?? "")
      ),
      "Lab tests never treated as medicines"
    );

    // Case B: Mixed Bengali + English with Bengali numerals, fractions, calendar months & PRN
    const rxMixed = parseBangladeshiPrescriptionText(
      [
        "ডাঃ ফারহানা কবির",
        "Patient: Rahim Uddin",
        "Rx",
        "১. Tab. Comet 500mg — ১+০+১ — খাবারের পর — ১ মাস",
        "২. Tab. Bisocor 2.5mg — ½+0+0 — সকালে — চলবে",
        "৩. Tab. Napa Extra — জ্বর হলে প্রয়োজনে",
      ].join("\n"),
      "Rahim Uddin"
    );

    check(rxMixed.medicines.length === 3, "Mixed Rx med count");
    check(
      rxMixed.medicines[0].durationType === "calendar_month" &&
        rxMixed.medicines[0].durationUnit === "months" &&
        rxMixed.medicines[0].durationValue === 1,
      "Comet 1 calendar month"
    );
    check(
      rxMixed.medicines[1].morningQuantity === 0.5 &&
        rxMixed.medicines[1].durationType === "ongoing",
      "Bisocor 0.5 ongoing"
    );
    check(
      rxMixed.medicines[2].asNeeded === true &&
        rxMixed.medicines[2].durationType === "as_needed",
      "Napa Extra PRN"
    );

    // Case C: Informational review notices (flags issues clearly without blocking scheduling) + morning after-meal defaults
    const missingDur = evaluateMedicineReviewSafety({
      originalText: "Tab. Azithrocin 500mg — 1+0+0",
      brandName: "Azithrocin",
      strengthValue: "500",
      strengthUnit: "mg",
      morningQuantity: 1,
      durationType: "unknown",
    });
    check(missingDur.reviewStatus === "needs_review", "Missing duration flagged");
    check(missingDur.blocksAutoSchedule === false, "Missing duration warns without blocking");
    check(missingDur.unresolvedFields.includes("duration"), "Unresolved duration field");

    const bareRx = parseBangladeshiPrescriptionText(
      "Rx\n1. Tab. Napa",
      "Amina Begum"
    );
    check(bareRx.medicines.length === 1, "Bare medicine line parsed");
    check(bareRx.medicines[0].morningQuantity === 1, "Defaults to 1 in the morning");
    check(
      /After meal/i.test(bareRx.medicines[0].foodInstructions ?? ""),
      "Defaults to after meal when Rx omits food instruction"
    );
    check(
      bareRx.medicines[0].unresolvedFields.includes("strength") &&
        bareRx.medicines[0].unresolvedFields.includes("duration"),
      "Still shows strength & duration warning notices transparently"
    );

    const ambiguousAbbr = evaluateMedicineReviewSafety({
      originalText: "Cap. Cef-3 200mg BD for 7 days",
      brandName: "Cef-3",
      strengthValue: "200",
      strengthUnit: "mg",
      frequencyRaw: "BD",
      morningQuantity: 1,
      nightQuantity: 1,
      durationType: "fixed",
      durationValue: 7,
      durationUnit: "days",
    });
    check(
      ambiguousAbbr.unresolvedFields.includes("ambiguous_frequency_abbreviation") ||
        ambiguousAbbr.reviewStatus === "needs_review",
      "Ambiguous abbreviation flagged for review"
    );

    const mismatch = parseBangladeshiPrescriptionText(
      "Patient: Completely Different Person\nRx\n1. Tab. Napa 500mg — 1+0+1 — 5 days",
      "Amina Begum"
    );
    check(
      mismatch.medicines[0].unresolvedFields.includes("patient_name_mismatch"),
      "Patient mismatch flagged on medicine safety check"
    );

    expect(Math.round((passedChecks / totalChecks) * 100)).toBe(100);
  });
});

describe("2. Deterministic Course Scheduler, Package Match & Curated Reference", () => {
  it("handles calendar months, leap years, future starts, partial first day, intervals, weekdays, ongoing and as-needed", () => {
    expect(addCalendarMonthsSafe("2026-01-31", 1)).toBe("2026-02-28");
    expect(addCalendarMonthsSafe("2028-01-31", 1)).toBe("2028-02-29");
    expect(
      calculateCourseEndDate({
        startDate: "2026-12-16",
        durationType: "fixed",
        durationValue: 5,
        durationUnit: "days",
      })
    ).toBe("2026-12-20");

    // Interval every 8h starting 07:00 -> 07:00, 15:00, 23:00
    expect(buildIntervalReminderTimes("07:00", 8)).toEqual([
      "07:00",
      "15:00",
      "23:00",
    ]);

    // Future start date does NOT generate earlier occurrence
    expect(
      shouldGenerateOccurrenceOnDate({
        localDate: "2026-12-16",
        reminderTime: "08:00",
        startDate: "2026-12-18",
        endDate: "2026-12-22",
        weekdays: null,
        scheduleType: "daily",
        timezone: "Asia/Dhaka",
        skipElapsedOnStart: false,
        courseStatus: "active",
      })
    ).toBe(false);

    // Partial first day skips already-elapsed morning slot when skipElapsedOnStart=true
    const afternoonDhaka = new Date("2026-12-16T08:00:00.000Z"); // 14:00 Asia/Dhaka
    expect(
      shouldGenerateOccurrenceOnDate({
        localDate: "2026-12-16",
        reminderTime: "08:00",
        startDate: "2026-12-16",
        endDate: "2026-12-20",
        weekdays: null,
        scheduleType: "daily",
        timezone: "Asia/Dhaka",
        skipElapsedOnStart: true,
        courseStatus: "active",
        now: afternoonDhaka,
      })
    ).toBe(false);
    expect(
      shouldGenerateOccurrenceOnDate({
        localDate: "2026-12-16",
        reminderTime: "21:00",
        startDate: "2026-12-16",
        endDate: "2026-12-20",
        weekdays: null,
        scheduleType: "daily",
        timezone: "Asia/Dhaka",
        skipElapsedOnStart: true,
        courseStatus: "active",
        now: afternoonDhaka,
      })
    ).toBe(true);

    // Course ended date stops generating occurrences
    expect(
      shouldGenerateOccurrenceOnDate({
        localDate: "2026-12-21",
        reminderTime: "08:00",
        startDate: "2026-12-16",
        endDate: "2026-12-20",
        weekdays: null,
        scheduleType: "daily",
        timezone: "Asia/Dhaka",
        skipElapsedOnStart: false,
        courseStatus: "active",
      })
    ).toBe(false);

    // As-needed generates ZERO fixed daily reminders
    const prnPreview = buildDeterministicSchedulePreview({
      medicineName: "Napa Extra",
      startDate: "2026-12-16",
      durationType: "as_needed",
      durationValue: null,
      durationUnit: null,
      scheduleType: "as_needed",
      reminderTimes: ["08:00", "21:00"],
      weekdays: null,
      intervalHours: null,
      skipElapsedOnStart: false,
      timezone: "Asia/Dhaka",
    });
    expect(prnPreview.totalScheduledOccurrences).toBe(0);
    expect(prnPreview.previewDays).toEqual([]);

    // Fixed 5-day twice daily = 10 scheduled doses
    const fixedPreview = buildDeterministicSchedulePreview({
      medicineName: "Sergel 20mg",
      startDate: "2026-12-16",
      durationType: "fixed",
      durationValue: 5,
      durationUnit: "days",
      scheduleType: "daily",
      reminderTimes: ["08:00", "21:00"],
      weekdays: null,
      intervalHours: null,
      skipElapsedOnStart: false,
      timezone: "Asia/Dhaka",
    });
    expect(fixedPreview.endDate).toBe("2026-12-20");
    expect(fixedPreview.totalScheduledOccurrences).toBe(10);
  });

  it("compares scanned packages safely, flags expired packs and strength mismatches, and returns null honestly for uncatalogued medicines", () => {
    expect(isExpiryDatePastOrNear("2020-01").status).toBe("expired");
    const pkgMismatch = comparePackageToConfirmedMedicine({
      aiConfigured: true,
      aiStatus: "extracted",
      extracted: {
        brandName: "Sergel",
        genericName: "Esomeprazole",
        strength: "40 mg",
        dosageForm: "capsule",
        manufacturer: "Healthcare Pharmaceuticals",
        batchNumber: "B123",
        expiryDate: "2020-05",
        packageQuantity: "10 capsules",
        productIdentifiers: null,
      },
      expected: {
        brandName: "Sergel",
        genericName: "Esomeprazole",
        strength: "20 mg",
        dosageForm: "capsule",
      },
    });
    expect(pkgMismatch.overallStatus).toBe("difference_detected");
    expect(pkgMismatch.fields.find((f) => f.field === "strength")?.status).toBe(
      "difference"
    );
    expect(pkgMismatch.fields.find((f) => f.field === "expiryDate")?.status).toBe(
      "requires_review"
    );
    expect(pkgMismatch.warningsEn.some((w) => /passed|expired/i.test(w))).toBe(true);

    expect(
      lookupMedicineReference("Sergel 20mg", "Esomeprazole")?.genericName
    ).toBe("Esomeprazole");
    expect(lookupMedicineReference("CompletelyUnknownDrugXYZ")).toBeNull();
  });
});

describe("3. Real Postgres E2E Service: Review Gate, Inventory, Bazar Refills, Comparison, Voice & Privacy Isolation", () => {
  it("enforces prescription review safety, deterministic inventory updates, unit-mismatch guards, Bazar refills, comparison and strict RLS/privacy revocation", async () => {
    const ma = await seedUser({
      email: "med-ma@example.com",
      role: "guardian",
      fullName: "Amina Begum",
      displayName: "Ma",
      relationshipLabel: "Ma",
    });
    const daughter = await seedUser({
      email: "med-daughter@example.com",
      role: "caregiver",
      fullName: "Nadia Rahman",
      displayName: "Nadia",
      relationshipLabel: "Daughter",
    });
    const stranger = await seedUser({
      email: "med-stranger@example.com",
      role: "caregiver",
      fullName: "Random Outsider",
      displayName: "Outsider",
      relationshipLabel: "Other",
    });

    // Connect Ma & Nadia via real Family Pool invite + approve share_medicines
    const inv = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Rahman Family",
    });
    await redeemInvitation(daughter, { token: inv.rawToken });
    await pg.query(
      `UPDATE public.guardian_sharing_grants
       SET status = 'approved', share_medicines = TRUE
       WHERE guardian_id = $1 AND caregiver_id = $2`,
      [ma.id, daughter.id]
    );

    // 1. Guardian creates private prescription draft with 1 clear medicine, 1 missing-duration medicine, 1 lab test, 1 follow-up
    const draftRes = await scanAndCreatePrescriptionDraft(ma, {
      patientId: ma.id,
      pages: [
        {
          dataUrl: TINY_PNG_DATA_URL,
          mimeType: "image/png",
          fileName: "rx-page-1.png",
        },
      ],
      manualRawText: [
        "Dr. Farhana Kabir",
        "Patient: Amina Begum",
        "Rx",
        "1. Cap. Sergel 20mg — 1+0+1 — before breakfast — 7 days",
        "2. Tab. Napa 500mg — 1+0+1",
        "Investigations:",
        "- HbA1c",
        "Follow-up after 14 days",
      ].join("\n"),
      sharedWithFamily: false,
      consentToAiProcessing: false,
    });

    const rx1 = draftRes.prescription;
    expect(rx1.medicines.length).toBe(2);
    expect(rx1.investigations.length).toBe(1);
    expect(rx1.followUps.length).toBe(1);
    expect(rx1.sharedWithFamily).toBe(false);

    // Privacy check: stranger gets 403, connected daughter CANNOT read private unshared Rx or page!
    await expect(getPrescriptionByIdForViewer(stranger, rx1.id)).rejects.toThrow();
    await expect(getPrescriptionByIdForViewer(daughter, rx1.id)).rejects.toThrow();
    await expect(
      getPrivatePrescriptionPageData(daughter, rx1.id, rx1.pages[0].id)
    ).rejects.toThrow();
    // Guardian can read own private page
    const ownPage = await getPrivatePrescriptionPageData(
      ma,
      rx1.id,
      rx1.pages[0].id
    );
    expect(ownPage.buffer.length).toBeGreaterThan(10);

    // Non-blocking review behavior: Napa has missing duration (needs_review), and patient mismatch also warns without restricting confirmation!
    const sergelMed = rx1.medicines.find((m) => /Sergel/i.test(m.brandName ?? ""))!;
    const napaMed = rx1.medicines.find((m) => /Napa/i.test(m.brandName ?? ""))!;
    expect(napaMed.reviewStatus).toBe("needs_review");
    expect(napaMed.unresolvedFields).toContain("duration");

    // Verify bare medicine with missing strength, missing duration, missing timing, AND patient mismatch STILL confirms cleanly with 08:00 morning after-meal defaults!
    const bareDraftRes = await scanAndCreatePrescriptionDraft(ma, {
      patientId: ma.id,
      manualRawText: "Patient: Different Name\nRx\n1. Tab. Calcium",
      sharedWithFamily: false,
      consentToAiProcessing: false,
    });
    expect(bareDraftRes.prescription.patientMismatchWarning).toBe(true);
    const bareMed = bareDraftRes.prescription.medicines[0];
    expect(bareMed.morningQuantity).toBe(1);
    expect(bareMed.foodInstructions).toMatch(/After meal/i);
    const bareConfirmed = await confirmPrescriptionSelection(ma, bareDraftRes.prescription.id, {
      confirmItems: [
        {
          medicineId: bareMed.id,
          startDate: "2026-12-16",
          reminderTimes: [], // empty -> server defaults cleanly to 08:00 morning!
        },
      ],
    });
    expect(bareConfirmed.createdScheduleIds.length).toBe(1);

    // Verify MedEx Bangladesh lookup deterministically (mocked HTTP fixture — zero external network flakiness)
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.startsWith("https://medex.com.bd/search?")) {
          const searchHtml = `
            <div class="search-result-title">
              <a href="https://medex.com.bd/brands/13184/sergel-20-mg-capsule">
                <img title="Capsule" /> Sergel 20 mg (Capsule)
              </a>
            </div>
          `;
          return new Response(searchHtml, {
            status: 200,
            headers: { "Content-Type": "text/html" },
          });
        }
        if (url === "https://medex.com.bd/brands/13184/sergel-20-mg-capsule") {
          const detailHtml = `
            <h1>Sergel <small>Capsule</small></h1>
            <div title="Generic Name">Esomeprazole Magnesium Trihydrate</div>
            <div title="Strength">20 mg</div>
            <div title="Manufactured by">Healthcare Pharmaceuticals Ltd.</div>
            <div>Unit Price: ৳ 7.00</div>
            <div id="indications"><div class="ac-body">Indications Acid reflux and GERD management.</div></div>
            <div id="dosage"><div class="ac-body">Dosage 20 mg once daily before meal as prescribed.</div></div>
          `;
          return new Response(detailHtml, {
            status: 200,
            headers: { "Content-Type": "text/html" },
          });
        }
        return new Response("Not Found", { status: 404 });
      });

    try {
      const medexRes = await lookupMedicineFromMedex("Sergel", {
        fetchDetail: true,
      });
      expect(medexRes.source).toBe("medex_live");
      expect(medexRes.results.length).toBe(1);
      expect(medexRes.detail?.genericName).toMatch(/Esomeprazole/i);
      expect(medexRes.detail?.unitPriceText).toContain("৳ 7.00");

      // Also verify graceful curated fallback when MedEx is unreachable
      fetchSpy.mockRejectedValueOnce(new Error("Simulated offline"));
      const fallbackRes = await lookupMedicineFromMedex("Napa", {
        fetchDetail: false,
      });
      expect(fallbackRes.source).toBe("curated_fallback");
      expect(fallbackRes.curatedFallback).not.toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }

    // Guardian edits Napa to add explicit 5-day duration & shares Rx with family
    const updatedRx1 = await updatePrescriptionDraft(ma, rx1.id, {
      sharedWithFamily: true,
      updateMedicine: {
        id: napaMed.id,
        durationType: "fixed",
        durationValue: 5,
        durationUnit: "days",
        foodInstructions: "After meal",
      },
    });
    expect(updatedRx1.sharedWithFamily).toBe(true);
    // Now authorized daughter CAN view the shared Rx!
    const daughterSeenRx = await getPrescriptionByIdForViewer(daughter, rx1.id);
    expect(daughterSeenRx.id).toBe(rx1.id);

    // Confirm Sergel (with initial inventory = 10 capsules) + Napa + Investigation + Follow-up
    const confirmed = await confirmPrescriptionSelection(ma, rx1.id, {
      confirmItems: [
        {
          medicineId: sergelMed.id,
          startDate: "2026-12-16",
          reminderTimes: ["07:30", "21:00"],
          initialInventoryQuantity: 10,
          inventoryUnit: "capsules",
        },
        {
          medicineId: napaMed.id,
          startDate: "2026-12-16",
          reminderTimes: ["08:00", "20:00"],
          initialInventoryQuantity: 2,
          inventoryUnit: "bottles", // intentional unit mismatch to test non-deduction guard!
        },
      ],
      confirmInvestigationIds: [rx1.investigations[0].id],
      confirmFollowUps: [{ id: rx1.followUps[0].id, scheduledDate: "2026-12-30" }],
    });
    expect(confirmed.createdScheduleIds.length).toBe(4);

    // Fetch hub: verify doses generated, Caregiver cannot record dose
    const maHub1 = await getMedicinesHubPayload(ma);
    const daughterHub = await getMedicinesHubPayload(daughter, ma.id);
    expect(maHub1.canRecordDose).toBe(true);
    expect(daughterHub.canRecordDose).toBe(false);
    expect(maHub1.todayDoses.length).toBeGreaterThanOrEqual(2);

    const sergelDose = maHub1.todayDoses.find((d) =>
      /Sergel/i.test(d.labelSnapshot)
    )!;
    const napaDose = maHub1.todayDoses.find((d) =>
      /Napa/i.test(d.labelSnapshot)
    )!;

    // Take Sergel dose -> inventory deducts from 10 to 9!
    await performDoseAction(ma, sergelDose.id, {
      action: "take",
      idempotencyKey: "take-sergel-1",
    });
    // Repeat identical take -> idempotent (still 9, never double-deducts!)
    await performDoseAction(ma, sergelDose.id, {
      action: "take",
      idempotencyKey: "take-sergel-1",
    });

    // Take Napa dose (unit mismatch: tablet dose vs bottles inventory) -> MUST NOT silently corrupt stock (stays 2)!
    await performDoseAction(ma, napaDose.id, {
      action: "take",
      idempotencyKey: "take-napa-1",
    });

    const maHubAfterTake = await getMedicinesHubPayload(ma);
    const sergelInv = maHubAfterTake.inventory.find((i) =>
      /Sergel/i.test(i.medicineName)
    )!;
    const napaInv = maHubAfterTake.inventory.find((i) =>
      /Napa/i.test(i.medicineName)
    )!;
    expect(sergelInv.availableQuantity).toBe(9);
    expect(napaInv.availableQuantity).toBe(2); // protected by unit-mismatch guard!

    // Undo Sergel dose -> inventory cleanly restores to 10!
    await performDoseAction(ma, sergelDose.id, {
      action: "undo",
      reason: "Tapped by mistake",
      idempotencyKey: "undo-sergel-1",
    });
    const maHubAfterUndo = await getMedicinesHubPayload(ma);
    expect(
      maHubAfterUndo.inventory.find((i) => /Sergel/i.test(i.medicineName))
        ?.availableQuantity
    ).toBe(10);

    // 2. Bazar Refill workflow: Guardian requests refill -> duplicate blocked -> Caregiver marks purchased -> Guardian confirms actual qty (15) -> inventory becomes 25!
    const refill = await createMedicineRefillRequest(ma, {
      patientId: ma.id,
      inventoryId: sergelInv.id,
      medicineName: "Sergel",
      strengthLabel: "20 mg",
      requestedQuantity: 14,
      quantityUnit: "capsules",
      notifyFamily: true,
    });
    // Duplicate active refill prevention
    await expect(
      createMedicineRefillRequest(ma, {
        patientId: ma.id,
        inventoryId: sergelInv.id,
        medicineName: "Sergel",
        strengthLabel: "20 mg",
        requestedQuantity: 14,
        quantityUnit: "capsules",
      })
    ).rejects.toThrow();

    await updateMedicineRefillRequest(daughter, refill.id, {
      action: "mark_purchased",
      actualPurchasedQuantity: 15,
    });
    await updateMedicineRefillRequest(ma, refill.id, {
      action: "confirm_stocked",
      actualPurchasedQuantity: 15,
    });
    const maHubAfterRefill = await getMedicinesHubPayload(ma);
    expect(
      maHubAfterRefill.inventory.find((i) => /Sergel/i.test(i.medicineName))
        ?.availableQuantity
    ).toBe(25);

    // 3. Personalized Family Voice Reminder recorded by Caregiver
    const vr = await createMedicineVoiceReminder(daughter, {
      patientId: ma.id,
      scheduleId: confirmed.createdScheduleIds[0],
      medicineLabel: "Sergel 20mg",
      scriptBn: "মা, সকালের ওষুধটা খেয়ে নাও।",
      audioDataUrl:
        "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////",
    });
    expect(vr.recordedByName).toBe("Nadia");

    // 4. Second prescription comparison: Sergel changed 20mg -> 40mg, Napa absent, Monas newly listed
    const draftRes2 = await scanAndCreatePrescriptionDraft(ma, {
      patientId: ma.id,
      manualRawText: [
        "Dr. Farhana Kabir",
        "Patient: Amina Begum",
        "Rx",
        "1. Cap. Sergel 40mg — 1+0+0 — before breakfast — 14 days",
        "2. Tab. Monas 10mg — 0+0+1 — at bedtime — 30 days",
      ].join("\n"),
      sharedWithFamily: true,
      consentToAiProcessing: false,
    });
    const comp = await comparePrescriptionWithPrevious(
      ma,
      draftRes2.prescription.id,
      rx1.id
    );
    expect(
      comp.items.some(
        (it) =>
          it.status === "review_difference" &&
          /Sergel/i.test(it.medicineName)
      )
    ).toBe(true);
    expect(
      comp.items.some(
        (it) =>
          it.status === "newly_listed" && /Monas/i.test(it.medicineName)
      )
    ).toBe(true);
    expect(
      comp.items.some(
        (it) =>
          it.status === "absent_from_current" && /Napa/i.test(it.medicineName)
      )
    ).toBe(true);

    // 5. History report denominator accuracy (never penalizes future doses)
    const hist = await getMedicineHistoryReport(ma, { range: "7d" });
    expect(hist.totals.recorded).toBeGreaterThanOrEqual(1);
    expect(
      hist.totals.recorded + hist.totals.skipped + hist.totals.unconfirmed
    ).toBe(hist.totals.scheduledPastOrDue);

    // 6. Revoking share_medicines immediately locks out Caregiver!
    await pg.query(
      `UPDATE public.guardian_sharing_grants
       SET share_medicines = FALSE
       WHERE guardian_id = $1 AND caregiver_id = $2`,
      [ma.id, daughter.id]
    );
    await expect(getMedicinesHubPayload(daughter, ma.id)).rejects.toThrow();
    await expect(getPrescriptionByIdForViewer(daughter, rx1.id)).rejects.toThrow();

    // Manual inventory upsert works for standalone medicine
    const standalone = await upsertMedicineInventory(ma, {
      patientId: ma.id,
      medicineName: "Vitamin D3",
      strengthLabel: "20000 IU",
      availableQuantity: 4,
      quantityUnit: "capsules",
      lowStockThreshold: 5,
    });
    expect(standalone.isLowStock).toBe(true);
  });
});
