"use client";

import React, { Suspense, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CaregiverDashboard } from "@/features/caregiver/CaregiverDashboard";
import type { CaregiverTab } from "@/features/caregiver/CaregiverShell";

const VALID_TABS: CaregiverTab[] = [
  "overview",
  "health",
  "family",
  "alerts",
  "profile",
];

function CaregiverPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawTab = (searchParams.get("tab") ?? "overview").toLowerCase();
  const isLegacyActivity = rawTab === "activity";
  const activeTab: CaregiverTab = VALID_TABS.includes(rawTab as CaregiverTab)
    ? (rawTab as CaregiverTab)
    : "overview";

  const selectedParentParam = searchParams.get("parent") ?? "all";
  const showAllActivityParam =
    isLegacyActivity || searchParams.get("view") === "activity";
  const initialActivityFilter = searchParams.get("filter") ?? "all";

  const buildUrl = useCallback(
    (next: {
      tab?: CaregiverTab;
      parent?: string;
      view?: string | null;
      filter?: string | null;
    }) => {
      const params = new URLSearchParams(searchParams.toString());
      const targetTab = next.tab ?? activeTab;
      if (targetTab === "overview") {
        params.delete("tab");
      } else {
        params.set("tab", targetTab);
      }

      if (next.parent !== undefined) {
        if (!next.parent || next.parent === "all") {
          params.delete("parent");
        } else {
          params.set("parent", next.parent);
        }
      }

      if (next.view !== undefined) {
        if (next.view) {
          params.set("view", next.view);
        } else {
          params.delete("view");
        }
      } else if (targetTab !== "overview") {
        params.delete("view");
        params.delete("filter");
      }

      if (next.filter !== undefined) {
        if (next.filter && next.filter !== "all") {
          params.set("filter", next.filter);
        } else {
          params.delete("filter");
        }
      }

      const qs = params.toString();
      return qs ? `/caregiver?${qs}` : "/caregiver";
    },
    [activeTab, searchParams]
  );

  return (
    <CaregiverDashboard
      activeTab={activeTab}
      selectedParentFromUrl={selectedParentParam}
      showAllActivityFromUrl={showAllActivityParam}
      initialActivityFilter={initialActivityFilter}
      onSelectTab={(tab) => {
        router.push(buildUrl({ tab, view: null }));
      }}
      onSelectParentUrl={(parentId) => {
        router.push(buildUrl({ parent: parentId }));
      }}
      onOpenParentTab={(tab, parentId) => {
        router.push(buildUrl({ tab, parent: parentId, view: null }));
      }}
      onToggleAllActivityUrl={(show) => {
        router.push(
          buildUrl({
            tab: "overview",
            view: show ? "activity" : null,
          })
        );
      }}
      onActivityFilterChange={(filter) => {
        router.replace(buildUrl({ tab: "overview", view: "activity", filter }));
      }}
    />
  );
}

export default function CaregiverPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-white flex items-center justify-center p-6 text-[#626262] font-semibold">
          Loading… · লোড হচ্ছে…
        </div>
      }
    >
      <CaregiverPageInner />
    </Suspense>
  );
}
