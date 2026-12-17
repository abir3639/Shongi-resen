import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Audio } from "expo-av";
import {
  getLegalLudoTokenIds,
  getLudoTokenBoardCoords,
  LUDO_FINISHED_PROGRESS,
  toLudoGlobalTile,
  type LudoRoomRecord,
} from "@shongi/shared";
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

function makeLudoRoom(overrides?: Partial<LudoRoomRecord["state"]>): LudoRoomRecord {
  return {
    id: "room-1",
    poolId: "pool-1",
    hostId: "g-m5",
    hostName: "মা",
    guestId: null,
    guestName: "কম্পিউটার",
    mode: "computer",
    status: "active",
    inviteCode: "LUDO42",
    updatedAtUtc: "2026-12-17T08:00:00.000Z",
    state: {
      seats: [
        {
          seat: 0,
          userId: "g-m5",
          name: "মা",
          isComputer: false,
          color: "forest",
          tokens: [
            { id: 0, progress: -1 },
            { id: 1, progress: -1 },
            { id: 2, progress: -1 },
            { id: 3, progress: -1 },
          ],
        },
        {
          seat: 1,
          userId: null,
          name: "কম্পিউটার",
          isComputer: true,
          color: "terracotta",
          tokens: [
            { id: 0, progress: -1 },
            { id: 1, progress: -1 },
            { id: 2, progress: -1 },
            { id: 3, progress: -1 },
          ],
        },
      ],
      currentTurnSeat: 0,
      diceValue: null,
      awaitingMove: false,
      consecutiveSixes: 0,
      winnerSeat: null,
      turnNumber: 1,
      lastEventEn: "Roll the dice to begin.",
      lastEventBn: "খেলা শুরু করতে ছক্কা চালুন।",
      ...overrides,
    },
  };
}

