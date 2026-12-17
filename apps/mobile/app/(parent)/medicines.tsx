import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Ionicons } from "@expo/vector-icons";
import { getLocalDateInTimezone, toBanglaDigits } from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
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
import { SosSheet } from "@/components/SosSheet";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

type MedTab = "today" | "my_meds" | "scanner" | "prescriptions" | "history";

interface PrescriptionItemDraft {
  id: string;
  brandName: string;
  genericName?: string | null;
  strength?: string | null;
  dosageAmount?: string | null;
  frequencyText?: string | null;
  foodInstruction?: string | null;
  durationText?: string | null;
  suggestedReminderTimes?: string[];
  warnings?: { code?: string; en?: string; bn?: string; message?: string }[];
  status?: string;
}

interface PrescriptionRecord {
  id: string;
  doctorName?: string | null;
  hospitalName?: string | null;
  prescriptionDate?: string | null;
  status: string;
  patientNameMismatch?: boolean;
  medicines: PrescriptionItemDraft[];
  investigations?: { id: string; testName: string; notes?: string }[];
  followUps?: { id: string; summary: string; scheduledDate?: string | null }[];
}

interface MedicinesHubResponse {
  prescriptions?: PrescriptionRecord[];
  inventory?: {
    id: string;
    medicineName: string;
    remainingQuantity: number;
    unit: string;
    lowStockThreshold: number;
  }[];
  followUps?: {
    id: string;
    doctorName?: string | null;
    scheduledDate?: string | null;
    summary: string;
    completed?: boolean;
  }[];
  history?: {
    id: string;
    localDate: string;
    labelSnapshot: string;
    status: string;
    scheduledTime: string;
  }[];
}

interface MedExResult {
  results?: {
    brandName?: string;
    genericName?: string;
    strength?: string;
    dosageForm?: string;
    manufacturer?: string;
  }[];
}

