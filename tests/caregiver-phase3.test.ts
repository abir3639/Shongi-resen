import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountLocal } from "@/lib/server/auth";
import {
  createPoolInvitation,
  listGrantsForUser,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import {
  computeGoodTimeToCall,
  createCareTask,
  createCoverageRequest,
  createFamilyCoordinationNote,
  listCareTasksForCaregiver,
  listCoverageRequests,
  listFamilyCoordinationNotes,
  performCareTaskAction,
  respondToCoverageRequest,
} from "@/lib/server/caregiver-family-service";
import { upsertCaregiverAvailability } from "@/lib/server/caregiver-profile-service";
import { setTestPgExecutor } from "@/lib/server/db";
import { listNotificationsForUser } from "@/lib/server/push";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";

describe("Phase 3 — Family Circle, Shared Tasks, Local Helper Isolation, Coverage, Family Notes & Good Time to Call", () => {
  const DB_PATH = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-cg-p3-${process.pid}.sqlite`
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

  it("enforces atomic single-winner task acceptance, local_helper strict task/history isolation, expiring travel coverage without widening access, and voluntarily shared call-time overlap", async () => {
    const { profile: ma } = await createAccountLocal({
      email: "p3-ma@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Rahima Khatun",
      displayName: "Ma",
      timezone: "Asia/Dhaka",
    });
    const { profile: mim } = await createAccountLocal({
      email: "p3-mim@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Mim",
      timezone: "Europe/London",
    });
    const { profile: rafi } = await createAccountLocal({
      email: "p3-rafi@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Rafi Ahmed",
      displayName: "Rafi",
      timezone: "Asia/Dhaka",
    });
    const { profile: sadia } = await createAccountLocal({
      email: "p3-sadia@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Sadia Karim",
      displayName: "Sadia",
      timezone: "Asia/Dhaka",
    });
    const { profile: helper } = await createAccountLocal({
      email: "p3-helper@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Kamal Helper",
      displayName: "Kamal",
      timezone: "Asia/Dhaka",
    });

    // Connect Mim, Rafi, Sadia to Ma's Family Pool
    const inv1 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Rahman Dhaka Pool",
    });
    await redeemInvitation(mim, { token: inv1.rawToken });

    const inv2 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(rafi, { token: inv2.rawToken });

    const inv3 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(sadia, { token: inv3.rawToken });

    for (const g of await listGrantsForUser(ma)) {
      await updateGuardianGrant(ma, g.id, {
        status: "approved",
        roleTemplate: g.caregiverId === mim.id ? "primary_caregiver" : "co_caregiver",
        shareMedicines: true,
        shareMeals: true,
        shareEmergency: true,
      });
    }

    // Mim writes a private family coordination note to Rafi BEFORE Kamal joins!
    const preJoinNote = await createFamilyCoordinationNote(mim, {
      guardianId: ma.id,
      recipientIds: [rafi.id],
      bodyText: "Private sibling discussion before helper joined.",
    });
    expect(preJoinNote.recipientNames).toEqual(["Rafi"]);

    // Wait 15ms so Kamal's joined_at timestamp is strictly AFTER preJoinNote
    await new Promise((r) => setTimeout(r, 15));

    // Now Kamal joins as a local_helper
    const inv4 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(helper, { token: inv4.rawToken });
    const helperGrant = (await listGrantsForUser(ma)).find(
      (g) => g.caregiverId === helper.id
    )!;
    await updateGuardianGrant(ma, helperGrant.id, {
      status: "approved",
      roleTemplate: "local_helper",
      shareMedicines: false,
      shareMeals: false,
      shareGames: false,
      shareCheckIns: false,
      shareEmergency: false,
    });

    // 1. Mim creates Thursday's appointment task (open to family) + a helper-assigned grocery task
    const apptTask = await createCareTask(mim, {
      guardianId: ma.id,
      title: "Thursday’s appointment",
      category: "appointment",
      dueAtUtc: "2026-12-24T05:00:00Z",
      dueTimezone: "Asia/Dhaka",
    });
    const helperTask = await createCareTask(mim, {
      guardianId: ma.id,
      title: "Deliver pharmacy prescription",
      category: "medicine_refill",
      ownerId: helper.id,
    });

    // 2. Rafi accepts Thursday's appointment -> Mim sees it & receives notification
    const accepted = await performCareTaskAction(rafi, apptTask.id, {
      action: "accept",
    });
    expect(accepted.status).toBe("accepted");
    expect(accepted.ownerId).toBe(rafi.id);

    const mimNotifs = await listNotificationsForUser(mim.id);
    expect(
      mimNotifs.some((n) => n.titleEn.includes("Rafi accepted Thursday’s appointment"))
    ).toBe(true);

    // 3. Double acceptance by Sadia MUST NOT overwrite Rafi -> 409 conflict!
    await expect(
      performCareTaskAction(sadia, apptTask.id, { action: "accept" })
    ).rejects.toThrow(/already accepted/i);

    // 4. Local helper Kamal sees ONLY tasks assigned to Kamal, CANNOT see apptTask or pre-join notes!
    const helperTasks = await listCareTasksForCaregiver(helper, ma.id);
    expect(helperTasks.map((t) => t.id)).toEqual([helperTask.id]);

    await expect(
      createCareTask(helper, {
        guardianId: ma.id,
        title: "Unauthorized group task",
      })
    ).rejects.toThrow(/Local helpers cannot create/i);

    const helperNotes = await listFamilyCoordinationNotes(helper, ma.id);
    expect(helperNotes).toHaveLength(0);

    // Rafi sees Mim's coordination note, while Sadia (not a recipient!) does not
    expect((await listFamilyCoordinationNotes(rafi, ma.id)).length).toBe(1);
    expect((await listFamilyCoordinationNotes(sadia, ma.id)).length).toBe(0);

    // 5. Planned travel coverage: pending -> accepted -> auto-expired with zero residual access
    const cov = await createCoverageRequest(mim, {
      guardianId: ma.id,
      assigneeId: rafi.id,
      startAtUtc: "2026-12-20T00:00:00Z",
      endAtUtc: "2026-12-22T00:00:00Z",
      note: "Travelling to Edinburgh",
    });
    expect(cov.status).toBe("pending");

    const covAccepted = await respondToCoverageRequest(
      rafi,
      cov.id,
      "accept",
      new Date("2026-12-19T12:00:00Z")
    );
    expect(covAccepted.status).toBe("accepted");

    const afterExpiry = await listCoverageRequests(
      mim,
      new Date("2026-12-23T00:00:00Z")
    );
    expect(afterExpiry.find((c) => c.id === cov.id)?.status).toBe("expired");

    // 6. "Good time to call" strictly from voluntarily shared hours
    const cwOff = await computeGoodTimeToCall(
      mim.id,
      ma.id,
      new Date("2026-12-16T12:00:00Z")
    );
    expect(cwOff.available).toBe(false);

    await upsertCaregiverAvailability(mim, {
      shareCallHours: true,
      callWindowStartHhmm: "11:00",
      callWindowEndHhmm: "14:00",
    });
    const cwOn = await computeGoodTimeToCall(
      mim.id,
      ma.id,
      new Date("2026-12-16T12:00:00Z")
    );
    expect(cwOn.available).toBe(true);
    expect(cwOn.overlapCaregiverLabel).toContain("Europe/London");
    expect(cwOn.overlapParentLabel).toContain("Asia/Dhaka");
  });
});
