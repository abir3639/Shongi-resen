"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  PhoneCall,
  ShieldAlert,
  UserCheck,
  Users,
} from "lucide-react";
import type { SosCoordinationEventType } from "@/lib/domain/caregiver-types";
import type { AppLanguage, SosIncident } from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import { t } from "@/lib/i18n";
import { formatRelativeAge, formatTimeInTimezone } from "@/lib/timezone";

function labelEventType(
  type: SosCoordinationEventType,
  isBn: boolean
): string {
  switch (type) {
    case "created":
      return isBn ? "SOS শুরু হয়েছে" : "SOS triggered";
    case "acknowledged":
      return isBn ? "দেখেছেন ও সাড়া দিয়েছেন" : "Acknowledged";
    case "responder_accepted":
      return isBn ? "প্রধান দায়িত্ব নিয়েছেন" : "Accepted lead response";
    case "contact_attempt":
      return isBn ? "ফোন করার চেষ্টা করেছেন" : "Attempted to call parent";
    case "confirmed_contact":
      return isBn ? "অভিভাবকের সাথে যোগাযোগ নিশ্চিত" : "Confirmed contact with parent";
    case "local_help_requested":
      return isBn ? "স্থানীয় সহায়তার অনুরোধ করা হয়েছে" : "Requested local family/neighbor help";
    case "handover_requested":
      return isBn ? "দায়িত্ব হস্তান্তরের অনুরোধ" : "Requested response handover";
    case "handover_accepted":
      return isBn ? "দায়িত্ব গ্রহণ করেছেন" : "Accepted response handover";
    case "resolved":
      return isBn ? "সমাধান নিশ্চিত হয়েছে" : "Resolved";
    case "cancelled":
      return isBn ? "বাতিল করা হয়েছে" : "Cancelled";
  }
}

