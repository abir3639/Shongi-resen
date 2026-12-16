"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Brain,
  ChevronDown,
  ChevronUp,
  Info,
  Keyboard,
  Mic,
  Pause,
  Phone,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type {
  AddaHubPayload,
  CompanionMemoryRecord,
  CompanionVisualState,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import styles from "./AddaTheme.module.css";
import { COMPANION_META, CompanionCharacter } from "./CompanionCharacter";

type ConversationStage =
  | "ready"
  | "requesting_mic"
  | "listening"
  | "processing"
  | "speaking"
  | "paused"
  | "completed"
  | "offline"
  | "mic_unavailable"
  | "error";

interface ConversationTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  confirmationAction?: {
    kind: "call_family" | "open_moments" | "open_medicines";
    labelEn: string;
    labelBn: string;
    phone?: string;
  } | null;
}

const SUGGESTIONS_BN = [
  "পুরোনো দিনের কথা",
  "আজ মনটা ভালো নেই",
  "একটু আড্ডা দিই",
  "একটা গল্প শুনি",
  "ছোটবেলার স্মৃতি",
  "গ্রামের বাড়ির কথা",
  "পরিবারের কথা",
  "আজকের দিনটা",
  "একটা ধাঁধা বলো",
];

const SUGGESTIONS_EN = [
  "Memories from earlier days",
  "I feel a little low today",
  "Let's chat over tea",
  "Tell me a soothing story",
  "Childhood stories",
  "Stories of the village home",
  "Talking about family",
  "How my day is going",
  "Tell me a fun riddle",
];

