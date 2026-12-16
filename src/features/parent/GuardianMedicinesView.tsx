"use client";

import React, { useState } from "react";
import {
  Bell,
  Check,
  History,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { AponKonthoPanel } from "@/features/parent/AponKonthoPanel";
import { OshudhChokhPanel } from "@/features/parent/OshudhChokhPanel";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import { formatTimeInTimezone } from "@/lib/timezone";

export function GuardianMedicinesView() {
  const {
    sessionProfile,
    guardianData,
    performDoseAction,
    addMedication,
    deleteMedication,
  } = useShongi();

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);
  const tz = sessionProfile?.timezone ?? "Asia/Dhaka";

  const [activeTab, setActiveTab] = useState<"medicines" | "scan">("medicines");
  const [addMedOpen, setAddMedOpen] = useState(false);
  const [medLabel, setMedLabel] = useState("");
  const [medGeneric, setMedGeneric] = useState("");
  const [medDosage, setMedDosage] = useState("1 tablet");
  const [medInstructions, setMedInstructions] = useState("After breakfast");
  const [medTime, setMedTime] = useState("08:00");

  const doses = guardianData?.doses ?? [];
  const schedules = guardianData?.schedules ?? [];
  const corrections = guardianData?.corrections ?? [];

  function handleAddMed(e: React.FormEvent) {
    e.preventDefault();
    if (!medLabel.trim()) return;
    addMedication({
      label: medLabel,
      genericName: medGeneric,
      dosage: medDosage,
      instructions: medInstructions,
      reminderTime: medTime,
    });
    setMedLabel("");
    setMedGeneric("");
    setMedDosage("1 tablet");
    setMedInstructions("After breakfast");
    setMedTime("08:00");
    setAddMedOpen(false);
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[clamp(1.75rem,4.5vw,2.45rem)] font-normal tracking-[-0.04em] text-[#191919] leading-tight">
            {isBn ? "ওষুধ ও নিরাপত্তা" : "Medicines & Voice Reminders"}
          </h1>
          <button
            type="button"
            onClick={() => setAddMedOpen(true)}
            data-testid="add-med-btn"
            className="kivo-primary-cta min-h-12 px-5 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{dict.health.addMed}</span>
          </button>
        </div>

        <SlidingTrack
          variant="header-rail"
          roleMode="tablist"
          ariaLabel="Medicines and scan tabs"
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as "medicines" | "scan")}
          items={[
            { id: "medicines", label: dict.nav.medicines },
            { id: "scan", label: isBn ? "ওষুধ স্ক্যান" : "Oshudh-Chokh Scan" },
          ]}
        />

        {activeTab === "medicines" && (
          <div className="space-y-6">
            <AponKonthoPanel />

            <section className="shongi-card rounded-[20px] p-5 space-y-4">
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-ink">
                {isBn ? "আজকের ডোজ ও সময়সূচী" : "Today's Scheduled Doses"}
              </h2>

              {doses.length === 0 ? (
                <p className="text-base text-ink-secondary">
                  {dict.guardian.noMedsScheduled}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {doses.map((dose) => (
                    <div
                      key={dose.id}
                      className={`rounded-[18px] border p-4 space-y-3 ${
                        dose.status === "taken"
                          ? "bg-sage-soft border-[#B9D6C4]"
                          : "bg-canvas border-border-soft"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                              dose.status === "taken"
                                ? "bg-brand text-white"
                                : "bg-peach text-brand-ink"
                            }`}
                          >
                            {dose.status === "taken" ? (
                              <Check className="h-5 w-5" />
                            ) : (
                              <Bell className="h-5 w-5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-lg text-ink break-words">
                              {dose.labelSnapshot}
                            </p>
                            <p className="text-sm text-ink-secondary">
                              {dose.dosageSnapshot} · {dose.instructionsSnapshot}
                            </p>
                            {dose.confirmedAtUtc && (
                              <p className="text-xs font-bold text-brand mt-1">
                                {isBn ? "নিশ্চিত: " : "Confirmed: "}
                                {formatTimeInTimezone(dose.confirmedAtUtc, tz, lang)}
                              </p>
                            )}
                          </div>
                        </div>

                        <span className="px-3 py-1 rounded-full bg-surface border border-border-soft text-xs font-bold text-brand shrink-0">
                          {formatTimeInTimezone(dose.scheduledTime, tz, lang)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {dose.status === "scheduled" ? (
                          <button
                            type="button"
                            onClick={() =>
                              void performDoseAction(dose.id, "take")
                            }
                            className="flex-1 min-h-12 rounded-2xl bg-brand text-white font-bold text-sm cursor-pointer"
                          >
                            {dict.guardian.tookIt}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void performDoseAction(dose.id, "undo", {
                                reason: "Corrected from Medicines list",
                              })
                            }
                            className="flex-1 min-h-12 rounded-2xl bg-surface border border-border-soft text-ink font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="h-4 w-4" />
                            <span>{dict.common.undo}</span>
                          </button>
                        )}
                        {dose.scheduleId && (
                          <button
                            type="button"
                            onClick={() => deleteMedication(dose.scheduleId!)}
                            aria-label={`Archive ${dose.labelSnapshot}`}
                            className="min-h-12 min-w-12 rounded-2xl bg-surface border border-border-soft text-ink-muted hover:text-danger flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {schedules.length > 0 && (
                <p className="text-xs text-ink-muted">
                  {isBn
                    ? `সক্রিয় প্রেসক্রিপশন সময়সূচী: ${schedules.length}টি (পূর্বের নিশ্চিত রেকর্ড সংরক্ষিত থাকে)`
                    : `Active medication schedules: ${schedules.length}. Archiving or editing a schedule preserves past confirmed dose history.`}
                </p>
              )}
            </section>

            {corrections.length > 0 && (
              <section className="shongi-card rounded-[20px] p-5 space-y-3">
                <h3 className="font-serif text-lg font-semibold text-ink flex items-center gap-2">
                  <History className="h-5 w-5 text-brand" />
                  <span>{isBn ? "সংশোধনের ইতিহাস" : "Correction History"}</span>
                </h3>
                <ul className="space-y-1.5 text-sm text-ink-secondary">
                  {corrections.slice(0, 6).map((c) => (
                    <li key={c.id}>
                      {c.previousStatus} → {c.newStatus} ·{" "}
                      {formatTimeInTimezone(c.correctedAtUtc, tz, lang)}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="shongi-card rounded-[20px] p-5 space-y-3">
              <h2 className="font-serif text-xl font-semibold text-ink">
                {isBn ? "ওষুধ হটলাইন" : "Pharmacy Hotlines"}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href="tel:09610016778"
                  className="min-h-13 rounded-2xl bg-brand text-white px-4 flex items-center justify-center gap-2 font-bold"
                >
                  <Phone className="h-5 w-5" />
                  <span>Arogga · 09610-016778</span>
                </a>
                <a
                  href="tel:01886886041"
                  className="min-h-13 rounded-2xl bg-teal text-white px-4 flex items-center justify-center gap-2 font-bold"
                >
                  <Phone className="h-5 w-5" />
                  <span>Lazz Pharma · 01886-886041</span>
                </a>
              </div>
            </section>
          </div>
        )}

        {activeTab === "scan" && <OshudhChokhPanel />}
      </div>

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
            <input
              value={medLabel}
              onChange={(e) => setMedLabel(e.target.value)}
              required
              placeholder="e.g. Camlo 5mg"
              className="w-full min-h-12 rounded-2xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>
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
            className="w-full min-h-13 rounded-2xl bg-brand text-white font-bold text-base cursor-pointer"
          >
            {isBn ? "সংরক্ষণ করুন" : "Save Schedule"}
          </button>
        </form>
      </Modal>
    </AppShell>
  );
}
