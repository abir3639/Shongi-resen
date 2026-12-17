import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import {
  getLocalDateInTimezone,
  type HealthVaultDocumentMeta,
} from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import {
  getActiveSession,
  PerParentRequestManager,
  shongiApi,
} from "@/lib/api-client";
import { getApiBaseUrl } from "@/lib/config";
import { getPrivateAccountFileDir } from "@/lib/encrypted-offline-store";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";

type HealthSection = "vault" | "doctor_visit" | "summary";

export default function CaregiverHealthScreen() {
  const { profile, caregiverData, refreshData } = useAuth();
  const { palette, prefs, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const parents = useMemo(
    () => caregiverData?.parents ?? [],
    [caregiverData?.parents]
  );

  const [selectedParentId, setSelectedParentId] = useState<string>(
    parents[0]?.guardian.id || ""
  );
  const [section, setSection] = useState<HealthSection>("vault");
  const [refreshing, setRefreshing] = useState(false);

  // Private Health Vault state
  const [documents, setDocuments] = useState<HealthVaultDocumentMeta[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const activeUploadXhr = useRef<XMLHttpRequest | null>(null);
  const [lastPickedFile, setLastPickedFile] = useState<{
    uri: string;
    name: string;
    mimeType: string;
    size: number;
  } | null>(null);

  // Doctor Visit state
  const [doctorBusy, setDoctorBusy] = useState(false);
  const [doctorNotes, setDoctorNotes] = useState("");
  const [reportPreview, setReportPreview] = useState<Record<string, unknown> | null>(null);

  const [feedback, setFeedback] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const reqMgr = useRef(new PerParentRequestManager());

  useEffect(() => {
    if (!selectedParentId && parents[0]?.guardian.id) {
      setSelectedParentId(parents[0].guardian.id);
    }
  }, [parents, selectedParentId]);

  const loadVault = useCallback(async (guardianId: string) => {
    if (!guardianId) return;
    const { signal, token } = reqMgr.current.begin("vault");
    setVaultLoading(true);
    try {
      const res = await shongiApi<{ documents: HealthVaultDocumentMeta[] }>(
        `/api/caregiver/vault?parent=${encodeURIComponent(guardianId)}`,
        { signal }
      );
      if (reqMgr.current.isCurrent("vault", token)) {
        setDocuments(res.documents ?? []);
      }
    } catch {
      // ignore aborted switches
    } finally {
      if (reqMgr.current.isCurrent("vault", token)) {
        setVaultLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (selectedParentId) {
      loadVault(selectedParentId);
    }
  }, [loadVault, selectedParentId]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData({ silent: true });
      if (selectedParentId) await loadVault(selectedParentId);
    } finally {
      setRefreshing(false);
    }
  };

  const uploadFileToVault = async (file: {
    uri: string;
    name: string;
    mimeType: string;
    size: number;
  }) => {
    if (!selectedParentId) return;
    setUploadBusy(true);
    setUploadProgress(5);
    setErrorMsg("");
    setFeedback("");

    try {
      const intentRes = await shongiApi<{
        intent: {
          intentId: string;
          uploadUrl: string;
          method?: string;
          headers?: Record<string, string>;
        };
      }>("/api/caregiver/vault/upload-intent", {
        method: "POST",
        body: {
          guardianId: selectedParentId,
          mimeType: file.mimeType,
          fileSizeBytes: Math.max(1, file.size || 1024),
        },
      });

      const session = await getActiveSession();
      const targetUrl = intentRes.intent.uploadUrl.startsWith("http")
        ? intentRes.intent.uploadUrl
        : `${getApiBaseUrl()}${intentRes.intent.uploadUrl}`;

      const fileRes = await fetch(file.uri);
      const blob = await fileRes.blob();

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeUploadXhr.current = xhr;
        xhr.open(intentRes.intent.method || "PUT", targetUrl, true);
        xhr.setRequestHeader("Content-Type", file.mimeType);
        if (
          !intentRes.intent.uploadUrl.startsWith("http") &&
          session?.accessToken
        ) {
          xhr.setRequestHeader("Authorization", `Bearer ${session.accessToken}`);
        }
        if (xhr.upload) {
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              setUploadProgress(Math.round((ev.loaded / ev.total) * 90) + 5);
            }
          };
        }
        xhr.onload = () => {
          activeUploadXhr.current = null;
          if (xhr.status >= 200 && xhr.status < 300) {
            setUploadProgress(96);
            resolve();
          } else {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        };
        xhr.onerror = () => {
          activeUploadXhr.current = null;
          reject(new Error("Network error during upload"));
        };
        xhr.onabort = () => {
          activeUploadXhr.current = null;
          reject(new Error("Upload cancelled"));
        };
        xhr.send(blob);
      });

      await shongiApi("/api/caregiver/vault", {
        method: "POST",
        body: {
          guardianId: selectedParentId,
          title: uploadTitle.trim() || file.name,
          category: "test_report",
          mimeType: file.mimeType,
          uploadIntentId: intentRes.intent.intentId,
          sharedWithCaregivers: true,
        },
      });

      setUploadProgress(100);
      setUploadTitle("");
      setLastPickedFile(null);
      await loadVault(selectedParentId);
      setFeedback(
        isBengali
          ? "নথিটি প্রাইভেট হেলথ ভল্টে নিরাপদে সংরক্ষিত হয়েছে।"
          : "Document uploaded safely to Private Health Vault."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadBusy(false);
      setTimeout(() => setUploadProgress(null), 1200);
    }
  };

  const handlePickAndUpload = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/*"],
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const a = picked.assets[0];
    const file = {
      uri: a.uri,
      name: a.name || "health-document.pdf",
      mimeType: a.mimeType || "application/pdf",
      size: a.size || 2048,
    };
    setLastPickedFile(file);
    await uploadFileToVault(file);
  };

  const handleOpenVaultDoc = async (doc: HealthVaultDocumentMeta) => {
    if (!profile) return;
    setErrorMsg("");
    try {
      const res = await shongiApi<{
        file: { signedUrl?: string; url?: string; mimeType?: string };
      }>(`/api/caregiver/vault?id=${encodeURIComponent(doc.id)}&download=1`);
      const rawUrl = res.file.signedUrl || res.file.url || "";
      if (!rawUrl) throw new Error("Document link unavailable");

      const fullUrl = rawUrl.startsWith("http")
        ? rawUrl
        : `${getApiBaseUrl()}${rawUrl}`;
      const session = await getActiveSession();
      const dir = getPrivateAccountFileDir(profile.id);
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const ext = doc.mimeType?.includes("pdf") ? "pdf" : "jpg";
      const localPath = `${dir}vault-${doc.id}.${ext}`;
      await FileSystem.downloadAsync(fullUrl, localPath, {
        headers:
          !rawUrl.startsWith("http") && session?.accessToken
            ? { Authorization: `Bearer ${session.accessToken}` }
            : undefined,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localPath, {
          mimeType: doc.mimeType || "application/pdf",
          dialogTitle: doc.title,
        });
      }
      setFeedback(
        isBengali ? "নথিটি খোলা হয়েছে।" : "Document downloaded securely."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not open document."
      );
    }
  };

  const handleDeleteVaultDoc = async (doc: HealthVaultDocumentMeta) => {
    try {
      await shongiApi(`/api/caregiver/vault?id=${encodeURIComponent(doc.id)}`, {
        method: "DELETE",
      });
      await loadVault(selectedParentId);
      setFeedback(isBengali ? "নথি মুছে ফেলা হয়েছে।" : "Document deleted.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete.");
    }
  };

  const handleGenerateDoctorPdf = async () => {
    if (!selectedParentId || !profile) return;
    setDoctorBusy(true);
    setErrorMsg("");
    setFeedback("");
    try {
      const tz = profile.timezone || "Asia/Dhaka";
      const today = getLocalDateInTimezone(new Date(), tz);
      const from = getLocalDateInTimezone(
        new Date(Date.now() - 14 * 86400_000),
        tz
      );
      const previewRes = await shongiApi<{ report: Record<string, unknown> }>(
        "/api/caregiver/doctor-visit",
        {
          method: "POST",
          body: {
            guardianId: selectedParentId,
            dateFrom: from,
            dateTo: today,
            sections: ["medicines", "meals", "sugar", "check_ins"],
            lang: prefs.language,
            clinicianNotes: doctorNotes.trim() || undefined,
          },
        }
      );
      setReportPreview(previewRes.report);

      // Download authenticated Bengali-capable PDF via POST into private account cache & share
      const session = await getActiveSession();
      const dir = getPrivateAccountFileDir(profile.id);
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const pdfUri = `${dir}doctor-visit-${selectedParentId}-${today}.pdf`;
      const pdfRes = await fetch(`${getApiBaseUrl()}/api/caregiver/doctor-visit/pdf`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shongi-Client": "mobile",
          ...(session?.accessToken
            ? { Authorization: `Bearer ${session.accessToken}` }
            : {}),
        },
        body: JSON.stringify({
          guardianId: selectedParentId,
          dateFrom: from,
          dateTo: today,
          sections: ["medicines", "meals", "sugar", "check_ins"],
          lang: prefs.language,
          clinicianNotes: doctorNotes.trim() || undefined,
        }),
      });
      if (!pdfRes.ok) {
        throw new Error(`Doctor-Visit PDF failed (${pdfRes.status})`);
      }
      const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
      const chars =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      let b64 = "";
      for (let i = 0; i < pdfBytes.length; i += 3) {
        const t =
          ((pdfBytes[i] ?? 0) << 16) |
          ((pdfBytes[i + 1] ?? 0) << 8) |
          (pdfBytes[i + 2] ?? 0);
        b64 += chars[(t >> 18) & 63];
        b64 += chars[(t >> 12) & 63];
        b64 += i + 1 < pdfBytes.length ? chars[(t >> 6) & 63] : "=";
        b64 += i + 2 < pdfBytes.length ? chars[t & 63] : "=";
      }
      await FileSystem.writeAsStringAsync(pdfUri, b64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(pdfUri, {
          mimeType: "application/pdf",
          dialogTitle: "Shongi Doctor-Visit Summary",
        });
      }
      setFeedback(
        isBengali
          ? "ডাক্তার ভিজিট PDF প্রস্তুত ও শেয়ার করা হয়েছে।"
          : "Doctor-Visit PDF generated and ready to share."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not build Doctor-Visit PDF."
      );
    } finally {
      setDoctorBusy(false);
    }
  };

  const selectedParent = parents.find(
    (p) => p.guardian.id === selectedParentId
  );

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        subtitle={isBengali ? "স্বাস্থ্য ও ভল্ট" : "Health & Private Vault"}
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
          {isBengali ? "স্বাস্থ্য ও প্রাইভেট ভল্ট" : "Health & Private Vault"}
        </ShongiText>

        {parents.length > 0 ? (
          <SlidingSegmentTrack
            items={parents.map((p) => ({
              key: p.guardian.id,
              label: p.guardian.displayName,
            }))}
            selectedKey={selectedParentId}
            onSelect={setSelectedParentId}
          />
        ) : (
          <ShongiCard tone="muted">
            <ShongiText size={15} color={palette.inkSecondary}>
              {isBengali
                ? "প্রথমে একজন মা বা বাবাকে ফ্যামিলি পুলে সংযুক্ত করুন।"
                : "Connect with a parent first to view consented health records."}
            </ShongiText>
          </ShongiCard>
        )}

        {selectedParentId ? (
          <>
            <SlidingSegmentTrack
              items={[
                { key: "vault" as HealthSection, label: isBengali ? "হেলথ ভল্ট" : "Health Vault" },
                { key: "doctor_visit" as HealthSection, label: isBengali ? "ডাক্তার PDF" : "Doctor Visit PDF" },
                { key: "summary" as HealthSection, label: isBengali ? "৭ দিনের সারসংক্ষেপ" : "7-Day Summary" },
              ]}
              selectedKey={section}
              onSelect={setSection}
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

            {/* SECTION 1: PRIVATE HEALTH VAULT */}
            {section === "vault" ? (
              <View style={{ gap: 12 }}>
                <ShongiCard tone="peach">
                  <ShongiText size={18} weight="800">
                    {isBengali ? "নিরাপদ নথি আপলোড করুন" : "Upload to Private Health Vault"}
                  </ShongiText>
                  <TextInput
                    testID="vault-upload-title"
                    value={uploadTitle}
                    onChangeText={setUploadTitle}
                    placeholder={
                      isBengali ? "নথির শিরোনাম (যেমন: HbA1c রিপোর্ট)" : "Document title (e.g. HbA1c Lab Report)"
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
                  {uploadProgress !== null ? (
                    <View style={{ gap: 6 }}>
                      <ShongiText
                        testID="vault-upload-progress"
                        size={13}
                        weight="700"
                        color={palette.orange}
                      >
                        {isBengali
                          ? `আপলোড হচ্ছে: ${uploadProgress}%`
                          : `Uploading: ${uploadProgress}%`}
                      </ShongiText>
                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: palette.surfaceMuted },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${uploadProgress}%`,
                              backgroundColor: palette.orange,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  ) : null}
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <ShongiButton
                      testID="vault-pick-upload-btn"
                      label={isBengali ? "ফাইল বেছে আপলোড" : "Pick & Upload"}
                      onPress={handlePickAndUpload}
                      loading={uploadBusy}
                      icon="cloud-upload-outline"
                      style={{ flex: 1 }}
                    />
                    {uploadBusy ? (
                      <ShongiButton
                        testID="vault-cancel-upload-btn"
                        label={isBengali ? "বাতিল" : "Cancel"}
                        onPress={() => activeUploadXhr.current?.abort()}
                        variant="danger"
                      />
                    ) : lastPickedFile && errorMsg ? (
                      <ShongiButton
                        testID="vault-retry-upload-btn"
                        label={isBengali ? "আবার চেষ্টা" : "Retry"}
                        onPress={() => uploadFileToVault(lastPickedFile)}
                        variant="secondary"
                      />
                    ) : null}
                  </View>
                </ShongiCard>

                {vaultLoading ? (
                  <ActivityIndicator color={palette.orange} />
                ) : documents.length === 0 ? (
                  <ShongiCard tone="muted">
                    <ShongiText size={14} color={palette.inkSecondary}>
                      {isBengali
                        ? "কোনো শেয়ারকৃত নথি নেই।"
                        : "No shared health documents yet."}
                    </ShongiText>
                  </ShongiCard>
                ) : (
                  documents.map((doc) => (
                    <ShongiCard key={doc.id} tone="white">
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <ShongiText size={16} weight="800">
                            {doc.title}
                          </ShongiText>
                          <ShongiText size={13} color={palette.inkSecondary}>
                            {doc.category} · {Math.max(1, Math.round((doc.fileSizeBytes || 0) / 1024))} KB
                          </ShongiText>
                        </View>
                        <ShongiBadge
                          label={doc.sharedWithCaregivers ? "Shared" : "Private"}
                          tone={doc.sharedWithCaregivers ? "confirmed" : "neutral"}
                        />
                      </View>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <ShongiButton
                          testID={`vault-open-${doc.id}`}
                          label={isBengali ? "খুলুন / শেয়ার" : "Open / Share"}
                          onPress={() => handleOpenVaultDoc(doc)}
                          variant="secondary"
                          style={{ flex: 1 }}
                        />
                        <ShongiButton
                          testID={`vault-delete-${doc.id}`}
                          label={isBengali ? "মুছুন" : "Delete"}
                          onPress={() => handleDeleteVaultDoc(doc)}
                          variant="ghost"
                        />
                      </View>
                    </ShongiCard>
                  ))
                )}
              </View>
            ) : null}

            {/* SECTION 2: DOCTOR-VISIT BENGALI PDF */}
            {section === "doctor_visit" ? (
              <ShongiCard tone="white">
                <ShongiText size={19} weight="800">
                  {isBengali
                    ? "ডাক্তার ভিজিট সারসংক্ষেপ (বাংলা PDF)"
                    : "Doctor-Visit Summary (English / বাংলা PDF)"}
                </ShongiText>
                <ShongiText size={14} color={palette.inkSecondary}>
                  {isBengali
                    ? "গত ১৪ দিনের ওষুধ, খাবার ও শর্করার নির্ভরযোগ্য সারসংক্ষেপ তৈরি করে ডাক্তারের সাথে শেয়ার করুন।"
                    : "Builds an honest 14-day medication, meal, and check-in summary with native PDF export."}
                </ShongiText>
                <TextInput
                  value={doctorNotes}
                  onChangeText={setDoctorNotes}
                  multiline
                  placeholder={
                    isBengali
                      ? "ডাক্তারের জন্য প্রশ্ন বা নোট লিখুন (ঐচ্ছিক)"
                      : "Questions or notes for the doctor (optional)"
                  }
                  placeholderTextColor={palette.inkMuted}
                  style={[
                    styles.textArea,
                    { borderColor: palette.borderStrong, color: palette.ink },
                  ]}
                />
                <ShongiButton
                  testID="doctor-pdf-export-btn"
                  label={isBengali ? "PDF তৈরি ও শেয়ার করুন" : "Generate & Share PDF"}
                  onPress={handleGenerateDoctorPdf}
                  loading={doctorBusy}
                  size="lg"
                  icon="document-text-outline"
                />
                {reportPreview ? (
                  <ShongiCard tone="muted">
                    <ShongiText size={13} color={palette.inkSecondary}>
                      {isBengali
                        ? "সারসংক্ষেপ প্রস্তুত — PDF ফাইল নিরাপদে তৈরি হয়েছে।"
                        : "Summary preview generated and authenticated PDF saved."}
                    </ShongiText>
                  </ShongiCard>
                ) : null}
              </ShongiCard>
            ) : null}

            {/* SECTION 3: 7-DAY HONEST SUMMARY */}
            {section === "summary" && selectedParent ? (
              <View style={{ gap: 10 }}>
                {selectedParent.sevenDaySummary.map((day) => (
                  <ShongiCard key={day.localDate} tone="white">
                    <View style={styles.rowBetween}>
                      <ShongiText size={16} weight="800">
                        {day.localDate}
                      </ShongiText>
                      <ShongiBadge
                        label={
                          day.medsScheduled !== null && day.medsConfirmed !== null
                            ? `${day.medsConfirmed}/${day.medsScheduled} meds`
                            : "Not shared"
                        }
                        tone="orange"
                      />
                    </View>
                    <ShongiText size={13} color={palette.inkSecondary}>
                      Meals: {day.mealStatusLabel} · Check-ins:{" "}
                      {day.checkInsCount ?? "not shared"}
                    </ShongiText>
                  </ShongiCard>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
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
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  textArea: {
    minHeight: 80,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
});