export function VoiceConversationExperience({
  hub,
  lang,
  onOpenMemorySettings,
  onDeleteSavedMemory,
  onRefreshHub,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  onOpenMemorySettings: () => void;
  onDeleteSavedMemory: (id: string) => Promise<void>;
  onRefreshHub: () => Promise<void>;
}) {
  const isBn = lang === "bn";
  const prefs = hub.preferences;
  const compMeta = COMPANION_META[prefs.companionId];
  const displayName = prefs.preferredAddress || hub.viewerName;

  const [stage, setStage] = useState<ConversationStage>("ready");
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [lastAssistantText, setLastAssistantText] = useState<string>("");
  const [savedMemChip, setSavedMemChip] = useState<CompanionMemoryRecord | null>(
    null
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const seqRef = useRef(0);
  const recRef = useRef<{ stop: () => void } | null>(null);

  // Stop microphone & audio immediately when leaving screen
  useEffect(() => {
    return () => {
      recRef.current?.stop();
      stopBanglaSpeech();
    };
  }, []);

  const visualState: CompanionVisualState =
    stage === "listening" || stage === "requesting_mic"
      ? "listening"
      : stage === "processing"
        ? "thinking"
        : stage === "speaking"
          ? "speaking"
          : stage === "completed"
            ? "happy"
            : stage === "error" || stage === "offline"
              ? "error"
              : turns.length > 0
                ? "supportive"
                : "greeting";

  function speakResponse(text: string) {
    stopBanglaSpeech();
    setStage("speaking");
    speakWarmFemaleVoice(text, {
      lang,
      rate: 0.94,
      onEnd: () => setStage("ready"),
      onError: () => setStage("ready"),
    });
  }

  async function sendTurn(rawMessage: string) {
    const clean = rawMessage.trim();
    if (!clean || inFlightRef.current) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setStage("offline");
      setErrorBanner(
        isBn
          ? "ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। আবার চেষ্টা করুন।"
          : "No internet connection right now. Please try again."
      );
      return;
    }

    inFlightRef.current = true;
    stopBanglaSpeech();
    setErrorBanner(null);
    setTextInput("");
    setStage("processing");

    seqRef.current += 1;
    const userTurn: ConversationTurn = {
      id: `u-${seqRef.current}`,
      role: "user",
      text: clean,
    };
    const nextHistory = [...turns.slice(-8), userTurn];
    setTurns(nextHistory);

    try {
      const res = await fetch("/api/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          voiceLanguage: isBn ? "bn-BD" : "en-US",
          userName: displayName,
          companionId: prefs.companionId,
          history: nextHistory.map((item) => ({
            role: item.role,
            content: item.text,
          })),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        error?: string;
        aiConfigured?: boolean;
        confirmationAction?: ConversationTurn["confirmationAction"];
        savedMemory?: CompanionMemoryRecord | null;
      };

      if (!res.ok || !data.reply) {
        throw new Error(
          data.error ||
            (isBn
              ? "এই মুহূর্তে উত্তর পাওয়া যায়নি। আবার চেষ্টা করুন।"
              : "Could not get a response right now. Please try again.")
        );
      }

      if (data.aiConfigured === false) {
        setAiNotice(
          isBn
            ? "মুক্ত এআই আড্ডার জন্য সার্ভারে GEMINI_API_KEY যুক্ত করলে সব বিষয়ে গল্প করা যাবে।"
            : "Add GEMINI_API_KEY on the server for full open-ended AI conversation."
        );
      }

      if (data.savedMemory) {
        setSavedMemChip(data.savedMemory);
        void onRefreshHub();
      }

      seqRef.current += 1;
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${seqRef.current}`,
          role: "assistant",
          text: data.reply!,
          confirmationAction: data.confirmationAction ?? null,
        },
      ]);
      setLastAssistantText(data.reply);
      speakResponse(data.reply);
    } catch (err) {
      setStage("error");
      setErrorBanner(
        err instanceof Error
          ? err.message
          : isBn
            ? "সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।"
            : "Connection issue. Please try again."
      );
    } finally {
      inFlightRef.current = false;
    }
  }

  function handleStartListening() {
    if (stage === "listening") {
      recRef.current?.stop();
      setStage("ready");
      return;
    }
    if (stage === "speaking") {
      stopBanglaSpeech();
    }

    type SpeechWin = Window & {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
        onresult:
          | ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
          | null;
        onerror: ((ev: { error?: string }) => void) | null;
        onend: (() => void) | null;
      };
      webkitSpeechRecognition?: SpeechWin["SpeechRecognition"];
    };
    const w = typeof window !== "undefined" ? (window as SpeechWin) : null;
    const SpeechRec = w?.SpeechRecognition || w?.webkitSpeechRecognition;

    if (!SpeechRec) {
      setStage("mic_unavailable");
      setShowTextBox(true);
      setErrorBanner(
        isBn
          ? "এই ব্রাউজারে সরাসরি ভয়েস ইনপুট চালু নেই — নিচে লিখে সহজেই কথা বলুন।"
          : "Voice recognition is unavailable in this browser — type comfortably below."
      );
      return;
    }

    setErrorBanner(null);
    setStage("requesting_mic");
    try {
      const rec = new SpeechRec();
      rec.lang = isBn ? "bn-BD" : "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || "";
        if (transcript.trim()) {
          void sendTurn(transcript);
        } else {
          setStage("ready");
        }
      };
      rec.onerror = (ev) => {
        if (ev?.error === "not-allowed") {
          setStage("mic_unavailable");
          setShowTextBox(true);
          setErrorBanner(
            isBn
              ? "মাইক্রোফোনের অনুমতি দেওয়া হয়নি। আপনি নিচে লিখে কথা বলতে পারেন।"
              : "Microphone permission was denied. You can type your message below."
          );
        } else {
          setStage("ready");
        }
      };
      rec.onend = () => {
        setStage((prev) =>
          prev === "listening" || prev === "requesting_mic" ? "ready" : prev
        );
      };
      recRef.current = rec;
      rec.start();
      setStage("listening");
    } catch {
      setStage("mic_unavailable");
      setShowTextBox(true);
    }
  }

  function handlePauseOrResumeSpeech() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (stage === "speaking") {
      window.speechSynthesis.pause();
      setStage("paused");
    } else if (stage === "paused") {
      window.speechSynthesis.resume();
      setStage("speaking");
    }
  }

  function handleEndConversation() {
    recRef.current?.stop();
    stopBanglaSpeech();
    setStage("completed");
  }

  const allSuggestions = isBn ? SUGGESTIONS_BN : SUGGESTIONS_EN;
  const visibleSuggestions = showAllSuggestions
    ? allSuggestions
    : allSuggestions.slice(0, 4);

  const stageLabel =
    stage === "listening"
      ? isBn
        ? "মন দিয়ে শুনছি... এখন বলুন"
        : "Listening gently... speak anytime"
      : stage === "requesting_mic"
        ? isBn
          ? "মাইক্রোফোন প্রস্তুত হচ্ছে..."
          : "Preparing microphone..."
        : stage === "processing"
          ? isBn
            ? `${compMeta.nameBn} ভাবছে...`
            : `${compMeta.nameEn} is thinking...`
          : stage === "speaking"
            ? isBn
              ? `${compMeta.nameBn} কথা বলছে...`
              : `${compMeta.nameEn} is speaking...`
            : stage === "paused"
              ? isBn
                ? "কথা বিরতিতে আছে"
                : "Voice paused"
              : stage === "completed"
                ? isBn
                  ? "আড্ডা শেষ হলো — আবার যখন ইচ্ছা কথা বলবেন।"
                  : "Conversation finished — come back anytime."
                : isBn
                  ? `${compMeta.nameBn} আপনার কথা শোনার জন্য প্রস্তুত`
                  : `${compMeta.nameEn} is ready to talk with you`;

  return (
    <section
      data-testid="adda-voice-companion"
      className={`${styles.paperSurface} rounded-[28px] p-5 sm:p-7 space-y-6`}
    >
      {/* Top Bar: Transparent AI Identity + Memory Settings Entry */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#DCE9D8] px-3.5 py-1.5 text-xs sm:text-sm font-bold text-[#243B30]">
          <Info className="h-4 w-4 text-[#285943]" />
          <span>
            {isBn
              ? `${compMeta.nameBn} · আপনার এআই সঙ্গী`
              : `${compMeta.nameEn} · Your AI Companion`}
          </span>
        </div>

        <button
          type="button"
          data-testid="open-memory-settings-btn"
          onClick={onOpenMemorySettings}
          className="min-h-11 px-4 rounded-2xl bg-white border border-[#E2D5BE] text-xs sm:text-sm font-bold text-[#285943] inline-flex items-center gap-2 cursor-pointer"
        >
          <Brain className="h-4 w-4 text-[#C65D36]" />
          <span>
            {isBn
              ? `সঙ্গী যা মনে রেখেছে (${hub.memories.length})`
              : `What Shongi remembers (${hub.memories.length})`}
          </span>
        </button>
      </div>

      {/* Follow-Up Memory Gentle Prompt (when user consented & date matches) */}
      {hub.upcomingFollowUpMemory && turns.length === 0 && (
        <div
          data-testid="memory-followup-banner"
          className="rounded-[20px] bg-white border border-[#E9B65B] p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-base text-[#243B30] font-semibold">
            {isBn
              ? `আগে বলেছিলেন: “${hub.upcomingFollowUpMemory.summaryText}” — এ বিষয়ে কোনো নতুন খবর আছে?`
              : `Earlier you mentioned: "${hub.upcomingFollowUpMemory.summaryText}" — how did that go?`}
          </p>
          <button
            type="button"
            onClick={() =>
              void sendTurn(
                isBn
                  ? `হ্যাঁ, ${hub.upcomingFollowUpMemory!.summaryText} নিয়ে কথা বলতে চাই।`
                  : `Let's talk about ${hub.upcomingFollowUpMemory!.summaryText}.`
              )
            }
            className="min-h-11 px-4 rounded-2xl bg-[#FFF3DF] border border-[#E9B65B] text-sm font-bold text-[#73533E] cursor-pointer"
          >
            {isBn ? "গল্প করি" : "Talk about it"}
          </button>
        </div>
      )}

      {/* Center Companion Stage + Large Tactile "কথা বলুন" Voice Button */}
      <div className="flex flex-col items-center text-center gap-4 py-2">
        <CompanionCharacter
          companionId={prefs.companionId}
          state={visualState}
          size="lg"
        />

        <p
          role="status"
          aria-live="polite"
          className={`${styles.headingSerif} text-xl sm:text-2xl font-bold text-[#243B30]`}
        >
          {stageLabel}
        </p>

        {/* Primary Voice Action Button (68px height, strong contrast) */}
        <div className="relative flex items-center justify-center">
          {stage === "listening" && (
            <span
              aria-hidden="true"
              className={`absolute inset-0 rounded-full border-4 border-[#C65D36] ${styles.voiceRingAnim}`}
            />
          )}
          <button
            type="button"
            data-testid="adda-speak-btn"
            onClick={handleStartListening}
            className={`${
              stage === "listening" ? "bg-[#A53520] text-white" : styles.terracottaBtn
            } relative min-h-[68px] px-8 sm:px-10 rounded-full text-xl sm:text-2xl font-bold inline-flex items-center gap-3 cursor-pointer`}
          >
            {stage === "listening" ? (
              <>
                <Square className="h-6 w-6 fill-current" />
                <span>{isBn ? "শোনা থামান" : "Stop listening"}</span>
              </>
            ) : (
              <>
                <Mic className="h-7 w-7" />
                <span>{isBn ? "কথা বলুন" : "Speak now"}</span>
              </>
            )}
          </button>
        </div>

        {/* Focused Conversation Playback & Control Row */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {(stage === "speaking" || stage === "paused") && (
            <>
              <button
                type="button"
                onClick={handlePauseOrResumeSpeech}
                className="min-h-12 px-4 rounded-2xl bg-white border border-[#E2D5BE] text-sm font-bold text-[#243B30] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {stage === "speaking" ? (
                  <>
                    <Pause className="h-4 w-4 text-[#C65D36]" />
                    <span>{isBn ? "বিরতি" : "Pause"}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 text-[#285943]" />
                    <span>{isBn ? "চালিয়ে যান" : "Continue"}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                data-testid="adda-interrupt-btn"
                onClick={() => {
                  stopBanglaSpeech();
                  setStage("ready");
                }}
                className="min-h-12 px-4 rounded-2xl bg-[#FFF3DF] border border-[#E9B65B] text-sm font-bold text-[#73533E] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="h-4 w-4" />
                <span>{isBn ? "থামান" : "Interrupt"}</span>
              </button>
            </>
          )}

          {lastAssistantText && (
            <button
              type="button"
              data-testid="adda-repeat-btn"
              onClick={() => speakResponse(lastAssistantText)}
              className="min-h-12 px-4 rounded-2xl bg-white border border-[#E2D5BE] text-sm font-bold text-[#243B30] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4 text-[#285943]" />
              <span>{isBn ? "আবার শুনুন" : "Repeat response"}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="adda-toggle-type-btn"
            onClick={() => setShowTextBox((v) => !v)}
            className="min-h-12 px-4 rounded-2xl bg-white border border-[#E2D5BE] text-sm font-bold text-[#243B30] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Keyboard className="h-4 w-4 text-[#285943]" />
            <span>{isBn ? "লিখে কথা বলুন" : "Type a message"}</span>
          </button>

          {turns.length > 0 && stage !== "completed" && (
            <button
              type="button"
              data-testid="adda-end-conversation-btn"
              onClick={handleEndConversation}
              className="min-h-12 px-4 rounded-2xl bg-white border border-[#E2D5BE] text-sm font-bold text-[#536451] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>{isBn ? "আড্ডা শেষ করি" : "End conversation"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Accessible Text Input Fallback */}
      {showTextBox && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendTurn(textInput);
          }}
          className="flex flex-col sm:flex-row gap-2.5 bg-white rounded-[22px] border border-[#E2D5BE] p-3"
        >
          <input
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            data-testid="adda-text-input"
            placeholder={
              isBn
                ? "এখানে বাংলা বা ইংরেজিতে লিখুন..."
                : "Type calmly in English or Bangla..."
            }
            className="flex-1 min-h-13 rounded-2xl bg-[#FFF8ED] border border-[#E7DCC8] px-4 text-lg text-[#243B30]"
          />
          <button
            type="submit"
            data-testid="adda-send-text-btn"
            disabled={!textInput.trim() || stage === "processing"}
            className={`${styles.forestBtn} min-h-13 px-6 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50`}
          >
            <Send className="h-5 w-5" />
            <span>{isBn ? "পাঠান" : "Send"}</span>
          </button>
        </form>
      )}

      {/* Error / Offline / AI Notice */}
      {errorBanner && (
        <div
          role="alert"
          className="rounded-[18px] bg-[#FFF0EC] border border-[#E8B5A7] px-4 py-3 text-sm sm:text-base font-semibold text-[#8A2D19]"
        >
          {errorBanner}
        </div>
      )}
      {aiNotice && (
        <p className="text-xs sm:text-sm text-[#536451] bg-white/80 rounded-2xl px-4 py-2.5 border border-[#E7DCC8]">
          {aiNotice}
        </p>
      )}

      {/* Consent-Based Memory Saved Toast */}
      {savedMemChip && (
        <div
          role="status"
          data-testid="saved-memory-chip"
          className="rounded-[18px] bg-[#DCE9D8] border border-[#BBD2B5] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm text-[#243B30]"
        >
          <span className="font-semibold">
            {isBn
              ? `সঙ্গী মনে রেখেছে: “${savedMemChip.summaryText}”`
              : `Shongi remembered: "${savedMemChip.summaryText}"`}
          </span>
          <button
            type="button"
            onClick={async () => {
              await onDeleteSavedMemory(savedMemChip.id);
              setSavedMemChip(null);
            }}
            className="min-h-9 px-3 rounded-xl bg-white border border-[#BBD2B5] text-xs font-bold text-[#8A2D19] cursor-pointer"
          >
            {isBn ? "ভুলে যান" : "Forget this"}
          </button>
        </div>
      )}

      {/* Focused Conversation Transcript (Calm, Large Readable Cards) */}
      {turns.length > 0 && (
        <div
          data-testid="adda-conversation-transcript"
          className="space-y-3 bg-white/80 rounded-[24px] border border-[#E7DCC8] p-4 sm:p-5"
        >
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${
                turn.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] sm:max-w-[82%] rounded-[22px] px-4 py-3 text-base sm:text-lg leading-relaxed ${
                  turn.role === "user"
                    ? "bg-[#285943] text-[#FFF8ED]"
                    : "bg-[#FFF8ED] border border-[#E7DCC8] text-[#243B30]"
                }`}
              >
                <p>{turn.text}</p>
                {turn.role === "assistant" && (
                  <button
                    type="button"
                    onClick={() => speakResponse(turn.text)}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#C65D36] cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" />
                    <span>{isBn ? "আবার শুনুন" : "Listen again"}</span>
                  </button>
                )}
              </div>

              {turn.confirmationAction?.kind === "call_family" &&
                turn.confirmationAction.phone && (
                  <a
                    href={safeTelHref(turn.confirmationAction.phone) || undefined}
                    className={`${styles.terracottaBtn} mt-2 min-h-12 px-5 rounded-2xl text-sm font-bold inline-flex items-center gap-2`}
                  >
                    <Phone className="h-4 w-4" />
                    <span>
                      {isBn
                        ? turn.confirmationAction.labelBn
                        : turn.confirmationAction.labelEn}
                    </span>
                  </a>
                )}
            </div>
          ))}
        </div>
      )}

      {/* Curated Conversation Suggestions ("আজ কী নিয়ে গল্প করবেন?") */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between gap-2">
          <h3
            className={`${styles.headingSerif} text-xl sm:text-2xl font-bold text-[#243B30]`}
          >
            {isBn ? "আজ কী নিয়ে গল্প করবেন?" : "What shall we talk about today?"}
          </h3>
          <button
            type="button"
            onClick={() => setShowAllSuggestions((v) => !v)}
            className="min-h-10 px-3 rounded-xl text-sm font-bold text-[#285943] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>
              {showAllSuggestions
                ? isBn
                  ? "কম দেখুন"
                  : "Show fewer"
                : isBn
                  ? "আরও বিষয় দেখুন"
                  : "See more"}
            </span>
            {showAllSuggestions ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {visibleSuggestions.map((topic) => (
            <button
              key={topic}
              type="button"
              data-testid="adda-suggestion-chip"
              onClick={() => void sendTurn(topic)}
              className="min-h-14 rounded-[18px] bg-white border border-[#E2D5BE] hover:border-[#C65D36] px-4 py-3 text-left text-base sm:text-lg font-semibold text-[#243B30] cursor-pointer transition-colors"
            >
              {topic}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
