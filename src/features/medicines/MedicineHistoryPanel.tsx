"use client";

import React, { useEffect, useState } from "react";
import { BarChart3, Download, History, Printer } from "lucide-react";
import type {
  MedicineHistoryReport,
  MedicinesHubPayload,
} from "@/lib/domain/medicine-types";
import type { AppLanguage } from "@/lib/domain/types";
import { formatTimeInTimezone } from "@/lib/timezone";
import styles from "./MedicinesModule.module.css";

interface MedicineHistoryPanelProps {
  hub: MedicinesHubPayload;
  lang: AppLanguage;
  onLoadHistory: (opts: {
    range: "today" | "7d" | "30d" | "custom";
    from?: string;
    to?: string;
    scheduleId?: string;
  }) => Promise<MedicineHistoryReport>;
}

export function MedicineHistoryPanel({
  hub,
  lang,
  onLoadHistory,
}: MedicineHistoryPanelProps) {
  const isBn = lang === "bn";
  const [range, setRange] = useState<"today" | "7d" | "30d" | "custom">("7d");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [scheduleId, setScheduleId] = useState("");
  const [report, setReport] = useState<MedicineHistoryReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      if (range === "custom" && (!fromDate || !toDate)) return;
      setLoading(true);
      void onLoadHistory({
        range,
        from: fromDate || undefined,
        to: toDate || undefined,
        scheduleId: scheduleId || undefined,
      })
        .then((r) => {
          if (active) setReport(r);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fromDate, onLoadHistory, range, scheduleId, toDate]);

  function handleExportPrintableReport() {
    if (!report || typeof window === "undefined") return;
    const w = window.open("", "_blank", "noopener,noreferrer");
    if (!w) return;

    const rowsHtml = report.dailySeries
      .map(
        (d) =>
          `<tr><td>${d.localDate}</td><td>${d.scheduledPastOrDue}</td><td>${d.recorded}</td><td>${d.unconfirmed}</td><td>${d.skipped}</td></tr>`
      )
      .join("");

    w.document.write(`<!doctype html>
<html lang="${isBn ? "bn" : "en"}">
<head>
<meta charset="utf-8" />
<title>Shongi Medicine Activity Report — ${report.patientName}</title>
<style>
  body { font-family: "Noto Sans Bengali", "Plus Jakarta Sans", system-ui, sans-serif; color: #191919; padding: 28px; max-width: 820px; margin: 0 auto; line-height: 1.5; }
  h1 { margin: 0 0 6px; font-size: 24px; }
  .meta { color: #555; font-size: 13px; margin-bottom: 18px; }
  .box { background: #FFF8F2; border: 1px solid #F0D5BF; border-radius: 14px; padding: 14px; margin-bottom: 18px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { border: 1px solid #EAEAEA; padding: 8px 10px; text-align: left; }
  th { background: #FAFAFA; }
</style>
</head>
<body>
  <h1>${isBn ? "সঙ্গী — ওষুধের ইতিহাস প্রতিবেদন" : "Shongi — Doctor Appointment Medicine Report"}</h1>
  <div class="meta">${isBn ? "রোগী:" : "Patient:"} <strong>${report.patientName}</strong> · ${report.fromDate} → ${report.toDate} (${report.timezone})</div>
  <div class="box">
    ${
      isBn
        ? `মোট অতীত/নির্ধারিত ডোজ: ${report.totals.scheduledPastOrDue} · রেকর্ডকৃত: ${report.totals.recorded} · অনিশ্চিত: ${report.totals.unconfirmed} · বাদ দেওয়া: ${report.totals.skipped}। (ভবিষ্যতের নির্ধারিত ডোজ এই হিসাবে ধরা হয়নি। স্ব-প্রতিবেদিত তথ্য চিকিৎসার ফলাফলের প্রমাণ নয়।)`
        : `Past & due scheduled doses: ${report.totals.scheduledPastOrDue} · Recorded: ${report.totals.recorded} · Unconfirmed: ${report.totals.unconfirmed} · Skipped: ${report.totals.skipped}. (Future scheduled doses are excluded from the denominator. Self-reported records are not proof of clinical outcomes.)`
    }
  </div>
  <table>
    <thead><tr><th>${isBn ? "তারিখ" : "Date"}</th><th>${isBn ? "নির্ধারিত" : "Scheduled"}</th><th>${isBn ? "রেকর্ডকৃত" : "Recorded"}</th><th>${isBn ? "অনিশ্চিত" : "Unconfirmed"}</th><th>${isBn ? "বাদ" : "Skipped"}</th></tr></thead>
    <tbody>${rowsHtml || '<tr><td colspan="5">—</td></tr>'}</tbody>
  </table>
</body></html>`);
    w.document.close();
    w.focus();
    w.print();
  }

  return (
    <div className="space-y-5" data-testid="medicine-history-panel">
      {/* Filters & Doctor Export */}
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-[#F4F4F4] p-1 gap-1">
            {(
              [
                { id: "today", en: "Today", bn: "আজ" },
                { id: "7d", en: "7 days", bn: "৭ দিন" },
                { id: "30d", en: "30 days", bn: "৩০ দিন" },
                { id: "custom", en: "Custom", bn: "তারিখ বাছুন" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`min-h-9 px-3 rounded-full text-xs font-bold cursor-pointer ${
                  range === opt.id
                    ? "bg-white text-[#FF5900] shadow-xs"
                    : "text-[#666666]"
                }`}
              >
                {isBn ? opt.bn : opt.en}
              </button>
            ))}
          </div>

          {range === "custom" && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-h-9 rounded-[10px] bg-[#FAFAFA] border border-[#EAEAEA] px-2"
              />
              <span>→</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-h-9 rounded-[10px] bg-[#FAFAFA] border border-[#EAEAEA] px-2"
              />
            </div>
          )}

          <select
            value={scheduleId}
            onChange={(e) => setScheduleId(e.target.value)}
            aria-label="Filter by medicine"
            className="min-h-9 rounded-full bg-[#FAFAFA] border border-[#EAEAEA] px-3 text-xs font-bold"
          >
            <option value="">{isBn ? "সব ওষুধ" : "All medicines"}</option>
            {hub.schedules.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          data-testid="export-doctor-report-btn"
          disabled={!report}
          onClick={handleExportPrintableReport}
          className="kivo-primary-cta min-h-10 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>{isBn ? "ডাক্তারের জন্য রিপোর্ট" : "Export Doctor Report"}</span>
        </button>
      </section>

      {loading || !report ? (
        <div className="h-44 rounded-[24px] bg-white border border-[#EAEAEA] animate-pulse" />
      ) : (
        <>
          {/* Honest Summary Metrics + Kivo Animated Orange Bar Chart */}
          <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg sm:text-xl font-semibold text-[#191919] flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-[#FF5900]" />
                  <span>{isBn ? "ওষুধের ইতিহাস ও বিশ্লেষণ" : "Medicine Activity History"}</span>
                </h3>
                <p className="text-xs text-[#666666] mt-0.5">
                  {report.totals.recordedRatePercent !== null
                    ? isBn
                      ? `অতীত ও চলমান ${report.totals.scheduledPastOrDue}টি নির্ধারিত ডোজের মধ্যে ${report.totals.recorded}টি রেকর্ডকৃত (${report.totals.recordedRatePercent}%) — ভবিষ্যতের ডোজ বাদ দিয়ে।`
                      : `${report.totals.recorded} of ${report.totals.scheduledPastOrDue} past & due scheduled doses recorded (${report.totals.recordedRatePercent}%) — excluding future scheduled doses.`
                    : isBn
                      ? "এই সময়কালে কোনো অতীত নির্ধারিত ডোজ নেই।"
                      : "No past or due scheduled doses in this window yet."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span className="rounded-full bg-[#EDF9F1] text-[#116638] px-3 py-1">
                  {isBn ? "রেকর্ডকৃত" : "Recorded"}: {report.totals.recorded}
                </span>
                <span className="rounded-full bg-[#FFF6E5] text-[#7D4B00] px-3 py-1">
                  {isBn ? "অনিশ্চিত" : "Unconfirmed"}: {report.totals.unconfirmed}
                </span>
                <span className="rounded-full bg-[#F4F4F4] text-[#555555] px-3 py-1">
                  {isBn ? "বাদ" : "Skipped"}: {report.totals.skipped}
                </span>
              </div>
            </div>

            {/* Animated Kivo-style Orange Chart */}
            {report.dailySeries.length > 0 && (
              <div className="rounded-[20px] bg-gradient-to-b from-[#FFF9F4] to-white border border-[#F2E2D4] p-4">
                <div className="flex items-end gap-2 h-36 overflow-x-auto pb-1">
                  {report.dailySeries.map((day, idx) => {
                    const maxVal = Math.max(
                      1,
                      ...report.dailySeries.map((d) => d.scheduledPastOrDue)
                    );
                    const totalH = Math.max(
                      12,
                      Math.round((day.scheduledPastOrDue / maxVal) * 104)
                    );
                    const recH =
                      day.scheduledPastOrDue > 0
                        ? Math.round((day.recorded / day.scheduledPastOrDue) * totalH)
                        : 0;
                    return (
                      <div
                        key={day.localDate}
                        className="flex flex-col items-center gap-1.5 min-w-[40px] flex-1"
                      >
                        <div
                          className="w-6 rounded-t-lg bg-[#F5E4D6] flex flex-col justify-end overflow-hidden"
                          style={{ height: `${totalH}px` }}
                          title={`${day.localDate}: ${day.recorded}/${day.scheduledPastOrDue}`}
                        >
                          <div
                            className={`${styles.chartBarGrow} w-full rounded-t-lg bg-gradient-to-t from-[#FF5900] to-[#FF8A42]`}
                            style={{
                              height: `${recH}px`,
                              animationDelay: `${idx * 45}ms`,
                            }}
                          />
                        </div>
                        <span className="text-[10px] font-bold text-[#666666] tabular-nums">
                          {day.localDate.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Accessible Table Equivalent */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="border-b border-[#EAEAEA] text-[#666666]">
                    <th className="py-2 pr-3 font-bold">{isBn ? "তারিখ" : "Date"}</th>
                    <th className="py-2 pr-3 font-bold">{isBn ? "নির্ধারিত" : "Scheduled"}</th>
                    <th className="py-2 pr-3 font-bold">{isBn ? "রেকর্ডকৃত" : "Recorded"}</th>
                    <th className="py-2 pr-3 font-bold">{isBn ? "অনিশ্চিত" : "Unconfirmed"}</th>
                    <th className="py-2 font-bold">{isBn ? "বাদ" : "Skipped"}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.dailySeries.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-[#666666]">
                        {isBn ? "কোনো রেকর্ড নেই।" : "No dose records in this period."}
                      </td>
                    </tr>
                  ) : (
                    report.dailySeries.map((row) => (
                      <tr key={row.localDate} className="border-b border-[#F3F3F3]">
                        <td className="py-2 pr-3 font-semibold text-[#191919] tabular-nums">
                          {row.localDate}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">{row.scheduledPastOrDue}</td>
                        <td className="py-2 pr-3 font-bold text-[#116638] tabular-nums">
                          {row.recorded}
                        </td>
                        <td className="py-2 pr-3 text-[#7D4B00] tabular-nums">
                          {row.unconfirmed}
                        </td>
                        <td className="py-2 text-[#666666] tabular-nums">{row.skipped}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <p className="text-[11px] text-[#777777] flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isBn
                  ? "রেকর্ডকৃত তথ্য স্ব-প্রতিবেদিত এবং চিকিৎসার ফলাফলের প্রমাণ হিসেবে গণ্য হয় না।"
                  : "Activity records are self-reported and do not represent proof of clinical outcomes."}
              </span>
            </p>
          </section>

          {/* Corrections Log */}
          {report.corrections.length > 0 && (
            <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 space-y-2.5">
              <h4 className="text-base font-semibold text-[#191919] flex items-center gap-2">
                <History className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "সংশোধনের ইতিহাস" : "Dose Correction History"}</span>
              </h4>
              <ul className="space-y-1.5 text-xs sm:text-sm text-[#555555]">
                {report.corrections.slice(0, 10).map((c) => (
                  <li key={c.id} className="flex flex-wrap justify-between gap-2 border-b border-[#F4F4F4] pb-1.5">
                    <span>
                      {c.previousStatus} → <strong>{c.newStatus}</strong>
                      {c.reason ? ` (${c.reason})` : ""}
                    </span>
                    <span className="text-xs text-[#777777]">
                      {formatTimeInTimezone(c.correctedAtUtc, report.timezone, lang)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
