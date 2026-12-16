"use client";

import React, { useState } from "react";
import { Volume2 } from "lucide-react";
import { speakWarmFemaleVoice } from "@/lib/bangla-voice";
import type { CourtyardGameKey } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { GameLayout } from "./GameLayout";

interface ProverbItem {
  id: string;
  startBn: string;
  startEn: string;
  answerBn: string;
  answerEn: string;
  options: { bn: string; en: string }[];
  meaningBn: string;
  meaningEn: string;
}

const PROVERBS: ProverbItem[] = [
  {
    id: "p1",
    startBn: "অতি লোভে...",
    startEn: "Too much greed...",
    answerBn: "তাঁতি নষ্ট",
    answerEn: "ruins the weaver",
    options: [
      { bn: "তাঁতি নষ্ট", en: "ruins the weaver" },
      { bn: "মাছ ভাসে", en: "makes fish float" },
      { bn: "ঘর ভরে", en: "fills the home" },
    ],
    meaningBn: "অতিরিক্ত লোভ করলে হাতের জিনিসও হারিয়ে যেতে পারে।",
    meaningEn: "Wanting too much at once can make us lose what we already have.",
  },
  {
    id: "p2",
    startBn: "যেমন কর্ম...",
    startEn: "As you sow...",
    answerBn: "তেমন ফল",
    answerEn: "so shall you reap",
    options: [
      { bn: "তেমন গান", en: "so goes the song" },
      { bn: "তেমন ফল", en: "so shall you reap" },
      { bn: "তেমন মেঘ", en: "so gathers the cloud" },
    ],
    meaningBn: "ভালো কাজের ফল সবসময় ভালো হয়।",
    meaningEn: "Good deeds always bring warm, lasting fruits.",
  },
  {
    id: "p3",
    startBn: "দশের লাঠি...",
    startEn: "Ten sticks together...",
    answerBn: "একের বোঝা",
    answerEn: "carry one person's burden",
    options: [
      { bn: "একের বোঝা", en: "carry one person's burden" },
      { bn: "দুয়ের রাস্তা", en: "make two roads" },
      { bn: "বনের ছায়া", en: "shade the forest" },
    ],
    meaningBn: "সবাই মিলেমিশে কাজ করলে কঠিন কাজও সহজ হয়ে যায়।",
    meaningEn: "When family and neighbors stand together, heavy loads feel light.",
  },
  {
    id: "p4",
    startBn: "কষ্ট না করলে...",
    startEn: "Without gentle effort...",
    answerBn: "কেষ্ট মেলে না",
    answerEn: "sweetness is not found",
    options: [
      { bn: "বৃষ্টি নামে না", en: "rain does not fall" },
      { bn: "কেষ্ট মেলে না", en: "sweetness is not found" },
      { bn: "চা জুড়ায় না", en: "tea does not cool" },
    ],
    meaningBn: "ধৈর্য ও চেষ্টা থাকলে সুন্দর ফল পাওয়া যায়।",
    meaningEn: "Patience and care bring meaningful rewards.",
  },
  {
    id: "p5",
    startBn: "নাচতে না জানলে...",
    startEn: "If one doesn't know how to dance...",
    answerBn: "উঠান বাঁকা",
    answerEn: "the courtyard gets blamed",
    options: [
      { bn: "বাঁশি ভাঙা", en: "the flute is broken" },
      { bn: "উঠান বাঁকা", en: "the courtyard gets blamed" },
      { bn: "আকাশ কালো", en: "the sky is dark" },
    ],
    meaningBn: "নিজের ভুল ঢাকতে অন্য কিছুর দোষ দেওয়াকে মজা করে এই প্রবাদে বলা হয়।",
    meaningEn: "A classic playful proverb about blaming the floor instead of practicing.",
  },
  {
    id: "p6",
    startBn: "সময়ের এক ফোঁড়...",
    startEn: "A stitch in time...",
    answerBn: "অসময়ের দশ ফোঁড়",
    answerEn: "saves ten later",
    options: [
      { bn: "অসময়ের দশ ফোঁড়", en: "saves ten later" },
      { bn: "সন্ধ্যার দুই কাপ চা", en: "makes two cups of tea" },
      { bn: "সকালের পাখি", en: "wakes the morning bird" },
    ],
    meaningBn: "সঠিক সময়ে ছোট্ট একটি কাজ করে রাখলে পরে অনেক ঝামেলা বাঁচে।",
    meaningEn: "Taking care of small things early saves much trouble later.",
  },
];

