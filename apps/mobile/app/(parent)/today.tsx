import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import * as Crypto from "expo-crypto";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { useRouter } from "expo-router";
import {
  deriveDoseState,
  formatDateInTimezone,
  getGreetingPeriod,
  getLocalDateInTimezone,
  getMobileCopy,
  toBanglaDigits,
  type DoseOccurrence,
  type MealAdequacy,
  type MealSlot,
  type TodayHubPayload,
} from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi, ShongiApiError } from "@/lib/api-client";
import { enqueueOfflineAction } from "@/lib/encrypted-offline-store";
import { mobileRealtime } from "@/lib/realtime-mobile";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
} from "@/components/ShongiUI";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";
import { SyncBanner } from "@/components/SyncBanner";
import { SosSheet } from "@/components/SosSheet";
import { NativeTodayGreeting } from "@/components/today/NativeTodayGreeting";
import {
  NativePriorityDoseCard,
  NativeYourDayCard,
  type DoseActionReceipt,
  type EnrichedDose,
} from "@/components/today/NativeYourDaySection";
import { NativeFamilyMomentsCard } from "@/components/today/NativeFamilyMomentsCard";
import {
  NativeCompanionCard,
  NativeDailyFunCard,
  NativeFamilyCircleStrip,
  NativeFamilyGardenCard,
  NativeMoodCheckInCard,
  NativeSharingFooterCard,
  NativeTodaysMemoryCard,
} from "@/components/today/NativeTodayCommunitySections";
import { SHONGI_SPACING } from "@/theme/tokens";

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
  const tabBottomPad = useTabBarScrollPadding();

  const [refreshing, setRefreshing] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [hub, setHub] = useState<TodayHubPayload | null>(null);
  const [hubError, setHubError] = useState("");
  const [composeLoveForUserId, setComposeLoveForUserId] = useState<string | null>(
    null
  );

  const [inFlightDoseId, setInFlightDoseId] = useState<string | null>(null);
  const [doseReceipt, setDoseReceipt] = useState<DoseActionReceipt | null>(null);
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [checkInMessage, setCheckInMessage] = useState("");
  const [nudgeBusyId, setNudgeBusyId] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const lastIdempotencyKeyRef = useRef<Map<string, string>>(new Map());

  const tz = profile?.timezone || "Asia/Dhaka";
  const localDate =
    guardianData?.localDate || getLocalDateInTimezone(new Date(), tz);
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

  const enrichedDoses = useMemo<EnrichedDose[]>(() => {
    const nowMs = Date.now();
    return doses.map((d) => ({
      ...d,
      computedState: d.derivedState || deriveDoseState(d, nowMs),
    }));
  }, [doses]);

  /**
   * Exact website parity (GuardianTodayView.tsx lines 218-230):
   * Select overdue -> upcoming -> snoozed ONLY. Never treat an already taken
   * or skipped dose as a due hero. Promote above Family Moments ONLY when
   * overdue or upcoming.
   */
  const dueOrSnoozedDose = useMemo<EnrichedDose | null>(() => {
    return (
      enrichedDoses.find((d) => d.computedState === "overdue") ??
      enrichedDoses.find((d) => d.computedState === "upcoming") ??
      enrichedDoses.find((d) => d.computedState === "snoozed") ??
      null
    );
  }, [enrichedDoses]);

  const prioritizeDueDoseAboveMoments = Boolean(
    dueOrSnoozedDose &&
      (dueOrSnoozedDose.computedState === "overdue" ||
        dueOrSnoozedDose.computedState === "upcoming")
  );

  const openNudge = useMemo(
    () => (guardianData?.nudges ?? []).find((n) => !n.respondedAtUtc) ?? null,
    [guardianData?.nudges]
  );

  const refreshHub = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const data = await shongiApi<TodayHubPayload>("/api/today/hub");
      if (data) {
        setHub(data);
        setHubError("");
      }
    } catch {
      setHubError(
        isBengali
          ? "পারিবারিক আপডেট লোড করা যায়নি। পুনরায় চেষ্টা করুন।"
          : "Could not load today's family updates. Tap Retry."
      );
    }
  }, [isBengali, profile?.id]);

  // Non-blocking hub hydration so medicine confirmations remain immediately interactive
  useEffect(() => {
    if (!profile?.id) return;
    const timer = setTimeout(() => {
      void refreshHub();
    }, 60);
    return () => clearTimeout(timer);
  }, [profile?.id, refreshHub]);

  // Subscribe to realtime updates for moments, garden, mood, and memories
  useEffect(() => {
    if (!profile?.id) return;
    return mobileRealtime.subscribe((evt) => {
      if (
        evt.type === "moment_created" ||
        evt.type === "moment_updated" ||
        evt.type === "garden_updated" ||
        evt.type === "memory_created" ||
        evt.type === "mood_shared" ||
        evt.type === "pool_membership_changed" ||
        evt.type === "grant_updated"
      ) {
        void refreshHub();
      }
    });
  }, [profile?.id, refreshHub]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await flushOfflineQueue();
      await Promise.all([refreshData({ silent: true }), refreshHub()]);
    } finally {
      setRefreshing(false);
    }
  }, [flushOfflineQueue, refreshData, refreshHub]);

  const runDoseAction = useCallback(
    async (
      dose: DoseOccurrence,
      action: "take" | "skip" | "snooze" | "undo",
      existingKey?: string
    ) => {
      if (!profile) return;
      if (inFlightDoseId === dose.id) return;

      const mapKey = `${dose.id}:${action}`;
      const idempotencyKey =
        existingKey ||
        lastIdempotencyKeyRef.current.get(mapKey) ||
        Crypto.randomUUID();
      lastIdempotencyKeyRef.current.set(mapKey, idempotencyKey);

      setInFlightDoseId(dose.id);
      setDoseReceipt({
        state: "saving",
        doseId: dose.id,
        medicineName: dose.labelSnapshot,
        action,
        idempotencyKey,
        label: isBengali
          ? `${dose.labelSnapshot} সংরক্ষণ করা হচ্ছে...`
          : `Saving ${dose.labelSnapshot}...`,
      });

      const body: Record<string, unknown> = {
        action,
        source: action === "undo" ? "guardian_correction" : "guardian_tap",
        idempotencyKey,
        ...(action === "snooze" ? { snoozeMinutes: 30 } : {}),
      };

      try {
        const res = await shongiApi<{ occurrence?: DoseOccurrence }>(
          `/api/guardian/doses/${dose.id}/action`,
          {
            method: "POST",
            body,
            retries: 0,
          }
        );
        lastIdempotencyKeyRef.current.delete(mapKey);
        await refreshData({ silent: true });
        if (action === "take") {
          void shongiApi("/api/today/garden", {
            method: "POST",
            body: {
              eventKind: "medicine_confirmed",
              labelEn: `${dose.labelSnapshot} confirmed`,
              labelBn: `${dose.labelSnapshot} খাওয়া হয়েছে`,
              dedupeSuffix: dose.id,
            },
          })
            .then(() => refreshHub())
            .catch(() => undefined);
        }
        if (!reducedMotion) {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Success
          ).catch(() => undefined);
        }
        const nowIso = res?.occurrence?.confirmedAtUtc || new Date().toISOString();
        if (action === "undo") {
          setDoseReceipt({
            state: "corrected",
            doseId: dose.id,
            medicineName: dose.labelSnapshot,
            action,
            label: isBengali
              ? `${dose.labelSnapshot} পূর্বাবস্থায় ফেরানো হয়েছে।`
              : `${dose.labelSnapshot} restored to scheduled.`,
            timestampUtc: nowIso,
          });
        } else if (action === "take") {
          setDoseReceipt({
            state: "saved",
            doseId: dose.id,
            medicineName: dose.labelSnapshot,
            action,
            label: isBengali
              ? `${dose.labelSnapshot} খাওয়া সংরক্ষিত হয়েছে।`
              : `${dose.labelSnapshot} confirmed.`,
            timestampUtc: nowIso,
          });
        } else if (action === "snooze") {
          setDoseReceipt({
            state: "saved",
            doseId: dose.id,
            medicineName: dose.labelSnapshot,
            action,
            label: isBengali
              ? `${dose.labelSnapshot} — ৩০ মিনিট পরে মনে করানো হবে।`
              : `${dose.labelSnapshot} snoozed for 30 minutes.`,
            timestampUtc: nowIso,
          });
        } else {
          setDoseReceipt({
            state: "saved",
            doseId: dose.id,
            medicineName: dose.labelSnapshot,
            action,
            label: isBengali
              ? `${dose.labelSnapshot} বাদ দেওয়া হয়েছে।`
              : `${dose.labelSnapshot} marked skipped.`,
            timestampUtc: nowIso,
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
          setDoseReceipt({
            state: "queued",
            doseId: dose.id,
            medicineName: dose.labelSnapshot,
            action,
            idempotencyKey,
            label: isBengali
              ? `${dose.labelSnapshot} অফলাইনে সংরক্ষিত আছে — সংযোগ ফিরলে সিঙ্ক হবে।`
              : `${dose.labelSnapshot} queued offline — will sync when online.`,
          });
        } else {
          setDoseReceipt({
            state: "failed",
            doseId: dose.id,
            medicineName: dose.labelSnapshot,
            action,
            idempotencyKey,
            label:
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
    [
      inFlightDoseId,
      isBengali,
      isOnline,
      profile,
      reducedMotion,
      refreshData,
      refreshHub,
    ]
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
      void shongiApi("/api/today/garden", {
        method: "POST",
        body: {
          eventKind: "check_in",
          labelEn: "Daily reassurance check-in",
          labelBn: "দৈনিক ভালো থাকার খোঁজ",
        },
      })
        .then(() => refreshHub())
        .catch(() => undefined);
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
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    const name = profile?.displayName || "";
    const takenCount = enrichedDoses.filter((d) => d.status === "taken").length;
    const totalCount = enrichedDoses.length;
    const summary = isBengali
      ? `${greetingText} ${name}। আজ ${formattedDate}। আপনার আজ মোট ${toBanglaDigits(totalCount)}টি ওষুধের মধ্যে ${toBanglaDigits(takenCount)}টি খাওয়া হয়েছে। ${dueOrSnoozedDose ? `পরবর্তী ওষুধ ${dueOrSnoozedDose.labelSnapshot}, সময় ${toBanglaDigits(dueOrSnoozedDose.scheduledTime)}।` : "আজকের কোনো বাকি ওষুধ নেই।"}`
      : `${greetingText}, ${name}. Today is ${formattedDate}. You have confirmed ${takenCount} of ${totalCount} scheduled medicines. ${dueOrSnoozedDose ? `Next is ${dueOrSnoozedDose.labelSnapshot} at ${dueOrSnoozedDose.scheduledTime}.` : "No medicines are pending right now."}`;
    setSpeaking(true);
    speak(summary, prefs.language);
    setTimeout(() => setSpeaking(false), 6000);
  };

  const handleLogMeal = async (input: {
    mealSlot: MealSlot;
    adequacy: MealAdequacy;
    foodNote?: string;
  }) => {
    if (!profile) return;
    try {
      await shongiApi("/api/guardian/meals", { method: "POST", body: input });
      await refreshData({ silent: true });
    } catch (err) {
      if (!isOnline || (err instanceof ShongiApiError && err.isNetworkError)) {
        await enqueueOfflineAction({
          accountId: profile.id,
          kind: "meal_log",
          endpoint: "/api/guardian/meals",
          body: input,
          idempotencyKey: Crypto.randomUUID(),
        });
        return;
      }
      throw err;
    }
  };

  const handleRespondToNudge = async (
    nudgeId: string,
    responseKey: string,
    responseNote: string
  ) => {
    setNudgeBusyId(nudgeId);
    try {
      await shongiApi(`/api/guardian/nudges/${nudgeId}/respond`, {
        method: "POST",
        body: { responseKey, responseNote },
      });
      await refreshData({ silent: true });
    } finally {
      setNudgeBusyId(null);
    }
  };

  const handleSaveTodayPreferences = async (
    patch: Record<string, unknown>
  ) => {
    await shongiApi("/api/today/preferences", {
      method: "PATCH",
      body: patch,
    });
    await refreshHub();
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={formattedDate}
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
        showsVerticalScrollIndicator={false}
      >
        <SyncBanner
          isOnline={isOnline}
          realtimeState={realtimeState}
          lastSyncedAt={lastSyncedAt}
          pendingOfflineCount={pendingOfflineCount}
          onSyncNow={onRefresh}
        />

        {/* Active SOS banner ONLY when an emergency incident is currently active */}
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

        {/* 02. Personalized Atmospheric Greeting */}
        <NativeTodayGreeting
          displayName={profile?.displayName || ""}
          period={greetingPeriod}
          greetingText={greetingText}
          formattedDate={formattedDate}
          preferredCity={hub?.preferences?.preferredCity ?? ""}
          cityLat={hub?.preferences?.cityLat ?? null}
          cityLng={hub?.preferences?.cityLng ?? null}
          onSaveCityPreference={handleSaveTodayPreferences}
        />

        {/* Conditional Due Medicine Priority Card — promoted directly under greeting ONLY when overdue or upcoming */}
        {prioritizeDueDoseAboveMoments && dueOrSnoozedDose ? (
          <NativePriorityDoseCard
            dose={dueOrSnoozedDose}
            inFlightDoseId={inFlightDoseId}
            onDoseAction={(dose, action) => void runDoseAction(dose, action)}
          />
        ) : null}

        {/* Active Caregiver Gentle Nudge Response Card */}
        {openNudge ? (
          <ShongiCard tone="peach">
            <ShongiBadge
              label={
                isBengali
                  ? `${openNudge.senderName}-এর কোমল বার্তা`
                  : `Gentle note from ${openNudge.senderName}`
              }
              tone="orange"
            />
            <ShongiText size={16} weight="700">
              {isBengali ? openNudge.messageBn : openNudge.messageEn}
            </ShongiText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {(
                [
                  ["im_okay", "ভালো আছি", "I'm okay"],
                  ["took_medicine", "ওষুধ খেয়েছি", "Took medicine"],
                  ["talk_later", "পরে কথা বলব", "Call later"],
                ] as const
              ).map(([key, bn, en]) => (
                <ShongiButton
                  key={key}
                  label={isBengali ? bn : en}
                  onPress={() =>
                    void handleRespondToNudge(
                      openNudge.id,
                      key,
                      isBengali ? bn : en
                    )
                  }
                  loading={nudgeBusyId === openNudge.id}
                  variant={key === "im_okay" ? "primary" : "secondary"}
                />
              ))}
            </View>
          </ShongiCard>
        ) : null}

        {/* Non-blocking Hub Retry Strip */}
        {hubError ? (
          <ShongiCard tone="muted">
            <View style={styles.rowBetween}>
              <ShongiText size={13} color={palette.inkSecondary} style={{ flex: 1 }}>
                {hubError}
              </ShongiText>
              <ShongiButton
                label={copy.common.retry}
                onPress={() => void refreshHub()}
                variant="secondary"
              />
            </View>
          </ShongiCard>
        ) : null}

        {/* 03. Family Moments — Signature Emotional Center */}
        <NativeFamilyMomentsCard
          currentUserId={profile?.id || ""}
          hub={hub}
          tz={tz}
          onRefreshHub={refreshHub}
          onConnectFamily={() => router.push("/(parent)/family" as never)}
          externalComposeRecipientId={composeLoveForUserId}
          onClearExternalCompose={() => setComposeLoveForUserId(null)}
        />

        {/* 04. Your Day — Unified Chronological Medicine Plan, Reassurance & Meals */}
        <NativeYourDayCard
          doses={enrichedDoses}
          dueOrSnoozedDose={dueOrSnoozedDose}
          hidePriorityDoseHero={prioritizeDueDoseAboveMoments}
          inFlightDoseId={inFlightDoseId}
          receipt={doseReceipt}
          meals={guardianData?.meals ?? []}
          tz={tz}
          checkInBusy={checkInBusy}
          checkInMessage={checkInMessage}
          speaking={speaking}
          onDoseAction={(dose, action) => void runDoseAction(dose, action)}
          onRetryFailedDose={(failed) => {
            const target = doses.find((d) => d.id === failed.doseId);
            if (target) {
              void runDoseAction(target, failed.action, failed.idempotencyKey);
            }
          }}
          onOpenMedicines={() => router.push("/(parent)/medicines" as never)}
          onImOkay={() => void handleImOkayCheckIn()}
          onReadMyDay={handleReadMyDay}
          onLogMeal={handleLogMeal}
        />

        {/* 05. Daily Mood Check-In */}
        <NativeMoodCheckInCard
          userId={profile?.id || ""}
          isOnline={isOnline}
          hub={hub}
          onRefreshHub={refreshHub}
        />

        {/* 06. My Family Circle */}
        <NativeFamilyCircleStrip
          hub={hub}
          emergencyContacts={guardianData?.emergencyContacts ?? []}
          onAddFamily={() => router.push("/(parent)/family" as never)}
          onSendLoveTo={(uid) => setComposeLoveForUserId(uid)}
          onOpenLetters={() =>
            router.push("/(parent)/adda?tab=letters" as never)
          }
        />

        {/* 07. Living Family Garden */}
        <NativeFamilyGardenCard garden={hub?.garden} />

        {/* 08. Shongi AI Companion */}
        <NativeCompanionCard />

        {/* 09. Daily Fun */}
        <NativeDailyFunCard localDate={localDate} onRefreshHub={refreshHub} />

        {/* 10. Today's Memory */}
        <NativeTodaysMemoryCard hub={hub} onRefreshHub={refreshHub} />

        {/* 11. Sharing Transparency, Alerts & Voice Check-In */}
        <NativeSharingFooterCard
          grants={guardianData?.grants ?? []}
          hub={hub}
          onEditSharing={() => router.push("/(parent)/family" as never)}
          onSavePreferences={handleSaveTodayPreferences}
        />
      </KeyboardAwareScrollView>

      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    paddingHorizontal: SHONGI_SPACING.lg,
    paddingTop: SHONGI_SPACING.md,
    gap: SHONGI_SPACING.lg,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
});
