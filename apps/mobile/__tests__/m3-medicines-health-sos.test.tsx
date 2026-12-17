import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import { listOfflineQueue, wipeAccountLocalState } from "@/lib/encrypted-offline-store";
import ParentMedicinesScreen from "../app/(parent)/medicines";
import ParentHealthScreen from "../app/(parent)/health";
import { SosSheet } from "@/components/SosSheet";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ tab: "scanner" }),
}));

const mockRefreshData = jest.fn(async () => undefined);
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

describe("Milestone M3 — Osudh Chokh Review Gate, Meals/Sugar Offline Queue & SOS Safety", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await wipeAccountLocalState("g-m3");
    mockAuthState = {
      profile: {
        id: "g-m3",
        role: "guardian",
        displayName: "মা",
        fullName: "Rahima Khatun",
        language: "bn",
        timezone: "Asia/Dhaka",
      },
      guardianData: {
        schedules: [],
        doses: [],
        meals: [],
        sugarReadings: [],
        bazarItems: [],
        activeSos: null,
        emergencyContacts: [
          { id: "c1", name: "Farhana", relationship: "Daughter", phone: "+447700900111", isPrimary: true },
        ],
      },
      isOnline: true,
      refreshData: mockRefreshData,
    };
  });

  it("extracts prescription in Osudh Chokh, displays mismatch warning non-blockingly, and confirms with default 08:30 timing", async () => {
    mockShongiApi.mockImplementation(async (url: string) => {
      if (url === "/api/medicines/hub") {
        return { prescriptions: [], inventory: [], followUps: [], history: [] };
      }
      if (url === "/api/medicines/scan-prescription") {
        return {
          prescription: {
            id: "rx-draft-1",
            doctorName: "Dr. Karim",
            status: "draft",
            patientNameMismatch: true,
            medicines: [
              {
                id: "med-item-1",
                brandName: "Napa Extra",
                genericName: "Paracetamol",
                strength: "500mg",
                warnings: [{ en: "Strength note" }],
              },
            ],
          },
        };
      }
      if (url === "/api/medicines/prescriptions/rx-draft-1/confirm") {
        return { confirmed: true };
      }
      return {};
    });

    const { getByTestId, findByTestId } = render(wrap(<ParentMedicinesScreen />));
    fireEvent.changeText(
      getByTestId("osudh-manual-text"),
      "Napa Extra 500mg after meal"
    );
    fireEvent.press(getByTestId("osudh-analyze-text-btn"));

    const confirmBtn = await findByTestId("osudh-confirm-schedule-btn");
    // Confirm was NOT automatically called before user explicitly tapped confirm
    expect(mockShongiApi).not.toHaveBeenCalledWith(
      "/api/medicines/prescriptions/rx-draft-1/confirm",
      expect.anything()
    );

    fireEvent.press(confirmBtn);
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/medicines/prescriptions/rx-draft-1/confirm",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            confirmItems: expect.arrayContaining([
              expect.objectContaining({
                medicineId: "med-item-1",
                reminderTimes: ["08:30"],
                overridePatientMismatchConfirmed: true,
              }),
            ]),
          }),
        })
      );
    });
  });

  it("queues meal and blood sugar logs cleanly into encrypted offline queue when network drops", async () => {
    mockAuthState = { ...mockAuthState, isOnline: false };
    mockShongiApi.mockRejectedValue(new Error("Offline"));

    const { getByTestId } = render(wrap(<ParentHealthScreen />));
    fireEvent.changeText(getByTestId("meal-note-input"), "Khichuri & fish");
    fireEvent.press(getByTestId("meal-save-btn"));

    fireEvent.changeText(getByTestId("sugar-mmol-input"), "6.5");
    fireEvent.press(getByTestId("sugar-save-btn"));

    await waitFor(async () => {
      const queued = await listOfflineQueue("g-m3");
      expect(queued.map((q) => q.kind)).toEqual(
        expect.arrayContaining(["meal_log", "sugar_reading"])
      );
    });
  });

  it("NEVER silently queues SOS offline and preserves direct tel:999 call action", async () => {
    const openUrlSpy = jest.spyOn(Linking, "openURL").mockResolvedValueOnce(true);
    mockAuthState = { ...mockAuthState, isOnline: false };

    const { getByTestId } = render(
      wrap(<SosSheet visible onClose={jest.fn()} />)
    );
    fireEvent.press(getByTestId("sos-arm-btn"));
    fireEvent.press(getByTestId("sos-confirm-send"));

    // Must NOT call /api/sos or enqueue into offline queue!
    expect(mockShongiApi).not.toHaveBeenCalledWith("/api/sos", expect.anything());
    expect((await listOfflineQueue("g-m3")).length).toBe(0);

    // Direct 999 call remains one tap away
    fireEvent.press(getByTestId("sos-call-999"));
    expect(openUrlSpy).toHaveBeenCalledWith("tel:999");
    openUrlSpy.mockRestore();
  });
});
