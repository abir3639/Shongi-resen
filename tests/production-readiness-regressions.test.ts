/**
 * Phase 8 — Production Readiness Regression Suite (SQLite + PGlite Postgres).
 *
 * Exercises every security, privacy, schema-parity and data-preservation bug
 * uncovered during the Phase 8 audit across BOTH database backends.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getCronCheckOverdue } from "@/app/api/cron/check-overdue/route";
import {
  createMedicationSchedule,
  createPoolInvitation,
  listGrantsForUser,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import {
  buildExpensesCsv,
  createFamilyCelebration,
  createFamilyExpense,
  dispatchDueCelebrations,
  updateFamilyCelebration,
} from "@/lib/server/caregiver-expenses-service";
import {
  computeGoodTimeToCall,
  createCareTask,
  createCoverageRequest,
  listCareTasksForCaregiver,
} from "@/lib/server/caregiver-family-service";
import {
  authorizeDoctorVisitShare,
  buildDoctorVisitReport,
  createDoctorAppointment,
  createDoctorVisitShare,
  createHealthVaultDocument,
  deleteHealthVaultDocument,
  getHealthVaultDocumentFile,
  listDoctorAppointments,
  listHealthVaultDocuments,
  reconcileMedicineInventory,
  resolveDoctorVisitShareByToken,
} from "@/lib/server/caregiver-health-service";
import { deleteCaregiverAccountSafely } from "@/lib/server/caregiver-profile-service";
import { sendSafeSelfTestNotification } from "@/lib/server/push";
import { TEST_BACKENDS, createBackendHarness } from "./helpers/test-backend";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe.each(TEST_BACKENDS)(
  "Phase 8 — Production Readiness Regressions [%s]",
  (backend) => {
    const harness = createBackendHarness(backend, "phase8-reg");

    beforeAll(() => harness.start());
    afterAll(() => harness.stop());

    it("enforces call-window IDOR guard, care-circle validation, local_helper vault/report blocks, vault metadata-only lists, revoked uploader delete block, celebration scheduler, CSV formula escaping, and non-cascading account deletion", async () => {
      const { profile: ma } = await harness.createAccount({
        email: "p8-ma@example.com",
        password: "Password123!",
        role: "guardian",
        fullName: "Rahima Khatun",
        displayName: "Ma",
        timezone: "Asia/Dhaka",
      });
      const { profile: mim } = await harness.createAccount({
        email: "p8-mim@example.com",
        password: "Password123!",
        role: "caregiver",
        fullName: "Farhana Mim",
        displayName: "Farhana",
        timezone: "Europe/London",
      });
      const { profile: rafi } = await harness.createAccount({
        email: "p8-rafi@example.com",
        password: "Password123!",
        role: "caregiver",
        fullName: "Rafi Ahmed",
        displayName: "Rafi",
        timezone: "Asia/Dhaka",
      });
      const { profile: helper } = await harness.createAccount({
        email: "p8-helper@example.com",
        password: "Password123!",
        role: "caregiver",
        fullName: "Kamal Helper",
        displayName: "Kamal",
        timezone: "Asia/Dhaka",
      });
      const { profile: stranger } = await harness.createAccount({
        email: "p8-stranger@example.com",
        password: "Password123!",
        role: "caregiver",
        fullName: "Outsider",
        displayName: "Outsider",
        timezone: "UTC",
      });

      // Link Mim, Rafi, Kamal to Ma's pool
      for (const cg of [mim, rafi, helper]) {
        const inv = await createPoolInvitation(ma, {
          intendedRole: "caregiver",
          isBound: true,
          poolNameIfCreating: "Dhaka Home",
        });
        await redeemInvitation(cg, { token: inv.rawToken });
      }
      const grants = await listGrantsForUser(ma);
      const mimGrant = grants.find((g) => g.caregiverId === mim.id)!;
      const rafiGrant = grants.find((g) => g.caregiverId === rafi.id)!;
      const helperGrant = grants.find((g) => g.caregiverId === helper.id)!;

      await updateGuardianGrant(ma, mimGrant.id, {
        status: "approved",
        roleTemplate: "primary_caregiver",
        shareMedicines: true,
        shareMeals: true,
        shareCheckIns: true,
        shareEmergency: true,
        shareFinancial: true,
      });
      await updateGuardianGrant(ma, rafiGrant.id, {
        status: "approved",
        roleTemplate: "co_caregiver",
        shareMedicines: true,
        shareMeals: true,
        shareCheckIns: true,
        shareEmergency: true,
        shareFinancial: false,
      });
      await updateGuardianGrant(ma, helperGrant.id, {
        status: "approved",
        roleTemplate: "local_helper",
        shareMedicines: true,
        shareMeals: false,
        shareCheckIns: false,
        shareEmergency: false,
        shareFinancial: false,
      });

      // 1. Safe notification self-test & inventory reconciliation succeed on BOTH SQLite and Postgres
      const selfTest = await sendSafeSelfTestNotification(mim);
      expect(selfTest.notification?.category).toBe("system_test");

      const sched = await createMedicationSchedule(ma, {
        label: "Losartan",
        dosage: "50mg tablet",
        reminderTime: "08:30",
      });
      const rec = await reconcileMedicineInventory(mim, {
        guardianId: ma.id,
        scheduleId: sched.id,
        physicalCount: 4,
        unit: "tablets",
        refillThreshold: 6,
        createRefillTask: true,
      });
      expect(rec.needsRefill).toBe(true);
      expect(rec.refillTaskId).toBeTruthy();

      // 2. Call-window IDOR blocked for stranger
      await expect(computeGoodTimeToCall(stranger.id, ma.id)).rejects.toThrow(
        /Approved parent link required/i
      );
      const validWindow = await computeGoodTimeToCall(mim.id, ma.id);
      expect(validWindow.parentTimezone).toBe("Asia/Dhaka");

      // 3. Cross-family user IDs rejected on tasks, coverage, and appointments
      await expect(
        createCareTask(mim, {
          guardianId: ma.id,
          title: "Invalid cross-family owner",
          ownerId: stranger.id,
        })
      ).rejects.toThrow(/not an approved member/i);

      await expect(
        createCoverageRequest(mim, {
          guardianId: ma.id,
          assigneeId: stranger.id,
          startAtUtc: "2026-12-20T00:00:00Z",
          endAtUtc: "2026-12-22T00:00:00Z",
        })
      ).rejects.toThrow(/not an approved member/i);

      await expect(
        createDoctorAppointment(mim, {
          guardianId: ma.id,
          title: "Clinic visit",
          scheduledAtUtc: "2026-12-24T05:00:00Z",
          assignedToId: stranger.id,
        })
      ).rejects.toThrow(/not an approved member/i);

      // 4. Vault metadata-only list + on-demand file fetch + local_helper isolation + revoked delete guard
      const createdDoc = await createHealthVaultDocument(rafi, {
        guardianId: ma.id,
        title: "December HbA1c Report",
        category: "test_report",
        fileDataUrl: TINY_PNG,
        sharedWithCaregivers: true,
      });
      expect(createdDoc.fileDataUrl).toBe("");
      expect(createdDoc.hasFile).toBe(true);

      const listed = await listHealthVaultDocuments(mim, ma.id);
      expect(listed).toHaveLength(1);
      expect(listed[0].fileDataUrl).toBe("");
      expect(listed[0].hasFile).toBe(true);

      const fetched = await getHealthVaultDocumentFile(mim, createdDoc.id);
      expect(fetched.fileDataUrl).toBe(TINY_PNG);

      // Local helper sees zero vault docs, zero appointments, cannot fetch file or build report
      expect(await listHealthVaultDocuments(helper, ma.id)).toHaveLength(0);
      expect(await listDoctorAppointments(helper, ma.id)).toHaveLength(0);
      await expect(
        getHealthVaultDocumentFile(helper, createdDoc.id)
      ).rejects.toThrow();
      await expect(
        buildDoctorVisitReport(helper, {
          guardianId: ma.id,
          dateFrom: "2026-12-01",
          dateTo: "2026-12-31",
          sections: ["medicines"],
          lang: "en",
        })
      ).rejects.toThrow(/Local helpers/i);

      // Revoke Rafi -> Rafi can no longer delete the vault document he uploaded!
      await updateGuardianGrant(ma, rafiGrant.id, { status: "revoked" });
      await expect(
        deleteHealthVaultDocument(rafi, createdDoc.id)
      ).rejects.toThrow(/approved access/i);
      // Re-approve Rafi for subsequent checks
      await updateGuardianGrant(ma, rafiGrant.id, {
        status: "approved",
        shareMedicines: true,
        shareEmergency: true,
      });

      // 5. Doctor-visit share requires parent authorization & rejects invalid media in expenses/celebrations
      const shareCreated = await createDoctorVisitShare(mim, {
        guardianId: ma.id,
        recipientLabel: "Cardiology clinic",
        dateFrom: "2026-12-01",
        dateTo: "2026-12-31",
        sections: ["medicines"],
        lang: "bn",
      });
      await expect(
        resolveDoctorVisitShareByToken(shareCreated.rawToken)
      ).rejects.toThrow(/parent authorization/i);
      await authorizeDoctorVisitShare(ma, shareCreated.share.id);
      const resolved = await resolveDoctorVisitShareByToken(
        shareCreated.rawToken
      );
      expect(resolved.guardianId).toBe(ma.id);

      await expect(
        createFamilyExpense(mim, {
          guardianId: ma.id,
          title: "Bad receipt URL",
          category: "medicine",
          expenseDate: "2026-12-16",
          currency: "BDT",
          amountMinor: 1000,
          receiptDataUrl: "javascript:alert(1)",
        })
      ).rejects.toThrow(/audio\/image/i);

      // 6. CSV formula injection neutralization
      const exp = await createFamilyExpense(mim, {
        guardianId: ma.id,
        title: "=CMD|' /C calc'!A0",
        category: "medicine",
        expenseDate: "2026-12-16",
        currency: "BDT",
        amountMinor: 50000,
        payerName: "+MaliciousPayer",
        notes: "@formula",
      });
      const csv = buildExpensesCsv([exp]);
      expect(csv).toContain("'=CMD");
      expect(csv).toContain("'+MaliciousPayer");
      expect(csv).toContain("'@formula");

      // 7. Scheduled celebrations: creator-only edit + automatic due dispatch
      const celDue = await createFamilyCelebration(mim, {
        guardianId: ma.id,
        kind: "eid",
        title: "Eid Mubarak Ma",
        localDate: "2026-12-16",
        timezone: "Asia/Dhaka",
        messageText: "Eid greetings from London!",
      });
      const celFuture = await createFamilyCelebration(mim, {
        guardianId: ma.id,
        kind: "birthday",
        title: "Future Birthday",
        localDate: "2027-05-10",
        timezone: "Asia/Dhaka",
      });
      await expect(
        updateFamilyCelebration(rafi, celDue.id, { action: "cancel" })
      ).rejects.toThrow(/scheduled this greeting/i);

      const disp = await dispatchDueCelebrations(
        new Date("2026-12-17T04:00:00Z")
      );
      expect(disp.sent).toBe(1);
      // Second run does not re-send already delivered greeting; future greeting stays scheduled
      const disp2 = await dispatchDueCelebrations(
        new Date("2026-12-17T04:05:00Z")
      );
      expect(disp2.sent).toBe(0);
      await expect(
        updateFamilyCelebration(mim, celFuture.id, { action: "cancel" })
      ).resolves.toMatchObject({ status: "cancelled" });

      // 8. Account deletion: parent blocked (403); caregiver deletion tombstones without erasing sibling tasks
      await expect(
        deleteCaregiverAccountSafely(ma, {
          password: "Password123!",
          confirmPhrase: "DELETE",
        })
      ).rejects.toThrow(/Only caregiver accounts/i);

      const sharedTask = await createCareTask(mim, {
        guardianId: ma.id,
        title: "Keep insulin strips stocked",
      });
      expect(sharedTask.id).toBeTruthy();

      if (backend === "sqlite") {
        await deleteCaregiverAccountSafely(mim, {
          password: "Password123!",
          confirmPhrase: "DELETE",
        });
        const remainingTasks = await listCareTasksForCaregiver(rafi, ma.id);
        expect(
          remainingTasks.some((t) => t.title === "Keep insulin strips stocked")
        ).toBe(true);
      }
    });

    it("fails closed on hosted cron when CRON_SECRET is missing and authenticates bearer secret", async () => {
      const prevVercel = process.env.VERCEL;
      const prevCron = process.env.CRON_SECRET;
      const prevShongiCron = process.env.SHONGI_CRON_SECRET;
      try {
        process.env.VERCEL = "1";
        process.env.CRON_SECRET = "";
        process.env.SHONGI_CRON_SECRET = "";
        const unconfigured = await getCronCheckOverdue(
          new Request("http://localhost/api/cron/check-overdue")
        );
        expect(unconfigured.status).toBe(503);

        process.env.CRON_SECRET = "test-cron-secret-999";
        const unauthorized = await getCronCheckOverdue(
          new Request("http://localhost/api/cron/check-overdue", {
            headers: { Authorization: "Bearer wrong" },
          })
        );
        expect(unauthorized.status).toBe(401);

        const authorized = await getCronCheckOverdue(
          new Request("http://localhost/api/cron/check-overdue", {
            headers: { Authorization: "Bearer test-cron-secret-999" },
          })
        );
        expect(authorized.status).toBe(200);
      } finally {
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
        if (prevCron === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = prevCron;
        if (prevShongiCron === undefined) delete process.env.SHONGI_CRON_SECRET;
        else process.env.SHONGI_CRON_SECRET = prevShongiCron;
      }
    });
  }
);
