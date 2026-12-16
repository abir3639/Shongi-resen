"use client";

import React, { useState } from "react";
import type { CourtyardGameKey } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { GameLayout } from "./GameLayout";

interface SkyKite {
  id: number;
  nameBn: string;
  nameEn: string;
  color: string;
  trim: string;
  altitude: number; // 1..3
}

const INITIAL_KITES: SkyKite[] = [
  { id: 1, nameBn: "লাল ঘুড়ি", nameEn: "Crimson Kite", color: "#C65D36", trim: "#F6D78F", altitude: 1 },
  { id: 2, nameBn: "সোনালি ঘুড়ি", nameEn: "Golden Kite", color: "#E9B65B", trim: "#FFF8ED", altitude: 1 },
  { id: 3, nameBn: "সবুজ ঘুড়ি", nameEn: "Emerald Kite", color: "#285943", trim: "#DCE9D8", altitude: 1 },
  { id: 4, nameBn: "নীল ঘুড়ি", nameEn: "Indigo Kite", color: "#4C6FA8", trim: "#F7DF9C", altitude: 1 },
  { id: 5, nameBn: "গোলাপি ঘুড়ি", nameEn: "Rose Kite", color: "#C8677B", trim: "#FFF8ED", altitude: 1 },
];

export default function GhuriUtshobGame({
  lang,
  onExit,
  onRecordProgress,
}: {
  lang: AppLanguage;
  onExit: () => void;
  onRecordProgress: (input: {
    gameKey: CourtyardGameKey;
    score?: number;
    completed?: boolean;
  }) => Promise<void>;
}) {
  const isBn = lang === "bn";
  const [kites, setKites] = useState<SkyKite[]>(INITIAL_KITES);
  const [taps, setTaps] = useState(0);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "পৌষ সংক্রান্তির খোলা আকাশে প্রতিটি ঘুড়িতে আলতো ট্যাপ করে আরও উঁচুতে ওড়ান!"
      : "Gently tap each colorful kite to lift it higher into the peaceful evening sky!"
  );

  const soaringCount = kites.filter((k) => k.altitude >= 3).length;

  function liftKite(id: number) {
    const target = kites.find((k) => k.id === id);
    if (!target) return;
    const nextTaps = taps + 1;
    setTaps(nextTaps);
    const updated = kites.map((k) =>
      k.id === id ? { ...k, altitude: Math.min(3, k.altitude + 1) } : k
    );
    setKites(updated);

    const nextSoaring = updated.filter((k) => k.altitude >= 3).length;
    if (nextSoaring === updated.length) {
      setEncouragement(
        isBn
          ? "চমৎকার! সব রঙিন ঘুড়ি আকাশের শীর্ষে উড়ছে — সত্যিই উৎসবের মতো লাগছে!"
          : "Wonderful! Every colorful kite is soaring high across the golden sky!"
      );
      void onRecordProgress({
        gameKey: "ghuri_utshob",
        score: nextSoaring * 20,
        completed: true,
      });
    } else {
      setEncouragement(
        isBn
          ? `বাহ! ${target.nameBn} বাতাসে আরও উপরে উঠেছে।`
          : `Lovely! The ${target.nameEn} caught a gentle breeze and rose higher.`
      );
    }
  }

  return (
    <GameLayout
      titleBn="ঘুড়ি উৎসব"
      titleEn="Ghuri Utshob · Kite Festival"
      subtitleBn="বিকেলের আকাশে রঙিন ঘুড়ি ওড়ানোর শান্ত আনন্দ"
      subtitleEn="Lift colorful Bengali kites into the peaceful afternoon sky"
      tutorialBn="নিচের প্রতিটি ঘুড়িতে আলতো করে ট্যাপ করুন। প্রতিবার ট্যাপে ঘুড়িটি মিষ্টি বাতাসে আরও উপরে উড়বে। সবগুলো ঘুড়ি আকাশে তুলে উৎসব উপভোগ করুন।"
      tutorialEn="Tap each colorful kite to give it a gentle breeze so it climbs higher into the sky. Take your time — there is no timer."
      lang={lang}
      scoreLabel={
        isBn
          ? `আকাশে উড়ছে: ${soaringCount} / ${kites.length}`
          : `Soaring High: ${soaringCount} / ${kites.length}`
      }
      encouragement={encouragement}
      onRestart={() => {
        setKites(INITIAL_KITES);
        setTaps(0);
      }}
      onExit={onExit}
    >
      <div className="rounded-[24px] overflow-hidden border border-[#E6C79A] bg-gradient-to-b from-[#F4B47B] via-[#FCE1B6] to-[#FFF6E5] p-4 sm:p-6">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4 min-h-[300px] items-end">
          {kites.map((k) => {
            const liftPx = (k.altitude - 1) * 52;
            return (
              <div
                key={k.id}
                className="flex flex-col items-center justify-end h-[270px]"
              >
                <button
                  type="button"
                  onClick={() => liftKite(k.id)}
                  style={{ transform: `translateY(-${liftPx}px)` }}
                  className="transition-transform duration-500 ease-out flex flex-col items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-[#285943] rounded-2xl p-2"
                >
                  <svg viewBox="0 0 80 104" className="w-16 h-20 drop-shadow-sm" aria-hidden="true">
                    <polygon
                      points="40,6 72,40 40,74 8,40"
                      fill={k.color}
                      stroke="#FFFDF7"
                      strokeWidth="2.5"
                    />
                    <line x1="40" y1="6" x2="40" y2="74" stroke={k.trim} strokeWidth="2" />
                    <path d="M8 40 Q40 28 72 40" stroke={k.trim} strokeWidth="2" fill="none" />
                    <path d="M40 74 Q32 88 44 100" stroke="#73533E" strokeWidth="1.8" fill="none" />
                    <polygon points="35,74 45,74 40,86" fill={k.trim} />
                  </svg>
                  <span className="px-2.5 py-1 rounded-full bg-[#FFFDF7]/92 border border-[#E7DCC8] text-[14px] font-semibold text-[#243B30] whitespace-nowrap">
                    {isBn ? k.nameBn : k.nameEn}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {soaringCount === kites.length && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setKites(INITIAL_KITES);
                setTaps(0);
              }}
              className={`${styles.forestBtn} min-h-[54px] px-7 rounded-2xl text-[17px] font-semibold`}
            >
              {isBn ? "আবার ঘুড়ি ওড়াই" : "Fly Kites Again"}
            </button>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
