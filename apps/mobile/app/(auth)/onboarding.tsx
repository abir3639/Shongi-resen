import React, { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { shongiApi } from "@/lib/api-client";
import { useAuth } from "@/lib/AuthProvider";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import { KeyboardAwareScrollView } from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import type { AuthProfile } from "@shongi/shared";

export default function OnboardingScreen() {
  const router = useRouter();
  const { profile, pendingInviteCode, updateLocalProfile, refreshData } = useAuth();
  const { palette, isBengali } = useA11yTheme();
  const [poolName, setPoolName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const finishOnboarding = async (createPool: boolean) => {
    if (!profile) return;
    setBusy(true);
    setError("");
    try {
      const res = await shongiApi<{ profile?: AuthProfile }>("/api/auth/onboarding", {
        method: "POST",
        body: {
          displayName: profile.displayName || profile.fullName || "Friend",
          fullName: profile.fullName || profile.displayName || "Friend",
          relationshipLabel: profile.relationshipLabel || "",
          language: profile.language,
          timezone: profile.timezone || "Asia/Dhaka",
          phone: profile.phone || "",
          poolAction: createPool && poolName.trim() ? "create" : "none",
          poolName: createPool && poolName.trim() ? poolName.trim() : undefined,
        },
      });
      if (res.profile) updateLocalProfile(res.profile);
      await refreshData({ silent: true });

      if (pendingInviteCode) {
        router.replace(
          `/(auth)/invite?code=${encodeURIComponent(pendingInviteCode)}` as never
        );
      } else if (profile.role === "guardian") {
        router.replace("/(parent)/today" as never);
      } else {
        router.replace("/(caregiver)/overview" as never);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete setup.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader />
      <KeyboardAwareScrollView contentContainerStyle={styles.content} baseBottomPadding={36}>
        <ShongiText size={28} weight="800">
          {isBengali
            ? `স্বাগতম, ${profile?.displayName || ""}!`
            : `Welcome, ${profile?.displayName || ""}!`}
        </ShongiText>
        <ShongiText size={16} color={palette.inkSecondary}>
          {isBengali
            ? "আপনি এখনই একটি ফ্যামিলি পুল তৈরি করতে পারেন, আমন্ত্রণ কোড দিয়ে যোগ দিতে পারেন, অথবা একা শুরু করতে পারেন।"
            : "Start a Family Pool right now, join one with an invite code, or continue on your own."}
        </ShongiText>

        <ShongiCard tone="peach">
          <ShongiText size={17} weight="700">
            {isBengali ? "নতুন ফ্যামিলি পুল তৈরি করুন" : "Create a Family Pool"}
          </ShongiText>
          <TextInput
            testID="onboarding-pool-name"
            value={poolName}
            onChangeText={setPoolName}
            placeholder={isBengali ? "যেমন: রহমান পরিবার" : "e.g. Rahman Family"}
            placeholderTextColor={palette.inkMuted}
            style={[
              styles.input,
              {
                borderColor: palette.borderStrong,
                color: palette.ink,
                backgroundColor: palette.surface,
              },
            ]}
          />
          <ShongiButton
            testID="onboarding-create-pool"
            label={isBengali ? "পুল তৈরি করে শুরু করুন" : "Create pool & continue"}
            onPress={() => finishOnboarding(true)}
            loading={busy}
            size="lg"
          />
        </ShongiCard>

        {error ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {error}
            </ShongiText>
          </ShongiCard>
        ) : null}

        <ShongiButton
          label={isBengali ? "আমন্ত্রণ কোড ব্যবহার করুন" : "Join with an invite code"}
          onPress={() => router.push("/(auth)/invite" as never)}
          variant="secondary"
        />
        <ShongiButton
          testID="onboarding-continue-alone"
          label={isBengali ? "এখন একা চালিয়ে যান" : "Continue alone for now"}
          onPress={() => finishOnboarding(false)}
          variant="ghost"
        />
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SHONGI_SPACING.xl, gap: SHONGI_SPACING.lg },
  input: {
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 16,
  },
});
