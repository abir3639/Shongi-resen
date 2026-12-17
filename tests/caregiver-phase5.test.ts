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
  buildExpensesCsv,
  createFamilyCelebration,
  createFamilyExpense,
  listFamilyExpenses,
  sendThinkingOfYouMessage,
  updateContributionReimbursement,
  updateFamilyCelebration,
} from "@/lib/server/caregiver-expenses-service";
import { setTestPgExecutor } from "@/lib/server/db";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";
import {
  createFamilyMemory,
  getTodayHubPayload,
} from "@/lib/server/today-service";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("Phase 5 — Thinking of You, Private Stories, Cancelled Greetings & Exact Minor-Unit Family Expense Ledger", () => {
  const DB_PATH = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-cg-p5-${process.pid}.sqlite`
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
        // ignore
      }
    }
  });

  it("keeps private stories private, prevents sending cancelled greetings, deduplicates Thinking of You retries, isolates financial permission, and avoids double-counting reimbursements or linked purchases", async () => {
    const { profile: ma } = await createAccountLocal({
      email: "p5-ma@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Rahima Khatun",
      displayName: "Ma",
      timezone: "Asia/Dhaka",
    });
    const { profile: mim } = await createAccountLocal({
      email: "p5-mim@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Mim",
      timezone: "Europe/London",
    });
    const { profile: medOnlySibling } = await createAccountLocal({
      email: "p5-medonly@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Rafi Med Only",
      displayName: "Rafi",
      timezone: "Asia/Dhaka",
    });

    const inv1 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Dhaka Family",
    });
    await redeemInvitation(mim, { token: inv1.rawToken });

    const inv2 = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(medOnlySibling, { token: inv2.rawToken });

    const grants = await listGrantsForUser(ma);
    const mimGrant = grants.find((g) => g.caregiverId === mim.id)!;
    const rafiGrant = grants.find((g) => g.caregiverId === medOnlySibling.id)!;

    // Mim has financial approval; Rafi has medical approval ONLY (shareFinancial = false)
    await updateGuardianGrant(ma, mimGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: true,
      shareFinancial: true,
    });
    await updateGuardianGrant(ma, rafiGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: true,
      shareFinancial: false,
    });

    // 1. Private story / memory stays strictly private to Ma!
    await createFamilyMemory(ma, {
      imageDataUrl: TINY_PNG,
      caption: "Private personal reflection only for Ma",
      audienceScope: "private",
    });
    const mimHub = await getTodayHubPayload(mim);
    expect(
      mimHub.memories.some((m) =>
        m.caption.includes("Private personal reflection")
      )
    ).toBe(false);

    // 2. "Thinking of you" idempotent retry never duplicates!
    const first = await sendThinkingOfYouMessage(mim, {
      guardianId: ma.id,
      noteBn: "আজ বিকেলে কল করব মা",
      idempotencyKey: "toy-retry-key-1",
    });
    expect(first.deduplicated).toBe(false);
    const second = await sendThinkingOfYouMessage(mim, {
      guardianId: ma.id,
      noteBn: "আজ বিকেলে কল করব মা",
      idempotencyKey: "toy-retry-key-1",
    });
    expect(second.deduplicated).toBe(true);
    expect(second.id).toBe(first.id);

    // 3. Cancelled scheduled greeting MUST NOT be sent!
    const eid = await createFamilyCelebration(mim, {
      guardianId: ma.id,
      kind: "eid",
      title: "Eid Mubarak Ma",
      localDate: "2027-03-20",
      messageText: "Eid Mubarak from London!",
    });
    const cancelled = await updateFamilyCelebration(mim, eid.id, {
      action: "cancel",
    });
    expect(cancelled.status).toBe("cancelled");
    await expect(
      updateFamilyCelebration(mim, eid.id, { action: "dispatch_now" })
    ).rejects.toThrow(/Cancelled greetings cannot be sent/i);

    // 4. Financial permission is independent of medical permission!
    await expect(listFamilyExpenses(medOnlySibling, ma.id)).rejects.toThrow(
      /Financial/i
    );

    // 5. Shared purchase with 2 contributors + reimbursement appears ONCE in totals,
    //    duplicate linkedPurchaseRef deduplicates, and GBP stays separate from BDT!
    const medExp = await createFamilyExpense(mim, {
      guardianId: ma.id,
      title: "December Pharmacy Refill",
      category: "medicine",
      expenseDate: "2026-12-15",
      currency: "BDT",
      amountMinor: 125050, // ৳1,250.50 exact paisa!
      payerName: "Rafi",
      linkedPurchaseRef: "refill-order-99",
      contributions: [
        { contributorName: "Mim", shareMinor: 62525, reimbursementStatus: "pending" },
        { contributorName: "Rafi", shareMinor: 62525, reimbursementStatus: "reimbursed" },
      ],
    });
    // Re-submitting same linked purchase ref returns existing entry without doubling totals!
    const dupLinked = await createFamilyExpense(mim, {
      guardianId: ma.id,
      title: "December Pharmacy Refill",
      category: "medicine",
      expenseDate: "2026-12-15",
      currency: "BDT",
      amountMinor: 125050,
      linkedPurchaseRef: "refill-order-99",
    });
    expect(dupLinked.id).toBe(medExp.id);

    // Mark Mim's contribution reimbursed -> MUST NOT increase expense total!
    const mimContrib = medExp.contributions.find(
      (c) => c.contributorName === "Mim"
    )!;
    await updateContributionReimbursement(mim, mimContrib.id, "reimbursed");

    // Add a GBP expense without explicit FX rate -> stays separate from BDT!
    await createFamilyExpense(mim, {
      guardianId: ma.id,
      title: "Blood pressure monitor cuff",
      category: "diagnostics",
      expenseDate: "2026-12-16",
      currency: "GBP",
      amountMinor: 3500, // £35.00
      payerName: "Mim",
    });

    const ledger = await listFamilyExpenses(mim, ma.id);
    expect(ledger.expenses).toHaveLength(2);
    const bdt = ledger.currencyTotals.find((c) => c.currency === "BDT")!;
    const gbp = ledger.currencyTotals.find((c) => c.currency === "GBP")!;
    expect(bdt.totalMinor).toBe(125050); // Single purchase counted ONCE, reimbursements NOT added!
    expect(bdt.pendingReimbursementsMinor).toBe(0);
    expect(gbp.totalMinor).toBe(3500);
    expect(gbp.convertedBdtMinor).toBeNull(); // Kept separate with no implicit FX guessing!

    // CSV export
    const csv = buildExpensesCsv(ledger.expenses);
    expect(csv).toContain("December Pharmacy Refill");
    expect(csv).toContain("1250.50");
    expect(csv).toContain("GBP");
  });
});
