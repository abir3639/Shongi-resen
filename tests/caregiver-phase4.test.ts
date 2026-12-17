import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountLocal } from "@/lib/server/auth";
import {
  createMedicationSchedule,
  createPoolInvitation,
  listGrantsForUser,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import { listCareTasksForCaregiver } from "@/lib/server/caregiver-family-service";
import {
  authorizeDoctorVisitShare,
  buildDoctorVisitReport,
  createDoctorAppointment,
  createDoctorVisitShare,
  createHealthVaultDocument,
  listHealthVaultDocuments,
  reconcileMedicineInventory,
  resolveDoctorVisitShareByToken,
  revokeDoctorVisitShare,
  updateDoctorAppointment,
} from "@/lib/server/caregiver-health-service";
import { setTestPgExecutor } from "@/lib/server/db";
import { generateDoctorVisitPdfBuffer } from "@/lib/server/doctor-visit-pdf";
import { addSugarReadingForGuardian } from "@/lib/server/guardian-extras";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("Phase 4 — Health Tab, Synced Appointments, Bengali PDF Export, Expiring Shares, Private Vault & Stock Reconciliation", () => {
  const DB_PATH = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-cg-p4-${process.pid}.sqlite`
  );

  beforeAll(() => {
    setTestPgExecutor(null);
    process.env.SHONGI_LOCAL_DB_PATH = DB_PATH;
    resetDbConnectionForTests();
  });

  afterAll(() => {
    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        fs.unlinkSync(`${DB_PATH}${suffix}`);
      } catch {
        // ignore missing sidecars
      }
    }
  });

  it("enforces vault privacy, synchronized appointment cancellation, expiring/revoked shares, mixed stock unit guard & multi-page Bengali PDF generation", async () => {
    const { profile: ma } = await createAccountLocal({
      email: "p4-ma@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "রহিমা খাতুন (Rahima Khatun)",
      displayName: "মা (রহিমা)",
      timezone: "Asia/Dhaka",
    });
    const { profile: mim } = await createAccountLocal({
      email: "p4-mim@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Mim",
      timezone: "Europe/London",
    });
    const { profile: restricted } = await createAccountLocal({
      email: "p4-limited@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Limited Relative",
      displayName: "Limited",
      timezone: "Asia/Dhaka",
    });

    const inv1 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Dhaka Health Pool",
    });
    await redeemInvitation(mim, { token: inv1.rawToken });

    const inv2 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(restricted, { token: inv2.rawToken });

    const grants = await listGrantsForUser(ma);
    const mimGrant = grants.find((g) => g.caregiverId === mim.id)!;
    const limGrant = grants.find((g) => g.caregiverId === restricted.id)!;

    await updateGuardianGrant(ma, mimGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: true,
      shareCheckIns: true,
      shareEmergency: true,
    });
    // Restricted caregiver has shareMedicines = FALSE!
    await updateGuardianGrant(ma, limGrant.id, {
      status: "approved",
      shareMedicines: false,
      shareMeals: false,
      shareGames: true,
      shareCheckIns: false,
      shareEmergency: false,
    });

    // Seed schedules, sugar reading & private vault doc
    const med = await createMedicationSchedule(ma, {
      label: "Metformin XR",
      dosage: "500mg tablet",
      reminderTime: "08:00",
    });
    await addSugarReadingForGuardian(ma, 6.4, "Fasting");
    const doc = await createHealthVaultDocument(ma, {
      guardianId: ma.id,
      title: "কার্ডিওলজি প্রেসক্রিপশন — ডা. রহমান",
      category: "prescription",
      documentDate: "2026-12-10",
      providerName: "Dr. Rahman, National Heart Foundation",
      notes: "সকালে নাস্তার পরে খেতে হবে",
      mimeType: "image/png",
      fileDataUrl: TINY_PNG,
    });
    expect(doc.id).toBeTruthy();

    // 1. Restricted caregiver CANNOT search vault or export hidden medicines/prescriptions!
    const limSearch = await listHealthVaultDocuments(restricted, ma.id, {
      query: "Rahman",
    });
    expect(limSearch).toHaveLength(0);

    const limReport = await buildDoctorVisitReport(restricted, {
      guardianId: ma.id,
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      sections: ["medicines", "prescriptions", "readings"],
      lang: "bn",
    });
    expect(limReport.medicines).toBeUndefined();
    expect(limReport.prescriptions).toBeUndefined();
    expect(limReport.omittedCategories).toContain("medicines (not shared)");

    // 2. Synchronized Doctor Appointment -> creates & cancels linked care_task automatically!
    const appt = await createDoctorAppointment(mim, {
      guardianId: ma.id,
      title: "Cardiology Follow-up",
      clinicianName: "Dr. Rahman",
      clinicName: "Ibn Sina Dhanmondi",
      scheduledAtUtc: "2026-12-24T05:00:00Z",
      timezone: "Asia/Dhaka",
      questions: ["Should morning dose timing stay after breakfast?"],
    });
    expect(appt.linkedTaskId).toBeTruthy();

    await updateDoctorAppointment(mim, appt.id, { status: "cancelled" });
    const tasksAfterCancel = await listCareTasksForCaregiver(mim, ma.id);
    expect(
      tasksAfterCancel.find((t) => t.id === appt.linkedTaskId)?.status
    ).toBe("cancelled");

    // 3. Expiring & Revocable Parent-Authorized Doctor Visit Share
    const { share, rawToken } = await createDoctorVisitShare(mim, {
      guardianId: ma.id,
      recipientLabel: "Dr. Rahman",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      sections: ["medicines", "readings", "prescriptions"],
      lang: "bn",
      expiresInHours: 24,
    });
    // Blocked before explicit parent authorization!
    await expect(resolveDoctorVisitShareByToken(rawToken)).rejects.toThrow(
      /parent authorization/i
    );
    // Parent authorizes -> resolves cleanly!
    await authorizeDoctorVisitShare(ma, share.id);
    const resolved = await resolveDoctorVisitShareByToken(rawToken);
    expect(resolved.guardianName).toBe("মা (রহিমা)");
    expect(resolved.readings?.[0]?.unit).toBe("mmol/L");

    // Expired token rejected
    await expect(
      resolveDoctorVisitShareByToken(
        rawToken,
        new Date(Date.now() + 48 * 3600_000)
      )
    ).rejects.toThrow(/expired/i);

    // Revoked token rejected immediately
    await revokeDoctorVisitShare(ma, share.id);
    await expect(resolveDoctorVisitShareByToken(rawToken)).rejects.toThrow(
      /revoked/i
    );

    // 4. Inventory Reconciliation: mixed stock units -> Estimate unavailable; valid tablets -> refill task!
    const mismatch = await reconcileMedicineInventory(mim, {
      guardianId: ma.id,
      scheduleId: med.id,
      physicalCount: 100,
      unit: "ml",
    });
    expect(mismatch.estimatedRemaining).toBeNull();
    expect(mismatch.estimateUnavailableReason).toContain("Estimate unavailable");

    const validStock = await reconcileMedicineInventory(mim, {
      guardianId: ma.id,
      scheduleId: med.id,
      physicalCount: 4,
      unit: "tablets",
      refillThreshold: 7,
      createRefillTask: true,
    });
    expect(validStock.estimatedRemaining).toBe(4);
    expect(validStock.needsRefill).toBe(true);
    expect(validStock.refillTaskId).toBeTruthy();

    // 5. Multi-page Bengali PDF generation with embedded Unicode Bengali font!
    const reportForPdf = await buildDoctorVisitReport(mim, {
      guardianId: ma.id,
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      sections: ["medicines", "readings", "allergies", "prescriptions"],
      lang: "bn",
      clinicianNotes: "মা গত সপ্তাহে সকালে হালকা মাথা ঘোরা অনুভব করেছেন।",
      questions: Array.from(
        { length: 28 },
        (_, i) => `প্রশ্ন ${i + 1}: সকালের ওষুধের সময় ও খাবারের ব্যবধান কতটুকু রাখা ভালো?`
      ),
    });
    const { buffer, embeddedBengaliFont } =
      await generateDoctorVisitPdfBuffer(reportForPdf);
    expect(embeddedBengaliFont).toBe(true);
    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(8000);
    // Verify multi-page output (> 1 PDF page object)
    const pdfAscii = buffer.toString("latin1");
    const pageMatches = pdfAscii.match(/\/Type\s*\/Page\b/g) ?? [];
    expect(pageMatches.length).toBeGreaterThanOrEqual(2);

    // Save real exported sample PDF for visual inspection
    const outDir = path.join(process.cwd(), "docs", "screenshots");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "doctor-visit-bn-sample.pdf"), buffer);
  });
});