export default function ProbaderAshorGame({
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
  const [idx, setIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const [score, setScore] = useState(0);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "বাংলার চেনা প্রবাদটি সম্পূর্ণ করুন।"
      : "Complete this cherished Bengali proverb."
  );

  const item = PROVERBS[idx % PROVERBS.length];

  function readProverb() {
    speakWarmFemaleVoice(
      isBn
        ? solved
          ? `${item.startBn.replace("...", " ")}${item.answerBn}। ${item.meaningBn}`
          : `${item.startBn} পরের অংশ কী হবে?`
        : solved
          ? `${item.startEn.replace("...", " ")}${item.answerEn}. ${item.meaningEn}`
          : `${item.startEn} How does it finish?`,
      { lang }
    );
  }

  function handleChoose(opt: { bn: string; en: string }) {
    if (solved) return;
    if (opt.bn === item.answerBn) {
      const nextScore = score + 20;
      setScore(nextScore);
      setSolved(true);
      setEncouragement(
        isBn
          ? `দারুণ হয়েছে! "${item.startBn.replace("...", " ")}${item.answerBn}"।`
          : `Wonderful! "${item.startEn.replace("...", " ")}${item.answerEn}".`
      );
      void onRecordProgress({
        gameKey: "probader_ashor",
        score: nextScore,
        completed: idx + 1 >= PROVERBS.length,
      });
    } else {
      setEncouragement(
        isBn
          ? "কোনো তাড়া নেই, আরেকটি উত্তর ভেবে দেখুন!"
          : "No rush — try another gentle option!"
      );
    }
  }

  return (
    <GameLayout
      titleBn="প্রবাদের আসর"
      titleEn="Probader Ashor · Bengali Proverbs"
      subtitleBn="বাংলার চিরচেনা প্রবাদ-প্রবচনের মজার আসর"
      subtitleEn="Complete timeless Bengali proverbs and hear their meanings"
      tutorialBn="উপরে একটি প্রবাদের প্রথম অংশ লেখা আছে। নিচের তিনটি অংশ থেকে সঠিকটি বেছে প্রবাদটি পূর্ণ করুন। চাইলে কণ্ঠেও শুনতে পারবেন।"
      tutorialEn="Read or listen to the first half of a beloved Bengali proverb and tap the ending that completes it."
      lang={lang}
      scoreLabel={
        isBn
          ? `প্রবাদ ${idx + 1} / ${PROVERBS.length}`
          : `Proverb ${idx + 1} / ${PROVERBS.length}`
      }
      encouragement={encouragement}
      onHint={() =>
        setEncouragement(
          isBn
            ? `ইঙ্গিত: প্রবাদটির প্রথম অক্ষর '${item.answerBn.charAt(0)}' দিয়ে শুরু!`
            : `Hint: It begins with '${item.answerEn.slice(0, 4)}...'`
        )
      }
      onRestart={() => {
        setIdx(0);
        setScore(0);
        setSolved(false);
      }}
      onExit={onExit}
    >
      <div className="space-y-5">
        <div className="rounded-[24px] bg-[#FFFDF7] border-2 border-[#E6D5B8] p-6 text-center space-y-3">
          <p
            className={`${styles.headingSerif} text-[28px] sm:text-[34px] font-bold text-[#243B30]`}
          >
            “{isBn ? item.startBn : item.startEn}”
          </p>
          <button
            type="button"
            onClick={readProverb}
            className="min-h-[46px] px-4 rounded-full bg-[#DCE9D8] text-[#243B30] text-[15px] font-semibold inline-flex items-center gap-2"
          >
            <Volume2 className="w-4 h-4 text-[#285943]" />
            <span>{isBn ? "প্রবাদ শুনুন" : "Listen"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {item.options.map((opt) => (
            <button
              key={opt.bn}
              type="button"
              onClick={() => handleChoose(opt)}
              className={`min-h-[68px] rounded-[20px] p-4 border-2 text-[20px] font-semibold transition-all ${
                solved && opt.bn === item.answerBn
                  ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                  : "bg-[#FFFDF7] text-[#243B30] border-[#E7DCC8] hover:border-[#C65D36]"
              }`}
            >
              {isBn ? opt.bn : opt.en}
            </button>
          ))}
        </div>

        {solved && (
          <div className="rounded-[22px] bg-[#FFF8ED] border border-[#E7DCC8] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-[14px] font-bold text-[#C65D36]">
                {isBn ? "প্রবাদের অর্থ" : "Warm Meaning"}
              </p>
              <p className="text-[18px] text-[#243B30] mt-1">
                {isBn ? item.meaningBn : item.meaningEn}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIdx((prev) => (prev + 1) % PROVERBS.length);
                setSolved(false);
                setEncouragement(
                  isBn ? "পরের প্রবাদটি দেখুন!" : "Here is the next proverb!"
                );
              }}
              className={`${styles.terracottaBtn} min-h-[54px] px-6 rounded-2xl text-[17px] font-semibold shrink-0`}
            >
              {isBn ? "পরের প্রবাদ" : "Next Proverb"}
            </button>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
