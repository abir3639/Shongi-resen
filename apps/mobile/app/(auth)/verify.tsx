import React, { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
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

export default function VerifyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const { updateLocalProfile } = useAuth();
  const { palette, isBengali } = useA11yTheme();

  const [code, setCode] = useState(params.code || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleVerify = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await shongiApi<{ profile?: AuthProfile }>("/api/auth/verify", {
        method: "POST",
        body: { code: code.trim() },
      });
      if (res.profile) updateLocalProfile(res.profile);
      router.replace("/(auth)/onboarding" as never);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader />
      <KeyboardAwareScrollView contentContainerStyle={styles.content} baseBottomPadding={36}>
        <ShongiText size={26} weight="800">
          {isBengali ? "আপনার অ্যাকাউন্ট যাচাই করুন" : "Verify your account"}
        </ShongiText>
        <ShongiText size={15} color={palette.inkSecondary}>
          {isBengali
            ? "আপনার ইমেইলে পাঠানো ৬ সংখ্যার যাচাইকরণ কোডটি লিখুন।"
            : "Enter the verification code sent to your email address."}
        </ShongiText>
        <TextInput
          testID="verify-code-input"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          placeholder="123456"
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />
        {error ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {error}
            </ShongiText>
          </ShongiCard>
        ) : null}
        <ShongiButton
          testID="verify-submit"
          label={isBengali ? "যাচাই করুন" : "Verify and continue"}
          onPress={handleVerify}
          loading={busy}
          size="lg"
        />
        <ShongiButton
          label={isBengali ? "পরে করব" : "Skip for now"}
          onPress={() => router.replace("/(auth)/onboarding" as never)}
          variant="ghost"
        />
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SHONGI_SPACING.xl, gap: SHONGI_SPACING.md },
  input: {
    minHeight: 54,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 18,
    letterSpacing: 3,
  },
});
