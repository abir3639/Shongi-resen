"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  LayoutGrid,
  Music,
  RotateCcw,
  ShoppingBag,
} from "lucide-react";
import { MemoryGamePanel } from "@/features/services/MemoryGamePanel";
import { useShongi } from "@/lib/store";

type GameKind = "memory" | "cards" | "proverb" | "song";

const GROCERIES = ["চাল", "ডাল", "ডিম", "দুধ", "মাছ", "লবণ", "তেল", "আলু"];

const QUIZZES: Record<
  "proverb" | "song",
  { title: string; questions: [string, string[], string][] }
> = {
  proverb: {
    title: "প্রবাদ",
    questions: [
      ["যত গর্জে তত ___ না", ["বর্ষে", "হাসে", "চলে"], "বর্ষে"],
      ["অতি লোভে ___ নষ্ট", ["মাঝি", "তাঁতি", "চাষি"], "তাঁতি"],
      ["দশের লাঠি একের ___", ["বোঝা", "ছাতা", "খেলা"], "বোঝা"],
    ],
  },
  song: {
    title: "গান",
    questions: [
      ["আমার সোনার বাংলা, আমি তোমায় ___", ["ডাকি", "ভালোবাসি", "দেখি"], "ভালোবাসি"],
      ["আয় আয় চাঁদ ___, টিপ দিয়ে যা", ["মামা", "ভাই", "দাদা"], "মামা"],
    ],
  },
};

