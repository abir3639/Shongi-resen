"use client";

import React, { useState } from "react";
import { Check } from "lucide-react";
import type { CourtyardGameKey } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { GameLayout } from "./GameLayout";

interface BengaliDish {
  id: string;
  nameBn: string;
  nameEn: string;
  noteBn: string;
  noteEn: string;
  coreIngredients: { id: string; bn: string; en: string }[];
  extraOptions: { id: string; bn: string; en: string }[];
}

const DISHES: BengaliDish[] = [
  {
    id: "khichuri",
    nameBn: "ভুনা খিচুড়ি",
    nameEn: "Bhuna Khichuri",
    noteBn: "বৃষ্টির দিনে গরম খিচুড়ির স্বাদ — অঞ্চলভেদে কেউ ঘি, কেউ গরম মসলা যোগ করেন!",
    noteEn: "Classic rainy-day comfort — every Bengali family adds its own special touch!",
    coreIngredients: [
      { id: "chal", bn: "পোলাও চাল", en: "Fragrant Rice" },
      { id: "dal", bn: "মুগ / মসুর ডাল", en: "Moong / Masoor Dal" },
      { id: "holud", bn: "হলুদ ও আদা", en: "Turmeric & Ginger" },
    ],
    extraOptions: [
      { id: "chini", bn: "নারকেল কোরা", en: "Grated Coconut" },
      { id: "dudh", bn: "তরল দুধ", en: "Liquid Milk" },
    ],
  },
  {
    id: "payesh",
    nameBn: "চালের পায়েস",
    nameEn: "Traditional Payesh",
    noteBn: "উৎসব আর জন্মদিনের মিষ্টি আয়োজন — কেউ চিনি, কেউ খেজুরের গুড় পছন্দ করেন।",
    noteEn: "Festive sweetness — delicious with sugar or winter date-palm jaggery!",
    coreIngredients: [
      { id: "dudh", bn: "ঘন দুধ", en: "Rich Milk" },
      { id: "chal", bn: "সুগন্ধি চাল", en: "Aromatic Rice" },
      { id: "elach", bn: "এলাচ ও গুড়/চিনি", en: "Cardamom & Jaggery/Sugar" },
    ],
    extraOptions: [
      { id: "shorisha", bn: "সরিষার তেল", en: "Mustard Oil" },
      { id: "morich", bn: "শুকনো মরিচ", en: "Dry Red Chili" },
    ],
  },
  {
    id: "alu_bhorta",
    nameBn: "আলু ভর্তা",
    nameEn: "Bengali Alu Bhorta",
    noteBn: "খাঁটি সরিষার তেল আর কাঁচা পেঁয়াজের ঘ্রাণে আলু ভর্তা সবার প্রিয়।",
    noteEn: "Simple, comforting, and fragrant with mustard oil and fresh onion.",
    coreIngredients: [
      { id: "alu", bn: "সেদ্ধ আলু", en: "Boiled Potato" },
      { id: "shorisha", bn: "সরিষার তেল", en: "Mustard Oil" },
      { id: "peyaj", bn: "পেঁয়াজ ও মরিচ", en: "Onion & Chili" },
    ],
    extraOptions: [
      { id: "elach", bn: "কিশমিশ", en: "Raisins" },
      { id: "dudh", bn: "দুধ", en: "Milk" },
    ],
  },
  {
    id: "bhapa_pitha",
    nameBn: "ভাপা পিঠা",
    nameEn: "Winter Bhapa Pitha",
    noteBn: "শীতের সকালে ধোঁয়া ওঠা ভাপা পিঠা — বাংলার চিরচেনা স্বাদ!",
    noteEn: "Warm steamed winter pitha filled with jaggery and coconut!",
    coreIngredients: [
      { id: "chaler_gura", bn: "চালের গুঁড়া", en: "Rice Flour" },
      { id: "gur", bn: "খেজুরের গুড়", en: "Date Palm Jaggery" },
      { id: "narkel", bn: "নারকেল কোরা", en: "Grated Coconut" },
    ],
    extraOptions: [
      { id: "holud", bn: "হলুদ গুঁড়া", en: "Turmeric Powder" },
      { id: "peyaj", bn: "রসুন বাটা", en: "Garlic Paste" },
    ],
  },
];

