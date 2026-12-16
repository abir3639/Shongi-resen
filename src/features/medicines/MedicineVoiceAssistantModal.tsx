"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Info,
  Mic,
  Phone,
  Pill,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type { AppLanguage } from "@/lib/domain/types";
import { safeTelHref } from "@/lib/format";

interface CompanionConfirmation {
  kind: "call_family" | "open_moments" | "open_medicines";
  labelEn: string;
  labelBn: string;
  targetName?: string;
  phone?: string;
  recipientId?: string;
}

interface Turn {
  id: string;
  role: "user" | "assistant";
  text: string;
  confirmation?: CompanionConfirmation | null;
}

const MED_PROMPTS_BN = [
  "আজ আমার কী ওষুধ আছে?",
  "আমি কি সকালের ওষুধ খেয়েছি?",
  "পরবর্তী ওষুধ কখন?",
  "কোন ওষুধ শেষ হয়ে যাচ্ছে?",
  "আমার প্রেসক্রিপশন পড়ে শোনাও",
  "ডাক্তারের কাছে আবার কবে যেতে হবে?",
];

const MED_PROMPTS_EN = [
  "What medicines do I have today?",
  "Did I take my morning medicine?",
  "When is my next dose?",
  "Which medicines are running low?",
  "Read my latest prescription aloud",
  "When is my next follow-up?",
];

interface MedicineVoiceAssistantModalProps {
  open: boolean;
  onClose: () => void;
  lang: AppLanguage;
}

