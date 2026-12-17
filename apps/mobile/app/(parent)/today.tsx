import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import * as Crypto from "expo-crypto";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  deriveDoseState,
  formatDateInTimezone,
  formatTimeInTimezone,
  getGreetingPeriod,
  getMobileCopy,
  toBanglaDigits,
  type DoseOccurrence,
} from "@shongi/shared";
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
} from "@/components/ShongiUI";
import { SyncBanner } from "@/components/SyncBanner";
import { SosSheet } from "@/components/SosSheet";
import { TodayEmotionalPanel } from "@/components/TodayEmotionalPanel";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

type DoseActionFeedback =
  | { state: "idle" }
  | { state: "saving"; doseId: string; label: string }
  | { state: "saved"; doseId: string; label: string }
  | { state: "corrected"; doseId: string; label: string }
  | { state: "queued"; doseId: string; label: string }
  | {
      state: "failed";
      doseId: string;
      action: "take" | "skip" | "snooze" | "undo";
      idempotencyKey: string;
      message: string;
    };

export default function ParentTodayScreen() {
  const router = useRouter();
  const {
    profile,
    guardianData,
    isOnline,
    realtimeState,
    lastSyncedAt,
    pendingOfflineCount,
    refreshData,
    flushOfflineQueue,
  } = useAuth();
  const { palette, prefs, isBengali, speak, reducedMotion } = useA11yTheme();
  const copy = getMobileCopy(prefs.language);

  const [refreshing, setRefreshing] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [inFlightDoseId, setInFlightDoseId] = useState<string | null>(null);
  const [doseFeedback, setDoseFeedback] = useState<DoseActionFeedback>({
    state: "idle",
  });
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [checkInMessage, setCheckInMessage] = useState("");
  const lastIdempotencyKeyRef = useRef<Map<string, string>>(new Map());

  const tz = profile?.timezone || "Asia/Dhaka";
  const greetingPeriod = getGreetingPeriod(new Date(), tz);
  const greetingText =
    greetingPeriod === "morning"
      ? copy.guardian.greetingMorning
      : greetingPeriod === "afternoon"
        ? copy.guardian.greetingAfternoon
        : greetingPeriod === "evening"
          ? copy.guardian.greetingEvening
          : copy.guardian.greetingNight;

  const formattedDate = formatDateInTimezone(new Date(), tz, prefs.language);
  const doses = useMemo(() => guardianData?.doses ?? [], [guardianData?.doses]);

  const enrichedDoses = useMemo(() => {
    const nowMs = Date.now();
    return doses.map((d) => ({
      ...d,
      computedState: d.derivedState || deriveDoseState(d, nowMs),
    }));
  }, [doses]);

  const priorityDose = useMemo(() => {
    const overdue = enrichedDoses.find((d) => d.computedState === "overdue");
    if (overdue) return overdue;
    const upcoming = enrichedDoses.find(
      (d) => d.computedState === "upcoming" || d.computedState === "snoozed"
    );
    if (upcoming) return upcoming;
    return enrichedDoses[0] ?? null;
  }, [enrichedDoses]);

  const takenCount = enrichedDoses.filter((d) => d.status === "taken").length;
  const totalCount = enrichedDoses.length;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await flushOfflineQueue();
      await refreshData({ silent: true });
    } finally {
      setRefreshing(false);
    }
  }, [flushOfflineQueue, refreshData]);

  const runDoseAction = useCallback(
    async (
      dose: DoseOccurrence,
      action: "take" | "skip" | "snooze" | "undo",
      existingKey?: string
    ) => {
      if (!profile) return;
      if (inFlightDoseId === dose.id) return; // Repeat-tap lock

      const mapKey = `${dose.id}:${action}`;
      const idempotencyKey =
        existingKey ||
        lastIdempotencyKeyRef.current.get(mapKey) ||
        Crypto.randomUUID();
      lastIdempotencyKeyRef.current.set(mapKey, idempotencyKey);

      setInFlightDoseId(dose.id);
      setDoseFeedback({
        state: "saving",
        doseId: dose.id,
        label: isBengali ? "সংরক্ষণ করা হচ্ছে..." : "Saving...",
      });

      const body: Record<string, unknown> = {
        action,
        source: action === "undo" ? "guardian_correction" : "guardian_tap",
        idempotencyKey,
        ...(action === "snooze" ? { snoozeMinutes: 30 } : {}),
      };

      try {
        await shongiApi<{ occurrence: DoseOccurrence }>(
          `/api/guardian/doses/${dose.id}/action`,
          {
            method: "POST",
            body,
            retries: 0,
          }
        );
        lastIdempotencyKeyRef.current.delete(mapKey);
        await refreshData({ silent: true });
        if (!reducedMotion) {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          ).catch(() => undefined);
        }
        if (action === "undo") {
          setDoseFeedback({
            state: "corrected",
            doseId: dose.id,
            label: isBengali
              ? `${dose.labelSnapshot} পূর্বাবস্থায় ফেরানো হয়েছে।`
              : `${dose.labelSnapshot} restored to pending.`,
          });
        } else if (action === "take") {
          setDoseFeedback({
            state: "saved",
            doseId: dose.id,
            label: isBengali
              ? `${dose.labelSnapshot} খাওয়া সংরক্ষিত হয়েছে।`
              : `${dose.labelSnapshot} marked taken and saved.`,
          });
        } else if (action === "snooze") {
          setDoseFeedback({
            state: "saved",
            doseId: dose.id,
            label: isBengali
              ? "৩০ মিনিট পরে আবার মনে করিয়ে দেওয়া হবে।"
              : "We will remind you again in 30 minutes.",
          });
        } else {
          setDoseFeedback({
            state: "saved",
            doseId: dose.id,
            label: isBengali
              ? `${dose.labelSnapshot} বাদ দেওয়া হয়েছে।`
              : `${dose.labelSnapshot} marked skipped.`,
          });
        }
      } catch (err) {
        if (
          !isOnline ||
          (err instanceof ShongiApiError && err.isNetworkError)
        ) {
          await enqueueOfflineAction({
            accountId: profile.id,
            kind: "dose_action",
            endpoint: `/api/guardian/doses/${dose.id}/action`,
            body,
            idempotencyKey,
          });
          await refreshData({ silent: true });
          setDoseFeedback({
            state: "queued",
            doseId: dose.id,
            label: isBengali
              ? "ইন্টারনেট নেই — কাজটি সংরক্ষিত আছে, সংযোগ ফিরলেই সিঙ্ক হবে।"
              : "Queued offline — will sync automatically when online.",
          });
        } else {
          setDoseFeedback({
            state: "failed",
            doseId: dose.id,
            action,
            idempotencyKey,
            message:
              err instanceof Error
                ? err.message
                : isBengali
                  ? "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।"
                  : "Could not save. Please tap Retry.",
          });
        }
      } finally {
        setInFlightDoseId(null);
      }
    },
    [inFlightDoseId, isBengali, isOnline, profile, reducedMotion, refreshData]
  );

  const handleImOkayCheckIn = async () => {
    if (!profile || checkInBusy) return;
    setCheckInBusy(true);
    setCheckInMessage("");
    const idempotencyKey = Crypto.randomUUID();
    try {
      await shongiApi("/api/guardian/check-ins", {
        method: "POST",
        body: {
          kind: "im_okay",
          mood: "good",
          note: isBengali ? "আমি আজ ভালো আছি" : "I am doing okay today",
          idempotencyKey,
        },
      });
      await refreshData({ silent: true });
      setCheckInMessage(
        isBengali
          ? "আপনার খোঁজ পরিবারকে জানানো হয়েছে।"
          : "Your family has been updated that you are okay."
      );
    } catch (err) {
      if (!isOnline || (err instanceof ShongiApiError && err.isNetworkError)) {
        await enqueueOfflineAction({
          accountId: profile.id,
          kind: "check_in",
          endpoint: "/api/guardian/check-ins",
          body: {
            kind: "im_okay",
            mood: "good",
            note: isBengali ? "আমি আজ ভালো আছি" : "I am doing okay today",
          },
          idempotencyKey,
        });
        setCheckInMessage(
          isBengali
            ? "অফলাইনে সংরক্ষিত হয়েছে — ইন্টারনেট এলেই সিঙ্ক হবে।"
            : "Saved offline — will sync when connected."
        );
      } else {
        setCheckInMessage(
          isBengali ? "সংরক্ষণ করা যায়নি।" : "Could not send check-in."
        );
      }
    } finally {
      setCheckInBusy(false);
    }
  };

  const handleReadMyDay = () => {
    const name = profile?.displayName || "";
    const summary = isBengali
      ? `${greetingText} ${name}। আজ ${formattedDate}। আপনার আজ মোট ${toBanglaDigits(totalCount)}টি ওষুধের মধ্যে ${toBanglaDigits(takenCount)}টি খাওয়া হয়েছে। ${priorityDose ? `পরবর্তী ওষুধ ${priorityDose.labelSnapshot}, সময় ${toBanglaDigits(priorityDose.scheduledTime)}।` : "আজকের কোনো বাকি ওষুধ নেই।"}`
      : `${greetingText}, ${name}. Today is ${formattedDate}. You have confirmed ${takenCount} of ${totalCount} scheduled medicines. ${priorityDose ? `Next is ${priorityDose.labelSnapshot} at ${priorityDose.scheduledTime}.` : "No medicines are pending right now."}`;
    speak(summary, prefs.language);
  };

  const primaryFamilyContact =
    guardianData?.emergencyContacts?.find((c) => c.isPrimary) ||
    guardianData?.emergencyContacts?.[0] ||
    null;

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={formattedDate}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={palette.orange}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <SyncBanner
          isOnline={isOnline}
          realtimeState={realtimeState}
          lastSyncedAt={lastSyncedAt}
          pendingOfflineCount={pendingOfflineCount}
          onSyncNow={onRefresh}
        />

        {/* Active SOS status bar if Guardian currently has an active SOS */}
        {guardianData?.activeSos ? (
          <Pressable onPress={() => setSosOpen(true)}>
            <ShongiCard tone="danger">
              <View style={styles.rowBetween}>
                <ShongiBadge
                  label={
                    guardianData.activeSos.isTest
                      ? isBengali
                        ? "সক্রিয় টেস্ট এসওএস"
                        : "Active Test SOS"
                      : isBengali
                        ? "সক্রিয় জরুরি এসওএস"
                        : "Active SOS"
                  }
                  tone="danger"
                />
                <ShongiText size={13} weight="700" color={palette.sosRed}>
                  {isBengali ? "পরিচালনা করুন →" : "Manage →"}
                </ShongiText>
              </View>
            </ShongiCard>
          </Pressable>
        ) : null}

        {/* Warm Greeting */}
        <View style={styles.greetingBlock}>
          <ShongiText size={28} weight="800">
            {greetingText},{" "}
            {profile?.displayName || (isBengali ? "আপনি" : "Friend")}
          </ShongiText>
          <View style={styles.greetingActions}>
            <Pressable
              testID="parent-read-my-day"
              onPress={handleReadMyDay}
              accessibilityRole="button"
              style={[
                styles.softChip,
                {
                  backgroundColor: palette.surfacePeachStrong,
                  borderColor: palette.orangePeach,
                },
              ]}
            >
              <Ionicons
                name="volume-high-outline"
                size={18}
                color={palette.orange}
              />
              <ShongiText size={14} weight="700" color={palette.orange}>
                {isBengali ? "আমার দিনটি শোনাও" : "Read my day"}
              </ShongiText>
            </Pressable>

            <Pressable
              testID="parent-im-okay-btn"
              onPress={handleImOkayCheckIn}
              disabled={checkInBusy}
              accessibilityRole="button"
              style={[
                styles.softChip,
                {
                  backgroundColor: palette.confirmedGreenBg,
                  borderColor: palette.confirmedGreenBorder,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle-outline"
                size={18}
                color={palette.confirmedGreen}
              />
              <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
                {isBengali ? "আমি ভালো আছি" : "I'm okay"}
              </ShongiText>
            </Pressable>
          </View>
          {checkInMessage ? (
            <ShongiText size={14} weight="600" color={palette.confirmedGreen}>
              {checkInMessage}
            </ShongiText>
          ) : null}
        </View>

        {/* Priority Next Medicine Hero Card */}
        {priorityDose ? (
          <ShongiCard
            tone={priorityDose.status === "taken" ? "confirmed" : "peach"}
            style={styles.heroCard}
          >
            <View style={styles.rowBetween}>
              <ShongiBadge
                label={
                  priorityDose.status === "taken"
                    ? isBengali
                      ? "খাওয়া হয়েছে"
                      : "Confirmed"
                    : priorityDose.status === "skipped"
                      ? isBengali
                        ? "বাদ দেওয়া হয়েছে"
                        : "Skipped"
                      : priorityDose.computedState === "overdue"
                        ? isBengali
                          ? "এখনই সময়"
                          : "Due now"
                        : isBengali
                          ? "পরবর্তী ওষুধ"
                          : "Up next"
                }
                tone={
                  priorityDose.status === "taken"
                    ? "confirmed"
                    : priorityDose.computedState === "overdue"
                      ? "pending"
                      : "orange"
                }
              />
              <ShongiText size={16} weight="800" color={palette.ink}>
                {isBengali
                  ? toBanglaDigits(priorityDose.scheduledTime)
                  : priorityDose.scheduledTime}
              </ShongiText>
            </View>

            <ShongiText size={24} weight="800" color={palette.ink}>
              {priorityDose.labelSnapshot}
            </ShongiText>
            <ShongiText size={16} color={palette.inkSecondary}>
              {[
                priorityDose.dosageSnapshot,
                priorityDose.genericNameSnapshot,
                priorityDose.instructionsSnapshot,
              ]
                .filter(Boolean)
                .join(" · ")}
            </ShongiText>

            {priorityDose.status === "taken" && priorityDose.confirmedAtUtc ? (
              <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
                {isBengali ? "সংরক্ষিত সময়: " : "Confirmed at "}
                {formatTimeInTimezone(
                  priorityDose.confirmedAtUtc,
                  tz,
                  prefs.language
                )}
              </ShongiText>
            ) : null}

            {priorityDose.status === "scheduled" ? (
              <View style={{ gap: 10, marginTop: 6 }}>
                <ShongiButton
                  testID="hero-dose-take-btn"
                  label={copy.guardian.tookIt}
                  onPress={() => runDoseAction(priorityDose, "take")}
                  loading={inFlightDoseId === priorityDose.id}
                  disabled={inFlightDoseId !== null}
                  variant="primary"
                  size="hero"
                  icon="checkmark-circle"
                />
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <ShongiButton
                    testID="hero-dose-snooze-btn"
                    label={copy.guardian.remindLater}
                    onPress={() => runDoseAction(priorityDose, "snooze")}
                    disabled={inFlightDoseId !== null}
                    variant="secondary"
                    size="md"
                    style={{ flex: 1 }}
                  />
                  <ShongiButton
                    testID="hero-dose-skip-btn"
                    label={copy.guardian.skipDose}
                    onPress={() => runDoseAction(priorityDose, "skip")}
                    disabled={inFlightDoseId !== null}
                    variant="ghost"
                    size="md"
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            ) : (
              <ShongiButton
                testID="hero-dose-undo-btn"
                label={copy.common.undo}
                onPress={() => runDoseAction(priorityDose, "undo")}
                loading={inFlightDoseId === priorityDose.id}
                disabled={inFlightDoseId !== null}
                variant="secondary"
                size="lg"
                icon="arrow-undo-outline"
              />
            )}
          </ShongiCard>
        ) : (
          <ShongiCard tone="peach">
            <ShongiText size={20} weight="800">
              {isBengali
                ? "আজকের কোনো ওষুধ নির্ধারিত নেই"
                : "No scheduled medicines today"}
            </ShongiText>
            <ShongiText size={15} color={palette.inkSecondary}>
              {isBengali
                ? "প্রেসক্রিপশন স্ক্যান করে বা নতুন ওষুধ যোগ করে সহজেই রিমাইন্ডার চালু করুন।"
                : "Scan a prescription with Osudh Chokh or add a medicine schedule anytime."}
            </ShongiText>
            <ShongiButton
              label={isBengali ? "ওষুধ যোগ করুন" : "Open Medicines"}
              onPress={() => router.push("/(parent)/medicines" as never)}
              variant="primary"
              size="lg"
              icon="medkit-outline"
            />
          </ShongiCard>
        )}

        {/* Explicit Action Feedback Banner */}
        {doseFeedback.state !== "idle" ? (
          <ShongiCard
            tone={
              doseFeedback.state === "failed"
                ? "danger"
                : doseFeedback.state === "queued"
                  ? "peach"
                  : doseFeedback.state === "saving"
                    ? "muted"
                    : "confirmed"
            }
          >
            <ShongiText
              testID="dose-feedback-text"
              size={15}
              weight="700"
              color={
                doseFeedback.state === "failed"
                  ? palette.sosRed
                  : doseFeedback.state === "queued"
                    ? palette.orange
                    : doseFeedback.state === "saving"
                      ? palette.inkSecondary
                      : palette.confirmedGreen
              }
            >
              {doseFeedback.state === "failed"
                ? doseFeedback.message
                : doseFeedback.label}
            </ShongiText>
            {doseFeedback.state === "failed" ? (
              <ShongiButton
                testID="dose-retry-btn"
                label={isBengali ? "আবার চেষ্টা করুন" : "Retry"}
                onPress={() => {
                  const target = doses.find(
                    (d) => d.id === doseFeedback.doseId
                  );
                  if (target) {
                    runDoseAction(
                      target,
                      doseFeedback.action,
                      doseFeedback.idempotencyKey
                    );
                  }
                }}
                variant="primary"
              />
            ) : null}
          </ShongiCard>
        ) : null}

        {/* Full Chronological Day Medicine List */}
        {enrichedDoses.length > 0 ? (
          <View style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <ShongiText size={19} weight="800">
                {isBengali ? "আজকের ওষুধের তালিকা" : "Today's medicines"}
              </ShongiText>
              <ShongiBadge
                label={
                  isBengali
                    ? `${toBanglaDigits(takenCount)}/${toBanglaDigits(totalCount)} সম্পন্ন`
                    : `${takenCount} of ${totalCount} confirmed`
                }
                tone="orange"
              />
            </View>

            {enrichedDoses.map((dose) => (
              <ShongiCard
                key={dose.id}
                tone={dose.status === "taken" ? "confirmed" : "white"}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ShongiText size={17} weight="700">
                      {dose.labelSnapshot}
                    </ShongiText>
                    <ShongiText size={14} color={palette.inkSecondary}>
                      {isBengali
                        ? toBanglaDigits(dose.scheduledTime)
                        : dose.scheduledTime}{" "}
                      · {dose.dosageSnapshot}
                    </ShongiText>
                  </View>
                  {dose.status === "scheduled" ? (
                    <ShongiButton
                      testID={`dose-take-${dose.id}`}
                      label={isBengali ? "খেয়েছি" : "Took it"}
                      onPress={() => runDoseAction(dose, "take")}
                      disabled={inFlightDoseId !== null}
                      variant="primary"
                    />
                  ) : (
                    <ShongiButton
                      testID={`dose-undo-${dose.id}`}
                      label={copy.common.undo}
                      onPress={() => runDoseAction(dose, "undo")}
                      disabled={inFlightDoseId !== null}
                      variant="secondary"
                    />
                  )}
                </View>
              </ShongiCard>
            ))}
          </View>
        ) : null}

        {/* Lazy-loaded Family Moments, Mood & Living Family Garden */}
        <TodayEmotionalPanel />

        {/* Quick Care Actions Row (Call Family, Family Moments, Adda) */}
        <View style={styles.quickGrid}>
          {primaryFamilyContact?.phone ? (
            <Pressable
              onPress={() =>
                Linking.openURL(
                  `tel:${primaryFamilyContact.phone.replace(/[^\d+]/g, "")}`
                ).catch(() => undefined)
              }
              style={[
                styles.quickTile,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Ionicons name="call-outline" size={24} color={palette.orange} />
              <ShongiText size={15} weight="700">
                {isBengali
                  ? `${primaryFamilyContact.name}-কে কল`
                  : `Call ${primaryFamilyContact.name}`}
              </ShongiText>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => router.push("/(parent)/adda" as never)}
            style={[
              styles.quickTile,
              {
                backgroundColor: palette.surfacePeach,
                borderColor: palette.orangePeach,
              },
            ]}
          >
            <Ionicons name="cafe-outline" size={24} color={palette.orange} />
            <ShongiText size={15} weight="700">
              {isBengali ? "বারান্দায় আড্ডা ও খেলা" : "Adda & Courtyard"}
            </ShongiText>
          </Pressable>

          <Pressable
            onPress={() => router.push("/(parent)/family" as never)}
            style={[
              styles.quickTile,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Ionicons name="people-outline" size={24} color={palette.orange} />
            <ShongiText size={15} weight="700">
              {isBengali ? "পরিবার ও অনুমতি" : "Family & Sharing"}
            </ShongiText>
          </Pressable>
        </View>
      </ScrollView>

      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    paddingHorizontal: SHONGI_SPACING.lg,
    paddingTop: SHONGI_SPACING.lg,
    paddingBottom: 32,
    gap: SHONGI_SPACING.lg,
  },
  greetingBlock: {
    gap: 10,
  },
  greetingActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  softChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 46,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  heroCard: {
    padding: SHONGI_SPACING.xl,
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  quickTile: {
    flexGrow: 1,
    minWidth: "45%",
    padding: SHONGI_SPACING.lg,
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1,
    gap: 8,
    minHeight: 84,
    justifyContent: "center",
  },
});
