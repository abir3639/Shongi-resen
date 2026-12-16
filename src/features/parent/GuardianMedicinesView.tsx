"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { MedicineHistoryPanel } from "@/features/medicines/MedicineHistoryPanel";
import { MedicinesDailyView } from "@/features/medicines/MedicinesDailyView";
import { MedicineVoiceAssistantModal } from "@/features/medicines/MedicineVoiceAssistantModal";
import { MyMedicinesInventoryPanel } from "@/features/medicines/MyMedicinesInventoryPanel";
import { OsudhChokhWorkspace } from "@/features/medicines/OsudhChokhWorkspace";
import { PrescriptionReviewPanel } from "@/features/medicines/PrescriptionReviewPanel";
import { PrescriptionVaultPanel } from "@/features/medicines/PrescriptionVaultPanel";
import { useMedicinesHub } from "@/features/medicines/useMedicinesHub";
import { AponKonthoPanel } from "@/features/parent/AponKonthoPanel";
import type {
  ExtendedMedicationSchedule,
  MedicineInventoryRecord,
  MedicinesHubPayload,
  PrescriptionRecord,
} from "@/lib/domain/medicine-types";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";

type MedicinesTabId =
  | "today"
  | "my-medicines"
  | "osudh-chokh"
  | "prescriptions"
  | "history";

