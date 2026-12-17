import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMobileCopy } from "@shongi/shared";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import {
  getApiBaseUrl,
  getAppEnv,
  setServerUrlOverride,
  testServerConnection,
  type ServerHealthCheckResult,
} from "@/lib/config";

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { palette, prefs, isBengali } = useA11yTheme();
  const copy = getMobileCopy(prefs.language);
  const appEnv = getAppEnv();

  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverInput, setServerInput] = useState(getApiBaseUrl());
  const [testing, setTesting] = useState(false);
  const [healthResult, setHealthResult] =
    useState<ServerHealthCheckResult | null>(null);
  const [serverSaveError, setServerSaveError] = useState("");

  const handleTestServer = async () => {
    setTesting(true);
    setServerSaveError("");
    try {
      const result = await testServerConnection(serverInput);
      setHealthResult(result);
    } finally {
      setTesting(false);
    }
  };

  const handleSaveServer = async () => {
    setServerSaveError("");
    try {
      const saved = await setServerUrlOverride(serverInput);
      setServerInput(saved);
      const result = await testServerConnection(saved);
      setHealthResult(result);
      if (result.ok) {
        setServerModalOpen(false);
      }
    } catch (err) {
      setServerSaveError(
        err instanceof Error ? err.message : "Could not save server URL"
      );
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 16 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroBlock}>
          <ShongiBadge
            label={
              isBengali
                ? "দূরে থেকেও, কাছেই · সঙ্গী পরিবার"
                : "Close to family, every day"
            }
            tone="orange"
          />
          <ShongiText size={32} weight="800" style={{ marginTop: 10 }}>
            {isBengali
              ? "আপনার পরিবারের প্রতিদিনের সঙ্গী।"
              : "Care for your parents.\nStay close, every day."}
          </ShongiText>
          <ShongiText size={16} color={palette.inkSecondary}>
            {isBengali
              ? "ওষুধের সময়, খাবারের খোঁজ, আড্ডা আর জরুরি সাহায্য—সব এক শান্ত ঠিকানায়।"
              : "Share medicine confirmations, meals, family moments, and calm safety support across every phone."}
          </ShongiText>
        </View>

        <View style={styles.roleStack}>
          <Pressable
            testID="welcome-role-parent"
            onPress={() => router.push("/(auth)/sign-up?role=guardian" as never)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.roleCard,
              {
                backgroundColor: palette.surfacePeach,
                borderColor: palette.orangePeach,
                opacity: pressed ? 0.92 : 1,
              },
            ]}
          >
            <View
              style={[styles.roleIconCircle, { backgroundColor: palette.orange }]}
            >
              <Ionicons name="sunny-outline" size={28} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <ShongiText size={20} weight="800" color={palette.ink}>
                {copy.roles.guardianTitle}
              </ShongiText>
              <ShongiText size={15} color={palette.inkSecondary}>
                {copy.roles.guardianDesc}
              </ShongiText>
            </View>
            <Ionicons
              name="chevron-forward"
              size={24}
              color={palette.orange}
            />
          </Pressable>

          <Pressable
            testID="welcome-role-caregiver"
            onPress={() =>
              router.push("/(auth)/sign-up?role=caregiver" as never)
            }
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.roleCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderStrong,
                opacity: pressed ? 0.92 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.roleIconCircle,
                { backgroundColor: palette.ink },
              ]}
            >
              <Ionicons name="heart-outline" size={28} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <ShongiText size={20} weight="800" color={palette.ink}>
                {copy.roles.caregiverTitle}
              </ShongiText>
              <ShongiText size={15} color={palette.inkSecondary}>
                {copy.roles.caregiverDesc}
              </ShongiText>
            </View>
            <Ionicons name="chevron-forward" size={24} color={palette.ink} />
          </Pressable>
        </View>

        <View style={styles.actionStack}>
          <ShongiButton
            testID="welcome-sign-in-btn"
            label={
              isBengali
                ? "আগে থেকেই অ্যাকাউন্ট আছে? সাইন ইন করুন"
                : "Already have an account? Sign in"
            }
            onPress={() => router.push("/(auth)/sign-in" as never)}
            variant="primary"
            size="lg"
            icon="log-in-outline"
          />
          <ShongiButton
            testID="welcome-invite-btn"
            label={
              isBengali
                ? "পরিবারের আমন্ত্রণ কোড আছে"
                : "I have a family invite code"
            }
            onPress={() => router.push("/(auth)/invite" as never)}
            variant="secondary"
            size="md"
            icon="people-outline"
          />
        </View>

        {appEnv !== "production" ? (
          <ShongiCard tone="muted" style={{ marginTop: 18 }}>
            <View style={styles.serverRow}>
              <View style={{ flex: 1 }}>
                <ShongiText size={13} weight="700" color={palette.ink}>
                  {isBengali
                    ? `টেস্ট সার্ভার (${appEnv})`
                    : `Connected Server (${appEnv})`}
                </ShongiText>
                <ShongiText
                  size={13}
                  color={palette.inkSecondary}
                  bengali={false}
                >
                  {getApiBaseUrl()}
                </ShongiText>
              </View>
              <Pressable
                testID="welcome-server-settings"
                onPress={() => {
                  setServerInput(getApiBaseUrl());
                  setHealthResult(null);
                  setServerModalOpen(true);
                }}
                style={[
                  styles.serverBtn,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Ionicons name="server-outline" size={16} color={palette.orange} />
                <ShongiText size={13} weight="700" color={palette.orange}>
                  {isBengali ? "পরিবর্তন" : "Change"}
                </ShongiText>
              </Pressable>
            </View>
          </ShongiCard>
        ) : null}
      </ScrollView>

      <BottomSheetModal
        visible={serverModalOpen}
        title={isBengali ? "সার্ভার ঠিকানা সেট করুন" : "Configure Shongi Server"}
        onClose={() => setServerModalOpen(false)}
      >
        <View style={{ gap: 12 }}>
          <ShongiText size={14} color={palette.inkSecondary}>
            {isBengali
              ? "আপনার টেস্ট বা স্টেজিং সার্ভারের ঠিকানা দিন (যেমন http://10.0.2.2:3000 বা আপনার কম্পিউটারের LAN IP)।"
              : "Enter your local test or staging Shongi server URL (e.g. http://10.0.2.2:3000 for Android emulator or http://<LAN-IP>:3000 on Wi-Fi)."}
          </ShongiText>
          <TextInput
            value={serverInput}
            onChangeText={setServerInput}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="http://192.168.0.105:3000"
            style={[
              styles.input,
              {
                borderColor: palette.borderStrong,
                color: palette.ink,
                backgroundColor: palette.surface,
              },
            ]}
          />
          {serverSaveError ? (
            <ShongiText size={13} color={palette.sosRed}>
              {serverSaveError}
            </ShongiText>
          ) : null}
          {healthResult ? (
            <ShongiCard tone={healthResult.ok ? "confirmed" : "danger"}>
              <ShongiText
                size={14}
                weight="700"
                color={
                  healthResult.ok ? palette.confirmedGreen : palette.sosRed
                }
              >
                {healthResult.ok
                  ? `Connected (${healthResult.database ?? "db"}, ${healthResult.latencyMs}ms)`
                  : healthResult.error || "Connection failed"}
              </ShongiText>
            </ShongiCard>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <ShongiButton
              label={isBengali ? "সংযোগ পরীক্ষা" : "Test connection"}
              onPress={handleTestServer}
              variant="secondary"
              loading={testing}
              style={{ flex: 1 }}
            />
            <ShongiButton
              label={isBengali ? "সংরক্ষণ" : "Save"}
              onPress={handleSaveServer}
              variant="primary"
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: {
    paddingHorizontal: SHONGI_SPACING.xl,
    paddingTop: SHONGI_SPACING.xl,
    gap: SHONGI_SPACING.lg,
  },
  heroBlock: {
    gap: 8,
  },
  roleStack: {
    gap: SHONGI_SPACING.md,
  },
  roleCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: SHONGI_SPACING.xl,
    borderRadius: SHONGI_RADII.xl,
    borderWidth: 1.5,
    minHeight: 104,
  },
  roleIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  actionStack: {
    gap: SHONGI_SPACING.md,
    marginTop: 4,
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  serverBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
});
