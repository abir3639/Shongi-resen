"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
} from "lucide-react";
import type { AppLanguage, SosIncident } from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import { t } from "@/lib/i18n";
import { formatRelativeAge } from "@/lib/timezone";

export function CaregiverSosPanel({
  incidents,
  lang,
  nowMs,
  onAcknowledge,
  onResolve,
}: {
  incidents: SosIncident[];
  lang: AppLanguage;
  nowMs: number;
  onAcknowledge: (
    incidentId: string,
    status: "responding" | "arrived" | "called"
  ) => Promise<void>;
  onResolve: (incidentId: string) => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const isBn = lang === "bn";
  const dict = t(lang);

  if (incidents.length === 0) return null;

  return (
    <section
      aria-label={isBn ? "সক্রিয় জরুরি এসওএস" : "Active Emergency SOS"}
      className="space-y-4"
    >
      {incidents.map((incident) => {
        const parentName =
          incident.guardianName || (isBn ? "অভিভাবক" : "Parent");
        const hr = incident.latestHeartRate;
        const hrAgeMs =
          hr && nowMs > 0 ? nowMs - Date.parse(hr.measuredAtUtc) : 0;
        const hrStatusLabel = !hr
          ? isBn
            ? "উপলব্ধ নয়"
            : "Unavailable"
          : hr.source === "manual"
            ? isBn
              ? "ম্যানুয়াল এন্ট্রি"
              : "Manual entry"
            : hrAgeMs >= 120_000
              ? isBn
                ? "পুরোনো ব্লুটুথ HR"
                : "Stale Bluetooth HR"
              : isBn
                ? "সাম্প্রতিক ব্লুটুথ HR"
                : "Recent Bluetooth HR";

        const loc = incident.latestLocation;
        const mapsUrl = loc
          ? `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`
          : incident.savedHomeAddressSnapshot
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                incident.savedHomeAddressSnapshot
              )}`
            : null;

        const busy = busyId === incident.id;

        return (
          <div
            key={incident.id}
            data-testid={`caregiver-sos-${incident.id}`}
            className="rounded-[24px] border-2 border-[#C62828] bg-[#FFF5F5] p-5 sm:p-6 shadow-md space-y-4"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-12 w-12 rounded-2xl bg-[#C62828] text-white flex items-center justify-center shrink-0">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#9B1C1C]">
                      {isBn
                        ? `${parentName}-এর জরুরি সাহায্য প্রয়োজন`
                        : `${parentName} needs urgent attention`}
                    </h2>
                    {incident.isTest && (
                      <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#C62828] text-[#C62828] text-xs font-extrabold">
                        TEST MODE
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[#7F1D1D] mt-0.5">
                    {incident.guardianRelationship
                      ? `${incident.guardianRelationship} · `
                      : ""}
                    {isBn ? "শুরু হয়েছে:" : "Triggered:"}{" "}
                    {formatRelativeAge(
                      incident.triggeredAtUtc,
                      lang,
                      nowMs > 0 ? nowMs : undefined
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {incident.guardianPhone && (
                  <a
                    href={safeTelHref(incident.guardianPhone)}
                    className="min-h-12 px-4 rounded-2xl bg-white border-2 border-[#C62828] text-[#9B1C1C] font-extrabold text-sm inline-flex items-center gap-2 hover:bg-[#FCE8E8]"
                  >
                    <Phone className="h-4 w-4 shrink-0" />
                    <span>{dict.caregiver.callParent}</span>
                  </a>
                )}
                <a
                  href="tel:999"
                  className="min-h-12 px-4 rounded-2xl bg-[#C62828] text-white font-extrabold text-sm inline-flex items-center gap-2 hover:bg-[#A61B1B]"
                >
                  <Phone className="h-4 w-4 shrink-0" />
                  <span>{dict.sos.call999}</span>
                </a>
              </div>
            </div>

            {/* Dispatch Honesty Banner */}
            <p className="rounded-xl bg-white border border-[#F5C2C2] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#7F1D1D] flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-[#C62828] shrink-0 mt-0.5" />
              <span>{dict.sos.disclaimer}</span>
            </p>

            {/* Location + Heart Rate + Medical Snapshot */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white border border-[#F2D0D0] p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-[#C62828]" />
                    <span>{isBn ? "অবস্থান" : "Location"}</span>
                  </span>
                  {mapsUrl && (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-9 px-3 rounded-full bg-[#F6F6F6] border border-border-soft text-xs font-bold text-[#C84400] inline-flex items-center gap-1"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>{isBn ? "দিকনির্দেশনা" : "Open directions"}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                {loc ? (
                  <div className="space-y-0.5">
                    <p className="font-bold text-ink">
                      {loc.source === "live_gps"
                        ? isBn
                          ? "লাইভ ব্রাউজার জিপিএস"
                          : "Live GPS fix"
                        : isBn
                          ? "সর্বশেষ জানা অবস্থান"
                          : "Last known location"}
                      {" · "}
                      {formatRelativeAge(
                        loc.capturedAtUtc,
                        lang,
                        nowMs > 0 ? nowMs : undefined
                      )}
                    </p>
                    <p className="text-xs text-ink-secondary font-mono">
                      {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}
                      {loc.accuracyMeters !== null
                        ? ` (±${loc.accuracyMeters}m)`
                        : ""}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-ink-secondary">
                    {isBn
                      ? "লাইভ জিপিএস তথ্য পাওয়া যায়নি।"
                      : "Live GPS coordinates unavailable."}
                  </p>
                )}

                {incident.savedHomeAddressSnapshot && (
                  <p className="text-xs text-ink-secondary pt-1 border-t border-border-soft">
                    <strong className="text-ink">
                      {isBn ? "সংরক্ষিত বাড়ির ঠিকানা:" : "Saved home address:"}
                    </strong>{" "}
                    {incident.savedHomeAddressSnapshot}
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-white border border-[#F2D0D0] p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink flex items-center gap-1.5">
                    <Activity className="h-4 w-4 text-[#C84400]" />
                    <span>{isBn ? "হৃদস্পন্দন ও মেডিকেল তথ্য" : "Pulse & Medical Summary"}</span>
                  </span>
                </div>

                <p className="font-semibold text-ink">
                  {hr ? (
                    <>
                      <span className="text-lg font-extrabold">{hr.bpm} BPM</span>{" "}
                      <span className="text-xs text-ink-secondary">
                        · {hrStatusLabel} ·{" "}
                        {formatRelativeAge(
                          hr.measuredAtUtc,
                          lang,
                          nowMs > 0 ? nowMs : undefined
                        )}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-ink-secondary">
                      {isBn ? "হৃদস্পন্দন: উপলব্ধ নয়" : "Heart rate: Unavailable"}
                    </span>
                  )}
                </p>

                <div className="text-xs text-ink-secondary space-y-0.5 pt-1 border-t border-border-soft">
                  <p>
                    <strong className="text-ink">
                      {isBn ? "রক্তের গ্রুপ:" : "Blood group:"}
                    </strong>{" "}
                    {incident.bloodGroupSnapshot ||
                      (isBn ? "উল্লেখ নেই" : "Not specified")}
                  </p>
                  <p>
                    <strong className="text-ink">
                      {isBn ? "অ্যালার্জি:" : "Allergies:"}
                    </strong>{" "}
                    {incident.allergiesSnapshot.length > 0
                      ? incident.allergiesSnapshot.join(", ")
                      : isBn
                        ? "কিছুই নেই"
                        : "None listed"}
                  </p>
                </div>
              </div>
            </div>

            {/* Acknowledgements + Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs sm:text-sm space-y-1">
                {incident.acknowledgements.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 font-bold text-[#C84400]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {dict.sos.acknowledgedBy}:{" "}
                      {incident.acknowledgements
                        .map(
                          (a) =>
                            `${a.caregiverName} (${a.status} · ${formatRelativeAge(
                              a.createdAtUtc,
                              lang,
                              nowMs > 0 ? nowMs : undefined
                            )})`
                        )
                        .join(", ")}
                    </span>
                  </div>
                ) : (
                  <p className="font-bold text-[#9B1C1C]">
                    {isBn
                      ? "এখনো পরিবারের কেউ সাড়া নিশ্চিত করেননি — ডেলিভারি নিশ্চিত নয়।"
                      : "Unacknowledged — no family responder confirmed yet."}
                  </p>
                )}
                <p className="text-xs text-ink-secondary">
                  {isBn
                    ? "সাড়া জানানো হলে অ্যালার্ট বন্ধ হয় না — নিরাপদে পৌঁছালে তবেই সমাধান করুন।"
                    : "Acknowledging broadcasts to siblings & parent without closing the incident."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusyId(incident.id);
                    try {
                      await onAcknowledge(incident.id, "responding");
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="min-h-12 px-5 rounded-2xl bg-[#C84400] hover:bg-[#A83600] text-white font-extrabold text-sm cursor-pointer disabled:opacity-50"
                >
                  {dict.caregiver.sosResponding}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusyId(incident.id);
                    try {
                      await onResolve(incident.id);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="min-h-12 px-4 rounded-2xl bg-white border-2 border-[#FF5900] text-[#FF5900] font-bold text-sm hover:bg-[#EEF3F0] cursor-pointer disabled:opacity-50"
                >
                  {dict.caregiver.sosResolve}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