export default function RannaghorGame({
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
  const [dishIdx, setDishIdx] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "এই চেনা বাঙালি রান্নার মূল ৩টি উপকরণ হাঁড়িতে দিন!"
      : "Add the 3 traditional ingredients for this beloved Bengali dish!"
  );

  const dish = DISHES[dishIdx % DISHES.length];
  const allOptions = [...dish.coreIngredients, ...dish.extraOptions].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  function pickIngredient(opt: { id: string; bn: string; en: string }) {
    if (done) return;
    const isCore = dish.coreIngredients.some((c) => c.id === opt.id);
    if (!isCore) {
      setEncouragement(
        isBn
          ? `আচ্ছা, '${opt.bn}' সাধারণত অন্য রান্নায় বেশি মানায়! আরেকটি উপকরণ বেছে নিন।`
          : `Usually '${opt.en}' belongs to a different dish — try another warm ingredient!`
      );
      return;
    }
    if (selectedIds.includes(opt.id)) return;
    const next = [...selectedIds, opt.id];
    setSelectedIds(next);

    if (next.length === dish.coreIngredients.length) {
      setDone(true);
      setEncouragement(
        isBn
          ? `দারুণ! সুস্বাদু ${dish.nameBn} তৈরি হয়ে গেছে — ${dish.noteBn}`
          : `Delicious! Your ${dish.nameEn} is ready — ${dish.noteEn}`
      );
      void onRecordProgress({
        gameKey: "rannaghor",
        score: (dishIdx + 1) * 25,
        completed: dishIdx + 1 >= DISHES.length,
      });
    } else {
      setEncouragement(
        isBn
          ? `চমৎকার! '${opt.bn}' হাঁড়িতে দেওয়া হয়েছে।`
          : `Lovely! '${opt.en}' added to the cooking pot.`
      );
    }
  }

  return (
    <GameLayout
      titleBn="রান্নাঘর"
      titleEn="Rannaghor · Bengali Kitchen"
      subtitleBn="বাংলার প্রিয় রান্নার উপকরণ সাজানোর খেলা"
      subtitleEn="Gather familiar ingredients for cherished Bengali dishes"
      tutorialBn="উপরে আজকের রান্নার নাম দেওয়া আছে। নিচের উপকরণগুলো থেকে এই রান্নার মূল ৩টি উপকরণ বেছে নিন। প্রতিটি পরিবারের রান্নার নিজস্ব ধরনকে আমরা সম্মান করি।"
      tutorialEn="Pick the 3 core ingredients for today's Bengali dish. Every family has its own loving recipe variations!"
      lang={lang}
      scoreLabel={
        isBn
          ? `উপকরণ: ${selectedIds.length} / ${dish.coreIngredients.length}`
          : `Added: ${selectedIds.length} / ${dish.coreIngredients.length}`
      }
      encouragement={encouragement}
      onHint={() => {
        const missing = dish.coreIngredients.find((c) => !selectedIds.includes(c.id));
        if (missing) {
          setEncouragement(
            isBn
              ? `ইঙ্গিত: '${missing.bn}' এই রান্নায় খুব দরকার!`
              : `Hint: '${missing.en}' is a key ingredient here!`
          );
        }
      }}
      onRestart={() => {
        setDishIdx(0);
        setSelectedIds([]);
        setDone(false);
      }}
      onExit={onExit}
    >
      <div className="space-y-5">
        <div className="rounded-[24px] bg-[#FFFDF7] border-2 border-[#E6D5B8] p-5 text-center">
          <p className="text-[14px] font-bold uppercase tracking-wide text-[#C65D36]">
            {isBn ? "আজকের রান্না" : "Today's Dish"}
          </p>
          <h3
            className={`${styles.headingSerif} text-[30px] font-bold text-[#243B30] mt-1`}
          >
            {isBn ? dish.nameBn : dish.nameEn}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {allOptions.map((opt) => {
            const added = selectedIds.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => pickIngredient(opt)}
                className={`min-h-[68px] rounded-[20px] p-4 border-2 text-[19px] font-semibold flex items-center justify-center gap-2 transition-all ${
                  added
                    ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                    : "bg-[#FFFDF7] text-[#243B30] border-[#E7DCC8] hover:border-[#C65D36]"
                }`}
              >
                {added && <Check className="w-5 h-5" />}
                <span>{isBn ? opt.bn : opt.en}</span>
              </button>
            );
          })}
        </div>

        {done && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                setDishIdx((prev) => (prev + 1) % DISHES.length);
                setSelectedIds([]);
                setDone(false);
                setEncouragement(
                  isBn ? "পরের রান্নার উপকরণ বেছে নিন!" : "Let's cook the next Bengali dish!"
                );
              }}
              className={`${styles.terracottaBtn} min-h-[56px] px-8 rounded-2xl text-[18px] font-semibold`}
            >
              {isBn ? "পরের রান্না" : "Next Dish"}
            </button>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
