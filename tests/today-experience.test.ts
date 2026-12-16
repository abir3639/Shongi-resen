import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthProfile } from "@/lib/domain/types";
import { getLocalDateInTimezone } from "@/lib/timezone";
import {
  createMedicationSchedule,
  createPoolInvitation,
  getGuardianTodayPayload,
  performDoseAction,
  redeemInvitation,
} from "@/lib/server/care-service";
import { setTestPgExecutor } from "@/lib/server/db";
import {
  completeDailyFunActivity,
  createFamilyMemory,
  deleteFamilyMemory,
  getTodayHubPayload,
  recordGardenRewardEvent,
  saveDailyMoodEntry,
  sendFamilyMoment,
  updateFamilyMemory,
  updateFamilyMoment,
  updateUserTodayPreferences,
} from "@/lib/server/today-service";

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

describe("Today Emotional Experience — Postgres service, privacy & garden rules", () => {
  it("supports bidirectional Family Moments, private-by-default Mood, non-medical Garden growth, audience-scoped Memories and cross-family isolation", async () => {
    const ma = await seedUser({
      email: "today-ma@example.com",
      role: "guardian",
      fullName: "Amina Begum",
      displayName: "Ma",
      relationshipLabel: "Ma",
    });
    const abir = await seedUser({
      email: "today-abir@example.com",
      role: "caregiver",
      fullName: "Abir Rahman",
      displayName: "Abir",
      relationshipLabel: "Son",
    });
    const rina = await seedUser({
      email: "today-rina@example.com",
      role: "caregiver",
      fullName: "Rina Rahman",
      displayName: "Rina",
      relationshipLabel: "Daughter",
    });
    const stranger = await seedUser({
      email: "today-stranger@example.com",
      role: "caregiver",
      fullName: "Outside Person",
      displayName: "Stranger",
      relationshipLabel: "Friend",
    });

    // Connect Ma + Abir + Rina in one Family Pool
    const invAbir = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Rahman Home",
    });
    await redeemInvitation(abir, { token: invAbir.rawToken });

    const invRina = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
    });
    await redeemInvitation(rina, { token: invRina.rawToken });

    // 1. Bidirectional Family Moments + Cross-family rejection
    await expect(
      sendFamilyMoment(stranger, {
        recipientId: ma.id,
        momentType: "love",
      })
    ).rejects.toThrow();

    const hugRes = await sendFamilyMoment(abir, {
      recipientId: ma.id,
      momentType: "hug",
      messageText: "Thinking of you today, Ma!",
    });
    expect(hugRes.moment.senderName).toBe("Abir");
    expect(hugRes.moment.momentType).toBe("hug");

    const maHub1 = await getTodayHubPayload(ma);
    expect(maHub1.unreadMomentsCount).toBe(1);
    expect(maHub1.moments[0].id).toBe(hugRes.moment.id);
    expect(maHub1.garden.heartsCount).toBe(1);

    // Ma reacts & marks read, then sends love back
    await updateFamilyMoment(ma, hugRes.moment.id, {
      markRead: true,
      reactionKey: "heart",
    });
    const loveBackRes = await sendFamilyMoment(ma, {
      recipientId: abir.id,
      momentType: "love",
      replyToMomentId: hugRes.moment.id,
    });
    expect(loveBackRes.moment.recipientId).toBe(abir.id);

    const abirHub = await getTodayHubPayload(abir);
    expect(abirHub.unreadMomentsCount).toBe(1);
    expect(abirHub.moments.some((m) => m.id === loveBackRes.moment.id)).toBe(
      true
    );

    // 2. Daily Mood is PRIVATE by default — neither Abir nor Rina can see it
    await saveDailyMoodEntry(ma, {
      moodLevel: "okay",
      note: "Private quiet morning reflection",
      isShared: false,
      sharedWithUserIds: [],
    });
    const abirAfterPrivateMood = await getTodayHubPayload(abir);
    const rinaAfterPrivateMood = await getTodayHubPayload(rina);
    expect(abirAfterPrivateMood.sharedFamilyMoods.length).toBe(0);
    expect(rinaAfterPrivateMood.sharedFamilyMoods.length).toBe(0);

    // Explicitly share mood ONLY with Abir — Rina must still NOT see it
    await saveDailyMoodEntry(ma, {
      moodLevel: "great",
      note: "Feeling wonderful after tea!",
      isShared: true,
      sharedWithUserIds: [abir.id],
    });
    const abirAfterSharedMood = await getTodayHubPayload(abir);
    const rinaAfterSharedMood = await getTodayHubPayload(rina);
    expect(abirAfterSharedMood.sharedFamilyMoods.length).toBe(1);
    expect(abirAfterSharedMood.sharedFamilyMoods[0].moodLevel).toBe("great");
    expect(rinaAfterSharedMood.sharedFamilyMoods.length).toBe(0);

    // 3. Living Family Garden: deduplication + NEVER rewards medicine consumption
    // Daily mood check-in above already earned today's check-in leaf, so test family_call dedupe too
    const callReward1 = await recordGardenRewardEvent(ma, {
      eventKind: "family_call",
      dedupeKey: `call:${ma.id}:2026-12-16`,
      labelEn: "Called Abir",
      labelBn: "আবিরকে কল করেছেন",
    });
    const callReward2 = await recordGardenRewardEvent(ma, {
      eventKind: "family_call",
      dedupeKey: `call:${ma.id}:2026-12-16`,
      labelEn: "Called Abir",
      labelBn: "আবিরকে কল করেছেন",
    });
    expect(callReward1.rewarded).toBe(true);
    expect(callReward2.rewarded).toBe(false); // same-day deduplication!

    const gardenBeforeMed = (await getTodayHubPayload(ma)).garden;
    await createMedicationSchedule(ma, {
      label: "Napa Extra",
      genericName: "Paracetamol",
      dosage: "1 tablet",
      reminderTime: "08:00",
      instructions: "After breakfast",
    });
    const guardianToday = await getGuardianTodayPayload(ma);
    expect(guardianToday.doses.length).toBeGreaterThan(0);
    await performDoseAction(ma, guardianToday.doses[0].id, {
      action: "take",
      idempotencyKey: "med-garden-check",
    });
    const gardenAfterMed = (await getTodayHubPayload(ma)).garden;
    expect(gardenAfterMed.totalGrowthPoints).toBe(
      gardenBeforeMed.totalGrowthPoints
    );
    expect(gardenAfterMed.leavesCount).toBe(gardenBeforeMed.leavesCount);

    // 4. Daily Fun completion awards 1 garden plant/day and persists
    const fun1 = await completeDailyFunActivity(ma, {
      activityId: "riddle-comb",
      activityKind: "riddle",
      activityTitle: "Bengali Riddle",
    });
    expect(fun1.rewardedPlant).toBe(true);
    const fun2 = await completeDailyFunActivity(ma, {
      activityId: "riddle-umbrella",
      activityKind: "riddle",
      activityTitle: "Bengali Riddle",
    });
    expect(fun2.rewardedPlant).toBe(false); // max 1 plant/day

    // 5. Family Memories: MIME validation, audience scoping, On This Day, reactions & comments
    await expect(
      createFamilyMemory(abir, {
        imageDataUrl: "data:text/html;base64,PHNjcmlwdD48L3NjcmlwdD4=",
        caption: "Invalid",
      })
    ).rejects.toThrow();

    const now = new Date();
    const todayLocal = getLocalDateInTimezone(now, abir.timezone);
    const [yr, mo, dy] = todayLocal.split("-");
    const lastYearToday = `${Number(yr) - 1}-${mo}-${dy}`;

    const familyPhotoRes = await createFamilyMemory(abir, {
      imageDataUrl: TINY_PNG_DATA_URL,
      caption: "Veranda tea together",
      capturedDate: lastYearToday,
      audienceScope: "family",
    });
    expect(familyPhotoRes.memory.isOnThisDay).toBe(true);

    const privatePhotoRes = await createFamilyMemory(ma, {
      imageDataUrl: TINY_PNG_DATA_URL,
      caption: "My private notebook",
      audienceScope: "private",
    });

    const selectedPhotoRes = await createFamilyMemory(ma, {
      imageDataUrl: TINY_PNG_DATA_URL,
      caption: "Only for Rina",
      audienceScope: "selected",
      audienceUserIds: [rina.id],
    });

    await updateFamilyMemory(ma, familyPhotoRes.memory.id, {
      toggleReaction: true,
      commentBody: "Such a lovely afternoon!",
    });

    const abirMemories = (await getTodayHubPayload(abir)).memories;
    const rinaMemories = (await getTodayHubPayload(rina)).memories;
    const strangerMemories = (await getTodayHubPayload(stranger)).memories;

    expect(abirMemories.some((m) => m.id === familyPhotoRes.memory.id)).toBe(
      true
    );
    expect(abirMemories.some((m) => m.id === privatePhotoRes.memory.id)).toBe(
      false
    );
    expect(abirMemories.some((m) => m.id === selectedPhotoRes.memory.id)).toBe(
      false
    );
    expect(rinaMemories.some((m) => m.id === selectedPhotoRes.memory.id)).toBe(
      true
    );
    expect(strangerMemories.length).toBe(0);

    const updatedFamilyPhoto = abirMemories.find(
      (m) => m.id === familyPhotoRes.memory.id
    );
    expect(updatedFamilyPhoto?.reactions.length).toBe(1);
    expect(updatedFamilyPhoto?.comments.length).toBe(1);

    // Non-owner cannot delete Abir's photo
    await expect(
      deleteFamilyMemory(rina, familyPhotoRes.memory.id)
    ).rejects.toThrow();
    await deleteFamilyMemory(abir, familyPhotoRes.memory.id);

    // 6. User preferences persistence
    const prefs = await updateUserTodayPreferences(ma.id, {
      preferredCity: "Dhaka",
      notifyFun: false,
    });
    expect(prefs.preferredCity).toBe("Dhaka");
    expect(prefs.notifyFun).toBe(false);
    expect(prefs.notifyMoments).toBe(true);
  });
});
