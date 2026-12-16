"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  FileDiff,
  FileText,
  FlaskConical,
  Lock,
  Plus,
  Search,
  Share2,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type {
  MedicinesHubPayload,
  PrescriptionComparisonResult,
  PrescriptionRecord,
} from "@/lib/domain/medicine-types";
import type { AppLanguage } from "@/lib/domain/types";
import { DimensionalPrescriptionStackArt } from "./MedicinesArtwork";
import styles from "./MedicinesModule.module.css";

interface PrescriptionVaultPanelProps {
  hub: MedicinesHubPayload;
  lang: AppLanguage;
  onOpenReview: (rx: PrescriptionRecord) => void;
  onOpenScan: () => void;
  onToggleShare: (rxId: string, nextShared: boolean) => Promise<void>;
  onDeletePrescription: (rxId: string) => Promise<void>;
  onComparePrescription: (rxId: string) => Promise<PrescriptionComparisonResult>;
  onSaveFollowUpOrInv: (payload: Record<string, unknown>) => Promise<void>;
}

export function PrescriptionVaultPanel({
  hub,
  lang,
  onOpenReview,
  onOpenScan,
  onToggleShare,
  onDeletePrescription,
  onComparePrescription,
  onSaveFollowUpOrInv,
}: PrescriptionVaultPanelProps) {
  const isBn = lang === "bn";
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "confirmed" | "needs_review">("all");
  const [comparison, setComparison] =
    useState<PrescriptionComparisonResult | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Quick manual investigation / follow-up form
  const [newInvName, setNewInvName] = useState("");
  const [newFuTitle, setNewFuTitle] = useState("");
  const [newFuDate, setNewFuDate] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hub.prescriptions.filter((rx) => {
      if (filter === "confirmed" && rx.reviewStatus !== "confirmed") return false;
      if (
        filter === "needs_review" &&
        rx.reviewStatus !== "needs_review" &&
        rx.reviewStatus !== "draft" &&
        rx.reviewStatus !== "partially_confirmed"
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        rx.doctorName,
        rx.hospitalName,
        rx.prescriptionDate,
        ...rx.medicines.map((m) => `${m.brandName ?? ""} ${m.genericName ?? ""}`),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [filter, hub.prescriptions, search]);

  async function handleRunCompare(rxId: string) {
    setCompareError(null);
    try {
      const res = await onComparePrescription(rxId);
      setComparison(res);
    } catch (err) {
      setCompareError(
        err instanceof Error
          ? err.message
          : isBn
            ? "তুলনা করার জন্য আগে থেকে আরেকটি প্রেসক্রিপশন প্রয়োজন।"
            : "Upload at least two prescriptions to compare differences."
      );
    }
  }

  return (
    <div className="space-y-6" data-testid="prescription-vault-panel">
      {/* Vault Header Banner */}
      <section className={`${styles.heroBanner} p-4 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C84400]">
              <Lock className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>{isBn ? "নিরাপদ ব্যক্তিগত আর্কাইভ" : "Private Vault"}</span>
            </p>
            <h2 className="text-2xl sm:text-3xl font-normal tracking-tight text-[#191919]">
              {isBn ? "আমার প্রেসক্রিপশন" : "My Prescriptions"}
            </h2>
            <p className="text-xs sm:text-sm text-[#555555]">
              {isBn
                ? "সব প্রেসক্রিপশন ব্যক্তিগতভাবে সংরক্ষিত থাকে — আপনি অনুমতি না দিলে কেউ দেখতে পাবে না।"
                : "Prescriptions stay private in secure storage until you choose to share them with approved family."}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <DimensionalPrescriptionStackArt className="hidden sm:block w-24 h-20" />
            <button
              type="button"
              onClick={onOpenScan}
              className="kivo-primary-cta min-h-12 px-4 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{isBn ? "নতুন স্ক্যান" : "Add prescription"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Bilingual Search & Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[#888888] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isBn
                ? "ডাক্তার, হাসপাতাল বা ওষুধের নাম খুঁজুন..."
                : "Search doctor, hospital, or medicine..."
            }
            className="w-full min-h-11 rounded-[14px] bg-white border border-[#EAEAEA] pl-10 pr-3.5 text-sm"
          />
        </div>
        <div className="inline-flex rounded-full bg-[#F4F4F4] p-1 gap-1">
          {(
            [
              { id: "all", en: "All", bn: "সব" },
              { id: "confirmed", en: "Confirmed", bn: "নিশ্চিত" },
              { id: "needs_review", en: "Needs Review", bn: "যাচাই বাকি" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-9 px-3 rounded-full text-xs font-bold cursor-pointer ${
                filter === f.id
                  ? "bg-white text-[#FF5900] shadow-xs"
                  : "text-[#666666]"
              }`}
            >
              {isBn ? f.bn : f.en}
            </button>
          ))}
        </div>
      </div>

      {compareError && (
        <p role="status" className="text-xs font-bold text-[#7D4B00] bg-[#FFF8F0] border border-[#F3D3B8] rounded-[14px] px-3.5 py-2">
          {compareError}
        </p>
      )}

      {/* Prescriptions Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-8 text-center space-y-3">
          <DimensionalPrescriptionStackArt className="w-24 h-20 mx-auto" />
          <p className="text-base font-semibold text-[#191919]">
            {isBn ? "কোনো প্রেসক্রিপশন পাওয়া যায়নি।" : "No prescriptions stored yet."}
          </p>
          <button
            type="button"
            onClick={onOpenScan}
            className="kivo-primary-cta min-h-11 px-5 rounded-[14px] text-sm font-bold cursor-pointer"
          >
            {isBn ? "ওষুধ চোখ দিয়ে স্ক্যান করুন" : "Scan with Osudh Chokh"}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((rx) => {
            const meds = rx.medicines.filter((m) => m.reviewStatus !== "removed");
            return (
              <article
                key={rx.id}
                className={`${styles.rxStackCard} bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 space-y-3.5`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#C84400]">
                      {rx.prescriptionDate || rx.createdAt.slice(0, 10)}
                      {rx.pages.length > 0 ? ` · ${rx.pages.length}p` : ""}
                    </p>
                    <h3 className="text-base sm:text-lg font-bold text-[#191919] mt-0.5 break-words">
                      {rx.doctorName || (isBn ? "সংরক্ষিত প্রেসক্রিপশন" : "Saved Prescription")}
                    </h3>
                    {rx.hospitalName && (
                      <p className="text-xs text-[#666666]">{rx.hospitalName}</p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold shrink-0 ${
                      rx.reviewStatus === "confirmed"
                        ? "bg-[#EDF9F1] text-[#116638]"
                        : "bg-[#FFF3E8] text-[#C84400]"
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
                </div>

                {meds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {meds.slice(0, 5).map((m) => (
                      <span
                        key={m.id}
                        className="rounded-full bg-[#FAFAFA] border border-[#EAEAEA] px-2.5 py-1 text-xs font-semibold text-[#191919]"
                      >
                        {m.brandName || m.genericName || "Medicine"}
                        {m.strengthValue ? ` ${m.strengthValue}${m.strengthUnit ?? ""}` : ""}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1 border-t border-[#F0F0F0]">
                  <button
                    type="button"
                    onClick={() => onOpenReview(rx)}
                    className="kivo-primary-cta min-h-10 px-3.5 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>{isBn ? "খুলুন ও যাচাই করুন" : "Open & Review"}</span>
                  </button>

                  {hub.prescriptions.length >= 2 && (
                    <button
                      type="button"
                      data-testid={`compare-rx-${rx.id}`}
                      onClick={() => void handleRunCompare(rx.id)}
                      className="min-h-10 px-3 rounded-[12px] bg-[#FFF3E8] border border-[#F3D3B8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileDiff className="h-3.5 w-3.5" />
                      <span>{isBn ? "তুলনা করুন" : "Compare"}</span>
                    </button>
                  )}

                  {hub.viewerRole === "guardian" && (
                    <button
                      type="button"
                      onClick={() => void onToggleShare(rx.id, !rx.sharedWithFamily)}
                      className={`min-h-10 px-3 rounded-[12px] border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                        rx.sharedWithFamily
                          ? "bg-[#EDF9F1] border-[#BFE6CE] text-[#116638]"
                          : "bg-white border-[#EAEAEA] text-[#555555]"
                      }`}
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>
                        {rx.sharedWithFamily
                          ? isBn
                            ? "পরিবারের সাথে শেয়ার করা"
                            : "Shared"
                          : isBn
                            ? "ব্যক্তিগত"
                            : "Private"}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label="Delete prescription"
                    onClick={() => setDeleteConfirmId(rx.id)}
                    className="min-h-10 w-10 rounded-[12px] bg-white border border-[#EAEAEA] text-[#777777] hover:text-[#C62828] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Investigations & Follow-Up Appointments Assistant */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 space-y-3">
          <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-[#FF5900]" />
            <span>{isBn ? "মেডিকেল পরীক্ষা ও টেস্ট" : "Medical Investigations"}</span>
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newInvName.trim()) return;
              await onSaveFollowUpOrInv({
                kind: "investigation",
                name: newInvName.trim(),
                status: "confirmed",
              });
              setNewInvName("");
            }}
            className="flex gap-2"
          >
            <input
              value={newInvName}
              onChange={(e) => setNewInvName(e.target.value)}
              placeholder={isBn ? "নতুন টেস্ট (যেমন: CBC, HbA1c)" : "Add investigation (e.g. CBC)"}
              className="min-w-0 flex-1 min-h-10 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-3 text-xs sm:text-sm"
            />
            <button
              type="submit"
              className="kivo-primary-cta min-h-10 px-3.5 rounded-[12px] text-xs font-bold cursor-pointer"
            >
              {isBn ? "যোগ" : "Add"}
            </button>
          </form>

          {hub.investigations.length === 0 ? (
            <p className="text-xs sm:text-sm text-[#666666]">
              {isBn ? "কোনো পরীক্ষা তালিকাভুক্ত নেই।" : "No investigations tracked yet."}
            </p>
          ) : (
            <ul className="space-y-2">
              {hub.investigations.map((inv) => (
                <li
                  key={inv.id}
                  className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                >
                  <span className="font-semibold text-[#191919]">{inv.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveFollowUpOrInv({
                        kind: "investigation",
                        id: inv.id,
                        status: inv.status === "completed" ? "confirmed" : "completed",
                      })
                    }
                    className={`min-h-8 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      inv.status === "completed"
                        ? "bg-[#EDF9F1] text-[#116638]"
                        : "bg-white border border-[#EAEAEA] text-[#555555]"
                    }`}
                  >
                    <Check className="h-3 w-3" />
                    <span>
                      {inv.status === "completed"
                        ? isBn
                          ? "সম্পন্ন"
                          : "Done"
                        : isBn
                          ? "সম্পন্ন করুন"
                          : "Mark done"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 space-y-3">
          <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#FF5900]" />
            <span>{isBn ? "পরবর্তী সাক্ষাৎ / অ্যাপয়েন্টমেন্ট" : "Follow-Up Appointments"}</span>
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newFuTitle.trim()) return;
              await onSaveFollowUpOrInv({
                kind: "followup",
                title: newFuTitle.trim(),
                scheduledDate: newFuDate || null,
                status: "confirmed",
              });
              setNewFuTitle("");
              setNewFuDate("");
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              value={newFuTitle}
              onChange={(e) => setNewFuTitle(e.target.value)}
              placeholder={isBn ? "ফলো-আপ বিবরণ" : "Follow-up appointment title"}
              className="min-w-[140px] flex-1 min-h-10 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-3 text-xs sm:text-sm"
            />
            <input
              type="date"
              value={newFuDate}
              onChange={(e) => setNewFuDate(e.target.value)}
              className="min-h-10 rounded-[12px] bg-[#F7F7F7] border border-[#EAEAEA] px-2.5 text-xs"
            />
            <button
              type="submit"
              className="kivo-primary-cta min-h-10 px-3.5 rounded-[12px] text-xs font-bold cursor-pointer"
            >
              {isBn ? "যোগ" : "Add"}
            </button>
          </form>

          {hub.followUps.length === 0 ? (
            <p className="text-xs sm:text-sm text-[#666666]">
              {isBn ? "কোনো ফলো-আপ অ্যাপয়েন্টমেন্ট নেই।" : "No follow-up appointments scheduled."}
            </p>
          ) : (
            <ul className="space-y-2">
              {hub.followUps.map((fu) => (
                <li
                  key={fu.id}
                  className="rounded-[14px] bg-[#FFF8F2] border border-[#F3D8C0] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                >
                  <div>
                    <p className="font-bold text-[#191919]">{fu.title}</p>
                    <p className="text-xs text-[#666666]">
                      {fu.scheduledDate || fu.relativeInstruction || (isBn ? "তারিখ নির্ধারিত নয়" : "Date pending")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void onSaveFollowUpOrInv({
                        kind: "followup",
                        id: fu.id,
                        status: fu.status === "completed" ? "confirmed" : "completed",
                      })
                    }
                    className="min-h-8 px-2.5 rounded-full bg-white border border-[#EAEAEA] text-[11px] font-bold cursor-pointer"
                  >
                    {fu.status === "completed"
                      ? isBn
                        ? "সম্পন্ন"
                        : "Done"
                      : isBn
                        ? "চিহ্নিত করুন"
                        : "Complete"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Prescription Comparison Modal */}
      <Modal
        open={comparison !== null}
        onClose={() => setComparison(null)}
        title={isBn ? "প্রেসক্রিপশন তুলনা" : "Prescription Comparison"}
      >
        {comparison && (
          <div className="space-y-4">
            <p className="text-xs text-[#7A3A12] bg-[#FFF8F0] border border-[#F3D3B8] rounded-[14px] p-3">
              {isBn ? comparison.safetyNoticeBn : comparison.safetyNoticeEn}
            </p>
            <div className="space-y-2.5">
              {comparison.items.map((item) => (
                <div
                  key={item.key}
                  className="rounded-[16px] bg-[#FAFAFA] border border-[#EAEAEA] p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#191919]">{item.medicineName}</p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        item.status === "unchanged"
                          ? "bg-[#EDF9F1] text-[#116638]"
                          : item.status === "newly_listed"
                            ? "bg-[#FFF3E8] text-[#C84400]"
                            : "bg-[#FFF1F0] text-[#B71C1C]"
                      }`}
                    >
                      {item.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  {item.previousSummary && (
                    <p className="text-[#666666]">
                      <strong>{isBn ? "আগের:" : "Previous:"}</strong> {item.previousSummary}
                    </p>
                  )}
                  {item.currentSummary && (
                    <p className="text-[#191919]">
                      <strong>{isBn ? "বর্তমান:" : "Current:"}</strong> {item.currentSummary}
                    </p>
                  )}
                  {item.differences.length > 0 && (
                    <p className="text-[#8E3200] font-semibold">
                      {item.differences.join(" · ")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteConfirmId !== null}
        onClose={() => setDeleteConfirmId(null)}
        title={isBn ? "প্রেসক্রিপশন মুছে ফেলবেন?" : "Delete this prescription?"}
      >
        <div className="space-y-4">
          <p className="text-sm text-[#555555]">
            {isBn
              ? "এই প্রেসক্রিপশনটি ভল্ট থেকে স্থায়ীভাবে মুছে যাবে। তবে পূর্বে রেকর্ডকৃত ওষুধের ইতিহাস অক্ষুণ্ণ থাকবে।"
              : "This permanently removes the prescription document from the vault. Past recorded dose history remains preserved."}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                if (deleteConfirmId) {
                  await onDeletePrescription(deleteConfirmId);
                  setDeleteConfirmId(null);
                }
              }}
              className="flex-1 min-h-11 rounded-[12px] bg-[#C62828] text-white text-sm font-bold cursor-pointer"
            >
              {isBn ? "হ্যাঁ, মুছে ফেলুন" : "Delete permanently"}
            </button>
            <button
              type="button"
              onClick={() => setDeleteConfirmId(null)}
              className="flex-1 min-h-11 rounded-[12px] bg-[#F4F4F4] text-sm font-bold text-[#191919] cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
