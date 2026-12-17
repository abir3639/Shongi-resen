import React, { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  formatTimeInTimezone,
  getMobileCopy,
  toBanglaDigits,
  type DoseOccurrence,
  type MealAdequacy,
  type MealLog,
  type MealSlot,
} from "@shongi/shared";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

export type EnrichedDose = DoseOccurrence & {
  computedState: string;
};

export interface DoseActionReceipt {
  state: "saving" | "saved" | "corrected" | "queued" | "failed";
  doseId: string;
  medicineName: string;
  action: "take" | "skip" | "snooze" | "undo";
  idempotencyKey?: string;
  label: string;
  timestampUtc?: string;
}

function formatScheduledTime(timeStr: string, isBengali: boolean): string {
  const parts = timeStr.split(":");
  const h = Number.parseInt(parts[0] || "0", 10);
  const m = Number.parseInt(parts[1] || "0", 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return isBengali ? toBanglaDigits(timeStr) : timeStr;
  }
  const suffix = h >= 12 ? (isBengali ? "PM" : "PM") : isBengali ? "AM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const formatted = `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
  return isBengali ? toBanglaDigits(formatted) : formatted;
}

/**
 * Single actionable priority medicine card.
 * Matches website GuardianTodayView / YourDayTimeline:
 * - Promoted directly under greeting ONLY when `overdue` or `upcoming`.
 * - Shown inside `YourDay` when `snoozed`.
 * - Never shown for already-taken/skipped doses.
 */
export function NativePriorityDoseCard({
  dose,
  inFlightDoseId,
  onDoseAction,
}: {
  dose: EnrichedDose;
  inFlightDoseId: string | null;
  onDoseAction: (
    dose: DoseOccurrence,
    action: "take" | "skip" | "snooze" | "undo"
  ) => void;
}) {
  const { palette, prefs, isBengali } = useA11yTheme();
  const copy = getMobileCopy(prefs.language);

  const badgeLabel =
    dose.computedState === "overdue"
      ? isBengali
        ? "এখনই ওষুধের সময়"
        : "Due now"
      : dose.computedState === "snoozed"
        ? isBengali
          ? "পরে মনে করানো হবে"
          : "Remind later"
        : isBengali
          ? "পরবর্তী ওষুধ"
          : "Up next";

  return (
    <ShongiCard
      tone="peach"
      style={styles.priorityCard}
    >
      <View testID="priority-dose-hero" style={{ gap: 10 }}>
        <View style={styles.rowBetween}>
          <ShongiBadge
            label={badgeLabel}
            tone={dose.computedState === "overdue" ? "pending" : "orange"}
          />
          <ShongiText size={15} weight="800" color={palette.ink}>
            {formatScheduledTime(dose.scheduledTime, isBengali)}
          </ShongiText>
        </View>

        <View style={{ gap: 3 }}>
          <ShongiText size={23} weight="800" color={palette.ink}>
            {dose.labelSnapshot}
          </ShongiText>
          <ShongiText size={15} color={palette.inkSecondary}>
            {[
              dose.dosageSnapshot,
              dose.genericNameSnapshot,
              dose.instructionsSnapshot,
            ]
              .filter(Boolean)
              .join(" · ")}
          </ShongiText>
        </View>

        <View style={{ gap: 9, marginTop: 2 }}>
          <ShongiButton
            testID="hero-dose-take-btn"
            label={copy.guardian.tookIt}
            onPress={() => onDoseAction(dose, "take")}
            loading={inFlightDoseId === dose.id}
            disabled={inFlightDoseId !== null}
            variant="primary"
            size="hero"
            icon="checkmark-circle"
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <ShongiButton
              testID="hero-dose-snooze-btn"
              label={copy.guardian.remindLater}
              onPress={() => onDoseAction(dose, "snooze")}
              disabled={inFlightDoseId !== null}
              variant="secondary"
              size="md"
              style={{ flex: 1 }}
            />
            <ShongiButton
              testID="hero-dose-skip-btn"
              label={copy.guardian.skipDose}
              onPress={() => onDoseAction(dose, "skip")}
              disabled={inFlightDoseId !== null}
              variant="ghost"
              size="md"
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </ShongiCard>
  );
}

