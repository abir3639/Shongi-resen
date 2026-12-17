import React, { useEffect, useState } from "react";
import { StyleSheet, Switch, TextInput, View } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
import { getPrivateAccountFileDir } from "@/lib/encrypted-offline-store";
import { isBillingPreviewEnabled } from "@/lib/config";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";

export default function CaregiverProfileScreen() {
  const router = useRouter();
  const { profile, caregiverData, refreshData, signOut } = useAuth();
  const {
    palette,
    prefs,
    isBengali,
    setLanguage,
    setTextScaleTier,
    setHighContrast,
  } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();

  const [displayName, setDisplayName] = useState(profile?.displayName || "");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [lowDataMode, setLowDataMode] = useState(false);
  const [callStart, setCallStart] = useState("19:00");
  const [callEnd, setCallEnd] = useState("22:00");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletePhrase, setDeletePhrase] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [nicknames, setNicknames] = useState<Record<string, string>>({});

  useEffect(() => {
    shongiApi<{
      profile?: { city?: string; country?: string; lowDataMode?: boolean };
      availability?: { callWindowStartHhmm?: string; callWindowEndHhmm?: string };
    }>("/api/caregiver/profile")
      .then((bundle) => {
        if (bundle.profile) {
          setCity(bundle.profile.city || "");
          setCountry(bundle.profile.country || "");
          setLowDataMode(Boolean(bundle.profile.lowDataMode));
        }
        if (bundle.availability) {
          setCallStart(bundle.availability.callWindowStartHhmm || "19:00");
          setCallEnd(bundle.availability.callWindowEndHhmm || "22:00");
        }
      })
      .catch(() => undefined);
  }, []);

  const handleSaveProfile = async () => {
    setBusy(true);
    setFeedback("");
    try {
      await shongiApi("/api/caregiver/profile", {
        method: "PATCH",
        body: {
          profile: {
            displayName: displayName.trim() || profile?.displayName,
            language: prefs.language,
            city: city.trim(),
            country: country.trim(),
            lowDataMode,
          },
          availability: {
            callWindowStartHhmm: callStart,
            callWindowEndHhmm: callEnd,
          },
        },
      });
      await refreshData({ silent: true });
      setFeedback(
        isBengali ? "প্রোফাইল সংরক্ষিত হয়েছে।" : "Caregiver profile updated."
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNickname = async (guardianId: string) => {
    const nick = (nicknames[guardianId] || "").trim();
    if (!nick) return;
    setBusy(true);
    try {
      await shongiApi(`/api/caregiver/parent-links/${guardianId}`, {
        method: "PATCH",
        body: { nickname: nick },
      });
      await refreshData({ silent: true });
      setFeedback(isBengali ? "ডাকনাম সংরক্ষিত হয়েছে।" : "Nickname saved.");
    } finally {
      setBusy(false);
    }
  };

  const handleExportData = async () => {
    if (!profile) return;
    setBusy(true);
    setFeedback("");
    try {
      const payload = await shongiApi<Record<string, unknown>>(
        "/api/caregiver/export"
      );
      const dir = getPrivateAccountFileDir(profile.id);
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const fileUri = `${dir}shongi-caregiver-export-${Date.now()}.json`;
      await FileSystem.writeAsStringAsync(
        fileUri,
        JSON.stringify(payload, null, 2),
        { encoding: FileSystem.EncodingType.UTF8 }
      );
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          mimeType: "application/json",
          dialogTitle: "Shongi Data Export",
        });
      }
      setFeedback(
        isBengali ? "তথ্য এক্সপোর্ট প্রস্তুত হয়েছে।" : "Data export ready."
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteError("");
    if (deletePhrase.trim().toUpperCase() !== "DELETE") {
      setDeleteError(
        isBengali
          ? "নিশ্চিত করতে DELETE লিখুন।"
          : 'Type "DELETE" to confirm account deletion.'
      );
      return;
    }
    setBusy(true);
    try {
      await shongiApi("/api/caregiver/account", {
        method: "DELETE",
        body: {
          password: deletePassword || undefined,
          confirmPhrase: deletePhrase.trim(),
        },
      });
      setDeleteOpen(false);
      await signOut();
      router.replace("/(auth)/welcome" as never);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Account deletion failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const parents = caregiverData?.parents ?? [];

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        subtitle={isBengali ? "যত্নকারী প্রোফাইল" : "Caregiver Profile"}
      />

      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        baseBottomPadding={tabBottomPad}
      >
        <ShongiText size={26} weight="800">
          {profile?.displayName || (isBengali ? "প্রোফাইল" : "Profile")}
        </ShongiText>

        {feedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          </ShongiCard>
        ) : null}

        <ShongiCard tone="white">
          <ShongiText size={17} weight="700">
            {isBengali ? "ভাষা ও প্রদর্শন" : "Language & Display"}
          </ShongiText>
          <SlidingSegmentTrack
            items={[
              { key: "bn", label: "বাংলা" },
              { key: "en", label: "English" },
            ]}
            selectedKey={prefs.language}
            onSelect={(lang) => setLanguage(lang)}
          />
          <SlidingSegmentTrack
            items={[
              { key: "normal", label: "Normal" },
              { key: "large", label: "A+" },
              { key: "extra_large", label: "A++" },
            ]}
            selectedKey={prefs.textScaleTier}
            onSelect={(tier) => setTextScaleTier(tier)}
          />
          <View style={styles.toggleRow}>
            <ShongiText size={15} weight="600" style={{ flex: 1 }}>
              {isBengali ? "উচ্চ কনট্রাস্ট" : "High contrast"}
            </ShongiText>
            <Switch
              value={prefs.highContrast}
              onValueChange={setHighContrast}
              trackColor={{ false: palette.borderStrong, true: palette.orange }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={styles.toggleRow}>
            <ShongiText size={15} weight="600" style={{ flex: 1 }}>
              {isBengali ? "লো-ডাটা মোড" : "Low-data mode"}
            </ShongiText>
            <Switch
              value={lowDataMode}
              onValueChange={setLowDataMode}
              trackColor={{ false: palette.borderStrong, true: palette.orange }}
              thumbColor="#FFFFFF"
            />
          </View>
        </ShongiCard>

        <ShongiCard tone="white">
          <ShongiText size={17} weight="700">
            {isBengali ? "অবস্থান ও কল করার সময়" : "Location & Call Window"}
          </ShongiText>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={isBengali ? "নাম" : "Display name"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder={isBengali ? "শহর" : "City"}
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
            <TextInput
              value={country}
              onChangeText={setCountry}
              placeholder={isBengali ? "দেশ" : "Country"}
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={callStart}
              onChangeText={setCallStart}
              placeholder="19:00"
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
            <TextInput
              value={callEnd}
              onChangeText={setCallEnd}
              placeholder="22:00"
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
          </View>
          <ShongiButton
            label={isBengali ? "সংরক্ষণ করুন" : "Save profile"}
            onPress={handleSaveProfile}
            loading={busy}
          />
        </ShongiCard>

        {/* Per-Parent Nickname & Unlink */}
        {parents.length > 0 ? (
          <ShongiCard tone="white">
            <ShongiText size={17} weight="700">
              {isBengali ? "সংযুক্ত মা-বাবা" : "Connected Parents"}
            </ShongiText>
            {parents.map((p) => (
              <View key={p.guardian.id} style={styles.parentRow}>
                <ShongiText size={15} weight="700">
                  {p.guardian.displayName} ({p.guardian.relationshipLabel || "Parent"})
                </ShongiText>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <TextInput
                    value={nicknames[p.guardian.id] ?? ""}
                    onChangeText={(txt) =>
                      setNicknames((prev) => ({ ...prev, [p.guardian.id]: txt }))
                    }
                    placeholder={isBengali ? "ডাকনাম (ঐচ্ছিক)" : "Custom nickname"}
                    placeholderTextColor={palette.inkMuted}
                    style={[
                      styles.input,
                      { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
                    ]}
                  />
                  <ShongiButton
                    label={isBengali ? "সেট" : "Save"}
                    onPress={() => handleSaveNickname(p.guardian.id)}
                    variant="secondary"
                  />
                </View>
              </View>
            ))}
          </ShongiCard>
        ) : null}

        {/* Billing UI stays strictly hidden behind disabled feature flag */}
        {isBillingPreviewEnabled() ? (
          <ShongiCard tone="muted">
            <ShongiText size={14}>Billing Preview Enabled</ShongiText>
          </ShongiCard>
        ) : null}

        <ShongiCard tone="white">
          <ShongiText size={17} weight="700">
            {isBengali ? "তথ্য ও অ্যাকাউন্ট নিরাপত্তা" : "Privacy & Account"}
          </ShongiText>
          <ShongiButton
            testID="cg-export-data"
            label={isBengali ? "আমার তথ্য এক্সপোর্ট (JSON)" : "Export my data (JSON)"}
            onPress={handleExportData}
            loading={busy}
            variant="secondary"
            icon="download-outline"
          />
          <ShongiButton
            testID="cg-sign-out-btn"
            label={isBengali ? "সাইন আউট করুন" : "Sign out"}
            onPress={async () => {
              await signOut();
              router.replace("/(auth)/welcome" as never);
            }}
            variant="ghost"
            icon="log-out-outline"
          />
          <ShongiButton
            testID="cg-delete-account-open"
            label={isBengali ? "অ্যাকাউন্ট মুছে ফেলুন" : "Delete Caregiver Account"}
            onPress={() => setDeleteOpen(true)}
            variant="danger"
            icon="trash-outline"
          />
        </ShongiCard>
      </KeyboardAwareScrollView>

      <BottomSheetModal
        visible={deleteOpen}
        title={
          isBengali
            ? "অ্যাকাউন্ট স্থায়ীভাবে মুছুন"
            : "Delete Caregiver Account"
        }
        onClose={() => setDeleteOpen(false)}
      >
        <View style={{ gap: 12 }}>
          <ShongiText size={14} color={palette.inkSecondary}>
            {isBengali
              ? "আপনার ব্যক্তিগত অ্যাকাউন্ট মুছে যাবে, তবে মা-বাবার স্বাস্থ্য তথ্য নিরাপদ থাকবে।"
              : "Your caregiver login will be permanently deleted while preserving your parents' health records."}
          </ShongiText>
          <TextInput
            value={deletePassword}
            onChangeText={setDeletePassword}
            secureTextEntry
            placeholder={isBengali ? "আপনার পাসওয়ার্ড" : "Your password"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <TextInput
            value={deletePhrase}
            onChangeText={setDeletePhrase}
            autoCapitalize="characters"
            placeholder='Type "DELETE" to confirm'
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          {deleteError ? (
            <ShongiText size={13} weight="700" color={palette.sosRed}>
              {deleteError}
            </ShongiText>
          ) : null}
          <ShongiButton
            testID="cg-delete-account-confirm"
            label={isBengali ? "স্থায়ীভাবে মুছুন" : "Confirm Delete"}
            onPress={handleDeleteAccount}
            loading={busy}
            variant="danger"
          />
        </View>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.md,
    paddingBottom: 40,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  parentRow: { gap: 8, paddingTop: 6 },
});
