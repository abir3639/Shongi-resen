"use client";

import React, { useState } from "react";
import { Check, Volume2 } from "lucide-react";
import { speakWarmFemaleVoice } from "@/lib/bangla-voice";
import type { CourtyardGameKey } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { GameLayout, type GameDifficulty } from "./GameLayout";

interface BazaarItem {
  id: string;
  bn: string;
  en: string;
  color: string;
  accent: string;
}

const BAZAAR_CATALOG: BazaarItem[] = [
  { id: "alu", bn: "আলু", en: "Potato", color: "#D6AD78", accent: "#9C7342" },
  { id: "peyaj", bn: "পেঁয়াজ", en: "Onion", color: "#C66C7E", accent: "#8C3D50" },
  { id: "tomato", bn: "টমেটো", en: "Tomato", color: "#D9533F", accent: "#3F7852" },
  { id: "mach", bn: "রুই মাছ", en: "Rui Fish", color: "#7B9EB0", accent: "#436779" },
  { id: "chal", bn: "চাল", en: "Rice", color: "#F2E9D5", accent: "#B8A682" },
  { id: "dal", bn: "মসুর ডাল", en: "Red Lentil", color: "#E07A47", accent: "#A84E24" },
  { id: "begun", bn: "বেগুন", en: "Eggplant", color: "#6F4E85", accent: "#3F7852" },
  { id: "morich", bn: "কাঁচামরিচ", en: "Green Chili", color: "#4D8A4D", accent: "#285943" },
  { id: "potol", bn: "পটল", en: "Pointed Gourd", color: "#6FA35D", accent: "#3A6E35" },
  { id: "dhone", bn: "ধনেপাতা", en: "Coriander", color: "#3D8054", accent: "#24573A" },
];

function pickList(difficulty: GameDifficulty, round: number): BazaarItem[] {
  const count = difficulty === "relaxed" ? 3 : difficulty === "easy" ? 4 : 5;
  const shifted = [
    ...BAZAAR_CATALOG.slice(round % BAZAAR_CATALOG.length),
    ...BAZAAR_CATALOG.slice(0, round % BAZAAR_CATALOG.length),
  ];
  return shifted.slice(0, count);
}

