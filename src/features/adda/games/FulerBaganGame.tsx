"use client";

import React, { useState } from "react";
import { Droplets, Flower2, Sun } from "lucide-react";
import type {
  BengaliFlowerVariety,
  CourtyardGameKey,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { BENGALI_FLOWERS } from "../BengaliFamilyGardenPanel";
import { GameLayout } from "./GameLayout";

export default function FulerBaganGame({
  lang,
  onGardenAction,
  onRecordProgress,
  onExit,
}: {
  lang: AppLanguage;
  onGardenAction: (input: {
    actionKind: "plant" | "water" | "send_flower" | "send_butterfly" | "decorate";
    variety?: BengaliFlowerVariety;
    messageText?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  onRecordProgress: (input: {
    gameKey: CourtyardGameKey;
    score?: number;
    completed?: boolean;
  }) => Promise<void>;
  onExit: () => void;
}) {
  const isBn = lang === "bn";
  const [selected, setSelected] = useState<BengaliFlowerVariety>("shiuli");
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0); // 0: seed, 1: soil, 2: water, 3: bloomed & planted!
  const [saving, setSaving] = useState(false);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "একটি পছন্দের বাংলার ফুলের বীজ বেছে নিন — যত্ন করে ফুটিয়ে আমাদের পারিবারিক বাগানে লাগান!"
      : "Choose a Bengali flower seed, nurture it with soil, water & sunlight, and plant it in our Shared Family Garden!"
  );

  const flowerMeta =
    BENGALI_FLOWERS.find((f) => f.id === selected) ?? BENGALI_FLOWERS[0];

  async function advanceCare() {
    if (step === 0) {
      setStep(1);
      setEncouragement(
        isBn
          ? `মাটিতে ${flowerMeta.bn} বীজ বপন করা হয়েছে। এবার একটু পানি দিন।`
          : `${flowerMeta.en} seed is tucked in warm soil. Now give it gentle water.`
      );
      return;
    }
    if (step === 1) {
      setStep(2);
      setEncouragement(
        isBn
          ? "চমৎকার! কচি চারা গজিয়েছে — এবার একটু মিষ্টি রোদ লাগান!"
          : "Lovely! A tender sprout appeared — now give it morning sunlight!"
      );
      return;
    }
    if (step === 2) {
      setSaving(true);
      try {
        await onGardenAction({
          actionKind: "plant",
          variety: selected,
          messageText: isBn
            ? `ফুলের বাগান খেলা থেকে ${flowerMeta.bn} গাছ লাগানো হয়েছে`
            : `Planted ${flowerMeta.en} from Flower Garden game`,
          idempotencyKey: `game-plant-${selected}-${Date.now()}`,
        });
        await onRecordProgress({
          gameKey: "fuler_bagan",
          score: 50,
          completed: true,
        });
        setStep(3);
        setEncouragement(
          isBn
            ? `বাহ! আপনার ${flowerMeta.bn} ফুলটি আমাদের পারিবারিক বাগানে যুক্ত হয়ে গেছে!`
            : `Wonderful! Your ${flowerMeta.en} has been planted into our Shared Family Garden!`
        );
      } finally {
        setSaving(false);
      }
    }
  }

  return (
    <GameLayout
      titleBn="ফুলের বাগান"
      titleEn="Fuler Bagan · Flower Gardening"
      subtitleBn="বীজ বুনে ফুল ফোটান এবং আমাদের পারিবারিক বাগানে সাজান"
      subtitleEn="Nurture Bengali flower seeds and plant them in your Shared Family Garden"
      tutorialBn="পছন্দের একটি ফুলের বীজ বেছে নিন। তারপর বীজ বপন, পানি দেওয়া ও রোদ লাগানোর মাধ্যমে ফুল ফুটিয়ে আমাদের পারিবারিক বাগানে যুক্ত করুন।"
      tutorialEn="Pick a Bengali flower seed, nurture it through planting, watering, and sunlight, and watch it join your real Shared Family Garden."
      lang={lang}
      scoreLabel={
        isBn
          ? `ধাপ: ${step} / ৩`
          : `Care step: ${step} / 3`
      }
      encouragement={encouragement}
      onRestart={() => setStep(0)}
      onExit={onExit}
    >
      <div className="space-y-5">
        {/* Flower Seed Picker */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {BENGALI_FLOWERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setSelected(f.id);
                setStep(0);
              }}
              className={`min-h-[54px] rounded-2xl px-3 py-2 border-2 flex items-center gap-2.5 text-[16px] font-semibold ${
                selected === f.id
                  ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                  : "bg-[#FFFDF7] text-[#243B30] border-[#E7DCC8] hover:border-[#C65D36]"
              }`}
            >
              <span
                className="w-5 h-5 rounded-full border border-[#73533E]/30 shrink-0"
                style={{ backgroundColor: f.petal }}
              />
              <span>{isBn ? f.bn : f.en}</span>
            </button>
          ))}
        </div>

        {/* Terracotta Pot Stage */}
        <div className="rounded-[24px] bg-gradient-to-b from-[#FAF3E3] to-[#E6EFE0] border border-[#DFD2BA] p-6 flex flex-col items-center gap-4 text-center">
          <svg viewBox="0 0 140 150" className="w-36 h-36" aria-hidden="true">
            {/* Terracotta pot */}
            <polygon points="36,96 104,96 94,140 46,140" fill="#C65D36" stroke="#73533E" strokeWidth="2" />
            <rect x="30" y="88" width="80" height="12" rx="5" fill="#D97349" stroke="#73533E" strokeWidth="2" />
            <ellipse cx="70" cy="88" rx="34" ry="7" fill="#73533E" />

            {step === 1 && <ellipse cx="70" cy="84" rx="7" ry="4" fill="#E9B65B" />}
            {step >= 2 && (
              <>
                <path d="M70 86 Q67 60 70 42" stroke="#285943" strokeWidth="4.5" fill="none" strokeLinecap="round" />
                <ellipse cx="56" cy="68" rx="12" ry="6" transform="rotate(-24 56 68)" fill="#4D8A62" />
                <ellipse cx="84" cy="64" rx="12" ry="6" transform="rotate(24 84 64)" fill="#3A7550" />
              </>
            )}
            {step === 3 && (
              <g transform="translate(70, 38)">
                {[0, 60, 120, 180, 240, 300].map((deg) => (
                  <ellipse
                    key={deg}
                    cx="0"
                    cy="-14"
                    rx="8.5"
                    ry="13"
                    transform={`rotate(${deg})`}
                    fill={flowerMeta.petal}
                    stroke="#73533E"
                    strokeWidth="0.8"
                  />
                ))}
                <circle cx="0" cy="0" r="8" fill={flowerMeta.center} />
              </g>
            )}
          </svg>

          {step < 3 ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void advanceCare()}
              className={`${styles.terracottaBtn} min-h-[58px] px-8 rounded-2xl text-[19px] font-semibold inline-flex items-center gap-2`}
            >
              {step === 0 && <Flower2 className="w-5 h-5" />}
              {step === 1 && <Droplets className="w-5 h-5" />}
              {step === 2 && <Sun className="w-5 h-5" />}
              <span>
                {step === 0
                  ? isBn
                    ? `${flowerMeta.bn} বীজ বপন করুন`
                    : `Plant ${flowerMeta.en} Seed`
                  : step === 1
                    ? isBn
                      ? "পানি দিন"
                      : "Water Gently"
                    : saving
                      ? isBn
                        ? "বাগানে লাগানো হচ্ছে..."
                        : "Planting in Family Garden..."
                      : isBn
                        ? "রোদ লাগিয়ে বাগানে যুক্ত করুন"
                        : "Add Sunlight & Plant in Garden"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStep(0)}
              className={`${styles.forestBtn} min-h-[56px] px-8 rounded-2xl text-[18px] font-semibold`}
            >
              {isBn ? "আরেকটি ফুল লাগাই" : "Grow Another Flower"}
            </button>
          )}
        </div>
      </div>
    </GameLayout>
  );
}
