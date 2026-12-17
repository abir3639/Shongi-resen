import React, { useState } from "react";
import { StyleSheet, Switch, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SosSheet } from "@/components/SosSheet";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import type { AuthProfile } from "@shongi/shared";

export default function ParentProfileScreen() {
  const router = useRouter();
  const { profile, guardianData, updateLocalProfile, refreshData, signOut } =
    useAuth();
  const {
    palette,
    prefs,
    isBengali,
    setLanguage,
    setTextScaleTier,
    setHighContrast,
    setReducedMotionOverride,
    setReadAloudEnabled,
  } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();

  const [sosOpen, setSosOpen] = useState(false);
  const [displayName, setDisplayName] = useState(profile?.displayName || "");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [bloodGroup, setBloodGroup] = useState(
    guardianData?.medicalProfile?.bloodGroup || ""
  );
  const [homeAddress, setHomeAddress] = useState(
    guardianData?.medicalProfile?.homeAddress || ""
  );
  const [allergies, setAllergies] = useState(
    (guardianData?.medicalProfile?.allergies || []).join(", ")
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const handleSave = async () => {
    setBusy(true);
    setFeedback("");
    try {
      const res = await shongiApi<{ profile?: AuthProfile }>("/api/auth/profile", {
        method: "PATCH",
        body: {
          displayName: displayName.trim() || profile?.displayName,
          phone: phone.trim(),
          language: prefs.language,
        },
      });
      if (res.profile) updateLocalProfile(res.profile);

      await shongiApi("/api/guardian/medical-profile", {
        method: "PUT",
        body: {
          bloodGroup: bloodGroup.trim(),
          homeAddress: homeAddress.trim(),
          allergies: allergies
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          conditions: guardianData?.medicalProfile?.conditions || [],
        },
      });
      await refreshData({ silent: true });
      setFeedback(
        isBengali ? "প্রোফাইল সংরক্ষিত হয়েছে।" : "Profile saved."
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={isBengali ? "প্রোফাইল ও স্বাচ্ছন্দ্য" : "Profile & Comfort"}
      />

      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        baseBottomPadding={tabBottomPad}
      >
        <ShongiText size={26} weight="800">
          {isBengali ? "প্রোফাইল ও স্বাচ্ছন্দ্য" : "Profile & Comfort"}
        </ShongiText>

        <ShongiCard tone="white">
          <ShongiText size={17} weight="700">
            {isBengali ? "ভাষা ও পড়ার স্বাচ্ছন্দ্য" : "Language & Accessibility"}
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
              { key: "normal", label: isBengali ? "স্বাভাবিক" : "Normal" },
              { key: "large", label: isBengali ? "বড় (A+)" : "Large (A+)" },
              {
                key: "extra_large",
                label: isBengali ? "অতিরিক্ত বড়" : "Extra Large",
              },
            ]}
            selectedKey={prefs.textScaleTier}
            onSelect={(tier) => setTextScaleTier(tier)}
          />
          <View style={styles.toggleRow}>
            <ShongiText size={15} weight="600" style={{ flex: 1 }}>
              {isBengali ? "উচ্চ কনট্রাস্ট" : "High contrast mode"}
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
              {isBengali ? "কম অ্যানিমেশন" : "Reduce motion"}
            </ShongiText>
            <Switch
              value={Boolean(prefs.reducedMotionOverride)}
              onValueChange={(v) => setReducedMotionOverride(v)}
              trackColor={{ false: palette.borderStrong, true: palette.orange }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={styles.toggleRow}>
            <ShongiText size={15} weight="600" style={{ flex: 1 }}>
              {isBengali ? "জোরে পড়ে শোনানো" : "Read aloud (TTS)"}
            </ShongiText>
            <Switch
              value={prefs.readAloudEnabled}
              onValueChange={setReadAloudEnabled}
              trackColor={{ false: palette.borderStrong, true: palette.orange }}
              thumbColor="#FFFFFF"
            />
          </View>
        </ShongiCard>

        <ShongiCard tone="white">
          <ShongiText size={17} weight="700">
            {isBengali ? "ব্যক্তিগত ও জরুরি তথ্য" : "Personal & Emergency Profile"}
          </ShongiText>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder={isBengali ? "ডাকনাম" : "Display name"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <TextInput
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder={isBengali ? "ফোন নম্বর" : "Phone number"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <TextInput
            value={bloodGroup}
            onChangeText={setBloodGroup}
            placeholder={isBengali ? "রক্তের গ্রুপ (যেমন: B+)" : "Blood group (e.g. B+)"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <TextInput
            value={allergies}
            onChangeText={setAllergies}
            placeholder={isBengali ? "অ্যালার্জি (কমা দিয়ে)" : "Allergies (comma separated)"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <TextInput
            value={homeAddress}
            onChangeText={setHomeAddress}
            placeholder={isBengali ? "বাড়ির ঠিকানা (জরুরি SOS-এর জন্য)" : "Home address (for Emergency SOS)"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          {feedback ? (
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          ) : null}
          <ShongiButton
            label={isBengali ? "সংরক্ষণ করুন" : "Save changes"}
            onPress={handleSave}
            loading={busy}
            size="lg"
          />
        </ShongiCard>

        <ShongiButton
          testID="parent-sign-out-btn"
          label={isBengali ? "সাইন আউট করুন" : "Sign out"}
          onPress={async () => {
            await signOut();
            router.replace("/(auth)/welcome" as never);
          }}
          variant="danger"
          icon="log-out-outline"
        />
      </KeyboardAwareScrollView>

      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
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
    paddingVertical: 4,
  },
  input: {
    minHeight: 50,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 16,
  },
});
