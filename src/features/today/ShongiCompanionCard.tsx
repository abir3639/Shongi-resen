"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Heart,
  Info,
  Mic,
  Phone,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type { AppLanguage } from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";
import styles from "./TodayExperience.module.css";
import { useInViewActive } from "./useTodayHub";

type OrbState = "idle" | "listening" | "processing" | "speaking" | "error";

interface CompanionConfirmation {
  kind: "call_family" | "open_moments" | "open_medicines";
  labelEn: string;
  labelBn: string;
  targetName?: string;
  phone?: string;
  recipientId?: string;
}

interface CompanionTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  confirmation?: CompanionConfirmation | null;
}

interface ShongiCompanionCardProps {
  lang: AppLanguage;
  weatherSummary?: string;
  externalOpenSignal?: number;
  onOpenMoments?: (recipientId?: string) => void;
}

const QUICK_PROMPTS_EN = [
  "What do I have today?",
  "Tell me a gentle short story",
  "How is today's weather?",
  "Call my family",
];

const QUICK_PROMPTS_BN = [
  "আজ আমার কী কাজ আছে?",
  "একটা ছোট্ট সুন্দর গল্প বলো",
  "আজকের আবহাওয়া বলো",
  "পরিবারকে ফোন করো",
];

function CompanionEnergyOrb({
  state,
  large = false,
}: {
  state: OrbState;
  large?: boolean;
}) {
  const stateClass =
    state === "listening"
      ? styles.orbListening
      : state === "processing"
        ? styles.orbProcessing
        : state === "speaking"
          ? styles.orbSpeaking
          : "";

  return (
    <div
      aria-hidden="true"
      className={`${styles.orbWrap} ${large ? styles.orbWrapLarge : ""} ${stateClass}`}
    >
      <span className={styles.orbGlow} />
      <span className={styles.orbCore}>
        <span className={styles.orbSwirl} />
      </span>
      <span
        className={styles.orbOrbitDot}
        style={large ? { transformOrigin: "0 54px" } : undefined}
      />
    </div>
  );
}

