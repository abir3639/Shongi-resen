import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Audio } from "expo-av";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import ParentAddaScreen from "../app/(parent)/adda";
import { VoiceRecorderCard } from "@/components/VoiceRecorderCard";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/lib/AuthProvider", () => ({
  useAuth: () => ({
    profile: {
      id: "g-m5",
      role: "guardian",
      displayName: "মা",
      language: "bn",
      timezone: "Asia/Dhaka",
    },
    guardianData: { emergencyContacts: [] },
    isOnline: true,
    refreshData: jest.fn(async () => undefined),
  }),
}));

const mockShongiApi = jest.fn();
jest.mock("@/lib/api-client", () => ({
  shongiApi: (...args: unknown[]) => mockShongiApi(...args),
  ShongiApiError: Error,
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

describe("Milestone M5 — Living Veranda, Family Ludo, Nostalgic Courtyard Games & Voice Recorder", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockShongiApi.mockImplementation(async (url: string) => {
      if (url === "/api/adda/hub") return { preferences: { viewMode: "veranda" }, ludoRooms: [], letters: [] };
      if (url === "/api/adda/ludo") return { room: { id: "room-1", status: "active", diceValue: 6 } };
      if (url === "/api/adda/games/progress") return { progress: { ok: true } };
      if (url === "/api/companion") return { reply: "এক শান্ত বিকেলে গল্প শুরু হলো।" };
      return { ok: true };
    });
  });

  it("toggles Veranda / Simple View, starts & rolls Family Ludo, and records Courtyard game progress", async () => {
    const { getByTestId, findByTestId } = render(wrap(<ParentAddaScreen />));

    // Toggle Veranda -> Simple View
    fireEvent.press(getByTestId("adda-view-toggle"));
    expect(getByTestId("simple-veranda-gameboard")).toBeTruthy();

    // Open Courtyard games via Simple View button
    fireEvent.press(getByTestId("simple-veranda-gameboard"));

    // Start Family Ludo & roll dice
    fireEvent.press(getByTestId("ludo-start-btn"));
    const rollBtn = await findByTestId("ludo-roll-btn");
    fireEvent.press(rollBtn);
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/adda/ludo",
        expect.objectContaining({
          method: "PATCH",
          body: expect.objectContaining({ roomId: "room-1", action: "roll" }),
        })
      );
    });

    // Play a nostalgic Bengali proverb round and verify backend progress persistence
    fireEvent.press(getByTestId("courtyard-opt-0"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/adda/games/progress",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            gameKey: "probader_ashor",
            completed: true,
          }),
        })
      );
    });
  });

  it("degrades VoiceRecorderCard cleanly to written text when microphone permission is denied", async () => {
    (Audio.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: "denied",
    });
    const onSave = jest.fn();

    const { getByTestId } = render(
      wrap(<VoiceRecorderCard title="AponKontho" onSave={onSave} />)
    );
    fireEvent.press(getByTestId("voice-record-start"));
    await waitFor(() => {
      expect(Audio.requestPermissionsAsync).toHaveBeenCalled();
    });

    // User can still send written fallback note cleanly
    fireEvent.changeText(
      getByTestId("voice-fallback-text"),
      "Ma, please take morning tablet"
    );
    fireEvent.press(getByTestId("voice-save-btn"));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        audioDataUrl: null,
        fallbackText: "Ma, please take morning tablet",
      });
    });
  });
});
