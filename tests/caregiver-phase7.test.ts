import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isBillingPreviewEnabled,
  PROPOSED_SHONGI_PLANS,
  resolvePlanEntitlements,
} from "@/lib/caregiver-plans";
import { createAccountLocal } from "@/lib/server/auth";
import { updateCaregiverProfileExtended } from "@/lib/server/caregiver-profile-service";
import {
  listOwnConsentedAnalytics,
  recordConsentedAnalyticsEvent,
  sanitizeAnalyticsMetadata,
} from "@/lib/server/consented-analytics";
import { setTestPgExecutor } from "@/lib/server/db";
import { resetDbConnectionForTests } from "@/lib/server/sqlite-db";

describe("Phase 7 — Disabled-by-Default Plans & Privacy-Safe Consented Analytics", () => {
  const DB_PATH = path.join(
    process.cwd(),
    ".shongi-local",
    `vitest-cg-p7-${process.pid}.sqlite`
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

  it("keeps billing preview disabled by default, preserves free core entitlements, hides checkout, and enforces zero-PII consented analytics", async () => {
    // 1. Feature flag disabled by default
    expect(isBillingPreviewEnabled(undefined)).toBe(false);
    expect(isBillingPreviewEnabled("false")).toBe(false);
    expect(isBillingPreviewEnabled("true")).toBe(true);

    // 2. Proposed configurable prices & always-free core care guarantee
    expect(PROPOSED_SHONGI_PLANS.map((p) => p.proposedMonthlyBdt)).toEqual([
      0, 249, 499,
    ]);
    const freeEnt = resolvePlanEntitlements("free");
    expect(freeEnt.plan.entitlements.coreCareAndContact).toBe(true);
    expect(freeEnt.plan.entitlements.emergencySos).toBe(true);
    expect(freeEnt.plan.entitlements.medicineReminders).toBe(true);
    expect(freeEnt.plan.entitlements.privacyControlsAndExport).toBe(true);
    expect(freeEnt.checkoutAvailable).toBe(false);
    expect(freeEnt.limitsEnforced).toBe(false);

    // 3. Sanitizer strips every PII, phone, email, health value, note, or document name
    const cleanMeta = sanitizeAnalyticsMetadata({
      role: "caregiver",
      lang: "bn",
      surface: "overview",
      phone: "+8801711000000",
      sugar: "6.4 mmol/L",
      message: "Private family note",
      documentName: "prescription.pdf",
      preset: "mim@example.com",
    });
    expect(cleanMeta).toEqual({
      role: "caregiver",
      lang: "bn",
      surface: "overview",
    });

    // 4. Analytics respects explicit opt-in consent
    const { profile: cg } = await createAccountLocal({
      email: "p7-cg@example.com",
      password: "Password123!",
      role: "caregiver",
      fullName: "Farhana Mim",
      displayName: "Mim",
    });

    // Consent defaults false -> dropped!
    const denied = await recordConsentedAnalyticsEvent(cg, "task_accepted", {
      surface: "family",
    });
    expect(denied.recorded).toBe(false);
    expect(await listOwnConsentedAnalytics(cg.id)).toHaveLength(0);

    // Grant consent -> records sanitized event only!
    await updateCaregiverProfileExtended(cg, { analyticsConsent: true });
    const ok = await recordConsentedAnalyticsEvent(
      cg,
      "first_connection_completed",
      {
        surface: "overview",
        phone: "+447700900123",
        notes: "Should never be logged",
      }
    );
    expect(ok.recorded).toBe(true);
    const events = await listOwnConsentedAnalytics(cg.id);
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0])).not.toContain("7700900123");
    expect(JSON.stringify(events[0])).not.toContain("Should never be logged");
  });
});
