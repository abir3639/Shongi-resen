"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Mic,
  Package,
  Phone,
  Play,
  Plus,
  ShoppingBasket,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type {
  ExtendedMedicationSchedule,
  MedicineInventoryRecord,
  MedicineNotificationSettings,
  MedicineQuantityUnit,
  MedicinesHubPayload,
} from "@/lib/domain/medicine-types";
import type { AppLanguage } from "@/lib/domain/types";
import { lookupMedicineReference } from "@/lib/medicines/reference-catalog";
import { formatTimeInTimezone } from "@/lib/timezone";
import { MedicineCourseStrip } from "./MedicineCourseStrip";
import styles from "./MedicinesModule.module.css";

interface MyMedicinesInventoryPanelProps {
  hub: MedicinesHubPayload;
  lang: AppLanguage;
  inspectedSchedule: ExtendedMedicationSchedule | null;
  onSelectSchedule: (s: ExtendedMedicationSchedule | null) => void;
  onOpenAddManual: () => void;
  onArchiveSchedule: (scheduleId: string) => void;
  onViewPrescription: (prescriptionId: string) => void;
  onSaveInventory: (input: {
    primaryScheduleId?: string | null;
    scheduleGroupKey?: string;
    medicineName: string;
    strengthLabel?: string;
    dosageForm?: string;
    availableQuantity: number | null;
    quantityUnit: MedicineQuantityUnit;
    packageSize?: number | null;
    purchaseDate?: string | null;
    expiryDate?: string | null;
    batchNumber?: string | null;
    lowStockThreshold?: number;
    pharmacyName?: string;
    pharmacyPhone?: string;
    reason?: "initial" | "purchase" | "manual_correction" | "lost_damaged" | "removed";
    note?: string;
  }) => Promise<void>;
  onRequestRefill: (input: {
    inventoryId?: string | null;
    medicineName: string;
    strengthLabel?: string;
    dosageForm?: string;
    requestedQuantity: number;
    quantityUnit: MedicineQuantityUnit;
    prescriptionId?: string | null;
    notifyFamily?: boolean;
  }) => Promise<void>;
  onUpdateRefill: (
    refillId: string,
    action: "mark_purchased" | "confirm_stocked" | "cancel",
    actualPurchasedQuantity?: number
  ) => Promise<void>;
  onCreateVoiceReminder: (input: {
    scheduleId?: string | null;
    medicineLabel?: string;
    scriptBn?: string;
    audioDataUrl: string;
  }) => Promise<void>;
  onPatchVoiceReminder: (
    reminderId: string,
    patch: { enabled?: boolean; remove?: boolean }
  ) => Promise<void>;
  onSaveNotifSettings: (patch: Partial<MedicineNotificationSettings>) => Promise<void>;
  onSendTestNotif: () => Promise<unknown>;
}

const UNITS: MedicineQuantityUnit[] = [
  "tablets",
  "capsules",
  "bottles",
  "ml",
  "sachets",
  "puffs",
  "drops",
  "tubes",
  "units",
];

