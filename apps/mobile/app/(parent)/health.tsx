import React, { useState } from "react";
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import * as Crypto from "expo-crypto";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi, ShongiApiError } from "@/lib/api-client";
import { enqueueOfflineAction } from "@/lib/encrypted-offline-store";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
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
import {
  formatTimeInTimezone,
  getMobileCopy,
  toBanglaDigits,
  type MealAdequacy,
  type MealSlot,
} from "@shongi/shared";

export default function ParentHealthScreen() {
  const { profile, guardianData, isOnline, refreshData } = useAuth();
  const { palette, prefs, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const copy = getMobileCopy(prefs.language);

  const [sosOpen, setSosOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [mealSlot, setMealSlot] = useState<MealSlot>("lunch");
  const [adequacy, setAdequacy] = useState<MealAdequacy>("full");
  const [foodNote, setFoodNote] = useState("");
  const [mealBusy, setMealBusy] = useState(false);

  const [sugarVal, setSugarVal] = useState("");
  const [sugarTiming, setSugarTiming] = useState<
    "Fasting" | "After Meal" | "Bedtime"
  >("Fasting");
  const [sugarBusy, setSugarBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const tz = profile?.timezone || "Asia/Dhaka";

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData({ silent: true });
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogMeal = async () => {
    if (!profile) return;
    setMealBusy(true);
    setFeedback("");
    setError("");
    const body = {
      mealSlot,
      adequacy,
      foodNote: foodNote.trim() || undefined,
    };
    try {
      await shongiApi("/api/guardian/meals", { method: "POST", body });
      setFoodNote("");
      await refreshData({ silent: true });
      setFeedback(
        isBengali ? "খাবারের তথ্য সংরক্ষিত হয়েছে।" : "Meal check-in saved."
      );
    } catch (err) {
      if (!isOnline || (err instanceof ShongiApiError && err.isNetworkError)) {
        await enqueueOfflineAction({
          accountId: profile.id,
          kind: "meal_log",
          endpoint: "/api/guardian/meals",
          body,
          idempotencyKey: Crypto.randomUUID(),
        });
        setFeedback(copy.common.pendingSync);
      } else {
        setError(err instanceof Error ? err.message : "Could not save meal.");
      }
    } finally {
      setMealBusy(false);
    }
  };

  const handleAddSugar = async () => {
    if (!profile) return;
    const mmol = Number.parseFloat(sugarVal.trim());
    if (!Number.isFinite(mmol) || mmol < 1 || mmol > 35) {
      setError(
        isBengali
          ? "সঠিক রক্তের শর্করা লিখুন (১–৩৫ mmol/L)।"
          : "Enter a valid blood sugar value between 1 and 35 mmol/L."
      );
      return;
    }
    setSugarBusy(true);
    setFeedback("");
    setError("");
    const body = { mmol, timing: sugarTiming };
    try {
      await shongiApi("/api/guardian/sugar", { method: "POST", body });
      setSugarVal("");
      await refreshData({ silent: true });
      setFeedback(
        isBengali
          ? "রক্তের শর্করার রিডিং সংরক্ষিত হয়েছে।"
          : "Blood sugar reading saved."
      );
    } catch (err) {
      if (!isOnline || (err instanceof ShongiApiError && err.isNetworkError)) {
        await enqueueOfflineAction({
          accountId: profile.id,
          kind: "sugar_reading",
          endpoint: "/api/guardian/sugar",
          body,
          idempotencyKey: Crypto.randomUUID(),
        });
        setFeedback(copy.common.pendingSync);
      } else {
        setError(err instanceof Error ? err.message : "Could not save reading.");
      }
    } finally {
      setSugarBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={copy.parentTabs.health}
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
          {isBengali ? "স্বাস্থ্য, খাবার ও শর্করা" : "Health, Meals & Blood Sugar"}
        </ShongiText>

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

        {/* Meal Check-In Card */}
        <ShongiCard tone="peach">
          <ShongiText size={19} weight="800">
            {isBengali ? "খাবারের খোঁজ দিন" : "Meal Check-in"}
          </ShongiText>
          <SlidingSegmentTrack
            items={[
              { key: "breakfast" as MealSlot, label: copy.guardian.mealSlots.breakfast },
              { key: "lunch" as MealSlot, label: copy.guardian.mealSlots.lunch },
              { key: "dinner" as MealSlot, label: copy.guardian.mealSlots.dinner },
              { key: "snack" as MealSlot, label: copy.guardian.mealSlots.snack },
            ]}
            selectedKey={mealSlot}
            onSelect={setMealSlot}
          />

          <View style={styles.chipRow}>
            {(["full", "light", "skipped", "unsure"] as MealAdequacy[]).map(
              (a) => {
                const active = adequacy === a;
                return (
                  <Pressable
                    key={a}
                    testID={`meal-adequacy-${a}`}
                    onPress={() => setAdequacy(a)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? palette.orange
                          : palette.surface,
                        borderColor: active ? palette.orange : palette.border,
                      },
                    ]}
                  >
                    <ShongiText
                      size={14}
                      weight="700"
                      color={active ? "#FFFFFF" : palette.ink}
                    >
                      {copy.guardian.mealAdequacy[a]}
                    </ShongiText>
                  </Pressable>
                );
              }
            )}
          </View>

          <TextInput
            testID="meal-note-input"
            value={foodNote}
            onChangeText={setFoodNote}
            placeholder={
              isBengali
                ? "কী খেলেন? (যেমন: ভাত, মাছের ঝোল, ডাল)"
                : "What did you eat? (e.g. rice, fish curry, dal)"
            }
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
          <ShongiButton
            testID="meal-save-btn"
            label={isBengali ? "খাবারের তথ্য সংরক্ষণ করুন" : "Save Meal Check-in"}
            onPress={handleLogMeal}
            loading={mealBusy}
            size="lg"
          />
        </ShongiCard>

        {/* Blood Sugar Card */}
        <ShongiCard tone="white">
          <ShongiText size={19} weight="800">
            {isBengali ? "রক্তের শর্করা (mmol/L)" : "Blood Sugar (mmol/L)"}
          </ShongiText>
          <SlidingSegmentTrack
            items={[
              { key: "Fasting", label: isBengali ? "খালি পেটে" : "Fasting" },
              { key: "After Meal", label: isBengali ? "খাওয়ার পরে" : "After Meal" },
              { key: "Bedtime", label: isBengali ? "ঘুমানোর আগে" : "Bedtime" },
            ]}
            selectedKey={sugarTiming}
            onSelect={(t) =>
              setSugarTiming(t as "Fasting" | "After Meal" | "Bedtime")
            }
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              testID="sugar-mmol-input"
              value={sugarVal}
              onChangeText={setSugarVal}
              keyboardType="decimal-pad"
              placeholder="6.8"
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
            <ShongiButton
              testID="sugar-save-btn"
              label={isBengali ? "সংরক্ষণ" : "Log Sugar"}
              onPress={handleAddSugar}
              loading={sugarBusy}
            />
          </View>

          {(guardianData?.sugarReadings ?? []).slice(0, 5).map((r) => (
            <View
              key={r.id}
              style={[styles.recordRow, { borderColor: palette.border }]}
            >
              <ShongiText size={16} weight="800" color={palette.orange}>
                {isBengali ? toBanglaDigits(r.mmol.toFixed(1)) : r.mmol.toFixed(1)}{" "}
                mmol/L
              </ShongiText>
              <ShongiText size={13} color={palette.inkSecondary}>
                {r.timing} · {formatTimeInTimezone(r.recordedAtUtc, tz, prefs.language)}
              </ShongiText>
            </View>
          ))}
        </ShongiCard>

        {/* Today's Meals Log */}
        {(guardianData?.meals ?? []).length > 0 ? (
          <View style={{ gap: 8 }}>
            <ShongiText size={18} weight="800">
              {isBengali ? "আজকের খাবারের তালিকা" : "Logged Today"}
            </ShongiText>
            {(guardianData?.meals ?? []).map((m) => (
              <ShongiCard key={m.id} tone="white">
                <View style={styles.rowBetween}>
                  <ShongiText size={16} weight="700">
                    {copy.guardian.mealSlots[m.mealSlot]}
                  </ShongiText>
                  <ShongiBadge
                    label={copy.guardian.mealAdequacy[m.adequacy]}
                    tone={m.adequacy === "skipped" ? "pending" : "confirmed"}
                  />
                </View>
                {m.foodNote ? (
                  <ShongiText size={14} color={palette.inkSecondary}>
                    {m.foodNote}
                  </ShongiText>
                ) : null}
              </ShongiCard>
            ))}
          </View>
        ) : null}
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
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: "center",
  },
  input: {
    minHeight: 50,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  recordRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