/**
 * Unified "Your day" (`আজকের দিন`) section matching website `YourDayTimeline.tsx`.
 * Contains:
 * 1. Header + "Manage medicines" link
 * 2. Scoped Undo / Error feedback bar for the last acted dose (never attached to a different due card)
 * 3. Snoozed priority card (only when not already promoted above Moments)
 * 4. Positive clear-schedule card OR compact numbered chronological dose rows
 * 5. "I'm okay" + "Read my day" reassurance row
 * 6. Collapsible Meals & Hydration check-in + today's logged meals
 */
export function NativeYourDayCard({
  doses,
  dueOrSnoozedDose,
  hidePriorityDoseHero,
  inFlightDoseId,
  receipt,
  meals,
  tz,
  checkInBusy,
  checkInMessage,
  speaking,
  onDoseAction,
  onRetryFailedDose,
  onOpenMedicines,
  onImOkay,
  onReadMyDay,
  onLogMeal,
}: {
  doses: EnrichedDose[];
  dueOrSnoozedDose: EnrichedDose | null;
  hidePriorityDoseHero: boolean;
  inFlightDoseId: string | null;
  receipt: DoseActionReceipt | null;
  meals: MealLog[];
  tz: string;
  checkInBusy: boolean;
  checkInMessage: string;
  speaking: boolean;
  onDoseAction: (
    dose: DoseOccurrence,
    action: "take" | "skip" | "snooze" | "undo"
  ) => void;
  onRetryFailedDose: (receipt: DoseActionReceipt) => void;
  onOpenMedicines: () => void;
  onImOkay: () => void;
  onReadMyDay: () => void;
  onLogMeal: (input: {
    mealSlot: MealSlot;
    adequacy: MealAdequacy;
    foodNote?: string;
  }) => Promise<void>;
}) {
  const { palette, prefs, isBengali } = useA11yTheme();
  const copy = getMobileCopy(prefs.language);

  const [mealsExpanded, setMealsExpanded] = useState(false);
  const [mealSlot, setMealSlot] = useState<MealSlot>("lunch");
  const [foodNote, setFoodNote] = useState("");
  const [mealBusy, setMealBusy] = useState(false);
  const [mealFeedback, setMealFeedback] = useState("");

  const takenCount = doses.filter((d) => d.status === "taken").length;
  const allConfirmed = doses.length > 0 && takenCount === doses.length;

  const lastConfirmedDose =
    receipt &&
    (receipt.state === "saved" || receipt.state === "queued") &&
    (receipt.action === "take" || receipt.action === "skip")
      ? doses.find((d) => d.id === receipt.doseId) ?? null
      : null;

  const handleQuickMeal = async (adequacy: MealAdequacy) => {
    if (mealBusy) return;
    setMealBusy(true);
    setMealFeedback("");
    try {
      await onLogMeal({
        mealSlot,
        adequacy,
        foodNote: foodNote.trim() || undefined,
      });
      setFoodNote("");
      setMealFeedback(
        isBengali ? "খাবারের খোঁজ সংরক্ষিত হয়েছে।" : "Meal check-in saved."
      );
    } catch (err) {
      setMealFeedback(
        err instanceof Error
          ? err.message
          : isBengali
            ? "সংরক্ষণ করা যায়নি।"
            : "Could not save meal."
      );
    } finally {
      setMealBusy(false);
    }
  };

  return (
    <ShongiCard tone="white" style={styles.yourDayCard}>
      {/* Section Header */}
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <ShongiText size={11} weight="800" color={palette.orange}>
            {isBengali ? "আজকের ধারা" : "TODAY'S FLOW"}
          </ShongiText>
          <ShongiText size={21} weight="800" color={palette.ink}>
            {copy.guardian.dayPlan}
          </ShongiText>
        </View>
        <Pressable
          testID="your-day-manage-meds"
          onPress={onOpenMedicines}
          accessibilityRole="button"
          style={[
            styles.manageLink,
            {
              backgroundColor: palette.surfaceMuted,
              borderColor: palette.border,
            },
          ]}
        >
          <Ionicons name="medkit-outline" size={14} color={palette.orange} />
          <ShongiText size={13} weight="700" color={palette.ink}>
            {isBengali ? "ওষুধ ব্যবস্থাপনা" : "Manage medicines"}
          </ShongiText>
        </Pressable>
      </View>

      {/* Dose-scoped receipt & Undo strip (clearly tied to the acted medicine) */}
      {receipt ? (
        <View
          testID="dose-feedback-banner"
          style={[
            styles.receiptBar,
            {
              backgroundColor:
                receipt.state === "failed"
                  ? palette.sosRedBg
                  : receipt.state === "queued"
                    ? palette.surfacePeach
                    : receipt.state === "saving"
                      ? palette.surfaceMuted
                      : palette.confirmedGreenBg,
              borderColor:
                receipt.state === "failed"
                  ? palette.sosRedBorder
                  : receipt.state === "queued"
                    ? palette.orangePeach
                    : receipt.state === "saving"
                      ? palette.border
                      : palette.confirmedGreenBorder,
            },
          ]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <ShongiText
              testID="dose-feedback-text"
              size={14}
              weight="700"
              color={
                receipt.state === "failed"
                  ? palette.sosRed
                  : receipt.state === "queued"
                    ? palette.orange
                    : receipt.state === "saving"
                      ? palette.inkSecondary
                      : palette.confirmedGreen
              }
            >
              {receipt.label}
            </ShongiText>
            {receipt.timestampUtc ? (
              <ShongiText size={12} color={palette.inkSecondary}>
                {formatTimeInTimezone(receipt.timestampUtc, tz, prefs.language)}
              </ShongiText>
            ) : null}
          </View>

          {receipt.state === "failed" ? (
            <ShongiButton
              testID="dose-retry-btn"
              label={copy.common.retry}
              onPress={() => onRetryFailedDose(receipt)}
              variant="primary"
            />
          ) : lastConfirmedDose ? (
            <ShongiButton
              testID="hero-dose-undo-btn"
              label={copy.common.undo}
              onPress={() => onDoseAction(lastConfirmedDose, "undo")}
              disabled={inFlightDoseId !== null}
              variant="secondary"
            />
          ) : null}
        </View>
      ) : null}

      {/* Snoozed dose hero appears INSIDE Your Day only when not already promoted above Moments */}
      {!hidePriorityDoseHero && dueOrSnoozedDose ? (
        <NativePriorityDoseCard
          dose={dueOrSnoozedDose}
          inFlightDoseId={inFlightDoseId}
          onDoseAction={onDoseAction}
        />
      ) : null}

      {/* Schedule State: Empty vs All Done vs Compact Numbered Chronological Plan */}
      {doses.length === 0 ? (
        <View
          testID="your-day-clear-schedule"
          style={[
            styles.emptyBox,
            {
              backgroundColor: palette.surfacePeach,
              borderColor: palette.orangePeach,
            },
          ]}
        >
          <ShongiText size={17} weight="800" color={palette.ink}>
            {copy.guardian.scheduleClearTitle}
          </ShongiText>
          <ShongiText size={14} color={palette.inkSecondary}>
            {copy.guardian.scheduleClearDesc}
          </ShongiText>
          <ShongiButton
            label={
              isBengali ? "ওষুধ যোগ বা স্ক্যান করুন" : "Add or scan medicines"
            }
            onPress={onOpenMedicines}
            variant="soft"
            icon="scan-outline"
          />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {allConfirmed ? (
            <View
              testID="your-day-all-confirmed"
              style={[
                styles.allDoneBanner,
                {
                  backgroundColor: palette.confirmedGreenBg,
                  borderColor: palette.confirmedGreenBorder,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={palette.confirmedGreen}
              />
              <ShongiText
                size={15}
                weight="700"
                color={palette.confirmedGreen}
                style={{ flex: 1 }}
              >
                {copy.guardian.allMedsDone}
              </ShongiText>
            </View>
          ) : (
            <View style={styles.rowBetween}>
              <ShongiText size={14} weight="700" color={palette.inkSecondary}>
                {isBengali ? "দিনের ওষুধের তালিকা" : "Today's medicine timeline"}
              </ShongiText>
              <ShongiBadge
                label={
                  isBengali
                    ? `${toBanglaDigits(takenCount)}/${toBanglaDigits(doses.length)} সম্পন্ন`
                    : `${takenCount} of ${doses.length} confirmed`
                }
                tone="orange"
              />
            </View>
          )}

          {doses.map((dose, idx) => {
            const indexLabel = String(idx + 1).padStart(2, "0");
            const isTaken = dose.status === "taken";
            const isSkipped = dose.status === "skipped";
            return (
              <View
                key={dose.id}
                testID={`timeline-dose-${dose.id}`}
                style={[
                  styles.timelineRow,
                  {
                    backgroundColor: isTaken
                      ? palette.confirmedGreenBg
                      : palette.surfaceMuted,
                    borderColor: isTaken
                      ? palette.confirmedGreenBorder
                      : palette.border,
                  },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <ShongiText
                    size={12}
                    weight="700"
                    color={
                      isTaken ? palette.confirmedGreen : palette.inkSecondary
                    }
                  >
                    {isBengali ? toBanglaDigits(indexLabel) : indexLabel} ·{" "}
                    {formatScheduledTime(dose.scheduledTime, isBengali)}
                    {isTaken && dose.confirmedAtUtc
                      ? ` · ${isBengali ? "নিশ্চিত" : "Confirmed"} ${formatTimeInTimezone(dose.confirmedAtUtc, tz, prefs.language)}`
                      : isSkipped
                        ? ` · ${isBengali ? "বাদ দেওয়া" : "Skipped"}`
                        : ""}
                  </ShongiText>
                  <ShongiText size={16} weight="700" color={palette.ink}>
                    {dose.labelSnapshot}
                  </ShongiText>
                  {dose.dosageSnapshot ? (
                    <ShongiText size={13} color={palette.inkSecondary}>
                      {dose.dosageSnapshot}
                    </ShongiText>
                  ) : null}
                </View>

                {dose.status === "scheduled" ? (
                  <ShongiButton
                    testID={`dose-take-${dose.id}`}
                    label={isBengali ? "খেয়েছি" : "I took it"}
                    onPress={() => onDoseAction(dose, "take")}
                    disabled={inFlightDoseId !== null}
                    variant="primary"
                  />
                ) : (
                  <ShongiButton
                    testID={`dose-undo-${dose.id}`}
                    label={copy.common.undo}
                    onPress={() => onDoseAction(dose, "undo")}
                    disabled={inFlightDoseId !== null}
                    variant="secondary"
                  />
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Warm Reassurance Row: I'm okay + Read my day */}
      <View style={styles.reassuranceRow}>
        <Pressable
          testID="parent-im-okay-btn"
          onPress={onImOkay}
          disabled={checkInBusy}
          accessibilityRole="button"
          style={[
            styles.reassurancePill,
            {
              backgroundColor: palette.confirmedGreenBg,
              borderColor: palette.confirmedGreenBorder,
              flex: 1,
            },
          ]}
        >
          <Ionicons
            name="checkmark-circle-outline"
            size={19}
            color={palette.confirmedGreen}
          />
          <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
            {copy.guardian.imOkayBtn}
          </ShongiText>
        </Pressable>

        <Pressable
          testID="parent-read-my-day"
          onPress={onReadMyDay}
          accessibilityRole="button"
          style={[
            styles.reassurancePill,
            {
              backgroundColor: palette.surfacePeachStrong,
              borderColor: palette.orangePeach,
              flex: 1,
            },
          ]}
        >
          <Ionicons
            name={speaking ? "stop-circle-outline" : "volume-high-outline"}
            size={19}
            color={palette.orange}
          />
          <ShongiText size={14} weight="700" color={palette.orange}>
            {speaking ? copy.guardian.stopReading : copy.guardian.readMyDay}
          </ShongiText>
        </Pressable>
      </View>

      {checkInMessage ? (
        <ShongiText size={13} weight="700" color={palette.confirmedGreen}>
          {checkInMessage}
        </ShongiText>
      ) : null}

      {/* Collapsible Meals & Hydration Drawer */}
      <View style={[styles.mealsSection, { borderTopColor: palette.border }]}>
        <Pressable
          testID="your-day-meals-toggle"
          onPress={() => setMealsExpanded((v) => !v)}
          accessibilityRole="button"
          style={styles.rowBetween}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="restaurant-outline" size={18} color={palette.orange} />
            <ShongiText size={16} weight="800">
              {copy.guardian.mealsTitle}
            </ShongiText>
            {meals.length > 0 ? (
              <ShongiBadge
                label={
                  isBengali
                    ? `${toBanglaDigits(meals.length)}টি লেখা হয়েছে`
                    : `${meals.length} logged`
                }
                tone="confirmed"
              />
            ) : null}
          </View>
          <Ionicons
            name={mealsExpanded ? "chevron-up" : "chevron-down"}
            size={20}
            color={palette.inkSecondary}
          />
        </Pressable>

        {mealsExpanded ? (
          <View style={{ gap: 10, marginTop: 10 }}>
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

            <TextInput
              testID="today-meal-note-input"
              value={foodNote}
              onChangeText={setFoodNote}
              placeholder={
                isBengali
                  ? "কী খেয়েছেন? (ঐচ্ছিক, যেমন: ভাত ও মাছের ঝোল)"
                  : "What did you eat? (optional, e.g. Rice & fish curry)"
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

            <View style={styles.mealGrid}>
              {(["full", "light", "skipped", "unsure"] as MealAdequacy[]).map(
                (ad) => (
                  <ShongiButton
                    key={ad}
                    testID={`today-meal-adequacy-${ad}`}
                    label={copy.guardian.mealAdequacy[ad]}
                    onPress={() => void handleQuickMeal(ad)}
                    loading={mealBusy}
                    variant={ad === "full" ? "primary" : "secondary"}
                    style={{ width: "48%" }}
                  />
                )
              )}
            </View>

            {mealFeedback ? (
              <ShongiText size={13} weight="700" color={palette.confirmedGreen}>
                {mealFeedback}
              </ShongiText>
            ) : null}

            {meals.length > 0 ? (
              <View style={{ gap: 6 }}>
                {meals.slice(0, 4).map((m) => (
                  <View
                    key={m.id}
                    style={[
                      styles.loggedMealRow,
                      {
                        backgroundColor: palette.surfaceMuted,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <ShongiText size={14} weight="700">
                        {copy.guardian.mealSlots[m.mealSlot]}
                      </ShongiText>
                      {m.foodNote ? (
                        <ShongiText size={13} color={palette.inkSecondary}>
                          {m.foodNote}
                        </ShongiText>
                      ) : null}
                    </View>
                    <ShongiBadge
                      label={copy.guardian.mealAdequacy[m.adequacy]}
                      tone={m.adequacy === "skipped" ? "pending" : "confirmed"}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </ShongiCard>
  );
}

const styles = StyleSheet.create({
  priorityCard: {
    padding: SHONGI_SPACING.xl,
  },
  yourDayCard: {
    gap: 12,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  manageLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  receiptBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
  emptyBox: {
    padding: 16,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
    gap: 8,
  },
  allDoneBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
  timelineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
  reassuranceRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  reassurancePill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  mealsSection: {
    borderTopWidth: 1,
    paddingTop: 12,
  },
  mealGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  loggedMealRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: 10,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
});
