import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createAccountLocal,
  getServerSessionFromBearer,
  loginLocal,
  refreshMobileSession,
} from "@/lib/server/auth";
import { deleteCaregiverAccountSafely } from "@/lib/server/caregiver-profile-service";
import { dbExecute, setTestPgExecutor } from "@/lib/server/db";
import {
  createAndDispatchNotification,
  listMobilePushDevicesForUser,
  registerMobilePushDevice,
  unregisterMobilePushDevice,
} from "@/lib/server/push";
import {
  createBackendHarness,
  loadAllMigrationsInto,
} from "./helpers/test-backend";

describe("Mobile Bearer Auth & Native Push Device Registry (SQLite + Postgres)", () => {
  describe("[sqlite] mobile session tokens, rotation, revocation & push isolation", () => {
    const harness = createBackendHarness("sqlite", "mobile-auth-push");

    beforeAll(async () => {
      await harness.start();
    });

    afterAll(async () => {
      await harness.stop();
    });

    it("issues mobile Bearer session, rotates atomically, rejects deleted users, and isolates push tokens across account switch", async () => {
      const parent = await createAccountLocal(
        {
          email: "mob-ma@test.local",
          password: "Password123!",
          role: "guardian",
          fullName: "Rahima Khatun",
          displayName: "মা",
          relationshipLabel: "Ma",
          language: "bn",
          timezone: "Asia/Dhaka",
        },
        { issueMobileSession: true }
      );
      expect(parent.mobileSession?.provider).toBe("local");
      expect(parent.mobileSession?.accessToken.length).toBeGreaterThan(32);

      // Same account signs in via web AND mobile without duplicate profile creation
      const mobLogin = await loginLocal("mob-ma@test.local", "Password123!", {
        issueMobileSession: true,
      });
      expect(mobLogin.profile.id).toBe(parent.profile.id);
      const token1 = mobLogin.mobileSession!.accessToken;

      // Bearer resolves exact profile
      const resolved = await getServerSessionFromBearer(token1);
      expect(resolved?.id).toBe(parent.profile.id);
      expect(resolved?.role).toBe("guardian");

      // Refresh rotates token and invalidates old token immediately
      const rotated = await refreshMobileSession({ bearerToken: token1 });
      expect(rotated.profile.id).toBe(parent.profile.id);
      expect(rotated.mobileSession.accessToken).not.toBe(token1);
      expect(await getServerSessionFromBearer(token1)).toBeNull();
      expect(
        (await getServerSessionFromBearer(rotated.mobileSession.accessToken))?.id
      ).toBe(parent.profile.id);

      // Caregiver registers device on shared phone installationId
      const cg = await createAccountLocal(
        {
          email: "mob-cg@test.local",
          password: "Password123!",
          role: "caregiver",
          fullName: "Farhana Rahman",
          displayName: "Farhana",
          relationshipLabel: "Daughter",
          language: "en",
          timezone: "Europe/London",
        },
        { issueMobileSession: true }
      );
      const sharedInstall = "install-android-phone-01";
      await registerMobilePushDevice(parent.profile.id, {
        installationId: sharedInstall,
        platform: "android",
        expoPushToken: "ExponentPushToken[parent-token-123]",
        deviceName: "Samsung A15",
        appEnv: "staging",
      });
      expect((await listMobilePushDevicesForUser(parent.profile.id)).length).toBe(1);

      // Account switch on same device immediately deactivates parent's push registration!
      await registerMobilePushDevice(cg.profile.id, {
        installationId: sharedInstall,
        platform: "android",
        expoPushToken: "ExponentPushToken[cg-token-456]",
        deviceName: "Samsung A15",
        appEnv: "staging",
      });
      expect((await listMobilePushDevicesForUser(parent.profile.id)).length).toBe(0);
      expect((await listMobilePushDevicesForUser(cg.profile.id)).length).toBe(1);

      // Privacy-safe Expo push dispatch omits private medical text and cleans up DeviceNotRegistered
      const prevDisable = process.env.SHONGI_DISABLE_EXTERNAL_PUSH;
      process.env.SHONGI_DISABLE_EXTERNAL_PUSH = "false";
      let sentPayload: unknown = null;
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async (_url, init) => {
          sentPayload = JSON.parse(String(init?.body ?? "[]"));
          return new Response(
            JSON.stringify({
              data: [{ status: "error", details: { error: "DeviceNotRegistered" } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        });
      try {
        await createAndDispatchNotification({
          recipientId: cg.profile.id,
          guardianId: null,
          category: "system_test",
          priority: "routine",
          titleEn: "Metformin XR 500mg Secret Test",
          titleBn: "গোপন ওষুধ পরীক্ষা",
          bodyEn: "Private medical payload should never hit lock screen",
          bodyBn: "ব্যক্তিগত তথ্য",
          deepLink: "/caregiver?tab=alerts",
        });
      } finally {
        fetchSpy.mockRestore();
        process.env.SHONGI_DISABLE_EXTERNAL_PUSH = prevDisable;
      }

      const serialized = JSON.stringify(sentPayload);
      expect(serialized).toContain("ExponentPushToken[cg-token-456]");
      expect(serialized).not.toContain("Metformin");
      expect(serialized).not.toContain("Private medical payload");
      // Stale DeviceNotRegistered token was automatically deactivated
      expect((await listMobilePushDevicesForUser(cg.profile.id)).length).toBe(0);

      // Re-register & unregister explicitly
      await registerMobilePushDevice(cg.profile.id, {
        installationId: sharedInstall,
        platform: "android",
        expoPushToken: "ExponentPushToken[cg-token-789]",
      });
      await unregisterMobilePushDevice(cg.profile.id, sharedInstall);
      expect((await listMobilePushDevicesForUser(cg.profile.id)).length).toBe(0);

      // Deleting caregiver account immediately rejects active mobile Bearer token
      const cgToken = cg.mobileSession!.accessToken;
      expect((await getServerSessionFromBearer(cgToken))?.id).toBe(cg.profile.id);
      await deleteCaregiverAccountSafely(cg.profile, {
        password: "Password123!",
        confirmPhrase: "DELETE",
      });
      expect(await getServerSessionFromBearer(cgToken)).toBeNull();
    });
  });

  describe("[postgres] mobile_push_devices migration + RLS lock", () => {
    let pg: PGlite;
    const harness = createBackendHarness("postgres", "mobile-push-rls");

    beforeAll(async () => {
      pg = new PGlite();
      await loadAllMigrationsInto(pg);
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
      await harness.stop();
    });

    it("enforces RLS on mobile_push_devices and supports cross-account device takeover cleanly on Postgres", async () => {
      const nowIso = new Date().toISOString();
      const u1Id = "11111111-1111-4111-8111-111111111111";
      const u2Id = "22222222-2222-4222-8222-222222222222";
      for (const [id, role, name, email] of [
        [u1Id, "guardian", "Baba", "pg-mob-1@test.local"],
        [u2Id, "caregiver", "Rafi", "pg-mob-2@test.local"],
      ]) {
        await pg.query("INSERT INTO auth.users (id) VALUES ($1)", [id]);
        await pg.query(
          `INSERT INTO public.profiles (
            id, role, relationship_label, display_name, full_name, email,
            verified_email_at, phone, language, timezone, onboarding_completed,
            avatar_color, created_at, updated_at
          ) VALUES ($1, $2, '', $3, $3, $4, $5, '', 'en', 'Asia/Dhaka', TRUE, '#FFF1E6', $5, $5)`,
          [id, role, name, email, nowIso]
        );
      }

      await registerMobilePushDevice(u1Id, {
        installationId: "pg-phone-1",
        platform: "ios",
        expoPushToken: "ExponentPushToken[ios-u1]",
      });
      await registerMobilePushDevice(u2Id, {
        installationId: "pg-phone-1",
        platform: "ios",
        expoPushToken: "ExponentPushToken[ios-u2]",
      });

      expect((await listMobilePushDevicesForUser(u1Id)).length).toBe(0);
      expect((await listMobilePushDevicesForUser(u2Id)).length).toBe(1);

      // Verify RLS is enabled and zero direct PostgREST policies expose tokens
      const rlsRow = await pg.query<{ relrowsecurity: boolean }>(
        `SELECT relrowsecurity FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'mobile_push_devices'`
      );
      expect(rlsRow.rows[0]?.relrowsecurity).toBe(true);

      const policyRow = await pg.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM pg_policies
         WHERE schemaname = 'public' AND tablename = 'mobile_push_devices'`
      );
      expect(Number(policyRow.rows[0]?.count ?? 0)).toBe(0);

      // Cleanup check
      await dbExecute(
        "DELETE FROM mobile_push_devices WHERE installation_id = ?",
        ["pg-phone-1"]
      );
    });
  });
});