export default function ParentMedicinesScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { profile, guardianData, refreshData } = useAuth();
  const { palette, isBengali, speak } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();

  const [tab, setTab] = useState<MedTab>(
    params.tab === "scanner" ? "scanner" : "today"
  );
  const [sosOpen, setSosOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hub, setHub] = useState<MedicinesHubResponse | null>(null);
  const [loadingHub, setLoadingHub] = useState(false);

  // Manual Medicine Add Sheet
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [medLabel, setMedLabel] = useState("");
  const [medGeneric, setMedGeneric] = useState("");
  const [medDosage, setMedDosage] = useState("500mg");
  const [medTime, setMedTime] = useState("08:30");
  const [medInstructions, setMedInstructions] = useState("After breakfast");
  const [medexQuery, setMedexQuery] = useState("");
  const [medexResults, setMedexResults] = useState<
    NonNullable<MedExResult["results"]>
  >([]);
  const [medexBusy, setMedexBusy] = useState(false);

  // Osudh Chokh Scanner State
  const [scanBusy, setScanBusy] = useState(false);
  const [manualRxText, setManualRxText] = useState("");
  const [activeDraft, setActiveDraft] = useState<PrescriptionRecord | null>(
    null
  );
  const [selectedItemIds, setSelectedItemIds] = useState<Record<string, boolean>>(
    {}
  );
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const loadHub = useCallback(async () => {
    setLoadingHub(true);
    try {
      const data = await shongiApi<MedicinesHubResponse>("/api/medicines/hub");
      setHub(data);
    } catch {
      // keep existing guardianData schedules usable offline
    } finally {
      setLoadingHub(false);
    }
  }, []);

  useEffect(() => {
    loadHub();
  }, [loadHub]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshData({ silent: true }), loadHub()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleMedexSearch = async () => {
    if (!medexQuery.trim()) return;
    setMedexBusy(true);
    try {
      const res = await shongiApi<MedExResult>(
        `/api/medicines/lookup?q=${encodeURIComponent(medexQuery.trim())}`
      );
      setMedexResults(res.results ?? []);
    } catch {
      setMedexResults([]);
    } finally {
      setMedexBusy(false);
    }
  };

  const handleAddManualMedicine = async () => {
    if (!medLabel.trim()) return;
    setErrorMsg("");
    try {
      await shongiApi("/api/guardian/medications", {
        method: "POST",
        body: {
          label: medLabel.trim(),
          genericName: medGeneric.trim(),
          dosage: medDosage.trim() || "1 tablet",
          instructions:
            medInstructions.trim() || "1 in the morning after meal",
          reminderTime: /^\d{2}:\d{2}$/.test(medTime.trim())
            ? medTime.trim()
            : "08:30",
        },
      });
      setAddModalOpen(false);
      setMedLabel("");
      setMedGeneric("");
      await Promise.all([refreshData({ silent: true }), loadHub()]);
      setFeedback(
        isBengali
          ? "নতুন ওষুধ আপনার সময়সূচীতে যুক্ত হয়েছে।"
          : "Medicine added to your schedule."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not add medicine."
      );
    }
  };

  const submitScanPages = async (
    pages?: { dataUrl: string; mimeType: string; fileName: string }[],
    rawText?: string
  ) => {
    setScanBusy(true);
    setErrorMsg("");
    setFeedback("");
    try {
      const res = await shongiApi<{ prescription?: PrescriptionRecord }>(
        "/api/medicines/scan-prescription",
        {
          method: "POST",
          timeoutMs: 35000,
          body: {
            pages: pages && pages.length > 0 ? pages : undefined,
            manualRawText: rawText?.trim() || undefined,
            consentToAiProcessing: true,
            sharedWithFamily: true,
          },
        }
      );
      if (res.prescription) {
        setActiveDraft(res.prescription);
        const initial: Record<string, boolean> = {};
        for (const m of res.prescription.medicines ?? []) {
          initial[m.id] = true;
        }
        setSelectedItemIds(initial);
        setFeedback(
          isBengali
            ? "প্রেসক্রিপশন পড়া হয়েছে। নিশ্চিত করার আগে নিচের তালিকাটি দেখে নিন।"
            : "Prescription extracted. Please review every medicine below before adding."
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBengali
            ? "প্রেসক্রিপশন স্ক্যান করা যায়নি। নিচে লিখে বা হাতে ওষুধ যোগ করুন।"
            : "Scan failed. You can paste prescription text or add medicines manually."
      );
    } finally {
      setScanBusy(false);
    }
  };

  const handleCaptureCamera = async () => {
    setErrorMsg("");
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== "granted") {
      setErrorMsg(
        isBengali
          ? "ক্যামেরার অনুমতি দেওয়া হয়নি। গ্যালারি বা ম্যানুয়াল এন্ট্রি ব্যবহার করুন।"
          : "Camera permission denied. Choose a photo from library or type the medicine below."
      );
      return;
    }
    const picked = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      base64: true,
      quality: 0.72,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    const b64 =
      asset.base64 ||
      (await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      }));
    const mime = asset.mimeType || "image/jpeg";
    await submitScanPages([
      {
        dataUrl: `data:${mime};base64,${b64}`,
        mimeType: mime,
        fileName: asset.fileName || "prescription-camera.jpg",
      },
    ]);
  };

  const handlePickGallery = async () => {
    setErrorMsg("");
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") {
      setErrorMsg(
        isBengali ? "ফটো লাইব্রেরির অনুমতি প্রয়োজন।" : "Photo library permission is needed."
      );
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      base64: true,
      quality: 0.72,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    const b64 =
      asset.base64 ||
      (await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      }));
    const mime = asset.mimeType || "image/jpeg";
    await submitScanPages([
      {
        dataUrl: `data:${mime};base64,${b64}`,
        mimeType: mime,
        fileName: asset.fileName || "prescription-photo.jpg",
      },
    ]);
  };

  const handlePickPdf = async () => {
    setErrorMsg("");
    const doc = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      copyToCacheDirectory: true,
    });
    if (doc.canceled || !doc.assets?.[0]) return;
    const asset = doc.assets[0];
    const b64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const mime = asset.mimeType || "application/pdf";
    await submitScanPages([
      {
        dataUrl: `data:${mime};base64,${b64}`,
        mimeType: mime,
        fileName: asset.name || "prescription.pdf",
      },
    ]);
  };

  const handleConfirmDraft = async () => {
    if (!activeDraft) return;
    setConfirmBusy(true);
    setErrorMsg("");
    try {
      const todayIso = getLocalDateInTimezone(
        new Date(),
        profile?.timezone || "Asia/Dhaka"
      );
      const confirmItems = (activeDraft.medicines ?? [])
        .filter((m) => selectedItemIds[m.id] !== false)
        .map((m) => ({
          medicineId: m.id,
          startDate: todayIso,
          // Default to morning after-meal ("08:30") unless prescription explicitly provided times
          reminderTimes:
            m.suggestedReminderTimes && m.suggestedReminderTimes.length > 0
              ? m.suggestedReminderTimes
              : ["08:30"],
          overridePatientMismatchConfirmed: true,
        }));
      await shongiApi(`/api/medicines/prescriptions/${activeDraft.id}/confirm`, {
        method: "POST",
        body: { confirmItems },
      });
      setActiveDraft(null);
      setManualRxText("");
      await Promise.all([refreshData({ silent: true }), loadHub()]);
      setTab("my_meds");
      setFeedback(
        isBengali
          ? "নির্বাচিত ওষুধগুলো আপনার রিমাইন্ডারে যুক্ত হয়েছে!"
          : "Selected medicines have been confirmed and scheduled!"
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not confirm prescription schedule."
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  const schedules = guardianData?.schedules ?? [];
  const doses = guardianData?.doses ?? [];
  const takenCount = doses.filter((d) => d.status === "taken").length;

  const segments = useMemo(
    () => [
      { key: "today" as MedTab, label: isBengali ? "আজ" : "Today" },
      { key: "my_meds" as MedTab, label: isBengali ? "আমার ওষুধ" : "My Medicines" },
      { key: "scanner" as MedTab, label: isBengali ? "ওষুধ চোখ" : "Osudh Chokh" },
      { key: "prescriptions" as MedTab, label: isBengali ? "প্রেসক্রিপশন" : "Prescriptions" },
      { key: "history" as MedTab, label: isBengali ? "ইতিহাস" : "History" },
    ],
    [isBengali]
  );

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={isBengali ? "ওষুধ ও ওষুধ চোখ" : "Medicines & Osudh Chokh"}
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
        <View style={styles.rowBetween}>
          <ShongiText size={26} weight="800">
            {isBengali ? "ওষুধ ব্যবস্থাপনা" : "Medicines"}
          </ShongiText>
          <ShongiButton
            testID="med-add-manual-btn"
            label={isBengali ? "+ নতুন ওষুধ" : "+ Add"}
            onPress={() => setAddModalOpen(true)}
            variant="soft"
          />
        </View>

        <SlidingSegmentTrack
          items={segments}
          selectedKey={tab}
          onSelect={setTab}
        />

        {feedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          </ShongiCard>
        ) : null}

        {errorMsg ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {errorMsg}
            </ShongiText>
          </ShongiCard>
        ) : null}

        {loadingHub && !hub ? (
          <ActivityIndicator color={palette.orange} />
        ) : null}

        {/* TAB 1: TODAY */}
        {tab === "today" ? (
          <View style={{ gap: 12 }}>
            <ShongiCard tone="peach">
              <ShongiText size={18} weight="800">
                {isBengali
                  ? `আজ ${toBanglaDigits(doses.length)}টি ডোজের মধ্যে ${toBanglaDigits(takenCount)}টি নিশ্চিত হয়েছে`
                  : `${takenCount} of ${doses.length} scheduled doses recorded today`}
              </ShongiText>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                <ShongiButton
                  label={isBengali ? "প্রেসক্রিপশন স্ক্যান" : "Scan Prescription"}
                  onPress={() => setTab("scanner")}
                  icon="scan-outline"
                  style={{ flex: 1 }}
                />
                <ShongiButton
                  label={isBengali ? "হাতে যোগ করুন" : "Add Manual"}
                  onPress={() => setAddModalOpen(true)}
                  variant="secondary"
                  style={{ flex: 1 }}
                />
              </View>
            </ShongiCard>

            {doses.map((dose) => (
              <ShongiCard
                key={dose.id}
                tone={dose.status === "taken" ? "confirmed" : "white"}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <ShongiText size={17} weight="700">
                      {dose.labelSnapshot} ({dose.dosageSnapshot})
                    </ShongiText>
                    <ShongiText size={14} color={palette.inkSecondary}>
                      {isBengali
                        ? toBanglaDigits(dose.scheduledTime)
                        : dose.scheduledTime}{" "}
                      · {dose.instructionsSnapshot || (isBengali ? "খাবারের পরে" : "After meal")}
                    </ShongiText>
                  </View>
                  <Pressable
                    onPress={() =>
                      speak(
                        `${dose.labelSnapshot}, ${dose.dosageSnapshot}, ${dose.instructionsSnapshot || ""}`
                      )
                    }
                    accessibilityLabel={isBengali ? "পড়ে শোনাও" : "Read aloud"}
                    style={[
                      styles.iconBtn,
                      { backgroundColor: palette.surfacePeachStrong },
                    ]}
                  >
                    <Ionicons
                      name="volume-high-outline"
                      size={20}
                      color={palette.orange}
                    />
                  </Pressable>
                </View>
              </ShongiCard>
            ))}

            {(hub?.inventory ?? []).some(
              (inv) => inv.remainingQuantity <= inv.lowStockThreshold
            ) ? (
              <ShongiCard tone="muted">
                <ShongiText size={16} weight="700" color={palette.pendingAmber}>
                  {isBengali ? "কম স্টক সতর্কতা" : "Low-stock reminders"}
                </ShongiText>
                {(hub?.inventory ?? [])
                  .filter((i) => i.remainingQuantity <= i.lowStockThreshold)
                  .map((i) => (
                    <ShongiText key={i.id} size={14} color={palette.ink}>
                      • {i.medicineName}: {i.remainingQuantity} {i.unit}
                    </ShongiText>
                  ))}
              </ShongiCard>
            ) : null}
          </View>
        ) : null}

        {/* TAB 2: MY MEDICINES */}
        {tab === "my_meds" ? (
          <View style={{ gap: 10 }}>
            {schedules.length === 0 ? (
              <ShongiCard tone="muted">
                <ShongiText size={15} color={palette.inkSecondary}>
                  {isBengali
                    ? "এখনো কোনো নিয়মিত ওষুধ যোগ করা হয়নি।"
                    : "No active medicines saved yet."}
                </ShongiText>
              </ShongiCard>
            ) : (
              schedules.map((s) => (
                <ShongiCard key={s.id} tone="white">
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <ShongiText size={18} weight="800">
                        {s.label}
                      </ShongiText>
                      <ShongiText size={14} color={palette.inkSecondary}>
                        {[s.genericName, s.dosage, s.reminderTime]
                          .filter(Boolean)
                          .join(" · ")}
                      </ShongiText>
                      {s.instructions ? (
                        <ShongiText size={14} color={palette.ink}>
                          {s.instructions}
                        </ShongiText>
                      ) : null}
                    </View>
                    <Pressable
                      onPress={() =>
                        speak(
                          s.childVoiceScriptBn ||
                            `${s.label}, ${s.dosage}, ${s.instructions}`
                        )
                      }
                      style={[
                        styles.iconBtn,
                        { backgroundColor: palette.surfacePeachStrong },
                      ]}
                    >
                      <Ionicons
                        name="volume-high-outline"
                        size={20}
                        color={palette.orange}
                      />
                    </Pressable>
                  </View>
                </ShongiCard>
              ))
            )}
          </View>
        ) : null}

        {/* TAB 3: OSUDH CHOKH AI SCANNER */}
        {tab === "scanner" ? (
          <View style={{ gap: 12 }}>
            <ShongiCard tone="peach">
              <ShongiBadge
                label={isBengali ? "ওষুধ চোখ · AI সহায়ক" : "OSUDH CHOKH · AI SCANNER"}
                tone="orange"
              />
              <ShongiText size={22} weight="800">
                {isBengali
                  ? "আপনার প্রেসক্রিপশন বুঝে নিন।"
                  : "Understand your prescription."}
              </ShongiText>
              <ShongiText size={15} color={palette.inkSecondary}>
                {isBengali
                  ? "ছবি তুলুন, গ্যালারি বা PDF দিন। কোনো ওষুধ স্বয়ংক্রিয়ভাবে যোগ হবে না—আপনি যাচাই করে নিশ্চিত করলেই সময়সূচীতে যুক্ত হবে।"
                  : "Capture with your camera, pick a photo, or upload a PDF. Nothing is scheduled until you review and confirm."}
              </ShongiText>

              <View style={{ gap: 10, marginTop: 6 }}>
                <ShongiButton
                  testID="osudh-camera-btn"
                  label={isBengali ? "ক্যামেরায় ছবি তুলুন" : "Take Prescription Photo"}
                  onPress={handleCaptureCamera}
                  loading={scanBusy}
                  size="hero"
                  icon="camera-outline"
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <ShongiButton
                    testID="osudh-gallery-btn"
                    label={isBengali ? "গ্যালারি" : "Photo Library"}
                    onPress={handlePickGallery}
                    disabled={scanBusy}
                    variant="secondary"
                    icon="images-outline"
                    style={{ flex: 1 }}
                  />
                  <ShongiButton
                    testID="osudh-pdf-btn"
                    label={isBengali ? "PDF ফাইল" : "Upload PDF"}
                    onPress={handlePickPdf}
                    disabled={scanBusy}
                    variant="secondary"
                    icon="document-outline"
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            </ShongiCard>

            {/* Text / Manual Prescription Fallback */}
            <ShongiCard tone="white">
              <ShongiText size={16} weight="700">
                {isBengali
                  ? "অথবা প্রেসক্রিপশনের লেখা দিন"
                  : "Or paste / type prescription text"}
              </ShongiText>
              <TextInput
                testID="osudh-manual-text"
                value={manualRxText}
                onChangeText={setManualRxText}
                multiline
                placeholder={
                  isBengali
                    ? "যেমন: Napa Extra 500mg 1+0+1 after meal 7 days"
                    : "e.g. Napa Extra 500mg 1+0+1 after meal for 7 days"
                }
                placeholderTextColor={palette.inkMuted}
                style={[
                  styles.textArea,
                  { borderColor: palette.borderStrong, color: palette.ink },
                ]}
              />
              <ShongiButton
                testID="osudh-analyze-text-btn"
                label={isBengali ? "বিশ্লেষণ করুন" : "Analyze Prescription Text"}
                onPress={() => submitScanPages(undefined, manualRxText)}
                loading={scanBusy}
                variant="soft"
              />
            </ShongiCard>

            {/* Explicit Review & Confirmation Gate */}
            {activeDraft ? (
              <ShongiCard tone="white">
                <ShongiBadge
                  label={
                    isBengali
                      ? "যাচাই ও নিশ্চিতকরণ ধাপ"
                      : "REVIEW BEFORE CONFIRMING"
                  }
                  tone="pending"
                />
                <ShongiText size={19} weight="800">
                  {activeDraft.doctorName ||
                    (isBengali ? "প্রেসক্রিপশন খসড়া" : "Prescription Draft")}
                </ShongiText>

                {activeDraft.patientNameMismatch ? (
                  <ShongiCard tone="danger">
                    <ShongiText size={13} weight="700" color={palette.sosRed}>
                      {isBengali
                        ? "সতর্কতা: প্রেসক্রিপশনের রোগীর নাম আপনার নামের সাথে পুরোপুরি মেলেনি — তবুও আপনি চাইলে নিশ্চিত করতে পারবেন।"
                        : "Notice: Patient name on prescription differs from your profile. Review carefully — you can still confirm if intended."}
                    </ShongiText>
                  </ShongiCard>
                ) : null}

                {(activeDraft.medicines ?? []).map((item) => {
                  const checked = selectedItemIds[item.id] !== false;
                  return (
                    <Pressable
                      key={item.id}
                      testID={`osudh-draft-item-${item.id}`}
                      onPress={() =>
                        setSelectedItemIds((prev) => ({
                          ...prev,
                          [item.id]: !checked,
                        }))
                      }
                      style={[
                        styles.draftItem,
                        {
                          borderColor: checked
                            ? palette.orange
                            : palette.border,
                          backgroundColor: checked
                            ? palette.surfacePeach
                            : palette.surface,
                        },
                      ]}
                    >
                      <Ionicons
                        name={checked ? "checkbox" : "square-outline"}
                        size={24}
                        color={checked ? palette.orange : palette.inkMuted}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <ShongiText size={16} weight="800">
                          {item.brandName}{" "}
                          {item.strength ? `(${item.strength})` : ""}
                        </ShongiText>
                        <ShongiText size={13} color={palette.inkSecondary}>
                          {[
                            item.genericName,
                            item.frequencyText || "1 in morning after meal",
                            item.durationText,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </ShongiText>
                        {(item.warnings ?? []).map((w, idx) => (
                          <ShongiText
                            key={idx}
                            size={12}
                            weight="600"
                            color={palette.pendingAmber}
                          >
                            ⚠ {isBengali ? w.bn || w.message || w.en : w.en || w.message}
                          </ShongiText>
                        ))}
                      </View>
                    </Pressable>
                  );
                })}

                <ShongiButton
                  testID="osudh-confirm-schedule-btn"
                  label={
                    isBengali
                      ? "নিশ্চিত করে রিমাইন্ডারে যোগ করুন"
                      : "Confirm & Add to Schedule"
                  }
                  onPress={handleConfirmDraft}
                  loading={confirmBusy}
                  size="hero"
                  icon="checkmark-done"
                />
              </ShongiCard>
            ) : null}
          </View>
        ) : null}

        {/* TAB 4: PRESCRIPTIONS */}
        {tab === "prescriptions" ? (
          <View style={{ gap: 10 }}>
            {(hub?.prescriptions ?? []).length === 0 ? (
              <ShongiCard tone="muted">
                <ShongiText size={15} color={palette.inkSecondary}>
                  {isBengali
                    ? "এখনো কোনো সংরক্ষিত প্রেসক্রিপশন নেই।"
                    : "No saved prescriptions yet."}
                </ShongiText>
              </ShongiCard>
            ) : (
              (hub?.prescriptions ?? []).map((rx) => (
                <ShongiCard key={rx.id} tone="white">
                  <View style={styles.rowBetween}>
                    <ShongiText size={17} weight="800">
                      {rx.doctorName || (isBengali ? "ডাক্তারের প্রেসক্রিপশন" : "Doctor Prescription")}
                    </ShongiText>
                    <ShongiBadge label={rx.status} tone="orange" />
                  </View>
                  <ShongiText size={13} color={palette.inkSecondary}>
                    {[rx.hospitalName, rx.prescriptionDate]
                      .filter(Boolean)
                      .join(" · ")}
                  </ShongiText>
                  <ShongiText size={14} color={palette.ink}>
                    {(rx.medicines ?? []).map((m) => m.brandName).join(", ") ||
                      (isBengali ? "ওষুধ নেই" : "No extracted medicines")}
                  </ShongiText>
                </ShongiCard>
              ))
            )}
          </View>
        ) : null}

        {/* TAB 5: HISTORY */}
        {tab === "history" ? (
          <View style={{ gap: 10 }}>
            {(hub?.history ?? doses).map((h) => (
              <ShongiCard key={h.id} tone="white">
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <ShongiText size={16} weight="700">
                      {h.labelSnapshot}
                    </ShongiText>
                    <ShongiText size={13} color={palette.inkSecondary}>
                      {h.localDate} · {h.scheduledTime}
                    </ShongiText>
                  </View>
                  <ShongiBadge
                    label={h.status}
                    tone={h.status === "taken" ? "confirmed" : "neutral"}
                  />
                </View>
              </ShongiCard>
            ))}
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      {/* Manual Medicine + MedEx Lookup Modal */}
      <BottomSheetModal
        visible={addModalOpen}
        title={isBengali ? "নতুন ওষুধ যোগ করুন" : "Add a Medicine"}
        onClose={() => setAddModalOpen(false)}
      >
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              testID="medex-search-input"
              value={medexQuery}
              onChangeText={setMedexQuery}
              placeholder={
                isBengali ? "MedEx-এ ওষুধ খুঁজুন (যেমন: Napa)" : "Search MedEx Bangladesh..."
              }
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
            <ShongiButton
              label={isBengali ? "খুঁজুন" : "Search"}
              onPress={handleMedexSearch}
              loading={medexBusy}
              variant="secondary"
            />
          </View>

          {medexResults.slice(0, 4).map((m, idx) => (
            <Pressable
              key={idx}
              onPress={() => {
                setMedLabel(m.brandName || "");
                setMedGeneric(m.genericName || "");
                setMedDosage(m.strength || "1 tablet");
              }}
              style={[
                styles.medexRow,
                {
                  borderColor: palette.orangePeach,
                  backgroundColor: palette.surfacePeach,
                },
              ]}
            >
              <ShongiText size={15} weight="700">
                {m.brandName} {m.strength}
              </ShongiText>
              <ShongiText size={12} color={palette.inkSecondary}>
                {[m.genericName, m.manufacturer].filter(Boolean).join(" · ")}
              </ShongiText>
            </Pressable>
          ))}

          <TextInput
            testID="manual-med-name"
            value={medLabel}
            onChangeText={setMedLabel}
            placeholder={isBengali ? "ওষুধের নাম" : "Medicine name"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <TextInput
            value={medGeneric}
            onChangeText={setMedGeneric}
            placeholder={isBengali ? "জেনেরিক নাম (ঐচ্ছিক)" : "Generic name (optional)"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={medDosage}
              onChangeText={setMedDosage}
              placeholder="500mg"
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
            <TextInput
              value={medTime}
              onChangeText={setMedTime}
              placeholder="08:30"
              style={[
                styles.input,
                { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
              ]}
            />
          </View>
          <TextInput
            value={medInstructions}
            onChangeText={setMedInstructions}
            placeholder={isBengali ? "নির্দেশনা (যেমন: সকালে খাবারের পরে)" : "Instructions (e.g. After meal)"}
            placeholderTextColor={palette.inkMuted}
            style={[styles.input, { borderColor: palette.borderStrong, color: palette.ink }]}
          />
          <ShongiButton
            testID="manual-med-save-btn"
            label={isBengali ? "সংরক্ষণ করুন" : "Save Medicine"}
            onPress={handleAddManualMedicine}
            size="lg"
          />
        </View>
      </BottomSheetModal>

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
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  textArea: {
    minHeight: 84,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
  draftItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1.5,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  medexRow: {
    padding: 10,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
  },
});
