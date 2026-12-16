"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  FileText,
  Mic,
  Package,
  Play,
  ShoppingBasket,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { speakWarmFemaleVoice } from "@/lib/bangla-voice";
import type { PrescriptionRecord } from "@/lib/domain/medicine-types";
import type { AppLanguage } from "@/lib/domain/types";
import { MedicineCourseStrip } from "./MedicineCourseStrip";
import styles from "./MedicinesModule.module.css";
import { PrescriptionReviewPanel } from "./PrescriptionReviewPanel";
import { useMedicinesHub } from "./useMedicinesHub";

interface CaregiverMedicinesSectionProps {
  parentId: string;
  parentName: string;
  lang: AppLanguage;
}

export function CaregiverMedicinesSection({
  parentId,
  parentName,
  lang,
}: CaregiverMedicinesSectionProps) {
  const isBn = lang === "bn";
  const {
    hub,
    loading,
    updatePrescription,
    confirmPrescription,
    updateRefill,
    createVoiceReminder,
    patchVoiceReminder,
  } = useMedicinesHub(parentId);

  const [reviewRx, setReviewRx] = useState<PrescriptionRecord | null>(null);
  const [busyRefillId, setBusyRefillId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Personalized family voice reminder recorder for this parent
  const [recording, setRecording] = useState(false);
  const [voiceTargetScheduleId, setVoiceTargetScheduleId] = useState("");
  const [voiceScriptBn, setVoiceScriptBn] = useState(
    "মা/বাবা, তোমার ওষুধের সময় হয়েছে। একটু পানি খেয়ে ওষুধটা নিয়ে নাও।"
  );
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  if (loading && !hub) {
    return (
      <div className="rounded-[24px] border border-[#EAEAEA] bg-white p-5 animate-pulse h-32" />
    );
  }
  if (!hub) return null;

  const activeCourses = hub.courses.filter((c) => c.courseStatus === "active");
  const lowStockItems = hub.inventory.filter((i) => i.isLowStock);
  const openRefills = hub.refillRequests.filter(
    (r) => r.status === "requested" || r.status === "purchased"
  );
  const sharedPrescriptions = hub.prescriptions;
  const upcomingFollowUps = hub.followUps.filter(
    (f) => f.status === "confirmed" || f.status === "proposed"
  );

  async function startRecording() {
    setVoiceError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceError(
        isBn
          ? "এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং সমর্থিত নয়।"
          : "Microphone recording is unavailable in this browser."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = async () => {
          if (typeof reader.result === "string") {
            const sched = hub?.schedules.find(
              (s) => s.id === voiceTargetScheduleId
            );
            try {
              await createVoiceReminder({
                scheduleId: voiceTargetScheduleId || null,
                medicineLabel: sched?.label || "",
                scriptBn: voiceScriptBn,
                audioDataUrl: reader.result,
              });
              setFeedback(
                isBn
                  ? `${parentName}-এর জন্য আপনার কণ্ঠের রিমাইন্ডার সংরক্ষিত হয়েছে।`
                  : `Saved your personalized voice reminder for ${parentName}.`
              );
            } catch (err) {
              setVoiceError(
                err instanceof Error
                  ? err.message
                  : "Could not save voice reminder."
              );
            }
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setVoiceError(
        isBn
          ? "মাইক্রোফোনের অনুমতি মেলেনি।"
          : "Microphone permission was not granted."
      );
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }

  async function handleMarkRefillPurchased(refillId: string, qty: number) {
    setBusyRefillId(refillId);
    setFeedback(null);
    try {
      await updateRefill(refillId, "mark_purchased", qty);
      setFeedback(
        isBn
          ? "ওষুধ কেনা হয়েছে হিসেবে চিহ্নিত হয়েছে — অভিভাবক বা পরিবার নিশ্চিত করলে স্টক আপডেট হবে।"
          : "Marked as purchased — stock will update once confirmed."
      );
    } finally {
      setBusyRefillId(null);
    }
  }

  return (
    <section
      className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-5 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
      data-testid={`caregiver-medicines-hub-${parentId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            <span>
              {isBn
                ? `${parentName} · ওষুধ, প্রেসক্রিপশন ও স্টক`
                : `${parentName} · Courses, Prescriptions & Refills`}
            </span>
          </p>
          <p className="text-xs text-[#626262] mt-1">
            {isBn
              ? "অভিভাবকের অনুমোদিত তথ্য। আপনি ডোজ নিশ্চিত করতে পারবেন না, তবে প্রেসক্রিপশন, স্টক ও কণ্ঠের রিমাইন্ডারে সাহায্য করতে পারবেন।"
              : "Authorized family view. You cannot mark doses as taken, but you can coordinate refills, shared prescriptions, and voice reminders."}
          </p>
        </div>
      </div>

      {feedback && (
        <p
          role="status"
          className="rounded-xl bg-[#EDF9F1] border border-[#BFE6CE] px-3.5 py-2.5 text-xs font-bold text-[#116638]"
        >
          {feedback}
        </p>
      )}

      {/* Active Courses */}
      {activeCourses.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#626262]">
            {isBn ? "চলমান ওষুধের কোর্স" : "Active Medicine Courses"}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeCourses.slice(0, 4).map((course) => (
              <MedicineCourseStrip
                key={course.courseKey}
                course={course}
                lang={lang}
                timezone={hub.timezone}
              />
            ))}
          </div>
        </div>
      )}

      {/* Low Stock & Bazar Refill Requests */}
      {(lowStockItems.length > 0 || openRefills.length > 0) && (
        <div className="rounded-[20px] bg-[#FFF8F2] border border-[#F3D8C0] p-4 space-y-3">
          <h4 className="text-sm font-bold text-[#191919] flex items-center gap-2">
            <ShoppingBasket className="h-4 w-4 text-[#FF5900]" />
            <span>
              {isBn
                ? "স্টক সতর্কতা ও বাজার রিফিল"
                : "Low Stock & Bazar Medicine Refills"}
            </span>
          </h4>

          {lowStockItems.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {lowStockItems.map((item) => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#E6CE9A] px-3 py-1 text-xs font-bold text-[#7A4F01]"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>
                    {item.medicineName}: {item.availableQuantity ?? "?"}{" "}
                    {item.quantityUnit}
                    {item.estimatedDaysRemaining !== null
                      ? isBn
                        ? ` (~${item.estimatedDaysRemaining} দিন)`
                        : ` (~${item.estimatedDaysRemaining}d)`
                      : ""}
                  </span>
                </span>
              ))}
            </div>
          )}

          {openRefills.map((refill) => (
            <div
              key={refill.id}
              data-testid={`caregiver-refill-${refill.id}`}
              className="rounded-[16px] bg-white border border-[#EAEAEA] p-3 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <p className="font-bold text-sm text-[#191919]">
                  {refill.medicineName}{" "}
                  {refill.strengthLabel ? `(${refill.strengthLabel})` : ""}
                </p>
                <p className="text-xs text-[#626262]">
                  {refill.requestedQuantity} {refill.quantityUnit} ·{" "}
                  {refill.status === "requested"
                    ? isBn
                      ? "কেনা প্রয়োজন"
                      : "Needed in Bazar"
                    : isBn
                      ? "কেনা হয়েছে (স্টক নিশ্চিতকরণের অপেক্ষায়)"
                      : "Purchased (awaiting stock confirmation)"}
                </p>
              </div>
              {refill.status === "requested" ? (
                <button
                  type="button"
                  data-testid={`caregiver-mark-purchased-${refill.id}`}
                  disabled={busyRefillId === refill.id}
                  onClick={() =>
                    void handleMarkRefillPurchased(
                      refill.id,
                      refill.requestedQuantity
                    )
                  }
                  className="kivo-primary-cta min-h-10 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    {isBn ? "কেনা হয়েছে" : "Mark Purchased"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid={`caregiver-confirm-stocked-${refill.id}`}
                  disabled={busyRefillId === refill.id}
                  onClick={() =>
                    void updateRefill(
                      refill.id,
                      "confirm_stocked",
                      refill.purchasedQuantity ?? refill.requestedQuantity
                    )
                  }
                  className="min-h-10 px-4 rounded-[12px] bg-[#EDF9F1] border border-[#BFE6CE] text-[#116638] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Package className="h-3.5 w-3.5" />
                  <span>
                    {isBn ? "স্টকে যোগ নিশ্চিত করুন" : "Confirm Stock Added"}
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Shared Prescriptions & Upcoming Follow-ups */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="kivo-stipple rounded-[18px] border border-[#EAEAEA] p-4 space-y-2.5">
          <h4 className="text-sm font-bold text-[#191919] flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#FF5900]" />
            <span>
              {isBn ? "শেয়ার করা প্রেসক্রিপশন" : "Shared Prescriptions"}
            </span>
          </h4>
          {sharedPrescriptions.length === 0 ? (
            <p className="text-xs text-[#626262]">
              {isBn
                ? `${parentName} এখনো কোনো প্রেসক্রিপশন শেয়ার করেননি।`
                : `No prescriptions are currently shared by ${parentName}.`}
            </p>
          ) : (
            <div className="space-y-2">
              {sharedPrescriptions.slice(0, 4).map((rx) => (
                <button
                  key={rx.id}
                  type="button"
                  data-testid={`caregiver-shared-rx-${rx.id}`}
                  onClick={() => setReviewRx(rx)}
                  className="w-full text-left rounded-[14px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] p-3 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-xs sm:text-sm text-[#191919] truncate">
                      {rx.doctorName ||
                        (isBn ? "প্রেসক্রিপশন" : "Prescription")}
                    </p>
                    <p className="text-[11px] text-[#626262]">
                      {rx.prescriptionDate || rx.createdAt.slice(0, 10)} ·{" "}
                      {rx.medicines.length}{" "}
                      {isBn ? "টি ওষুধ" : "medicines"}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                      rx.reviewStatus === "confirmed"
                        ? "bg-[#EDF9F1] text-[#116638]"
                        : "bg-[#FFF6E5] text-[#7A4F01]"
                    }`}
                  >
                    {rx.reviewStatus === "confirmed"
                      ? isBn
                        ? "নিশ্চিত"
                        : "Confirmed"
                      : isBn
                        ? "যাচাই বাকি"
                        : "Needs review"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Personalized Family Voice Reminders for Ma / Baba */}
        <div className="kivo-stipple rounded-[18px] border border-[#EAEAEA] p-4 space-y-2.5">
          <h4 className="text-sm font-bold text-[#191919] flex items-center gap-2">
            <Mic className="h-4 w-4 text-[#FF5900]" />
            <span>
              {isBn
                ? `${parentName}-এর জন্য কণ্ঠের রিমাইন্ডার`
                : `Voice Reminders for ${parentName}`}
            </span>
          </h4>
          <p className="text-xs text-[#626262]">
            {isBn
              ? "আপনার নিজের কণ্ঠে ওষুধের রিমাইন্ডার রেকর্ড করুন — ওষুধের সময় হলে মা/বাবা আপনার কণ্ঠ শুনতে পাবেন।"
              : "Record a gentle voice reminder in your own voice for their confirmed medicines."}
          </p>

          <select
            value={voiceTargetScheduleId}
            onChange={(e) => setVoiceTargetScheduleId(e.target.value)}
            aria-label={isBn ? "ওষুধ নির্বাচন করুন" : "Select medicine"}
            className="w-full min-h-10 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-xs font-semibold text-[#191919]"
          >
            <option value="">
              {isBn
                ? "সব ওষুধের জন্য সাধারণ বার্তা"
                : "General reminder for all medicines"}
            </option>
            {hub.schedules.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} ({s.reminderTime})
              </option>
            ))}
          </select>

          <input
            value={voiceScriptBn}
            onChange={(e) => setVoiceScriptBn(e.target.value)}
            className="w-full min-h-10 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-xs text-[#191919]"
            placeholder={
              isBn
                ? "বার্তা (যেমন: বাবা, ওষুধ খেয়ে নাও)"
                : "Warm Bangla note to read aloud"
            }
          />

          <div className="flex flex-wrap gap-2">
            {!recording ? (
              <button
                type="button"
                onClick={() => void startRecording()}
                className="min-h-10 px-3.5 rounded-[12px] bg-[#191919] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{isBn ? "কণ্ঠ রেকর্ড করুন" : "Record Voice"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="min-h-10 px-3.5 rounded-[12px] bg-[#C62828] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" />
                <span>{isBn ? "সংরক্ষণ করুন" : "Stop & Save"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                speakWarmFemaleVoice(voiceScriptBn, { lang: "bn" })
              }
              className="min-h-10 px-3 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>{isBn ? "প্রিভিউ" : "Preview"}</span>
            </button>
          </div>

          {voiceError && (
            <p className="text-[11px] font-semibold text-[#B42318]">
              {voiceError}
            </p>
          )}

          {hub.voiceReminders.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {hub.voiceReminders.slice(0, 3).map((vr) => (
                <div
                  key={vr.id}
                  className="rounded-[12px] bg-white border border-[#EAEAEA] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#191919] truncate">
                      {vr.recordedByName}
                      {vr.medicineLabel ? ` · ${vr.medicineLabel}` : ""}
                    </p>
                    {vr.scriptBn && (
                      <p className="text-[11px] text-[#626262] truncate">
                        {vr.scriptBn}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {vr.audioDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const audio = new Audio(vr.audioDataUrl);
                          void audio.play().catch(() => {});
                        }}
                        aria-label={isBn ? "শুনুন" : "Play"}
                        className="min-h-8 min-w-8 rounded-lg bg-[#FFF3E8] text-[#C84400] flex items-center justify-center cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void patchVoiceReminder(vr.id, { remove: true })
                      }
                      aria-label={isBn ? "মুছুন" : "Delete"}
                      className="min-h-8 min-w-8 rounded-lg bg-[#F4F4F4] text-[#626262] hover:text-[#C62828] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Follow-ups */}
      {upcomingFollowUps.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1 border-t border-[#EAEAEA]">
          {upcomingFollowUps.slice(0, 3).map((fu) => (
            <span
              key={fu.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F8F8F8] border border-[#EAEAEA] px-3 py-1.5 text-xs font-semibold text-[#191919]"
            >
              <CalendarClock className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>
                {fu.title}
                {fu.scheduledDate ? ` · ${fu.scheduledDate}` : ""}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Shared Prescription Review Modal */}
      <Modal
        open={Boolean(reviewRx)}
        onClose={() => setReviewRx(null)}
        title={
          reviewRx?.doctorName ||
          (isBn ? "প্রেসক্রিপশন পর্যালোচনা" : "Shared Prescription Review")
        }
      >
        {reviewRx && (
          <PrescriptionReviewPanel
            prescription={reviewRx}
            timezone={hub.timezone}
            localDate={hub.localDate}
            lang={lang}
            onUpdateDraft={async (id, patch) => {
              const updated = await updatePrescription(id, patch);
              setReviewRx(updated);
              return updated;
            }}
            onConfirmSelection={async (id, input) => {
              await confirmPrescription(id, input);
              setReviewRx(null);
            }}
            onClose={() => setReviewRx(null)}
          />
        )}
      </Modal>
    </section>
  );
}
