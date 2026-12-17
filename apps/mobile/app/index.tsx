import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/AuthProvider";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { ShongiText } from "@/components/ShongiUI";

export default function IndexGateScreen() {
  const router = useRouter();
  const { bootstrapping, profile, pendingInviteCode } = useAuth();
  const { palette, isBengali } = useA11yTheme();

  useEffect(() => {
    if (bootstrapping) return;
    if (!profile) {
      router.replace("/(auth)/welcome" as never);
      return;
    }
    if (!profile.onboardingCompleted) {
      router.replace("/(auth)/onboarding" as never);
      return;
    }
    if (pendingInviteCode) {
      router.replace(
        `/(auth)/invite?code=${encodeURIComponent(pendingInviteCode)}` as never
      );
      return;
    }
    if (profile.role === "guardian") {
      router.replace("/(parent)/today" as never);
    } else {
      router.replace("/(caregiver)/overview" as never);
    }
  }, [bootstrapping, profile, pendingInviteCode, router]);

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <View style={[styles.dot, { backgroundColor: palette.orange }]} />
      <ShongiText size={28} weight="800" color={palette.ink} bengali={false}>
        Shongi
      </ShongiText>
      <ShongiText size={16} color={palette.inkSecondary}>
        {isBengali ? "দূরে থেকেও, কাছেই।" : "Close to family, every day."}
      </ShongiText>
      <ActivityIndicator
        color={palette.orange}
        size="large"
        style={{ marginTop: 20 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    marginBottom: 4,
  },
});
