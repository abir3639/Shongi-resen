import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  deriveDoseState,
  evaluateParentStatus,
  formatDualTimezoneDates,
  formatLastSyncedLabel,
  formatTimeInTimezone,
  type CaregiverOverviewPayload,
  type CaregiverParentSummary,
  type DoseOccurrence,
  type SosIncident,
} from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import {
  PerParentRequestManager,
  shongiApi,
} from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SyncBanner } from "@/components/SyncBanner";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

export default function CaregiverOverviewScreen() {
  const router = useRouter();
  const {
    profile,
    caregiverData,
    setCaregiverData,
    isOnline,
    realtimeState,
    lastSyncedAt,
    pendingOfflineCount,
    refreshData,
    flushOfflineQueue,
  } = useAuth();
  const { palette, prefs, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();

  const [selectedParentId, setSelectedParentId] = useState<string>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [nudgeBusyId, setNudgeBusyId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState("");
  const [correctionDose, setCorrectionDose] = useState<{
    guardianId: string;
    guardianName: string;
    dose: DoseOccurrence;
  } | null>(null);
  const [correctionNote, setCorrectionNote] = useState("");
  const [sosActionBusy, setSosActionBusy] = useState<string | null>(null);
  const [insightsQuery, setInsightsQuery] = useState("");
  const [insightsAnswer, setInsightsAnswer] = useState("");
  const [insightsBusy, setInsightsBusy] = useState(false);

  const parentReqMgr = useRef(new PerParentRequestManager());

  const parents = useMemo(
    () => caregiverData?.parents ?? [],
    [caregiverData?.parents]
  );
  const activeSosList = caregiverData?.activeSosIncidents ?? [];

  const visibleParents = useMemo(() => {
    if (selectedParentId === "all") return parents;
    return parents.filter((p) => p.guardian.id === selectedParentId);
  }, [parents, selectedParentId]);

  const handleSelectParent = async (nextId: string) => {
    setSelectedParentId(nextId);
    const { signal, token } = parentReqMgr.current.begin("overview");
    try {
      const qs =
        nextId === "all" ? "" : `?parent=${encodeURIComponent(nextId)}`;
      const fresh = await shongiApi<CaregiverOverviewPayload>(
        `/api/caregiver/overview${qs}`,
        { signal }
      );
      if (parentReqMgr.current.isCurrent("overview", token)) {
        setCaregiverData(fresh);
      }
    } catch {
      // ignore aborted switches or transient errors
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await flushOfflineQueue();
      await refreshData({
        parentId: selectedParentId === "all" ? "" : selectedParentId,
        silent: true,
      });
    } finally {
      setRefreshing(false);
    }
  }, [flushOfflineQueue, refreshData, selectedParentId]);

  const handleSendGentleNudge = async (
    parent: CaregiverParentSummary,
    presetKey: "check_in" | "medicine_gentle" | "water_meal" | "call_soon" = "medicine_gentle"
  ) => {
    setNudgeBusyId(parent.guardian.id);
    setStatusFeedback("");
    try {
      await shongiApi("/api/caregiver/nudges", {
        method: "POST",
        body: {
          guardianId: parent.guardian.id,
          presetKey,
        },
      });
      await refreshData({ silent: true });
      setStatusFeedback(
        isBengali
          ? `${parent.guardian.displayName}-কে বিনয়ী স্মরণবার্তা পাঠানো হয়েছে।`
          : `Gentle reminder sent to ${parent.guardian.displayName}.`
      );
    } catch (err) {
      setStatusFeedback(
        err instanceof Error
          ? err.message
          : isBengali
            ? "স্মরণবার্তা পাঠানো যায়নি।"
            : "Could not send reminder."
      );
    } finally {
      setNudgeBusyId(null);
    }
  };

  const handleSosCoordinate = async (
    incident: SosIncident,
    action: "claim_responder" | "resolve"
  ) => {
    setSosActionBusy(incident.id);
    try {
      if (action === "claim_responder") {
        await shongiApi(`/api/sos/${incident.id}/coordinate`, {
          method: "POST",
          body: {
            action: "responder_accepted",
            note: isBengali
              ? "আমি কল করছি এবং খোঁজ নিচ্ছি"
              : "I am calling and checking in now",
          },
        });
      } else {
        await shongiApi(`/api/sos/${incident.id}/resolve`, {
          method: "POST",
          body: { note: "Resolved via Shongi Mobile" },
        });
      }
      await refreshData({ silent: true });
    } finally {
      setSosActionBusy(null);
    }
  };

  const parentTabs = useMemo(() => {
    const base = [
      {
        key: "all",
        label: isBengali ? "সবাই" : "All",
        badge: activeSosList.length || undefined,
      },
    ];
    for (const p of parents) {
      base.push({
        key: p.guardian.id,
        label: p.guardian.displayName,
        badge: undefined,
      });
    }
    return base;
  }, [activeSosList.length, isBengali, parents]);

  const timeline = useMemo(() => {
    const all = caregiverData?.timeline ?? [];
    if (selectedParentId === "all") return all.slice(0, 18);
    return all
      .filter((e) => e.guardianId === selectedParentId)
      .slice(0, 18);
  }, [caregiverData?.timeline, selectedParentId]);

  const cgTz = profile?.timezone || "Asia/Dhaka";

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        subtitle={
          caregiverData?.pool?.name ||
          (isBengali ? "পরিবার ড্যাশবোর্ড" : "Caregiver Overview")
        }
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

        {/* Top-Priority Active SOS Banner — ALWAYS visible across ALL parents */}
        {activeSosList.map((incident) => (
          <ShongiCard key={incident.id} tone="danger">
            <View style={styles.rowBetween}>
              <ShongiBadge
                label={
                  incident.isTest
                    ? isBengali
                      ? "সক্রিয় টেস্ট এসওএস"
                      : "ACTIVE TEST SOS"
                    : isBengali
                      ? "সক্রিয় জরুরি এসওএস"
                      : "ACTIVE SOS ALERT"
                }
                tone="danger"
              />
              <ShongiText size={12} weight="700" color={palette.sosRed}>
                {formatTimeInTimezone(
                  incident.triggeredAtUtc,
                  cgTz,
                  prefs.language
                )}
              </ShongiText>
            </View>
            <ShongiText size={18} weight="800" color={palette.ink}>
              {incident.guardianName || "Parent"}
            </ShongiText>
            <ShongiText size={14} color={palette.inkSecondary}>
              {incident.activeResponderName
                ? isBengali
                  ? `${incident.activeResponderName} সাড়া দিচ্ছেন`
                  : `${incident.activeResponderName} is currently responding`
                : isBengali
                  ? "এখনো কেউ দায়িত্ব নেননি"
                  : "No sibling has claimed response yet"}
            </ShongiText>
            {incident.savedHomeAddressSnapshot ? (
              <ShongiText size={13} color={palette.inkSecondary}>
                {incident.savedHomeAddressSnapshot}
              </ShongiText>
            ) : null}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              {incident.guardianPhone ? (
                <ShongiButton
                  label={isBengali ? "কল করুন" : "Call"}
                  onPress={() =>
                    Linking.openURL(
                      `tel:${incident.guardianPhone!.replace(/[^\d+]/g, "")}`
                    ).catch(() => undefined)
                  }
                  variant="danger"
                  icon="call"
                  style={{ flex: 1 }}
                />
              ) : null}
              <ShongiButton
                testID={`sos-respond-${incident.id}`}
                label={isBengali ? "আমি দেখছি" : "I'm responding"}
                onPress={() => handleSosCoordinate(incident, "claim_responder")}
                loading={sosActionBusy === incident.id}
                variant="primary"
                style={{ flex: 1 }}
              />
              <ShongiButton
                testID={`sos-resolve-${incident.id}`}
                label={isBengali ? "সমাধান" : "Resolve"}
                onPress={() => handleSosCoordinate(incident, "resolve")}
                loading={sosActionBusy === incident.id}
                variant="secondary"
              />
            </View>
          </ShongiCard>
        ))}

        {/* Parent selector track */}
        {parents.length > 0 ? (
          <SlidingSegmentTrack
            items={parentTabs}
            selectedKey={selectedParentId}
            onSelect={handleSelectParent}
          />
        ) : null}

        {statusFeedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {statusFeedback}
            </ShongiText>
          </ShongiCard>
        ) : null}

        {/* Unconnected Caregiver Empty State */}
        {parents.length === 0 ? (
          <ShongiCard tone="peach">
            <ShongiText size={22} weight="800">
              {isBengali
                ? "আপনার মা-বাবাকে সংযুক্ত করুন"
                : "Connect with your parents"}
            </ShongiText>
            <ShongiText size={15} color={palette.inkSecondary}>
              {isBengali
                ? "পারিবারিক পুল তৈরি করে আমন্ত্রণ পাঠান অথবা মা-বাবার পাঠানো কোড ব্যবহার করুন।"
                : "Create a Family Pool and send an invite link or enter an invite code from your parent."}
            </ShongiText>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
              <ShongiButton
                label={isBengali ? "পরিবার ও আমন্ত্রণ" : "Family & Invites"}
                onPress={() => router.push("/(caregiver)/family" as never)}
                variant="primary"
                style={{ flex: 1 }}
              />
              <ShongiButton
                label={isBengali ? "কোড লিখুন" : "Enter code"}
                onPress={() => router.push("/(auth)/invite" as never)}
                variant="secondary"
                style={{ flex: 1 }}
              />
            </View>
          </ShongiCard>
        ) : null}

        {/* Parent Summary Cards */}
        {visibleParents.map((parent) => {
          const activeSosForParent =
            activeSosList.find((s) => s.guardianId === parent.guardian.id) ??
            null;
          const status = evaluateParentStatus({
            summary: parent,
            activeSosForParent,
            syncStatus: isOnline ? "synced" : "offline",
            now: new Date(),
          });
          const dual = formatDualTimezoneDates(
            new Date(),
            cgTz,
            parent.guardian.timezone,
            prefs.language
          );
          const syncedLabel = formatLastSyncedLabel(
            lastSyncedAt,
            parent.guardian.timezone,
            prefs.language
          );

          return (
            <ShongiCard key={parent.guardian.id} tone="white">
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <ShongiText size={20} weight="800">
                    {parent.guardian.displayName}
                  </ShongiText>
                  <ShongiText size={13} color={palette.inkSecondary}>
                    {parent.guardian.relationshipLabel || parent.guardian.fullName}
                  </ShongiText>
                </View>
                <ShongiBadge
                  label={isBengali ? status.badgeBn : status.badgeEn}
                  tone={
                    status.tone === "danger"
                      ? "danger"
                      : status.tone === "warning"
                        ? "pending"
                        : status.tone === "accent"
                          ? "orange"
                          : "neutral"
                  }
                />
              </View>

              {/* Dual-timezone display + Separate Check-in vs Synced timestamps */}
              <View
                style={[
                  styles.metaBox,
                  { backgroundColor: palette.surfaceMuted },
                ]}
              >
                <ShongiText size={13} color={palette.ink}>
                  {isBengali ? "মা-বাবার সময়: " : "Parent time: "}
                  {dual.parentLocalTime} ({dual.parentLocalDate})
                  {dual.crossesMidnight
                    ? isBengali
                      ? " · ভিন্ন দিন"
                      : " · different day"
                    : ""}
                </ShongiText>
                <ShongiText size={13} color={palette.inkSecondary}>
                  {isBengali ? "আপনার সময়: " : "Your time: "}
                  {dual.caregiverLocalTime}
                </ShongiText>
                <ShongiText size={13} weight="600" color={palette.ink}>
                  {isBengali ? "সর্বশেষ নিশ্চিত কাজ: " : "Last check-in: "}
                  {isBengali
                    ? parent.lastConfirmedActivityLabelBn
                    : parent.lastConfirmedActivityLabelEn}
                </ShongiText>
                <ShongiText size={12} color={palette.inkMuted}>
                  {isBengali ? "অ্যাপ সিঙ্ক: " : "Last synced: "}
                  {syncedLabel}
                </ShongiText>
              </View>

              <ShongiText size={14} color={palette.inkSecondary}>
                {isBengali ? status.detailBn : status.detailEn}
              </ShongiText>

              {/* Read-Only Today's Medicines for Caregiver (NEVER a Mark Taken button!) */}
              {parent.doses !== null ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <ShongiText size={15} weight="700">
                    {isBengali
                      ? "আজকের ওষুধ (শুধু দেখার জন্য)"
                      : "Today's medicines (parent-confirmed only)"}
                  </ShongiText>
                  {parent.doses.length === 0 ? (
                    <ShongiText size={13} color={palette.inkMuted}>
                      {isBengali
                        ? "আজকের কোনো ওষুধ নির্ধারিত নেই।"
                        : "No medicines scheduled today."}
                    </ShongiText>
                  ) : (
                    parent.doses.map((dose) => {
                      const dState = dose.derivedState || deriveDoseState(dose);
                      return (
                        <View
                          key={dose.id}
                          style={[
                            styles.doseRow,
                            {
                              borderColor: palette.border,
                              backgroundColor: palette.surface,
                            },
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <ShongiText size={15} weight="700">
                              {dose.labelSnapshot} ({dose.dosageSnapshot})
                            </ShongiText>
                            <ShongiText size={13} color={palette.inkSecondary}>
                              {dose.scheduledTime} ·{" "}
                              {dState === "confirmed"
                                ? isBengali
                                  ? "নিশ্চিত"
                                  : "Confirmed"
                                : dState === "skipped"
                                  ? isBengali
                                    ? "বাদ দেওয়া হয়েছে"
                                    : "Skipped"
                                  : dState === "overdue"
                                    ? isBengali
                                      ? "নিশ্চিত হয়নি (সময় পার)"
                                      : "Overdue without confirmation"
                                    : isBengali
                                      ? "আসন্ন"
                                      : "Upcoming"}
                            </ShongiText>
                          </View>
                          <Pressable
                            testID={`cg-ask-review-${dose.id}`}
                            onPress={() => {
                              setCorrectionDose({
                                guardianId: parent.guardian.id,
                                guardianName: parent.guardian.displayName,
                                dose,
                              });
                              setCorrectionNote("");
                            }}
                            style={[
                              styles.reviewChip,
                              { backgroundColor: palette.surfaceMuted },
                            ]}
                          >
                            <ShongiText size={12} weight="700" color={palette.ink}>
                              {isBengali ? "যাচাইয়ের অনুরোধ" : "Ask to review"}
                            </ShongiText>
                          </Pressable>
                        </View>
                      );
                    })
                  )}
                </View>
              ) : (
                <ShongiText size={13} color={palette.inkMuted}>
                  {isBengali
                    ? "ওষুধের তথ্য এখনো শেয়ার করা হয়নি।"
                    : "Medicine category is not shared by this parent."}
                </ShongiText>
              )}

              {/* Direct Actions */}
              <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                {parent.guardian.phone ? (
                  <ShongiButton
                    label={isBengali ? "কল" : "Call"}
                    onPress={() =>
                      Linking.openURL(
                        `tel:${parent.guardian.phone.replace(/[^\d+]/g, "")}`
                      ).catch(() => undefined)
                    }
                    variant="secondary"
                    icon="call-outline"
                    style={{ flex: 1 }}
                  />
                ) : null}
                <ShongiButton
                  testID={`cg-nudge-${parent.guardian.id}`}
                  label={isBengali ? "মনে করিয়ে দিন" : "Gentle remind"}
                  onPress={() => handleSendGentleNudge(parent)}
                  loading={nudgeBusyId === parent.guardian.id}
                  variant="soft"
                  icon="notifications-outline"
                  style={{ flex: 1 }}
                />
              </View>
            </ShongiCard>
          );
        })}

        {/* Shongi Non-Diagnostic Insights Panel */}
        {parents.length > 0 ? (
          <ShongiCard tone="peach">
            <ShongiText size={18} weight="800">
              {isBengali ? "সঙ্গী ইনসাইটস" : "Shongi Insights"}
            </ShongiText>
            <ShongiText size={13} color={palette.inkSecondary}>
              {isBengali
                ? "শেয়ারকৃত নিশ্চিত তথ্যের ওপর ভিত্তি করে সারসংক্ষেপ — কোনো মেডিকেল নির্ণয় নয়।"
                : "Grounded purely in confirmed shared logs — never a medical diagnosis."}
            </ShongiText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                testID="cg-insights-input"
                value={insightsQuery}
                onChangeText={setInsightsQuery}
                placeholder={
                  isBengali
                    ? "প্রশ্ন করুন (যেমন: গত সপ্তাহের ওষুধ কেমন ছিল?)"
                    : "Ask about shared routines (e.g. Last 7 days medicines)"
                }
                placeholderTextColor={palette.inkMuted}
                style={[
                  styles.noteInput,
                  {
                    flex: 1,
                    minHeight: 46,
                    borderColor: palette.borderStrong,
                    color: palette.ink,
                    backgroundColor: palette.surface,
                  },
                ]}
              />
              <ShongiButton
                testID="cg-insights-ask-btn"
                label={isBengali ? "দেখুন" : "Ask"}
                loading={insightsBusy}
                onPress={async () => {
                  setInsightsBusy(true);
                  try {
                    const res = await shongiApi<{
                      answerEn?: string;
                      answerBn?: string;
                      summary?: string;
                    }>("/api/caregiver/insights", {
                      method: "POST",
                      body: {
                        guardianId:
                          selectedParentId === "all" ? null : selectedParentId,
                        query:
                          insightsQuery.trim() ||
                          "Summarize confirmed routines over the last 7 days",
                        lang: prefs.language,
                      },
                    });
                    setInsightsAnswer(
                      (isBengali ? res.answerBn : res.answerEn) ||
                        res.summary ||
                        (isBengali
                          ? "নিশ্চিত তথ্যের সারসংক্ষেপ প্রস্তুত।"
                          : "Insights summary ready.")
                    );
                  } finally {
                    setInsightsBusy(false);
                  }
                }}
              />
            </View>
            {insightsAnswer ? (
              <ShongiText testID="cg-insights-answer" size={14} color={palette.ink}>
                {insightsAnswer}
              </ShongiText>
            ) : null}
          </ShongiCard>
        ) : null}

        {/* Chronological Activity Timeline */}
        {timeline.length > 0 ? (
          <View style={{ gap: 10 }}>
            <ShongiText size={19} weight="800">
              {isBengali ? "সাম্প্রতিক কার্যক্রম" : "Recent Activity"}
            </ShongiText>
            {timeline.map((event) => (
              <ShongiCard key={event.id} tone="white">
                <View style={styles.rowBetween}>
                  <ShongiText size={15} weight="700" style={{ flex: 1 }}>
                    {isBengali ? event.titleBn : event.titleEn}
                  </ShongiText>
                  <ShongiText size={12} color={palette.inkMuted}>
                    {formatTimeInTimezone(
                      event.timestampUtc,
                      cgTz,
                      prefs.language
                    )}
                  </ShongiText>
                </View>
                {(isBengali ? event.detailBn : event.detailEn) ? (
                  <ShongiText size={13} color={palette.inkSecondary}>
                    {isBengali ? event.detailBn : event.detailEn}
                  </ShongiText>
                ) : null}
              </ShongiCard>
            ))}
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      {/* Ask Parent to Review Correction Note Sheet */}
      <BottomSheetModal
        visible={Boolean(correctionDose)}
        title={
          isBengali
            ? "ওষুধ যাচাইয়ের অনুরোধ পাঠান"
            : "Ask Parent to Review Dose"
        }
        onClose={() => setCorrectionDose(null)}
      >
        {correctionDose ? (
          <View style={{ gap: 12 }}>
            <ShongiText size={14} color={palette.inkSecondary}>
              {isBengali
                ? `সঙ্গীতে কেবল ${correctionDose.guardianName} নিজেই ওষুধের অবস্থা বদলাতে পারেন। আপনি একটি বিনয়ী নোট পাঠাতে পারেন।`
                : `Only ${correctionDose.guardianName} can mark or undo a medicine dose. Send a gentle note asking them to check ${correctionDose.dose.labelSnapshot}.`}
            </ShongiText>
            <TextInput
              value={correctionNote}
              onChangeText={setCorrectionNote}
              placeholder={
                isBengali
                  ? "যেমন: মা, সকালের ওষুধটা কি খাওয়া হয়েছে?"
                  : "e.g. Ma, could you double-check your morning dose?"
              }
              placeholderTextColor={palette.inkMuted}
              multiline
              style={[
                styles.noteInput,
                {
                  borderColor: palette.borderStrong,
                  color: palette.ink,
                  backgroundColor: palette.surface,
                },
              ]}
            />
            <ShongiButton
              label={isBengali ? "অনুরোধ পাঠান" : "Send review request"}
              onPress={async () => {
                const target = parents.find(
                  (p) => p.guardian.id === correctionDose.guardianId
                );
                if (target) {
                  await handleSendGentleNudge(target, "medicine_gentle");
                }
                setCorrectionDose(null);
              }}
              variant="primary"
              size="lg"
            />
          </View>
        ) : null}
      </BottomSheetModal>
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
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaBox: {
    borderRadius: SHONGI_RADII.md,
    padding: 12,
    gap: 4,
  },
  doseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
  reviewChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: SHONGI_RADII.pill,
  },
  noteInput: {
    minHeight: 90,
    borderWidth: 1,
    borderRadius: SHONGI_RADII.md,
    padding: 12,
    fontSize: 16,
    textAlignVertical: "top",
  },
});
