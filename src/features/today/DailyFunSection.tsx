"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronRight,
  Gamepad2,
  HelpCircle,
  RotateCw,
  Sparkles,
} from "lucide-react";
import type { AppLanguage } from "@/lib/domain/types";
import { DAILY_FUN_CATALOG, getTodayFunIndex } from "./daily-fun-catalog";
import styles from "./TodayExperience.module.css";

interface DailyFunSectionProps {
  lang: AppLanguage;
  localDate: string;
  completedIds: string[];
  onCompleteFun: (
    activityId: string,
    activityKind: string,
    activityTitle?: string
  ) => Promise<{ rewardedPlant?: boolean } | null>;
}

const MINI_MEMORY_CARDS = [
  { key: "sun", labelEn: "Sun", labelBn: "সূর্য", color: "#FF8A42" },
  { key: "leaf", labelEn: "Leaf", labelBn: "পাতা", color: "#2E7D52" },
  { key: "tea", labelEn: "Tea", labelBn: "চা", color: "#B85C38" },
] as const;

export function DailyFunSection({
  lang,
  localDate,
  completedIds,
  onCompleteFun,
}: DailyFunSectionProps) {
  const isBn = lang === "bn";
  const initialIndex = getTodayFunIndex(localDate || "2026-12-16");
  const [mode, setMode] = useState<"daily" | "mini-match">("daily");
  const [index, setIndex] = useState(initialIndex);
  const [flipped, setFlipped] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [rewardKind, setRewardKind] = useState<"puzzle" | "match" | null>(null);

  // Mini 6-tile quick match state
  const [deck] = useState(() => [
    { id: 0, pair: "sun" },
    { id: 1, pair: "leaf" },
    { id: 2, pair: "tea" },
    { id: 3, pair: "leaf" },
    { id: 4, pair: "sun" },
    { id: 5, pair: "tea" },
  ]);
  const [openCards, setOpenCards] = useState<number[]>([]);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);

  const item = DAILY_FUN_CATALOG[index % DAILY_FUN_CATALOG.length];
  const isCompleted = completedIds.includes(item.id);

  async function handleRevealAnswer() {
    if (flipped) return;
    setFlipped(true);
    setCelebrating(true);
    setTimeout(() => setCelebrating(false), 1000);

    const res = await onCompleteFun(
      item.id,
      item.kind,
      isBn ? item.badgeBn : item.badgeEn
    );
    if (res?.rewardedPlant) {
      setRewardKind("puzzle");
    }
  }

  function handleNextActivity() {
    setFlipped(false);
    setHintOpen(false);
    setRewardKind(null);
    setIndex((prev) => (prev + 1) % DAILY_FUN_CATALOG.length);
  }

  async function handleFlipMiniCard(cardId: number) {
    if (openCards.includes(cardId) || openCards.length === 2) return;
    const card = deck[cardId];
    if (!card || matchedPairs.includes(card.pair)) return;

    const nextOpen = [...openCards, cardId];
    setOpenCards(nextOpen);

    if (nextOpen.length === 2) {
      const first = deck[nextOpen[0]];
      const second = deck[nextOpen[1]];
      if (first.pair === second.pair) {
        const nextMatched = [...matchedPairs, first.pair];
        setMatchedPairs(nextMatched);
        setOpenCards([]);
        if (nextMatched.length === MINI_MEMORY_CARDS.length) {
          setCelebrating(true);
          setTimeout(() => setCelebrating(false), 1000);
          const res = await onCompleteFun(
            `mini-match-${localDate}`,
            "memory",
            isBn ? "ছোট মেমরি খেলা" : "Mini memory match"
          );
          if (res?.rewardedPlant) {
            setRewardKind("match");
          }
        }
      } else {
        setTimeout(() => setOpenCards([]), 700);
      }
    }
  }

  return (
    <section
      id="daily-fun-section"
      aria-labelledby="daily-fun-heading"
      data-testid="daily-fun-section"
      className={`${styles.enterUp} ${styles.stagger5} relative bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-5 shadow-[0_4px_18px_rgba(25,25,25,0.03)] space-y-4 overflow-hidden`}
    >
      {/* Soft celebration confetti */}
      {celebrating && (
        <div
          className="pointer-events-none absolute inset-x-0 top-10 flex justify-center z-20"
          aria-hidden="true"
        >
          {[
            { cx: "-56px", cy: "-36px", bg: "#FF5900" },
            { cx: "-22px", cy: "-54px", bg: "#FFBB82" },
            { cx: "18px", cy: "-50px", bg: "#2E7D52" },
            { cx: "54px", cy: "-34px", bg: "#FF8A42" },
            { cx: "0px", cy: "-62px", bg: "#F9C74F" },
          ].map((c, idx) => (
            <span
              key={idx}
              className={styles.confettiPiece}
              style={
                {
                  backgroundColor: c.bg,
                  "--cx": c.cx,
                  "--cy": c.cy,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C84400]">
            <Sparkles className="h-3.5 w-3.5 text-[#FF5900]" />
            <span>{isBn ? "আজকের আনন্দ" : "Daily Fun"}</span>
          </p>
          <h2
            id="daily-fun-heading"
            className="text-xl font-semibold tracking-tight text-[#191919] mt-0.5"
          >
            {isBn ? "একটু আনন্দ আর ধাঁধা" : "A little fun for today."}
          </h2>
        </div>

        <div className="inline-flex rounded-full bg-[#F4F4F4] p-1 gap-1">
          <button
            type="button"
            onClick={() => setMode("daily")}
            className={`min-h-8 px-3 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              mode === "daily"
                ? "bg-white text-[#FF5900] shadow-xs"
                : "text-[#666666]"
            }`}
          >
            {isBn ? "ধাঁধা" : "Riddle"}
          </button>
          <button
            type="button"
            onClick={() => setMode("mini-match")}
            className={`min-h-8 px-3 rounded-full text-xs font-bold cursor-pointer transition-colors ${
              mode === "mini-match"
                ? "bg-white text-[#FF5900] shadow-xs"
                : "text-[#666666]"
            }`}
          >
            {isBn ? "জোড়া মেলান" : "Match"}
          </button>
        </div>
      </div>

      {mode === "daily" ? (
        <div className="space-y-3">
          {/* 3D Flip Card */}
          <div className={styles.flipScene}>
            <div
              className={`${styles.flipInner} ${
                flipped ? styles.flipFlipped : ""
              } min-h-[168px]`}
            >
              {/* Front Face */}
              <div
                className={`${styles.flipFace} rounded-[20px] bg-gradient-to-br from-[#FFF8F1] to-[#FFF0E2] border border-[#F3D8C0] p-4 sm:p-5 flex flex-col justify-between gap-3 min-h-[168px]`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#C84400] border border-[#F3D8C0]">
                    {isBn ? item.badgeBn : item.badgeEn}
                  </span>
                  {isCompleted && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF9F1] text-[#116638] px-2.5 py-0.5 text-[11px] font-bold">
                      <Check className="h-3 w-3" />
                      <span>{isBn ? "সম্পন্ন" : "Done"}</span>
                    </span>
                  )}
                </div>

                <p className="text-base sm:text-lg font-semibold text-[#191919] leading-snug">
                  {isBn ? item.promptBn : item.promptEn}
                </p>

                {hintOpen && (
                  <p className="text-xs sm:text-sm text-[#7A4B26] bg-white/80 rounded-[12px] px-3 py-1.5">
                    {isBn ? `ইঙ্গিত: ${item.hintBn}` : `Hint: ${item.hintEn}`}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="daily-fun-reveal-btn"
                    onClick={() => void handleRevealAnswer()}
                    className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "উত্তর দেখুন" : "Reveal answer"}
                  </button>
                  {!hintOpen && (
                    <button
                      type="button"
                      onClick={() => setHintOpen(true)}
                      className="min-h-11 px-3.5 rounded-[14px] bg-white border border-[#EAEAEA] text-xs sm:text-sm font-bold text-[#555555] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <HelpCircle className="h-4 w-4 text-[#FF5900]" />
                      <span>{isBn ? "ইঙ্গিত" : "Hint"}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Back Face (Revealed Answer) */}
              <div
                className={`${styles.flipBack} rounded-[20px] bg-gradient-to-br from-[#EDF9F1] to-[#F7FCF8] border border-[#C6E8D2] p-4 sm:p-5 flex flex-col justify-between gap-3`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#116638] border border-[#C6E8D2]">
                    <Check className="h-3.5 w-3.5" />
                    <span>{isBn ? "সঠিক উত্তর" : "Answer"}</span>
                  </span>
                </div>

                <div>
                  <p
                    data-testid="daily-fun-answer"
                    className="text-xl sm:text-2xl font-bold text-[#191919]"
                  >
                    {isBn ? item.answerBn : item.answerEn}
                  </p>
                  <p className="text-sm text-[#4A5E50] mt-1">
                    {isBn ? item.explanationBn : item.explanationEn}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="daily-fun-next-btn"
                    onClick={handleNextActivity}
                    className="min-h-11 px-4 rounded-[14px] bg-[#191919] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{isBn ? "পরের ধাঁধা" : "Next puzzle"}</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipped(false)}
                    className="min-h-11 px-3.5 rounded-[14px] bg-white border border-[#C6E8D2] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>{isBn ? "আবার দেখুন" : "Flip back"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Quick Playable 6-Card Mini Memory Match */
        <div className="rounded-[20px] bg-[#FFF8F2] border border-[#F3D8C0] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[#191919]">
              {matchedPairs.length === MINI_MEMORY_CARDS.length
                ? isBn
                  ? "দারুণ! সব জোড়া মিলে গেছে।"
                  : "All three pairs matched!"
                : isBn
                  ? "একই রঙের জোড়া খুঁজে বের করুন।"
                  : "Tap two tiles to find matching pairs."}
            </p>
            <button
              type="button"
              onClick={() => {
                setOpenCards([]);
                setMatchedPairs([]);
              }}
              className="text-xs font-bold text-[#C84400] cursor-pointer"
            >
              {isBn ? "নতুন করে" : "Reset"}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {deck.map((tile) => {
              const revealed =
                openCards.includes(tile.id) || matchedPairs.includes(tile.pair);
              const meta = MINI_MEMORY_CARDS.find((c) => c.key === tile.pair)!;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => void handleFlipMiniCard(tile.id)}
                  className={`min-h-[64px] rounded-[16px] border-2 font-bold text-sm flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    revealed
                      ? "bg-white border-[#FF8A42] text-[#191919]"
                      : "bg-[#FFF1E5] border-[#F2D3B8] text-[#C84400]"
                  }`}
                >
                  {revealed ? (
                    <>
                      <span
                        className="h-4 w-4 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span>{isBn ? meta.labelBn : meta.labelEn}</span>
                    </>
                  ) : (
                    <span className="text-lg font-semibold">?</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {rewardKind && (
        <p
          role="status"
          className="rounded-[14px] bg-[#EDF9F1] border border-[#C6E8D2] px-3.5 py-2 text-xs font-bold text-[#116638]"
        >
          {rewardKind === "match"
            ? isBn
              ? "দারুণ মিলিয়েছেন! বাগানে একটি নতুন গাছ যোগ হয়েছে।"
              : "All pairs matched! A new plant sprouted in your family garden."
            : isBn
              ? "চমৎকার! পারিবারিক বাগানে একটি নতুন গাছ যোগ হয়েছে।"
              : "Wonderful! A new plant sprouted in your family garden."}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F0F0F0]">
        <button
          type="button"
          onClick={handleNextActivity}
          className="text-xs font-bold text-[#666666] hover:text-[#191919] cursor-pointer"
        >
          {isBn ? "অন্য ধাঁধা দেখুন" : "Try another"}
        </button>
        <Link
          href="/services?tab=games"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#C84400] hover:underline underline-offset-4"
        >
          <Gamepad2 className="h-4 w-4" />
          <span>{isBn ? "সব খেলা দেখুন" : "Open Shongi Games"}</span>
        </Link>
      </div>
    </section>
  );
}
