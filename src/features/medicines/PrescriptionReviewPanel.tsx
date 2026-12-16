"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  MedicineDurationType,
  MedicineQuantityUnit,
  MedicineScheduleType,
  PrescriptionMedicineRecord,
  PrescriptionRecord,
  SourceBoundingBox,
} from "@/lib/domain/medicine-types";
import type { AppLanguage } from "@/lib/domain/types";
import { buildDeterministicSchedulePreview } from "@/lib/medicines/scheduler";

interface PrescriptionReviewPanelProps {
  prescription: PrescriptionRecord;
  lang: AppLanguage;
  timezone: string;
  localDate: string;
  aiNotice?: string | null;
  onUpdateDraft: (
    prescriptionId: string,
    patch: Record<string, unknown>
  ) => Promise<PrescriptionRecord>;
  onConfirmSelection: (
    prescriptionId: string,
    input: {
      confirmItems: {
        medicineId: string;
        startDate: string;
        reminderTimes: string[];
        scheduleType?: MedicineScheduleType;
        weekdays?: number[] | null;
        intervalHours?: number | null;
        skipElapsedOnStart?: boolean;
        overridePatientMismatchConfirmed?: boolean;
        initialInventoryQuantity?: number | null;
        inventoryUnit?: MedicineQuantityUnit;
      }[];
      confirmInvestigationIds?: string[];
      confirmFollowUps?: { id: string; scheduledDate?: string | null }[];
    }
  ) => Promise<unknown>;
  onClose?: () => void;
}

interface MedScheduleDraftConfig {
  selected: boolean;
  startDate: string;
  morningTime: string;
  afternoonTime: string;
  eveningTime: string;
  nightTime: string;
  skipElapsedOnStart: boolean;
  initialStock: string;
  stockUnit: MedicineQuantityUnit;
}

function defaultTimesForMed(
  m: PrescriptionMedicineRecord,
  cfg: MedScheduleDraftConfig
): string[] {
  if (m.asNeeded || m.durationType === "as_needed") return [];
  const times: string[] = [];
  if (m.morningQuantity && m.morningQuantity > 0) times.push(cfg.morningTime);
  if (m.afternoonQuantity && m.afternoonQuantity > 0)
    times.push(cfg.afternoonTime);
  if (m.eveningQuantity && m.eveningQuantity > 0) times.push(cfg.eveningTime);
  if (m.nightQuantity && m.nightQuantity > 0) times.push(cfg.nightTime);
  if (times.length === 0) times.push(cfg.morningTime);
  return Array.from(new Set(times)).sort();
}