export function MyMedicinesInventoryPanel({
  hub,
  lang,
  inspectedSchedule,
  onSelectSchedule,
  onOpenAddManual,
  onArchiveSchedule,
  onViewPrescription,
  onSaveInventory,
  onRequestRefill,
  onUpdateRefill,
  onCreateVoiceReminder,
  onPatchVoiceReminder,
  onSaveNotifSettings,
  onSendTestNotif,
}: MyMedicinesInventoryPanelProps) {
  const isBn = lang === "bn";

  // Inventory modal state
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invName, setInvName] = useState("");
  const [invStrength, setInvStrength] = useState("");
  const [invForm, setInvForm] = useState("Tablet");
  const [invQty, setInvQty] = useState("20");
  const [invUnknownQty, setInvUnknownQty] = useState(false);
  const [invUnit, setInvUnit] = useState<MedicineQuantityUnit>("tablets");
  const [invThreshold, setInvThreshold] = useState("5");
  const [invExpiry, setInvExpiry] = useState("");
  const [invBatch, setInvBatch] = useState("");
  const [invPharmacy, setInvPharmacy] = useState("");
  const [invReason, setInvReason] = useState<
    "initial" | "purchase" | "manual_correction" | "lost_damaged"
  >("purchase");
  const [invSchedId, setInvSchedId] = useState<string | null>(null);
  const [invGroupKey, setInvGroupKey] = useState<string | undefined>(undefined);

  // Refill quantity confirmation modal
  const [confirmRefillModal, setConfirmRefillModal] = useState<{
    id: string;
    name: string;
    qty: string;
    unit: string;
  } | null>(null);

  // Voice Reminder recorder state
  const [voiceSchedId, setVoiceSchedId] = useState(hub.schedules[0]?.id ?? "");
  const [voiceScript, setVoiceScript] = useState(
    isBn
      ? "বাবা, তোমার ওষুধের সময় হয়েছে। খাওয়া হলে আমাকে জানিয়ো।"
      : "Ma/Baba, it is time for your medicine. Let me know once you take it."
  );
  const [recording, setRecording] = useState(false);
  const [recordedAudio, setRecordedAudio] = useState<string | null>(null);
  const [playingReminderId, setPlayingReminderId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioElRef.current?.pause();
      stopBanglaSpeech();
    };
  }, []);

  function openInventoryModal(existing?: MedicineInventoryRecord, sched?: ExtendedMedicationSchedule) {
    setInvName(existing?.medicineName || sched?.label || "");
    setInvStrength(
      existing?.strengthLabel ||
        [sched?.strengthValue, sched?.strengthUnit].filter(Boolean).join(" ") ||
        ""
    );
    setInvForm(existing?.dosageForm || sched?.dosageForm || "Tablet");
    setInvUnknownQty(existing ? existing.availableQuantity === null : false);
    setInvQty(
      existing && existing.availableQuantity !== null
        ? String(existing.availableQuantity)
        : "20"
    );
    setInvUnit(existing?.quantityUnit || "tablets");
    setInvThreshold(String(existing?.lowStockThreshold ?? 5));
    setInvExpiry(existing?.expiryDate || "");
    setInvBatch(existing?.batchNumber || "");
    setInvPharmacy(existing?.pharmacyName || "");
    setInvReason(existing ? "manual_correction" : "initial");
    setInvSchedId(existing?.primaryScheduleId ?? sched?.id ?? null);
    setInvGroupKey(existing?.scheduleGroupKey);
    setInvModalOpen(true);
  }

  async function handleSaveInvSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!invName.trim() || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onSaveInventory({
        primaryScheduleId: invSchedId,
        scheduleGroupKey: invGroupKey,
        medicineName: invName.trim(),
        strengthLabel: invStrength.trim(),
        dosageForm: invForm,
        availableQuantity: invUnknownQty ? null : Number(invQty) || 0,
        quantityUnit: invUnit,
        lowStockThreshold: Number(invThreshold) || 5,
        expiryDate: invExpiry || null,
        batchNumber: invBatch.trim() || null,
        pharmacyName: invPharmacy.trim(),
        reason: invReason,
      });
      setInvModalOpen(false);
      setFeedback(isBn ? "ওষুধের মজুদ সংরক্ষিত হয়েছে।" : "Medicine inventory saved.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleRecordVoice() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setFeedback(
        isBn
          ? "এই ব্রাউজারে ভয়েস রেকর্ডিং সমর্থিত নয়।"
          : "Microphone recording is not supported in this browser."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setRecordedAudio(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setFeedback(
        isBn
          ? "ভয়েস রিমাইন্ডার রেকর্ড করতে মাইক্রোফোনের অনুমতি প্রয়োজন।"
          : "Microphone permission is needed to record a family voice reminder."
      );
    }
  }

  async function handleSaveVoiceReminder() {
    if (!recordedAudio || busy) return;
    setBusy(true);
    try {
      const sched = hub.schedules.find((s) => s.id === voiceSchedId);
      await onCreateVoiceReminder({
        scheduleId: sched?.id ?? null,
        medicineLabel: sched?.label || (isBn ? "ওষুধের রিমাইন্ডার" : "Medicine Reminder"),
        scriptBn: voiceScript.trim(),
        audioDataUrl: recordedAudio,
      });
      setRecordedAudio(null);
      setFeedback(
        isBn
          ? "পারিবারিক ভয়েস রিমাইন্ডার সংরক্ষিত হয়েছে।"
          : "Family voice reminder saved!"
      );
    } finally {
      setBusy(false);
    }
  }

  function playReminderAudio(id: string, url: string) {
    audioElRef.current?.pause();
    if (playingReminderId === id) {
      setPlayingReminderId(null);
      return;
    }
    const audio = new Audio(url);
    audioElRef.current = audio;
    setPlayingReminderId(id);
    audio.onended = () => setPlayingReminderId(null);
    audio.onerror = () => setPlayingReminderId(null);
    void audio.play().catch(() => setPlayingReminderId(null));
  }

  // Live MedEx Bangladesh lookup when Medicine Knowledge Card opens
  const [medexDetail, setMedexDetail] = useState<{
    brandName: string;
    genericName: string | null;
    strength: string | null;
    dosageForm: string | null;
    manufacturer: string | null;
    unitPriceText: string | null;
    indications: string | null;
    dosageGuide: string | null;
    sideEffects: string | null;
    precautions: string | null;
    storageConditions: string | null;
    sourceUrl: string;
    sourceName: string;
  } | null>(null);
  const [medexLoading, setMedexLoading] = useState(false);

  useEffect(() => {
    if (!inspectedSchedule) {
      return;
    }
    let active = true;
    const q = inspectedSchedule.label || inspectedSchedule.genericName;
    const timer = setTimeout(() => {
      if (!active || !q) return;
      setMedexDetail(null);
      setMedexLoading(true);
      void fetch(`/api/medicines/lookup?q=${encodeURIComponent(q)}&detail=1`)
        .then((r) => r.json())
        .then((data: { detail?: typeof medexDetail }) => {
          if (active) setMedexDetail(data.detail ?? null);
        })
        .catch(() => {
          if (active) setMedexDetail(null);
        })
        .finally(() => {
          if (active) setMedexLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [inspectedSchedule]);

  const refInfo = inspectedSchedule
    ? lookupMedicineReference(
        inspectedSchedule.label,
        inspectedSchedule.genericName
      )
    : null;

  const browserNotifPerm =
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported";

  return (
    <div className="space-y-6" data-testid="my-medicines-panel">
      {feedback && (
        <div
          role="status"
          className="rounded-[16px] bg-[#EDF9F1] border border-[#BFE6CE] px-4 py-2.5 text-sm font-bold text-[#116638]"
        >
          {feedback}
        </div>
      )}

      {/* 1. Confirmed Active Medicines & Course Trackers */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold text-[#191919]">
              {isBn ? "আমার নিশ্চিত ওষুধসমূহ" : "My confirmed medicines"}
            </h2>
            <p className="text-xs sm:text-sm text-[#666666]">
              {isBn
                ? "প্রতিটি ওষুধের কোর্স, বিস্তারিত তথ্য এবং বাংলায় শোনার সুবিধা।"
                : "View active courses, confirmed schedules, and medicine knowledge cards."}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddManual}
            className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{isBn ? "নতুন ওষুধ" : "Add medicine"}</span>
          </button>
        </div>

        {hub.courses.length === 0 ? (
          <div className="bg-white rounded-[22px] border border-[#EAEAEA] p-6 text-center text-sm text-[#666666]">
            {isBn
              ? "এখনো কোনো ওষুধ যুক্ত করা হয়নি।"
              : "No active medicines yet. Scan a prescription or add one manually."}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {hub.courses.map((course) => {
              const sched = hub.schedules.find(
                (s) => s.id === course.primaryScheduleId
              );
              return (
                <div key={course.courseKey} className="space-y-2">
                  <MedicineCourseStrip
                    course={course}
                    lang={lang}
                    timezone={hub.timezone}
                    onViewDetails={sched ? () => onSelectSchedule(sched) : undefined}
                    onViewPrescription={onViewPrescription}
                  />
                  {sched && (
                    <div className="flex flex-wrap gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => openInventoryModal(undefined, sched)}
                        className="min-h-9 px-3 rounded-full bg-[#FFF3E8] border border-[#F3D3B8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Package className="h-3.5 w-3.5" />
                        <span>{isBn ? "মজুদ যুক্ত করুন" : "Track stock"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          speakWarmFemaleVoice(
                            isBn
                              ? `${sched.label}, ${sched.dosage}। ${sched.instructions || "ডাক্তারের নিয়ম অনুযায়ী খাবেন।"}`
                              : `${sched.label}, ${sched.dosage}. ${sched.instructions || ""}`,
                            { lang }
                          )
                        }
                        className="min-h-9 px-3 rounded-full bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-[#FF5900]" />
                        <span>{isBn ? "বাংলায় শুনুন" : "Listen"}</span>
                      </button>
                      {hub.viewerRole === "guardian" && (
                        <button
                          type="button"
                          onClick={() => onArchiveSchedule(sched.id)}
                          className="min-h-9 px-3 rounded-full bg-white border border-[#EAEAEA] text-xs font-semibold text-[#666666] hover:text-[#C62828] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{isBn ? "আর্কাইভ" : "Archive"}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Smart Medicine Inventory + Bazar Refill Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section
          data-testid="smart-inventory-section"
          className="lg:col-span-7 bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 shadow-[0_4px_18px_rgba(25,25,25,0.03)] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg sm:text-xl font-semibold text-[#191919] flex items-center gap-2">
                <Package className="h-5 w-5 text-[#FF5900]" />
                <span>{isBn ? "স্মার্ট ওষুধের মজুদ" : "Smart Medicine Inventory"}</span>
              </h3>
              <p className="text-xs text-[#666666]">
                {isBn
                  ? "প্রতিবার ওষুধ খাওয়া রেকর্ড করলে সামঞ্জস্যপূর্ণ এককে মজুদ আপডেট হয়।"
                  : "Updates automatically on confirmed doses when stock quantity & unit match."}
              </p>
            </div>
            <button
              type="button"
              data-testid="add-inventory-btn"
              onClick={() => openInventoryModal()}
              className="min-h-10 px-3.5 rounded-full bg-[#FFF3E8] border border-[#F3D3B8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isBn ? "মজুদ যোগ করুন" : "Add stock"}</span>
            </button>
          </div>

          {hub.inventory.length === 0 ? (
            <p className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 text-sm text-[#666666]">
              {isBn
                ? "এখনো কোনো ওষুধের মজুদ যোগ করা হয়নি। ওষুধ কমে আসার রিমাইন্ডার পেতে মজুদ যোগ করুন।"
                : "No inventory tracked yet. Add available tablets or bottles to get low-stock reminders and one-tap Bazar refills."}
            </p>
          ) : (
            <div className="space-y-3">
              {hub.inventory.map((item) => {
                const maxBar = Math.max(
                  item.packageSize || 30,
                  item.availableQuantity ?? 0,
                  item.lowStockThreshold * 3
                );
                const pct =
                  item.availableQuantity !== null && maxBar > 0
                    ? Math.min(100, Math.round((item.availableQuantity / maxBar) * 100))
                    : 0;

                return (
                  <div
                    key={item.id}
                    className={`rounded-[20px] border p-4 space-y-2.5 ${
                      item.isLowStock
                        ? "bg-[#FFF8F0] border-[#F3C8A4]"
                        : "bg-[#FAFAFA] border-[#EAEAEA]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div>
                        <p className="text-base font-bold text-[#191919]">
                          {item.medicineName}{" "}
                          {item.strengthLabel && (
                            <span className="text-xs font-semibold text-[#C84400]">
                              · {item.strengthLabel}
                            </span>
                          )}
                        </p>
                        <p className="text-xs sm:text-sm font-semibold text-[#444444] mt-0.5">
                          {item.availableQuantity === null
                            ? isBn
                              ? "পরিমাণ অজানা"
                              : "Quantity unknown"
                            : isBn
                              ? `${item.availableQuantity} ${item.quantityUnit} হাতে আছে`
                              : `${item.availableQuantity} ${item.quantityUnit} available`}
                          {item.estimatedDaysRemaining !== null && (
                            <span className="text-[#666666]">
                              {" "}
                              ·{" "}
                              {isBn
                                ? `প্রায় ${item.estimatedDaysRemaining} দিনের মজুদ`
                                : `Approximately ${item.estimatedDaysRemaining} days of supply`}
                            </span>
                          )}
                        </p>
                      </div>

                      {item.isLowStock && (
                        <span className="rounded-full bg-[#FF5900] text-white px-2.5 py-0.5 text-[11px] font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          <span>{isBn ? "ওষুধ কমে আসছে" : "Running low"}</span>
                        </span>
                      )}
                    </div>

                    {item.availableQuantity !== null && (
                      <div className="h-2.5 rounded-full bg-[#EAEAEA] overflow-hidden">
                        <div
                          className={`${styles.stockBarFill} h-full rounded-full ${
                            item.isLowStock ? "bg-[#FF5900]" : "bg-[#2E7D52]"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#666666]">
                      {item.expiryDate && (
                        <span className={item.isExpiringSoon ? "font-bold text-[#C62828]" : ""}>
                          {isBn ? "মেয়াদ:" : "Expiry:"} {item.expiryDate}
                        </span>
                      )}
                      {item.batchNumber && (
                        <span>
                          {isBn ? "ব্যাচ:" : "Batch:"} {item.batchNumber}
                        </span>
                      )}
                      {item.pharmacyName && <span>{item.pharmacyName}</span>}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        data-testid={`add-to-bazar-${item.id}`}
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await onRequestRefill({
                              inventoryId: item.id,
                              medicineName: item.medicineName,
                              strengthLabel: item.strengthLabel,
                              dosageForm: item.dosageForm,
                              requestedQuantity: item.packageSize || 10,
                              quantityUnit: item.quantityUnit,
                              notifyFamily: true,
                            });
                            setFeedback(
                              isBn
                                ? `${item.medicineName} বাজারের তালিকায় যোগ হয়েছে এবং পরিবারকে জানানো হয়েছে।`
                                : `Added ${item.medicineName} to Bazar and notified family.`
                            );
                          } catch (err) {
                            setFeedback(
                              err instanceof Error ? err.message : "Could not add to Bazar."
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="kivo-primary-cta min-h-10 px-3.5 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShoppingBasket className="h-3.5 w-3.5" />
                        <span>{isBn ? "বাজারে যোগ করুন" : "Add to Bazar"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openInventoryModal(item)}
                        className="min-h-10 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
                      >
                        {isBn ? "মজুদ আপডেট" : "Update stock"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Bazar Refill Coordination Queue */}
        <section
          data-testid="bazar-refills-section"
          className="lg:col-span-5 bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 shadow-[0_4px_18px_rgba(25,25,25,0.03)] space-y-3.5"
        >
          <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
            <ShoppingBasket className="h-5 w-5 text-[#FF5900]" />
            <span>{isBn ? "বাজার রিফিল অনুরোধ" : "Bazar Medicine Refills"}</span>
          </h3>

          {hub.refillRequests.length === 0 ? (
            <p className="text-sm text-[#666666]">
              {isBn
                ? "কোনো চলমান ওষুধ কেনার অনুরোধ নেই।"
                : "No open medicine refill requests in Bazar."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {hub.refillRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-3.5 space-y-2 text-xs sm:text-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#191919]">
                        {req.medicineName}{" "}
                        {req.strengthLabel ? `(${req.strengthLabel})` : ""}
                      </p>
                      <p className="text-xs text-[#666666]">
                        {req.requestedQuantity} {req.quantityUnit} ·{" "}
                        {req.status === "requested"
                          ? isBn
                            ? "বাজারে যুক্ত"
                            : "In Bazar list"
                          : req.status === "purchased"
                            ? isBn
                              ? "কেনা হয়েছে — পরিমাণ নিশ্চিত করুন"
                              : "Purchased — confirm stock qty"
                            : req.status === "confirmed_stocked"
                              ? isBn
                                ? "মজুদে যুক্ত হয়েছে"
                                : "Added to stock"
                              : isBn
                                ? "বাতিল"
                                : "Cancelled"}
                      </p>
                    </div>
                  </div>

                  {req.status === "requested" && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateRefill(req.id, "mark_purchased", req.requestedQuantity)
                        }
                        className="min-h-9 px-3 rounded-[10px] bg-[#191919] text-white text-xs font-bold cursor-pointer"
                      >
                        {isBn ? "কেনা হয়েছে" : "Mark purchased"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onUpdateRefill(req.id, "cancel")}
                        className="min-h-9 px-3 rounded-[10px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#666666] cursor-pointer"
                      >
                        {isBn ? "বাতিল" : "Cancel"}
                      </button>
                    </div>
                  )}

                  {req.status === "purchased" && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmRefillModal({
                          id: req.id,
                          name: req.medicineName,
                          qty: String(req.purchasedQuantity ?? req.requestedQuantity),
                          unit: req.quantityUnit,
                        })
                      }
                      className="kivo-primary-cta min-h-9 px-3.5 rounded-[10px] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>
                        {isBn
                          ? "পরিমাণ নিশ্চিত করে মজুদে যোগ করুন"
                          : "Confirm quantity & stock"}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 3. Personalized Family Voice Reminders (Apon Kontho) */}
      <section
        data-testid="family-voice-reminders-section"
        className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 shadow-[0_4px_18px_rgba(25,25,25,0.03)] space-y-4"
      >
        <div>
          <h3 className="text-lg sm:text-xl font-semibold text-[#191919] flex items-center gap-2">
            <Mic className="h-5 w-5 text-[#FF5900]" />
            <span>
              {isBn
                ? "আপন কণ্ঠ — পরিবারের ভয়েস রিমাইন্ডার"
                : "Personalized Family Voice Reminders"}
            </span>
          </h3>
          <p className="text-xs sm:text-sm text-[#666666] mt-0.5">
            {isBn
              ? "সন্তান বা পরিবারের সদস্যদের নিজের কণ্ঠে ওষুধ খাওয়ার আন্তরিক বার্তা রেকর্ড করে রাখুন।"
              : "Record a short warm voice message attached to any confirmed medicine. Playback never auto-marks a dose taken."}
          </p>
        </div>

        <div className="rounded-[20px] bg-[#FFF8F2] border border-[#F3D8C0] p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={voiceSchedId}
              onChange={(e) => setVoiceSchedId(e.target.value)}
              className="min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm font-semibold"
            >
              <option value="">
                {isBn ? "যেকোনো ওষুধের জন্য সাধারণ বার্তা" : "General medicine reminder"}
              </option>
              {hub.schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({formatTimeInTimezone(s.reminderTime, hub.timezone, lang)})
                </option>
              ))}
            </select>

            <input
              value={voiceScript}
              onChange={(e) => setVoiceScript(e.target.value)}
              placeholder={
                isBn
                  ? "যেমন: বাবা, তোমার ওষুধের সময় হয়েছে।"
                  : "Optional transcript note..."
              }
              className="min-h-11 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void toggleRecordVoice()}
              className={`min-h-12 px-5 rounded-full font-bold text-sm inline-flex items-center gap-2 cursor-pointer ${
                recording
                  ? "bg-[#C62828] text-white"
                  : "kivo-primary-cta"
              }`}
            >
              {recording ? (
                <>
                  <Square className="h-4 w-4 fill-current" />
                  <span>{isBn ? "রেকর্ডিং থামান" : "Stop recording"}</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  <span>
                    {recordedAudio
                      ? isBn
                        ? "আবার রেকর্ড করুন"
                        : "Retake recording"
                      : isBn
                        ? "কণ্ঠ রেকর্ড করুন"
                        : "Record voice reminder"}
                  </span>
                </>
              )}
            </button>

            {recording && (
              <div className="flex items-center gap-1 h-7" aria-label="Recording live waveform">
                {[12, 22, 16, 26, 18, 24, 14].map((h, i) => (
                  <span
                    key={i}
                    className={styles.waveBar}
                    style={{ height: `${h}px`, animationDelay: `${i * 110}ms` }}
                  />
                ))}
              </div>
            )}

            {recordedAudio && !recording && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveVoiceReminder()}
                className="min-h-12 px-5 rounded-full bg-[#191919] text-white font-bold text-sm cursor-pointer"
              >
                {isBn ? "রিমাইন্ডার সংরক্ষণ করুন" : "Save voice reminder"}
              </button>
            )}
          </div>

          {recordedAudio && (
            <audio controls src={recordedAudio} className="w-full h-10" />
          )}
        </div>

        {hub.voiceReminders.length > 0 && (
          <ul className="space-y-2">
            {hub.voiceReminders.map((vr) => (
              <li
                key={vr.id}
                className="rounded-[16px] bg-[#FAFAFA] border border-[#EAEAEA] p-3.5 flex flex-wrap items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#191919]">
                    {vr.medicineLabel} · {vr.recordedByName}
                  </p>
                  {vr.scriptBn && (
                    <p className="text-xs text-[#666666] mt-0.5">“{vr.scriptBn}”</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => playReminderAudio(vr.id, vr.audioDataUrl)}
                    className="min-h-10 px-3.5 rounded-full bg-[#FFF3E8] text-[#C84400] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {playingReminderId === vr.id ? (
                      <Square className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    <span>
                      {playingReminderId === vr.id
                        ? isBn
                          ? "থামান"
                          : "Stop"
                        : isBn
                          ? "শুনুন"
                          : "Play"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onPatchVoiceReminder(vr.id, { enabled: !vr.enabled })
                    }
                    className={`min-h-10 px-3 rounded-full border text-xs font-bold cursor-pointer ${
                      vr.enabled
                        ? "bg-[#EDF9F1] border-[#BFE6CE] text-[#116638]"
                        : "bg-white border-[#EAEAEA] text-[#666666]"
                    }`}
                  >
                    {vr.enabled ? (isBn ? "চালু" : "On") : (isBn ? "বন্ধ" : "Off")}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete voice reminder"
                    onClick={() =>
                      void onPatchVoiceReminder(vr.id, { remove: true })
                    }
                    className="min-h-10 w-10 rounded-full bg-white border border-[#EAEAEA] text-[#777777] hover:text-[#C62828] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Notification Engine Status, Discreet Lock Screen & Pharmacy Hotlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section
          data-testid="med-notifications-section"
          className="lg:col-span-7 bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base sm:text-lg font-semibold text-[#191919] flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "ওষুধের নোটিফিকেশন ও গোপনীয়তা" : "Medicine Reminder Settings"}</span>
            </h3>
            <button
              type="button"
              data-testid="send-test-med-notif-btn"
              onClick={async () => {
                await onSendTestNotif();
                setFeedback(
                  isBn
                    ? "পরীক্ষামূলক রিমাইন্ডার পাঠানো হয়েছে।"
                    : "Safe test medicine reminder dispatched to your inbox."
                );
              }}
              className="min-h-9 px-3 rounded-full bg-[#FFF3E8] border border-[#F3D3B8] text-xs font-bold text-[#C84400] cursor-pointer"
            >
              {isBn ? "পরীক্ষামূলক রিমাইন্ডার" : "Send test reminder"}
            </button>
          </div>

          <p className="text-xs text-[#666666]">
            {isBn
              ? `ব্রাউজার নোটিফিকেশন অবস্থা: ${browserNotifPerm}। মোবাইল ওএস বা ব্যাটারি সেভিংয়ের কারণে ব্যাকগ্রাউন্ড ডেলিভারি শতভাগ নিশ্চিত নাও হতে পারে।`
              : `Browser permission status: ${browserNotifPerm}. Mobile OS power limits can delay background push notifications.`}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {(
              [
                {
                  key: "discreetLockScreen",
                  en: "Discreet lock screen (hide medicine names)",
                  bn: "লক-স্ক্রিনে ওষুধের নাম গোপন রাখুন",
                },
                {
                  key: "remindDue",
                  en: "Due medicine reminders",
                  bn: "ওষুধের সময়ের রিমাইন্ডার",
                },
                {
                  key: "remindLowStock",
                  en: "Low-stock reminders",
                  bn: "ওষুধ কমে আসার সতর্কতা",
                },
                {
                  key: "remindAppointments",
                  en: "Follow-up appointment alerts",
                  bn: "ডাক্তারের অ্যাপয়েন্টমেন্ট রিমাইন্ডার",
                },
              ] as const
            ).map((opt) => (
              <label
                key={opt.key}
                className="flex items-center justify-between gap-2 rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] px-3 py-2.5 cursor-pointer"
              >
                <span className="font-semibold text-[#191919]">
                  {isBn ? opt.bn : opt.en}
                </span>
                <input
                  type="checkbox"
                  checked={hub.notificationSettings[opt.key]}
                  onChange={(e) =>
                    void onSaveNotifSettings({ [opt.key]: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#FF5900]"
                />
              </label>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 space-y-3">
          <h3 className="text-base sm:text-lg font-semibold text-[#191919]">
            {isBn ? "বাংলাদেশ ফার্মেসি হটলাইন" : "Bangladesh Pharmacy Hotlines"}
          </h3>
          <div className="space-y-2.5">
            <a
              href="tel:09610016778"
              className="kivo-primary-cta min-h-12 rounded-[14px] px-4 flex items-center justify-center gap-2 font-bold text-sm"
            >
              <Phone className="h-4 w-4" />
              <span>Arogga · 09610-016778</span>
            </a>
            <a
              href="tel:01886886041"
              className="min-h-12 rounded-[14px] bg-[#191919] text-white px-4 flex items-center justify-center gap-2 font-bold text-sm"
            >
              <Phone className="h-4 w-4" />
              <span>Lazz Pharma · 01886-886041</span>
            </a>
          </div>
        </section>
      </div>

      {/* Dedicated Medicine Knowledge Card Modal */}
      <Modal
        open={inspectedSchedule !== null}
        onClose={() => onSelectSchedule(null)}
        title={inspectedSchedule?.label || ""}
      >
        {inspectedSchedule && (
          <div className="space-y-4">
            {/* Personal Confirmed Prescription Instructions (STRICTLY SEPARATED) */}
            <div className="rounded-[18px] bg-[#FFF8F2] border border-[#F3D8C0] p-4 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C84400]">
                {isBn
                  ? "আপনার নিশ্চিত প্রেসক্রিপশন নির্দেশনা"
                  : "Your confirmed personal prescription instructions"}
              </p>
              <p className="text-sm font-bold text-[#191919]">
                {inspectedSchedule.dosage} ·{" "}
                {formatTimeInTimezone(
                  inspectedSchedule.reminderTime,
                  hub.timezone,
                  lang
                )}
              </p>
              <p className="text-xs sm:text-sm text-[#555555]">
                {inspectedSchedule.foodInstruction ||
                  inspectedSchedule.instructions ||
                  (isBn ? "কোনো অতিরিক্ত নির্দেশনা লেখা নেই।" : "No additional food notes saved.")}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    speakWarmFemaleVoice(
                      isBn
                        ? `${inspectedSchedule.label}, ${inspectedSchedule.dosage}। ${inspectedSchedule.instructions || ""}`
                        : `${inspectedSchedule.label}, ${inspectedSchedule.dosage}. ${inspectedSchedule.instructions || ""}`,
                      { lang }
                    )
                  }
                  className="kivo-primary-cta min-h-10 px-3.5 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>{isBn ? "বাংলায় শুনুন" : "Listen in Bangla"}</span>
                </button>
                {inspectedSchedule.prescriptionId && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = inspectedSchedule.prescriptionId!;
                      onSelectSchedule(null);
                      onViewPrescription(id);
                    }}
                    className="min-h-10 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#FF5900]" />
                    <span>{isBn ? "প্রেসক্রিপশন দেখুন" : "View prescription"}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Live MedEx Bangladesh Reference Information (strictly separated from personal instructions) */}
            {medexLoading && (
              <div className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 text-xs text-[#666666] flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#FF5900]" />
                <span>
                  {isBn
                    ? "MedEx বাংলাদেশ (medex.com.bd) থেকে ওষুধের তথ্য আনা হচ্ছে..."
                    : "Fetching Bangladesh medicine info from MedEx (medex.com.bd)..."}
                </span>
              </div>
            )}

            {!medexLoading && medexDetail ? (
              <div
                data-testid="medex-knowledge-card"
                className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 space-y-3 text-xs sm:text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#FF5900]" />
                    <p className="font-bold text-[#191919]">
                      {isBn ? "MedEx বাংলাদেশ রেফারেন্স" : "MedEx Bangladesh Reference"} —{" "}
                      {medexDetail.genericName || medexDetail.brandName}
                    </p>
                  </div>
                  {medexDetail.unitPriceText && (
                    <span className="rounded-full bg-[#FFF4EB] border border-[#F3D8C0] px-2.5 py-0.5 text-[11px] font-bold text-[#B83E00]">
                      {medexDetail.unitPriceText}
                    </span>
                  )}
                </div>

                {(medexDetail.manufacturer || medexDetail.strength) && (
                  <p className="text-xs text-[#555555]">
                    {[
                      medexDetail.dosageForm,
                      medexDetail.strength,
                      medexDetail.manufacturer,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}

                {medexDetail.indications && (
                  <div>
                    <p className="font-bold text-[#191919]">
                      {isBn ? "সাধারণ ব্যবহার (Indications)" : "Indications"}
                    </p>
                    <p className="text-[#555555] mt-0.5 leading-relaxed">
                      {medexDetail.indications}
                    </p>
                  </div>
                )}

                {medexDetail.sideEffects && (
                  <div>
                    <p className="font-bold text-[#191919]">
                      {isBn ? "সম্ভাব্য পার্শ্বপ্রতিক্রিয়া" : "Side effects"}
                    </p>
                    <p className="text-[#555555] mt-0.5 leading-relaxed">
                      {medexDetail.sideEffects}
                    </p>
                  </div>
                )}

                {medexDetail.precautions && (
                  <div>
                    <p className="font-bold text-[#191919]">
                      {isBn ? "সতর্কতা ও নির্দেশনা" : "Precautions & warnings"}
                    </p>
                    <p className="text-[#555555] mt-0.5 leading-relaxed">
                      {medexDetail.precautions}
                    </p>
                  </div>
                )}

                {medexDetail.storageConditions && (
                  <div>
                    <p className="font-bold text-[#191919]">
                      {isBn ? "সংরক্ষণ নির্দেশনা" : "Storage"}
                    </p>
                    <p className="text-[#555555] mt-0.5">
                      {medexDetail.storageConditions}
                    </p>
                  </div>
                )}

                <div className="pt-2 border-t border-[#EAEAEA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#666666]">
                  <span>{medexDetail.sourceName}</span>
                  <a
                    href={medexDetail.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-[#C84400] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{isBn ? "MedEx-এ সম্পূর্ণ দেখুন" : "View full page on MedEx"}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ) : !medexLoading && refInfo ? (
              <div className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 space-y-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[#FF5900]" />
                  <p className="font-bold text-[#191919]">
                    {isBn ? "সাধারণ ওষুধের তথ্য (রেফারেন্স)" : "General Medicine Reference"} —{" "}
                    {refInfo.genericName}
                  </p>
                </div>
                <div>
                  <p className="font-bold text-[#191919]">
                    {isBn ? "সাধারণ ব্যবহার" : "General approved uses"}
                  </p>
                  <p className="text-[#555555] mt-0.5">
                    {isBn ? refInfo.generalUsesBn : refInfo.generalUsesEn}
                  </p>
                </div>
                <div>
                  <p className="font-bold text-[#191919]">
                    {isBn ? "সংরক্ষণ নির্দেশনা" : "Storage guidance"}
                  </p>
                  <p className="text-[#555555] mt-0.5">
                    {isBn ? refInfo.storageGuidanceBn : refInfo.storageGuidanceEn}
                  </p>
                </div>
                <div>
                  <p className="font-bold text-[#191919]">
                    {isBn ? "সাধারণ পার্শ্বপ্রতিক্রিয়া" : "Common side effects"}
                  </p>
                  <ul className="list-disc pl-5 text-[#555555] mt-0.5">
                    {(isBn ? refInfo.commonSideEffectsBn : refInfo.commonSideEffectsEn).map(
                      (item) => (
                        <li key={item}>{item}</li>
                      )
                    )}
                  </ul>
                </div>
                <div>
                  <p className="font-bold text-[#191919]">
                    {isBn ? "ফার্মাসিস্টকে জিজ্ঞেস করার প্রশ্ন" : "Questions to ask a pharmacist"}
                  </p>
                  <ul className="list-disc pl-5 text-[#555555] mt-0.5">
                    {(isBn ? refInfo.pharmacistQuestionsBn : refInfo.pharmacistQuestionsEn).map(
                      (q) => (
                        <li key={q}>{q}</li>
                      )
                    )}
                  </ul>
                </div>
                <p className="text-[11px] text-[#777777] pt-2 border-t border-[#EAEAEA]">
                  {refInfo.sourceName} · {isBn ? "হালনাগাদ" : "Updated"}: {refInfo.lastUpdated}
                </p>
              </div>
            ) : (
              <div className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-4 text-xs sm:text-sm text-[#555555] flex items-start gap-2">
                <Info className="h-4 w-4 text-[#FF5900] shrink-0 mt-0.5" />
                <span>
                  {isBn
                    ? "এই ওষুধের জন্য যাচাইকৃত সাধারণ রেফারেন্স তথ্য এখনো আমাদের ডেটাবেজে নেই। কেবল আপনার নিশ্চিত প্রেসক্রিপশন নির্দেশনা দেখানো হচ্ছে — বিস্তারিত জানতে ফার্মাসিস্ট বা ডাক্তারের পরামর্শ নিন।"
                    : "Verified general reference information is not available in Shongi's local catalog for this medicine. Only your confirmed personal prescription instructions are displayed — ask your pharmacist or doctor for full drug details."}
                </span>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Inventory Add / Update Modal */}
      <Modal
        open={invModalOpen}
        onClose={() => setInvModalOpen(false)}
        title={isBn ? "ওষুধের মজুদ সংরক্ষণ" : "Save Medicine Inventory"}
      >
        <form onSubmit={(e) => void handleSaveInvSubmit(e)} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs font-bold">{isBn ? "ওষুধের নাম" : "Medicine name"}</span>
              <input
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="e.g. Napa Extra"
                className="w-full min-h-11 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-3"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold">{isBn ? "মাত্রা" : "Strength"}</span>
              <input
                value={invStrength}
                onChange={(e) => setInvStrength(e.target.value)}
                placeholder="e.g. 500 mg"
                className="w-full min-h-11 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-3"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={invUnknownQty}
              onChange={(e) => setInvUnknownQty(e.target.checked)}
              className="h-4 w-4 accent-[#FF5900]"
            />
            <span>{isBn ? "সঠিক পরিমাণ জানা নেই" : "Quantity currently unknown"}</span>
          </label>

          {!invUnknownQty && (
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-xs font-bold">{isBn ? "পরিমাণ" : "Available"}</span>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={invQty}
                  onChange={(e) => setInvQty(e.target.value)}
                  className="w-full min-h-11 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-3"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-bold">{isBn ? "একক" : "Unit"}</span>
                <select
                  value={invUnit}
                  onChange={(e) => setInvUnit(e.target.value as MedicineQuantityUnit)}
                  className="w-full min-h-11 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-2"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-bold">{isBn ? "সতর্কতা সীমা" : "Low alert"}</span>
                <input
                  type="number"
                  min="0"
                  value={invThreshold}
                  onChange={(e) => setInvThreshold(e.target.value)}
                  className="w-full min-h-11 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-3"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs font-bold">{isBn ? "মেয়াদোত্তীর্ণের তারিখ" : "Expiry date"}</span>
              <input
                type="date"
                value={invExpiry}
                onChange={(e) => setInvExpiry(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-3"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold">{isBn ? "আপডেটের কারণ" : "Reason"}</span>
              <select
                value={invReason}
                onChange={(e) =>
                  setInvReason(
                    e.target.value as "initial" | "purchase" | "manual_correction" | "lost_damaged"
                  )
                }
                className="w-full min-h-11 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-2.5"
              >
                <option value="initial">{isBn ? "প্রাথমিক মজুদ" : "Initial stock"}</option>
                <option value="purchase">{isBn ? "নতুন কেনা হয়েছে" : "New purchase"}</option>
                <option value="manual_correction">{isBn ? "সংশোধন" : "Manual correction"}</option>
                <option value="lost_damaged">{isBn ? "হারানো বা নষ্ট" : "Lost / damaged"}</option>
              </select>
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="kivo-primary-cta w-full min-h-12 rounded-[14px] font-bold cursor-pointer"
          >
            {isBn ? "মজুদ সংরক্ষণ করুন" : "Save Inventory"}
          </button>
        </form>
      </Modal>

      {/* Confirm Purchased Quantity Before Adding to Stock */}
      <Modal
        open={confirmRefillModal !== null}
        onClose={() => setConfirmRefillModal(null)}
        title={isBn ? "কেনা পরিমাণ নিশ্চিত করুন" : "Confirm Purchased Quantity"}
      >
        {confirmRefillModal && (
          <div className="space-y-4">
            <p className="text-sm text-[#555555]">
              {isBn
                ? `${confirmRefillModal.name}-এর ঠিক কতটি কেনা হয়েছে তা নিশ্চিত করুন — এরপর মজুদে যোগ হবে।`
                : `Confirm the actual purchased quantity of ${confirmRefillModal.name} before updating inventory.`}
            </p>
            <input
              type="number"
              min="1"
              value={confirmRefillModal.qty}
              onChange={(e) =>
                setConfirmRefillModal({ ...confirmRefillModal, qty: e.target.value })
              }
              className="w-full min-h-12 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-4 text-base font-bold"
            />
            <button
              type="button"
              onClick={async () => {
                const qty = Math.max(1, Number(confirmRefillModal.qty) || 1);
                await onUpdateRefill(confirmRefillModal.id, "confirm_stocked", qty);
                setConfirmRefillModal(null);
                setFeedback(
                  isBn
                    ? "কেনা ওষুধ সফলভাবে মজুদে যোগ করা হয়েছে।"
                    : "Confirmed purchase added to medicine inventory."
                );
              }}
              className="kivo-primary-cta w-full min-h-12 rounded-[14px] font-bold cursor-pointer"
            >
              {isBn ? "মজুদে যোগ করুন" : "Confirm & Update Inventory"}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