export default function HateBajareGame({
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
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"memorize" | "shop" | "done">("memorize");
  const [targetList, setTargetList] = useState<BazaarItem[]>(() =>
    pickList("relaxed", 0)
  );
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [hintId, setHintId] = useState<string | null>(null);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "বাজারের ফর্দটি ধীরে দেখে নিন বা কণ্ঠে শুনে নিন।"
      : "Look over your shopping list or listen to it aloud."
  );

  function speakList(items: BazaarItem[] = targetList) {
    const names = items.map((i) => (isBn ? i.bn : i.en)).join(", ");
    speakWarmFemaleVoice(
      isBn
        ? `আজকের বাজারের ফর্দে আছে: ${names}।`
        : `Today's bazaar list has: ${names}.`,
      { lang }
    );
  }

  function startRound(nextDiff: GameDifficulty = difficulty, nextRound = round + 2) {
    const nextList = pickList(nextDiff, nextRound);
    setRound(nextRound);
    setTargetList(nextList);
    setPickedIds([]);
    setHintId(null);
    setPhase("memorize");
    setEncouragement(
      isBn
        ? "নতুন বাজারের ফর্দ তৈরি! দেখে নিয়ে 'বাজারে চলুন' চাপুন।"
        : "Fresh shopping list ready! Tap 'Go to Bazaar' when ready."
    );
  }

  function handleSelectBazaarItem(item: BazaarItem) {
    if (phase !== "shop") return;
    setHintId(null);
    const isWanted = targetList.some((t) => t.id === item.id);
    if (!isWanted) {
      setEncouragement(
        isBn
          ? `${item.bn} আজকের ফর্দে ছিল না — কোনো অসুবিধা নেই, আরেকটি দেখে নিন বা 'সাহায্য' চাপুন।`
          : `${item.en} wasn't on today's list — no worries, try another or tap Hint.`
      );
      return;
    }
    if (pickedIds.includes(item.id)) return;
    const nextPicked = [...pickedIds, item.id];
    setPickedIds(nextPicked);

    if (nextPicked.length === targetList.length) {
      setPhase("done");
      setEncouragement(
        isBn
          ? "চমৎকার হয়েছে! ফর্দের সব বাজার থলেতে গুছিয়ে নিয়েছেন।"
          : "Wonderful! You remembered every item on your bazaar list."
      );
      void onRecordProgress({
        gameKey: "hate_bajare",
        score: targetList.length * 20,
        difficulty,
        completed: true,
      });
    } else {
      setEncouragement(
        isBn
          ? `দারুণ! ${item.bn} থলেতে নেওয়া হয়েছে।`
          : `Great! ${item.en} is in your market bag.`
      );
    }
  }

  function handleHint() {
    if (phase === "memorize") {
      speakList();
      return;
    }
    const missing = targetList.find((t) => !pickedIds.includes(t.id));
    if (missing) {
      setHintId(missing.id);
      setEncouragement(
        isBn
          ? `একটু মনে করে দেখুন — ফর্দে '${missing.bn}' ছিল!`
          : `Gentle hint — '${missing.en}' was on your list!`
      );
    }
  }

  return (
    <GameLayout
      titleBn="হাটে বাজারে"
      titleEn="Hate Bajare · Market Memory"
      subtitleBn="বাংলার চেনা বাজারের ফর্দ মনে রাখার খেলা"
      subtitleEn="Remember familiar Bangladeshi bazaar items"
      tutorialBn="প্রথমে বাজারের ছোট ফর্দটি দেখে বা শুনে মনে রাখুন। এরপর বাজারে গিয়ে সেই জিনিসগুলো থলেতে তুলে নিন। যেকোনো সময় সাহায্য বা শুনুন বোতাম ব্যবহার করতে পারবেন।"
      tutorialEn="First view or listen to your short shopping list. Then go to the bazaar stall and tap those items to fill your bag. You can replay the list or ask for a hint anytime."
      lang={lang}
      scoreLabel={
        isBn
          ? `থলেতে: ${pickedIds.length} / ${targetList.length}`
          : `In bag: ${pickedIds.length} / ${targetList.length}`
      }
      encouragement={encouragement}
      difficulty={difficulty}
      onDifficultyChange={(d) => {
        setDifficulty(d);
        startRound(d, round + 1);
      }}
      onHint={handleHint}
      onRestart={() => startRound(difficulty, round + 2)}
      onExit={onExit}
    >
      {phase === "memorize" ? (
        <div className="space-y-5">
          <div className="rounded-[24px] bg-[#FFFDF7] border-2 border-[#E6D5B8] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3
                className={`${styles.headingSerif} text-[22px] font-bold text-[#243B30]`}
              >
                {isBn ? "আজকের বাজারের ফর্দ" : "Today's Bazaar List"}
              </h3>
              <button
                type="button"
                onClick={() => speakList()}
                className="min-h-[48px] px-4 rounded-2xl bg-[#DCE9D8] text-[#243B30] text-[16px] font-semibold inline-flex items-center gap-2"
              >
                <Volume2 className="w-5 h-5 text-[#285943]" />
                <span>{isBn ? "ফর্দ শুনুন" : "Read List Aloud"}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {targetList.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#FFF8ED] border border-[#E7DCC8] p-4 flex items-center gap-3"
                >
                  <span
                    className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center font-bold text-[#FFFDF7] text-[18px]"
                    style={{ backgroundColor: item.color }}
                  >
                    {idx + 1}
                  </span>
                  <span className="text-[20px] font-semibold text-[#243B30]">
                    {isBn ? item.bn : item.en}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPhase("shop");
              setEncouragement(
                isBn
                  ? "এবার দোকান থেকে আপনার ফর্দের জিনিসগুলো বেছে নিন।"
                  : "Now pick the items from your list at the bazaar stall."
              );
            }}
            className={`${styles.terracottaBtn} w-full min-h-[60px] rounded-2xl text-[20px] font-semibold`}
          >
            {isBn ? "বাজারে চলুন" : "Go to the Bazaar"}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[17px] font-semibold text-[#243B30]">
              {isBn ? "দোকানের ঝুড়ি থেকে বেছে নিন:" : "Pick from the stall:"}
            </p>
            <button
              type="button"
              onClick={() => speakList()}
              className="min-h-[44px] px-4 rounded-xl bg-[#FFFDF7] border border-[#E7DCC8] text-[#285943] text-[15px] font-semibold inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-4 h-4" />
              <span>{isBn ? "আবার শুনুন" : "Hear list again"}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {BAZAAR_CATALOG.map((item) => {
              const picked = pickedIds.includes(item.id);
              const hinted = hintId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectBazaarItem(item)}
                  className={`min-h-[100px] rounded-[20px] p-3 border-2 flex flex-col items-center justify-center gap-2 transition-all ${
                    picked
                      ? "bg-[#DCE9D8] border-[#285943] text-[#243B30]"
                      : hinted
                        ? "bg-[#FFFDF7] border-[#C65D36] ring-4 ring-[#E9B65B]/60"
                        : "bg-[#FFFDF7] border-[#E7DCC8] hover:border-[#C65D36]"
                  }`}
                >
                  <span
                    className="w-11 h-11 rounded-full flex items-center justify-center border-2 border-[#FFFDF7] shadow-xs"
                    style={{ backgroundColor: item.color }}
                  >
                    {picked && <Check className="w-6 h-6 text-[#FFFDF7]" />}
                  </span>
                  <span className="text-[17px] font-semibold text-[#243B30]">
                    {isBn ? item.bn : item.en}
                  </span>
                </button>
              );
            })}
          </div>

          {phase === "done" && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => startRound(difficulty, round + 2)}
                className={`${styles.forestBtn} min-h-[56px] px-8 rounded-2xl text-[18px] font-semibold`}
              >
                {isBn ? "আরেকটি বাজারের ফর্দ" : "Try Another Bazaar List"}
              </button>
            </div>
          )}
        </div>
      )}
    </GameLayout>
  );
}
