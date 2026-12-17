import React, { useState } from "react";
import {
  RefreshControl,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { formatTimeInTimezone, type NotificationPreset } from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SHONGI_SPACING } from "@/theme/tokens";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";

export default function CaregiverAlertsScreen() {
  const { profile, caregiverData, refreshData } = useAuth();
  const { palette, prefs, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const [refreshing, setRefreshing] = useState(false);
  const [preset, setPreset] = useState<NotificationPreset>("balanced");
  const [quietHours, setQuietHours] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const notifications = caregiverData?.notifications ?? [];
  const firstParentId = caregiverData?.parents?.[0]?.guardian.id || "";
  const cgTz = profile?.timezone || "Asia/Dhaka";

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData({ silent: true });
    } finally {
      setRefreshing(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    await shongiApi(`/api/notifications/${id}/read`, { method: "POST" });
    await refreshData({ silent: true });
  };

  const handleSavePreset = async (nextPreset: NotificationPreset) => {
    setPreset(nextPreset);
    if (!firstParentId) return;
    setBusy(true);
    try {
      await shongiApi("/api/notifications/preferences", {
        method: "PUT",
        body: {
          guardianId: firstParentId,
          routineMode: nextPreset === "essential" ? "digest" : "immediate",
          quietHoursEnabled: quietHours,
          quietStartHhmm: "22:30",
          quietEndHhmm: "07:00",
          preset: nextPreset,
          emergencyBypassQuiet: true, // SOS ALWAYS bypasses quiet hours
        },
      });
      setFeedback(
        isBengali
          ? "নোটিফিকেশন পছন্দ সংরক্ষিত হয়েছে (জরুরি SOS সবসময় চালু থাকবে)।"
          : "Notification preset saved (Emergency SOS always bypasses quiet hours)."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSelfTest = async () => {
    setBusy(true);
    try {
      await shongiApi("/api/notifications/self-test", { method: "POST" });
      await refreshData({ silent: true });
      setFeedback(
        isBengali ? "টেস্ট নোটিফিকেশন পাঠানো হয়েছে।" : "Self-test notification dispatched."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        subtitle={isBengali ? "সতর্কতা ও নোটিফিকেশন" : "Alerts & Notifications"}
      />

      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        baseBottomPadding={tabBottomPad}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={palette.orange}
          />
        }
      >
        <ShongiText size={26} weight="800">
          {isBengali ? "সতর্কতা ও পছন্দ" : "Alerts & Preferences"}
        </ShongiText>

        {feedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          </ShongiCard>
        ) : null}

        <ShongiCard tone="white">
          <ShongiText size={17} weight="800">
            {isBengali ? "নোটিফিকেশন প্রিসেট" : "Notification Preset"}
          </ShongiText>
          <SlidingSegmentTrack
            items={[
              { key: "essential" as NotificationPreset, label: isBengali ? "জরুরি" : "Essential" },
              { key: "balanced" as NotificationPreset, label: isBengali ? "সুষম" : "Balanced" },
              { key: "detailed" as NotificationPreset, label: isBengali ? "বিস্তারিত" : "Detailed" },
            ]}
            selectedKey={preset}
            onSelect={handleSavePreset}
          />
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <ShongiText size={15} weight="600">
                {isBengali ? "রাতের শান্ত সময় (১০:৩০–৭:০০)" : "Quiet hours (22:30–07:00)"}
              </ShongiText>
              <ShongiText size={12} color={palette.inkSecondary}>
                {isBengali
                  ? "জরুরি SOS সতর্কতা কখনোই মিউট হবে না।"
                  : "Emergency SOS alerts ALWAYS bypass quiet hours."}
              </ShongiText>
            </View>
            <Switch
              value={quietHours}
              onValueChange={setQuietHours}
              trackColor={{ false: palette.borderStrong, true: palette.orange }}
              thumbColor="#FFFFFF"
            />
          </View>
          <ShongiButton
            testID="alerts-self-test-btn"
            label={isBengali ? "টেস্ট নোটিফিকেশন পাঠান" : "Send Self-Test Notification"}
            onPress={handleSelfTest}
            loading={busy}
            variant="secondary"
          />
        </ShongiCard>

        {notifications.length === 0 ? (
          <ShongiCard tone="muted">
            <ShongiText size={15} color={palette.inkSecondary}>
              {isBengali ? "কোনো সতর্কতা নেই।" : "No alerts yet."}
            </ShongiText>
          </ShongiCard>
        ) : (
          notifications.map((n) => (
            <ShongiCard
              key={n.id}
              tone={
                n.priority === "urgent"
                  ? "danger"
                  : !n.readAtUtc
                    ? "peach"
                    : "white"
              }
            >
              <View style={styles.rowBetween}>
                <ShongiBadge
                  label={n.category}
                  tone={n.priority === "urgent" ? "danger" : "orange"}
                />
                <ShongiText size={12} color={palette.inkMuted}>
                  {formatTimeInTimezone(n.createdAtUtc, cgTz, prefs.language)}
                </ShongiText>
              </View>
              <ShongiText size={16} weight="800">
                {isBengali ? n.titleBn : n.titleEn}
              </ShongiText>
              <ShongiText size={14} color={palette.inkSecondary}>
                {isBengali ? n.bodyBn : n.bodyEn}
              </ShongiText>
              {!n.readAtUtc ? (
                <ShongiButton
                  testID={`notif-read-${n.id}`}
                  label={isBengali ? "পড়েছি" : "Mark read"}
                  onPress={() => handleMarkRead(n.id)}
                  variant="secondary"
                />
              ) : null}
            </ShongiCard>
          ))
        )}
      </KeyboardAwareScrollView>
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
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
});
