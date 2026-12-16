"use client";

import React, { useMemo, useState } from "react";
import type { CourtyardGameKey } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { GameLayout, type GameDifficulty } from "./GameLayout";

interface MangoItem {
  id: number;
  varietyBn: string;
  varietyEn: string;
  ripe: boolean;
  color: string;
  accent: string;
  x: number;
  y: number;
  collected: boolean;
}

const MANGO_VARIETIES = [
  { bn: "হিমসাগর", en: "Himsagar", color: "#F2B63D", accent: "#D9752B", ripe: true },
  { bn: "ফজলি", en: "Fazli", color: "#E9A93B", accent: "#6F9B43", ripe: true },
  { bn: "ল্যাংড়া", en: "Langra", color: "#C6B846", accent: "#E9A93B", ripe: true },
  { bn: "গোপালভোগ", en: "Gopalbhog", color: "#EB9C3E", accent: "#C65D36", ripe: true },
  { bn: "কাঁচা আম", en: "Green Mango", color: "#609356", accent: "#3F733B", ripe: false },
];

function buildOrchard(difficulty: GameDifficulty, seed: number): MangoItem[] {
  const total = difficulty === "relaxed" ? 8 : difficulty === "easy" ? 10 : 12;
  const ripeTarget = difficulty === "relaxed" ? 5 : difficulty === "easy" ? 6 : 7;
  const slots = [
    { x: 16, y: 26 },
    { x: 35, y: 20 },
    { x: 54, y: 24 },
    { x: 74, y: 20 },
    { x: 85, y: 34 },
    { x: 24, y: 46 },
    { x: 46, y: 42 },
    { x: 66, y: 44 },
    { x: 18, y: 66 },
    { x: 40, y: 64 },
    { x: 62, y: 66 },
    { x: 80, y: 60 },
  ];
  return Array.from({ length: total }, (_, idx) => {
    const isRipe = idx < ripeTarget;
    const v = isRipe
      ? MANGO_VARIETIES[(idx + seed) % 4]
      : MANGO_VARIETIES[4];
    const pos = slots[(idx + seed) % slots.length];
    return {
      id: idx + 1,
      varietyBn: v.bn,
      varietyEn: v.en,
      ripe: v.ripe,
      color: v.color,
      accent: v.accent,
      x: pos.x,
      y: pos.y,
      collected: false,
    };
  });
}

