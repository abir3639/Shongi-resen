import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  evaluateParentStatus,
  formatDualTimezoneDates,
  formatLastSyncedLabel,
} from "@/lib/caregiver-status";
import { NOTIFICATION_PRESET_MATRICES } from "@/lib/domain/caregiver-types";
import type { CaregiverParentSummary, SosIncident } from "@/lib/domain/types";
import { createAccountLocal } from "@/lib/server/auth";
import {
  createMedicationSchedule,
  createPoolInvitation,
  ensureDoseOccurrencesForDate,
  listGrantsForUser,
  performDoseAction,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import { setTestPgExecutor } from "@/lib/server/db";
import {
  createAndDispatchNotification,
  getNotificationPreferences,
  listNotificationsForUser,
  sendSafeSelfTestNotification,
  upsertNotificationPreference,
} from "@/lib/server/push";
import {
  coordinateSosIncident,
  listActiveSosForCaregiver,
  triggerSosIncident,
} from "@/lib/server/sos-service";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";
import { getLocalDateInTimezone } from "@/lib/timezone";

function makeSummary(
  overrides: Partial<CaregiverParentSummary> = {}
): CaregiverParentSummary {
  return {
    guardian: {
      id: "g-1",
      displayName: "Ma",
      fullName: "Rahima Begum",
      relationshipLabel: "Mother",
      phone: "+8801711000000",
      timezone: "Asia/Dhaka",
      avatarColor: "#FFF1E6",
      localDate: "2026-12-16",
    },
    grant: {
      id: "gr-1",
      poolId: "pool-1",
      guardianId: "g-1",
      caregiverId: "cg-1",
      status: "approved",
      shareMedicines: true,
      shareMeals: true,
      shareGames: true,
      shareCheckIns: true,
      shareEmergency: true,
      approvedAt: "2026-12-01T00:00:00Z",
      revokedAt: null,
      updatedAt: "2026-12-01T00:00:00Z",
    },
    lastConfirmedActivityAt: null,
    lastConfirmedActivityLabelEn: "No confirmed activity yet today",
    lastConfirmedActivityLabelBn: "আজ এখনো কোনো নিশ্চিত তথ্য নেই",
    doses: [],
    corrections: [],
    meals: [],
    games: [],
    checkIns: [],
    nudges: [],
    medicalSafety: null,
    emergencyContacts: [],
    sevenDaySummary: [],
    ...overrides,
  };
}

describe("Phase 2 — Status Precedence Engine & London/Dhaka Midnight Dates", () => {
  it("never obscures active SOS during offline/sync_error and distinguishes missing records vs revoked access", () => {
    const mockSos: SosIncident = {
      id: "sos-1",
      guardianId: "g-1",
      guardianName: "Ma",
      status: "active",
      isTest: false,
      triggeredAtUtc: "2026-12-16T14:00:00Z",
      cancelledAtUtc: null,
      resolvedAtUtc: null,
      resolvedBy: null,
      savedHomeAddressSnapshot: "Dhaka",
      bloodGroupSnapshot: "B+",
      allergiesSnapshot: [],
      activeMedsSnapshot: [],
      notifiedRecipientCount: 1,
      latestLocation: null,
      latestHeartRate: null,
      acknowledgements: [],
    };

    // 1. Active SOS beats offline/sync_error
    const sosRes = evaluateParentStatus({
      summary: makeSummary(),
      activeSosForParent: mockSos,
      syncStatus: "offline",
      now: new Date("2026-12-16T14:05:00Z"),
    });
    expect(sosRes.kind).toBe("active_sos");
    expect(sosRes.precedenceRank).toBe(1);

    // 2. Evening unlogged dinner in Dhaka (14:30 UTC = 20:30 Dhaka) -> awaiting confirmation, never claims missed!
    const dinnerWait = evaluateParentStatus({
      summary: makeSummary({ meals: [] }),
      activeSosForParent: null,
      syncStatus: "synced",
      now: new Date("2026-12-16T14:30:00Z"),
    });
    expect(dinnerWait.kind).toBe("awaiting_confirmation");
    expect(dinnerWait.headlineEn).toBe("Dinner hasn’t been confirmed yet.");
    expect(dinnerWait.headlineBn).toBe("রাতের খাবারের তথ্য এখনো পাওয়া যায়নি।");

    // 3. Revoked / paused routine sharing NEVER claims missing activity
    const paused = evaluateParentStatus({
      summary: makeSummary({
        grant: {
          ...makeSummary().grant,
          shareMedicines: false,
          shareMeals: false,
          shareGames: false,
          shareCheckIns: false,
        },
        doses: null,
        meals: null,
      }),
      activeSosForParent: null,
      syncStatus: "synced",
      now: new Date("2026-12-16T14:30:00Z"),
    });
    expect(paused.kind).toBe("revoked_or_paused");
    expect(paused.detailEn.toLowerCase()).toContain("missing permission is not missing activity");

    // 4. Dual timezone across midnight (London 20:30 Dec 16 vs Dhaka 02:30 Dec 17)
    const dual = formatDualTimezoneDates(
      new Date("2026-12-16T20:30:00Z"),
      "Europe/London",
      "Asia/Dhaka",
      "en"
    );
    expect(dual.crossesMidnight).toBe(true);
    expect(dual.labelEn).toContain("Dhaka");
    expect(dual.labelEn).toContain("London");

    // 5. Last synced phrasing
    const synced = formatLastSyncedLabel(
      "2026-12-16T14:12:00Z",
      "Asia/Dhaka",
      "en"
    );
    expect(synced).toContain("Dhaka time");
  });
});

describe("Phase 2 — Notification Matrix, Stale Cancellation, Self-Test & Atomic SOS Coordination", () => {
  const DB_PATH = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-cg-p2-${process.pid}.sqlite`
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

  it("enforces per-parent matrix, quiet hours, duplicate suppression, stale cancellation on late confirm, safe self-test, simultaneous SOS & atomic responder handover", async () => {
    const { profile: ma } = await createAccountLocal({
      email: "p2-ma@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Rahima Khatun",
      displayName: "Ma",
      timezone: "Asia/Dhaka",
    });
    const { profile: baba } = await createAccountLocal({
      email: "p2-baba@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Kamrul Islam",
      displayName: "Baba",
      timezone: "Asia/Dhaka",
    });
    const { profile: mim } = await createAccountLocal({
      email: "p2-mim@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Mim",
      timezone: "Europe/London",
    });
    const { profile: rafi } = await createAccountLocal({
      email: "p2-rafi@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Rafi Ahmed",
      displayName: "Rafi",
      timezone: "Asia/Dhaka",
    });

    const invMa1 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Dhaka Home",
    });
    await redeemInvitation(mim, { token: invMa1.rawToken });

    const invMa2 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(rafi, { token: invMa2.rawToken });

    const invBaba = await createPoolInvitation(baba, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Sylhet Home",
    });
    await redeemInvitation(mim, { token: invBaba.rawToken });

    // Approve grants for Mim & Rafi on Ma, and Mim on Baba
    for (const g of await listGrantsForUser(ma)) {
      await updateGuardianGrant(ma, g.id, {
        status: "approved",
        shareMedicines: true,
        shareMeals: true,
        shareGames: true,
        shareCheckIns: true,
        shareEmergency: true,
      });
    }
    for (const g of await listGrantsForUser(baba)) {
      await updateGuardianGrant(baba, g.id, {
        status: "approved",
        shareMedicines: true,
        shareEmergency: true,
      });
    }

    // 1. Per-parent notification preset (essential mutes meals; overnight quiet hours in London)
    await upsertNotificationPreference(mim.id, {
      guardianId: ma.id,
      routineMode: "immediate",
      quietHoursEnabled: true,
      quietStartHhmm: "22:00",
      quietEndHhmm: "07:00",
      preset: "essential",
      eventMatrix: { ...NOTIFICATION_PRESET_MATRICES.essential },
      emergencyBypassQuiet: true,
      travelTimezone: "Europe/London",
    });
    const savedPrefs = await getNotificationPreferences(mim.id);
    expect(savedPrefs[0].preset).toBe("essential");
    expect(savedPrefs[0].eventMatrix?.meals).toBe(false);
    expect(savedPrefs[0].emergencyBypassQuiet).toBe(true);

    // Meal alert muted by essential matrix; urgent SOS bypasses quiet hours at 23:30 London!
    const mealNotif = await createAndDispatchNotification({
      recipientId: mim.id,
      guardianId: ma.id,
      category: "meals",
      priority: "routine",
      titleEn: "Meal logged",
      titleBn: "খাবার",
      bodyEn: "Dinner",
      bodyBn: "রাতের খাবার",
      deepLink: "/caregiver",
      dedupeKey: "meal-1",
      nowOverride: new Date("2026-12-16T12:00:00Z"),
    });
    expect(mealNotif?.deliveryStatus).toBe("muted");

    // Duplicate delivery suppressed
    const dupMeal = await createAndDispatchNotification({
      recipientId: mim.id,
      guardianId: ma.id,
      category: "meals",
      priority: "routine",
      titleEn: "Meal logged",
      titleBn: "খাবার",
      bodyEn: "Dinner",
      bodyBn: "রাতের খাবার",
      deepLink: "/caregiver",
      dedupeKey: "meal-1",
    });
    expect(dupMeal).toBeNull();

    // Urgent SOS bypasses 23:30 London quiet hours!
    const urgentAtNight = await createAndDispatchNotification({
      recipientId: mim.id,
      guardianId: ma.id,
      category: "sos",
      priority: "urgent",
      titleEn: "SOS",
      titleBn: "SOS",
      bodyEn: "Urgent",
      bodyBn: "জরুরি",
      deepLink: "/caregiver",
      dedupeKey: "sos-night-check",
      nowOverride: new Date("2026-12-16T23:30:00Z"),
    });
    expect(urgentAtNight?.deliveryStatus).toBe("delivered");

    // 2. Stale overdue reminder cancelled when Ma confirms dose late!
    await createMedicationSchedule(ma, {
      label: "Metformin",
      dosage: "500mg",
      reminderTime: "08:00",
    });
    const todayDhaka = getLocalDateInTimezone(new Date(), "Asia/Dhaka");
    const occs = await ensureDoseOccurrencesForDate(ma.id, "Asia/Dhaka", todayDhaka);
    const occ = occs[0];
    await createAndDispatchNotification({
      recipientId: mim.id,
      guardianId: ma.id,
      category: "medicines",
      priority: "routine",
      titleEn: "Metformin unconfirmed",
      titleBn: "Metformin নিশ্চিত নয়",
      bodyEn: "Overdue",
      bodyBn: "দেরি",
      deepLink: "/caregiver",
      dedupeKey: `overdue:${occ.id}:${todayDhaka}`,
      nowOverride: new Date("2026-12-16T12:00:00Z"),
    });
    expect(
      (await listNotificationsForUser(mim.id)).some((n) =>
        n.titleEn.includes("Metformin unconfirmed")
      )
    ).toBe(true);

    await performDoseAction(ma, occ.id, { action: "take" });
    expect(
      (await listNotificationsForUser(mim.id)).some((n) =>
        n.titleEn.includes("Metformin unconfirmed")
      )
    ).toBe(false);

    // 3. Safe self-test notifies ONLY Mim, zero parents!
    const maNotifsBefore = (await listNotificationsForUser(ma.id)).length;
    const selfRes = await sendSafeSelfTestNotification(mim);
    expect(selfRes.notification?.titleEn).toContain("[Self-Test]");
    expect((await listNotificationsForUser(ma.id)).length).toBe(maNotifsBefore);

    // 4. Simultaneous SOS alerts from Ma AND Baba + atomic responder race + handover
    const sosMa = await triggerSosIncident(ma, { isTest: false });
    const sosBaba = await triggerSosIncident(baba, { isTest: false });
    const activeForMim = await listActiveSosForCaregiver(mim.id);
    expect(activeForMim).toHaveLength(2);

    // Sibling 1 (Mim) accepts lead response on Ma's SOS
    const claimed = await coordinateSosIncident(mim, sosMa.incident.id, {
      action: "responder_accepted",
      note: "Calling Ma from London",
    });
    expect(claimed.activeResponderId).toBe(mim.id);
    expect(claimed.status).toBe("active"); // Never auto-resolved!

    // Sibling 2 (Rafi) CANNOT overwrite Mim with responder_accepted -> 409 conflict!
    await expect(
      coordinateSosIncident(rafi, sosMa.incident.id, {
        action: "responder_accepted",
      })
    ).rejects.toThrow(/already leading/i);

    // Mim logs call attempt, Rafi explicitly takes over via handover_accepted -> full history preserved!
    await coordinateSosIncident(mim, sosMa.incident.id, {
      action: "contact_attempt",
      note: "Phone ringing",
    });
    const handedOver = await coordinateSosIncident(rafi, sosMa.incident.id, {
      action: "handover_accepted",
      note: "I am 5 mins away in Dhaka",
    });
    expect(handedOver.activeResponderId).toBe(rafi.id);
    expect(handedOver.coordinationEvents?.map((e) => e.eventType)).toEqual(
      expect.arrayContaining([
        "created",
        "responder_accepted",
        "contact_attempt",
        "handover_accepted",
      ])
    );

    // Baba's simultaneous SOS remains completely active & independent!
    const stillActive = await listActiveSosForCaregiver(mim.id);
    expect(stillActive.find((i) => i.id === sosBaba.incident.id)?.status).toBe(
      "active"
    );
  });
});