export function ShongiCompanionCard({
  lang,
  weatherSummary = "",
  externalOpenSignal = 0,
  onOpenMoments,
}: ShongiCompanionCardProps) {
  const isBn = lang === "bn";
  const { ref, inView } = useInViewActive();
  const [open, setOpen] = useState(false);
  const [dismissedSignal, setDismissedSignal] = useState(0);
  const [orbState, setOrbState] = useState<OrbState>("idle");
  const [inputText, setInputText] = useState("");
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [turns, setTurns] = useState<CompanionTurn[]>([]);
  const turnSeqRef = useRef(0);

  const isModalOpen =
    open || (externalOpenSignal > 0 && dismissedSignal !== externalOpenSignal);

  const recognitionRef = useRef<{
    stop: () => void;
  } | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      stopBanglaSpeech();
    };
  }, []);

  async function sendToCompanion(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    turnSeqRef.current += 1;
    const userTurn: CompanionTurn = {
      id: `u-${turnSeqRef.current}`,
      role: "user",
      text: trimmed,
    };
    const nextHistory = [...turns.slice(-6), userTurn];
    setTurns(nextHistory);
    setInputText("");
    setOrbState("processing");

    try {
      const res = await fetch("/api/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          lang,
          weatherSummary,
          history: nextHistory.map((item) => ({
            role: item.role,
            text: item.text,
          })),
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        aiConfigured?: boolean;
        confirmationAction?: CompanionConfirmation | null;
      };

      if (typeof data.aiConfigured === "boolean") {
        setAiConfigured(data.aiConfigured);
      }

      const replyText =
        data.reply ||
        (isBn
          ? "আমি আপনার কথা শুনেছি। আবার একটু বলবেন?"
          : "I heard you. Could you say that once more?");

      turnSeqRef.current += 1;
      const assistantId = `a-${turnSeqRef.current}`;
      setTurns((prev) => [
        ...prev,
        {
          id: assistantId,
          role: "assistant",
          text: replyText,
          confirmation: data.confirmationAction ?? null,
        },
      ]);

      setOrbState("speaking");
      speakWarmFemaleVoice(replyText, {
        lang,
        onEnd: () => setOrbState("idle"),
      });
    } catch {
      setOrbState("error");
      turnSeqRef.current += 1;
      const errId = `e-${turnSeqRef.current}`;
      setTurns((prev) => [
        ...prev,
        {
          id: errId,
          role: "assistant",
          text: isBn
            ? "এখন সংযোগ পাওয়া যায়নি। অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।"
            : "Could not reach Shongi right now. Please try again in a moment.",
        },
      ]);
    }
  }

  function toggleSpeechInput() {
    if (orbState === "listening") {
      recognitionRef.current?.stop();
      setOrbState("idle");
      return;
    }

    type SpeechWindow = Window & {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
    };

    const w = typeof window !== "undefined" ? (window as SpeechWindow) : null;
    const SpeechRec = w?.SpeechRecognition || w?.webkitSpeechRecognition;

    if (!SpeechRec) {
      setOrbState("idle");
      return;
    }

    stopBanglaSpeech();
    const rec = new SpeechRec();
    rec.lang = isBn ? "bn-BD" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        void sendToCompanion(transcript);
      } else {
        setOrbState("idle");
      }
    };
    rec.onerror = () => setOrbState("idle");
    rec.onend = () => {
      setOrbState((prev) => (prev === "listening" ? "idle" : prev));
    };

    recognitionRef.current = rec;
    setOrbState("listening");
    rec.start();
  }

  const quickPrompts = isBn ? QUICK_PROMPTS_BN : QUICK_PROMPTS_EN;

  return (
    <section
      ref={ref}
      aria-labelledby="shongi-companion-heading"
      data-testid="shongi-companion-section"
      className={`${styles.companionCard} ${styles.enterUp} ${styles.stagger4} ${
        !inView ? styles.paused : ""
      } p-4 sm:p-5 shadow-[0_6px_22px_rgba(255,89,0,0.06)]`}
    >
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={isBn ? "সঙ্গীর সাথে কথা বলুন" : "Talk to Shongi"}
          className="cursor-pointer shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-[#FF5900]"
        >
          <CompanionEnergyOrb state={orbState} />
        </button>

        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C84400]">
              {isBn ? "সঙ্গী" : "Shongi Companion"}
            </p>
            <h2
              id="shongi-companion-heading"
              className="text-lg sm:text-xl font-semibold tracking-tight text-[#191919] leading-snug"
            >
              {isBn
                ? "আমার সাথে একটু গল্প করবেন?"
                : "Let's have a little chat."}
            </h2>
            <p className="text-xs sm:text-sm text-[#555555]">
              {isBn
                ? "বাংলা বা ইংরেজিতে দিনের খবর, গল্প বা পরিবারের খোঁজ জিজ্ঞেস করুন।"
                : "Ask about your day, hear a warm story, or reach family by voice."}
            </p>
          </div>

          <button
            type="button"
            data-testid="companion-open-btn"
            onClick={() => setOpen(true)}
            className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Mic className="h-4 w-4" />
            <span>{isBn ? "কথা বলুন" : "Tap to talk"}</span>
          </button>
        </div>
      </div>

      {/* Interactive Voice & Text Companion Modal */}
      <Modal
        open={isModalOpen}
        onClose={() => {
          recognitionRef.current?.stop();
          stopBanglaSpeech();
          setOrbState("idle");
          setOpen(false);
          setDismissedSignal(externalOpenSignal);
        }}
        title={isBn ? "সঙ্গী — আপনার কথা বলার সাথী" : "Shongi Companion"}
      >
        <div className="space-y-4">
          <div className="flex flex-col items-center text-center gap-2 py-2">
            <CompanionEnergyOrb state={orbState} large />
            <p className="text-sm font-semibold text-[#191919]">
              {orbState === "listening"
                ? isBn
                  ? "শুনছি... এখন বলুন"
                  : "Listening... speak anytime"
                : orbState === "processing"
                  ? isBn
                    ? "ভাবছি..."
                    : "Thinking..."
                  : orbState === "speaking"
                    ? isBn
                      ? "সঙ্গী বলছে..."
                      : "Shongi is speaking..."
                    : isBn
                      ? "কী নিয়ে গল্প করতে চান?"
                      : "What would you like to talk about?"}
            </p>
            {orbState === "speaking" && (
              <button
                type="button"
                onClick={() => {
                  stopBanglaSpeech();
                  setOrbState("idle");
                }}
                className="min-h-9 px-3 rounded-full bg-[#F4F4F4] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
              >
                <VolumeX className="h-3.5 w-3.5" />
                <span>{isBn ? "আওয়াজ থামান" : "Stop voice"}</span>
              </button>
            )}
          </div>

          {aiConfigured === false && (
            <div className="rounded-[16px] bg-[#FFF8F2] border border-[#F3D8C0] px-3.5 py-2.5 text-xs text-[#6B4226] flex items-start gap-2">
              <Info className="h-4 w-4 text-[#FF5900] shrink-0 mt-0.5" />
              <span>
                {isBn
                  ? "বিস্তারিত এআই গল্পের জন্য Gemini API সেটআপ প্রয়োজন; তবে আপনার আজকের কাজ, আবহাওয়া ও পরিবারের কল কমান্ড এখনই কাজ করবে।"
                  : "Open-ended AI chat needs a Gemini API key; daily schedule, weather, and family voice commands work right now."}
              </span>
            </div>
          )}

          {/* Quick Bangla & English Prompts */}
          <div className="flex flex-wrap gap-1.5">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                data-testid="companion-quick-prompt"
                onClick={() => void sendToCompanion(prompt)}
                className="min-h-10 px-3.5 rounded-full bg-[#FFF7F0] hover:bg-[#FFECDC] border border-[#F3D8C0] text-xs sm:text-sm font-semibold text-[#191919] cursor-pointer transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Conversation History */}
          {turns.length > 0 && (
            <div
              data-testid="companion-transcript"
              className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1"
            >
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex flex-col ${
                    turn.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-[18px] px-3.5 py-2.5 text-sm leading-relaxed ${
                      turn.role === "user"
                        ? "bg-[#191919] text-white"
                        : "bg-[#FFF8F2] border border-[#F2DAC4] text-[#191919]"
                    }`}
                  >
                    <p>{turn.text}</p>
                    {turn.role === "assistant" && (
                      <button
                        type="button"
                        onClick={() => {
                          setOrbState("speaking");
                          speakWarmFemaleVoice(turn.text, {
                            lang,
                            onEnd: () => setOrbState("idle"),
                          });
                        }}
                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#C84400] cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>{isBn ? "আবার শুনুন" : "Read aloud"}</span>
                      </button>
                    )}
                  </div>

                  {/* Explicit confirmation before external action (never dials automatically!) */}
                  {turn.confirmation && (
                    <div className="mt-2 rounded-[16px] bg-white border border-[#FFBB82] p-3 flex flex-wrap items-center gap-2">
                      {turn.confirmation.kind === "call_family" &&
                      turn.confirmation.phone ? (
                        <a
                          href={safeTelHref(turn.confirmation.phone) || undefined}
                          className="kivo-primary-cta min-h-10 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          <span>
                            {isBn
                              ? turn.confirmation.labelBn
                              : turn.confirmation.labelEn}
                          </span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            setDismissedSignal(externalOpenSignal);
                            onOpenMoments?.(turn.confirmation?.recipientId);
                          }}
                          className="kivo-primary-cta min-h-10 px-4 rounded-[12px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Heart className="h-3.5 w-3.5" />
                          <span>
                            {isBn
                              ? turn.confirmation.labelBn
                              : turn.confirmation.labelEn}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Voice + Text Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendToCompanion(inputText);
            }}
            className="flex items-center gap-2 pt-2 border-t border-[#EFEFEF]"
          >
            <button
              type="button"
              onClick={toggleSpeechInput}
              aria-label={
                orbState === "listening"
                  ? isBn
                    ? "শোনা বন্ধ করুন"
                    : "Stop listening"
                  : isBn
                    ? "কণ্ঠে বলুন"
                    : "Speak with microphone"
              }
              className={`min-h-12 min-w-12 rounded-[14px] flex items-center justify-center cursor-pointer shrink-0 ${
                orbState === "listening"
                  ? "bg-[#C62828] text-white"
                  : "bg-[#FFF3E8] border border-[#F3D3B8] text-[#C84400]"
              }`}
            >
              {orbState === "listening" ? (
                <Square className="h-4 w-4" />
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </button>

            <input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              data-testid="companion-text-input"
              placeholder={
                isBn ? "এখানে লিখুন বা মুখে বলুন..." : "Type or speak to Shongi..."
              }
              className="flex-1 min-h-12 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
            />

            <button
              type="submit"
              data-testid="companion-send-btn"
              disabled={!inputText.trim() || orbState === "processing"}
              className="kivo-primary-cta min-h-12 px-4 rounded-[14px] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </Modal>
    </section>
  );
}
