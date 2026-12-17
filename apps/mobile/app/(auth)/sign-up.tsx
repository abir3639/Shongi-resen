import React, { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/lib/AuthProvider";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { ServerConfigModal } from "@/components/ServerConfigModal";
import { KeyboardAwareScrollView } from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import {
  getApiBaseUrl,
  getAppEnv,
  HOSTED_SHONGI_URL,
  isPrivateOrLoopbackUrl,
  setServerUrlOverride,
} from "@/lib/config";
import { ShongiApiError } from "@/lib/api-client";
import type { UserRole } from "@shongi/shared";

export default function SignUpScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const { signUp } = useAuth();
  const { palette, prefs, isBengali } = useA11yTheme();
  const appEnv = getAppEnv();

  const [role, setRole] = useState<UserRole>(
    params.role === "caregiver" ? "caregiver" : "guardian"
  );
  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [relationshipLabel, setRelationshipLabel] = useState(
    role === "guardian" ? "Ma" : "Daughter"
  );
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isNetworkFailure, setIsNetworkFailure] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [activeServerUrl, setActiveServerUrl] = useState(getApiBaseUrl());

  const handleSubmit = async () => {
    setError("");
    setIsNetworkFailure(false);
    if (!fullName.trim() || !email.trim() || password.length < 8) {
      setError(
        isBengali
          ? "নাম, ইমেইল এবং কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।"
          : "Enter your full name, email, and a password of at least 8 characters."
      );
      return;
    }
    setSubmitting(true);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka";
      const res = await signUp({
        email: email.trim(),
        password,
        role,
        fullName: fullName.trim(),
        displayName: displayName.trim() || fullName.trim().split(/\s+/)[0],
        relationshipLabel: relationshipLabel.trim(),
        language: prefs.language,
        timezone: tz,
        phone: phone.trim() || undefined,
      });
      if (res.verificationCode) {
        router.replace(
          `/(auth)/verify?code=${encodeURIComponent(res.verificationCode)}` as never
        );
      } else {
        router.replace("/(auth)/onboarding" as never);
      }
    } catch (err) {
      const netErr =
        err instanceof ShongiApiError
          ? err.isNetworkError
          : err instanceof Error &&
            /timed out|network|fetch|connect/i.test(err.message);
      setIsNetworkFailure(netErr);
      setError(
        err instanceof Error ? err.message : "Could not create account."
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
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader />
      <KeyboardAwareScrollView
        contentContainerStyle={styles.content}
        baseBottomPadding={40}
      >
        <ShongiText size={26} weight="800">
          {isBengali ? "নতুন সঙ্গী অ্যাকাউন্ট" : "Create your Shongi account"}
        </ShongiText>

        <SlidingSegmentTrack
          items={[
            { key: "guardian", label: isBengali ? "আমি বাবা/মা" : "I'm a parent" },
            {
              key: "caregiver",
              label: isBengali ? "আমি সন্তান/যত্নকারী" : "Supporting parents",
            },
          ]}
          selectedKey={role}
          onSelect={(next) => {
            setRole(next);
            setRelationshipLabel(next === "guardian" ? "Ma" : "Daughter");
          }}
        />

        <TextInput
          testID="signup-fullname"
          value={fullName}
          onChangeText={setFullName}
          placeholder={isBengali ? "সম্পূর্ণ নাম" : "Full name"}
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />
        <TextInput
          testID="signup-displayname"
          value={displayName}
          onChangeText={setDisplayName}
          placeholder={
            isBengali ? "ডাকনাম (যেমন: মা, বাবা, ফারহানা)" : "Display name (e.g. Ma, Baba, Farhana)"
          }
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />
        <TextInput
          testID="signup-relationship"
          value={relationshipLabel}
          onChangeText={setRelationshipLabel}
          placeholder={
            isBengali ? "সম্পর্ক (যেমন: মা, বাবা, ছেলে, মেয়ে)" : "Relationship (e.g. Ma, Baba, Son, Daughter)"
          }
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />
        <TextInput
          testID="signup-email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder={isBengali ? "ইমেইল" : "Email address"}
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />
        <TextInput
          testID="signup-phone"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder={isBengali ? "ফোন নম্বর (ঐচ্ছিক)" : "Phone number (optional)"}
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />
        <TextInput
          testID="signup-password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder={isBengali ? "পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)" : "Password (min 8 characters)"}
          placeholderTextColor={palette.inkMuted}
          style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
        />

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
                      testID="sign-up-use-hosted-btn"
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
                    testID="sign-up-switch-server-btn"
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
          testID="signup-submit"
          label={isBengali ? "অ্যাকাউন্ট তৈরি করুন" : "Create account"}
          onPress={handleSubmit}
          loading={submitting}
          size="lg"
        />
        <ShongiButton
          label={isBengali ? "আগেই অ্যাকাউন্ট আছে? সাইন ইন" : "Already have an account? Sign in"}
          onPress={() => router.replace("/(auth)/sign-in" as never)}
          variant="ghost"
        />

        {appEnv !== "production" ? (
          <Pressable
            testID="sign-up-server-pill"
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
      </KeyboardAwareScrollView>

      <ServerConfigModal
        visible={serverModalOpen}
        onClose={() => setServerModalOpen(false)}
        onSaved={(savedUrl) => {
          setActiveServerUrl(savedUrl);
          setError("");
          setIsNetworkFailure(false);
        }}
      />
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
