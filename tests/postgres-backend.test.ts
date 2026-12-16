import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthProfile } from "@/lib/domain/types";
import { updateProfileLocal } from "@/lib/server/auth";
import {
  createMedicationSchedule,
  createPoolInvitation,
  getCaregiverOverviewPayload,
  getGuardianTodayPayload,
  listGrantsForUser,
  logMealEntry,
  performDoseAction,
  recordCheckIn,
  recordGameSessionEvent,
  redeemInvitation,
  saveEmergencyContactForGuardian,
  updateGuardianGrant,
  updateMealEntry,
  updateMedicalSafetyProfile,
} from "@/lib/server/care-service";
import { setTestPgExecutor } from "@/lib/server/db";
import {
  addScheduledCallForGuardian,
  addSugarReadingForGuardian,
  replaceBazarItemsForGuardian,
} from "@/lib/server/guardian-extras";
import {
  listNotificationsForUser,
  upsertNotificationPreference,
} from "@/lib/server/push";
import {
  getLatestRealtimeSeq,
  readRealtimeEventsSince,
} from "@/lib/server/realtime";
import {
  acknowledgeSosIncident,
  appendSosLocationSample,
  recordHeartRateSample,
  resolveSosIncident,
  runOverdueDoseCheck,
  sendCaregiverNudge,
  triggerSosIncident,
} from "@/lib/server/sos-service";

let pg: PGlite;

async function seedSupabaseAuthUser(input: {
  email: string;
  role: "guardian" | "caregiver";
  fullName: string;
  displayName: string;
  relationshipLabel: string;
  timezone: string;
}): Promise<AuthProfile> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await pg.query("INSERT INTO auth.users (id) VALUES ($1)", [id]);
  await pg.query(
    `INSERT INTO public.profiles (
      id, role, relationship_label, display_name, full_name, email,
      verified_email_at, phone, language, timezone, onboarding_completed,
      avatar_color, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, '', 'en', $8, TRUE, '#FCECE0', $7, $7)`,
    [
      id,
      input.role,
      input.relationshipLabel,
      input.displayName,
      input.fullName,
      input.email,
      nowIso,
      input.timezone,
    ]
  );
  if (input.role === "guardian") {
    await pg.query(
      `INSERT INTO public.medical_safety_profiles (guardian_id, blood_group, allergies, conditions, home_address, updated_at_utc)
       VALUES ($1, 'O+', '["Penicillin"]'::jsonb, '["Hypertension"]'::jsonb, 'Dhanmondi, Dhaka', $2)`,
      [id, nowIso]
    );
  }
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
    timezone: input.timezone,
    onboardingCompleted: true,
    avatarColor: "#FCECE0",
    createdAt: nowIso,
  };
}

