"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MedicineVoiceAssistantModal } from "@/features/medicines/MedicineVoiceAssistantModal";
import { OsudhChokhWorkspace } from "@/features/medicines/OsudhChokhWorkspace";
import { useMedicinesHub } from "@/features/medicines/useMedicinesHub";
import { useShongi } from "@/lib/store";

export function PrescriptionScanner({ compact = false }: { compact?: boolean }) {
  const { sessionProfile } = useShongi();
  const {
    hub,
    loading,
    scanPrescription,
    updatePrescription,
    confirmPrescription,
    scanPackage,
  } = useMedicinesHub();

  const [voiceOpen, setVoiceOpen] = useState(false);
  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";

  if (loading && !hub) {
    return (
      <div className="rounded-[24px] border border-[#EAEAEA] bg-white p-6 animate-pulse h-48" />
    );
  }

  if (!hub) {
    return (
      <div className="rounded-[24px] border border-[#EAEAEA] bg-white p-6 space-y-3">
        <p className="text-sm text-[#626262]">
          {isBn
            ? "ওষুধ চোখ ব্যবহার করতে আপনার অ্যাকাউন্টে সাইন ইন করুন।"
            : "Sign in to scan prescriptions and review medicines with Osudh Chokh."}
        </p>
        <Link
          href="/auth"
          className="kivo-primary-cta min-h-11 px-5 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5"
        >
          <span>{isBn ? "সাইন ইন করুন" : "Sign in"}</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      <OsudhChokhWorkspace
        hub={hub}
        lang={lang}
        onScanPrescription={scanPrescription}
        onUpdatePrescription={updatePrescription}
        onConfirmPrescription={confirmPrescription}
        onScanPackage={scanPackage}
        onAskShongi={() => setVoiceOpen(true)}
      />

      <div className="flex flex-wrap gap-2">
        <Link
          href="/parent/medicines"
          className="min-h-11 px-4 rounded-[14px] bg-[#F4F4F4] border border-[#EAEAEA] text-sm font-bold text-[#191919] inline-flex items-center gap-1.5"
        >
          <span>
            {isBn ? "ওষুধের পূর্ণ তালিকা দেখুন" : "Open full Medicines Hub"}
          </span>
          <ArrowRight className="h-4 w-4 text-[#FF5900]" />
        </Link>
      </div>

      <MedicineVoiceAssistantModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        lang={lang}
      />
    </div>
  );
}
