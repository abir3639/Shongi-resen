"use client";

import React from "react";
import { AppShell } from "@/components/layout/AppShell";
import { PrescriptionScanner } from "@/features/medications/PrescriptionScanner";

export default function ScanPrescriptionPage() {
  return (
    <AppShell>
      <div className="space-y-5 sm:space-y-6">
        <h1 className="text-[clamp(1.65rem,5vw,2.35rem)] font-normal tracking-[-0.04em] text-[#191919] leading-tight">
          ওষুধ চোখ · Osudh Chokh
        </h1>
        <PrescriptionScanner />
      </div>
    </AppShell>
  );
}
