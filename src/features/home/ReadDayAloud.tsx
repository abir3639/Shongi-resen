"use client";

import React, { useEffect, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import { useShongi } from "@/lib/store";
import { formatTimeInTimezone } from "@/lib/timezone";

export function ReadDayAloudButton({ className = "" }: { className?: string }) {
  const { state, sessionProfile, guardianData, notify } = useShongi();
  const [speaking, setSpeaking] = useState(false);
  const lang = state.profile.language;
  const tz = sessionProfile?.timezone ?? "Asia/Dhaka";

  useEffect(() => {
    return () => {
      stopBanglaSpeech();
    };
  }, []);

  function buildScheduleSpeech(): string {
    const doses = guardianData?.doses ?? [];
    const meals = guardianData?.meals ?? [];
    const nextCall = guardianData?.scheduledCalls[0] ?? state.calls[0];
    const displayName = sessionProfile?.displayName || state.profile.name || "Friend";

    if (lang === "bn") {
      const medLines = doses.length
        ? doses.map((d) => {
            const timeStr = formatTimeInTimezone(d.scheduledForUtc, tz, "bn");
            const statusStr =
              d.derivedState === "confirmed"
                ? "নেওয়া হয়েছে"
                : d.derivedState === "skipped"
                  ? "বাদ দেওয়া হয়েছে"
                  : d.derivedState === "snoozed"
                    ? "কিছুক্ষণ পর নেওয়া হবে"
                    : "এখনো বাকি আছে";
            return `${timeStr} এ ${d.labelSnapshot}, ${statusStr}`;
          })
        : ["আজ কোনো ওষুধ নির্ধারিত নেই"];

      const mealLine = meals.length
        ? `আজ ${meals.length} বেলা খাবারের তথ্য সংরক্ষিত হয়েছে।`
        : "আজ এখনো কোনো খাবারের তথ্য লেখা হয়নি।";

      const callLine = nextCall
        ? `পরবর্তী যোগাযোগ: ${nextCall.contactName}।`
        : "";
      return `নমস্কার ${displayName}। আজ আপনার ওষুধের তালিকা: ${medLines.join(
        "। "
      )}। ${mealLine} ${callLine}`;
    }

    const medLines = doses.length
      ? doses.map((d) => {
          const timeStr = formatTimeInTimezone(d.scheduledForUtc, tz, "en");
          const statusStr =
            d.derivedState === "confirmed"
              ? "already confirmed"
              : d.derivedState === "skipped"
                ? "skipped"
                : d.derivedState === "snoozed"
                  ? "snoozed for later"
                  : "still scheduled";
          return `${d.labelSnapshot} at ${timeStr}, ${statusStr}`;
        })
      : ["No medicines are scheduled yet today"];

    const mealLine = meals.length
      ? `${meals.length} meal check-in${meals.length === 1 ? "" : "s"} recorded today.`
      : "No meals have been logged yet today.";

    const callLine = nextCall
      ? `Next planned contact is with ${nextCall.contactName}.`
      : "No upcoming family calls scheduled.";
    return `Hello ${displayName}. Here is your day summary. ${medLines.join(
      ". "
    )}. ${mealLine} ${callLine}`;
  }

  function handleToggleSpeech() {
    if (speaking) {
      stopBanglaSpeech();
      setSpeaking(false);
      return;
    }

    setSpeaking(true);
    speakWarmFemaleVoice(buildScheduleSpeech(), {
      lang,
      rate: 0.94,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => {
        setSpeaking(false);
        notify("Audio unavailable on this device. Your schedule is shown on screen.");
      },
    });
  }

  return (
    <button
      type="button"
      onClick={handleToggleSpeech}
      className={`min-h-12 px-4 rounded-2xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
        speaking
          ? "bg-brand text-white border-brand"
          : "bg-surface border-border-soft text-ink hover:bg-peach-soft"
      } ${className}`}
    >
      {speaking ? (
        <>
          <Square className="h-4 w-4 fill-current shrink-0" />
          <span>{lang === "bn" ? "পড়া থামান" : "Stop reading"}</span>
        </>
      ) : (
        <>
          <Volume2 className="h-4 w-4 text-brand shrink-0" />
          <span>
            {lang === "bn" ? "আমার দিনটি পড়ে শোনাও" : "Read my day aloud"}
          </span>
        </>
      )}
    </button>
  );
}
