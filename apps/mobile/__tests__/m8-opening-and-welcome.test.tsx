import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Device from "expo-device";
import * as SecureStore from "expo-secure-store";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import {
  clearServerUrlOverride,
  getApiBaseUrl,
  HOSTED_SHONGI_URL,
  isLoopbackUrl,
  loadServerUrlOverride,
  setServerUrlOverride,
} from "@/lib/config";
import WelcomeScreen, { OPENING_SEEN_KEY } from "../app/(auth)/welcome";
import SignInScreen from "../app/(auth)/sign-in";
import { MobileCyeraOpeningStage } from "@/components/opening/MobileCyeraOpeningStage";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useLocalSearchParams: () => ({}),
}));

const mockSignIn = jest.fn();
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

describe("Milestone M8 — Native Opening Animation, Full Kivo Welcome Page & Physical-Device Server URL", () => {
  const originalEnv = process.env.EXPO_PUBLIC_SHONGI_ENV;
  const originalBase = process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL;

  beforeEach(async () => {
    jest.clearAllMocks();
    (SecureStore as unknown as { __resetMock?: () => void }).__resetMock?.();
    delete process.env.EXPO_PUBLIC_SHONGI_ENV;
    delete process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL;
    (Device as unknown as { isDevice: boolean }).isDevice = false;
    await clearServerUrlOverride();
    mockAuthState = {
      profile: null,
      guardianData: null,
      caregiverData: null,
      isOnline: true,
      pendingInviteCode: null,
      signIn: mockSignIn,
    };
  });

  afterAll(() => {
    if (originalEnv !== undefined) {
      process.env.EXPO_PUBLIC_SHONGI_ENV = originalEnv;
    } else {
      delete process.env.EXPO_PUBLIC_SHONGI_ENV;
    }
    if (originalBase !== undefined) {
      process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL = originalBase;
    } else {
      delete process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL;
    }
  });

  it("never falls back to 10.0.2.2 on physical devices and defaults staging/production to hosted Shongi", async () => {
    expect(isLoopbackUrl("http://10.0.2.2:3000")).toBe(true);
    expect(isLoopbackUrl("https://shongi-resen.vercel.app")).toBe(false);

    // Physical phone in staging or development resolves to hosted Shongi even if an emulator IP was saved
    (Device as unknown as { isDevice: boolean }).isDevice = true;
    await setServerUrlOverride("http://10.0.2.2:3000");
    await loadServerUrlOverride();
    expect(getApiBaseUrl()).toBe(HOSTED_SHONGI_URL);

    // Explicit staging env resolves to hosted Shongi
    process.env.EXPO_PUBLIC_SHONGI_ENV = "staging";
    process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL = "";
    expect(getApiBaseUrl()).toBe(HOSTED_SHONGI_URL);
  });

  it("locks production builds to live Shongi cloud, blocks overrides, and hides preview server switcher", async () => {
    process.env.EXPO_PUBLIC_SHONGI_ENV = "production";
    process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL = HOSTED_SHONGI_URL;
    expect(getApiBaseUrl()).toBe(HOSTED_SHONGI_URL);
    await expect(
      setServerUrlOverride("http://192.168.0.10:3000")
    ).rejects.toThrow("Server override is disabled in production builds.");

    const { getByTestId, queryByTestId } = render(wrap(<WelcomeScreen />));
    fireEvent.press(getByTestId("opening-skip-btn"));
    await waitFor(() => {
      expect(queryByTestId("mobile-opening-stage")).toBeNull();
    });
    expect(queryByTestId("welcome-server-settings")).toBeNull();
  });

  it("plays Cyera opening animation on first visit, skips to Kivo Welcome, and replays on tap", async () => {
    const { getByTestId, queryByTestId, getByText } = render(
      wrap(<WelcomeScreen />)
    );

    // First visit displays the purple Cyera opening stage immediately
    expect(getByTestId("mobile-opening-stage")).toBeTruthy();

    // Pressing Skip immediately dismisses the opening stage and persists seen state
    fireEvent.press(getByTestId("opening-skip-btn"));
    await waitFor(() => {
      expect(queryByTestId("mobile-opening-stage")).toBeNull();
    });
    expect(await SecureStore.getItemAsync(OPENING_SEEN_KEY)).toBe("1");

    // Full Kivo Welcome sections render in default Bengali, then switch to English cleanly
    expect(getByText("বাবা-মায়ের দৈনিক যত্ন।")).toBeTruthy();
    fireEvent.press(getByTestId("welcome-lang-toggle"));
    expect(getByText("Care for your parents.")).toBeTruthy();

    fireEvent.press(getByTestId("welcome-tab-meals"));
    expect(getByText("Honest meal status, without guilt.")).toBeTruthy();
    fireEvent.press(getByTestId("welcome-tab-family"));
    expect(
      getByText("Every parent approves each caregiver explicitly.")
    ).toBeTruthy();

    // Isolated gallery meal toggle works without backend calls
    fireEvent.press(getByTestId("gallery-meal-light"));
    expect(getByText("Logged in sample view · Light meal")).toBeTruthy();

    // Tapping Replay opening story brings back the opening animation
    fireEvent.press(getByTestId("welcome-replay-story"));
    expect(getByTestId("mobile-opening-stage")).toBeTruthy();
  });

  it("supports reducedMotion hero rendering, language toggle, and Explore Shongi CTA", () => {
    const onComplete = jest.fn();
    const onSkip = jest.fn();
    const onSignIn = jest.fn();
    const onToggleLanguage = jest.fn();

    const { getByTestId, getByText } = render(
      wrap(
        <MobileCyeraOpeningStage
          lang="en"
          reducedMotion={true}
          onToggleLanguage={onToggleLanguage}
          onSignIn={onSignIn}
          onComplete={onComplete}
          onSkip={onSkip}
        />
      )
    );

    expect(getByText("Explore Shongi")).toBeTruthy();
    fireEvent.press(getByTestId("opening-lang-toggle"));
    expect(onToggleLanguage).toHaveBeenCalledTimes(1);

    fireEvent.press(getByTestId("opening-sign-in-btn"));
    expect(onSignIn).toHaveBeenCalledTimes(1);

    fireEvent.press(getByTestId("opening-explore-btn"));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("advances Cyera opening loader -> wipe -> hero automatically and starts story on Explore", () => {
    jest.useFakeTimers();
    const onComplete = jest.fn();
    const onSkip = jest.fn();
    const onSignIn = jest.fn();

    const { getByTestId, getByText } = render(
      wrap(
        <MobileCyeraOpeningStage
          lang="bn"
          reducedMotion={false}
          onToggleLanguage={jest.fn()}
          onSignIn={onSignIn}
          onComplete={onComplete}
          onSkip={onSkip}
        />
      )
    );

    expect(getByText("লোড হচ্ছে")).toBeTruthy();

    // Step 1: loader -> wipe (820ms)
    act(() => {
      jest.advanceTimersByTime(900);
    });
    // Step 2: wipe -> hero (840ms)
    act(() => {
      jest.advanceTimersByTime(950);
    });

    expect(getByTestId("opening-explore-btn")).toBeTruthy();
    fireEvent.press(getByTestId("opening-explore-btn"));

    // Step 3: activating -> rings (420ms)
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(getByTestId("opening-pause-btn")).toBeTruthy();

    jest.useRealTimers();
  });

  it("shows server recovery action on Sign-In when a connection timeout occurs", async () => {
    mockSignIn.mockRejectedValueOnce(
      new Error("Request timed out. Please check your internet connection.")
    );

    const { getByTestId, findByTestId } = render(wrap(<SignInScreen />));
    fireEvent.changeText(getByTestId("sign-in-email"), "parent@shongi.test");
    fireEvent.changeText(getByTestId("sign-in-password"), "StrongPass123!");
    fireEvent.press(getByTestId("sign-in-submit"));

    expect(await findByTestId("sign-in-switch-server-btn")).toBeTruthy();
    expect(getByTestId("sign-in-server-pill")).toBeTruthy();
  });
});