export default function AamKuranoGame({
  lang,
  onExit,
  onRecordProgress,
}: {
  lang: AppLanguage;
  onExit: () => void;
  onRecordProgress: (input: {
    gameKey: CourtyardGameKey;
    score?: number;
    difficulty?: GameDifficulty;
    completed?: boolean;
  }) => Promise<void>;
}) {
  const isBn = lang === "bn";
  const [difficulty, setDifficulty] = useState<GameDifficulty>("relaxed");
  const [seed, setSeed] = useState(1);
  const [mangoes, setMangoes] = useState<MangoItem[]>(() =>
    buildOrchard("relaxed", 1)
  );
  const [hintId, setHintId] = useState<number | null>(null);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "গাছের পাকা সোনালি আমগুলো ট্যাপ করে ঝুড়িতে তুলুন। কোনো তাড়া নেই।"
      : "Tap the ripe golden mangoes to gather them into your woven basket. Take your time."
  );

  const ripeTotal = useMemo(
    () => mangoes.filter((m) => m.ripe).length,
    [mangoes]
  );
  const collectedCount = useMemo(
    () => mangoes.filter((m) => m.ripe && m.collected).length,
    [mangoes]
  );
  const isDone = collectedCount === ripeTotal && ripeTotal > 0;

  function restart(nextDiff: GameDifficulty = difficulty) {
    const nextSeed = seed + 3;
    setSeed(nextSeed);
    setMangoes(buildOrchard(nextDiff, nextSeed));
    setHintId(null);
    setEncouragement(
      isBn
        ? "নতুন আমবাগান সাজানো হয়েছে! পাকা আমগুলো ঝুড়িতে তুলুন।"
        : "Fresh orchard ready! Pick the golden ripe mangoes."
    );
  }

  function handleTapMango(item: MangoItem) {
    if (item.collected) return;
    setHintId(null);
    if (!item.ripe) {
      setEncouragement(
        isBn
          ? "এটি এখনো কাঁচা আম — আরেকটু পাকুক! সোনালি পাকা আমগুলো বেছে নিন।"
          : "That one is still green — let it ripen a bit longer. Pick the golden mangoes."
      );
      return;
    }

    const updated = mangoes.map((m) =>
      m.id === item.id ? { ...m, collected: true } : m
    );
    setMangoes(updated);
    const nextCollected = updated.filter((m) => m.ripe && m.collected).length;

    if (nextCollected === ripeTotal) {
      setEncouragement(
        isBn
          ? `দারুণ হয়েছে! সব ${ripeTotal}টি পাকা আম ঝুড়িতে তুলেছেন।`
          : `Wonderful! You gathered all ${ripeTotal} ripe mangoes into the basket.`
      );
      void onRecordProgress({
        gameKey: "aam_kurano",
        score: nextCollected * 10,
        difficulty,
        completed: true,
      });
    } else {
      setEncouragement(
        isBn
          ? `বাহ! মিষ্টি ${item.varietyBn} আম ঝুড়িতে উঠলো।`
          : `Lovely! Sweet ${item.varietyEn} added to your basket.`
      );
    }
  }

  function handleHint() {
    const next = mangoes.find((m) => m.ripe && !m.collected);
    if (next) {
      setHintId(next.id);
      setEncouragement(
        isBn
          ? `এই যে দেখুন, একটি পাকা ${next.varietyBn} আম ঝলমল করছে!`
          : `Look closely — a ripe ${next.varietyEn} mango is softly highlighted!`
      );
    }
  }

  return (
    <GameLayout
      titleBn="আম কুড়ানো"
      titleEn="Aam Kurano · Mango Orchard"
      subtitleBn="বাংলার আমবাগানে পাকা আম ঝুড়িতে তুলুন"
      subtitleEn="Gather ripe Bengali mangoes at your own pace"
      tutorialBn="গাছের ডালে পাকা সোনালি আম ও কাঁচা সবুজ আম আছে। শুধু পাকা আমগুলোতে ট্যাপ করে বাঁশের ঝুড়িতে রাখুন। কোনো সময়ের চাপ নেই।"
      tutorialEn="Tap only the ripe golden mangoes on the mango tree to gather them into your woven bamboo basket. There is no timer."
      lang={lang}
      scoreLabel={
        isBn
          ? `ঝুড়িতে: ${collectedCount} / ${ripeTotal}`
          : `Basket: ${collectedCount} / ${ripeTotal}`
      }
      encouragement={encouragement}
      difficulty={difficulty}
      onDifficultyChange={(d) => {
        setDifficulty(d);
        restart(d);
      }}
      onHint={handleHint}
      onRestart={() => restart(difficulty)}
      onExit={onExit}
    >
      {/* Illustrated Orchard Canopy */}
      <div className="relative rounded-[24px] overflow-hidden border border-[#CFE0C8] bg-gradient-to-b from-[#E5F2DC] via-[#D8EBD0] to-[#F7EDD8] min-h-[340px] sm:min-h-[380px]">
        {/* Watercolor Tree Trunk & Foliage Backdrop */}
        <svg
          viewBox="0 0 800 420"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <rect x="0" y="320" width="800" height="100" fill="#D5E4C6" />
          <path d="M365 360 L375 180 L425 180 L435 360 Z" fill="#73533E" />
          <ellipse cx="400" cy="145" rx="340" ry="135" fill="#467C57" opacity="0.22" />
          <ellipse cx="260" cy="150" rx="200" ry="110" fill="#285943" opacity="0.16" />
          <ellipse cx="560" cy="140" rx="210" ry="115" fill="#3B7250" opacity="0.18" />
          <path d="M220 200 Q340 160 400 185 Q500 155 610 195" stroke="#73533E" strokeWidth="8" fill="none" opacity="0.45" />
        </svg>

        {/* Accessible Mango Grid for Screen Readers & Easy Touch */}
        <div className="relative z-10 p-4 sm:p-6 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          {mangoes.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={m.collected}
              onClick={() => handleTapMango(m)}
              className={`min-h-[96px] rounded-[20px] p-3 border-2 flex flex-col items-center justify-center gap-1.5 transition-all ${
                m.collected
                  ? "bg-[#FFF8ED]/45 border-dashed border-[#C7D8C0] opacity-45"
                  : hintId === m.id
                    ? "bg-[#FFFDF7] border-[#C65D36] ring-4 ring-[#E9B65B]/60 scale-[1.03]"
                    : "bg-[#FFFDF7]/92 border-[#E7DCC8] hover:border-[#C65D36] hover:-translate-y-0.5"
              }`}
            >
              <svg viewBox="0 0 60 60" className="w-12 h-12" aria-hidden="true">
                <path d="M30 8 Q36 4 42 10" stroke="#285943" strokeWidth="3" fill="none" strokeLinecap="round" />
                <ellipse cx="38" cy="12" rx="7" ry="3.5" transform="rotate(-22 38 12)" fill="#3F7852" />
                <path
                  d="M28 14 C16 16 14 34 22 46 C28 54 40 52 44 41 C47 30 40 14 28 14 Z"
                  fill={m.color}
                  stroke="#73533E"
                  strokeWidth="1.2"
                />
                <ellipse cx="26" cy="27" rx="4" ry="8" fill={m.accent} opacity="0.35" />
              </svg>
              <span className="text-[15px] font-semibold text-[#243B30]">
                {m.collected
                  ? isBn
                    ? "ঝুড়িতে আছে"
                    : "Picked"
                  : isBn
                    ? m.varietyBn
                    : m.varietyEn}
              </span>
            </button>
          ))}
        </div>

        {/* Woven Bamboo Basket Footer */}
        <div className="relative z-10 mx-4 mb-4 rounded-[20px] bg-[#FFFDF7]/95 border border-[#DFC9A4] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <svg viewBox="0 0 68 48" className="w-14 h-10 shrink-0" aria-hidden="true">
              <path d="M8 14 L60 14 L52 42 L16 42 Z" fill="#C99655" stroke="#73533E" strokeWidth="2" />
              <line x1="12" y1="24" x2="56" y2="24" stroke="#73533E" strokeWidth="1.5" />
              <line x1="15" y1="33" x2="53" y2="33" stroke="#73533E" strokeWidth="1.5" />
            </svg>
            <div>
              <p className="text-[17px] font-bold text-[#243B30]">
                {isBn ? "আপনার বাঁশের ঝুড়ি" : "Your Bamboo Basket"}
              </p>
              <p className="text-[14px] text-[#536451]">
                {isBn
                  ? `${collectedCount}টি পাকা আম জমেছে`
                  : `${collectedCount} ripe mangoes collected`}
              </p>
            </div>
          </div>

          {isDone && (
            <button
              type="button"
              onClick={() => restart(difficulty)}
              className={`${styles.terracottaBtn} min-h-[52px] px-6 rounded-2xl text-[17px] font-semibold`}
            >
              {isBn ? "আরেক ঝুড়ি আম তুলি" : "Pick Another Basket"}
            </button>
          )}
        </div>
      </div>
    </GameLayout>
  );
}
