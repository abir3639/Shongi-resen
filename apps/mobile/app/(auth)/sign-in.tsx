import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/lib/AuthProvider";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import { ServerConfigModal } from "@/components/ServerConfigModal";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import {
  getApiBaseUrl,
  getAppEnv,
  HOSTED_SHONGI_URL,
  isPrivateOrLoopbackUrl,
  setServerUrlOverride,
} from "@/lib/config";
import { ShongiApiError } from "@/lib/api-client";

export default function SignInScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signIn, pendingInviteCode } = useAuth();
  const { palette, isBengali } = useA11yTheme();
  const appEnv = getAppEnv();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isNetworkFailure, setIsNetworkFailure] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [activeServerUrl, setActiveServerUrl] = useState(getApiBaseUrl());

  const handleSubmit = async () => {
    setError("");
    setIsNetworkFailure(false);
    if (!email.trim() || !password) {
      setError(
        isBengali
          ? "ইমেইল এবং পাসওয়ার্ড উভয়ই দিন।"
          : "Please enter both your email and password."
      );
      return;
    }
    setSubmitting(true);
    try {
      const profile = await signIn(email.trim(), password);
      if (pendingInviteCode) {
        router.replace(
          `/(auth)/invite?code=${encodeURIComponent(pendingInviteCode)}` as never
        );
      } else if (!profile.onboardingCompleted) {
        router.replace("/(auth)/onboarding" as never);
      } else if (profile.role === "guardian") {
        router.replace("/(parent)/today" as never);
      } else {
        router.replace("/(caregiver)/overview" as never);
      }
    } catch (err) {
      const netErr =
        err instanceof ShongiApiError
          ? err.isNetworkError
          : err instanceof Error &&
            /timed out|network|fetch|connect/i.test(err.message);
      setIsNetworkFailure(netErr);
      setError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "সাইন ইন করা যায়নি। আবার চেষ্টা করুন।"
            : "Sign in failed. Please check your credentials."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUseHostedCloud = async () => {
    try {
      const saved = await setServerUrlOverride(HOSTED_SHONGI_URL);
      setActiveServerUrl(saved);
      setError("");
      setIsNetworkFailure(false);
    } catch {
      setServerModalOpen(true);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ShongiHeader />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 20 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backRow}
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={20} color={palette.ink} />
          <ShongiText size={15} weight="600">
            {isBengali ? "পেছনে যান" : "Back"}
          </ShongiText>
        </Pressable>

        <ShongiText size={28} weight="800">
          {isBengali ? "সঙ্গীতে সাইন ইন করুন" : "Sign in to Shongi"}
        </ShongiText>
        <ShongiText size={16} color={palette.inkSecondary}>
          {isBengali
            ? "আপনার বিদ্যমান সঙ্গী অ্যাকাউন্ট দিয়েই ওয়েব এবং মোবাইল দুই জায়গাতেই ব্যবহার করুন।"
            : "Use your existing Shongi account — your family pool and records sync automatically."}
        </ShongiText>

        {pendingInviteCode ? (
          <ShongiCard tone="peach">
            <ShongiText size={14} weight="700" color={palette.orange}>
              {isBengali
                ? "পারিবারিক আমন্ত্রণ সংরক্ষিত আছে — সাইন ইন করার পরেই যোগ দিতে পারবেন।"
                : "Your family invite is saved and will open right after you sign in."}
            </ShongiText>
          </ShongiCard>
        ) : null}

        <View style={styles.fieldGroup}>
          <ShongiText size={15} weight="700">
            {isBengali ? "ইমেইল ঠিকানা" : "Email address"}
          </ShongiText>
          <TextInput
            testID="sign-in-email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="name@example.com"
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
        </View>

        <View style={styles.fieldGroup}>
          <ShongiText size={15} weight="700">
            {isBengali ? "পাসওয়ার্ড" : "Password"}
          </ShongiText>
          <View style={styles.passwordWrap}>
            <TextInput
              testID="sign-in-password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="password"
              placeholder="••••••••"
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                {
                  flex: 1,
                  borderColor: palette.borderStrong,
                  color: palette.ink,
                  backgroundColor: palette.surface,
                },
              ]}
            />
            <Pressable
              onPress={() => setShowPassword((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={
                showPassword ? "Hide password" : "Show password"
              }
              style={[
                styles.eyeBtn,
                {
                  backgroundColor: palette.surfaceMuted,
                  borderColor: palette.border,
                },
              ]}
            >
              <Ionicons
                name={showPassword ? "eye-off-outline" : "eye-outline"}
                size={22}
                color={palette.ink}
              />
            </Pressable>
          </View>
        </View>

        {error ? (
          <ShongiCard tone="danger">
            <View style={{ gap: 10 }}>
              <ShongiText size={14} weight="700" color={palette.sosRed}>
                {error}
              </ShongiText>
              {isNetworkFailure ? (
                <ShongiText size={12} color={palette.inkSecondary} bengali={false}>
                  {isBengali
                    ? `বর্তমান সার্ভার: ${activeServerUrl}`
                    : `Attempted server: ${activeServerUrl}`}
                </ShongiText>
              ) : null}
              {isNetworkFailure && appEnv !== "production" ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {isPrivateOrLoopbackUrl(activeServerUrl) ? (
                    <ShongiButton
                      testID="sign-in-use-hosted-btn"
                      label={
                        isBengali
                          ? "সঙ্গী ক্লাউড ব্যবহার করুন"
                          : "Use Hosted Cloud"
                      }
                      onPress={() => void handleUseHostedCloud()}
                      variant="primary"
                      size="md"
                      icon="cloud-done-outline"
                    />
                  ) : null}
                  <ShongiButton
                    testID="sign-in-switch-server-btn"
                    label={
                      isBengali ? "সার্ভার পরিবর্তন করুন" : "Check / Switch Server"
                    }
                    onPress={() => setServerModalOpen(true)}
                    variant="secondary"
                    size="md"
                    icon="server-outline"
                  />
                </View>
              ) : null}
            </View>
          </ShongiCard>
        ) : null}

        <ShongiButton
          testID="sign-in-submit"
          label={isBengali ? "সাইন ইন করুন" : "Sign in"}
          onPress={handleSubmit}
          loading={submitting}
          size="lg"
          icon="arrow-forward"
        />

        <View style={styles.linksRow}>
          <Pressable
            onPress={() => router.push("/(auth)/recover" as never)}
            style={styles.linkBtn}
          >
            <ShongiText size={14} weight="700" color={palette.orange}>
              {isBengali ? "পাসওয়ার্ড ভুলে গেছেন?" : "Forgot password?"}
            </ShongiText>
          </Pressable>
          <Pressable
            onPress={() => router.push("/(auth)/welcome" as never)}
            style={styles.linkBtn}
          >
            <ShongiText size={14} weight="700" color={palette.ink}>
              {isBengali ? "নতুন অ্যাকাউন্ট তৈরি করুন" : "Create account"}
            </ShongiText>
          </Pressable>
        </View>

        {appEnv !== "production" ? (
          <Pressable
            testID="sign-in-server-pill"
            onPress={() => setServerModalOpen(true)}
            accessibilityRole="button"
            style={[
              styles.serverPill,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
              },
            ]}
          >
            <Ionicons name="server-outline" size={14} color={palette.orange} />
            <ShongiText
              size={12}
              color={palette.inkSecondary}
              bengali={false}
              style={{ flexShrink: 1 }}
            >
              Server: {activeServerUrl}
            </ShongiText>
            <ShongiText size={12} weight="700" color={palette.orange}>
              {isBengali ? "পরিবর্তন" : "Change"}
            </ShongiText>
          </Pressable>
        ) : null}
      </ScrollView>

      <ServerConfigModal
        visible={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onSaved={(savedUrl) => {
          setActiveServerUrl(savedUrl);
          setError("");
          setIsNetworkFailure(false);
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: SHONGI_SPACING.xl,
    paddingTop: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.md,
  },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 6,
  },
  fieldGroup: {
    gap: 6,
  },
  input: {
    minHeight: 54,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  passwordWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  eyeBtn: {
    width: 54,
    height: 54,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  linksRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 6,
  },
  linkBtn: {
    paddingVertical: 10,
  },
  serverPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    marginTop: 4,
  },
});
