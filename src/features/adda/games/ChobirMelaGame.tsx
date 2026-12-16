/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  CourtyardGameKey,
  EnrichedFamilyPhoto,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import { useShongi } from "@/lib/store";
import styles from "../AddaTheme.module.css";
import { GameLayout, type GameDifficulty } from "./GameLayout";

interface MemoryTile {
  uid: string;
  pairKey: string;
  labelBn: string;
  labelEn: string;
  photoUrl?: string;
  color: string;
}

const WATERCOLOR_MOTIFS = [
  { key: "shapla", bn: "শাপলা", en: "Water Lily", color: "#D67A89" },
  { key: "doyel", bn: "দোয়েল", en: "Doyel", color: "#285943" },
  { key: "nouka", bn: "নৌকা", en: "River Boat", color: "#73533E" },
  { key: "cha", bn: "চা", en: "Warm Tea", color: "#C65D36" },
  { key: "shiuli", bn: "শিউলি", en: "Shiuli", color: "#E9B65B" },
  { key: "hariken", bn: "হারিকেন", en: "Lantern", color: "#B87A44" },
];

function buildDeck(
  photos: EnrichedFamilyPhoto[],
  difficulty: GameDifficulty,
  round: number
): MemoryTile[] {
  const pairCount = difficulty === "relaxed" ? 3 : difficulty === "easy" ? 4 : 6;
  const bases: Omit<MemoryTile, "uid">[] = [];

  for (const photo of photos.slice(0, pairCount)) {
    bases.push({
      pairKey: `photo_${photo.id}`,
      labelBn: photo.caption || "পরিবারের ছবি",
      labelEn: photo.caption || "Family photo",
      photoUrl: photo.imageDataUrl,
      color: "#C65D36",
    });
  }

  for (const m of WATERCOLOR_MOTIFS) {
    if (bases.length >= pairCount) break;
    bases.push({
      pairKey: m.key,
      labelBn: m.bn,
      labelEn: m.en,
      color: m.color,
    });
  }

  const doubled = bases.flatMap((b) => [
    { ...b, uid: `${b.pairKey}_a` },
    { ...b, uid: `${b.pairKey}_b` },
  ]);

  // Deterministic friendly shuffle based on round
  return doubled
    .map((tile, i) => ({ tile, sortKey: ((i * 7 + round * 3) % 13) }))
    .sort((a, b) => a.sortKey - b.sortKey)
    .map((x) => x.tile);
}

