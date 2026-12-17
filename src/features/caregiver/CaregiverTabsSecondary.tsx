"use client";

import React, { useState } from "react";
import { SlidingTrack } from "@/components/kivo/SlidingTrack";
import type {
  AppLanguage,
  CaregiverOverviewPayload,
  CaregiverTimelineEvent,
  SharingCategory,
} from "@/lib/domain/types";
import { formatDateInTimezone, formatTimeInTimezone } from "@/lib/timezone";

export function CaregiverActivityTab({
  payload,
  lang,
  caregiverTz,
  initialFilter = "all",
  onFilterChange,
}: {
  payload: CaregiverOverviewPayload;
  lang: AppLanguage;
  caregiverTz: string;
  initialFilter?: string;
  onFilterChange?: (nextFilter: string) => void;
}) {
  const isBn = lang === "bn";
  const allowedFilters: ("all" | SharingCategory | "nudges")[] = [
    "all",
    "medicines",
    "meals",
    "games",
    "check_ins",
    "nudges",
  ];
  const validInitial: "all" | SharingCategory | "nudges" =
    allowedFilters.includes(initialFilter as "all" | SharingCategory | "nudges")
      ? (initialFilter as "all" | SharingCategory | "nudges")
      : "all";
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | SharingCategory | "nudges"
  >(validInitial);

  const filtered = payload.timeline.filter(
    (item) => categoryFilter === "all" || item.category === categoryFilter
  );

  // Group events by Caregiver local day
  const grouped = new Map<string, CaregiverTimelineEvent[]>();
  for (const item of filtered) {
    const dayLabel = formatDateInTimezone(item.timestampUtc, caregiverTz, lang);
    const list = grouped.get(dayLabel) ?? [];
    list.push(item);
    grouped.set(dayLabel, list);
  }

  const filterChips: {
    id: "all" | SharingCategory | "nudges";
    en: string;
    bn: string;
  }[] = [
    { id: "all", en: "All updates", bn: "সব আপডেট" },
    { id: "medicines", en: "Medicines", bn: "ওষুধ" },
    { id: "meals", en: "Meals", bn: "খাবার" },
    { id: "games", en: "Games", bn: "খেলা" },
    { id: "check_ins", en: "Check-ins", bn: "চেক-ইন" },
    { id: "nudges", en: "Reminders", bn: "রিমাইন্ডার" },
  ];

  return (
    <section className="space-y-5">
      <div className="bg-surface rounded-[22px] border border-border-soft p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-ink">
            {isBn ? "পরিবারের টাইমলাইন" : "Family Activity Timeline"}
          </h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            {isBn
              ? `সময় দেখানো হচ্ছে আপনার স্থানীয় সময় অনুযায়ী (${caregiverTz})`
              : `Grouped by your local day (${caregiverTz})`}
          </p>
        </div>

        <SlidingTrack
          variant="secondary-pills"
          roleMode="tablist"
          ariaLabel={isBn ? "আপডেট ফিল্টার" : "Filter timeline"}
          activeId={categoryFilter}
          onChange={(id) => {
            const next = id as "all" | SharingCategory | "nudges";
            setCategoryFilter(next);
            onFilterChange?.(next);
          }}
          items={filterChips.map((chip) => ({
            id: chip.id,
            label: isBn ? chip.bn : chip.en,
          }))}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-surface rounded-[22px] border border-border-soft p-8 text-center text-sm font-semibold text-ink-secondary">
          {isBn
            ? "এই ফিল্টারে এখনো কোনো অনুমোদিত কার্যক্রম নেই।"
            : "No consented activity events match this filter yet."}
        </div>
      ) : (
        Array.from(grouped.entries()).map(([day, events]) => (
          <div key={day} className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-secondary px-1">
              {day}
            </h3>
            <div className="bg-surface rounded-[22px] border border-border-soft divide-y divide-border-soft">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm sm:text-base font-bold text-ink">
                      {isBn ? ev.titleBn : ev.titleEn}
                    </p>
                    <p className="text-xs sm:text-sm text-ink-secondary">
                      {isBn ? ev.detailBn : ev.detailEn}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-bold text-[#C84400] block">
                      {formatTimeInTimezone(ev.timestampUtc, caregiverTz, lang)}
                    </span>
                    <span className="text-[11px] text-ink-muted block">
                      {ev.guardianName}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
