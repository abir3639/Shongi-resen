import React, { useEffect } from "react";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMobileCopy } from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { useA11yTheme } from "@/theme/A11yThemeProvider";

export default function ParentTabsLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { bootstrapping, profile } = useAuth();
  const { palette, prefs } = useA11yTheme();
  const copy = getMobileCopy(prefs.language);

  useEffect(() => {
    if (bootstrapping) return;
    if (!profile) {
      router.replace("/(auth)/welcome" as never);
    } else if (profile.role !== "guardian") {
      router.replace("/(caregiver)/overview" as never);
    }
  }, [bootstrapping, profile, router]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: palette.orange,
        tabBarInactiveTintColor: palette.inkSecondary,
        tabBarStyle: {
          backgroundColor: palette.bg,
          borderTopColor: palette.border,
          borderTopWidth: 1,
          height: 62 + Math.max(insets.bottom, 6),
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 6),
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "700",
          includeFontPadding: true,
        },
        tabBarAllowFontScaling: false,
      }}
    >
      {/* Established 5-tab Parent navigation order: Today, Medicines, Adda, Health, More */}
      <Tabs.Screen
        name="today"
        options={{
          title: copy.parentTabs.today,
          tabBarAccessibilityLabel:
            prefs.language === "bn" ? "আজকের দিন" : "Today",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="sunny-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="medicines"
        options={{
          title: copy.parentTabs.medicines,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="medkit-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="adda"
        options={{
          title: copy.parentTabs.adda,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="chatbubble-ellipses-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="health"
        options={{
          title: copy.parentTabs.health,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="fitness-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: copy.parentTabs.more,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="grid-outline" size={size} color={color} />
          ),
        }}
      />

      {/* Secondary routes accessible from More (kept out of the 5-item bottom tab bar) */}
      <Tabs.Screen name="family" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="nutrition" options={{ href: null }} />
      <Tabs.Screen name="bazar" options={{ href: null }} />
    </Tabs>
  );
}