export function PrescriptionReviewPanel({
  prescription,
  lang,
  timezone,
  localDate,
  aiNotice,
  onUpdateDraft,
  onConfirmSelection,
  onClose,
}: PrescriptionReviewPanelProps) {
  const isBn = lang === "bn";
  const [rx, setRx] = useState<PrescriptionRecord>(prescription);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [showDocMobile, setShowDocMobile] = useState(rx.pages.length > 0);
  const [highlightedBbox, setHighlightedBbox] =
    useState<SourceBoundingBox | null>(null);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [addingManualMed, setAddingManualMed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [medexBusyId, setMedexBusyId] = useState<string | null>(null);
  const [medexNoteById, setMedexNoteById] = useState<
    Record<string, { text: string; url?: string }>
  >({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Per-medicine confirmation & reminder configuration (never blocked by missing strength/duration/mismatch)
  const [configs, setConfigs] = useState<Record<string, MedScheduleDraftConfig>>(
    () => {
      const init: Record<string, MedScheduleDraftConfig> = {};
      for (const m of prescription.medicines) {
        const hasName = Boolean(m.brandName?.trim() || m.genericName?.trim());
        init[m.id] = {
          selected: hasName && !m.needsDoctorClarification,
          startDate: localDate || "2026-12-16",
          morningTime: "08:00",
          afternoonTime: "14:00",
          eveningTime: "18:30",
          nightTime: "21:30",
          skipElapsedOnStart: true,
          initialStock: "",
          stockUnit:
            m.dosageForm === "Capsule"
              ? "capsules"
              : m.dosageForm === "Syrup" || m.dosageForm === "Suspension"
                ? "bottles"
                : m.dosageForm === "Sachet"
                  ? "sachets"
                  : "tablets",
        };
      }
      return init;
    }
  );

  const [selectedInvIds, setSelectedInvIds] = useState<string[]>(() =>
    prescription.investigations
      .filter((i) => i.status === "proposed")
      .map((i) => i.id)
  );
  const [followUpDates, setFollowUpDates] = useState<Record<string, string>>(
    () => {
      const m: Record<string, string> = {};
      for (const f of prescription.followUps) {
        m[f.id] = f.scheduledDate ?? "";
      }
      return m;
    }
  );

  // Add missing medicine inline form state (defaults to 1 in morning, after meal, ongoing)
  const [newMedName, setNewMedName] = useState("");
  const [newMedStrength, setNewMedStrength] = useState("");
  const [newMedUnit, setNewMedUnit] = useState("mg");
  const [newMedForm, setNewMedForm] = useState("Tablet");
  const [newMedMorning, setNewMedMorning] = useState("1");
  const [newMedAfternoon, setNewMedAfternoon] = useState("0");
  const [newMedNight, setNewMedNight] = useState("0");
  const [newMedFood, setNewMedFood] = useState("After meal (খাওয়ার পর)");
  const [newMedDurVal, setNewMedDurVal] = useState("");
  const [newMedDurType, setNewMedDurType] =
    useState<MedicineDurationType>("ongoing");

  // Edit single medicine state
  const [editDraft, setEditDraft] = useState<{
    brandName: string;
    genericName: string;
    dosageForm: string;
    strengthValue: string;
    strengthUnit: string;
    morningQuantity: string;
    afternoonQuantity: string;
    nightQuantity: string;
    foodInstructions: string;
    durationValue: string;
    durationUnit: "days" | "weeks" | "months";
    durationType: MedicineDurationType;
    asNeeded: boolean;
  } | null>(null);

  const activeMeds = rx.medicines.filter((m) => m.reviewStatus !== "removed");
  const needsClarificationCount = activeMeds.filter(
    (m) =>
      m.reviewStatus === "needs_review" ||
      m.reviewStatus === "unreadable" ||
      m.needsDoctorClarification
  ).length;

  function ensureConfig(m: PrescriptionMedicineRecord): MedScheduleDraftConfig {
    return (
      configs[m.id] ?? {
        selected: false,
        startDate: localDate || "2026-12-16",
        morningTime: "08:00",
        afternoonTime: "14:00",
        eveningTime: "18:30",
        nightTime: "21:30",
        skipElapsedOnStart: true,
        initialStock: "",
        stockUnit: "tablets",
      }
    );
  }

  function startEditMedicine(m: PrescriptionMedicineRecord) {
    setEditingMedId(m.id);
    setEditDraft({
      brandName: m.brandName ?? "",
      genericName: m.genericName ?? "",
      dosageForm: m.dosageForm ?? "Tablet",
      strengthValue: m.strengthValue ?? "",
      strengthUnit: m.strengthUnit ?? "mg",
      morningQuantity: m.morningQuantity !== null ? String(m.morningQuantity) : "0",
      afternoonQuantity:
        m.afternoonQuantity !== null ? String(m.afternoonQuantity) : "0",
      nightQuantity: m.nightQuantity !== null ? String(m.nightQuantity) : "0",
      foodInstructions: m.foodInstructions ?? "",
      durationValue: m.durationValue !== null ? String(m.durationValue) : "",
      durationUnit: m.durationUnit ?? "days",
      durationType:
        m.durationType === "unknown" ? "fixed" : m.durationType,
      asNeeded: m.asNeeded,
    });
  }

  async function handleSaveMedEdit(medId: string) {
    if (!editDraft || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await onUpdateDraft(rx.id, {
        updateMedicine: {
          id: medId,
          brandName: editDraft.brandName.trim() || null,
          genericName: editDraft.genericName.trim() || null,
          dosageForm: editDraft.dosageForm || null,
          strengthValue: editDraft.strengthValue.trim() || null,
          strengthUnit: editDraft.strengthUnit.trim() || null,
          morningQuantity: Number(editDraft.morningQuantity) || 0,
          afternoonQuantity: Number(editDraft.afternoonQuantity) || 0,
          nightQuantity: Number(editDraft.nightQuantity) || 0,
          foodInstructions: editDraft.foodInstructions.trim() || null,
          durationValue:
            editDraft.durationType === "fixed" ||
            editDraft.durationType === "calendar_month"
              ? Number(editDraft.durationValue) || null
              : null,
          durationUnit:
            editDraft.durationType === "calendar_month"
              ? "months"
              : editDraft.durationType === "fixed"
                ? editDraft.durationUnit
                : null,
          durationType: editDraft.asNeeded ? "as_needed" : editDraft.durationType,
          asNeeded: editDraft.asNeeded,
        },
      });
      setRx(updated);
      setEditingMedId(null);
      setEditDraft(null);
      const refreshedMed = updated.medicines.find((m) => m.id === medId);
      if (refreshedMed && refreshedMed.reviewStatus === "clearly_read") {
        setConfigs((prev) => ({
          ...prev,
          [medId]: { ...ensureConfig(refreshedMed), selected: true },
        }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save edits.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEnrichFromMedex(med: PrescriptionMedicineRecord) {
    const query = (med.brandName || med.genericName || "").trim();
    if (!query || medexBusyId) return;
    setMedexBusyId(med.id);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/medicines/lookup?q=${encodeURIComponent(query)}&detail=1`
      );
      const data = (await res.json()) as {
        source?: string;
        detail?: {
          brandName: string;
          genericName: string | null;
          strength: string | null;
          dosageForm: string | null;
          manufacturer: string | null;
          unitPriceText: string | null;
          sourceUrl: string;
        } | null;
      };
      if (!data.detail) {
        setMedexNoteById((prev) => ({
          ...prev,
          [med.id]: {
            text: isBn
              ? "MedEx বাংলাদেশ-এ এই নামে কোনো ম্যাচ পাওয়া যায়নি।"
              : "No live MedEx Bangladesh match found for this name.",
          },
        }));
        return;
      }

      const d = data.detail;
      const strengthMatch = d.strength?.match(/^([\d.+\s]+)\s*(.+)$/);
      const updated = await onUpdateDraft(rx.id, {
        updateMedicine: {
          id: med.id,
          genericName: med.genericName || d.genericName || null,
          strengthValue:
            med.strengthValue || (strengthMatch ? strengthMatch[1].trim() : null),
          strengthUnit:
            med.strengthUnit || (strengthMatch ? strengthMatch[2].trim() : null),
          dosageForm: med.dosageForm || d.dosageForm || "Tablet",
        },
      });
      setRx(updated);
      setMedexNoteById((prev) => ({
        ...prev,
        [med.id]: {
          text: [
            d.genericName ? `Generic: ${d.genericName}` : null,
            d.manufacturer,
            d.unitPriceText,
          ]
            .filter(Boolean)
            .join(" · "),
          url: d.sourceUrl,
        },
      }));
    } catch {
      setMedexNoteById((prev) => ({
        ...prev,
        [med.id]: {
          text: isBn
            ? "MedEx থেকে তথ্য আনা যায়নি — আপনি তবুও সরাসরি সময়সূচীতে যোগ করতে পারবেন।"
            : "Could not reach MedEx right now — you can still add to your schedule normally.",
        },
      }));
    } finally {
      setMedexBusyId(null);
    }
  }

  async function handleAddMissingMed(e: React.FormEvent) {
    e.preventDefault();
    if (!newMedName.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const mQty = Number(newMedMorning) || 0;
      const aQty = Number(newMedAfternoon) || 0;
      const nQty = Number(newMedNight) || 0;
      const hasAny = mQty > 0 || aQty > 0 || nQty > 0;
      const updated = await onUpdateDraft(rx.id, {
        addMedicine: {
          brandName: newMedName.trim(),
          dosageForm: newMedForm,
          strengthValue: newMedStrength.trim() || null,
          strengthUnit: newMedStrength.trim() ? newMedUnit : null,
          morningQuantity: hasAny ? mQty : 1,
          afternoonQuantity: hasAny ? aQty : 0,
          nightQuantity: hasAny ? nQty : 0,
          foodInstructions: newMedFood.trim() || "After meal (খাওয়ার পর)",
          durationValue:
            newMedDurType === "fixed" || newMedDurType === "calendar_month"
              ? Number(newMedDurVal) || 7
              : null,
          durationUnit:
            newMedDurType === "calendar_month"
              ? "months"
              : newMedDurType === "fixed"
                ? "days"
                : null,
          durationType: newMedDurType,
          asNeeded: newMedDurType === "as_needed",
        },
      });
      setRx(updated);
      setNewMedName("");
      setNewMedStrength("");
      setAddingManualMed(false);
      const newest = updated.medicines[updated.medicines.length - 1];
      if (newest) {
        setConfigs((prev) => ({
          ...prev,
          [newest.id]: {
            ...ensureConfig(newest),
            selected: true,
          },
        }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add medicine.");
    } finally {
      setBusy(false);
    }
  }

  const selectedReadyMeds = useMemo(() => {
    return activeMeds.filter((m) => {
      if (m.reviewStatus === "confirmed") return false;
      const cfg = configs[m.id];
      const noName = !m.brandName?.trim() && !m.genericName?.trim();
      return Boolean(cfg?.selected && !noName && !m.needsDoctorClarification);
    });
  }, [activeMeds, configs]);

  async function handleConfirmSelected() {
    if (busy) return;
    if (
      selectedReadyMeds.length === 0 &&
      selectedInvIds.length === 0 &&
      rx.followUps.filter((f) => f.status === "proposed").length === 0
    ) {
      setErrorMsg(
        isBn
          ? "কমপক্ষে একটি ওষুধ বা পরীক্ষা নির্বাচন করুন।"
          : "Select at least one medicine or item to confirm."
      );
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const confirmItems = selectedReadyMeds.map((m) => {
        const cfg = ensureConfig(m);
        const times = defaultTimesForMed(m, cfg);
        const stockNum =
          cfg.initialStock.trim() !== "" && Number.isFinite(Number(cfg.initialStock))
            ? Number(cfg.initialStock)
            : null;
        return {
          medicineId: m.id,
          startDate: cfg.startDate,
          reminderTimes: times,
          scheduleType: (m.asNeeded || m.durationType === "as_needed"
            ? "as_needed"
            : "daily") as MedicineScheduleType,
          skipElapsedOnStart: cfg.skipElapsedOnStart,
          overridePatientMismatchConfirmed: true,
          initialInventoryQuantity: stockNum,
          inventoryUnit: cfg.stockUnit,
        };
      });

      const confirmFollowUps = rx.followUps
        .filter((f) => f.status === "proposed")
        .map((f) => ({
          id: f.id,
          scheduledDate: followUpDates[f.id] || null,
        }));

      await onConfirmSelection(rx.id, {
        confirmItems,
        confirmInvestigationIds: selectedInvIds,
        confirmFollowUps,
      });

      setSuccessMsg(
        isBn
          ? `${confirmItems.length}টি ওষুধের সময়সূচী নিশ্চিত ও সক্রিয় করা হয়েছে। অস্পষ্ট আইটেমগুলো ড্রাফটে সুরক্ষিত রয়েছে।`
          : `Confirmed and activated ${confirmItems.length} medicine schedule(s). Any unresolved items remain safely in draft.`
      );
      const updated = await onUpdateDraft(rx.id, {});
      setRx(updated);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not activate schedules."
      );
    } finally {
      setBusy(false);
    }
  }

  const activePage = rx.pages[activePageIndex] ?? null;

  return (
    <section
      data-testid="prescription-review-panel"
      className="bg-white rounded-[26px] border border-[#EAEAEA] p-4 sm:p-6 shadow-[0_10px_30px_rgba(25,25,25,0.05)] space-y-5"
    >
      {/* Review Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFEFEF] pb-4">
        <div className="space-y-1 min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C84400]">
            <FileText className="h-3.5 w-3.5 text-[#FF5900]" />
            <span>{isBn ? "প্রেসক্রিপশন যাচাই" : "Prescription Review"}</span>
          </p>
          <h3 className="text-xl sm:text-2xl font-semibold text-[#191919]">
            {isBn
              ? "আপনার প্রেসক্রিপশন যাচাইয়ের জন্য প্রস্তুত।"
              : "Your prescription is ready to review."}
          </h3>
          <p className="text-xs sm:text-sm text-[#555555]">
            {activeMeds.length} {isBn ? "টি ওষুধ শনাক্ত" : "medicine(s) detected"} ·{" "}
            {rx.investigations.length} {isBn ? "টি পরীক্ষা" : "test(s)"} ·{" "}
            {needsClarificationCount}{" "}
            {isBn ? "টির যাচাই প্রয়োজন" : "need(s) review/clarification"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {rx.pages.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDocMobile((v) => !v)}
              className="lg:hidden min-h-10 px-3 rounded-full bg-[#FFF3E8] border border-[#F3D3B8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>
                {showDocMobile
                  ? isBn
                    ? "ছবি লুকান"
                    : "Hide document"
                  : isBn
                    ? "প্রেসক্রিপশন দেখুন"
                    : "Show document"}
              </span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-10 px-3.5 rounded-full bg-[#F4F4F4] text-xs font-bold text-[#191919] cursor-pointer"
            >
              {isBn ? "বন্ধ করুন" : "Close"}
            </button>
          )}
        </div>
      </div>

      {/* Honest AI Configuration / Provider Notice */}
      {aiNotice && (
        <div
          role="status"
          className="rounded-[18px] bg-[#FFF8F1] border border-[#F3D3B8] p-3.5 text-xs sm:text-sm text-[#6B3A14] flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-[#FF5900] shrink-0 mt-0.5" />
          <span>{aiNotice}</span>
        </div>
      )}

      {/* Duplicate Upload Warning */}
      {rx.duplicateOfPrescriptionId && (
        <div
          role="status"
          className="rounded-[18px] bg-[#FFF6E5] border border-[#F0D399] p-3.5 text-xs sm:text-sm text-[#6E4500] flex items-start gap-2.5"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            {isBn
              ? "এই একই প্রেসক্রিপশন আগেও আপলোড করা হয়েছে বলে মনে হচ্ছে। ডুপ্লিকেট রিমাইন্ডার এড়াতে সাবধানে যাচাই করুন।"
              : "This document matches an earlier uploaded prescription. Review carefully to avoid duplicate schedules."}
          </span>
        </div>
      )}

      {/* Patient Name Notice (Informational Warning — Never Blocks Scheduling) */}
      {rx.patientMismatchWarning && (
        <div
          role="status"
          data-testid="patient-mismatch-notice"
          className="rounded-[18px] bg-[#FFF6E5] border border-[#F0D399] p-4 space-y-1 text-xs sm:text-sm text-[#7A4F01]"
        >
          <p className="font-bold flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              {isBn
                ? `নোট: প্রেসক্রিপশনে রোগীর নাম "${rx.patientNameExtracted}" লেখা আছে — অনুগ্রহ করে দেখে নিন। আপনি চাইলে সরাসরি সময়সূচীতে যোগ করতে পারবেন।`
                : `Heads up: document lists patient "${rx.patientNameExtracted}" — double-check if needed. You can still add these medicines to your schedule.`}
            </span>
          </p>
        </div>
      )}

      {/* Side-by-side on Desktop (Document + Extracted Cards) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Original Document Zoom/Pan Viewer with Source Highlight Overlay */}
        {rx.pages.length > 0 && (
          <div
            className={`lg:col-span-5 space-y-3 ${showDocMobile ? "block" : "hidden lg:block"}`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                {isBn ? "মূল প্রেসক্রিপশন" : "Original prescription"} (
                {activePageIndex + 1}/{rx.pages.length})
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
                  aria-label="Zoom out"
                  className="h-9 w-9 rounded-full bg-[#F4F4F4] flex items-center justify-center cursor-pointer"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.75, Number((z + 0.35).toFixed(2))))}
                  aria-label="Zoom in"
                  className="h-9 w-9 rounded-full bg-[#F4F4F4] flex items-center justify-center cursor-pointer"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>
            </div>

            {activePage && (
              <div className="rounded-[20px] border border-[#EAEAEA] bg-[#1D1B1A] overflow-auto max-h-[460px]">
                {activePage.mimeType === "application/pdf" ? (
                  <div className="p-6 text-center text-white space-y-3">
                    <FileText className="h-10 w-10 mx-auto text-[#FFBB82]" />
                    <p className="text-sm font-semibold">{activePage.fileName}</p>
                    <a
                      href={activePage.originalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 px-4 rounded-full bg-[#FF5900] text-white text-xs font-bold items-center"
                    >
                      {isBn ? "পিডিএফ খুলুন" : "Open private PDF"}
                    </a>
                  </div>
                ) : (
                  <div
                    className="relative inline-block origin-top-left transition-transform"
                    style={{ width: `${Math.round(zoom * 100)}%` }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activePage.originalUrl}
                      alt={`Prescription page ${activePage.pageNumber}`}
                      className="w-full h-auto block"
                    />
                    {highlightedBbox && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: `${highlightedBbox.x * 100}%`,
                          top: `${highlightedBbox.y * 100}%`,
                          width: `${highlightedBbox.width * 100}%`,
                          height: `${highlightedBbox.height * 100}%`,
                        }}
                        className="absolute border-2 border-[#FF5900] bg-[#FF8A42]/20 rounded-md pointer-events-none"
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {rx.pages.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {rx.pages.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePageIndex(idx)}
                    className={`min-h-9 px-3 rounded-full text-xs font-bold cursor-pointer ${
                      idx === activePageIndex
                        ? "bg-[#191919] text-white"
                        : "bg-[#F4F4F4] text-[#555555]"
                    }`}
                  >
                    {isBn ? `পৃষ্ঠা ${p.pageNumber}` : `Page ${p.pageNumber}`}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Extracted Medicines, Schedule Preview, Investigations & Follow-ups */}
        <div
          className={`${rx.pages.length > 0 ? "lg:col-span-7" : "lg:col-span-12"} space-y-4`}
        >
          {/* Prescription Metadata */}
          <div className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div>
              <span className="text-[#777777] font-semibold">
                {isBn ? "ডাক্তার" : "Doctor"}
              </span>
              <p className="font-bold text-[#191919] mt-0.5">
                {rx.doctorName || (isBn ? "উল্লেখ নেই" : "Not specified")}
              </p>
            </div>
            <div>
              <span className="text-[#777777] font-semibold">
                {isBn ? "হাসপাতাল / ক্লিনিক" : "Hospital / Clinic"}
              </span>
              <p className="font-bold text-[#191919] mt-0.5">
                {rx.hospitalName || (isBn ? "উল্লেখ নেই" : "Not specified")}
              </p>
            </div>
            <div>
              <span className="text-[#777777] font-semibold">
                {isBn ? "প্রেসক্রিপশনের তারিখ" : "Prescription date"}
              </span>
              <p className="font-bold text-[#191919] mt-0.5">
                {rx.prescriptionDate || (isBn ? "উল্লেখ নেই" : "Not specified")}
              </p>
            </div>
          </div>

          {/* Medicine Draft Review Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-base font-bold text-[#191919]">
                {isBn ? "শনাক্তকৃত ওষুধসমূহ" : "Extracted medicines"}
              </h4>
              <button
                type="button"
                data-testid="review-add-missing-med-btn"
                onClick={() => setAddingManualMed((v) => !v)}
                className="min-h-9 px-3 rounded-full bg-[#FFF3E8] border border-[#F3D3B8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isBn ? "ওষুধ যোগ করুন" : "Add missing medicine"}</span>
              </button>
            </div>

            {addingManualMed && (
              <form
                onSubmit={(e) => void handleAddMissingMed(e)}
                className="rounded-[20px] bg-[#FFF8F2] border border-[#F2D3B8] p-4 space-y-3"
              >
                <p className="text-sm font-bold text-[#191919]">
                  {isBn ? "নতুন ওষুধ যোগ করুন" : "Add a medicine to this prescription draft"}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    required
                    value={newMedName}
                    onChange={(e) => setNewMedName(e.target.value)}
                    placeholder={isBn ? "ওষুধের নাম (যেমন: Napa)" : "Medicine name (e.g. Napa)"}
                    className="sm:col-span-2 min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm"
                  />
                  <div className="flex gap-1.5">
                    <input
                      value={newMedStrength}
                      onChange={(e) => setNewMedStrength(e.target.value)}
                      placeholder="500"
                      className="min-w-0 flex-1 min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-2.5 text-sm"
                    />
                    <select
                      value={newMedUnit}
                      onChange={(e) => setNewMedUnit(e.target.value)}
                      className="min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-2 text-xs font-bold"
                    >
                      {["mg", "mcg", "g", "mL", "mg/mL", "%", "IU"].map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="font-bold text-[#555555]">{isBn ? "ধরন" : "Form"}</span>
                    <select
                      value={newMedForm}
                      onChange={(e) => setNewMedForm(e.target.value)}
                      className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2"
                    >
                      {["Tablet", "Capsule", "Syrup", "Suspension", "Drops", "Inhaler", "Sachet", "Cream"].map(
                        (f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[#555555]">{isBn ? "সকাল" : "Morning"}</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={newMedMorning}
                      onChange={(e) => setNewMedMorning(e.target.value)}
                      className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[#555555]">{isBn ? "দুপুর" : "Afternoon"}</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={newMedAfternoon}
                      onChange={(e) => setNewMedAfternoon(e.target.value)}
                      className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[#555555]">{isBn ? "রাত" : "Night"}</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={newMedNight}
                      onChange={(e) => setNewMedNight(e.target.value)}
                      className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <input
                    value={newMedFood}
                    onChange={(e) => setNewMedFood(e.target.value)}
                    placeholder={isBn ? "খাবারের নিয়ম" : "Food instruction"}
                    className="min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-3"
                  />
                  <select
                    value={newMedDurType}
                    onChange={(e) =>
                      setNewMedDurType(e.target.value as MedicineDurationType)
                    }
                    className="min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2 font-semibold"
                  >
                    <option value="fixed">{isBn ? "নির্দিষ্ট দিন" : "Fixed days"}</option>
                    <option value="calendar_month">{isBn ? "ক্যালেন্ডার মাস" : "Calendar months"}</option>
                    <option value="ongoing">{isBn ? "চলবে (নিয়মিত)" : "Ongoing"}</option>
                    <option value="as_needed">{isBn ? "প্রয়োজনে" : "As needed"}</option>
                  </select>
                  {(newMedDurType === "fixed" ||
                    newMedDurType === "calendar_month") && (
                    <input
                      type="number"
                      min="1"
                      max="365"
                      value={newMedDurVal}
                      onChange={(e) => setNewMedDurVal(e.target.value)}
                      placeholder={newMedDurType === "calendar_month" ? "1 month" : "7 days"}
                      className="min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-3"
                    />
                  )}
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="kivo-primary-cta min-h-10 px-4 rounded-[12px] text-xs font-bold cursor-pointer"
                >
                  {isBn ? "ড্রাফটে যোগ করুন" : "Add to review list"}
                </button>
              </form>
            )}

            {activeMeds.length === 0 ? (
              <p className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 text-sm text-[#666666]">
                {isBn
                  ? "এখনো কোনো ওষুধ তালিকাভুক্ত হয়নি। উপরের ‘ওষুধ যোগ করুন’ বাটনে চাপ দিয়ে যোগ করুন।"
                  : "No medicines listed yet. Use 'Add missing medicine' above to enter medicines from your prescription."}
              </p>
            ) : (
              activeMeds.map((med) => {
                const cfg = ensureConfig(med);
                const isConfirmed = med.reviewStatus === "confirmed";
                const noName = !med.brandName?.trim() && !med.genericName?.trim();
                // Missing strength, missing duration, or patient mismatch show notices ONLY — never block adding!
                const isBlocked = noName || med.needsDoctorClarification;
                const hasNotices =
                  med.unresolvedFields.length > 0 ||
                  med.reviewStatus === "needs_review" ||
                  med.durationType === "unknown";

                const statusBadge = isConfirmed
                  ? {
                      text: isBn ? "নিশ্চিত ও সক্রিয়" : "CONFIRMED",
                      cls: "bg-[#EDF9F1] text-[#116638] border-[#BFE6CE]",
                    }
                  : med.needsDoctorClarification
                    ? {
                        text: isBn ? "ডাক্তারকে জিজ্ঞাসা" : "CLARIFY",
                        cls: "bg-[#FFF1F0] text-[#B71C1C] border-[#F3B5B0]",
                      }
                    : hasNotices
                      ? {
                          text: isBn ? "তথ্য নোটসহ প্রস্তুত" : "READY · CHECK NOTES",
                          cls: "bg-[#FFF6E5] text-[#7D4B00] border-[#F0D399]",
                        }
                      : {
                          text: isBn ? "পরিষ্কার পঠিত" : "CLEARLY READ",
                          cls: "bg-[#FFF3E8] text-[#C84400] border-[#F3C8A4]",
                        };

                const previewTimes = defaultTimesForMed(med, cfg);
                const effectivePreviewDuration: MedicineDurationType =
                  med.durationType === "unknown"
                    ? med.asNeeded
                      ? "as_needed"
                      : "ongoing"
                    : med.durationType;
                const schedulePreview = !isBlocked
                  ? buildDeterministicSchedulePreview({
                      medicineName: med.brandName || med.genericName || "Medicine",
                      scheduleType:
                        med.asNeeded || med.durationType === "as_needed"
                          ? "as_needed"
                          : "daily",
                      startDate: cfg.startDate,
                      durationType: effectivePreviewDuration,
                      durationValue: med.durationValue,
                      durationUnit: med.durationUnit,
                      reminderTimes: previewTimes,
                      timezone,
                      skipElapsedOnStart: cfg.skipElapsedOnStart,
                    })
                  : null;

                return (
                  <article
                    key={med.id}
                    data-testid={`review-med-card-${med.sortOrder}`}
                    onClick={() => {
                      if (med.sourceBoundingBox) {
                        setHighlightedBbox(med.sourceBoundingBox);
                        setActivePageIndex(Math.max(0, med.sourcePage - 1));
                      }
                    }}
                    className={`rounded-[22px] border p-4 space-y-3 transition-colors ${
                      isConfirmed
                        ? "bg-[#F7FCF9] border-[#C5E8D2]"
                        : isBlocked
                          ? "bg-[#FFFBF7] border-[#F2D3B8]"
                          : "bg-white border-[#EAEAEA]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {!isConfirmed && (
                          <input
                            type="checkbox"
                            disabled={isBlocked}
                            checked={!isBlocked && cfg.selected}
                            onChange={(e) =>
                              setConfigs((prev) => ({
                                ...prev,
                                [med.id]: { ...cfg, selected: e.target.checked },
                              }))
                            }
                            aria-label={`Select ${med.brandName || "medicine"} for scheduling`}
                            className="mt-1 h-5 w-5 accent-[#FF5900] disabled:opacity-40"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide ${statusBadge.cls}`}
                            >
                              {statusBadge.text}
                            </span>
                            {med.dosageForm && (
                              <span className="rounded-full bg-[#F4F4F4] px-2.5 py-0.5 text-[11px] font-bold text-[#555555]">
                                {med.dosageForm}
                              </span>
                            )}
                          </div>
                          <h5 className="text-base sm:text-lg font-bold text-[#191919] mt-1 break-words">
                            {med.brandName || (isBn ? "ওষুধের নাম অস্পষ্ট" : "Unidentified medicine")}
                            {med.strengthValue && med.strengthUnit
                              ? ` · ${med.strengthValue} ${med.strengthUnit}`
                              : ""}
                          </h5>
                          {med.genericName && (
                            <p className="text-xs text-[#666666]">
                              {med.genericName}
                            </p>
                          )}
                        </div>
                      </div>

                      {!isConfirmed && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={medexBusyId === med.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleEnrichFromMedex(med);
                            }}
                            className="min-h-9 px-3 rounded-full bg-[#FFF4EB] border border-[#F3D8C0] hover:border-[#FF5900] text-xs font-bold text-[#B83E00] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {medexBusyId === med.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Search className="h-3.5 w-3.5" />
                            )}
                            <span>{isBn ? "MedEx তথ্য" : "MedEx BD"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditMedicine(med);
                            }}
                            className="min-h-9 px-3 rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>{isBn ? "সংশোধন" : "Edit"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onUpdateDraft(rx.id, {
                                updateMedicine: {
                                  id: med.id,
                                  needsDoctorClarification:
                                    !med.needsDoctorClarification,
                                },
                              }).then(setRx);
                            }}
                            className={`min-h-9 px-2.5 rounded-full border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                              med.needsDoctorClarification
                                ? "bg-[#FFF1F0] border-[#F3B5B0] text-[#B71C1C]"
                                : "bg-white border-[#EAEAEA] text-[#555555]"
                            }`}
                          >
                            <HelpCircle className="h-3.5 w-3.5" />
                            <span>{isBn ? "ডাক্তারকে জিজ্ঞাসা" : "Clarify"}</span>
                          </button>
                          <button
                            type="button"
                            aria-label="Remove from draft"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onUpdateDraft(rx.id, {
                                updateMedicine: { id: med.id, remove: true },
                              }).then(setRx);
                            }}
                            className="min-h-9 w-9 rounded-full bg-white border border-[#EAEAEA] text-[#777777] hover:text-[#C62828] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Structured Fields Summary */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="rounded-[12px] bg-[#FAFAFA] border border-[#EFEFEF] p-2">
                        <span className="text-[#777777]">
                          {isBn ? "মাত্রা / সময়" : "Timing"}
                        </span>
                        <p className="font-bold text-[#191919] mt-0.5">
                          {med.asNeeded
                            ? isBn
                              ? "প্রয়োজনে"
                              : "As needed"
                            : med.intervalInstructions ||
                              `${med.morningQuantity ?? 0}+${med.afternoonQuantity ?? 0}+${med.nightQuantity ?? 0}`}
                        </p>
                      </div>
                      <div className="rounded-[12px] bg-[#FAFAFA] border border-[#EFEFEF] p-2">
                        <span className="text-[#777777]">
                          {isBn ? "খাবারের নিয়ম" : "Food"}
                        </span>
                        <p className="font-bold text-[#191919] mt-0.5">
                          {med.foodInstructions ||
                            (isBn
                              ? "খাওয়ার পর (ডিফল্ট)"
                              : "After meal (default)")}
                        </p>
                      </div>
                      <div className="rounded-[12px] bg-[#FAFAFA] border border-[#EFEFEF] p-2">
                        <span className="text-[#777777]">
                          {isBn ? "সময়কাল" : "Duration"}
                        </span>
                        <p className="font-bold text-[#191919] mt-0.5">
                          {med.durationType === "ongoing"
                            ? isBn
                              ? "চলবে"
                              : "Ongoing"
                            : med.durationType === "as_needed"
                              ? isBn
                                ? "প্রয়োজনে"
                                : "As needed"
                              : med.durationValue && med.durationUnit
                                ? `${med.durationValue} ${med.durationUnit}`
                                : isBn
                                  ? "চলবে (উল্লেখ নেই)"
                                  : "Ongoing (not stated)"}
                        </p>
                      </div>
                      <div className="rounded-[12px] bg-[#FAFAFA] border border-[#EFEFEF] p-2">
                        <span className="text-[#777777]">
                          {isBn ? "মূল প্রমাণ" : "Original line"}
                        </span>
                        <p className="font-medium text-[#444444] mt-0.5 truncate" title={med.originalText}>
                          {med.originalText || "—"}
                        </p>
                      </div>
                    </div>

                    {/* MedEx Live Info Strip */}
                    {medexNoteById[med.id] && (
                      <div className="rounded-[12px] bg-[#F7FAF5] border border-[#D8E7D4] px-3 py-2 text-xs text-[#1E5939] flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          MedEx BD: {medexNoteById[med.id].text}
                        </span>
                        {medexNoteById[med.id].url && (
                          <a
                            href={medexNoteById[med.id].url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 font-bold underline"
                          >
                            <span>medex.com.bd</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    )}

                    {/* Helpful Review Notices (Shown transparently, never restrict scheduling) */}
                    {!isConfirmed && (hasNotices || med.needsDoctorClarification) && (
                      <div
                        data-testid={`review-notice-${med.sortOrder}`}
                        className="rounded-[14px] bg-[#FFF8EE] border border-[#F3CFAF] px-3 py-2 text-xs text-[#7D4B00] font-semibold"
                      >
                        {med.needsDoctorClarification
                          ? isBn
                            ? "ডাক্তার বা ফার্মাসিস্টকে জিজ্ঞাসা করার জন্য চিহ্নিত। আবার ‘ডাক্তারকে জিজ্ঞাসা’ চাপলে সময়সূচীতে যোগ করতে পারবেন।"
                            : "Flagged to ask doctor/pharmacist. Unflag anytime if you want to schedule it."
                          : isBn
                            ? `নোট (${med.unresolvedFields.join(", ") || "ডিফল্ট"}): অপূর্ণ তথ্য থাকলে সকাল ৮:০০ টায় খাওয়ার পর (চলবে) ডিফল্ট হিসেবে যোগ হবে — চাইলে সংশোধন করতে পারবেন।`
                            : `Heads up (${med.unresolvedFields.join(", ") || "defaults"}): missing details won't block you — defaults to 1 in the morning after meal (ongoing). Tap Edit anytime to adjust.`}
                      </div>
                    )}

                    {/* Inline Editor */}
                    {editingMedId === med.id && editDraft && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-[16px] bg-[#FFF8F2] border border-[#F2D3B8] p-3.5 space-y-2.5 text-xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            value={editDraft.brandName}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, brandName: e.target.value })
                            }
                            placeholder="Brand name"
                            className="sm:col-span-2 min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-3 text-sm"
                          />
                          <div className="flex gap-1">
                            <input
                              value={editDraft.strengthValue}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  strengthValue: e.target.value,
                                })
                              }
                              placeholder="Strength"
                              className="min-w-0 flex-1 min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                            />
                            <select
                              value={editDraft.strengthUnit}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  strengthUnit: e.target.value,
                                })
                              }
                              className="min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2 font-bold"
                            >
                              {["mg", "mcg", "g", "mL", "mg/mL", "%", "IU"].map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <label className="space-y-1">
                            <span className="font-bold">{isBn ? "সকাল" : "Morning"}</span>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={editDraft.morningQuantity}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  morningQuantity: e.target.value,
                                })
                              }
                              className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">{isBn ? "দুপুর" : "Afternoon"}</span>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={editDraft.afternoonQuantity}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  afternoonQuantity: e.target.value,
                                })
                              }
                              className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-bold">{isBn ? "রাত" : "Night"}</span>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={editDraft.nightQuantity}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  nightQuantity: e.target.value,
                                })
                              }
                              className="w-full min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            value={editDraft.foodInstructions}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                foodInstructions: e.target.value,
                              })
                            }
                            placeholder={isBn ? "খাবারের নিয়ম" : "Food instruction"}
                            className="min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                          />
                          <select
                            value={editDraft.durationType}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                durationType: e.target.value as MedicineDurationType,
                                asNeeded: e.target.value === "as_needed",
                              })
                            }
                            className="min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2 font-semibold"
                          >
                            <option value="fixed">{isBn ? "নির্দিষ্ট দিন" : "Fixed duration"}</option>
                            <option value="calendar_month">{isBn ? "ক্যালেন্ডার মাস" : "Calendar month(s)"}</option>
                            <option value="ongoing">{isBn ? "চলবে" : "Ongoing"}</option>
                            <option value="as_needed">{isBn ? "প্রয়োজনে" : "As needed"}</option>
                          </select>
                          {(editDraft.durationType === "fixed" ||
                            editDraft.durationType === "calendar_month") && (
                            <div className="flex gap-1">
                              <input
                                type="number"
                                min="1"
                                max="365"
                                value={editDraft.durationValue}
                                onChange={(e) =>
                                  setEditDraft({
                                    ...editDraft,
                                    durationValue: e.target.value,
                                  })
                                }
                                placeholder="7"
                                className="min-w-0 flex-1 min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2.5"
                              />
                              {editDraft.durationType === "fixed" && (
                                <select
                                  value={editDraft.durationUnit}
                                  onChange={(e) =>
                                    setEditDraft({
                                      ...editDraft,
                                      durationUnit: e.target.value as "days" | "weeks",
                                    })
                                  }
                                  className="min-h-10 rounded-[10px] bg-white border border-[#EAEAEA] px-2"
                                >
                                  <option value="days">{isBn ? "দিন" : "days"}</option>
                                  <option value="weeks">{isBn ? "সপ্তাহ" : "weeks"}</option>
                                </select>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveMedEdit(med.id)}
                            className="kivo-primary-cta min-h-10 px-4 rounded-[10px] font-bold cursor-pointer"
                          >
                            {isBn ? "পরিবর্তন সংরক্ষণ" : "Save changes"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMedId(null);
                              setEditDraft(null);
                            }}
                            className="min-h-10 px-3 rounded-[10px] bg-white border border-[#EAEAEA] font-bold cursor-pointer"
                          >
                            {isBn ? "বাতিল" : "Cancel"}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Deterministic Calendar Preview & Start Date / Reminder Time Picker before Activation */}
                    {!isConfirmed && !isBlocked && cfg.selected && schedulePreview && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-[16px] bg-[#F7FAF5] border border-[#D8E7D4] p-3.5 space-y-2.5 text-xs"
                      >
                        <p className="font-bold text-[#1E5939] flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" />
                          <span>
                            {isBn
                              ? "নিশ্চিতকরণের আগে সময়সূচী প্রিভিউ"
                              : "Schedule & calendar preview before activation"}
                          </span>
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <label className="space-y-1">
                            <span className="font-semibold text-[#555555]">
                              {isBn ? "শুরুর তারিখ" : "Start date"}
                            </span>
                            <input
                              type="date"
                              value={cfg.startDate}
                              onChange={(e) =>
                                setConfigs((prev) => ({
                                  ...prev,
                                  [med.id]: { ...cfg, startDate: e.target.value },
                                }))
                              }
                              className="w-full min-h-9 rounded-[10px] bg-white border border-[#D8E7D4] px-2.5"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#555555]">
                              {isBn ? "সকালের সময়" : "Morning time"}
                            </span>
                            <input
                              type="time"
                              value={cfg.morningTime}
                              onChange={(e) =>
                                setConfigs((prev) => ({
                                  ...prev,
                                  [med.id]: { ...cfg, morningTime: e.target.value },
                                }))
                              }
                              className="w-full min-h-9 rounded-[10px] bg-white border border-[#D8E7D4] px-2.5"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="font-semibold text-[#555555]">
                              {isBn ? "রাতের সময়" : "Night time"}
                            </span>
                            <input
                              type="time"
                              value={cfg.nightTime}
                              onChange={(e) =>
                                setConfigs((prev) => ({
                                  ...prev,
                                  [med.id]: { ...cfg, nightTime: e.target.value },
                                }))
                              }
                              className="w-full min-h-9 rounded-[10px] bg-white border border-[#D8E7D4] px-2.5"
                            />
                          </label>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#214D34] font-semibold">
                          <span>
                            {isBn ? "শেষ তারিখ:" : "Final date:"}{" "}
                            {schedulePreview.endDate ||
                              (med.durationType === "ongoing"
                                ? isBn
                                  ? "চলমান"
                                  : "Ongoing"
                                : isBn
                                  ? "প্রয়োজনে"
                                  : "As needed")}
                          </span>
                          {schedulePreview.totalScheduledOccurrences !== null && (
                            <span>
                              {isBn ? "মোট নির্ধারিত ডোজ:" : "Total occurrences:"}{" "}
                              {schedulePreview.totalScheduledOccurrences}
                            </span>
                          )}
                          <span>
                            {isBn ? "রিমাইন্ডার:" : "Reminders:"}{" "}
                            {schedulePreview.reminderTimes.join(", ") ||
                              (isBn ? "প্রয়োজনে" : "As needed")}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={cfg.skipElapsedOnStart}
                              onChange={(e) =>
                                setConfigs((prev) => ({
                                  ...prev,
                                  [med.id]: {
                                    ...cfg,
                                    skipElapsedOnStart: e.target.checked,
                                  },
                                }))
                              }
                              className="h-4 w-4 accent-[#2E7D52]"
                            />
                            <span>
                              {isBn
                                ? "আজকের পেরিয়ে যাওয়া বেলাগুলো বাদ দিন"
                                : "Do not schedule already-elapsed slots today"}
                            </span>
                          </label>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[#555555]">
                              {isBn ? "হাতে আছে:" : "Initial stock:"}
                            </span>
                            <input
                              type="number"
                              min="0"
                              placeholder="e.g. 20"
                              value={cfg.initialStock}
                              onChange={(e) =>
                                setConfigs((prev) => ({
                                  ...prev,
                                  [med.id]: { ...cfg, initialStock: e.target.value },
                                }))
                              }
                              className="w-20 min-h-8 rounded-[8px] bg-white border border-[#D8E7D4] px-2"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Separate Section: Proposed Investigations (NEVER mixed with medicines!) */}
          {rx.investigations.length > 0 && (
            <div className="rounded-[20px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 space-y-2.5">
              <h4 className="text-sm font-bold text-[#191919]">
                {isBn
                  ? "প্রেসক্রিপশনে লেখা পরীক্ষা-নিরীক্ষা (ওষুধ নয়)"
                  : "Medical tests & investigations (kept separate from medicines)"}
              </h4>
              <div className="space-y-1.5">
                {rx.investigations.map((inv) => {
                  const checked = selectedInvIds.includes(inv.id);
                  return (
                    <label
                      key={inv.id}
                      className="flex items-center justify-between gap-2 rounded-[12px] bg-white border border-[#EAEAEA] px-3 py-2 text-xs sm:text-sm cursor-pointer"
                    >
                      <span className="font-semibold text-[#191919]">{inv.name}</span>
                      {inv.status === "proposed" ? (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedInvIds((prev) =>
                              prev.includes(inv.id)
                                ? prev.filter((id) => id !== inv.id)
                                : [...prev, inv.id]
                            )
                          }
                          className="h-4 w-4 accent-[#FF5900]"
                        />
                      ) : (
                        <span className="text-xs font-bold text-[#116638]">
                          {isBn ? "নিশ্চিত" : "Confirmed"}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Separate Section: Proposed Follow-Ups */}
          {rx.followUps.length > 0 && (
            <div className="rounded-[20px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 space-y-2.5">
              <h4 className="text-sm font-bold text-[#191919]">
                {isBn ? "পরবর্তী সাক্ষাৎ / ফলো-আপ" : "Follow-up appointments"}
              </h4>
              <div className="space-y-2">
                {rx.followUps.map((fu) => (
                  <div
                    key={fu.id}
                    className="rounded-[12px] bg-white border border-[#EAEAEA] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#191919]">{fu.title}</p>
                      <p className="text-[#666666]">{fu.relativeInstruction}</p>
                    </div>
                    <input
                      type="date"
                      value={followUpDates[fu.id] ?? ""}
                      onChange={(e) =>
                        setFollowUpDates((prev) => ({
                          ...prev,
                          [fu.id]: e.target.value,
                        }))
                      }
                      aria-label="Follow-up appointment date"
                      className="min-h-9 rounded-[10px] bg-[#FAFAFA] border border-[#EAEAEA] px-2.5"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs sm:text-sm font-bold text-[#C62828]">
              {errorMsg}
            </p>
          )}
          {successMsg && (
            <div
              role="status"
              data-testid="prescription-confirm-success"
              className="rounded-[16px] bg-[#EDF9F1] border border-[#BFE6CE] px-4 py-3 text-xs sm:text-sm font-bold text-[#116638] flex items-center gap-2"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Bottom Safe-Area Sticky Confirmation Action */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFEFEF]">
            <p className="text-xs text-[#666666]">
              {isBn
                ? "এআই ফলাফল স্বয়ংক্রিয়ভাবে চালু হয় না — কেবল আপনার নিশ্চিতকৃত ওষুধের রিমাইন্ডার তৈরি হবে।"
                : "AI results never auto-activate. Reminders are created only for medicines you explicitly confirm."}
            </p>
            <button
              type="button"
              data-testid="confirm-prescription-schedules-btn"
              disabled={busy}
              onClick={() => void handleConfirmSelected()}
              className="kivo-primary-cta min-h-13 px-6 rounded-[16px] text-sm sm:text-base font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Check className="h-5 w-5" />
              <span>
                {busy
                  ? isBn
                    ? "সংরক্ষণ হচ্ছে..."
                    : "Activating..."
                  : isBn
                    ? `নির্বাচিত সময়সূচী নিশ্চিত করুন (${selectedReadyMeds.length})`
                    : `Confirm & activate (${selectedReadyMeds.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