export default function ChobirMelaGame({
  lang,
  photos,
  onExit,
  onRecordProgress,
}: {
  lang: AppLanguage;
  photos: EnrichedFamilyPhoto[];
  onExit: () => void;
  onRecordProgress: (input: {
    gameKey: CourtyardGameKey;
    score?: number;
    difficulty?: GameDifficulty;
    completed?: boolean;
  }) => Promise<void>;
}) {
  const isBn = lang === "bn";
  const { sendGameEvent } = useShongi();
  const [difficulty, setDifficulty] = useState<GameDifficulty>("relaxed");
  const [round, setRound] = useState(1);
  const [openUids, setOpenUids] = useState<string[]>([]);
  const [matchedKeys, setMatchedKeys] = useState<string[]>([]);
  const [hintKey, setHintKey] = useState<string | null>(null);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "দুটি করে কার্ড উল্টে একই ছবির জোড়া মেলান। কোনো তাড়া নেই।"
      : "Flip two cards gently to match pairs. Take all the time you need."
  );

  const sessionIdRef = useRef<string | null>(null);
  const startedRef = useRef(false);
  const completedRef = useRef(false);
  const lastTapMsRef = useRef(0);

  useEffect(() => {
    if (openUids.length > 0 || matchedKeys.length > 0) {
      lastTapMsRef.current = Date.now();
    }
  }, [openUids, matchedKeys]);

  useEffect(() => {
    const hb = setInterval(() => {
      if (!startedRef.current || completedRef.current || !sessionIdRef.current || document.hidden) return;
      if (Date.now() - lastTapMsRef.current > 60_000) {
        void sendGameEvent({
          sessionId: sessionIdRef.current,
          gameKind: "memory_pairs",
          gameTitle: "Chobir Mela",
          action: "pause",
          activeSecondsDelta: 0,
        });
        return;
      }
      void sendGameEvent({
        sessionId: sessionIdRef.current,
        gameKind: "memory_pairs",
        gameTitle: "Chobir Mela",
        action: "heartbeat",
        activeSecondsDelta: 15,
      });
    }, 15_000);

    const onHide = () => {
      if (document.hidden && startedRef.current && !completedRef.current) {
        void sendGameEvent({
          sessionId: sessionIdRef.current ?? undefined,
          gameKind: "memory_pairs",
          gameTitle: "Chobir Mela",
          action: "pause",
          activeSecondsDelta: 0,
        });
      }
    };
    const onPageHide = () => {
      if (startedRef.current && !completedRef.current) {
        navigator.sendBeacon?.(
          "/api/guardian/games",
          new Blob(
            [
              JSON.stringify({
                sessionId: sessionIdRef.current ?? undefined,
                gameKind: "memory_pairs",
                gameTitle: "Chobir Mela",
                action: "pause",
                activeSecondsDelta: 0,
              }),
            ],
            { type: "application/json" }
          )
        );
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearInterval(hb);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      if (startedRef.current && !completedRef.current) {
        void sendGameEvent({
          sessionId: sessionIdRef.current ?? undefined,
          gameKind: "memory_pairs",
          gameTitle: "Chobir Mela",
          action: "pause",
          activeSecondsDelta: 0,
        });
      }
    };
  }, [sendGameEvent]);

  const deck = useMemo(
    () => buildDeck(photos, difficulty, round),
    [photos, difficulty, round]
  );
  const totalPairs = deck.length / 2;

  function restart(nextDiff: GameDifficulty = difficulty) {
    setRound((r) => r + 1);
    setOpenUids([]);
    setMatchedKeys([]);
    setHintKey(null);
    setDifficulty(nextDiff);
  }

  function handleFlip(tile: MemoryTile) {
    if (matchedKeys.includes(tile.pairKey)) return;
    if (openUids.includes(tile.uid)) return;
    if (openUids.length >= 2) return;

    if (!startedRef.current) {
      startedRef.current = true;
      completedRef.current = false;
      void sendGameEvent({
        gameKind: "memory_pairs",
        gameTitle: "Chobir Mela",
        action: "start",
      }).then((sid) => {
        if (sid) sessionIdRef.current = sid;
      });
    }

    setHintKey(null);
    const nextOpen = [...openUids, tile.uid];
    setOpenUids(nextOpen);

    if (nextOpen.length === 2) {
      const first = deck.find((t) => t.uid === nextOpen[0])!;
      const second = tile;
      if (first.pairKey === second.pairKey) {
        const nextMatched = [...matchedKeys, first.pairKey];
        setMatchedKeys(nextMatched);
        setOpenUids([]);
        if (nextMatched.length === totalPairs) {
          completedRef.current = true;
          if (sessionIdRef.current) {
            void sendGameEvent({
              sessionId: sessionIdRef.current,
              gameKind: "memory_pairs",
              gameTitle: "Chobir Mela",
              action: "complete",
              activeSecondsDelta: 15,
            });
          }
          setEncouragement(
            isBn
              ? "দারুণ হয়েছে! সব জোড়া সুন্দরভাবে মিলিয়ে ফেলেছেন!"
              : "Wonderful! You matched every pair!"
          );
          void onRecordProgress({
            gameKey: "chobir_mela",
            score: totalPairs * 25,
            difficulty,
            completed: true,
          });
        } else {
          setEncouragement(
            isBn
              ? `বাহ! '${isBn ? first.labelBn : first.labelEn}' এর জোড়া মিলেছে!`
              : `Lovely match! You paired '${first.labelEn}'.`
          );
        }
      } else {
        setEncouragement(
          isBn
            ? "কোনো অসুবিধা নেই — ছবিগুলো মনে রেখে আবার চেষ্টা করুন!"
            : "No worries — remember where they sit and try again!"
        );
        setTimeout(() => setOpenUids([]), 950);
      }
    }
  }

  return (
    <GameLayout
      titleBn="ছবির মেলা"
      titleEn="Chobir Mela · Photo Pairs"
      subtitleBn={
        photos.length > 0
          ? "পরিবারের স্মৃতির ছবি ও বাংলার নকশা দিয়ে জোড়া মেলানো"
          : "বাংলার চেনা জলরঙের ছবি দিয়ে জোড়া মেলানো"
      }
      subtitleEn={
        photos.length > 0
          ? "Gentle pair matching with your permitted family photos & Bengali art"
          : "Gentle pair matching with Bengali watercolor motifs"
      }
      tutorialBn="একবারে দুটি কার্ডে ট্যাপ করুন। একই ছবি বা নকশা হলে জোড়া মিলে যাবে। সহজ বা মাঝারি আকার বেছে নিতে পারেন।"
      tutorialEn="Tap two cards at a time to uncover matching pairs. Adjust board size anytime using the pace pills above."
      lang={lang}
      scoreLabel={
        isBn
          ? `জোড়া: ${matchedKeys.length} / ${totalPairs}`
          : `Pairs: ${matchedKeys.length} / ${totalPairs}`
      }
      encouragement={encouragement}
      difficulty={difficulty}
      onDifficultyChange={(d) => restart(d)}
      onHint={() => {
        const unmatched = deck.find((t) => !matchedKeys.includes(t.pairKey));
        if (unmatched) {
          setHintKey(unmatched.pairKey);
          setEncouragement(
            isBn
              ? `ইঙ্গিত: সোনালি বর্ডার দেওয়া দুটি কার্ড একই জোড়া!`
              : `Hint: The two cards outlined in warm gold form a matching pair!`
          );
        }
      }}
      onRestart={() => restart(difficulty)}
      onExit={onExit}
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
        {deck.map((tile, idx) => {
          const isOpen =
            openUids.includes(tile.uid) || matchedKeys.includes(tile.pairKey);
          const isMatched = matchedKeys.includes(tile.pairKey);
          const isHinted = hintKey === tile.pairKey && !isMatched;
          return (
            <button
              key={tile.uid}
              type="button"
              data-testid={`memory-card-${idx}`}
              onClick={() => handleFlip(tile)}
              aria-label={
                isOpen
                  ? isBn
                    ? tile.labelBn
                    : tile.labelEn
                  : isBn
                    ? "ঢাকা কার্ড"
                    : "Hidden card"
              }
              className={`min-h-[120px] sm:min-h-[136px] rounded-[22px] border-2 p-3 flex flex-col items-center justify-center gap-2 transition-all ${
                isMatched
                  ? "bg-[#DCE9D8] border-[#285943]"
                  : isOpen
                    ? "bg-[#FFFDF7] border-[#C65D36]"
                    : isHinted
                      ? "bg-[#FFF6E5] border-[#E9B65B] ring-4 ring-[#E9B65B]/50"
                      : "bg-[#285943] text-[#FFF8ED] border-[#1D4433] hover:bg-[#316A50]"
              }`}
            >
              {isOpen ? (
                tile.photoUrl ? (
                  <>
                    <img
                      src={tile.photoUrl}
                      alt={tile.labelEn}
                      className="w-16 h-16 rounded-2xl object-cover border border-[#E7DCC8]"
                    />
                    <span className="text-[14px] font-semibold text-[#243B30] line-clamp-1">
                      {isBn ? tile.labelBn : tile.labelEn}
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      className="w-12 h-12 rounded-full border-2 border-[#FFFDF7] shadow-xs"
                      style={{ backgroundColor: tile.color }}
                    />
                    <span className="text-[17px] font-bold text-[#243B30]">
                      {isBn ? tile.labelBn : tile.labelEn}
                    </span>
                  </>
                )
              ) : (
                <span className="text-[26px] font-bold text-[#E9B65B]" aria-hidden="true">
                  ✦
                </span>
              )}
            </button>
          );
        })}
      </div>

      {matchedKeys.length === totalPairs && (
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => restart(difficulty)}
            className={`${styles.terracottaBtn} min-h-[54px] px-7 rounded-2xl text-[18px] font-semibold`}
          >
            {isBn ? "আবার খেলুন" : "Play Again"}
          </button>
        </div>
      )}
    </GameLayout>
  );
}
