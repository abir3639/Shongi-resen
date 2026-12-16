"use client";

import React, { useRef, useState } from "react";
import { Music, Play, Volume2 } from "lucide-react";
import type { CourtyardGameKey } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { GameLayout } from "./GameLayout";

interface MelodyPuzzle {
  id: string;
  titleBn: string;
  titleEn: string;
  moodBn: string;
  moodEn: string;
  visualPattern: string;
  notesHz: number[];
  options: { id: string; bn: string; en: string }[];
}

// Original gentle pentatonic & Bengali folk-inspired Web Audio note sequences
const MELODIES: MelodyPuzzle[] = [
  {
    id: "bhatiyali",
    titleBn: "ভাটিয়ালি নদীর সুর",
    titleEn: "Bhatiyali River Breeze",
    moodBn: "ধীর, শান্ত, ঢেউয়ের মতো দীর্ঘ টান",
    moodEn: "Slow, serene, flowing wave-like notes",
    visualPattern: "সা — গা — পা ~~~ ধা — পা — গা",
    notesHz: [261.6, 329.6, 392.0, 440.0, 392.0, 329.6],
    options: [
      { id: "bhatiyali", bn: "ভাটিয়ালি নদীর সুর", en: "Bhatiyali River Breeze" },
      { id: "baul", bn: "বাউল একতারার তাল", en: "Baul Ektara Rhythm" },
      { id: "borsha", bn: "বর্ষার বৃষ্টির ছন্দ", en: "Monsoon Raindrops" },
    ],
  },
  {
    id: "baul",
    titleBn: "বাউল একতারার তাল",
    titleEn: "Baul Ektara Rhythm",
    moodBn: "ছন্দময়, চঞ্চল, আনন্দের দোলা",
    moodEn: "Rhythmic, joyful, bouncy folk pulse",
    visualPattern: "সা · পা · সা · ধা · পা · গা · সা",
    notesHz: [293.7, 440.0, 293.7, 493.9, 440.0, 370.0, 293.7],
    options: [
      { id: "bhatiyali", bn: "ভাটিয়ালি নদীর সুর", en: "Bhatiyali River Breeze" },
      { id: "baul", bn: "বাউল একতারার তাল", en: "Baul Ektara Rhythm" },
      { id: "shondhya", bn: "সন্ধ্যার শান্ত বাঁশি", en: "Evening Flute" },
    ],
  },
  {
    id: "borsha",
    titleBn: "বর্ষার বৃষ্টির ছন্দ",
    titleEn: "Monsoon Raindrops",
    moodBn: "উপর থেকে নিচে টুপটাপ বৃষ্টির মতো সুর",
    moodEn: "Gentle descending raindrop-like notes",
    visualPattern: "সা' ↘ নি ↘ ধা ↘ পা ↘ মা ↘ গা",
    notesHz: [523.3, 466.2, 440.0, 392.0, 349.2, 329.6],
    options: [
      { id: "baul", bn: "বাউল একতারার তাল", en: "Baul Ektara Rhythm" },
      { id: "borsha", bn: "বর্ষার বৃষ্টির ছন্দ", en: "Monsoon Raindrops" },
      { id: "shondhya", bn: "সন্ধ্যার শান্ত বাঁশি", en: "Evening Flute" },
    ],
  },
  {
    id: "shondhya",
    titleBn: "সন্ধ্যার শান্ত বাঁশি",
    titleEn: "Evening Flute",
    moodBn: "মৃদু, নরম ও স্নিগ্ধ সাঁঝের সুর",
    moodEn: "Soft, warm dusk melody rising gently",
    visualPattern: "গা — মা — পা — নি — ধা — পা",
    notesHz: [329.6, 349.2, 392.0, 493.9, 440.0, 392.0],
    options: [
      { id: "bhatiyali", bn: "ভাটিয়ালি নদীর সুর", en: "Bhatiyali River Breeze" },
      { id: "borsha", bn: "বর্ষার বৃষ্টির ছন্দ", en: "Monsoon Raindrops" },
      { id: "shondhya", bn: "সন্ধ্যার শান্ত বাঁশি", en: "Evening Flute" },
    ],
  },
];

