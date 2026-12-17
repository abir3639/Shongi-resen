import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import CaregiverHealthScreen from "../app/(caregiver)/health";
import CaregiverFamilyScreen from "../app/(caregiver)/family";
import CaregiverAlertsScreen from "../app/(caregiver)/alerts";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

const mockRefreshData = jest.fn(async () => undefined);
let mockAuthState: Record<string, unknown> = {};

jest.mock("@/lib/AuthProvider", () => ({
  useAuth: () => mockAuthState,
}));

const mockShongiApi = jest.fn();
jest.mock("@/lib/api-client", () => ({
  shongiApi: (...args: unknown[]) => mockShongiApi(...args),
  getActiveSession: jest.fn(async () => ({
    accessToken: "mock-bearer-token",
    userId: "cg-m4",
    role: "caregiver",
  })),
  ShongiApiError: Error,
  PerParentRequestManager: class {
    begin() {
      return { signal: new AbortController().signal, token: 1 };
    }
    isCurrent() {
      return true;
    }
    abortAll() {}
  },
}));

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

describe("Milestone M4 — Caregiver Private Vault, Bengali PDF, Family Coordination & Alerts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState = {
      profile: {
        id: "cg-m4",
        role: "caregiver",
        displayName: "Farhana",
        fullName: "Farhana Rahman",
        language: "en",
        timezone: "Europe/London",
      },
      caregiverData: {
        parents: [
          {
            guardian: {
              id: "g-ma",
              displayName: "Ma",
              fullName: "Rahima Khatun",
              relationshipLabel: "Mother",
              timezone: "Asia/Dhaka",
            },
            sevenDaySummary: [
              {
                localDate: "2026-12-17",
                medsConfirmed: 2,
                medsScheduled: 3,
                mealsLogged: 2,
                mealStatusLabel: "full",
                checkInsCount: 1,
                gameMinutes: 8,
              },
            ],
          },
        ],
        notifications: [
          {
            id: "n-1",
            recipientId: "cg-m4",
            guardianId: "g-ma",
            category: "medicines",
            priority: "routine",
            titleEn: "Morning dose confirmed",
            titleBn: "সকালের ওষুধ নিশ্চিত",
            bodyEn: "Ma confirmed Napa Extra",
            bodyBn: "মা নাপা এক্সট্রা খেয়েছেন",
            deepLink: "/caregiver",
            readAtUtc: null,
            expiresAtUtc: null,
            deliveryStatus: "delivered",
            createdAtUtc: new Date().toISOString(),
          },
        ],
      },
      isOnline: true,
      refreshData: mockRefreshData,
    };
  });

  it("lists Private Health Vault metadata, opens signed URL, and exports authenticated Doctor-Visit PDF", async () => {
    mockShongiApi.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/caregiver/vault?parent=")) {
        return {
          documents: [
            {
              id: "doc-1",
              guardianId: "g-ma",
              uploadedBy: "cg-m4",
              title: "HbA1c December Report",
              category: "test_report",
              mimeType: "application/pdf",
              fileSizeBytes: 84000,
              hasFile: true,
              storageProvider: "supabase",
              sharedWithCaregivers: true,
              createdAtUtc: new Date().toISOString(),
            },
          ],
        };
      }
      if (url.startsWith("/api/caregiver/vault?id=doc-1")) {
        return {
          file: {
            signedUrl: "https://storage.local/signed/doc-1.pdf",
            mimeType: "application/pdf",
          },
        };
      }
      if (url === "/api/caregiver/doctor-visit") {
        return { report: { generated: true } };
      }
      return {};
    });

    const { findByTestId, getByTestId } = render(wrap(<CaregiverHealthScreen />));
    const openBtn = await findByTestId("vault-open-doc-1");
    fireEvent.press(openBtn);
    await waitFor(() => {
      expect(Sharing.shareAsync).toHaveBeenCalled();
    });

    // Switch to Doctor Visit PDF tab and generate/share PDF
    fireEvent.press(getByTestId("segment-doctor_visit"));
    fireEvent.press(getByTestId("doctor-pdf-export-btn"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/caregiver/doctor-visit",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("supports shared sibling task creation/claiming and private multi-currency expense ledger", async () => {
    mockShongiApi.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/caregiver/tasks?parent=")) {
        return {
          tasks: [{ id: "task-1", title: "Refill Napa", status: "open" }],
        };
      }
      if (url.startsWith("/api/caregiver/celebrations?parent=")) return { celebrations: [] };
      if (url.startsWith("/api/caregiver/expenses?parent=")) return { expenses: [] };
      return { ok: true };
    });

    const { findByTestId, getByTestId } = render(wrap(<CaregiverFamilyScreen />));
    const claimBtn = await findByTestId("cg-task-claim-task-1");
    fireEvent.press(claimBtn);
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/caregiver/tasks/task-1",
        expect.objectContaining({ method: "PATCH", body: { action: "accept" } })
      );
    });

    // Switch to Expenses tab & record integer minor amount
    fireEvent.press(getByTestId("segment-expenses"));
    fireEvent.changeText(getByTestId("cg-expense-title"), "Blood pressure strips");
    fireEvent.changeText(getByTestId("cg-expense-amount"), "45.50");
    fireEvent.press(getByTestId("cg-expense-save-btn"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/caregiver/expenses",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            title: "Blood pressure strips",
            amountMinor: 4550,
            currency: "BDT",
          }),
        })
      );
    });
  });

  it("marks notifications read and enforces emergencyBypassQuiet: true on preset update", async () => {
    mockShongiApi.mockResolvedValue({ ok: true });
    const { getByTestId } = render(wrap(<CaregiverAlertsScreen />));

    fireEvent.press(getByTestId("notif-read-n-1"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith("/api/notifications/n-1/read", {
        method: "POST",
      });
    });

    fireEvent.press(getByTestId("segment-essential"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/notifications/preferences",
        expect.objectContaining({
          method: "PUT",
          body: expect.objectContaining({
            preset: "essential",
            emergencyBypassQuiet: true,
          }),
        })
      );
    });
  });
});
