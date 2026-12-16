"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import { AppShell } from "@/components/layout/AppShell";
import { BanglaGamesPanel } from "@/features/services/BanglaGamesPanel";
import { CompanionPanel } from "@/features/services/CompanionPanel";
import { useShongi } from "@/lib/store";

type ServiceTab = "companion" | "care";

function normalizeTab(value: string | null): ServiceTab {
  if (value === "care" || value === "activities" || value === "games") {
    return "care";
  }
  return "companion";
}

export function ServicesView() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const paramTab = normalizeTab(tabParam);
  const [override, setOverride] = useState<{
    forParam: string | null;
    tab: ServiceTab;
  } | null>(null);

  const selectedTab =
    override && override.forParam === tabParam ? override.tab : paramTab;

  const { state } = useShongi();
  const isBn = state.profile.language === "bn";
  const isTalk = selectedTab === "companion";

  const tabs: { id: ServiceTab; label: string }[] = [
    { id: "companion", label: isBn ? "কথা" : "Talk" },
    { id: "care", label: isBn ? "খেলা" : "Games" },
  ];

  return (
    <AppShell fixedViewport={isTalk}>
      <div
        className={
          isTalk
            ? "flex-1 min-h-0 flex flex-col gap-2 sm:gap-3 lg:gap-3.5 overflow-hidden"
            : "space-y-5 sm:space-y-6"
        }
      >
        <div className="flex justify-center shrink-0">
          <SlidingTrack
            variant="header-rail"
            roleMode="tablist"
            ariaLabel="Talk and Games"
            activeId={selectedTab}
            onChange={(id) =>
              setOverride({ forParam: tabParam, tab: id as ServiceTab })
            }
            items={tabs}
          />
        </div>

        {selectedTab === "companion" && <CompanionPanel />}
        {selectedTab === "care" && <BanglaGamesPanel />}
      </div>
    </AppShell>
  );
}
