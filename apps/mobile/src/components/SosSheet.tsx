import React, { useState } from "react";
import {
  Linking,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiText,
} from "./ShongiUI";
import { SHONGI_RADII } from "@/theme/tokens";
import type { SosIncident } from "@shongi/shared";

export function SosSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { guardianData, isOnline, refreshData } = useAuth();
  const { palette, isBengali } = useA11yTheme();
  const activeSos = guardianData?.activeSos ?? null;
  const primaryContact =
    guardianData?.emergencyContacts?.find((c) => c.isPrimary) ||
    guardianData?.emergencyContacts?.[0] ||
    null;

  const [isTestMode, setIsTestMode] = useState(true);
  const [confirmArmed, setConfirmArmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [manualBpm, setManualBpm] = useState("");
  const [locationBusy, setLocationBusy] = useState(false);

  const dialNumber = (phone: string) => {
    const clean = phone.replace(/[^\d+]/g, "");
    if (!clean) return;
    Linking.openURL(`tel:${clean}`).catch(() => undefined);
  };

  const handleTriggerSos = async () => {
    setErrorMessage("");
    setStatusMessage("");
    if (!isOnline) {
      // NEVER silently queue SOS offline! Give immediate direct call controls.
      setErrorMessage(
        isBengali
          ? "ইন্টারনেট নেই — জরুরি সতর্কতা অফলাইনে কিউ করা হয় না। সরাসরি ৯৯৯ বা পরিবারের নম্বরে কল করুন।"
          : "You are offline — SOS is never silently queued. Call 999 or your emergency contact directly below."
      );
      return;
    }

    setSubmitting(true);
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => undefined
      );
      let lat: number | undefined;
      let lng: number | undefined;
      let accuracyMeters: number | undefined;

      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status === "granted") {
          const pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
          accuracyMeters = pos.coords.accuracy ?? undefined;
        }
      } catch {
        // Proceed with saved home address snapshot even if GPS unavailable
      }

      const res = await shongiApi<{ incident: SosIncident }>("/api/sos", {
        method: "POST",
        body: {
          isTest: isTestMode,
          lat,
          lng,
          accuracyMeters,
        },
      });
      await refreshData({ silent: true });
      setConfirmArmed(false);
      setStatusMessage(
        isBengali
          ? isTestMode
            ? `টেস্ট এসওএস পাঠানো হয়েছে (${res.incident.notifiedRecipientCount} জন অবহিত)।`
            : `জরুরি এসওএস পাঠানো হয়েছে! পরিবারকে জানানো হয়েছে।`
          : isTestMode
            ? `Test SOS sent (${res.incident.notifiedRecipientCount} notified).`
            : `Emergency SOS sent! Family members have been alerted.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : isBengali
            ? "এসওএস পাঠানো যায়নি। সরাসরি কল করুন।"
            : "Could not send SOS alert. Please call directly."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSos = async () => {
    if (!activeSos) return;
    setSubmitting(true);
    setErrorMessage("");
    try {
      await shongiApi(`/api/sos/${activeSos.id}/cancel`, {
        method: "POST",
        body: { reason: "guardian_cancelled_mobile" },
      });
      await refreshData({ silent: true });
      setStatusMessage(
        isBengali ? "এসওএস বাতিল করা হয়েছে।" : "SOS has been cancelled."
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not cancel SOS."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAttachLocation = async () => {
    if (!activeSos) return;
    setLocationBusy(true);
    setErrorMessage("");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setErrorMessage(
          isBengali
            ? "লোকেশন অনুমতি দেওয়া হয়নি। সংরক্ষিত বাড়ির ঠিকানা দেখানো হচ্ছে।"
            : "Location permission denied. Your saved home address remains visible."
        );
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      await shongiApi(`/api/sos/${activeSos.id}/location`, {
        method: "POST",
        body: {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy ?? 25,
          source: "live_gps",
        },
      });
      await refreshData({ silent: true });
      setStatusMessage(
        isBengali ? "বর্তমান অবস্থান যুক্ত হয়েছে।" : "Live GPS location attached."
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not update location."
      );
    } finally {
      setLocationBusy(false);
    }
  };

  const handleManualHeartRate = async () => {
    if (!activeSos) return;
    const bpm = Number.parseInt(manualBpm.trim(), 10);
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 240) {
      setErrorMessage(
        isBengali
          ? "সঠিক হৃদস্পন্দন লিখুন (৩০–২৪০ BPM)।"
          : "Enter a valid heart rate between 30 and 240 BPM."
      );
      return;
    }
    setSubmitting(true);
    setErrorMessage("");
    try {
      await shongiApi(`/api/sos/${activeSos.id}/heart-rate`, {
        method: "POST",
        body: { bpm, source: "manual", deviceName: "Manual entry" },
      });
      setManualBpm("");
      await refreshData({ silent: true });
      setStatusMessage(
        isBengali
          ? `হৃদস্পন্দন ${bpm} BPM সংরক্ষিত হয়েছে।`
          : `Heart rate ${bpm} BPM attached.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not record heart rate."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      title={isBengali ? "জরুরি এসওএস সাহায্য" : "Emergency SOS"}
      onClose={() => {
        setConfirmArmed(false);
        onClose();
      }}
    >
      <View style={{ gap: 14 }}>
        <View style={styles.directCallRow}>
          <ShongiButton
            testID="sos-call-999"
            label={isBengali ? "৯৯৯ জরুরি কল" : "Call 999"}
            onPress={() => dialNumber("999")}
            variant="danger"
            size="lg"
            icon="call"
            style={{ flex: 1 }}
          />
          {primaryContact?.phone ? (
            <ShongiButton
              testID="sos-call-family"
              label={
                isBengali
                  ? `${primaryContact.name}-কে কল`
                  : `Call ${primaryContact.name}`
              }
              onPress={() => dialNumber(primaryContact.phone)}
              variant="secondary"
              size="lg"
              icon="people"
              style={{ flex: 1 }}
            />
          ) : null}
        </View>

        {!isOnline ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {isBengali
                ? "ইন্টারনেট সংযোগ নেই। উপরের ৯৯৯ বা পরিবারের নম্বরে সরাসরি কল করুন।"
                : "Offline detected. Emergency alerts are not queued offline — call 999 or family directly."}
            </ShongiText>
          </ShongiCard>
        ) : null}

        {activeSos ? (
          <ShongiCard tone="danger">
            <ShongiBadge
              label={
                activeSos.isTest
                  ? isBengali
                    ? "সক্রিয় টেস্ট এসওএস"
                    : "ACTIVE TEST SOS"
                  : isBengali
                    ? "সক্রিয় জরুরি এসওএস"
                    : "ACTIVE EMERGENCY SOS"
              }
              tone="danger"
            />
            <ShongiText size={15} weight="700" color={palette.ink}>
              {activeSos.activeResponderName
                ? isBengali
                  ? `${activeSos.activeResponderName} সাড়া দিচ্ছেন।`
                  : `${activeSos.activeResponderName} is responding.`
                : isBengali
                  ? `${activeSos.notifiedRecipientCount} জন পরিবারের সদস্যকে জানানো হয়েছে।`
                  : `${activeSos.notifiedRecipientCount} family contact(s) notified.`}
            </ShongiText>
            {activeSos.savedHomeAddressSnapshot ? (
              <ShongiText size={13} color={palette.inkSecondary}>
                {isBengali ? "ঠিকানা: " : "Home: "}
                {activeSos.savedHomeAddressSnapshot}
              </ShongiText>
            ) : null}

            <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
              <ShongiButton
                label={isBengali ? "GPS পাঠান" : "Share GPS"}
                onPress={handleAttachLocation}
                loading={locationBusy}
                variant="secondary"
                icon="location-outline"
                style={{ flex: 1 }}
              />
              <ShongiButton
                testID="sos-cancel-btn"
                label={isBengali ? "এসওএস বাতিল" : "Cancel SOS"}
                onPress={handleCancelSos}
                loading={submitting}
                variant="primary"
                style={{ flex: 1 }}
              />
            </View>

            <View style={styles.bpmRow}>
              <TextInput
                value={manualBpm}
                onChangeText={setManualBpm}
                keyboardType="number-pad"
                placeholder={isBengali ? "হৃদস্পন্দন (BPM)" : "Heart rate (BPM)"}
                placeholderTextColor={palette.inkMuted}
                style={[
                  styles.bpmInput,
                  {
                    borderColor: palette.borderStrong,
                    color: palette.ink,
                    backgroundColor: palette.surface,
                  },
                ]}
              />
              <ShongiButton
                label={isBengali ? "যুক্ত করুন" : "Save BPM"}
                onPress={handleManualHeartRate}
                variant="secondary"
              />
            </View>
          </ShongiCard>
        ) : (
          <ShongiCard tone="muted">
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <ShongiText size={15} weight="700">
                  {isBengali ? "টেস্ট মোড (নিরাপদ পরীক্ষা)" : "Test Mode (Safe drill)"}
                </ShongiText>
                <ShongiText size={13} color={palette.inkSecondary}>
                  {isBengali
                    ? "চালু থাকলে এটি টেস্ট হিসেবে চিহ্নিত হবে।"
                    : "Marks the alert clearly as a test so family is not alarmed."}
                </ShongiText>
              </View>
              <Switch
                testID="sos-test-mode-switch"
                value={isTestMode}
                onValueChange={setIsTestMode}
                trackColor={{ false: palette.borderStrong, true: palette.orange }}
                thumbColor="#FFFFFF"
              />
            </View>

            {!confirmArmed ? (
              <ShongiButton
                testID="sos-arm-btn"
                label={
                  isTestMode
                    ? isBengali
                      ? "টেস্ট এসওএস প্রস্তুত করুন"
                      : "Prepare Test SOS"
                    : isBengali
                      ? "পরিবারকে জরুরি এসওএস পাঠান"
                      : "Alert Family Emergency SOS"
                }
                onPress={() => setConfirmArmed(true)}
                variant={isTestMode ? "primary" : "danger"}
                size="hero"
                icon="alert-circle-outline"
              />
            ) : (
              <View style={{ gap: 10 }}>
                <ShongiText size={15} weight="700" color={palette.sosRed}>
                  {isTestMode
                    ? isBengali
                      ? "নিশ্চিত করুন: পরিবারকে টেস্ট এসওএস পাঠাতে চান?"
                      : "Confirm: Send a Test SOS alert to your family?"
                    : isBengali
                      ? "নিশ্চিত করুন: এখনই জরুরি এসওএস পাঠাতে চান?"
                      : "Confirm: Send an urgent Emergency SOS now?"}
                </ShongiText>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <ShongiButton
                    label={isBengali ? "না, বাতিল" : "Cancel"}
                    onPress={() => setConfirmArmed(false)}
                    variant="secondary"
                    style={{ flex: 1 }}
                  />
                  <ShongiButton
                    testID="sos-confirm-send"
                    label={isBengali ? "হ্যাঁ, পাঠান" : "Yes, send SOS"}
                    onPress={handleTriggerSos}
                    loading={submitting}
                    variant="danger"
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            )}
          </ShongiCard>
        )}

        {statusMessage ? (
          <ShongiCard tone="confirmed">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={palette.confirmedGreen}
              />
              <ShongiText
                size={14}
                weight="700"
                color={palette.confirmedGreen}
                style={{ flex: 1 }}
              >
                {statusMessage}
              </ShongiText>
            </View>
          </ShongiCard>
        ) : null}

        {errorMessage ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {errorMessage}
            </ShongiText>
          </ShongiCard>
        ) : null}
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  directCallRow: {
    flexDirection: "row",
    gap: 10,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 8,
  },
  bpmRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  bpmInput: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 16,
  },
});
