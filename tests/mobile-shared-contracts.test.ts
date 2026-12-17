import { describe, expect, it } from "vitest";
import {
  evaluateParentStatus as evaluateWebStatus,
  formatDualTimezoneDates as formatWebDualTz,
} from "@/lib/caregiver-status";
import {
  deriveDoseState as deriveWebDoseState,
  isWithinQuietHours as webQuietHours,
} from "@/lib/timezone";
import {
  deriveDoseState as deriveSharedDoseState,
  evaluateParentStatus as evaluateSharedStatus,
  formatDualTimezoneDates as formatSharedDualTz,
  formatMinorAmount,
  getMobileCopy,
  isWithinQuietHours as sharedQuietHours,
  sanitizeShongiDeepLink,
  toBanglaDigits,
} from "../packages/shared";
import type { CaregiverParentSummary } from "../packages/shared";

describe("packages/shared contract parity with web lib", () => {
  it("matches timezone DST, midnight crossing, quiet hours, and dose state derivation", () => {
    // 2026-07-15 20:30 UTC -> London BST (21:30 Jul 15) vs Dhaka (02:30 Jul 16 — next day!)
    const summerMidnightCross = new Date("2026-07-15T20:30:00.000Z");
    const webDual = formatWebDualTz(
      summerMidnightCross,
      "Europe/London",
      "Asia/Dhaka",
      "en"
    );
    const sharedDual = formatSharedDualTz(
      summerMidnightCross,
      "Europe/London",
      "Asia/Dhaka",
      "en"
    );
    expect(sharedDual.crossesMidnight).toBe(true);
    expect(sharedDual.crossesMidnight).toBe(webDual.crossesMidnight);
    expect(sharedDual.labelEn).toBe(webDual.labelEn);

    // Winter GMT (Europe/London = UTC+0, Dhaka = UTC+6)
    const winterMidnightCross = new Date("2026-12-16T21:00:00.000Z");
    const sharedWinter = formatSharedDualTz(
      winterMidnightCross,
      "Europe/London",
      "Asia/Dhaka",
      "bn"
    );
    expect(sharedWinter.crossesMidnight).toBe(true);
    expect(sharedWinter.labelBn).toContain("ঢাকা");
    expect(sharedWinter.labelBn).toContain("লন্ডন");

    // Quiet hours parity
    expect(
      sharedQuietHours(summerMidnightCross, "Europe/London", "21:00", "07:00")
    ).toBe(
      webQuietHours(summerMidnightCross, "Europe/London", "21:00", "07:00")
    );

    // Dose derived state parity
    const dose = {
      status: "scheduled" as const,
      scheduledForUtc: "2026-12-16T02:00:00.000Z",
      snoozedUntilUtc: null,
    };
    const afterGrace = Date.parse("2026-12-16T02:45:00.000Z");
    expect(deriveSharedDoseState(dose, afterGrace)).toBe("overdue");
    expect(deriveSharedDoseState(dose, afterGrace)).toBe(
      deriveWebDoseState(dose, afterGrace)
    );
  });

  it("matches caregiver status precedence, minor-unit formatting, and Bengali digits", () => {
    const summary: CaregiverParentSummary = {
      guardian: {
        id: "g-1",
        displayName: "মা",
        fullName: "Rahima Khatun",
        relationshipLabel: "Ma",
        phone: "+8801711000000",
        timezone: "Asia/Dhaka",
        avatarColor: "#FCECE0",
        localDate: "2026-12-17",
      },
      grant: {
        id: "gr-1",
        poolId: "p-1",
        guardianId: "g-1",
        caregiverId: "c-1",
        status: "approved",
        shareMedicines: true,
        shareMeals: true,
        shareGames: true,
        shareCheckIns: true,
        shareEmergency: true,
        approvedAt: "2026-12-16T00:00:00Z",
        revokedAt: null,
        updatedAt: "2026-12-16T00:00:00Z",
      },
      lastConfirmedActivityAt: null,
      lastConfirmedActivityLabelEn: "No entries yet",
      lastConfirmedActivityLabelBn: "এখনো তথ্য নেই",
      doses: [
        {
          id: "d-1",
          scheduleId: "s-1",
          guardianId: "g-1",
          localDate: "2026-12-17",
          scheduledTime: "08:00",
          scheduledForUtc: "2026-12-17T02:00:00.000Z",
          labelSnapshot: "Metformin XR",
          genericNameSnapshot: "Metformin",
          dosageSnapshot: "500mg",
          instructionsSnapshot: "After meal",
          stripImageSnapshot: "",
          status: "scheduled",
          derivedState: "overdue",
          snoozedUntilUtc: null,
          confirmedAtUtc: null,
          confirmedSource: null,
          updatedAt: "2026-12-17T02:00:00.000Z",
        },
      ],
      corrections: [],
      meals: [],
      games: [],
      checkIns: [],
      nudges: [],
      medicalSafety: null,
      emergencyContacts: null,
      sevenDaySummary: [],
    };

    const now = new Date("2026-12-17T04:00:00.000Z");
    const webOverdue = evaluateWebStatus({
      summary: summary as unknown as Parameters<typeof evaluateWebStatus>[0]["summary"],
      activeSosForParent: null,
      syncStatus: "offline",
      now,
    });
    const sharedOverdue = evaluateSharedStatus({
      summary,
      activeSosForParent: null,
      syncStatus: "offline",
      now,
    });
    expect(sharedOverdue.kind).toBe("overdue_followup");
    expect(sharedOverdue.kind).toBe(webOverdue.kind);
    expect(sharedOverdue.precedenceRank).toBe(webOverdue.precedenceRank);

    expect(toBanglaDigits("08:15")).toBe("০৮:১৫");
    expect(formatMinorAmount(125050, "BDT")).toBe("৳1,250.50");
    expect(formatMinorAmount(4500, "GBP")).toBe("£45.00");
    expect(getMobileCopy("bn").guardian.tookIt).toBe("ওষুধ খেয়েছি");
    expect(getMobileCopy("bn").common.pendingSync).toBe(
      "সংযোগ ফিরলে তথ্য পাঠানো হবে"
    );
  });

  it("sanitizes deep links and rejects untrusted destinations", () => {
    expect(sanitizeShongiDeepLink("shongi://invite/abc123")).toBe(
      "/invite/abc123"
    );
    expect(
      sanitizeShongiDeepLink("https://shongi.vercel.app/caregiver?tab=alerts")
    ).toBe("/caregiver?tab=alerts");
    expect(sanitizeShongiDeepLink("shongi://join?code=ABCD-1234")).toBe(
      "/join?code=ABCD-1234"
    );
    expect(sanitizeShongiDeepLink("https://evil.example/phish")).toBeNull();
    expect(sanitizeShongiDeepLink("//evil.example/parent")).toBeNull();
    expect(sanitizeShongiDeepLink("/parent/../../etc/passwd")).toBeNull();
  });
});
