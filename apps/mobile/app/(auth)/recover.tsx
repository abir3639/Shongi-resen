import React, { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import { KeyboardAwareScrollView } from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

export default function RecoverScreen() {
  const router = useRouter();
  const { palette, isBengali } = useA11yTheme();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState<"request" | "reset">("request");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const handleRequest = async () => {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const res = await shongiApi<{ recoveryCode?: string }>("/api/auth/recover", {
        method: "POST",
        skipAuth: true,
        body: { action: "request", email: email.trim().toLowerCase() },
      });
      if (res.recoveryCode) setCode(res.recoveryCode);
      setStep("reset");
      setFeedback(
        isBengali
          ? "পুনরুদ্ধার কোড পাঠানো হয়েছে। নতুন পাসওয়ার্ড সেট করুন।"
          : "Recovery instructions issued. Enter your code and a new password."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery request failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setError("");
    try {
      await shongiApi("/api/auth/recover", {
        method: "POST",
        skipAuth: true,
        body: {
          action: "reset",
          email: email.trim().toLowerCase(),
          code: code.trim(),
          newPassword,
        },
      });
      router.replace("/(auth)/sign-in" as never);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader />
      <KeyboardAwareScrollView contentContainerStyle={styles.content} baseBottomPadding={36}>
        <ShongiText size={26} weight="800">
          {isBengali ? "পাসওয়ার্ড পুনরুদ্ধার" : "Recover your account"}
        </ShongiText>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder={isBengali ? "ইমেইল ঠিকানা" : "Email address"}
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />
        {step === "reset" ? (
          <>
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder={isBengali ? "পুনরুদ্ধার কোড" : "Recovery code"}
              placeholderTextColor={palette.inkMuted}
              style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
            />
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              placeholder={isBengali ? "নতুন পাসওয়ার্ড" : "New password (min 8 chars)"}
              placeholderTextColor={palette.inkMuted}
              style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
            />
          </>
        ) : null}
        {feedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          </ShongiCard>
        ) : null}
        {error ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {error}
            </ShongiText>
          </ShongiCard>
        ) : null}
        <ShongiButton
          label={
            step === "request"
              ? isBengali
                ? "পুনরুদ্ধার কোড পাঠান"
                : "Send recovery code"
              : isBengali
                ? "নতুন পাসওয়ার্ড সেট করুন"
                : "Reset password"
          }
          onPress={step === "request" ? handleRequest : handleReset}
          loading={busy}
          size="lg"
        />
        <ShongiButton
          label={isBengali ? "সাইন ইন-এ ফিরুন" : "Back to Sign in"}
          onPress={() => router.replace("/(auth)/sign-in" as never)}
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
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 16,
  },
});