function shuffleList(items: string[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function BanglaGamesPanel() {
  const { sendGameEvent } = useShongi();
  const [kind, setKind] = useState<GameKind | null>(null);
  const [wanted, setWanted] = useState<string[]>([]);
  const [choices, setChoices] = useState<string[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [hidden, setHidden] = useState(false);
  const [qIndex, setQIndex] = useState(0);
  const [message, setMessage] = useState("");
  const activeSessionRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (activeSessionRef.current) {
        void sendGameEvent({
          sessionId: activeSessionRef.current,
          gameKind: "bangla_game",
          gameTitle: "Bangla Brain Game",
          action: "pause",
        });
      }
    };
  }, [sendGameEvent]);

  async function start(selected: GameKind) {
    setKind(selected);
    setMessage("");
    setQIndex(0);
    if (selected === "memory") {
      const mixed = shuffleList(GROCERIES);
      setWanted(mixed.slice(0, 3));
      setChoices(shuffleList(mixed.slice(0, 6)));
      setFound([]);
      setHidden(false);
    }
    if (selected !== "cards") {
      const title =
        selected === "memory"
          ? "Bazar List Recall"
          : selected === "proverb"
            ? "Finish the Proverb"
            : "Finish the Song";
      const sid = await sendGameEvent({
        gameKind: selected,
        gameTitle: title,
        action: "start",
      });
      activeSessionRef.current = sid;
    }
  }

  function closeGameToMenu() {
    if (activeSessionRef.current) {
      void sendGameEvent({
        sessionId: activeSessionRef.current,
        gameKind: kind || "bangla_game",
        gameTitle: "Bangla Brain Game",
        action: "pause",
      });
      activeSessionRef.current = null;
    }
    setKind(null);
  }

  function handleGuess(item: string) {
    if (wanted.includes(item)) {
      const nextFound = found.includes(item) ? found : [...found, item];
      setFound(nextFound);
      setMessage("ঠিক!");
      if (nextFound.length === wanted.length && activeSessionRef.current) {
        void sendGameEvent({
          sessionId: activeSessionRef.current,
          gameKind: "memory",
          gameTitle: "Bazar List Recall",
          action: "complete",
          activeSecondsDelta: 30,
        });
      }
    } else {
      setMessage("আবার চেষ্টা করুন");
    }
  }

  function handleAnswer(item: string) {
    if (kind !== "proverb" && kind !== "song") return;
    const current = QUIZZES[kind].questions[qIndex];
    if (!current) return;
    if (current[2] === item) {
      const nextIdx = qIndex + 1;
      setQIndex(nextIdx);
      setMessage("ঠিক!");
      if (
        nextIdx >= QUIZZES[kind].questions.length &&
        activeSessionRef.current
      ) {
        void sendGameEvent({
          sessionId: activeSessionRef.current,
          gameKind: kind,
          gameTitle: QUIZZES[kind].title,
          action: "complete",
          activeSecondsDelta: 30,
        });
      }
    } else {
      setMessage("আবার চেষ্টা করুন");
    }
  }

  if (!kind) {
    const cards: {
      id: GameKind;
      bn: string;
      en: string;
      Icon: React.ElementType;
      bg: string;
    }[] = [
      {
        id: "cards",
        bn: "জোড়া মেলান",
        en: "Memory card match",
        Icon: LayoutGrid,
        bg: "bg-brand",
      },
      {
        id: "memory",
        bn: "বাজারের তালিকা",
        en: "List recall",
        Icon: ShoppingBag,
        bg: "bg-teal",
      },
      {
        id: "proverb",
        bn: "প্রবাদ",
        en: "Finish the proverb",
        Icon: BookOpen,
        bg: "bg-brand",
      },
      {
        id: "song",
        bn: "গান",
        en: "Finish the song",
        Icon: Music,
        bg: "bg-teal",
      },
    ];

    return (
      <section className="space-y-4">
        <h2 className="font-serif text-[clamp(1.35rem,5.5vw,1.65rem)] font-semibold text-ink">
          খেলা · Brain Games
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
          {cards.map(({ id, bn, en, Icon, bg }) => (
            <button
              key={id}
              type="button"
              data-testid={`game-card-${id}`}
              onClick={() => void start(id)}
              className="shongi-card rounded-[20px] p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:border-brand cursor-pointer min-w-0"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span
                  className={`h-13 w-13 rounded-2xl ${bg} text-white flex items-center justify-center shrink-0`}
                >
                  <Icon className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className="text-lg font-extrabold text-ink leading-snug break-words">
                    {bn}
                  </p>
                  <p className="text-sm font-semibold text-ink-secondary break-words">
                    {en}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-6 w-6 text-brand shrink-0" />
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (kind === "cards") {
    return (
      <div className="space-y-4">
        <button
          type="button"
          data-testid="close-game-btn"
          onClick={closeGameToMenu}
          className="min-h-12 px-5 rounded-full bg-surface border border-border-soft text-base font-bold text-ink inline-flex items-center gap-2 hover:bg-peach cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5 text-brand" />
          <span>সব খেলা · All Games</span>
        </button>
        <MemoryGamePanel />
      </div>
    );
  }

  const memoryDone =
    kind === "memory" && hidden && found.length === wanted.length;
  const quizQuestion =
    kind === "proverb" || kind === "song"
      ? QUIZZES[kind].questions[qIndex]
      : undefined;

  return (
    <section className="shongi-card rounded-[24px] p-5 sm:p-6 space-y-5 max-w-xl mx-auto text-center">
      <h2 className="font-serif text-[clamp(1.25rem,5vw,1.6rem)] font-semibold text-ink leading-snug">
        {kind === "memory" ? "বাজারের তালিকা" : QUIZZES[kind].title}
      </h2>

      {kind === "memory" && !hidden && (
        <div className="space-y-5">
          <p className="text-lg font-bold text-ink-secondary">মনে রাখুন</p>
          <div className="flex flex-wrap justify-center gap-3">
            {wanted.map((item) => (
              <span
                key={item}
                className="px-6 py-3 rounded-full bg-peach text-ink text-xl font-extrabold"
              >
                {item}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setHidden(true)}
            className="min-h-14 px-8 rounded-full bg-brand text-white text-lg font-extrabold cursor-pointer"
          >
            মনে রেখেছি · Ready
          </button>
        </div>
      )}

      {kind === "memory" && hidden && (
        <div className="space-y-4">
          <p className="text-xl font-extrabold text-ink">
            {memoryDone ? "দারুণ! সব মনে আছে ✓" : "তালিকায় কী কী ছিল?"}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {choices.map((item) => {
              const isFound = found.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  disabled={isFound}
                  onClick={() => handleGuess(item)}
                  className={`min-h-15 rounded-2xl text-lg font-extrabold border-2 cursor-pointer ${
                    isFound
                      ? "bg-brand text-white border-brand"
                      : "bg-canvas border-border-soft text-ink hover:border-brand"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {kind !== "memory" && (
        <div className="space-y-5">
          {quizQuestion ? (
            <>
              <p className="text-[clamp(1.2rem,5vw,1.5rem)] font-extrabold text-ink leading-snug break-words">
                {quizQuestion[0]}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {quizQuestion[1].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleAnswer(opt)}
                    className="min-h-15 rounded-2xl bg-peach hover:bg-brand hover:text-white text-ink text-lg font-extrabold transition-colors cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-2xl font-extrabold text-brand">
              দারুণ খেলেছেন! ✓
            </p>
          )}
        </div>
      )}

      {message && (
        <p role="status" className="text-lg font-extrabold text-brand">
          {message}
        </p>
      )}

      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => void start(kind)}
          className="min-h-12 px-5 rounded-full bg-canvas border border-border-soft text-base font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="h-4 w-4 shrink-0" />
          <span>আবার</span>
        </button>
        <button
          type="button"
          data-testid="close-game-btn"
          onClick={closeGameToMenu}
          className="min-h-12 px-5 rounded-full bg-canvas border border-border-soft text-base font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span>সব খেলা</span>
        </button>
      </div>
    </section>
  );
}
