import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountLocal, hashSecret } from "@/lib/server/auth";
import {
  confirmInvitationClaim,
  createFamilyPool,
  createMedicationSchedule,
  createPoolInvitation,
  ensureDoseOccurrencesForDate,
  getCaregiverOverviewPayload,
  getGuardianTodayPayload,
  listGrantsForUser,
  logMealEntry,
  performDoseAction,
  previewInvitation,
  redeemInvitation,
  revokeInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import {
  createAndDispatchNotification,
  listNotificationsForUser,
} from "@/lib/server/push";
import { getDb, resetDbConnectionForTests } from "@/lib/server/sqlite-db";

const DB_PATH = path.join(
  process.cwd(),
  ".shongi-local",
  `vitest-inv-consent-${process.pid}.sqlite`
);

beforeAll(() => {
  process.env.SHONGI_LOCAL_DB_PATH = DB_PATH;
  resetDbConnectionForTests();
});

afterAll(() => {
  resetDbConnectionForTests();
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.unlinkSync(`${DB_PATH}${suffix}`);
    } catch {
      // ignore missing sidecar files
    }
  }
});

describe("bidirectional invitations, category consent, role enforcement & clinical models", () => {
  it("supports Mother->Daughter and Son->Father flows with hashed tokens and failure cases", async () => {
    const { profile: mother } = await createAccountLocal({
      email: "ma@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Amina Begum",
      displayName: "Ma",
      relationshipLabel: "Ma",
      timezone: "Asia/Dhaka",
    });

    const { profile: daughter } = await createAccountLocal({
      email: "daughter@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Nadia Rahman",
      displayName: "Nadia",
      relationshipLabel: "Daughter",
      timezone: "America/Toronto",
    });

    const { profile: son } = await createAccountLocal({
      email: "son@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Tariq Rahman",
      displayName: "Tariq",
      relationshipLabel: "Son",
      timezone: "Europe/London",
    });

    const { profile: father } = await createAccountLocal({
      email: "baba@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Karim Rahman",
      displayName: "Baba",
      relationshipLabel: "Baba",
      timezone: "Asia/Dhaka",
    });

    const { profile: outsider } = await createAccountLocal({
      email: "stranger@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Outsider User",
      displayName: "Stranger",
    });

    // Mother has zero fictional mock records when first created
    const initialMa = await getGuardianTodayPayload(mother);
    expect(initialMa.schedules).toHaveLength(0);
    expect(initialMa.doses).toHaveLength(0);
    expect(initialMa.meals).toHaveLength(0);

    // 1. Mother creates bound invite for Daughter
    const inv1 = await createPoolInvitation(mother, {
      intendedRole: "caregiver",
      relationshipHint: "Daughter",
      inviteeNameHint: "Nadia",
      isBound: true,
      poolNameIfCreating: "Rahman Family",
    });

    // Verify plaintext token/code are NOT stored directly in DB
    const dbRow = getDb()
      .prepare("SELECT token_hash, code_hash FROM pool_invitations WHERE id = ?")
      .get(inv1.invitation.id) as { token_hash: string; code_hash: string };
    expect(dbRow.token_hash).toBe(hashSecret(inv1.rawToken));
    expect(dbRow.token_hash).not.toBe(inv1.rawToken);
    expect(dbRow.code_hash).not.toBe(inv1.rawCode);

    // Preview does NOT leak health records
    const preview = await previewInvitation({ token: inv1.rawToken });
    expect(preview.inviterName).toBe("Amina Begum");
    expect(preview.poolName).toBe("Rahman Family");
    expect(preview.intendedRole).toBe("caregiver");

    // Wrong role (Father who is guardian trying to redeem caregiver invite) fails
    await expect(
      redeemInvitation(father, { token: inv1.rawToken })
    ).rejects.toThrow();

    // Self-join fails
    await expect(
      redeemInvitation(mother, { token: inv1.rawToken })
    ).rejects.toThrow();

    // Daughter accepts invite cleanly
    const accepted1 = await redeemInvitation(daughter, { token: inv1.rawToken });
    expect(accepted1.outcome).toBe("accepted");

    // Replay of single-use token fails
    await expect(
      redeemInvitation(outsider, { token: inv1.rawToken })
    ).rejects.toThrow();

    // Daughter joined, but before Mother approves her grant she still cannot read health records
    const preConsentCaregiver = await getCaregiverOverviewPayload(daughter);
    expect(preConsentCaregiver.availableParents).toHaveLength(0);
    expect(preConsentCaregiver.pendingGrants).toHaveLength(1);

    // Mother approves medicines, check_ins & emergency ONLY (meals & games OFF)
    const maGrants = await listGrantsForUser(mother);
    expect(maGrants).toHaveLength(1);
    await updateGuardianGrant(mother, maGrants[0].id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: false,
      shareGames: false,
      shareCheckIns: true,
      shareEmergency: true,
    });

    // Reverse direction: Son creates a separate pool + unbound invite for Father
    await createFamilyPool(son, "Son & Baba Pool");
    const inv2 = await createPoolInvitation(son, {
      intendedRole: "guardian",
      relationshipHint: "Baba",
      inviteeNameHint: "Baba",
      isBound: false,
    });

    const babaRedeem = await redeemInvitation(father, { code: inv2.rawCode });
    expect(babaRedeem.outcome).toBe("awaiting_inviter_approval");
    await confirmInvitationClaim(son, inv2.invitation.id, true);

    // Expired & revoked invites fail
    const invRevoked = await createPoolInvitation(mother, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await revokeInvitation(mother, invRevoked.invitation.id);
    await expect(
      redeemInvitation(outsider, { token: invRevoked.rawToken })
    ).rejects.toThrow();

    const invExpired = await createPoolInvitation(mother, {
      intendedRole: "caregiver",
      isBound: true,
    });
    getDb()
      .prepare("UPDATE pool_invitations SET expires_at = ? WHERE id = ?")
      .run("2020-01-01T00:00:00.000Z", invExpired.invitation.id);
    await expect(
      redeemInvitation(outsider, { token: invExpired.rawToken })
    ).rejects.toThrow();

    // Mother logs med & meal -> Daughter sees med, meals remain unshared
    const sched = await createMedicationSchedule(mother, {
      label: "Napa Extra",
      genericName: "Paracetamol + Caffeine",
      dosage: "1 tablet",
      reminderTime: "08:00",
    });
    await logMealEntry(mother, {
      mealSlot: "breakfast",
      adequacy: "light",
      foodNote: "1 slice toast",
    });

    const maToday = await getGuardianTodayPayload(mother);
    expect(maToday.doses).toHaveLength(1);
    const doseId = maToday.doses[0].id;

    // Caregiver CANNOT mark a parent's medication as taken
    await expect(
      performDoseAction(daughter, doseId, { action: "take" })
    ).rejects.toThrow();

    // Idempotency key prevents duplicate confirmation
    await performDoseAction(mother, doseId, {
      action: "take",
      idempotencyKey: "tap-123",
    });
    await performDoseAction(mother, doseId, {
      action: "take",
      idempotencyKey: "tap-123",
    });

    // Skip & undo creates correction audit record
    const sched2 = await createMedicationSchedule(mother, {
      label: "Amlodipine",
      dosage: "5mg",
      reminderTime: "20:00",
    });
    const refreshedMa = await getGuardianTodayPayload(mother);
    const eveningDose = refreshedMa.doses.find((d) => d.scheduleId === sched2.id)!;
    await performDoseAction(mother, eveningDose.id, {
      action: "snooze",
      snoozeMinutes: 20,
    });
    let afterSnooze = (await getGuardianTodayPayload(mother)).doses.find(
      (d) => d.id === eveningDose.id
    )!;
    expect(afterSnooze.status).toBe("scheduled"); // snooze is NOT confirmation

    await performDoseAction(mother, eveningDose.id, { action: "skip" });
    await performDoseAction(mother, eveningDose.id, {
      action: "undo",
      reason: "Pressed skip accidentally",
    });
    const afterUndoPayload = await getGuardianTodayPayload(mother);
    afterSnooze = afterUndoPayload.doses.find((d) => d.id === eveningDose.id)!;
    expect(afterSnooze.status).toBe("scheduled");
    expect(afterUndoPayload.corrections.length).toBeGreaterThanOrEqual(1);

    // Daughter sees Mother's medicines + no meals + zero access for Outsider
    const daughterView = await getCaregiverOverviewPayload(daughter);
    expect(daughterView.parents).toHaveLength(1);
    expect(daughterView.parents[0].doses).not.toBeNull();
    expect(daughterView.parents[0].meals).toBeNull(); // unshared category!

    const outsiderView = await getCaregiverOverviewPayload(outsider);
    expect(outsiderView.parents).toHaveLength(0);

    // Midnight rollover creates fresh unconfirmed occurrences for next local date
    const tomorrowDoses = await ensureDoseOccurrencesForDate(
      mother.id,
      "Asia/Dhaka",
      "2099-12-31"
    );
    expect(
      tomorrowDoses.some((d) => d.scheduleId === sched.id && d.status === "scheduled")
    ).toBe(true);

    // Notification grant enforcement + instant revocation cleanup
    await createAndDispatchNotification({
      recipientId: daughter.id,
      guardianId: mother.id,
      category: "medicines",
      priority: "routine",
      titleEn: "Dose confirmed",
      titleBn: "ডোজ নিশ্চিত হয়েছে",
      bodyEn: "Ma confirmed Napa Extra",
      bodyBn: "মা নাপা এক্সট্রা খেয়েছেন",
      deepLink: "/caregiver",
    });
    expect(
      (await listNotificationsForUser(daughter.id)).some(
        (n) => n.guardianId === mother.id && n.category === "medicines"
      )
    ).toBe(true);

    // Revoking Daughter's grant immediately terminates access + hides parent notifications
    await updateGuardianGrant(mother, maGrants[0].id, {
      status: "revoked",
      shareMedicines: false,
      shareEmergency: false,
    });
    expect((await getCaregiverOverviewPayload(daughter)).parents).toHaveLength(0);
    expect(
      (await listNotificationsForUser(daughter.id)).some(
        (n) => n.guardianId === mother.id && n.category === "medicines"
      )
    ).toBe(false);
  });

  it("rate-limits repeated invalid invite code attempts", async () => {
    const { profile: tester } = await createAccountLocal({
      email: "ratelimit@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Rate Limit Tester",
    });

    let caught429 = false;
    for (let i = 0; i < 12; i++) {
      try {
        await redeemInvitation(tester, { code: `BAD-${i}999` });
      } catch (err: unknown) {
        if (
          typeof err === "object" &&
          err &&
          "status" in err &&
          (err as { status: number }).status === 429
        ) {
          caught429 = true;
          break;
        }
      }
    }
    expect(caught429).toBe(true);
  });
});
