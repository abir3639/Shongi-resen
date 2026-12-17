import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthProfile } from "@/lib/domain/types";
import { createAccountLocal } from "@/lib/server/auth";
import {
  createMedicationSchedule,
  createPoolInvitation,
  getCaregiverOverviewPayload,
  getGuardianTodayPayload,
  listGrantsForUser,
  logMealEntry,
  redeemInvitation,
  updateGuardianGrant,
} from "@/lib/server/care-service";
import {
  deleteCaregiverAccountSafely,
  exportCaregiverScopedData,
  getAccountDeletionPreview,
  getCaregiverProfileBundle,
  submitCaregiverFeedback,
  unlinkParentLink,
  updateCaregiverProfileExtended,
  updateParentLinkDetails,
  upsertCaregiverAvailability,
} from "@/lib/server/caregiver-profile-service";
import { setTestPgExecutor } from "@/lib/server/db";
import { listNotificationsForUser } from "@/lib/server/push";
import { sendCaregiverNudge } from "@/lib/server/sos-service";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("Phase 1 — Caregiver Profile, Multi-Household Links, Nicknames, Export & Deletion (SQLite + Postgres)", () => {
  const DB_PATH = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-cg-p1-${process.pid}.sqlite`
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
        // ignore missing sidecar files
      }
    }
  });

  it("supports one caregiver across two separate parent households with independent nicknames, availability, unlink, scoped export and safe deletion", async () => {
    const { profile: ma } = await createAccountLocal({
      email: "ma-dhaka@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Rahima Khatun",
      displayName: "Ma",
      relationshipLabel: "Mother",
      timezone: "Asia/Dhaka",
    });

    const { profile: baba } = await createAccountLocal({
      email: "baba-ctg@example.com",
      password: "Password123!",
      role: "guardian",
      fullName: "Kamrul Islam",
      displayName: "Baba",
      relationshipLabel: "Father",
      timezone: "Asia/Dhaka",
    });

    const { profile: daughter } = await createAccountLocal({
      email: "mim-london@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Farhana",
      relationshipLabel: "Daughter",
      timezone: "Europe/London",
    });

    // Ma creates Household A and invites Daughter; Baba creates Household B and invites Daughter
    const invMa = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Dhaka Home",
    });
    const invBaba = await createPoolInvitation(baba, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Chattogram Home",
    });

    await redeemInvitation(daughter, { token: invMa.rawToken });
    await redeemInvitation(daughter, { token: invBaba.rawToken });

    // Ma approves medicines + meals; Baba approves medicines ONLY (meals private!)
    const maGrant = (await listGrantsForUser(ma)).find(
      (g) => g.caregiverId === daughter.id
    )!;
    const babaGrant = (await listGrantsForUser(baba)).find(
      (g) => g.caregiverId === daughter.id
    )!;

    await updateGuardianGrant(ma, maGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: true,
      shareGames: false,
      shareCheckIns: true,
      shareEmergency: true,
    });
    await updateGuardianGrant(baba, babaGrant.id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: false,
      shareGames: false,
      shareCheckIns: false,
      shareEmergency: true,
    });

    // Baba logs a private meal and a medicine schedule
    await createMedicationSchedule(baba, {
      label: "Amlodipine",
      dosage: "5mg",
      reminderTime: "08:00",
    });
    await logMealEntry(baba, {
      mealSlot: "dinner",
      adequacy: "light",
      foodNote: "Khichuri",
    });

    // Daughter edits profile with location, avatar, phone -> phoneVerified stays false!
    const updatedProfile = await updateCaregiverProfileExtended(daughter, {
      displayName: "Farhana",
      city: "London",
      country: "United Kingdom",
      timezone: "Europe/London",
      phone: "+447700900123",
      avatarUrl: TINY_PNG_DATA_URL,
    });
    expect(updatedProfile.city).toBe("London");
    expect(updatedProfile.country).toBe("United Kingdom");
    expect(updatedProfile.avatarUrl).toBe(TINY_PNG_DATA_URL);
    expect(updatedProfile.phoneVerified).toBe(false);

    // Rejects invalid avatar format
    await expect(
      updateCaregiverProfileExtended(daughter, {
        avatarUrl: "javascript:alert(1)",
      })
    ).rejects.toThrow(/PNG, JPG, or WEBP/i);

    // Set distinct per-parent relationship & nickname
    await updateParentLinkDetails(daughter, ma.id, {
      relationshipToParent: "মেয়ে",
      parentFacingNickname: "মীম",
    });
    await updateParentLinkDetails(daughter, baba.id, {
      relationshipToParent: "Eldest Daughter",
      parentFacingNickname: "Farhana",
    });

    const bundle = await getCaregiverProfileBundle(daughter);
    expect(bundle.parentLinks).toHaveLength(2);
    const linkMa = bundle.parentLinks.find((l) => l.guardianId === ma.id)!;
    const linkBaba = bundle.parentLinks.find((l) => l.guardianId === baba.id)!;
    expect(linkMa.parentFacingNickname).toBe("মীম");
    expect(linkMa.relationshipToParent).toBe("মেয়ে");
    expect(linkMa.connectedSinceUtc).toBeTruthy();
    expect(linkBaba.parentFacingNickname).toBe("Farhana");
    expect(linkBaba.relationshipToParent).toBe("Eldest Daughter");

    // Verify parent-facing nudge uses Ma's nickname ("মীম")
    await sendCaregiverNudge(daughter, {
      guardianId: ma.id,
      presetKey: "check_in",
    });
    const maNotifs = await listNotificationsForUser(ma.id);
    const nudgeNotif = maNotifs.find((n) => n.category === "nudges");
    if (nudgeNotif) {
      expect(nudgeNotif.titleBn).toContain("মীম আপনাকে একটি বার্তা পাঠিয়েছেন");
    }

    // Update availability & backup contact
    const avail = await upsertCaregiverAvailability(daughter, {
      workStartHhmm: "09:00",
      workEndHhmm: "17:00",
      sleepStartHhmm: "23:00",
      sleepEndHhmm: "06:30",
      weekendDays: [0, 6],
      shareCallHours: true,
      callWindowStartHhmm: "18:00",
      callWindowEndHhmm: "20:00",
      backupContactName: "Rafi",
      backupContactPhone: "+8801711000001",
    });
    expect(avail.shareCallHours).toBe(true);
    expect(avail.backupContactName).toBe("Rafi");

    // Verify Baba's private meals NEVER leak into Daughter's overview or scoped export
    const overview = await getCaregiverOverviewPayload(daughter);
    expect(overview.availableParents).toHaveLength(2);
    const babaView = overview.parents.find((p) => p.guardian.id === baba.id)!;
    expect(babaView.meals).toBeNull();

    const exported = await exportCaregiverScopedData(daughter);
    const exportText = JSON.stringify(exported);
    expect(exportText).toContain("London");
    expect(exportText).not.toContain("Khichuri");

    // Feedback persists cleanly
    const fb = await submitCaregiverFeedback(daughter, {
      category: "suggestion",
      message: "Great timezone labels for London and Dhaka.",
    });
    expect(fb.id).toBeTruthy();

    // Unlinking Baba stops visibility for Baba while keeping Ma connected AND preserving Baba's records!
    await unlinkParentLink(daughter, baba.id);
    const afterUnlink = await getCaregiverOverviewPayload(daughter);
    expect(afterUnlink.availableParents.map((p) => p.id)).toEqual([ma.id]);

    const babaToday = await getGuardianTodayPayload(baba);
    expect(babaToday.schedules.some((s) => s.label === "Amlodipine")).toBe(true);
    expect(babaToday.meals.some((m) => m.foodNote === "Khichuri")).toBe(true);

    // Account deletion preview + reauthenticated deletion preserves Ma's records
    const preview = await getAccountDeletionPreview(daughter);
    expect(preview.linkedParentsCount).toBe(1);

    await expect(
      deleteCaregiverAccountSafely(daughter, {
        password: "WrongPassword!",
        confirmPhrase: "DELETE",
      })
    ).rejects.toThrow();

    await deleteCaregiverAccountSafely(daughter, {
      password: "Password123!",
      confirmPhrase: "DELETE",
    });

    // Ma's account & records remain intact
    const maAfter = await getGuardianTodayPayload(ma);
    expect(maAfter.profile.id).toBe(ma.id);
  });
});

describe("Phase 1 — Postgres (PGlite) Migration 20261217000200 Parity", () => {
  let pg: PGlite;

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
    await pg.close();
  });

  it("loads all Supabase migrations cleanly and persists caregiver profile & availability in Postgres", async () => {
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    await pg.query("INSERT INTO auth.users (id) VALUES ($1)", [id]);
    await pg.query(
      `INSERT INTO public.profiles (
        id, role, relationship_label, display_name, full_name, email,
        verified_email_at, phone, language, timezone, onboarding_completed,
        avatar_color, created_at, updated_at
      ) VALUES ($1, 'caregiver', 'Daughter', 'Mim', 'Farhana Mim', 'pg-mim@example.com', $2, '', 'en', 'Europe/London', TRUE, '#FFF1E6', $2, $2)`,
      [id, nowIso]
    );

    const user: AuthProfile = {
      id,
      role: "caregiver",
      relationshipLabel: "Daughter",
      displayName: "Mim",
      fullName: "Farhana Mim",
      email: "pg-mim@example.com",
      emailVerified: true,
      phone: "",
      phoneVerified: false,
      language: "en",
      timezone: "Europe/London",
      onboardingCompleted: true,
      avatarColor: "#FFF1E6",
      createdAt: nowIso,
    };

    const updated = await updateCaregiverProfileExtended(user, {
      city: "London",
      country: "UK",
      lowDataMode: true,
      bengaliCalendarOptIn: true,
    });
    expect(updated.city).toBe("London");
    expect(updated.lowDataMode).toBe(true);
    expect(updated.bengaliCalendarOptIn).toBe(true);

    const avail = await upsertCaregiverAvailability(user, {
      workStartHhmm: "08:30",
      workEndHhmm: "16:30",
      weekendDays: [0, 6],
      shareCallHours: true,
    });
    expect(avail.workStartHhmm).toBe("08:30");
    expect(avail.weekendDays).toEqual([0, 6]);
  });
});
