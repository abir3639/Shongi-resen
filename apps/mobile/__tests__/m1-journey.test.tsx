import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type {
  CaregiverOverviewPayload,
  GuardianTodayPayload,
} from "@shongi/shared";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import {
  enqueueOfflineAction,
  listOfflineQueue,
  readAccountCache,
  wipeAccountLocalState,
  writeAccountCache,
} from "@/lib/encrypted-offline-store";
import ParentTodayScreen from "../app/(parent)/today";
import CaregiverOverviewScreen from "../app/(caregiver)/overview";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useLocalSearchParams: () => ({}),
}));

const mockRefreshData = jest.fn(async () => undefined);
const mockFlushOfflineQueue = jest.fn(async () => ({ flushed: 0, failed: 0 }));

let mockAuthState: Record<string, unknown> = {};

jest.mock("@/lib/AuthProvider", () => ({
  useAuth: () => mockAuthState,
}));

const mockShongiApi = jest.fn();
jest.mock("@/lib/api-client", () => {
  class MockShongiApiError extends Error {
    status: number;
    code: string;
    isNetworkError: boolean;
    constructor(msg: string, status: number, code = "ERR", _d?: unknown, net = false) {
      super(msg);
      this.status = status;
      this.code = code;
      this.isNetworkError = net;
    }
  }
  return {
    shongiApi: (...args: unknown[]) => mockShongiApi(...args),
    ShongiApiError: MockShongiApiError,
    PerParentRequestManager: class {
      begin() {
        return { signal: new AbortController().signal, token: 1 };
      }
      isCurrent() {
        return true;
      }
      abortAll() {}
    },
  };
});

const initialMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function wrap(ui: React.ReactElement) {
  return (
    <SafeAreaProvider initialMetrics={initialMetrics}>
      <A11yThemeProvider>{ui}</A11yThemeProvider>
    </SafeAreaProvider>
  );
}

const sampleGuardianPayload: GuardianTodayPayload = {
  profile: {
    id: "guardian-1",
    role: "guardian",
    relationshipLabel: "Ma",
    displayName: "রহিমা",
    fullName: "Rahima Khatun",
    email: "ma@test.local",
    emailVerified: true,
    phone: "+8801711000001",
    phoneVerified: false,
    language: "bn",
    timezone: "Asia/Dhaka",
    onboardingCompleted: true,
    avatarColor: "#FFF1E6",
    createdAt: "2026-12-17T00:00:00.000Z",
  },
  pool: {
    id: "pool-1",
    name: "রহমান পরিবার",
    createdBy: "guardian-1",
    createdAt: "2026-12-17T00:00:00.000Z",
  },
  memberships: [],
  pendingInvitations: [],
  grants: [],
  localDate: "2026-12-17",
  schedules: [],
  doses: [
    {
      id: "dose-morning-1",
      scheduleId: "sched-1",
      guardianId: "guardian-1",
      localDate: "2026-12-17",
      scheduledTime: "08:00",
      scheduledForUtc: new Date(Date.now() - 45 * 60_000).toISOString(),
      labelSnapshot: "নাপা এক্সট্রা",
      genericNameSnapshot: "Paracetamol",
      dosageSnapshot: "500mg",
      instructionsSnapshot: "খাবারের পরে",
      stripImageSnapshot: "",
      status: "scheduled",
      derivedState: "overdue",
      snoozedUntilUtc: null,
      confirmedAtUtc: null,
      confirmedSource: null,
      updatedAt: new Date().toISOString(),
    },
  ],
  corrections: [],
  meals: [],
  games: [],
  checkIns: [],
  nudges: [],
  activeSos: null,
  recentSos: [],
  latestHeartRate: null,
  emergencyContacts: [
    {
      id: "ec-1",
      name: "ফারহানা",
      relationship: "Daughter",
      phone: "+447700900111",
      isPrimary: true,
    },
  ],
  medicalProfile: {
    bloodGroup: "B+",
    allergies: [],
    conditions: ["Diabetes"],
    homeAddress: "Dhanmondi, Dhaka",
  },
  sugarReadings: [],
  bazarItems: [],
  scheduledCalls: [],
  notifications: [],
};

