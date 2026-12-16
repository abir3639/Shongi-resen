"use client";

import React, { useState } from "react";
import { Check, ZoomIn, ZoomOut } from "lucide-react";
import type { CourtyardGameKey } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";
import { GameLayout } from "./GameLayout";

interface VillageDiff {
  id: string;
  labelBn: string;
  labelEn: string;
  cx: number;
  cy: number;
  r: number;
}

const DIFFERENCES: VillageDiff[] = [
  { id: "sun", labelBn: "আকাশের সূর্য / মেঘ", labelEn: "Sun color in the sky", cx: 300, cy: 52, r: 30 },
  { id: "hut_door", labelBn: "কুঁড়েঘরের জানালা", labelEn: "Window on the village hut", cx: 92, cy: 146, r: 28 },
  { id: "boat_sail", labelBn: "পুকুরের নৌকার পাল", labelEn: "Sail on the wooden boat", cx: 235, cy: 192, r: 32 },
  { id: "duck", labelBn: "পুকুরে সাদা হাঁস", labelEn: "Extra white duck in the pond", cx: 146, cy: 208, r: 28 },
  { id: "bird", labelBn: "গাছের ডালে পাখি", labelEn: "Bird perched by the palm tree", cx: 332, cy: 112, r: 28 },
];

function VillageSceneSvg({
  variant,
  foundIds,
  hintId,
  onSpotClick,
}: {
  variant: "original" | "modified";
  foundIds: string[];
  hintId: string | null;
  onSpotClick?: (id: string) => void;
}) {
  const isMod = variant === "modified";
  return (
    <svg
      viewBox="0 0 380 240"
      className="w-full h-auto rounded-[18px] border border-[#DFD2BA] bg-[#FAF4E6]"
      role="img"
      aria-label={isMod ? "Second Bengali village scene" : "Original Bengali village scene"}
    >
      {/* Sky */}
      <rect x="0" y="0" width="380" height="145" fill="#FBEFD4" />
      {/* Diff 1: Sun */}
      <circle cx="300" cy="52" r="22" fill={isMod ? "#E68A57" : "#F3CA62"} />
      {/* Soft clouds */}
      <ellipse cx="90" cy="48" rx="34" ry="13" fill="#FFFDF7" opacity="0.85" />
      <ellipse cx="195" cy="36" rx="26" ry="10" fill="#FFFDF7" opacity="0.75" />

      {/* Distant green trees & paddy field */}
      <path d="M0 140 Q95 110 190 132 T380 128 L380 175 L0 175 Z" fill="#9AC091" />
      <path d="M0 155 Q120 140 240 154 T380 148 L380 240 L0 240 Z" fill="#C9DDA9" />

      {/* Traditional Thatched Village Hut */}
      <rect x="44" y="122" width="84" height="52" rx="4" fill="#E8D2AF" stroke="#73533E" strokeWidth="1.5" />
      <polygon points="34,124 86,86 138,124" fill="#B57A45" stroke="#73533E" strokeWidth="1.5" />
      <rect x="58" y="142" width="18" height="32" rx="3" fill="#73533E" />
      {/* Diff 2: Extra terracotta window on hut */}
      {isMod && (
        <rect x="92" y="138" width="20" height="18" rx="3" fill="#C65D36" stroke="#73533E" strokeWidth="1.5" />
      )}

      {/* Palm tree on right */}
      <path d="M332 182 Q325 135 330 96" stroke="#73533E" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M330 96 Q304 82 292 98" stroke="#285943" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M330 96 Q356 80 368 98" stroke="#285943" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M330 96 Q326 68 340 66" stroke="#3C7652" strokeWidth="5" fill="none" strokeLinecap="round" />
      {/* Diff 5: Little bird near palm */}
      {isMod && (
        <g transform="translate(324, 106)">
          <ellipse cx="8" cy="8" rx="8" ry="5.5" fill="#243B30" />
          <circle cx="15" cy="4" r="4" fill="#243B30" />
          <polygon points="18,4 23,5 18,7" fill="#E9B65B" />
        </g>
      )}

      {/* Village Pond */}
      <ellipse cx="206" cy="204" rx="135" ry="30" fill="#8FBDC2" opacity="0.88" />
      <ellipse cx="206" cy="204" rx="115" ry="20" fill="#A5CFD3" opacity="0.55" />

      {/* Wooden Boat */}
      <path d="M206 198 Q236 212 268 198 L260 208 Q236 216 214 208 Z" fill="#73533E" />
      {/* Diff 3: Colorful Bengali sail on modified boat */}
      {isMod && (
        <polygon points="236,198 236,162 258,192" fill="#C65D36" stroke="#FFFDF7" strokeWidth="1.2" />
      )}

      {/* White Duck #1 (both) */}
      <g transform="translate(178, 198)">
        <ellipse cx="10" cy="8" rx="9" ry="5" fill="#FFFDF7" />
        <circle cx="17" cy="3" r="3.5" fill="#FFFDF7" />
        <polygon points="20,3 24,4 20,5" fill="#E99A3B" />
      </g>
      {/* Diff 4: Second white duck in pond */}
      {isMod && (
        <g transform="translate(136, 200)">
          <ellipse cx="10" cy="8" rx="9" ry="5" fill="#FFFDF7" />
          <circle cx="17" cy="3" r="3.5" fill="#FFFDF7" />
          <polygon points="20,3 24,4 20,5" fill="#E99A3B" />
        </g>
      )}

      {/* Found markers + clickable hotspots on modified image */}
      {DIFFERENCES.map((d) => {
        const isFound = foundIds.includes(d.id);
        const isHinted = hintId === d.id;
        return (
          <g
            key={d.id}
            onClick={() => onSpotClick?.(d.id)}
            style={{ cursor: onSpotClick ? "pointer" : "default" }}
          >
            <circle
              cx={d.cx}
              cy={d.cy}
              r={d.r}
              fill={
                isFound
                  ? "rgba(40, 89, 67, 0.22)"
                  : isHinted
                    ? "rgba(233, 182, 91, 0.35)"
                    : "transparent"
              }
              stroke={
                isFound
                  ? "#285943"
                  : isHinted
                    ? "#C65D36"
                    : "transparent"
              }
              strokeWidth={isFound || isHinted ? 3 : 0}
              strokeDasharray={isHinted && !isFound ? "6 4" : undefined}
            />
          </g>
        );
      })}
    </svg>
  );
}

