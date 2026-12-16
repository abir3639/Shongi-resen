"use client";

import React, { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CaregiverDashboard } from "@/features/caregiver/CaregiverDashboard";
import type { CaregiverTab } from "@/features/caregiver/CaregiverShell";

const VALID_TABS: CaregiverTab[] = [
  "overview",
  "activity",
  "alerts",
  "family",
  "profile",
];

function CaregiverPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") ?? "overview";
  const activeTab: CaregiverTab = VALID_TABS.includes(rawTab as CaregiverTab)
    ? (rawTab as CaregiverTab)
    : "overview";

  return (
    <CaregiverDashboard
      activeTab={activeTab}
      onSelectTab={(tab) => {
        router.replace(tab === "overview" ? "/caregiver" : `/caregiver?tab=${tab}`);
      }}
    />
  );
}

export default function CaregiverPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#F6F6F6] flex items-center justify-center p-6 text-ink-secondary font-semibold">
          Loading Caregiver workspace...
        </div>
      }
    >
      <CaregiverPageInner />
    </Suspense>
  );
}