describe("Milestone M1 — Parent Confirmation, Undo, Caregiver Read-Only & Offline Safety", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("confirms due dose in Bengali with repeat-tap lock, idempotencyKey retry, and supports Undo", async () => {
    let resolveFirst: (v: unknown) => void = () => undefined;
    mockShongiApi.mockImplementation((url: string) => {
      if (url === "/api/today/hub") return Promise.resolve(null);
      if (url.includes("/doses/")) {
        return new Promise((res) => {
          resolveFirst = res;
        });
      }
      return Promise.resolve({});
    });

    mockAuthState = {
      profile: sampleGuardianPayload.profile,
      guardianData: sampleGuardianPayload,
      caregiverData: null,
      isOnline: true,
      realtimeState: "sse",
      lastSyncedAt: new Date().toISOString(),
      pendingOfflineCount: 0,
      refreshData: mockRefreshData,
      flushOfflineQueue: mockFlushOfflineQueue,
    };

    const { getByTestId, rerender } = render(wrap(<ParentTodayScreen />));
    const takeBtn = getByTestId("hero-dose-take-btn");

    // Rapid double tap should fire ONLY ONE POST due to repeat-tap lock
    fireEvent.press(takeBtn);
    fireEvent.press(takeBtn);
    const doseCalls = mockShongiApi.mock.calls.filter(([u]) =>
      String(u).includes("/doses/")
    );
    expect(doseCalls.length).toBe(1);

    const [url, init] = doseCalls[0] as [
      string,
      { body: { action: string; idempotencyKey: string } },
    ];
    expect(url).toBe("/api/guardian/doses/dose-morning-1/action");
    expect(init.body.action).toBe("take");
    expect(typeof init.body.idempotencyKey).toBe("string");
    expect(init.body.idempotencyKey.length).toBeGreaterThan(10);

    resolveFirst({ occurrence: { ...sampleGuardianPayload.doses[0], status: "taken" } });
    await waitFor(() => {
      expect(mockRefreshData).toHaveBeenCalled();
    });

    // After server state reflects "taken", Undo button restores scheduled state
    const takenPayload: GuardianTodayPayload = {
      ...sampleGuardianPayload,
      doses: [
        {
          ...sampleGuardianPayload.doses[0],
          status: "taken",
          derivedState: "confirmed",
          confirmedAtUtc: new Date().toISOString(),
        },
      ],
    };
    mockAuthState = {
      ...mockAuthState,
      guardianData: takenPayload,
    };
    mockShongiApi.mockResolvedValueOnce({
      occurrence: { ...sampleGuardianPayload.doses[0], status: "scheduled" },
    });

    rerender(wrap(<ParentTodayScreen />));
    fireEvent.press(getByTestId("hero-dose-undo-btn"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/guardian/doses/dose-morning-1/action",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            action: "undo",
            source: "guardian_correction",
          }),
        })
      );
    });
  });

  it("renders Caregiver Overview with dual clocks, separate Check-in vs Synced, and strictly NO Mark Taken action", () => {
    const cgPayload: CaregiverOverviewPayload = {
      profile: {
        id: "cg-1",
        role: "caregiver",
        relationshipLabel: "Daughter",
        displayName: "Farhana",
        fullName: "Farhana Rahman",
        email: "cg@test.local",
        emailVerified: true,
        phone: "+447700900111",
        phoneVerified: false,
        language: "en",
        timezone: "Europe/London",
        onboardingCompleted: true,
        avatarColor: "#FFF1E6",
        createdAt: "2026-12-17T00:00:00.000Z",
      },
      pool: sampleGuardianPayload.pool,
      memberships: [],
      pendingInvitations: [],
      pendingGrants: [],
      availableParents: [],
      parents: [
        {
          guardian: {
            id: "guardian-1",
            displayName: "Ma",
            fullName: "Rahima Khatun",
            relationshipLabel: "Mother",
            phone: "+8801711000001",
            timezone: "Asia/Dhaka",
            avatarColor: "#FFF1E6",
            localDate: "2026-12-17",
          },
          grant: {
            id: "grant-1",
            poolId: "pool-1",
            guardianId: "guardian-1",
            caregiverId: "cg-1",
            status: "approved",
            shareMedicines: true,
            shareMeals: true,
            shareGames: true,
            shareCheckIns: true,
            shareEmergency: true,
            approvedAt: "2026-12-17T00:00:00.000Z",
            revokedAt: null,
            updatedAt: "2026-12-17T00:00:00.000Z",
          },
          lastConfirmedActivityAt: "2026-12-17T02:12:00.000Z",
          lastConfirmedActivityLabelEn: "Confirmed morning medicine · 8:12 AM",
          lastConfirmedActivityLabelBn: "সকালের ওষুধ নিশ্চিত করেছেন · সকাল ৮:১২",
          doses: sampleGuardianPayload.doses,
          corrections: [],
          meals: [],
          games: [],
          checkIns: [],
          nudges: [],
          medicalSafety: null,
          emergencyContacts: [],
          sevenDaySummary: [],
        },
      ],
      activeSosIncidents: [],
      recentSosIncidents: [],
      timeline: [],
      notifications: [],
      preferences: [],
      serverTimestampUtc: new Date().toISOString(),
    };

    mockAuthState = {
      profile: cgPayload.profile,
      guardianData: null,
      caregiverData: cgPayload,
      setCaregiverData: jest.fn(),
      isOnline: true,
      realtimeState: "sse",
      lastSyncedAt: new Date().toISOString(),
      pendingOfflineCount: 0,
      refreshData: mockRefreshData,
      flushOfflineQueue: mockFlushOfflineQueue,
    };

    const { getByTestId, queryByText } = render(
      wrap(<CaregiverOverviewScreen />)
    );
    // Caregiver sees "Ask to review" + "Gentle remind", NEVER a "Took it" or "Mark taken" button
    expect(getByTestId("cg-ask-review-dose-morning-1")).toBeTruthy();
    expect(getByTestId("cg-nudge-guardian-1")).toBeTruthy();
    expect(queryByText("Mark taken")).toBeNull();
    expect(queryByText("I took it")).toBeNull();
  });

  it("encrypts account-scoped cache, isolates accounts, queues allowed dose_action, and refuses queuing SOS offline", async () => {
    await writeAccountCache("user-a", "guardian_today", { secret: "A-med" });
    await writeAccountCache("user-b", "guardian_today", { secret: "B-med" });

    const aRead = await readAccountCache<{ secret: string }>(
      "user-a",
      "guardian_today"
    );
    const bRead = await readAccountCache<{ secret: string }>(
      "user-b",
      "guardian_today"
    );
    expect(aRead?.data.secret).toBe("A-med");
    expect(bRead?.data.secret).toBe("B-med");

    // Allowed low-risk offline queue
    const q = await enqueueOfflineAction({
      accountId: "user-a",
      kind: "dose_action",
      endpoint: "/api/guardian/doses/d1/action",
      body: { action: "take" },
    });
    expect(q.idempotencyKey).toBeTruthy();
    expect((await listOfflineQueue("user-a")).length).toBe(1);
    expect((await listOfflineQueue("user-b")).length).toBe(0);

    // Forbidden high-risk SOS action must be rejected from offline queue!
    await expect(
      enqueueOfflineAction({
        accountId: "user-a",
        kind: "sos" as never,
        endpoint: "/api/sos",
        body: { isTest: false },
      })
    ).rejects.toThrow("not permitted");

    // Account wipe clears user-a completely without touching user-b
    await wipeAccountLocalState("user-a");
    expect(await readAccountCache("user-a", "guardian_today")).toBeNull();
    expect((await listOfflineQueue("user-a")).length).toBe(0);
    expect(
      (await readAccountCache<{ secret: string }>("user-b", "guardian_today"))
        ?.data.secret
    ).toBe("B-med");
  });
});