export function MedicineVoiceAssistantModal({
  open,
  onClose,
  lang,
}: MedicineVoiceAssistantModalProps) {
  const isBn = lang === "bn";
  const [status, setStatus] = useState<
    "idle" | "listening" | "processing" | "speaking" | "error"
  >("idle");
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const seqRef = useRef(0);
  const recRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
      stopBanglaSpeech();
    };
  }, []);

  function handleClose() {
    recRef.current?.stop();
    stopBanglaSpeech();
    setStatus("idle");
    onClose();
  }

  async function askShongi(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    seqRef.current += 1;
    const userTurn: Turn = {
      id: `mu-${seqRef.current}`,
      role: "user",
      text: trimmed,
    };
    const nextHistory = [...turns.slice(-6), userTurn];
    setTurns(nextHistory);
    setInput("");
    setStatus("processing");

    try {
      const res = await fetch("/api/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          lang,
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
          ? "আমি আপনার কথা শুনেছি। অনুগ্রহ করে আবার জিজ্ঞেস করুন।"
          : "I heard your question. Could you try asking once more?");

      seqRef.current += 1;
      setTurns((prev) => [
        ...prev,
        {
          id: `ma-${seqRef.current}`,
          role: "assistant",
          text: replyText,
          confirmation: data.confirmationAction ?? null,
        },
      ]);

      setStatus("speaking");
      speakWarmFemaleVoice(replyText, {
        lang,
        onEnd: () => setStatus("idle"),
        onError: () => setStatus("idle"),
      });
    } catch {
      setStatus("error");
      seqRef.current += 1;
      setTurns((prev) => [
        ...prev,
        {
          id: `me-${seqRef.current}`,
          role: "assistant",
          text: isBn
            ? "এখন সংযোগ পাওয়া যায়নি। একটু পরে আবার চেষ্টা করুন।"
            : "Could not reach Shongi right now. Please try again in a moment.",
        },
      ]);
    }
  }

  function toggleVoiceMic() {
    if (status === "listening") {
      recRef.current?.stop();
      setStatus("idle");
      return;
    }

    type SpeechWindow = Window & {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
        onresult:
          | ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
          | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
        onresult:
          | ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
          | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
    };

    const w = typeof window !== "undefined" ? (window as SpeechWindow) : null;
    const SpeechRec = w?.SpeechRecognition || w?.webkitSpeechRecognition;
    if (!SpeechRec) return;

    stopBanglaSpeech();
    const rec = new SpeechRec();
    rec.lang = isBn ? "bn-BD" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || "";
      if (transcript.trim()) {
        void askShongi(transcript);
      } else {
        setStatus("idle");
      }
    };
    rec.onerror = () => setStatus("idle");
    rec.onend = () => {
      setStatus((prev) => (prev === "listening" ? "idle" : prev));
    };
    recRef.current = rec;
    setStatus("listening");
    rec.start();
  }

  const prompts = isBn ? MED_PROMPTS_BN : MED_PROMPTS_EN;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        isBn
          ? "সঙ্গী — ওষুধ ও প্রেসক্রিপশন সহকারী"
          : "Ask Shongi — Medicine Voice Assistant"
      }
    >
      <div className="space-y-4" data-testid="medicine-voice-assistant-modal">
        <div className="rounded-[18px] bg-[#FFF8F2] border border-[#F3D8C0] p-3.5 flex items-start gap-2.5">
          <Pill className="h-5 w-5 text-[#FF5900] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-[#4A3B31] leading-relaxed">
            <p className="font-bold text-[#191919]">
              {isBn
                ? "আপনার নিশ্চিত ওষুধের তথ্য থেকেই উত্তর দেওয়া হয়"
                : "Answers strictly from your confirmed schedules & prescriptions"}
            </p>
            <p className="mt-0.5">
              {isBn
                ? "সঙ্গী কোনো ডোজ পরিবর্তন বা নতুন ওষুধের পরামর্শ দেয় না। যেকোনো সন্দেহে ডাক্তারের পরামর্শ নিন।"
                : "Shongi never advises changing doses or stopping medicine. Always consult your doctor for clinical decisions."}
            </p>
          </div>
        </div>

        {status === "speaking" && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                stopBanglaSpeech();
                setStatus("idle");
              }}
              className="min-h-10 px-4 rounded-full bg-[#191919] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <VolumeX className="h-3.5 w-3.5" />
              <span>{isBn ? "আওয়াজ থামান" : "Stop speaking"}</span>
            </button>
          </div>
        )}

        {aiConfigured === false && (
          <div className="rounded-[14px] bg-[#F8F8F8] border border-[#EAEAEA] px-3 py-2 text-xs text-[#626262] flex items-start gap-2">
            <Info className="h-4 w-4 text-[#FF5900] shrink-0 mt-0.5" />
            <span>
              {isBn
                ? "আজকের ওষুধ, স্টক, প্রেসক্রিপশন পাঠ ও ফলো-আপের তথ্য সরাসরি আপনার নিশ্চিত রেকর্ড থেকেই কাজ করছে।"
                : "Today's doses, stock checks, prescription read-aloud, and follow-ups run directly from your confirmed records."}
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {prompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              data-testid="medicine-voice-quick-prompt"
              onClick={() => void askShongi(prompt)}
              className="min-h-10 px-3.5 rounded-full bg-[#FFF7F0] hover:bg-[#FFECDC] border border-[#F3D8C0] text-xs sm:text-sm font-semibold text-[#191919] cursor-pointer transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        {turns.length > 0 && (
          <div
            data-testid="medicine-voice-transcript"
            className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1"
          >
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex flex-col ${
                  turn.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[90%] rounded-[18px] px-3.5 py-2.5 text-sm leading-relaxed ${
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
                        setStatus("speaking");
                        speakWarmFemaleVoice(turn.text, {
                          lang,
                          onEnd: () => setStatus("idle"),
                        });
                      }}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#C84400] cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>{isBn ? "আবার শুনুন" : "Read aloud"}</span>
                    </button>
                  )}
                </div>

                {turn.confirmation &&
                  turn.confirmation.kind === "call_family" &&
                  turn.confirmation.phone && (
                    <div className="mt-2 rounded-[14px] bg-white border border-[#FFBB82] p-2.5">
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
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askShongi(input);
          }}
          className="flex items-center gap-2 pt-2 border-t border-[#EFEFEF]"
        >
          <button
            type="button"
            onClick={toggleVoiceMic}
            aria-label={
              status === "listening"
                ? isBn
                  ? "শোনা বন্ধ করুন"
                  : "Stop listening"
                : isBn
                  ? "কণ্ঠে জিজ্ঞেস করুন"
                  : "Ask with voice"
            }
            className={`min-h-12 min-w-12 rounded-[14px] flex items-center justify-center cursor-pointer shrink-0 ${
              status === "listening"
                ? "bg-[#C62828] text-white"
                : "bg-[#FFF3E8] border border-[#F3D3B8] text-[#C84400]"
            }`}
          >
            {status === "listening" ? (
              <Square className="h-4 w-4" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </button>

          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            data-testid="medicine-voice-input"
            placeholder={
              isBn
                ? "ওষুধ বা প্রেসক্রিপশন নিয়ে জিজ্ঞেস করুন..."
                : "Ask about medicines, stock, or prescriptions..."
            }
            className="flex-1 min-h-12 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
          />

          <button
            type="submit"
            data-testid="medicine-voice-send"
            disabled={!input.trim() || status === "processing"}
            className="kivo-primary-cta min-h-12 px-4 rounded-[14px] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </Modal>
  );
}