describe("Milestone M5 — Living Veranda, Full 15x15 Family Ludo, Courtyard Games & Voice Recorder", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockShongiApi.mockImplementation(async (url: string, opts?: { method?: string; body?: { action?: string } }) => {
      if (url === "/api/adda/hub") {
        return {
          poolId: "pool-1",
          preferences: { viewMode: "veranda" },
          activeLudoRooms: [],
          albums: [],
          photos: [],
          letters: [],
          unreadLettersCount: 0,
          familyMembers: [],
        };
      }
      if (url === "/api/adda/ludo" && opts?.method === "POST") {
        return { room: makeLudoRoom() };
      }
      if (url === "/api/adda/ludo" && opts?.method === "PATCH") {
        if (opts.body?.action === "roll") {
          return {
            room: makeLudoRoom({
              diceValue: 6,
              awaitingMove: true,
              lastEventEn: "Rolled 6! Choose a token to bring out.",
              lastEventBn: "ছক্কা ৬ উঠেছে! ঘর থেকে বের করতে একটি গুটি বেছে নিন।",
            }),
          };
        }
        return {
          room: makeLudoRoom({
            diceValue: 6,
            awaitingMove: false,
            seats: [
              {
                seat: 0,
                userId: "g-m5",
                name: "মা",
                isComputer: false,
                color: "forest",
                tokens: [
                  { id: 0, progress: 0 },
                  { id: 1, progress: -1 },
                  { id: 2, progress: -1 },
                  { id: 3, progress: -1 },
                ],
              },
              makeLudoRoom().state.seats[1],
            ],
            lastEventEn: "Token 1 entered the board!",
            lastEventBn: "গুটি ১ বোর্ডে নেমেছে!",
          }),
        };
      }
      if (url === "/api/adda/games/progress") return { progress: { ok: true } };
      if (url === "/api/companion") return { reply: "এক শান্ত বিকেলে গল্প শুরু হলো।" };
      return { ok: true };
    });
  });

  it("maps 15x15 Ludo coordinates, safe offset, stacking, and legal moves identically for Seat 0 and Seat 1", () => {
    expect(toLudoGlobalTile(0, 0)).toBe(0);
    expect(toLudoGlobalTile(1, 0)).toBe(26);
    expect(toLudoGlobalTile(0, -1)).toBeNull();
    expect(toLudoGlobalTile(0, 51)).toBeNull();

    // Yard vs start vs home lane vs finished coords
    const yard0 = getLudoTokenBoardCoords(0, 0, -1);
    const start0 = getLudoTokenBoardCoords(0, 0, 0);
    const lane0 = getLudoTokenBoardCoords(0, 0, 51);
    const done0 = getLudoTokenBoardCoords(0, 0, LUDO_FINISHED_PROGRESS);
    expect(yard0).toEqual({ cx: 1.8, cy: 10.8 });
    expect(start0).toEqual({ cx: 6.5, cy: 13.5 });
    expect(lane0).toEqual({ cx: 7.5, cy: 13.5 });
    expect(done0.cy).toBeCloseTo(8.22, 1);

    // Stacking offset separates two pieces on the same tile
    const stackA = getLudoTokenBoardCoords(0, 0, 5, 0, 2);
    const stackB = getLudoTokenBoardCoords(0, 1, 5, 1, 2);
    expect(stackA.cx).not.toBe(stackB.cx);

    // Legal move rules: need 6 to leave yard, exact finish at 57
    const room = makeLudoRoom();
    expect(getLegalLudoTokenIds(room.state, 0, 4)).toEqual([]);
    expect(getLegalLudoTokenIds(room.state, 0, 6)).toEqual([0, 1, 2, 3]);
    room.state.seats[0].tokens[0].progress = 55;
    expect(getLegalLudoTokenIds(room.state, 0, 3)).toEqual([]);
    expect(getLegalLudoTokenIds(room.state, 0, 2)).toEqual([0]);
  });

  it("toggles Veranda / Simple View, opens full 15x15 Ludo board, rolls & moves token, and records Courtyard progress", async () => {
    const { getByTestId, findByTestId, queryByText } = render(
      wrap(<ParentAddaScreen />)
    );

    // Toggle Veranda -> Simple View
    fireEvent.press(getByTestId("adda-view-toggle"));
    expect(getByTestId("simple-veranda-gameboard")).toBeTruthy();

    // Open Courtyard games via Simple View button
    fireEvent.press(getByTestId("simple-veranda-gameboard"));

    // Start Family Ludo -> opens full 15x15 SVG board modal without "ছক্কা: ০"
    fireEvent.press(getByTestId("ludo-start-btn"));
    expect(await findByTestId("ludo-board-svg")).toBeTruthy();
    expect(queryByText("ছক্কা: ০")).toBeNull();

    // Roll dice via PATCH /api/adda/ludo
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

    // After rolling 6, accessible legal move button appears and moves piece 1 out of yard
    const moveBtn0 = await findByTestId("ludo-move-token-0");
    fireEvent.press(moveBtn0);
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/adda/ludo",
        expect.objectContaining({
          method: "PATCH",
          body: expect.objectContaining({
            roomId: "room-1",
            action: "move",
            tokenId: 0,
          }),
        })
      );
    });

    // Close Ludo modal back to Courtyard and play a nostalgic Bengali proverb round
    fireEvent.press(getByTestId("ludo-close-btn"));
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

  it("resumes an existing activeLudoRooms entry from /api/adda/hub without creating a duplicate room", async () => {
    const existingRoom = makeLudoRoom({
      diceValue: 4,
      lastEventEn: "Waiting for your next roll.",
      lastEventBn: "আপনার পরের চালের অপেক্ষায়।",
    });
    mockShongiApi.mockImplementation(async (url: string) => {
      if (url === "/api/adda/hub") {
        return {
          poolId: "pool-1",
          preferences: { viewMode: "veranda" },
          activeLudoRooms: [existingRoom],
          albums: [],
          photos: [],
          letters: [],
          unreadLettersCount: 0,
          familyMembers: [],
        };
      }
      return { ok: true };
    });

    const { getByTestId, findByTestId } = render(wrap(<ParentAddaScreen />));
    fireEvent.press(getByTestId("veranda-gameboard"));

    const resumeBtn = await findByTestId("ludo-resume-btn");
    fireEvent.press(resumeBtn);
    expect(await findByTestId("ludo-board-svg")).toBeTruthy();

    const createCalls = mockShongiApi.mock.calls.filter(
      ([url, opts]) => url === "/api/adda/ludo" && opts?.method === "POST"
    );
    expect(createCalls.length).toBe(0);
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
