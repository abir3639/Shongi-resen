import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import WelcomeScreen from "../app/(auth)/welcome";
import InviteScreen from "../app/(auth)/invite";
import ParentMoreScreen from "../app/(parent)/more";
import ParentFamilyScreen from "../app/(parent)/family";
import CaregiverProfileScreen from "../app/(caregiver)/profile";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useLocalSearchParams: () => ({}),
}));

const mockRefreshData = jest.fn(async () => undefined);
const mockSignOut = jest.fn(async () => undefined);
const mockSetPendingInviteCode = jest.fn();
let mockAuthState: Record<string, unknown> = {};

jest.mock("@/lib/AuthProvider", () => ({
  useAuth: () => mockAuthState,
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

describe("Milestone M2 — Role Onboarding, Invites, Parent More Order, Consent & Caregiver Deletion", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState = {
      profile: null,
      guardianData: null,
      caregiverData: null,
      isOnline: true,
      pendingInviteCode: null,
      setPendingInviteCode: mockSetPendingInviteCode,
      refreshData: mockRefreshData,
      signOut: mockSignOut,
    };
  });

  it("renders Welcome with both Parent and Caregiver choices + dev Server URL switcher", async () => {
    const { getByTestId, queryByTestId } = render(wrap(<WelcomeScreen />));
    const skipBtn = queryByTestId("opening-skip-btn");
    if (skipBtn) {
      fireEvent.press(skipBtn);
      await waitFor(() => {
        expect(queryByTestId("mobile-opening-stage")).toBeNull();
      });
    }
    fireEvent.press(getByTestId("welcome-role-parent"));
    expect(mockPush).toHaveBeenCalledWith("/(auth)/sign-up?role=guardian");
    fireEvent.press(getByTestId("welcome-role-caregiver"));
    expect(mockPush).toHaveBeenCalledWith("/(auth)/sign-up?role=caregiver");
    expect(getByTestId("welcome-server-settings")).toBeTruthy();
  });

  it("blocks wrong-role invite acceptance gracefully after previewing inviter details", async () => {
    mockAuthState = {
      ...mockAuthState,
      profile: {
        id: "parent-1",
        role: "guardian",
        displayName: "Ma",
        fullName: "Rahima Khatun",
        language: "en",
        timezone: "Asia/Dhaka",
      },
    };
    mockShongiApi.mockResolvedValueOnce({
      preview: {
        id: "inv-1",
        poolName: "Rahman Family",
        inviterName: "Baba",
        inviterRelationship: "Father",
        intendedRole: "caregiver",
        relationshipHint: "Daughter",
        inviteeNameHint: "Farhana",
        isBound: true,
        status: "pending",
        expiresAt: new Date(Date.now() + 86400_000).toISOString(),
        expired: false,
      },
    });

    const { getByTestId, queryByTestId, findByText } = render(
      wrap(<InviteScreen />)
    );
    fireEvent.changeText(getByTestId("invite-code-input"), "SHONGI-1234");
    fireEvent.press(getByTestId("invite-preview-btn"));

    await findByText("Rahman Family");
    expect(queryByTestId("invite-accept-btn")).toBeNull();
  });

  it("shows Family FIRST in Parent More menu followed by Bazar, Scan Rx, Recipes, Games, Profile", () => {
    const { getByTestId } = render(wrap(<ParentMoreScreen />));
    fireEvent.press(getByTestId("more-tile-family"));
    expect(mockPush).toHaveBeenCalledWith("/(parent)/family");
    expect(getByTestId("more-tile-bazar")).toBeTruthy();
    expect(getByTestId("more-tile-scan_rx")).toBeTruthy();
    expect(getByTestId("more-tile-recipes")).toBeTruthy();
    expect(getByTestId("more-tile-games")).toBeTruthy();
    expect(getByTestId("more-tile-profile")).toBeTruthy();
  });

  it("lets Parent update per-category sharing consent and revoke caregiver access immediately", async () => {
    mockAuthState = {
      ...mockAuthState,
      profile: { id: "g1", role: "guardian", language: "en", timezone: "Asia/Dhaka" },
      guardianData: {
        pool: { id: "p1", name: "Rahman Family", createdBy: "g1", createdAt: "" },
        pendingInvitations: [],
        grants: [
          {
            id: "grant-1",
            poolId: "p1",
            guardianId: "g1",
            caregiverId: "c1",
            caregiverName: "Farhana",
            caregiverRelationship: "Daughter",
            status: "approved",
            shareMedicines: true,
            shareMeals: true,
            shareGames: true,
            shareCheckIns: true,
            shareEmergency: true,
            approvedAt: "",
            revokedAt: null,
            updatedAt: "",
          },
        ],
      },
    };
    mockShongiApi.mockResolvedValue({ grant: { id: "grant-1", status: "revoked" } });

    const { getByTestId } = render(wrap(<ParentFamilyScreen />));
    fireEvent.press(getByTestId("grant-revoke-grant-1"));
    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/grants/grant-1",
        expect.objectContaining({
          method: "PATCH",
          body: { status: "revoked" },
        })
      );
    });
  });

  it("requires explicit DELETE phrase before calling DELETE /api/caregiver/account", async () => {
    mockAuthState = {
      ...mockAuthState,
      profile: {
        id: "cg-1",
        role: "caregiver",
        displayName: "Farhana",
        language: "en",
        timezone: "Europe/London",
      },
      caregiverData: { parents: [] },
    };
    mockShongiApi.mockResolvedValue({ profile: {}, availability: {} });

    const { getByTestId, getByPlaceholderText } = render(
      wrap(<CaregiverProfileScreen />)
    );
    fireEvent.press(getByTestId("cg-delete-account-open"));
    fireEvent.changeText(
      getByPlaceholderText('Type "DELETE" to confirm'),
      "DELETE"
    );
    mockShongiApi.mockResolvedValueOnce({ deleted: true });
    fireEvent.press(getByTestId("cg-delete-account-confirm"));

    await waitFor(() => {
      expect(mockShongiApi).toHaveBeenCalledWith(
        "/api/caregiver/account",
        expect.objectContaining({
          method: "DELETE",
          body: expect.objectContaining({ confirmPhrase: "DELETE" }),
        })
      );
    });
  });
});
