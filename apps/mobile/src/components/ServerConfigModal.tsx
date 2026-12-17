import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiButton,
  ShongiCard,
  ShongiText,
} from "@/components/ShongiUI";
import { SHONGI_RADII } from "@/theme/tokens";
import {
  clearServerUrlOverride,
  getApiBaseUrl,
  HOSTED_SHONGI_URL,
  setServerUrlOverride,
  testServerConnection,
  type ServerHealthCheckResult,
} from "@/lib/config";

interface ServerConfigModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved?: (savedUrl: string) => void;
}

export function ServerConfigModal({
  visible,
  onClose,
  onSaved,
}: ServerConfigModalProps) {
  const { palette, isBengali } = useA11yTheme();
  const [serverInput, setServerInput] = useState(getApiBaseUrl());
  const [testing, setTesting] = useState(false);
  const [healthResult, setHealthResult] =
    useState<ServerHealthCheckResult | null>(null);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (visible) {
      setServerInput(getApiBaseUrl());
      setHealthResult(null);
      setSaveError("");
    }
  }, [visible]);

  const handleTest = async (urlToTest = serverInput) => {
    setTesting(true);
    setSaveError("");
    try {
      const result = await testServerConnection(urlToTest);
      setHealthResult(result);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (urlToSave = serverInput) => {
    setSaveError("");
    setTesting(true);
    try {
      const saved = await setServerUrlOverride(urlToSave);
      setServerInput(saved);
      const result = await testServerConnection(saved);
      setHealthResult(result);
      onSaved?.(saved);
      if (result.ok) {
        onClose();
      }
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not save server URL"
      );
    } finally {
      setTesting(false);
    }
  };

  const handleResetDefault = async () => {
    setSaveError("");
    await clearServerUrlOverride();
    const nextUrl = getApiBaseUrl();
    setServerInput(nextUrl);
    onSaved?.(nextUrl);
    await handleTest(nextUrl);
  };

  return (
    <BottomSheetModal
      visible={visible}
      title={isBengali ? "সার্ভার ঠিকানা সেট করুন" : "Configure Shongi Server"}
      onClose={onClose}
    >
      <View style={{ gap: 12 }}>
        <ShongiText size={14} color={palette.inkSecondary}>
          {isBengali
            ? "সাধারণত সরাসরি সঙ্গী ক্লাউড সার্ভার ব্যবহার করুন। লোকাল কম্পিউটার থেকে পরীক্ষা করতে LAN IP দিন।"
            : "Use the hosted Shongi cloud server on phones, or switch to an emulator / local Wi-Fi URL for local testing."}
        </ShongiText>

        <View style={styles.presetRow}>
          <Pressable
            testID="server-preset-hosted"
            onPress={() => {
              setServerInput(HOSTED_SHONGI_URL);
              setHealthResult(null);
              setSaveError("");
            }}
            style={[
              styles.presetChip,
              {
                backgroundColor:
                  serverInput.trim() === HOSTED_SHONGI_URL
                    ? palette.surfacePeach
                    : palette.surfaceMuted,
                borderColor:
                  serverInput.trim() === HOSTED_SHONGI_URL
                    ? palette.orange
                    : palette.border,
              },
            ]}
          >
            <Ionicons
              name="cloud-done-outline"
              size={15}
              color={palette.orange}
            />
            <ShongiText size={12} weight="700" color={palette.ink}>
              {isBengali ? "সঙ্গী ক্লাউড (প্রস্তাবিত)" : "Hosted Cloud"}
            </ShongiText>
          </Pressable>

          <Pressable
            testID="server-preset-emulator"
            onPress={() => {
              setServerInput("http://10.0.2.2:3000");
              setHealthResult(null);
              setSaveError("");
            }}
            style={[
              styles.presetChip,
              {
                backgroundColor:
                  serverInput.trim() === "http://10.0.2.2:3000"
                    ? palette.surfacePeach
                    : palette.surfaceMuted,
                borderColor:
                  serverInput.trim() === "http://10.0.2.2:3000"
                    ? palette.orange
                    : palette.border,
              },
            ]}
          >
            <Ionicons name="laptop-outline" size={15} color={palette.ink} />
            <ShongiText size={12} weight="700" color={palette.ink}>
              {isBengali ? "এমুলেটর (10.0.2.2)" : "Emulator (10.0.2.2)"}
            </ShongiText>
          </Pressable>

          <Pressable
            testID="server-preset-reset"
            onPress={() => void handleResetDefault()}
            style={[
              styles.presetChip,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
              },
            ]}
          >
            <Ionicons name="refresh-outline" size={15} color={palette.ink} />
            <ShongiText size={12} weight="700" color={palette.ink}>
              {isBengali ? "ডিফল্ট" : "Reset"}
            </ShongiText>
          </Pressable>
        </View>

        <TextInput
          testID="server-url-input"
          value={serverInput}
          onChangeText={setServerInput}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder={HOSTED_SHONGI_URL}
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

        {saveError ? (
          <ShongiText size={13} color={palette.sosRed}>
            {saveError}
          </ShongiText>
        ) : null}

        {healthResult ? (
          <ShongiCard tone={healthResult.ok ? "confirmed" : "danger"}>
            <ShongiText
              size={14}
              weight="700"
              color={healthResult.ok ? palette.confirmedGreen : palette.sosRed}
            >
              {healthResult.ok
                ? `Connected (${healthResult.database ?? "db"}, ${healthResult.latencyMs}ms)`
                : healthResult.error || "Connection failed"}
            </ShongiText>
          </ShongiCard>
        ) : null}

        <View style={{ flexDirection: "row", gap: 10 }}>
          <ShongiButton
            testID="server-test-btn"
            label={isBengali ? "সংযোগ পরীক্ষা" : "Test connection"}
            onPress={() => void handleTest()}
            variant="secondary"
            loading={testing}
            style={{ flex: 1 }}
          />
          <ShongiButton
            testID="server-save-btn"
            label={isBengali ? "সংরক্ষণ" : "Save"}
            onPress={() => void handleSave()}
            variant="primary"
            loading={testing}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  presetChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
});
