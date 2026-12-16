"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";

export type GameDifficulty = "relaxed" | "easy" | "medium";

export function GameLayout({
  titleBn,
  titleEn,
  subtitleBn,
  subtitleEn,
  tutorialBn,
  tutorialEn,
  lang,
  scoreLabel,
  encouragement,
  difficulty,
  onDifficultyChange,
  onHint,
  onRestart,
  onExit,
  children,
}: {
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  tutorialBn: string;
  tutorialEn: string;
  lang: AppLanguage;
  scoreLabel?: string;
  encouragement?: string | null;
  difficulty?: GameDifficulty;
  onDifficultyChange?: (d: GameDifficulty) => void;
  onHint?: () => void;
  onRestart: () => void;
  onExit: () => void;
  children: React.ReactNode;
}) {
  const isBn = lang === "bn";
  const [paused, setPaused] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);

  function speakInstructions() {
    const text = isBn
      ? `${titleBn}। ${tutorialBn}`
      : `${titleEn}. ${tutorialEn}`;
    speakWarmFemaleVoice(text, { lang });
  }

  return (
    <div className="space-y-4">
      {/* Top Game Control Bar */}
      <div
        className={`${styles.verandaCard} rounded-[24px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopBanglaSpeech();
              onExit();
            }}
            className="min-h-[48px] px-4 rounded-2xl bg-[#FFF6EE] border border-[#F2DEC9] text-[#191919] font-semibold inline-flex items-center gap-2 hover:border-[#FF5900] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#FF5900]" />
            <span>{isBn ? "উঠান" : "Courtyard"}</span>
          </button>
          <div className="min-w-0">
            <h2
              className={`${styles.headingSerif} text-[22px] sm:text-[26px] font-bold text-[#191919] truncate`}
            >
              {isBn ? titleBn : titleEn}
            </h2>
            <p className="text-[14px] text-[#626262] truncate">
              {isBn ? subtitleBn : subtitleEn}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scoreLabel && (
            <span className="px-3.5 py-2 rounded-full bg-[#FFF1E6] text-[#C84400] text-[15px] font-semibold border border-[#FFD8B8]">
              {scoreLabel}
            </span>
          )}
          <button
            type="button"
            onClick={speakInstructions}
            className="min-h-[48px] px-3.5 rounded-2xl bg-[#FFF6EE] border border-[#F2DEC9] text-[#C84400] text-[15px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title={isBn ? "নির্দেশনা শুনুন" : "Listen to instructions"}
          >
            <Volume2 className="w-4 h-4" />
            <span className="hidden sm:inline">
              {isBn ? "শুনুন" : "Listen"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowTutorial((v) => !v)}
            className={`min-h-[48px] px-3.5 rounded-2xl border text-[15px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              showTutorial
                ? "bg-[#FF5900] text-white border-[#FF5900]"
                : "bg-white text-[#191919] border-[#EAEAEA] hover:border-[#FF8A42]"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>{isBn ? "নিয়ম" : "Guide"}</span>
          </button>
          {onHint && (
            <button
              type="button"
              onClick={onHint}
              className="min-h-[48px] px-3.5 rounded-2xl bg-[#FFF6EE] border border-[#FFBB82] text-[#C84400] text-[15px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lightbulb className="w-4 h-4 text-[#FF5900]" />
              <span>{isBn ? "সাহায্য" : "Hint"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[48px] px-3.5 rounded-2xl bg-white border border-[#EAEAEA] hover:border-[#FF8A42] text-[#191919] text-[15px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            <span className="hidden sm:inline">
              {paused
                ? isBn
                  ? "চালু"
                  : "Resume"
                : isBn
                  ? "বিরতি"
                  : "Pause"}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPaused(false);
              onRestart();
            }}
            className="min-h-[48px] px-3.5 rounded-2xl bg-white border border-[#EAEAEA] hover:border-[#FF8A42] text-[#191919] text-[15px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="hidden sm:inline">
              {isBn ? "আবার" : "Replay"}
            </span>
          </button>
        </div>
      </div>

      {/* Optional Difficulty Strip */}
      {difficulty && onDifficultyChange && (
        <div className="flex flex-wrap items-center gap-2 px-1">
          <span className="text-[15px] font-semibold text-[#536451]">
            {isBn ? "খেলার ধরন:" : "Pace:"}
          </span>
          {(
            [
              { id: "relaxed", bn: "আরামদায়ক", en: "Relaxed" },
              { id: "easy", bn: "সহজ", en: "Easy" },
              { id: "medium", bn: "একটু বেশি", en: "Medium" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onDifficultyChange(opt.id)}
              className={`min-h-[42px] px-4 rounded-full text-[15px] font-semibold border transition-colors cursor-pointer ${
                difficulty === opt.id
                  ? "bg-[#FF5900] text-white border-[#FF5900]"
                  : "bg-white text-[#191919] border-[#EAEAEA] hover:border-[#FF8A42]"
              }`}
            >
              {isBn ? opt.bn : opt.en}
            </button>
          ))}
        </div>
      )}

      {/* Tutorial Box */}
      {showTutorial && (
        <div className="rounded-[20px] bg-white border-2 border-[#FFBB82] p-4 sm:p-5 text-[17px] text-[#191919] leading-relaxed">
          <p className="font-bold text-[#FF5900] mb-1">
            {isBn ? "কীভাবে খেলবেন" : "How to play"}
          </p>
          <p>{isBn ? tutorialBn : tutorialEn}</p>
        </div>
      )}

      {/* Gentle Encouragement Banner */}
      {encouragement && (
        <div
          aria-live="polite"
          className="rounded-[20px] bg-[#FFF5EC] border border-[#FFD8B8] px-4 py-3 text-[17px] font-medium text-[#191919]"
        >
          {encouragement}
        </div>
      )}

      {/* Main Game Surface or Paused Screen */}
      {paused ? (
        <div
          className={`${styles.paperSurface} rounded-[28px] p-8 text-center space-y-4`}
        >
          <h3
            className={`${styles.headingSerif} text-[26px] font-bold text-[#243B30]`}
          >
            {isBn ? "একটু বিশ্রাম নিচ্ছেন" : "Taking a gentle pause"}
          </h3>
          <p className="text-[18px] text-[#536451]">
            {isBn
              ? "কোনো তাড়া নেই। যখন ইচ্ছা আবার শুরু করুন।"
              : "No rush at all. Continue whenever you feel ready."}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPaused(false)}
              className={`${styles.forestBtn} min-h-[56px] px-7 rounded-2xl text-[18px] font-semibold inline-flex items-center gap-2`}
            >
              <Play className="w-5 h-5" />
              <span>{isBn ? "আবার শুরু করুন" : "Continue Playing"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPaused(false);
                onRestart();
              }}
              className="min-h-[56px] px-6 rounded-2xl bg-[#FFFDF7] border border-[#E7DCC8] text-[#243B30] text-[17px] font-semibold"
            >
              {isBn ? "নতুন করে খেলুন" : "Start Over"}
            </button>
          </div>
        </div>
      ) : (
        <div className={`${styles.paperSurface} rounded-[28px] p-4 sm:p-6`}>
          {children}
        </div>
      )}
    </div>
  );
}
