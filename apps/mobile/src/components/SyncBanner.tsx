import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { formatLastSyncedLabel } from "@shongi/shared";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import { ShongiText } from "./ShongiUI";
import type { RealtimeTransportState } from "@/lib/realtime-mobile";

export function SyncBanner({
  isOnline,
  realtimeState,
  lastSyncedAt,
  pendingOfflineCount,
  onSyncNow,
}: {
  isOnline: boolean;
  realtimeState: RealtimeTransportState;
  lastSyncedAt: string | null;
  pendingOfflineCount: number;
  onSyncNow?: () => void;
}) {
  const { palette, prefs, isBengali } = useA11yTheme();

  if (isOnline && pendingOfflineCount === 0 && realtimeState === "sse") {
    return null;
  }

  const isOffline = !isOnline || realtimeState === "offline";
  const bg = isOffline
    ? palette.pendingAmberBg
    : pendingOfflineCount > 0
      ? palette.surfacePeach
      : palette.surfaceMuted;
  const border = isOffline
    ? palette.pendingAmberBorder
    : pendingOfflineCount > 0
      ? palette.orangePeach
      : palette.border;
  const tint = isOffline
    ? palette.pendingAmber
    : pendingOfflineCount > 0
      ? palette.orange
      : palette.inkSecondary;

  const syncedText = formatLastSyncedLabel(
    lastSyncedAt,
    "Asia/Dhaka",
    prefs.language
  );
  const message = isOffline
    ? isBengali
      ? `অফলাইন · সংরক্ষিত তথ্য দেখানো হচ্ছে (${syncedText})`
      : `Offline · showing saved data (${syncedText})`
    : pendingOfflineCount > 0
      ? isBengali
        ? `${pendingOfflineCount}টি কাজ সিঙ্ক হওয়ার অপেক্ষায়`
        : `${pendingOfflineCount} queued update(s) waiting to sync`
      : isBengali
        ? `সংযোগ পুনরায় স্থাপন করা হচ্ছে · ${syncedText}`
        : `Reconnecting live sync · ${syncedText}`;

  return (
    <View style={[styles.wrap, { backgroundColor: bg, borderColor: border }]}>
      <Ionicons
        name={isOffline ? "cloud-offline-outline" : "sync-outline"}
        size={18}
        color={tint}
      />
      <ShongiText size={13} weight="600" color={tint} style={{ flex: 1 }}>
        {message}
      </ShongiText>
      {onSyncNow && isOnline ? (
        <Pressable
          onPress={onSyncNow}
          accessibilityRole="button"
          accessibilityLabel={isBengali ? "এখন সিঙ্ক করুন" : "Sync now"}
          style={[styles.btn, { borderColor: tint }]}
        >
          <ShongiText size={12} weight="700" color={tint}>
            {isBengali ? "সিঙ্ক" : "Sync"}
          </ShongiText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: SHONGI_SPACING.md,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
    marginBottom: SHONGI_SPACING.md,
  },
  btn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
});
