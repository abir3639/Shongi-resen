import React, { useEffect } from "react";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMobileCopy } from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { useA11yTheme } from "@/theme/A11yThemeProvider";

export default function CaregiverTabsLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { bootstrapping, profile, caregiverData } = useAuth();
  const { palette, prefs } = useA11yTheme();
  const copy = getMobileCopy(prefs.language);

  useEffect(() => {
    if (bootstrapping) return;
    if (!profile) {
      router.replace("/(auth)/welcome" as never);
    } else if (profile.role !== "caregiver") {
      router.replace("/(parent)/today" as never);
    }
  }, [bootstrapping, profile, router]);

  const unreadCount =
    (caregiverData?.activeSosIncidents?.length ?? 0) +
    (caregiverData?.notifications?.filter((n) => !n.readAtUtc).length ?? 0);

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
      <Tabs.Screen
        name="overview"
        options={{
          title: copy.caregiverTabs.overview,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="health"
        options={{
          title: copy.caregiverTabs.health,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="medkit-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="family"
        options={{
          title: copy.caregiverTabs.family,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="people-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: copy.caregiverTabs.alerts,
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: palette.orange, color: "#FFFFFF" },
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="notifications-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: copy.caregiverTabs.profile,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-circle-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