export default function PuronoSurGame({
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
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [showVisualCue, setShowVisualCue] = useState(true);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "'সুর শুনুন' বোতামে চাপ দিয়ে নরম সুরটি শুনুন ও চিনে নিন।"
      : "Press 'Play Melody' to hear the gentle tune and choose its match."
  );
  const ctxRef = useRef<AudioContext | null>(null);

  const current = MELODIES[idx % MELODIES.length];

  function playMelody() {
    if (typeof window === "undefined") return;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) {
      setEncouragement(
        isBn
          ? "অডিও চালু করা যায়নি — নিচের স্বরলিপি ও অনুভব দেখে খেলুন।"
          : "Audio unavailable — use the visual note pattern below."
      );
      return;
    }

    if (!ctxRef.current) {
      ctxRef.current = new AudioCtor();
    }
    const ctx = ctxRef.current;
    if (ctx.state === "suspended") void ctx.resume();

    setPlaying(true);
    const base = ctx.currentTime + 0.05;
    const step = current.id === "baul" ? 0.28 : 0.42;

    current.notesHz.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = current.id === "shondhya" ? "sine" : "triangle";
      osc.frequency.setValueAtTime(hz, base + i * step);
      gain.gain.setValueAtTime(0.001, base + i * step);
      gain.gain.exponentialRampToValueAtTime(0.18, base + i * step + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, base + i * step + step - 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(base + i * step);
      osc.stop(base + i * step + step);
    });

    setTimeout(() => setPlaying(false), current.notesHz.length * step * 1000 + 180);
  }

  function handleGuess(optionId: string) {
    if (answered) return;
    if (optionId === current.id) {
      const nextScore = score + 25;
      setScore(nextScore);
      setAnswered(true);
      setEncouragement(
        isBn
          ? `বাহ! চমৎকার চিনেছেন — এটি '${current.titleBn}'।`
          : `Wonderful ear! That is '${current.titleEn}'.`
      );
      void onRecordProgress({
        gameKey: "purono_sur",
        score: nextScore,
        completed: idx + 1 >= MELODIES.length,
      });
    } else {
      setEncouragement(
        isBn
          ? "খুব কাছাকাছি গেছেন! আরেকবার সুরটি শুনে চেষ্টা করুন।"
          : "Very close! Feel free to replay the tune and try again."
      );
    }
  }

  return (
    <GameLayout
      titleBn="পুরোনো দিনের সুর"
      titleEn="Purono Diner Sur · Nostalgic Tunes"
      subtitleBn="বাংলার চেনা লোকসুর ও বাঁশির মিষ্টি ছন্দ"
      subtitleEn="Recognize gentle Bengali folk-inspired melodies"
      tutorialBn="নিচের 'সুর শুনুন' বোতামে চাপ দিন। যতবার খুশি সুরটি শুনতে পারবেন। শুনতে অসুবিধা হলে নিচের স্বরলিপি ও সুরের ভাব দেখেও উত্তর বেছে নিতে পারবেন।"
      tutorialEn="Tap 'Play Melody' as many times as you like, then choose the matching tune. Visual note clues are always shown for accessibility."
      lang={lang}
      scoreLabel={isBn ? `সুর ${idx + 1} / ${MELODIES.length}` : `Tune ${idx + 1} / ${MELODIES.length}`}
      encouragement={encouragement}
      onHint={() => {
        setShowVisualCue(true);
        setEncouragement(
          isBn
            ? `সুরের ভাব: ${current.moodBn}`
            : `Mood clue: ${current.moodEn}`
        );
      }}
      onRestart={() => {
        setIdx(0);
        setScore(0);
        setAnswered(false);
        setEncouragement(
          isBn ? "নতুন করে শুরু হয়েছে। 'সুর শুনুন' চাপুন।" : "Started fresh. Press 'Play Melody'."
        );
      }}
      onExit={onExit}
    >
      <div className="space-y-5">
        <div className="rounded-[24px] bg-[#FFFDF7] border border-[#E7DCC8] p-5 sm:p-6 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-full bg-[#DCE9D8] flex items-center justify-center text-[#285943]">
            <Music className="w-8 h-8" />
          </div>

          <button
            type="button"
            onClick={playMelody}
            className={`${styles.terracottaBtn} min-h-[60px] px-8 rounded-2xl text-[20px] font-semibold inline-flex items-center gap-3`}
          >
            {playing ? <Volume2 className="w-6 h-6" /> : <Play className="w-6 h-6" />}
            <span>
              {playing
                ? isBn
                  ? "সুর বাজছে..."
                  : "Playing tune..."
                : isBn
                  ? "সুর শুনুন (আবার বাজান)"
                  : "Play Melody"}
            </span>
          </button>

          {showVisualCue && (
            <div className="rounded-2xl bg-[#FFF8ED] border border-[#E7DCC8] p-4 max-w-md mx-auto">
              <p className="text-[13px] font-semibold uppercase tracking-wide text-[#536451]">
                {isBn ? "স্বরলিপি ও সুরের ভাব" : "Visual Note Pattern & Mood"}
              </p>
              <p className="text-[20px] font-bold text-[#285943] mt-1">
                {current.visualPattern}
              </p>
              <p className="text-[15px] text-[#536451] mt-1">
                {isBn ? current.moodBn : current.moodEn}
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {current.options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleGuess(opt.id)}
              className={`min-h-[64px] rounded-[20px] p-4 border-2 text-[18px] font-semibold transition-all ${
                answered && opt.id === current.id
                  ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                  : "bg-[#FFFDF7] text-[#243B30] border-[#E7DCC8] hover:border-[#C65D36]"
              }`}
            >
              {isBn ? opt.bn : opt.en}
            </button>
          ))}
        </div>

        {answered && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                setIdx((prev) => (prev + 1) % MELODIES.length);
                setAnswered(false);
                setEncouragement(
                  isBn ? "পরের সুরটি শুনুন!" : "Listen to the next melody!"
                );
              }}
              className={`${styles.forestBtn} min-h-[56px] px-8 rounded-2xl text-[18px] font-semibold`}
            >
              {isBn ? "পরের সুর" : "Next Melody"}
            </button>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
