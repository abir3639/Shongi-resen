import React, { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import * as Linking from "expo-linking";
import * as SplashScreen from "expo-splash-screen";
import { Stack, useRouter } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { sanitizeShongiDeepLink } from "@shongi/shared";
import { A11yThemeProvider } from "@/theme/A11yThemeProvider";
import { AuthProvider, useAuth } from "@/lib/AuthProvider";
import { subscribeNotificationDeepLinks } from "@/lib/notifications-service";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function extractInviteCodeFromUrl(url: string): string | null {
  try {
    const parsed = Linking.parse(url);
    const codeParam = parsed.queryParams?.code;
    if (typeof codeParam === "string" && codeParam.trim()) {
      return codeParam.trim();
    }
    const path = parsed.path || "";
    const match = path.match(/(?:^|\/)invite\/([A-Za-z0-9_-]{4,64})/i);
    if (match?.[1]) return match[1];
  } catch {
    // ignore invalid URLs
  }
  return null;
}

function DeepLinkBridge() {
  const router = useRouter();
  const { profile, setPendingInviteCode } = useAuth();

  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url) return;
      const inviteCode = extractInviteCodeFromUrl(url);
      if (inviteCode) {
        setPendingInviteCode(inviteCode);
        router.push(`/(auth)/invite?code=${encodeURIComponent(inviteCode)}` as never);
        return;
      }
      const parsed = Linking.parse(url);
      const rawPath = parsed.path ? `/${parsed.path.replace(/^\/+/, "")}` : "";
      const safe = sanitizeShongiDeepLink(rawPath);
      if (!safe || !profile) return;
      if (safe.startsWith("/caregiver") && profile.role === "caregiver") {
        if (safe.includes("alerts")) router.push("/(caregiver)/alerts" as never);
        else if (safe.includes("health")) router.push("/(caregiver)/health" as never);
        else if (safe.includes("family")) router.push("/(caregiver)/family" as never);
        else router.push("/(caregiver)/overview" as never);
      } else if (
        (safe.startsWith("/parent") || safe.startsWith("/adda")) &&
        profile.role === "guardian"
      ) {
        if (safe.startsWith("/parent/medicines")) router.push("/(parent)/medicines" as never);
        else if (safe.startsWith("/adda")) router.push("/(parent)/adda" as never);
        else router.push("/(parent)/today" as never);
      }
    };

    Linking.getInitialURL()
      .then((initial) => handleUrl(initial))
      .catch(() => undefined);

    const sub = Linking.addEventListener("url", (event) => {
      handleUrl(event.url);
    });
    const unsubNotif = subscribeNotificationDeepLinks((safePath) => {
      handleUrl(`shongi://${safePath.replace(/^\/+/, "")}`);
    });
    return () => {
      sub.remove();
      unsubNotif();
    };
  }, [profile, router, setPendingInviteCode]);

  return null;
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    "NotoSansBengali-Regular": require("../assets/fonts/NotoSansBengali-Regular.ttf"),
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded]);

  return (
    <SafeAreaProvider>
      <A11yThemeProvider>
        <AuthProvider>
          <StatusBar style="dark" backgroundColor="#FFFFFF" />
          <DeepLinkBridge />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: "#FFFFFF" },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(parent)" />
            <Stack.Screen name="(caregiver)" />
          </Stack>
        </AuthProvider>
      </A11yThemeProvider>
    </SafeAreaProvider>
  );
}