beforeAll(async () => {
  pg = new PGlite();

  // Mirror Supabase auth.users table + roles so all 3 real Supabase migrations load verbatim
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

describe("Supabase PostgreSQL server adapter against real migrations", () => {
  it("executes full Guardian + Caregiver + Invites + Consent + Meds + Meals + Games + Extras + Realtime + SOS flow on Postgres", async () => {
    const ma = await seedSupabaseAuthUser({
      email: "pg-ma@example.com",
      role: "guardian",
      fullName: "Amina Begum",
      displayName: "Ma",
      relationshipLabel: "Ma",
      timezone: "Asia/Dhaka",
    });

    const nadia = await seedSupabaseAuthUser({
      email: "pg-nadia@example.com",
      role: "caregiver",
      fullName: "Nadia Rahman",
      displayName: "Nadia",
      relationshipLabel: "Daughter",
      timezone: "America/Toronto",
    });

    // Profile update with boolean onboarding_completed
    const updatedMa = await updateProfileLocal(ma.id, {
      displayName: "Ma",
      phone: "+8801711000111",
      onboardingCompleted: true,
    });
    expect(updatedMa.phone).toBe("+8801711000111");
    expect(updatedMa.onboardingCompleted).toBe(true);

    // Invitations & Consent
    const inv = await createPoolInvitation(ma, {
      intendedRole: "caregiver",
      isBound: true,
      poolNameIfCreating: "Rahman Postgres Pool",
    });
    const redeem = await redeemInvitation(nadia, { token: inv.rawToken });
    expect(redeem.outcome).toBe("accepted");

    const grants = await listGrantsForUser(ma);
    expect(grants).toHaveLength(1);
    await updateGuardianGrant(ma, grants[0].id, {
      status: "approved",
      shareMedicines: true,
      shareMeals: true,
      shareGames: true,
      shareCheckIns: true,
      shareEmergency: true,
    });

    // Medications, Dose Action, Meal Log + Update (uses updated_at), Game Session, Check-In
    const seqBefore = await getLatestRealtimeSeq();
    const sched = await createMedicationSchedule(ma, {
      label: "Napa Extra 500mg",
      dosage: "1 tablet",
      reminderTime: "08:00",
    });
    const todayBefore = await getGuardianTodayPayload(ma);
    expect(todayBefore.doses).toHaveLength(1);
    expect(todayBefore.doses[0].scheduleId).toBe(sched.id);

    await performDoseAction(ma, todayBefore.doses[0].id, {
      action: "take",
      idempotencyKey: "pg-tap-1",
    });

    const meal = await logMealEntry(ma, {
      mealSlot: "breakfast",
      adequacy: "full",
      foodNote: "Ruti and egg",
    });
    const editedMeal = await updateMealEntry(ma, meal.id, {
      adequacy: "light",
      foodNote: "Half ruti",
    });
    expect(editedMeal.adequacy).toBe("light");

    const game = await recordGameSessionEvent(ma, {
      gameKind: "memory",
      gameTitle: "Memory Pairs",
      action: "start",
    });
    await recordGameSessionEvent(ma, {
      sessionId: game.id,
      gameKind: "memory",
      gameTitle: "Memory Pairs",
      action: "complete",
      activeSecondsDelta: 90,
    });

    await recordCheckIn(ma, { kind: "im_okay", note: "Feeling peaceful" });

    // Guardian extras (sugar, calls, bazar with non-UUID id coercion, contacts, medical safety JSONB)
    await addSugarReadingForGuardian(ma, 6.4, "Fasting");
    await addScheduledCallForGuardian(ma, {
      contactName: "Nadia",
      callType: "video",
      scheduledAtUtc: new Date(Date.now() + 3600_000).toISOString(),
    });
    const bazar = await replaceBazarItemsForGuardian(ma, [
      {
        id: "non-uuid-legacy-id",
        name: "Hilsa Fish",
        quantityLabel: "1 kg",
        category: "groceries",
        guardWarning: { type: "low-salt" },
      },
    ]);
    expect(bazar).toHaveLength(1);
    expect(bazar[0].guardWarning).toEqual({ type: "low-salt" });

    await saveEmergencyContactForGuardian(ma, {
      name: "Nadia",
      relationship: "Daughter",
      phone: "+8801711222333",
      isPrimary: true,
    });
    const medSafety = await updateMedicalSafetyProfile(ma, {
      bloodGroup: "O+",
      allergies: ["Penicillin", "Dust"],
      conditions: ["Hypertension"],
      homeAddress: "House 14, Dhanmondi, Dhaka",
    });
    expect(medSafety.allergies).toEqual(["Penicillin", "Dust"]);

    // Notification preferences & Nudges
    await upsertNotificationPreference(nadia.id, {
      guardianId: ma.id,
      routineMode: "immediate",
      quietHoursEnabled: false,
      quietStartHhmm: "22:00",
      quietEndHhmm: "07:00",
    });
    await sendCaregiverNudge(nadia, {
      guardianId: ma.id,
      presetKey: "check_in",
    });

    // SOS Trigger -> Location -> HR -> Acknowledge -> Resolve -> Overdue check
    const sos = await triggerSosIncident(ma, { isTest: false });
    expect(sos.created).toBe(true);
    expect(sos.incident.notifiedRecipientCount).toBe(1);
    expect(sos.incident.allergiesSnapshot).toEqual(["Penicillin", "Dust"]);

    await appendSosLocationSample(ma, sos.incident.id, {
      source: "live_gps",
      lat: 23.75,
      lng: 90.38,
      accuracyMeters: 10,
    });
    await recordHeartRateSample(ma, {
      incidentId: sos.incident.id,
      bpm: 88,
      source: "manual",
    });
    const acked = await acknowledgeSosIncident(nadia, sos.incident.id, {
      status: "responding",
    });
    expect(acked.acknowledgements).toHaveLength(1);
    const resolved = await resolveSosIncident(nadia, sos.incident.id);
    expect(resolved.status).toBe("resolved");

    // Caregiver Overview reads all consented Postgres tables cleanly
    const overview = await getCaregiverOverviewPayload(nadia);
    expect(overview.parents).toHaveLength(1);
    expect(overview.parents[0].doses?.[0].status).toBe("taken");
    expect(overview.parents[0].meals?.[0].adequacy).toBe("light");
    expect(overview.parents[0].medicalSafety?.allergies).toEqual([
      "Penicillin",
      "Dust",
    ]);

    // Realtime events persisted cleanly in private.realtime_events
    const realtimeEvents = await readRealtimeEventsSince(nadia.id, seqBefore);
    expect(realtimeEvents.length).toBeGreaterThan(0);

    // Notifications & cron check
    const notifs = await listNotificationsForUser(nadia.id);
    expect(notifs.length).toBeGreaterThan(0);
    const cronSummary = await runOverdueDoseCheck(new Date());
    expect(cronSummary.expiredLocationsPurged).toBeGreaterThanOrEqual(0);
  });
});