export function CaregiverSosPanel({
  incidents,
  currentUserId = "",
  caregiverTz = "Asia/Dhaka",
  lang,
  nowMs,
  onAcknowledge,
  onCoordinate,
  onResolve,
}: {
  incidents: SosIncident[];
  currentUserId?: string;
  caregiverTz?: string;
  lang: AppLanguage;
  nowMs: number;
  onAcknowledge: (
    incidentId: string,
    status: "responding" | "arrived" | "called"
  ) => Promise<void>;
  onCoordinate?: (
    incidentId: string,
    action:
      | "responder_accepted"
      | "contact_attempt"
      | "confirmed_contact"
      | "local_help_requested"
      | "handover_requested"
      | "handover_accepted",
    note?: string
  ) => Promise<void>;
  onResolve: (incidentId: string) => Promise<void>;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorByIncident, setErrorByIncident] = useState<Record<string, string>>(
    {}
  );
  const isBn = lang === "bn";
  const dict = t(lang);

  if (incidents.length === 0) return null;

  async function runCoordinate(
    incidentId: string,
    action:
      | "responder_accepted"
      | "contact_attempt"
      | "confirmed_contact"
      | "local_help_requested"
      | "handover_requested"
      | "handover_accepted",
    note?: string
  ) {
    const key = `${incidentId}:${action}`;
    setBusyKey(key);
    setErrorByIncident((prev) => ({ ...prev, [incidentId]: "" }));
    try {
      if (onCoordinate) {
        await onCoordinate(incidentId, action, note);
      } else {
        const res = await fetch(`/api/sos/${incidentId}/coordinate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, note }),
        });
        if (!res.ok) {
          const d = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            d.error ||
              (isBn ? "সাড়া সংরক্ষণ করা যায়নি।" : "Could not record coordination step.")
          );
        }
      }
    } catch (e) {
      setErrorByIncident((prev) => ({
        ...prev,
        [incidentId]:
          e instanceof Error
            ? e.message
            : isBn
              ? "সমন্বয় সংরক্ষণ করা যায়নি — সরাসরি ফোন করুন।"
              : "Could not confirm server update — direct calling remains available.",
      }));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section
      aria-label={isBn ? "সক্রিয় জরুরি এসওএস" : "Active Emergency SOS"}
      className="space-y-4"
    >
      {incidents.length > 1 && (
        <div
          role="alert"
          className="rounded-[18px] bg-[#9B1C1C] text-white px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-2"
        >
          <span>
            {isBn
              ? `${incidents.length}টি সক্রিয় জরুরি SOS সতর্কতা একসাথে চলছে — প্রতিটি আলাদাভাবে পরিচালনা করুন।`
              : `${incidents.length} simultaneous active SOS alerts — coordinate each parent individually below.`}
          </span>
        </div>
      )}

      {incidents.map((incident, idx) => {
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

        const isBusy = Boolean(busyKey?.startsWith(`${incident.id}:`));
        const errMsg = errorByIncident[incident.id];
        const isCurrentUserLeading =
          Boolean(currentUserId) &&
          incident.activeResponderId === currentUserId;
        const someoneElseLeading =
          Boolean(incident.activeResponderId) && !isCurrentUserLeading;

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
                    {incidents.length > 1 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#C62828] text-white text-xs font-extrabold">
                        {isBn
                          ? `সতর্কতা ${idx + 1}/${incidents.length}`
                          : `Alert ${idx + 1} of ${incidents.length}`}
                      </span>
                    )}
                    {incident.isTest && (
                      <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#C62828] text-[#C62828] text-xs font-extrabold">
                        {isBn ? "টেস্ট মোড" : "TEST MODE"}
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
                    )}{" "}
                    (
                    {formatTimeInTimezone(
                      incident.triggeredAtUtc,
                      caregiverTz,
                      lang
                    )}
                    )
                  </p>
                </div>
              </div>

              {/* Direct calling — ALWAYS accessible even when offline */}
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

            {/* Lead Responder Status Strip */}
            <div className="rounded-2xl bg-white border border-[#F2D0D0] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              {incident.activeResponderName ? (
                <p className="font-bold text-[#191919] flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#FF5900] shrink-0" />
                  <span>
                    {isBn
                      ? `প্রধান সাড়াদানকারী: ${incident.activeResponderName}`
                      : `Lead responder: ${incident.activeResponderName}`}
                  </span>
                </p>
              ) : (
                <p className="font-bold text-[#9B1C1C]">
                  {isBn
                    ? "এখনো কেউ প্রধান দায়িত্ব নেননি — নিচে ট্যাপ করে দায়িত্ব নিন।"
                    : "No lead responder assigned yet — accept response below so siblings know you're handling it."}
                </p>
              )}
              <span className="text-[11px] font-semibold text-[#626262]">
                {isBn
                  ? "অ্যাপ খুললেই SOS বন্ধ হয় না"
                  : "Opening the app never auto-resolves SOS"}
              </span>
            </div>

            {errMsg && (
              <p
                role="alert"
                className="rounded-xl bg-[#9B1C1C] text-white px-3.5 py-2.5 text-xs font-bold"
              >
                {errMsg}
              </p>
            )}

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
                      ? "অভিভাবক অবস্থান শেয়ার করেননি — কোনো ব্যাকগ্রাউন্ড ট্র্যাকিং নেই।"
                      : "Location not explicitly shared — Shongi never runs background tracking."}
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
                    <span>
                      {isBn
                        ? "হৃদস্পন্দন ও মেডিকেল তথ্য"
                        : "Pulse & Medical Summary"}
                    </span>
                  </span>
                </div>

                <p className="font-semibold text-ink">
                  {hr ? (
                    <>
                      <span className="text-lg font-extrabold">
                        {hr.bpm} BPM
                      </span>{" "}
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
                      {isBn
                        ? "হৃদস্পন্দন: উপলব্ধ নয়"
                        : "Heart rate: Unavailable"}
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

            {/* Coordination Controls */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!someoneElseLeading ? (
                <button
                  type="button"
                  disabled={isBusy}
                  data-testid={`sos-accept-${incident.id}`}
                  onClick={() =>
                    void runCoordinate(incident.id, "responder_accepted")
                  }
                  className="min-h-12 px-4 rounded-2xl bg-[#C84400] hover:bg-[#A83600] text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>
                    {isCurrentUserLeading
                      ? isBn
                        ? "আপনি প্রধান দায়িত্বে আছেন"
                        : "You are leading"
                      : dict.caregiver.sosResponding}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void runCoordinate(
                      incident.id,
                      "handover_accepted",
                      isBn ? "দায়িত্ব বুঝে নিচ্ছি" : "Taking over response"
                    )
                  }
                  className="min-h-12 px-4 rounded-2xl bg-[#191919] hover:bg-[#333333] text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowRightLeft className="h-4 w-4" />
                  <span>
                    {isBn ? "দায়িত্ব বুঝে নিন (হ্যান্ডওভার)" : "Take over (Handover)"}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runCoordinate(
                    incident.id,
                    "contact_attempt",
                    isBn ? "অভিভাবকের ফোনে কল করা হয়েছে" : "Called parent phone"
                  )
                }
                className="min-h-12 px-3.5 rounded-2xl bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-[#191919] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <PhoneCall className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>{isBn ? "কলের চেষ্টা লগ" : "Log call attempt"}</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runCoordinate(
                    incident.id,
                    "confirmed_contact",
                    isBn ? "অভিভাবকের সাথে সরাসরি কথা হয়েছে" : "Spoke directly with parent"
                  )
                }
                className="min-h-12 px-3.5 rounded-2xl bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-[#191919] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>{isBn ? "যোগাযোগ নিশ্চিত" : "Confirmed contact"}</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runCoordinate(
                    incident.id,
                    "local_help_requested",
                    isBn
                      ? "কাছের পরিবার/প্রতিবেশীকে খোঁজ নিতে বলা হয়েছে"
                      : "Asked nearby family/neighbor to check in"
                  )
                }
                className="min-h-12 px-3.5 rounded-2xl bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-[#191919] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Users className="h-3.5 w-3.5 text-[#FF5900]" />
                <span>{isBn ? "স্থানীয় সহায়তা চেয়েছি" : "Local help requested"}</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setBusyKey(`${incident.id}:ack`);
                  try {
                    await onAcknowledge(incident.id, "responding");
                  } finally {
                    setBusyKey(null);
                  }
                }}
                className="min-h-12 px-3.5 rounded-2xl bg-white border border-[#EAEAEA] text-[#191919] font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {dict.caregiver.acknowledge}
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  const ok = window.confirm(
                    isBn
                      ? "নিশ্চিত করুন যে অভিভাবক নিরাপদ আছেন এবং জরুরি SOS বন্ধ করতে চান?"
                      : "Confirm your parent is safe and mark this SOS resolved?"
                  );
                  if (!ok) return;
                  setBusyKey(`${incident.id}:resolve`);
                  try {
                    await onResolve(incident.id);
                  } finally {
                    setBusyKey(null);
                  }
                }}
                className="min-h-12 px-4 rounded-2xl bg-white border-2 border-[#FF5900] text-[#FF5900] font-bold text-xs sm:text-sm hover:bg-[#FFF5EC] cursor-pointer disabled:opacity-50"
              >
                {dict.caregiver.sosResolve}
              </button>
            </div>

            {/* Timestamped Event History */}
            {(incident.coordinationEvents?.length ?? 0) > 0 && (
              <div className="rounded-2xl bg-white border border-[#F2D0D0] p-3.5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#7F1D1D]">
                  {isBn ? "সমন্বয় ইতিহাস" : "Coordination log"}
                </p>
                <ol className="space-y-1.5 text-xs">
                  {incident.coordinationEvents!.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-[#191919]"
                    >
                      <span>
                        <strong>{ev.actorName}</strong> ·{" "}
                        {labelEventType(ev.eventType, isBn)}
                        {ev.note ? ` — ${ev.note}` : ""}
                      </span>
                      <span className="text-[11px] text-[#626262]">
                        {formatTimeInTimezone(
                          ev.createdAtUtc,
                          caregiverTz,
                          lang
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
