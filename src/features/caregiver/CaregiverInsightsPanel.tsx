"use client";

import React, { useEffect, useState } from "react";
import {
  Calendar,
  ExternalLink,
  Mic,
  MoonStar,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import {
  buildSafeWhatsAppShareUrl,
  formatOptInBengaliCalendarLabel,
} from "@/lib/bengali-calendar";
import {
  readAccountOfflineQueue,
  replayCaregiverOfflineQueue,
  type QueuedCaregiverAction,
} from "@/lib/caregiver-offline-queue";
import type { CaregiverProfileBundle } from "@/lib/domain/caregiver-types";
import type { AppLanguage, CaregiverOverviewPayload } from "@/lib/domain/types";
import type { CaregiverInsightsResponse } from "@/lib/server/caregiver-insights-service";
import { useShongi } from "@/lib/store";
import type { CaregiverTab } from "./CaregiverShell";

export function CaregiverInsightsPanel({
  payload,
  bundle,
  selectedParentId,
  lang,
  onSelectTab,
  onSelectParent,
}: {
  payload: CaregiverOverviewPayload;
  bundle: CaregiverProfileBundle | null;
  selectedParentId: string;
  lang: AppLanguage;
  onSelectTab: (tab: CaregiverTab) => void;
  onSelectParent: (parentId: string) => void;
}) {
  const { notify, refreshSessionAndData } = useShongi();
  const isBn = lang === "bn";

  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [recognizedPreview, setRecognizedPreview] = useState<string | null>(
    null
  );
  const [result, setResult] = useState<CaregiverInsightsResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Offline queue visibility
  const [queued, setQueued] = useState<QueuedCaregiverAction[]>([]);
  const [replaying, setReplaying] = useState(false);

  // Safe WhatsApp / device share preview modal
  const [shareOpen, setShareOpen] = useState(false);
  const [shareText, setShareText] = useState("");

  useEffect(() => {
    const syncQueue = () => {
      setQueued(readAccountOfflineQueue(payload.profile.id));
    };
    const tId = setTimeout(syncQueue, 0);
    window.addEventListener("shongi:caregiver-queue-updated", syncQueue);
    window.addEventListener("online", syncQueue);
    return () => {
      clearTimeout(tId);
      window.removeEventListener("shongi:caregiver-queue-updated", syncQueue);
      window.removeEventListener("online", syncQueue);
    };
  }, [payload.profile.id, payload.serverTimestampUtc]);

  async function askInsights(customQuery?: string, explicitParentId?: string) {
    const q = (customQuery ?? query).trim();
    const targetParent =
      explicitParentId ??
      (selectedParentId !== "all" ? selectedParentId : null);
    setBusy(true);
    setErr(null);
    setRecognizedPreview(null);
    try {
      const res = await fetch("/api/caregiver/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: targetParent,
          query: q,
          lang,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as CaregiverInsightsResponse & {
        error?: string;
      };
      if (!res.ok) {
        setErr(
          data.error ||
            (isBn ? "সারাংশ তৈরি করা যায়নি।" : "Could not load briefing right now.")
        );
        return;
      }
      setResult(data);
    } catch {
      setErr(
        isBn
          ? "নেটওয়ার্ক সমস্যা — সংযোগ ফিরে এলে আবার চেষ্টা করুন।"
          : "Network error — please retry when reconnected."
      );
    } finally {
      setBusy(false);
    }
  }

  function handleVoiceInput() {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => {
            lang: string;
            interimResults: boolean;
            onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
            onerror: (() => void) | null;
            onend: (() => void) | null;
            start: () => void;
          };
          webkitSpeechRecognition?: new () => {
            lang: string;
            interimResults: boolean;
            onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
            onerror: (() => void) | null;
            onend: (() => void) | null;
            start: () => void;
          };
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => {
            lang: string;
            interimResults: boolean;
            onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
            onerror: (() => void) | null;
            onend: (() => void) | null;
            start: () => void;
          };
        }
      ).webkitSpeechRecognition;

    if (!SpeechRec) {
      notify(
        isBn
          ? "ভয়েস ইনপুট এই ব্রাউজারে নেই — নিচে টাইপ করে প্রশ্ন করুন।"
          : "Voice recognition unavailable here — please type your question below."
      );
      return;
    }

    const rec = new SpeechRec();
    rec.lang = isBn ? "bn-BD" : "en-US";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim() ?? "";
      if (transcript) {
        setQuery(transcript);
        // Always show recognized text for review BEFORE running any action!
        setRecognizedPreview(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  async function handleReplayQueue() {
    setReplaying(true);
    try {
      const res = await replayCaregiverOfflineQueue({
        activeAuthenticatedUserId: payload.profile.id,
      });
      setQueued(res.remaining);
      if (res.replayed > 0) {
        await refreshSessionAndData();
        notify(
          isBn
            ? `${res.replayed}টি অপেক্ষমাণ কাজ সিঙ্ক হয়েছে।`
            : `Synced ${res.replayed} queued action(s).`
        );
      }
    } finally {
      setReplaying(false);
    }
  }

  const firstParent =
    payload.parents.find((p) => p.guardian.id === selectedParentId) ??
    payload.parents[0] ??
    null;

  const bengaliCalLabel =
    bundle?.profile.bengaliCalendarOptIn && firstParent
      ? formatOptInBengaliCalendarLabel(firstParent.guardian.localDate, lang)
      : "";

  const ramadanOptIn = Boolean(bundle?.profile.ramadanRoutineOptIn);

  function openSafeSharePreview() {
    const safeSummary = result
      ? isBn
        ? `সঙ্গী পারিবারিক আপডেট (${result.selectedParentName || "পরিবার"}): ${result.answerBn}`
        : `Shongi family note (${result.selectedParentName || "Family"}): ${result.answerEn}`
      : isBn
        ? "সঙ্গীতে আমাদের পারিবারিক আপডেট দেখে নিন।"
        : "Checking in on our family schedule in Shongi.";
    setShareText(safeSummary);
    setShareOpen(true);
  }

  if (payload.availableParents.length === 0) return null;

  return (
    <section
      aria-label={isBn ? "সঙ্গী ইনসাইটস ও দৈনিক সারাংশ" : "Shongi Insights & Daily Briefing"}
      data-testid="caregiver-insights-panel"
      className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
    >
      {/* Opt-in Bengali Calendar & Ramadan Non-Medical Preferences Strip */}
      {(bengaliCalLabel || ramadanOptIn) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {bengaliCalLabel && (
            <span className="px-3 py-1 rounded-full bg-[#FFF7F1] border border-[#F3D9C4] text-[#C84400] font-bold inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              <span>{bengaliCalLabel}</span>
            </span>
          )}
          {ramadanOptIn && (
            <span className="px-3 py-1 rounded-full bg-[#F8F8F8] border border-[#EAEAEA] text-[#4D4D4D] font-semibold inline-flex items-center gap-1.5">
              <MoonStar className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>
                {isBn
                  ? "রমজানের অ-চিকিৎসা রুটিন চালু (ওষুধের সময় অপরিবর্তিত)"
                  : "Ramadan routine note active (medication schedules unchanged)"}
              </span>
            </span>
          )}
        </div>
      )}

      {/* Pending Offline Queue Banner (Account-Scoped) */}
      {queued.length > 0 && (
        <div
          role="status"
          className="rounded-[16px] bg-[#FFF6E5] border border-[#E6CE9A] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#5C3D00]"
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-4 w-4" />
            <span>
              {isBn
                ? `${queued.length}টি কাজ অফলাইন কিউতে অপেক্ষমাণ`
                : `${queued.length} low-risk action(s) waiting in your account offline queue`}
            </span>
          </span>
          <button
            type="button"
            disabled={replaying}
            onClick={() => void handleReplayQueue()}
            className="min-h-8 px-3 rounded-full bg-white border border-[#D4A64A] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{isBn ? "এখন সিঙ্ক করুন" : "Sync now"}</span>
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#C84400] flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#FF5900]" />
            <span>
              {isBn ? "সঙ্গী ইনসাইটস (শুধুমাত্র পাঠযোগ্য)" : "Shongi Insights · Read-only"}
            </span>
          </p>
          <h3 className="text-base sm:text-lg font-semibold text-[#191919] mt-0.5">
            {isBn
              ? "দৈনিক ও ৭ দিনের অনুমোদিত সারাংশ জিজ্ঞাসা করুন"
              : "Ask about today or the last 7 days (English, বাংলা, or Banglish)"}
          </h3>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void askInsights("")}
            className="min-h-10 px-3.5 rounded-[12px] bg-[#FFF1E6] text-[#C84400] text-xs font-bold cursor-pointer"
          >
            {isBn ? "৭ দিনের সারাংশ" : "7-day briefing"}
          </button>
          <button
            type="button"
            onClick={openSafeSharePreview}
            className="min-h-10 px-3 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5 text-[#FF5900]" />
            <span>{isBn ? "শেয়ার প্রিভিউ" : "Share preview"}</span>
          </button>
        </div>
      </div>

      {/* Quick Example Prompts (EN / BN / Banglish) */}
      <div className="flex flex-wrap gap-1.5">
        {(isBn
          ? [
              "গত সপ্তাহে খাবারের রেকর্ড কেমন ছিল?",
              "ডাক্তারের কাছে কে নিয়ে যাচ্ছেন?",
              "গতকাল থেকে কী পরিবর্তন হয়েছে?",
            ]
          : [
              "What changed since yesterday?",
              "Who is taking them to the doctor?",
              "Khabar record kemon chilo?",
            ]
        ).map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => {
              setQuery(prompt);
              void askInsights(prompt);
            }}
            className="min-h-9 px-3 rounded-full bg-[#F6F6F6] hover:bg-[#FFF1E6] border border-[#EAEAEA] text-xs font-semibold text-[#4D4D4D] cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Row with Typing + Voice Recognition Preview */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askInsights();
        }}
        className="flex flex-wrap sm:flex-nowrap items-center gap-2"
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            isBn
              ? "প্রশ্ন লিখুন (বাংলা, English বা Banglish)..."
              : "Ask in English, বাংলা, or Banglish..."
          }
          className="flex-1 min-w-[200px] min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3.5 text-xs sm:text-sm text-[#191919]"
        />
        <button
          type="button"
          onClick={handleVoiceInput}
          aria-label={isBn ? "ভয়েস প্রশ্ন" : "Speak question"}
          className={`min-h-11 min-w-11 rounded-[12px] border flex items-center justify-center cursor-pointer ${
            listening
              ? "bg-[#FF5900] text-white border-[#FF5900]"
              : "bg-[#F4F4F4] text-[#191919] border-[#EAEAEA]"
          }`}
        >
          <Mic className="h-4 w-4" />
        </button>
        <button
          type="submit"
          disabled={busy}
          className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{busy ? (isBn ? "খুঁজছি..." : "Checking...") : isBn ? "জিজ্ঞাসা" : "Ask"}</span>
        </button>
      </form>

      {recognizedPreview && (
        <p className="text-xs text-[#626262] bg-[#FFF7F1] border border-[#F3D9C4] rounded-xl px-3 py-2">
          {isBn
            ? `শনাক্তকৃত কথা: “${recognizedPreview}” — নিশ্চিত হলে জিজ্ঞাসা চাপুন।`
            : `Recognized speech: “${recognizedPreview}” — review and press Ask to continue.`}
        </p>
      )}

      {err && (
        <p role="alert" className="text-xs font-bold text-[#C62828]">
          {err}
        </p>
      )}

      {/* Result Card */}
      {result && (
        <div
          data-testid="insights-result"
          className="rounded-[18px] kivo-stipple border border-[#EAEAEA] p-4 space-y-2.5 text-xs sm:text-sm"
        >
          {result.status === "clarification_needed" ? (
            <div className="space-y-2">
              <p className="font-bold text-[#191919]">
                {isBn ? result.answerBn : result.answerEn}
              </p>
              <div className="flex flex-wrap gap-2">
                {(result.clarificationOptions ?? []).map((opt) => (
                  <button
                    key={opt.guardianId}
                    type="button"
                    onClick={() => {
                      onSelectParent(opt.guardianId);
                      void askInsights(query, opt.guardianId);
                    }}
                    className="min-h-10 px-3.5 rounded-[12px] bg-[#FF5900] text-white text-xs font-bold cursor-pointer"
                  >
                    {opt.displayName}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#626262]">
                <span className="font-bold text-[#C84400]">
                  {result.selectedParentName} · {result.dateRangeLabel}
                </span>
                <span>
                  {result.usedAiModel
                    ? isBn
                      ? "AI + যাচাইকৃত গণনা"
                      : "AI + verified counts"
                    : isBn
                      ? "যাচাইকৃত নির্ধারিত সারাংশ"
                      : "Verified deterministic summary"}
                </span>
              </div>

              <p className="font-semibold text-[#191919] leading-relaxed">
                {isBn ? result.answerBn : result.answerEn}
              </p>

              {(result.limitationNoticeEn || result.limitationNoticeBn) && (
                <p className="text-[11px] text-[#7A4F01]">
                  {isBn
                    ? result.limitationNoticeBn
                    : result.limitationNoticeEn}
                </p>
              )}

              {result.omittedNotes.length > 0 && (
                <p className="text-[11px] text-[#626262]">
                  {isBn ? "অন্তর্ভুক্ত নয়:" : "Not shared / omitted:"}{" "}
                  {result.omittedNotes.join(", ")}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {result.sources.map((src) => (
                  <button
                    key={src.label}
                    type="button"
                    onClick={() => onSelectTab(src.tab)}
                    className="min-h-8 px-2.5 rounded-full bg-white border border-[#EAEAEA] text-[11px] font-bold text-[#C84400] hover:border-[#FF5900] cursor-pointer"
                  >
                    {src.label} →
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Safe WhatsApp / Device Share Preview Modal */}
      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={isBn ? "নিরাপদ শেয়ার প্রিভিউ" : "Safe Share Preview"}
      >
        <div className="space-y-3 text-xs sm:text-sm">
          <p className="text-xs text-[#626262]">
            {isBn
              ? "পাঠানোর আগে লেখাটি যাচাই করুন। শুধুমাত্র অ-সংবেদনশীল টেক্সট বা সুরক্ষিত লিংক শেয়ার করুন এবং নিজে প্রাপক নির্বাচন করুন।"
              : "Review the text before opening WhatsApp or your share sheet. Share only user-approved non-sensitive text or protected links."}
          </p>
          <textarea
            rows={4}
            value={shareText}
            onChange={(e) => setShareText(e.target.value)}
            className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-3 text-xs sm:text-sm"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setShareOpen(false)}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <a
              href={buildSafeWhatsAppShareUrl(shareText)}
              target="_blank"
              rel="noreferrer"
              className="kivo-primary-cta min-h-11 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <span>{isBn ? "WhatsApp-এ খুলুন" : "Open in WhatsApp"}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </Modal>
    </section>
  );
}