export function GuardianMedicinesView() {
  const {
    sessionProfile,
    guardianData,
    performDoseAction,
    addMedication,
    deleteMedication,
    notify,
  } = useShongi();

  const {
    hub,
    loading,
    error,
    refreshHub,
    scanPrescription,
    updatePrescription,
    confirmPrescription,
    deletePrescription,
    comparePrescription,
    scanPackage,
    saveInventory,
    requestRefill,
    updateRefill,
    createVoiceReminder,
    patchVoiceReminder,
    saveFollowUpOrInvestigation,
    loadHistory,
    saveNotificationSettings,
    sendTestNotification,
  } = useMedicinesHub();

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);
  const tz = sessionProfile?.timezone ?? "Asia/Dhaka";

  const [activeTab, setActiveTab] = useState<MedicinesTabId>("today");
  const [nowMs, setNowMs] = useState<number>(0);
  const [addMedOpen, setAddMedOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [inspectedSchedule, setInspectedSchedule] =
    useState<ExtendedMedicationSchedule | null>(null);
  const [reviewRxModal, setReviewRxModal] = useState<PrescriptionRecord | null>(
    null
  );

  // Manual Add Medicine modal fields (defaults: 1 in the morning after meal; optional live MedEx BD lookup)
  const [medLabel, setMedLabel] = useState("");
  const [medGeneric, setMedGeneric] = useState("");
  const [medDosage, setMedDosage] = useState("1 tablet");
  const [medInstructions, setMedInstructions] = useState("After meal");
  const [medTime, setMedTime] = useState("08:00");
  const [medexSearching, setMedexSearching] = useState(false);
  const [medexMatches, setMedexMatches] = useState<
    {
      brandName: string;
      fullTitle: string;
      strength: string | null;
      dosageForm: string | null;
      url: string;
    }[]
  >([]);
  const [medexPickedInfo, setMedexPickedInfo] = useState<{
    manufacturer: string | null;
    unitPriceText: string | null;
    sourceUrl: string;
  } | null>(null);

  async function handleSearchMedex() {
    const q = medLabel.trim();
    if (q.length < 2 || medexSearching) return;
    setMedexSearching(true);
    setMedexPickedInfo(null);
    try {
      const res = await fetch(
        `/api/medicines/lookup?q=${encodeURIComponent(q)}`
      );
      const data = (await res.json()) as {
        results?: {
          brandName: string;
          fullTitle: string;
          strength: string | null;
          dosageForm: string | null;
          url: string;
        }[];
      };
      setMedexMatches(data.results ?? []);
    } catch {
      setMedexMatches([]);
    } finally {
      setMedexSearching(false);
    }
  }

  async function handlePickMedexMatch(item: {
    brandName: string;
    fullTitle: string;
    strength: string | null;
    dosageForm: string | null;
    url: string;
  }) {
    setMedLabel(
      [item.brandName, item.strength].filter(Boolean).join(" ").trim()
    );
    if (item.dosageForm) {
      const lower = item.dosageForm.toLowerCase();
      if (lower.includes("capsule")) setMedDosage("1 capsule");
      else if (lower.includes("syrup") || lower.includes("suspension"))
        setMedDosage("1 teaspoon");
      else if (lower.includes("drop")) setMedDosage("1 drop");
      else setMedDosage("1 tablet");
    }
    setMedexMatches([]);
    setMedexSearching(true);
    try {
      const res = await fetch(
        `/api/medicines/lookup?url=${encodeURIComponent(item.url)}&detail=1`
      );
      const data = (await res.json()) as {
        detail?: {
          genericName: string | null;
          manufacturer: string | null;
          unitPriceText: string | null;
          sourceUrl: string;
        } | null;
      };
      if (data.detail) {
        if (data.detail.genericName) setMedGeneric(data.detail.genericName);
        setMedexPickedInfo({
          manufacturer: data.detail.manufacturer,
          unitPriceText: data.detail.unitPriceText,
          sourceUrl: data.detail.sourceUrl,
        });
      }
    } catch {
      // keep pre-filled brand/strength cleanly
    } finally {
      setMedexSearching(false);
    }
  }

  useEffect(() => {
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      clearTimeout(init);
      clearInterval(timer);
    };
  }, []);

  // Build resilient fallback hub when guardianData is already hydrated before hub fetch completes
  const effectiveHub: MedicinesHubPayload | null =
    hub ??
    (sessionProfile
      ? {
          patientId: sessionProfile.id,
          patientName: sessionProfile.displayName,
          viewerRole: sessionProfile.role,
          canEditSchedules: true,
          canRecordDose: sessionProfile.role === "guardian",
          canManagePrescriptions: true,
          timezone: tz,
          localDate: guardianData?.localDate ?? "",
          aiConfigured: false,
          aiProviderName: "gemini",
          todayDoses: guardianData?.doses ?? [],
          schedules: [],
          courses: [],
          prescriptions: [],
          investigations: [],
          followUps: [],
          inventory: [],
          refillRequests: [],
          voiceReminders: [],
          corrections: guardianData?.corrections ?? [],
          lastSyncedAtUtc: "",
          notificationSettings: {
            discreetLockScreen: true,
            remindUpcoming: true,
            remindDue: true,
            remindFollowup: true,
            remindLowStock: true,
            remindCourseEnd: true,
            remindAppointments: true,
            remindFamilyVoice: true,
            quietStart: "22:00",
            quietEnd: "07:00",
            updatedAt: "",
          },
        }
      : null);

  function handleAddMed(e: React.FormEvent) {
    e.preventDefault();
    if (!medLabel.trim()) return;
    addMedication({
      label: medLabel.trim(),
      genericName: medGeneric.trim(),
      dosage: medDosage.trim() || "1 tablet",
      instructions: medInstructions.trim(),
      reminderTime: medTime,
    });
    setMedLabel("");
    setMedGeneric("");
    setMedDosage("1 tablet");
    setMedInstructions("After meal");
    setMedTime("08:00");
    setMedexMatches([]);
    setMedexPickedInfo(null);
    setAddMedOpen(false);
    setTimeout(() => {
      void refreshHub();
    }, 350);
  }

  async function handleDoseAction(
    occurrenceId: string,
    action: "take" | "skip" | "snooze" | "undo"
  ) {
    await performDoseAction(
      occurrenceId,
      action,
      action === "undo"
        ? { reason: "Corrected from Medicines Hub" }
        : undefined
    );
    await refreshHub();
  }

  function handleInspectPrescriptionById(prescriptionId: string) {
    const found = effectiveHub?.prescriptions.find(
      (rx) => rx.id === prescriptionId
    );
    if (found) {
      setReviewRxModal(found);
    } else {
      setActiveTab("prescriptions");
    }
  }

  async function handleQuickAddBazar(item: MedicineInventoryRecord) {
    try {
      await requestRefill({
        inventoryId: item.id,
        medicineName: item.medicineName,
        strengthLabel: item.strengthLabel,
        dosageForm: item.dosageForm,
        requestedQuantity: item.packageSize || 10,
        quantityUnit: item.quantityUnit,
        notifyFamily: true,
      });
      notify(
        isBn
          ? `${item.medicineName} বাজার তালিকায় যোগ করা হয়েছে।`
          : `Added ${item.medicineName} to Bazar refills.`
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : isBn
            ? "বাজার তালিকায় যোগ করা যায়নি।"
            : "Could not add to Bazar."
      );
    }
  }

  return (
    <AppShell>
      <div className="space-y-5" data-testid="medicines-hub-page">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[clamp(1.65rem,4.5vw,2.35rem)] font-normal tracking-[-0.04em] text-[#191919] leading-tight">
              {isBn ? "ওষুধ ও ওষুধ চোখ" : "Medicines & Osudh Chokh"}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="medicines-ask-shongi-btn"
              onClick={() => setVoiceModalOpen(true)}
              className="min-h-11 px-4 rounded-[14px] bg-[#FFF4EB] border border-[#F3D8C0] text-[#B83E00] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Mic className="h-4 w-4" />
              <span>{isBn ? "সঙ্গীকে জিজ্ঞেস করুন" : "Ask Shongi"}</span>
            </button>

            <button
              type="button"
              onClick={() => setAddMedOpen(true)}
              data-testid="add-med-btn"
              className="kivo-primary-cta min-h-11 px-4 sm:px-5 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{dict.health.addMed}</span>
            </button>
          </div>
        </div>

        {/* 5-Tab Medicines Sub-Navigation (Existing SlidingTrack inside horizontal scroll wrapper) */}
        <div
          data-testid="medicines-subnav"
          className="max-w-full overflow-x-auto pb-1 -mx-1 px-1"
        >
          <SlidingTrack
            variant="header-rail"
            roleMode="tablist"
            ariaLabel={isBn ? "ওষুধ বিভাগ" : "Medicines sections"}
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as MedicinesTabId)}
            items={[
              { id: "today", label: isBn ? "আজ" : "Today" },
              {
                id: "my-medicines",
                label: isBn ? "আমার ওষুধ" : "My Medicines",
              },
              {
                id: "osudh-chokh",
                label: isBn ? "ওষুধ চোখ" : "Osudh Chokh",
              },
              {
                id: "prescriptions",
                label: isBn ? "প্রেসক্রিপশন" : "Prescriptions",
              },
              { id: "history", label: isBn ? "ইতিহাস" : "History" },
            ]}
          />
        </div>

        {/* Honest Error / Retry Banner */}
        {error && (
          <div
            role="alert"
            className="rounded-[18px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#991B1B]"
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </span>
            <button
              type="button"
              onClick={() => void refreshHub()}
              className="min-h-9 px-3 rounded-xl bg-white border border-[#FECACA] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isBn ? "আবার চেষ্টা করুন" : "Retry"}</span>
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && !effectiveHub && (
          <div className="space-y-4">
            <div className="h-40 rounded-[24px] bg-white border border-[#EAEAEA] animate-pulse" />
            <div className="h-56 rounded-[24px] bg-white border border-[#EAEAEA] animate-pulse" />
          </div>
        )}

        {/* Tab 1: Today */}
        {effectiveHub && activeTab === "today" && (
          <MedicinesDailyView
            hub={effectiveHub}
            lang={lang}
            nowMs={nowMs}
            onDoseAction={handleDoseAction}
            onOpenScan={() => setActiveTab("osudh-chokh")}
            onOpenAddManual={() => setAddMedOpen(true)}
            onOpenTab={(tab) => setActiveTab(tab)}
            onInspectSchedule={(sched) => {
              setInspectedSchedule(sched);
              setActiveTab("my-medicines");
            }}
            onInspectPrescription={handleInspectPrescriptionById}
            onQuickAddBazar={handleQuickAddBazar}
            onOpenVoiceAssistant={() => setVoiceModalOpen(true)}
          />
        )}

        {/* Tab 2: My Medicines, Inventory, Refills, Voice & Notification Settings */}
        {effectiveHub && activeTab === "my-medicines" && (
          <div className="space-y-6">
            <MyMedicinesInventoryPanel
              hub={effectiveHub}
              lang={lang}
              inspectedSchedule={inspectedSchedule}
              onSelectSchedule={setInspectedSchedule}
              onOpenAddManual={() => setAddMedOpen(true)}
              onArchiveSchedule={(scheduleId) => {
                deleteMedication(scheduleId);
                setTimeout(() => {
                  void refreshHub();
                }, 350);
              }}
              onViewPrescription={handleInspectPrescriptionById}
              onSaveInventory={saveInventory}
              onRequestRefill={requestRefill}
              onUpdateRefill={updateRefill}
              onCreateVoiceReminder={createVoiceReminder}
              onPatchVoiceReminder={patchVoiceReminder}
              onSaveNotifSettings={saveNotificationSettings}
              onSendTestNotif={sendTestNotification}
            />

            {/* Preserve existing AponKontho voice-clip panel seamlessly */}
            <AponKonthoPanel />
          </div>
        )}

        {/* Tab 3: Osudh Chokh AI Prescription & Package Scanner */}
        {effectiveHub && activeTab === "osudh-chokh" && (
          <OsudhChokhWorkspace
            hub={effectiveHub}
            lang={lang}
            onScanPrescription={scanPrescription}
            onUpdatePrescription={updatePrescription}
            onConfirmPrescription={confirmPrescription}
            onScanPackage={scanPackage}
            onAskShongi={() => setVoiceModalOpen(true)}
          />
        )}

        {/* Tab 4: Digital Prescription Vault, Comparison, Investigations & Follow-ups */}
        {effectiveHub && activeTab === "prescriptions" && (
          <PrescriptionVaultPanel
            hub={effectiveHub}
            lang={lang}
            onOpenReview={(rx) => setReviewRxModal(rx)}
            onOpenScan={() => setActiveTab("osudh-chokh")}
            onToggleShare={async (rxId, nextShared) => {
              await updatePrescription(rxId, { sharedWithFamily: nextShared });
            }}
            onDeletePrescription={deletePrescription}
            onComparePrescription={(rxId) => comparePrescription(rxId)}
            onSaveFollowUpOrInv={saveFollowUpOrInvestigation}
          />
        )}

        {/* Tab 5: Activity History, Chart, Accessible Table & Doctor Report */}
        {effectiveHub && activeTab === "history" && (
          <MedicineHistoryPanel
            hub={effectiveHub}
            lang={lang}
            onLoadHistory={loadHistory}
          />
        )}
      </div>

      {/* Preserved Manual Add Medicine Modal */}
      <Modal
        open={addMedOpen}
        onClose={() => setAddMedOpen(false)}
        title={isBn ? "নতুন ওষুধ যোগ করুন" : "Add Medicine Schedule"}
      >
        <form onSubmit={handleAddMed} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-ink">
              {isBn ? "ওষুধের নাম" : "Medicine Name"}
            </span>
            <div className="flex gap-2">
              <input
                value={medLabel}
                onChange={(e) => setMedLabel(e.target.value)}
                required
                placeholder="e.g. Camlo 5mg"
                className="flex-1 min-w-0 min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
              />
              <button
                type="button"
                data-testid="add-med-medex-search-btn"
                disabled={medexSearching || medLabel.trim().length < 2}
                onClick={() => void handleSearchMedex()}
                className="min-h-12 px-3.5 rounded-2xl bg-[#FFF4EB] border border-[#F3D8C0] text-[#B83E00] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                {medexSearching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                <span>MedEx</span>
              </button>
            </div>
          </label>
          {medexMatches.length > 0 && (
            <div
              data-testid="medex-search-results"
              className="rounded-2xl bg-[#FFFDF9] border border-[#F3D8C0] p-2 max-h-44 overflow-y-auto space-y-1"
            >
              <p className="px-2 pt-1 text-[11px] font-bold text-[#B83E00]">
                {isBn
                  ? "MedEx বাংলাদেশ থেকে নির্বাচন করুন:"
                  : "Pick from MedEx Bangladesh (medex.com.bd):"}
              </p>
              {medexMatches.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => void handlePickMedexMatch(item)}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FFF3E8] text-xs sm:text-sm font-semibold text-[#191919] cursor-pointer transition-colors"
                >
                  {item.fullTitle}
                </button>
              ))}
            </div>
          )}
          {medexPickedInfo && (
            <div className="rounded-2xl bg-[#F7FAF5] border border-[#D8E7D4] px-3.5 py-2 text-xs text-[#1E5939] flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {[medexPickedInfo.manufacturer, medexPickedInfo.unitPriceText]
                  .filter(Boolean)
                  .join(" · ") || "Loaded from MedEx Bangladesh"}
              </span>
              <a
                href={medexPickedInfo.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold underline"
              >
                <span>medex.com.bd</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-ink">
              {isBn ? "জেনেরিক নাম (ঐচ্ছিক)" : "Generic Name (optional)"}
            </span>
            <input
              value={medGeneric}
              onChange={(e) => setMedGeneric(e.target.value)}
              placeholder="e.g. Amlodipine"
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "পরিমাণ" : "Dosage"}
              </span>
              <input
                value={medDosage}
                onChange={(e) => setMedDosage(e.target.value)}
                className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-ink">
                {isBn ? "সময়" : "Schedule Time"}
              </span>
              <input
                type="time"
                value={medTime}
                onChange={(e) => setMedTime(e.target.value)}
                required
                className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-ink">
              {isBn ? "নির্দেশনা" : "Instructions"}
            </span>
            <input
              value={medInstructions}
              onChange={(e) => setMedInstructions(e.target.value)}
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>
          <button
            type="submit"
            className="kivo-primary-cta w-full min-h-13 rounded-2xl font-bold text-base cursor-pointer"
          >
            {isBn ? "সংরক্ষণ করুন" : "Save Schedule"}
          </button>
        </form>
      </Modal>

      {/* Prescription Review Modal (opened from Vault or Today recent prescriptions) */}
      <Modal
        open={Boolean(reviewRxModal)}
        onClose={() => setReviewRxModal(null)}
        title={
          reviewRxModal?.doctorName ||
          (isBn ? "প্রেসক্রিপশন পর্যালোচনা" : "Review Prescription")
        }
      >
        {reviewRxModal && effectiveHub && (
          <PrescriptionReviewPanel
            prescription={reviewRxModal}
            timezone={effectiveHub.timezone}
            localDate={effectiveHub.localDate}
            lang={lang}
            onUpdateDraft={async (id, patch) => {
              const updated = await updatePrescription(id, patch);
              setReviewRxModal(updated);
              return updated;
            }}
            onConfirmSelection={async (id, input) => {
              await confirmPrescription(id, input);
              setReviewRxModal(null);
              setActiveTab("today");
              notify(
                isBn
                  ? "নিশ্চিতকৃত ওষুধগুলো আপনার সময়সূচীতে যোগ হয়েছে।"
                  : "Confirmed medicines added to your schedule."
              );
            }}
            onClose={() => setReviewRxModal(null)}
          />
        )}
      </Modal>

      {/* Bangla Voice Medicine Assistant Modal */}
      <MedicineVoiceAssistantModal
        open={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        lang={lang}
      />
    </AppShell>
  );
}
