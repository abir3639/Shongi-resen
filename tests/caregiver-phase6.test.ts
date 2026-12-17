import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildSafeWhatsAppShareUrl,
  formatOptInBengaliCalendarLabel,
} from "@/lib/bengali-calendar";
import {
  clearCaregiverAccountOfflineData,
  enqueueCaregiverOfflineAction,
  readAccountOfflineQueue,
  replayCaregiverOfflineQueue,
} from "@/lib/caregiver-offline-queue";
import { createAccountLocal } from "@/lib/server/auth";
import {
  createMedicationSchedule,
  createPoolInvitation,
  ensureDoseOccurrencesForDate,
  listGrantsForUser,
  logMealEntry,
  performDoseAction,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import { createCareTask } from "@/lib/server/caregiver-family-service";
import { answerCaregiverInsightsQuery } from "@/lib/server/caregiver-insights-service";
import { setTestPgExecutor } from "@/lib/server/db";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";
import { getLocalDateInTimezone } from "@/lib/timezone";

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
    removeItem(k: string) {
      map.delete(k);
    },
  };
}

describe("Phase 6 — Deterministic Briefing, Permission-Invalidated Insights, Banglish, Offline Queue & Bengali Calendar", () => {
  const DB_PATH = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-cg-p6-${process.pid}.sqlite`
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

  it("matches exact counts, handles disabled AI, invalidates cache on mid-session permission revocation, understands Banglish & asks clarification when ambiguous", async () => {
    const { profile: ma } = await createAccountLocal({
      email: "p6-ma@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Rahima Khatun",
      displayName: "Ma",
      relationshipLabel: "Mother",
      timezone: "Asia/Dhaka",
    });
    const { profile: baba } = await createAccountLocal({
      email: "p6-baba@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Kamrul Islam",
      displayName: "Baba",
      relationshipLabel: "Father",
      timezone: "Asia/Dhaka",
    });
    const { profile: mim } = await createAccountLocal({
      email: "p6-mim@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Mim",
      timezone: "Europe/London",
    });

    const invMa = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Dhaka Home",
    });
    await redeemInvitation(mim, { token: invMa.rawToken });

    const invBaba = await createPoolInvitation(baba, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Sylhet Home",
    });
    await redeemInvitation(mim, { token: invBaba.rawToken });

    const maGrant = (await listGrantsForUser(ma)).find(
      (g) => g.caregiverId === mim.id
    )!;
    const babaGrant = (await listGrantsForUser(baba)).find(
      (g) => g.caregiverId === mim.id
    )!;

    await updateGuardianGrant(ma, maGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: true,
      shareCheckIns: true,
      shareEmergency: true,
    });
    await updateGuardianGrant(baba, babaGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: false,
      shareEmergency: true,
    });

    // Seed exact fixture counts for Ma: 1 confirmed dose + 2 meals
    await createMedicationSchedule(ma, {
      label: "Losartan",
      dosage: "50mg",
      reminderTime: "08:00",
    });
    const todayDhaka = getLocalDateInTimezone(new Date(), "Asia/Dhaka");
    const occs = await ensureDoseOccurrencesForDate(
      ma.id,
      "Asia/Dhaka",
      todayDhaka
    );
    await performDoseAction(ma, occs[0].id, { action: "take" });
    await logMealEntry(ma, { mealSlot: "breakfast", adequacy: "full" });
    await logMealEntry(ma, { mealSlot: "lunch", adequacy: "light" });

    // Seed appointment task for Baba
    await createCareTask(mim, {
      guardianId: baba.id,
      title: "Take Abbu to eye doctor",
      category: "appointment",
      ownerId: mim.id,
    });

    // 1. Ambiguous query across 2 parents asks for clarification (never mixes parents!)
    const ambiguous = await answerCaregiverInsightsQuery(mim, {
      query: "What changed since yesterday?",
      disableExternalAi: true,
    });
    expect(ambiguous.status).toBe("clarification_needed");
    expect(ambiguous.clarificationOptions).toHaveLength(2);

    // 2. Banglish query targeting Abbu doctor
    const abbuBanglish = await answerCaregiverInsightsQuery(mim, {
      query: "Abbu ke doctor e ke niye jacche?",
      disableExternalAi: true,
    });
    expect(abbuBanglish.status).toBe("answered");
    expect(abbuBanglish.selectedParentId).toBe(baba.id);
    expect(abbuBanglish.answerEn).toContain("Take Abbu to eye doctor");

    // 3. Exact fixture counts for Ma + AI disabled honest limitation notice
    const maBriefing = await answerCaregiverInsightsQuery(mim, {
      guardianId: ma.id,
      query: "Ammu khabar record kemon chilo?",
      disableExternalAi: true,
    });
    expect(maBriefing.deterministicCounts.dosesConfirmedToday).toBe(1);
    expect(maBriefing.deterministicCounts.dosesScheduledToday).toBe(1);
    expect(maBriefing.deterministicCounts.mealsLoggedToday).toBe(2);
    expect(maBriefing.deterministicCounts.mealsLogged7d).toBe(2);
    expect(maBriefing.usedAiModel).toBe(false);
    expect(maBriefing.limitationNoticeEn).toContain("deterministic");

    // 4. Mid-session permission revocation immediately invalidates cached meal insight!
    await new Promise((r) => setTimeout(r, 15));
    await updateGuardianGrant(ma, maGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: false, // REVOKED mid-session!
      shareCheckIns: true,
      shareEmergency: true,
    });
    const afterRevoke = await answerCaregiverInsightsQuery(mim, {
      guardianId: ma.id,
      query: "Ammu khabar record kemon chilo?",
      disableExternalAi: true,
    });
    expect(afterRevoke.deterministicCounts.mealsLoggedToday).toBeNull();
    expect(afterRevoke.deterministicCounts.mealsLogged7d).toBeNull();
    expect(afterRevoke.answerEn).toContain("not shared");
    expect(afterRevoke.omittedNotes).toContain("Meals (not shared)");
  });

  it("handles offline queue retry after 2 failures, isolates accounts on same device, clears on sign-out, and formats Bengali calendar labels", async () => {
    const store = makeMemoryStorage();

    enqueueCaregiverOfflineAction(
      "user-A",
      {
        idempotencyKey: "k-1",
        kind: "thinking_of_you",
        endpoint: "/api/caregiver/thinking-of-you",
        method: "POST",
        body: { guardianId: "ma-1" },
        label: "Warm note",
      },
      store
    );
    // Duplicate idempotencyKey ignored
    enqueueCaregiverOfflineAction(
      "user-A",
      {
        idempotencyKey: "k-1",
        kind: "thinking_of_you",
        endpoint: "/api/caregiver/thinking-of-you",
        method: "POST",
        body: { guardianId: "ma-1" },
        label: "Warm note",
      },
      store
    );
    expect(readAccountOfflineQueue("user-A", store)).toHaveLength(1);
    // Account B on same device sees ZERO items from Account A!
    expect(readAccountOfflineQueue("user-B", store)).toHaveLength(0);

    // Fails twice (network error / 503), succeeds on 3rd reconnect!
    let calls = 0;
    const flakyFetch = (async () => {
      calls++;
      if (calls === 1) throw new Error("Offline");
      if (calls === 2) return new Response(null, { status: 503 });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const r1 = await replayCaregiverOfflineQueue({
      activeAuthenticatedUserId: "user-A",
      fetchFn: flakyFetch,
      storage: store,
    });
    expect(r1.replayed).toBe(0);
    expect(r1.remaining).toHaveLength(1);

    const r2 = await replayCaregiverOfflineQueue({
      activeAuthenticatedUserId: "user-A",
      fetchFn: flakyFetch,
      storage: store,
    });
    expect(r2.replayed).toBe(0);
    expect(r2.remaining[0].attempts).toBe(2);

    const r3 = await replayCaregiverOfflineQueue({
      activeAuthenticatedUserId: "user-A",
      fetchFn: flakyFetch,
      storage: store,
    });
    expect(r3.replayed).toBe(1);
    expect(r3.remaining).toHaveLength(0);

    // Enqueue another item & verify clear on sign-out wipes it
    enqueueCaregiverOfflineAction(
      "user-A",
      {
        idempotencyKey: "k-2",
        kind: "notification_read",
        endpoint: "/api/notifications/n1/read",
        method: "POST",
        body: {},
        label: "Mark read",
      },
      store
    );
    clearCaregiverAccountOfflineData("user-A", store);
    expect(readAccountOfflineQueue("user-A", store)).toHaveLength(0);

    // Opt-in Bengali calendar & safe WhatsApp share URL
    const bnCal = formatOptInBengaliCalendarLabel("2026-12-16", "bn");
    expect(bnCal).toContain("পৌষ");
    expect(bnCal).toContain("বঙ্গাব্দ");
    expect(buildSafeWhatsAppShareUrl("Hello Ma")).toContain("https://wa.me/?text=");
  });
});
