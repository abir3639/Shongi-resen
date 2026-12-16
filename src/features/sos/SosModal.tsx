"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  Droplet,
  ExternalLink,
  MapPin,
  Phone,
  Pill,
  Radio,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { speakBangla, stopBanglaSpeech } from "@/lib/bangla-voice";
import { safeTelHref } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  connectBluetoothHeartRateMonitor,
  isWebBluetoothSupported,
} from "@/lib/sos/bluetooth-hr";
import { useShongi } from "@/lib/store";
import { formatRelativeAge } from "@/lib/timezone";

export function SosModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    sessionProfile,
    guardianData,
    triggerSos,
    cancelSos,
    resolveSos,
    refreshSessionAndData,
    notify,
  } = useShongi();

  const lang = sessionProfile?.language ?? "en";
  const isBn = lang === "bn";
  const dict = t(lang);

  const activeIncident = guardianData?.activeSos ?? null;
  const activeIncidentId = activeIncident?.id ?? null;
  const activeIncidentStatus = activeIncident?.status ?? null;
  const emergencyContacts = guardianData?.emergencyContacts ?? [];
  const medicalProfile = guardianData?.medicalProfile;
  const latestSavedHr =
    activeIncident?.latestHeartRate ?? guardianData?.latestHeartRate ?? null;

  const [activating, setActivating] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [gpsConsent, setGpsConsent] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<
    "idle" | "watching" | "denied" | "unsupported"
  >("idle");
  const [btStatus, setBtStatus] = useState<string | null>(null);
  const [manualBpmInput, setManualBpmInput] = useState("");
  const [nowMs, setNowMs] = useState<number>(0);

  const watchIdRef = useRef<number | null>(null);
  const btDisconnectRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      clearTimeout(init);
      clearInterval(id);
    };
  }, []);

  function stopLocationWatch() {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      "geolocation" in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsStatus("idle");
  }

  useEffect(() => {
    if (!open || !activeIncidentId || activeIncidentStatus !== "active") {
      if (watchIdRef.current !== null) {
        stopLocationWatch();
      }
      return;
    }

    if (!gpsConsent) return;

    if (
      typeof window === "undefined" ||
      !window.isSecureContext ||
      !("geolocation" in navigator)
    ) {
      const id = setTimeout(() => setGpsStatus("unsupported"), 0);
      return () => clearTimeout(id);
    }

    const startId = setTimeout(() => setGpsStatus("watching"), 0);
    const wid = navigator.geolocation.watchPosition(
      (pos) => {
        void fetch(`/api/sos/${activeIncidentId}/location`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source: "live_gps",
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracyMeters: Math.round(pos.coords.accuracy),
            capturedAtUtc: new Date(pos.timestamp).toISOString(),
          }),
        }).then(() => refreshSessionAndData());
      },
      () => {
        setGpsStatus("denied");
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
    );
    watchIdRef.current = wid;

    return () => {
      clearTimeout(startId);
      navigator.geolocation.clearWatch(wid);
      watchIdRef.current = null;
    };
  }, [activeIncidentId, activeIncidentStatus, gpsConsent, open, refreshSessionAndData]);

  useEffect(() => {
    return () => {
      stopLocationWatch();
      btDisconnectRef.current?.();
      stopBanglaSpeech();
    };
  }, []);

  async function handleActivate(isTest = false) {
    setActivating(true);
    setActivationError(null);
    try {
      const incident = await triggerSos({ isTest });
      if (incident && !isTest) {
        speakBangla(
          "জরুরি এস ও এস পাঠানো হয়েছে। অনুগ্রহ করে শান্ত থাকুন।"
        );
      }
    } catch (err) {
      setActivationError(
        err instanceof Error
          ? err.message
          : "Could not reach server. Please call 999 or family directly."
      );
    } finally {
      setActivating(false);
    }
  }

  async function handleCancelAccidental() {
    if (!activeIncident) return;
    stopLocationWatch();
    setGpsConsent(false);
    await cancelSos(activeIncident.id);
    notify(
      isBn
        ? "জরুরি SOS বাতিল করা হয়েছে।"
        : "Emergency SOS cancelled."
    );
  }

  async function handleResolve() {
    if (!activeIncident) return;
    stopLocationWatch();
    setGpsConsent(false);
    await resolveSos(activeIncident.id);
    notify(isBn ? "সমাধান চিহ্নিত হয়েছে।" : "Incident marked resolved.");
  }

  async function handleConnectBluetoothHr() {
    setBtStatus(null);
    try {
      const conn = await connectBluetoothHeartRateMonitor(
        (reading) => {
          setBtStatus(`${reading.deviceName}: ${reading.bpm} BPM`);
          const endpoint = activeIncident
            ? `/api/sos/${activeIncident.id}/heart-rate`
            : "/api/sos";
          const method = activeIncident ? "POST" : "PUT";
          void fetch(endpoint, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...reading,
              source: "bluetooth_hr",
            }),
          }).then(() => refreshSessionAndData());
        },
        () => {
          setBtStatus(
            isBn
              ? "ব্লুটুথ সেন্সর সংযোগ বিচ্ছিন্ন হয়েছে"
              : "Bluetooth HR sensor disconnected"
          );
        }
      );
      btDisconnectRef.current = conn.disconnect;
      setBtStatus(
        isBn
          ? `যুক্ত হয়েছে: ${conn.deviceName}`
          : `Connected: ${conn.deviceName}`
      );
    } catch (err) {
      setBtStatus(
        err instanceof Error ? err.message : "Bluetooth connection failed."
      );
    }
  }

  async function handleManualHrSubmit(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(manualBpmInput);
    if (!Number.isFinite(val) || val < 25 || val > 250) return;
    const endpoint = activeIncident
      ? `/api/sos/${activeIncident.id}/heart-rate`
      : "/api/sos";
    const method = activeIncident ? "POST" : "PUT";
    await fetch(endpoint, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bpm: Math.round(val),
        source: "manual",
        deviceName: "Manual entry",
        measuredAtUtc: new Date().toISOString(),
      }),
    });
    setManualBpmInput("");
    await refreshSessionAndData();
  }

  const mapsUrl = activeIncident?.latestLocation
    ? `https://www.google.com/maps?q=${activeIncident.latestLocation.lat},${activeIncident.latestLocation.lng}`
    : null;

  return (
    <Modal open={open} onClose={onClose} title={dict.sos.title}>
      <div className="space-y-4">
        {/* Always-prominent Direct Calling (works even offline or unconnected) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="tel:999"
            className="min-h-14 rounded-2xl bg-[#C62828] hover:bg-[#A61E1E] text-white font-bold text-base px-4 py-3 flex items-center justify-center gap-2 text-center shadow-sm"
          >
            <Phone className="h-5 w-5 shrink-0" />
            <span>{dict.sos.call999}</span>
          </a>

          {emergencyContacts[0] && safeTelHref(emergencyContacts[0].phone) ? (
            <a
              href={safeTelHref(emergencyContacts[0].phone)}
              className="min-h-14 rounded-2xl bg-brand hover:bg-brand-hover text-white font-bold text-base px-4 py-3 flex items-center justify-center gap-2 text-center shadow-sm"
            >
              <Phone className="h-5 w-5 shrink-0" />
              <span className="truncate">
                {isBn ? "কল করুন" : "Call"} {emergencyContacts[0].name}
              </span>
            </a>
          ) : (
            <div className="min-h-14 rounded-2xl bg-canvas border border-border-soft px-4 py-2.5 flex items-center justify-center text-xs sm:text-sm text-ink-secondary text-center">
              {isBn
                ? "প্রোফাইলে জরুরি যোগাযোগ নম্বর যোগ করুন"
                : "Add a trusted phone number in Profile"}
            </div>
          )}
        </div>

        {/* Active Incident vs Ready-to-Activate */}
        {!activeIncident ? (
          <div className="rounded-2xl bg-danger-soft border border-danger/25 p-4 space-y-3">
            <p className="text-sm sm:text-base text-ink font-semibold leading-relaxed">
              {isBn
                ? "প্রকৃত বাটনে চাপ দিলে আপনার অনুমোদিত পরিবারের সদস্যদের কাছে এখনই জরুরি সতর্কতা পাঠানো হবে।"
                : "Pressing Activate Emergency SOS immediately alerts your approved family caregivers. Opening this window never sends an alert on its own."}
            </p>

            {activationError && (
              <div
                role="alert"
                className="rounded-xl bg-white border border-danger text-danger p-3 text-sm font-bold"
              >
                {activationError}
              </div>
            )}

            <button
              type="button"
              disabled={activating || sessionProfile?.role !== "guardian"}
              onClick={() => void handleActivate(false)}
              className="w-full min-h-14 rounded-2xl bg-[#C62828] hover:bg-[#A61E1E] text-white font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <ShieldAlert className="h-6 w-6 shrink-0" />
              <span>{activating ? dict.sos.sending : dict.sos.activateBtn}</span>
            </button>

            {sessionProfile?.role === "guardian" && (
              <button
                type="button"
                disabled={activating}
                onClick={() => void handleActivate(true)}
                className="w-full min-h-12 rounded-2xl bg-surface border border-border-soft text-ink font-bold text-sm flex items-center justify-center gap-2 hover:bg-canvas cursor-pointer"
              >
                <span>{dict.sos.testBtn}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Server Incident Status */}
            <div
              role="alert"
              className="rounded-2xl bg-[#C62828] text-white p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-extrabold text-base">
                  <Radio className="h-5 w-5 shrink-0" />
                  <span>
                    {activeIncident.isTest
                      ? isBn
                        ? "টেস্ট SOS সক্রিয় (বাস্তব পরিচিতিতে পাঠানো হয়নি)"
                        : "Test Mode SOS Active (no real contacts notified)"
                      : dict.sos.serverAccepted}
                  </span>
                </span>
                <span className="text-xs font-bold bg-white/20 px-2.5 py-1 rounded-full">
                  {formatRelativeAge(activeIncident.triggeredAtUtc, lang)}
                </span>
              </div>

              {activeIncident.acknowledgements.length > 0 ? (
                <div className="rounded-xl bg-white/15 p-2.5 text-sm font-bold flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>
                    {dict.sos.acknowledgedBy}:{" "}
                    {activeIncident.acknowledgements
                      .map((a) => a.caregiverName)
                      .join(", ")}
                  </span>
                </div>
              ) : activeIncident.notifiedRecipientCount === 0 &&
                !activeIncident.isTest ? (
                <p className="text-xs sm:text-sm bg-white/15 rounded-xl p-2.5 font-semibold">
                  {dict.sos.noRecipients}
                </p>
              ) : (
                <p className="text-xs sm:text-sm opacity-95">
                  {isBn
                    ? `সার্ভারে সংরক্ষিত হয়েছে (${activeIncident.notifiedRecipientCount} জন অনুমোদিত সদস্যকে জানানো হয়েছে — কেউ এখনো নিশ্চিত করেননি)।`
                    : `Recorded on server (${activeIncident.notifiedRecipientCount} approved recipient${activeIncident.notifiedRecipientCount === 1 ? "" : "s"} notified — awaiting human response).`}
                </p>
              )}
            </div>

            {/* Accidental Alert Cancel + Resolve */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleCancelAccidental()}
                className="min-h-13 rounded-2xl bg-surface border-2 border-danger text-danger font-extrabold text-sm px-4 flex items-center justify-center gap-2 hover:bg-danger-soft cursor-pointer"
              >
                <XCircle className="h-5 w-5 shrink-0" />
                <span>{dict.sos.cancelAccidental}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleResolve()}
                className="min-h-13 rounded-2xl bg-brand text-white font-bold text-sm px-4 flex items-center justify-center gap-2 hover:bg-brand-hover cursor-pointer"
              >
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>{dict.sos.resolveBtn}</span>
              </button>
            </div>

            {/* Explicit GPS Consent & Freshness */}
            <div className="rounded-2xl bg-canvas border border-border-soft p-3.5 space-y-2.5 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0">
                  <MapPin className="h-5 w-5 text-danger shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold text-ink">
                      {activeIncident.latestLocation
                        ? `${
                            activeIncident.latestLocation.source === "live_gps"
                              ? isBn
                                ? "লাইভ জিপিএস অবস্থান"
                                : "Live GPS fix"
                              : isBn
                                ? "সর্বশেষ জানা অবস্থান"
                                : "Last known location"
                          } · ${formatRelativeAge(
                            activeIncident.latestLocation.capturedAtUtc,
                            lang
                          )}`
                        : isBn
                          ? "লাইভ জিপিএস বন্ধ আছে"
                          : "Live GPS off"}
                    </p>
                    {activeIncident.latestLocation && (
                      <p className="text-xs text-ink-secondary">
                        {activeIncident.latestLocation.lat.toFixed(4)},{" "}
                        {activeIncident.latestLocation.lng.toFixed(4)}
                        {activeIncident.latestLocation.accuracyMeters != null
                          ? ` (±${Math.round(activeIncident.latestLocation.accuracyMeters)}m)`
                          : ""}
                      </p>
                    )}
                    <p className="text-xs text-ink-muted mt-0.5 break-words">
                      {isBn ? "সংরক্ষিত বাড়ির ঠিকানা: " : "Saved home address: "}
                      {activeIncident.savedHomeAddressSnapshot ||
                        (isBn ? "দেওয়া হয়নি" : "Not set")}
                    </p>
                  </div>
                </div>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-11 px-3 rounded-full bg-surface border border-border-soft text-xs font-bold text-brand inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Map</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={gpsConsent}
                  onChange={(e) => setGpsConsent(e.target.checked)}
                  className="h-5 w-5 accent-[#FF5900]"
                />
                <span className="text-xs sm:text-sm font-semibold text-ink">
                  {isBn
                    ? "অ্যাপ খোলা থাকা অবস্থায় লাইভ GPS অবস্থান শেয়ার করুন"
                    : "Share live browser GPS while this alert is active"}
                </span>
              </label>

              {gpsStatus === "denied" && (
                <p className="text-xs text-danger font-semibold">
                  {isBn
                    ? "লোকেশন অনুমতি পাওয়া যায়নি — কেবল সংরক্ষিত বাড়ির ঠিকানা দেখানো হচ্ছে।"
                    : "Location permission denied. Only saved home address is shown."}
                </p>
              )}
              {gpsStatus === "unsupported" && (
                <p className="text-xs text-ink-secondary">
                  {isBn
                    ? "সুরক্ষিত সংযোগ (HTTPS) ছাড়া লাইভ GPS কাজ করে না।"
                    : "Browser geolocation requires a secure context (HTTPS or localhost)."}
                </p>
              )}
            </div>

            {/* Medical Snapshot */}
            <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-surface border border-border-soft p-3">
                <p className="font-bold text-ink-muted flex items-center gap-1">
                  <Droplet className="h-3.5 w-3.5 text-danger" />
                  <span>{isBn ? "রক্তের গ্রুপ" : "Blood Group"}</span>
                </p>
                <p className="text-base font-extrabold text-ink mt-0.5">
                  {medicalProfile?.bloodGroup || (isBn ? "দেওয়া হয়নি" : "Not set")}
                </p>
              </div>
              <div className="rounded-xl bg-surface border border-border-soft p-3">
                <p className="font-bold text-ink-muted flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 text-accent" />
                  <span>{isBn ? "অ্যালার্জি" : "Allergies"}</span>
                </p>
                <p className="font-bold text-ink mt-0.5 break-words">
                  {medicalProfile?.allergies.join(", ") ||
                    (isBn ? "নেই" : "None listed")}
                </p>
              </div>
            </div>

            {activeIncident.activeMedsSnapshot.length > 0 && (
              <div className="rounded-xl bg-surface border border-border-soft p-3 text-xs space-y-1">
                <p className="font-bold text-ink-muted flex items-center gap-1">
                  <Pill className="h-3.5 w-3.5 text-brand" />
                  <span>{isBn ? "চলমান ওষুধ" : "Active Medicines"}</span>
                </p>
                {activeIncident.activeMedsSnapshot.map((m, i) => (
                  <p key={`${m.label}-${i}`} className="font-medium text-ink">
                    • {m.label} ({m.genericName}) — {m.dosage}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Real Heart Rate Section (available before and during SOS for testing) */}
        {sessionProfile?.role === "guardian" && (
          <div className="rounded-2xl bg-canvas border border-border-soft p-3.5 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-brand" />
                <span className="font-bold text-ink">
                  {isBn ? "হৃদস্পন্দন (Pulse)" : "Heart Rate Sensor"}
                </span>
              </div>
              <span className="text-xs font-semibold text-ink-secondary">
                {latestSavedHr
                  ? (() => {
                      const ageMs =
                        nowMs > 0
                          ? nowMs - Date.parse(latestSavedHr.measuredAtUtc)
                          : 0;
                      const isStale = ageMs >= 120_000;
                      const sourceLabel =
                        latestSavedHr.source === "manual"
                          ? isBn
                            ? "ম্যানুয়াল এন্ট্রি"
                            : "Manual entry"
                          : isStale
                            ? isBn
                              ? "পুরোনো ব্লুটুথ HR"
                              : "Stale Bluetooth HR"
                            : isBn
                              ? "সাম্প্রতিক ব্লুটুথ HR"
                              : "Recent Bluetooth HR";
                      return `${latestSavedHr.bpm} BPM · ${sourceLabel} · ${formatRelativeAge(
                        latestSavedHr.measuredAtUtc,
                        lang,
                        nowMs > 0 ? nowMs : undefined
                      )}`;
                    })()
                  : isBn
                    ? "উপলব্ধ নয় (কোনো সেন্সর যুক্ত নেই)"
                    : "Unavailable"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isWebBluetoothSupported() ? (
                <button
                  type="button"
                  onClick={() => void handleConnectBluetoothHr()}
                  className="min-h-11 px-3.5 rounded-full bg-surface border border-border-soft text-xs font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Bluetooth className="h-4 w-4 text-brand" />
                  <span>
                    {isBn
                      ? "ব্লুটুথ হার্ট রেট পরীক্ষা/সংযুক্ত করুন"
                      : "Pair & Test Bluetooth HR"}
                  </span>
                </button>
              ) : (
                <span className="text-xs text-ink-secondary">
                  {isBn
                    ? "ওয়েব ব্লুটুথের জন্য Chrome/Edge (HTTPS/localhost) ও HR ডিভাইস প্রয়োজন।"
                    : "Web Bluetooth HR requires supported Chrome/Edge over HTTPS/localhost."}
                </span>
              )}

              <form
                onSubmit={(e) => void handleManualHrSubmit(e)}
                className="flex items-center gap-1.5 flex-1 min-w-[160px]"
              >
                <input
                  type="number"
                  inputMode="numeric"
                  min={25}
                  max={250}
                  value={manualBpmInput}
                  onChange={(e) => setManualBpmInput(e.target.value)}
                  placeholder={isBn ? "ম্যানুয়াল BPM" : "Manual BPM"}
                  aria-label={isBn ? "ম্যানুয়াল হৃদস্পন্দন BPM" : "Manual BPM"}
                  className="min-h-11 flex-1 min-w-0 max-w-36 rounded-full bg-surface border border-border-soft px-3 text-sm font-semibold text-ink"
                />
                <button
                  type="submit"
                  className="min-h-11 px-3 rounded-full bg-brand text-white text-xs font-bold cursor-pointer"
                >
                  {isBn ? "যোগ" : "Log"}
                </button>
              </form>
            </div>
            {btStatus && (
              <p className="text-xs text-ink-secondary">{btStatus}</p>
            )}
          </div>
        )}

        <p className="text-xs text-ink-muted flex items-start gap-2 leading-relaxed">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{dict.sos.disclaimer}</span>
        </p>
      </div>
    </Modal>
  );
}