export default function AmaderGramGame({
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
  const [foundIds, setFoundIds] = useState<string[]>([]);
  const [hintId, setHintId] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [encouragement, setEncouragement] = useState<string | null>(
    isBn
      ? "দুটি গ্রামের ছবির মধ্যে ৫টি ছোট অমিল লুকিয়ে আছে। দ্বিতীয় ছবিতে ট্যাপ করুন বা নিচের তালিকা থেকে বেছে নিন।"
      : "There are 5 gentle differences between the two village scenes. Tap them on the second image or select from the accessible checklist below."
  );

  function markDifference(id: string) {
    if (foundIds.includes(id)) return;
    const diff = DIFFERENCES.find((d) => d.id === id);
    if (!diff) return;
    const next = [...foundIds, id];
    setFoundIds(next);
    setHintId(null);

    if (next.length === DIFFERENCES.length) {
      setEncouragement(
        isBn
          ? "অসাধারণ! দুটি গ্রামের ছবির সব ৫টি অমিল খুঁজে বের করেছেন!"
          : "Wonderful eyes! You spotted all 5 differences in our village scene!"
      );
      void onRecordProgress({
        gameKey: "amader_gram",
        score: 100,
        completed: true,
      });
    } else {
      setEncouragement(
        isBn
          ? `বাহ! '${diff.labelBn}' খুঁজে পেয়েছেন (${next.length}/${DIFFERENCES.length})।`
          : `Great eye! You found '${diff.labelEn}' (${next.length}/${DIFFERENCES.length}).`
      );
    }
  }

  function handleHint() {
    const remaining = DIFFERENCES.find((d) => !foundIds.includes(d.id));
    if (remaining) {
      setHintId(remaining.id);
      setEncouragement(
        isBn
          ? `একটু খেয়াল করুন — '${remaining.labelBn}' এর দিকে তাকিয়ে দেখুন!`
          : `Gentle hint — look around '${remaining.labelEn}'!`
      );
    }
  }

  return (
    <GameLayout
      titleBn="আমাদের গ্রাম"
      titleEn="Amader Gram · Village Differences"
      subtitleBn="বাংলার শান্ত গ্রামের দুটি ছবির অমিল খুঁজে বের করুন"
      subtitleEn="Spot 5 gentle differences in our Bengali village painting"
      tutorialBn="প্রথম ও দ্বিতীয় গ্রামের ছবি দুটি পাশাপাশি দেখুন। দ্বিতীয় ছবিতে যেখানে অমিল চোখে পড়বে সেখানে ট্যাপ করুন। বড় করে দেখতে জুম বোতাম চাপুন।"
      tutorialEn="Compare the two village scenes side by side and tap the differences on the second scene. You can also zoom in or use the accessible buttons below."
      lang={lang}
      scoreLabel={
        isBn
          ? `খুঁজে পেয়েছেন: ${foundIds.length} / ${DIFFERENCES.length}`
          : `Found: ${foundIds.length} / ${DIFFERENCES.length}`
      }
      encouragement={encouragement}
      onHint={handleHint}
      onRestart={() => {
        setFoundIds([]);
        setHintId(null);
      }}
      onExit={onExit}
    >
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="min-h-[44px] px-4 rounded-xl bg-[#FFFDF7] border border-[#E7DCC8] text-[#243B30] text-[15px] font-semibold inline-flex items-center gap-2"
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            <span>
              {zoomed
                ? isBn
                  ? "স্বাভাবিক আকার"
                  : "Normal Size"
                : isBn
                  ? "ছবি বড় করে দেখুন"
                  : "Zoom In"}
            </span>
          </button>
        </div>

        <div
          className={`grid gap-4 ${zoomed ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2"}`}
        >
          <div>
            <p className="text-[15px] font-bold text-[#536451] mb-1.5">
              {isBn ? "১. মূল ছবি" : "1. Original Village"}
            </p>
            <VillageSceneSvg
              variant="original"
              foundIds={foundIds}
              hintId={null}
            />
          </div>
          <div>
            <p className="text-[15px] font-bold text-[#C65D36] mb-1.5">
              {isBn ? "২. এখানে অমিল ট্যাপ করুন" : "2. Tap Differences Here"}
            </p>
            <VillageSceneSvg
              variant="modified"
              foundIds={foundIds}
              hintId={hintId}
              onSpotClick={markDifference}
            />
          </div>
        </div>

        {/* Accessible keyboard & screen-reader interactive choices */}
        <div className="rounded-[20px] bg-[#FFFDF7] border border-[#E7DCC8] p-4">
          <p className="text-[14px] font-semibold text-[#536451] mb-2">
            {isBn
              ? "কীবোর্ড বা সহজ স্পর্শের জন্য অমিলগুলো:"
              : "Accessible difference selector:"}
          </p>
          <div className="flex flex-wrap gap-2">
            {DIFFERENCES.map((d) => {
              const found = foundIds.includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => markDifference(d.id)}
                  className={`min-h-[44px] px-4 rounded-full text-[15px] font-semibold border inline-flex items-center gap-1.5 ${
                    found
                      ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                      : "bg-[#FFF8ED] text-[#243B30] border-[#E7DCC8] hover:border-[#C65D36]"
                  }`}
                >
                  {found && <Check className="w-4 h-4" />}
                  <span>{isBn ? d.labelBn : d.labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>

        {foundIds.length === DIFFERENCES.length && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                setFoundIds([]);
                setHintId(null);
              }}
              className={`${styles.terracottaBtn} min-h-[54px] px-7 rounded-2xl text-[18px] font-semibold`}
            >
              {isBn ? "আবার খেলুন" : "Play Again"}
            </button>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
