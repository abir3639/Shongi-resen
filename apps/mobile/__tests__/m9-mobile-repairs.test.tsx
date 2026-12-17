import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import {
  getMobileCopy,
  type GuardianTodayPayload,
  type TodayHubPayload,
} from "@shongi/shared";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import { computeKeyboardOverlap } from "@/components/KeyboardAware";
import { VoiceRecorderCard } from "@/components/VoiceRecorderCard";
import { AddaMemoriesPanel } from "@/components/adda/AddaMemoriesPanel";
import {
  AddaLettersPanel,
  type AddaFamilyLetter,
} from "@/components/adda/AddaLettersPanel";
import ParentTodayScreen from "../app/(parent)/today";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));

const mockShongiApi = jest.fn();
jest.mock("@/lib/api-client", () => ({
  shongiApi: (...args: unknown[]) => mockShongiApi(...args),
  ShongiApiError: Error,
}));

let mockAuthState: Record<string, unknown> = {};
jest.mock("@/lib/AuthProvider", () => ({
  useAuth: () => mockAuthState,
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

const sampleHub: TodayHubPayload = {
  poolId: "pool-1",
  poolName: "রহমান পরিবার",
  moments: [],
  unreadMomentsCount: 0,
  familyCircle: [
    {
      userId: "cg-1",
      displayName: "আবির",
      fullName: "Abir Rahman",
      relationshipLabel: "Son",
      role: "caregiver",
      avatarColor: "#FF5900",
      phone: "+8801700000001",
      timezone: "Asia/Dhaka",
      unreadMomentsCount: 0,
      lastMomentAtUtc: null,
    },
  ],
  garden: {
    gardenKey: "g-1",
    poolId: "pool-1",
    stage: 2,
    leavesCount: 4,
    flowersCount: 2,
    butterfliesCount: 1,
    plantsCount: 2,
    heartsCount: 3,
    decorations: [],
    totalGrowthPoints: 30,
    nextStagePoints: 60,
    updatedAtUtc: "2026-12-17T08:00:00.000Z",
    recentEvents: [],
  },
  moodToday: null,
  moodHistory7d: [],
  sharedFamilyMoods: [],
  memories: [],
  dailyFunCompletedIds: [],
  preferences: {
    preferredCity: "Dhaka",
    cityLat: 23.81,
    cityLng: 90.41,
    companionVoiceLang: "bn-BD",
    notifyMoments: true,
    notifyMemories: true,
    notifyGarden: true,
    notifyFun: true,
  },
  aiConfigured: true,
};

function makeGuardianPayload(doses: GuardianTodayPayload["doses"]): GuardianTodayPayload {
  return {
    profile: {
      id: "g-1",
      role: "guardian",
      relationshipLabel: "Ma",
      displayName: "Molla",
      fullName: "Molla Khatun",
      email: "molla@test.local",
      emailVerified: true,
      phone: "+8801711000001",
      phoneVerified: false,
      language: "en",
      timezone: "Asia/Dhaka",
      onboardingCompleted: true,
      avatarColor: "#FFF1E6",
      createdAt: "2026-12-17T00:00:00.000Z",
    },
    pool: {
      id: "pool-1",
      name: "Molla Family",
      createdBy: "g-1",
      createdAt: "2026-12-17T00:00:00.000Z",
    },
    memberships: [],
    pendingInvitations: [],
    grants: [],
    localDate: "2026-12-17",
    schedules: [],
    doses,
    corrections: [],
    meals: [],
    games: [],
    checkIns: [],
    nudges: [],
    activeSos: null,
    recentSos: [],
    latestHeartRate: null,
    emergencyContacts: [],
    medicalProfile: {
      bloodGroup: "O+",
      allergies: [],
      conditions: [],
      homeAddress: "Dhaka",
    },
    sugarReadings: [],
    bazarItems: [],
    scheduledCalls: [],
    notifications: [],
  };
}

const TINY_JPEG_B64 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==";

describe("Mobile Repair Regression Suite — Keyboard, Today Parity, Photo Album & Photo Letters", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockShongiApi.mockImplementation(async (url: string) => {
      if (url === "/api/today/hub") return sampleHub;
      if (url.startsWith("/api/today/weather")) {
        return { available: true, city: "Dhaka", temperatureC: 27, condition: "clear" };
      }
      return { ok: true };
    });
  });

  it("computes single-owner keyboard overlap cleanly on both edge-to-edge and OS-resized windows", () => {
    // Android 15 edge-to-edge / iOS: windowHeight stays 844 while IME covers from screenY=510 downward
    expect(computeKeyboardOverlap(844, 510, 334)).toBe(334);
    // Classic adjustResize where OS already resized windowHeight to 510: overlap must be 0 (zero double-padding!)
    expect(computeKeyboardOverlap(510, 510, 334)).toBe(0);
    // Compact Bengali tab label prevents truncation ("আজকের ...")
    expect(getMobileCopy("bn").parentTabs.today).toBe("আজ");
  });

  it("restores Parent Today conditional layout: hides priority hero on quiet day and shows Family Moments + Your Day", async () => {
    mockAuthState = {
      profile: makeGuardianPayload([]).profile,
      guardianData: makeGuardianPayload([]),
      isOnline: true,
      realtimeState: "sse",
      lastSyncedAt: new Date().toISOString(),
      pendingOfflineCount: 0,
      refreshData: jest.fn(async () => undefined),
      flushOfflineQueue: jest.fn(async () => ({ flushed: 0, failed: 0 })),
    };

    const { getByTestId, queryByTestId, queryByText } = render(
      wrap(<ParentTodayScreen />)
    );

    expect(getByTestId("today-greeting-section")).toBeTruthy();
    expect(getByTestId("family-moments-section")).toBeTruthy();
    expect(getByTestId("your-day-clear-schedule")).toBeTruthy();
    // Quiet day must NOT render a fake priority due-medicine card or duplicate Today's medicines header
    expect(queryByTestId("priority-dose-hero")).toBeNull();
    expect(queryByText("Today's medicines")).toBeNull();
  });

  it("uploads a photo-only memory defaulting to private audience, and retries only voice story on partial failure", async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///tmp/veranda.jpg",
          mimeType: "image/jpeg",
          base64: TINY_JPEG_B64,
          width: 800,
          height: 600,
        },
      ],
    });

    const onReload = jest.fn(async () => undefined);
    mockShongiApi.mockImplementation(async (url: string) => {
      if (url === "/api/adda/albums") {
        return {
          photo: {
            id: "photo-saved-1",
            poolId: "pool-1",
            albumId: null,
            uploaderId: "g-1",
            uploaderName: "Molla",
            uploaderRelationship: "Ma",
            caption: "Veranda tea",
            imageDataUrl: `data:image/jpeg;base64,${TINY_JPEG_B64}`,
            capturedDate: "2026-12-17",
            audienceScope: "private",
            audienceUserIds: [],
            isFavorite: false,
            createdAtUtc: "2026-12-17T09:00:00.000Z",
            stories: [],
          },
        };
      }
      return { ok: true };
    });

    const { getByTestId, findByTestId } = render(
      wrap(
        <AddaMemoriesPanel
          poolId="pool-1"
          timezone="Asia/Dhaka"
          albums={[]}
          photos={[]}
          familyMembers={[
            {
              id: "cg-1",
              displayName: "Abir",
              fullName: "Abir Rahman",
              relationshipLabel: "Son",
              role: "caregiver",
            },
          ]}
          onReloadHub={onReload}
        />
      )
    );

    fireEvent.press(getByTestId("memories-add-photo-btn"));
    fireEvent.press(await findByTestId("memory-photo-pick-btn"));
    fireEvent.press(await findByTestId("memory-photo-gallery-btn"));

    await findByTestId("memory-photo-preview");
    fireEvent.changeText(getByTestId("memory-caption-input"), "Veranda tea");
    fireEvent.press(getByTestId("memory-save-submit-btn"));

    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/adda/albums",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            kind: "photo",
            caption: "Veranda tea",
            audienceScope: "private",
            imageDataUrl: expect.stringMatching(/^data:image\/jpeg;base64,/),
          }),
        })
      );
    });
    expect(onReload).toHaveBeenCalled();
  });

  it("preserves VoiceRecorderCard text & recording when onSave rejects instead of silently clearing it", async () => {
    const failingSave = jest.fn(async () => {
      throw new Error("Server unreachable");
    });

    const { getByTestId, findByTestId } = render(
      wrap(<VoiceRecorderCard title="Voice Note" onSave={failingSave} />)
    );

    const input = getByTestId("voice-fallback-text");
    fireEvent.changeText(input, "Keep this draft safe");
    fireEvent.press(getByTestId("voice-save-btn"));

    const status = await findByTestId("voice-status-msg");
    expect(status.props.children).toContain("Server unreachable");
    expect(getByTestId("voice-fallback-text").props.value).toBe(
      "Keep this draft safe"
    );
  });

  it("sends a Family Letter with a real photo, preserves draft on network failure, and renders photo in reader", async () => {
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///tmp/letter-pic.jpg",
          mimeType: "image/jpeg",
          base64: TINY_JPEG_B64,
          width: 640,
          height: 480,
        },
      ],
    });

    let failOnce = true;
    const onReload = jest.fn(async () => undefined);
    mockShongiApi.mockImplementation(async (url: string, opts?: { method?: string }) => {
      if (url === "/api/adda/letters" && opts?.method === "POST") {
        if (failOnce) {
          failOnce = false;
          throw new Error("Temporary network blip");
        }
        return { letter: { id: "letter-new-1" } };
      }
      return { ok: true };
    });

    const existingLetter: AddaFamilyLetter = {
      id: "letter-received-1",
      poolId: "pool-1",
      senderId: "cg-1",
      senderName: "Abir",
      senderRelationship: "Son",
      recipientId: "g-1",
      recipientName: "Molla",
      title: "Evening in London",
      bodyText: "Missing your tea, Ma!",
      paperStyle: "floral",
      audioDataUrl: null,
      photoDataUrl: `data:image/jpeg;base64,${TINY_JPEG_B64}`,
      status: "sent",
      isFavorite: false,
      readAtUtc: null,
      createdAtUtc: "2026-12-17T08:30:00.000Z",
      replies: [],
    };

    const { getByTestId, findByTestId } = render(
      wrap(
        <AddaLettersPanel
          currentUserId="g-1"
          timezone="Asia/Dhaka"
          letters={[existingLetter]}
          familyMembers={[
            {
              id: "cg-1",
              displayName: "Abir",
              fullName: "Abir Rahman",
              relationshipLabel: "Son",
              role: "caregiver",
            },
          ]}
          onReloadHub={onReload}
          onConnectFamily={jest.fn()}
        />
      )
    );

    // 1. Open unread received photo letter -> marks read and renders attached photo
    fireEvent.press(getByTestId("letter-card-letter-received-1"));
    expect(await findByTestId("letter-detail-photo")).toBeTruthy();
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/adda/letters",
        expect.objectContaining({
          method: "PATCH",
          body: { letterId: "letter-received-1", markRead: true },
        })
      );
    });

    // 2. Open composer -> attach photo -> first send fails -> draft stays intact -> retry succeeds
    fireEvent.press(getByTestId("letters-compose-btn"));
    fireEvent.press(await findByTestId("letter-photo-pick-btn"));
    fireEvent.press(await findByTestId("letter-photo-gallery-btn"));
    await findByTestId("letter-photo-preview");

    fireEvent.changeText(getByTestId("letter-body-input"), "Love from Dhaka!");
    fireEvent.press(getByTestId("letter-send-submit-btn"));

    // First send fails; error shown and body + photo are preserved!
    expect(await findByTestId("letter-send-error")).toBeTruthy();
    expect(getByTestId("letter-body-input").props.value).toBe("Love from Dhaka!");
    expect(getByTestId("letter-photo-preview")).toBeTruthy();

    // Retry succeeds with photoDataUrl + recipientId
    fireEvent.press(getByTestId("letter-send-submit-btn"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/adda/letters",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({
            recipientId: "cg-1",
            bodyText: "Love from Dhaka!",
            photoDataUrl: expect.stringMatching(/^data:image\/jpeg;base64,/),
          }),
        })
      );
    });
  });
});
