import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import * as Crypto from "expo-crypto";
import { Ionicons } from "@expo/vector-icons";
import type { DailyMoodLevel, TodayHubPayload } from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi, ShongiApiError } from "@/lib/api-client";
import { enqueueOfflineAction } from "@/lib/encrypted-offline-store";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { ShongiBadge, ShongiButton, ShongiCard, ShongiText } from "./ShongiUI";
import { SHONGI_RADII } from "@/theme/tokens";

/**
 * Lazy-loaded Family Moments, Mood Check-in & Living Family Garden panel on
 * Parent Today. Fetches AFTER the priority medicine hero is already interactive
 * so elderly users never wait behind entertainment or secondary widgets.
 */
export function TodayEmotionalPanel() {
  const { profile, isOnline } = useAuth();
  const { palette, isBengali } = useA11yTheme();
  const [hub, setHub] = useState<TodayHubPayload | null>(null);
  const [sendingLove, setSendingLove] = useState(false);
  const [loveFeedback, setLoveFeedback] = useState("");
  const [moodFeedback, setMoodFeedback] = useState("");

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      Promise.resolve(shongiApi<TodayHubPayload>("/api/today/hub"))
        .then((data) => {
          if (active && data) setHub(data);
        })
        .catch(() => undefined);
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const latestMoment = hub?.moments?.[0] ?? null;
  const firstFamilyMember = hub?.familyCircle?.[0] ?? null;

  const handleSendLove = async () => {
    const targetId =
      latestMoment && latestMoment.senderId !== profile?.id
        ? latestMoment.senderId
        : firstFamilyMember?.userId;
    if (!targetId) return;
    setSendingLove(true);
    setLoveFeedback("");
    try {
      await shongiApi("/api/today/moments", {
        method: "POST",
        body: {
          recipientId: targetId,
          momentType: "love",
          messageText: isBengali
            ? "অনেক ভালোবাসা ও দোয়া রইলো।"
            : "Sending lots of love your way.",
          idempotencyKey: Crypto.randomUUID(),
        },
      });
      setLoveFeedback(isBengali ? "ভালোবাসা পাঠানো হয়েছে!" : "Love sent!");
    } catch {
      setLoveFeedback(
        isBengali ? "পাঠানো যায়নি — আবার চেষ্টা করুন।" : "Could not send — retry."
      );
    } finally {
      setSendingLove(false);
    }
  };

  const handleMood = async (moodLevel: DailyMoodLevel) => {
    if (!profile) return;
    const body = { moodLevel, isShared: true };
    try {
      await shongiApi("/api/today/mood", { method: "POST", body });
      setMoodFeedback(
        isBengali ? "আজকের মনের অবস্থা সংরক্ষিত হয়েছে।" : "Mood saved."
      );
    } catch (err) {
      if (!isOnline || (err instanceof ShongiApiError && err.isNetworkError)) {
        await enqueueOfflineAction({
          accountId: profile.id,
          kind: "mood_log",
          endpoint: "/api/today/mood",
          body,
          idempotencyKey: Crypto.randomUUID(),
        });
        setMoodFeedback(
          isBengali ? "অফলাইনে সংরক্ষিত হয়েছে।" : "Saved offline."
        );
      }
    }
  };

  return (
    <View style={{ gap: 12 }}>
      {/* Family Moments Signature Card */}
      <ShongiCard tone="peach">
        <View style={styles.rowBetween}>
          <ShongiBadge
            label={isBengali ? "আপনার জন্য একটু ভালোবাসা" : "A LITTLE LOVE"}
            tone="orange"
          />
          <Ionicons name="heart" size={22} color={palette.orange} />
        </View>
        {latestMoment ? (
          <>
            <ShongiText size={18} weight="800">
              {isBengali
                ? `${latestMoment.senderName} আপনাকে ভালোবাসা পাঠিয়েছেন।`
                : `${latestMoment.senderName} sent you a ${latestMoment.momentType.replace("_", " ")}.`}
            </ShongiText>
            {latestMoment.messageText ? (
              <ShongiText size={15} color={palette.inkSecondary}>
                “{latestMoment.messageText}”
              </ShongiText>
            ) : null}
          </>
        ) : (
          <ShongiText size={17} weight="700">
            {firstFamilyMember
              ? isBengali
                ? `${firstFamilyMember.displayName}-কে একটু ভালোবাসা পাঠান।`
                : `Make ${firstFamilyMember.displayName}'s day with a little love.`
              : isBengali
                ? "পরিবারের সাথে ভালোবাসার মুহূর্ত ভাগ করে নিন।"
                : "Bring your family closer with warm daily moments."}
          </ShongiText>
        )}

        {firstFamilyMember || latestMoment ? (
          <ShongiButton
            testID="today-send-love-btn"
            label={
              latestMoment
                ? isBengali
                  ? "ভালোবাসা ফিরিয়ে দিন"
                  : "Send love back"
                : isBengali
                  ? "ভালোবাসা পাঠান"
                  : "Send love"
            }
            onPress={handleSendLove}
            loading={sendingLove}
            icon="heart-outline"
          />
        ) : null}
        {loveFeedback ? (
          <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
            {loveFeedback}
          </ShongiText>
        ) : null}
      </ShongiCard>

      {/* Gentle Mood Check-in */}
      <ShongiCard tone="white">
        <ShongiText size={17} weight="800">
          {isBengali ? "আজ মনটা কেমন লাগছে?" : "How are you feeling today?"}
        </ShongiText>
        <View style={styles.moodRow}>
          {(
            [
              ["great", "খুব ভালো", "Great"],
              ["good", "ভালো", "Good"],
              ["okay", "মোটামুটি", "Okay"],
              ["sad", "মন খারাপ", "Low"],
            ] as const
          ).map(([level, bn, en]) => (
            <Pressable
              key={level}
              testID={`mood-btn-${level}`}
              onPress={() => handleMood(level)}
              style={[
                styles.moodChip,
                {
                  backgroundColor: palette.surfaceMuted,
                  borderColor: palette.border,
                },
              ]}
            >
              <ShongiText size={14} weight="700">
                {isBengali ? bn : en}
              </ShongiText>
            </Pressable>
          ))}
        </View>
        {moodFeedback ? (
          <ShongiText size={13} weight="700" color={palette.confirmedGreen}>
            {moodFeedback}
          </ShongiText>
        ) : null}
      </ShongiCard>

      {/* Living Family Garden Summary */}
      {hub?.garden ? (
        <ShongiCard tone="confirmed">
          <View style={styles.rowBetween}>
            <ShongiText size={17} weight="800" color={palette.confirmedGreen}>
              {isBengali ? "আমাদের পারিবারিক বাগান" : "Living Family Garden"}
            </ShongiText>
            <ShongiBadge label={`Stage ${hub.garden.stage}/5`} tone="confirmed" />
          </View>
          <ShongiText size={14} color={palette.inkSecondary}>
            {isBengali
              ? `ফুল: ${hub.garden.flowersCount} · পাতা: ${hub.garden.leavesCount} · ভালোবাসা: ${hub.garden.heartsCount}`
              : `Flowers: ${hub.garden.flowersCount} · Leaves: ${hub.garden.leavesCount} · Hearts: ${hub.garden.heartsCount}`}
          </ShongiText>
        </ShongiCard>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  moodRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  moodChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: "center",
  },
});
