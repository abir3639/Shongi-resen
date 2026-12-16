"use client";

import React, { useState } from "react";
import {
  Expand,
  Flower2,
  Heart,
  Leaf,
  RotateCw,
  Sparkles,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type { AppLanguage, FamilyGardenState } from "@/lib/domain/types";
import { formatRelativeTime } from "./media-utils";
import styles from "./TodayExperience.module.css";
import { useInViewActive } from "./useTodayHub";

interface FamilyGardenCardProps {
  lang: AppLanguage;
  nowMs: number;
  timeOfDay: "morning" | "afternoon" | "evening" | "night";
  garden: FamilyGardenState | null;
}

const STAGE_META: Record<
  1 | 2 | 3 | 4 | 5,
  { en: string; bn: string; nextHintEn: string; nextHintBn: string }
> = {
  1: {
    en: "Small seedling",
    bn: "ছোট চারাগাছ",
    nextHintEn: "Every check-in, call or moment helps your tree sprout.",
    nextHintBn: "প্রতিটি খোঁজখবর, কল আর ভালোবাসায় চারাগাছ বড় হবে।",
  },
  2: {
    en: "Young tree",
    bn: "কচি গাছ",
    nextHintEn: "Keep sharing family moments to bloom the first flowers.",
    nextHintBn: "পরিবারের সাথে মুহূর্ত ভাগ করলে প্রথম ফুল ফুটবে।",
  },
  3: {
    en: "Flowering tree",
    bn: "ফুলে ভরা গাছ",
    nextHintEn: "Your shared garden is blossoming with warmth.",
    nextHintBn: "সবার ভালোবাসায় বাগানে সুন্দর ফুল ফুটেছে।",
  },
  4: {
    en: "Family garden",
    bn: "পারিবারিক বাগান",
    nextHintEn: "Butterflies and flowers gather around your tree.",
    nextHintBn: "প্রজাপতি আর ফুলে ভরে উঠছে পারিবারিক বাগান।",
  },
  5: {
    en: "Mature family garden",
    bn: "সমৃদ্ধ পারিবারিক বাগান",
    nextHintEn: "A flourishing sanctuary grown together with love.",
    nextHintBn: "সবার ভালোবাসায় গড়ে ওঠা সমৃদ্ধ বাগান।",
  },
};

function GardenDioramaSvg({
  stage,
  timeOfDay,
  flowersCount,
  butterfliesCount,
  plantsCount,
  heartsCount,
  rustling,
  butterflyFlutter,
  onTapTree,
  onTapFlower,
  onTapButterfly,
  expanded = false,
  tiltDeg = 0,
  lang,
}: {
  stage: 1 | 2 | 3 | 4 | 5;
  timeOfDay: "morning" | "afternoon" | "evening" | "night";
  flowersCount: number;
  butterfliesCount: number;
  plantsCount: number;
  heartsCount: number;
  rustling: boolean;
  butterflyFlutter: boolean;
  onTapTree: () => void;
  onTapFlower: (idx: number) => void;
  onTapButterfly: () => void;
  expanded?: boolean;
  tiltDeg?: number;
  lang: AppLanguage;
}) {
  const isBn = lang === "bn";
  const skyPalette = {
    morning: { top: "#FFF7EA", mid: "#FFE9CA", bot: "#F7F4EA" },
    afternoon: { top: "#F2FAFF", mid: "#FFF6EA", bot: "#F6F9F2" },
    evening: { top: "#FFE3CE", mid: "#FFD1B4", bot: "#F9EBE1" },
    night: { top: "#202446", mid: "#313665", bot: "#3A3F6E" },
  }[timeOfDay];

  const isNight = timeOfDay === "night";
  const visibleFlowers = Math.min(6, Math.max(stage >= 3 ? 2 : 0, flowersCount));
  const visiblePlants = Math.min(4, Math.max(stage >= 4 ? 1 : 0, plantsCount));
  const showButterflies = stage >= 3 || butterfliesCount > 0;
  const showBench = stage >= 2;
  const showLantern = stage >= 4 || isNight;
  const showBird = stage >= 3 || timeOfDay === "morning";

  return (
    <div
      className={`${styles.gardenStage} select-none`}
      style={{
        transform:
          tiltDeg !== 0
            ? `perspective(900px) rotateY(${tiltDeg}deg)`
            : undefined,
      }}
    >
      <svg
        viewBox="0 0 360 220"
        className={`w-full ${expanded ? "h-[250px] sm:h-[300px]" : "h-[188px] sm:h-[208px]"} block`}
        role="img"
        aria-label={
          isBn
            ? `আমাদের পারিবারিক বাগান — ধাপ ${stage}: ${STAGE_META[stage].bn}`
            : `Our family garden — Stage ${stage}: ${STAGE_META[stage].en}`
        }
      >
        <defs>
          <linearGradient
            id={`gSky-${expanded ? "exp" : "card"}`}
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop offset="0%" stopColor={skyPalette.top} />
            <stop offset="65%" stopColor={skyPalette.mid} />
            <stop offset="100%" stopColor={skyPalette.bot} />
          </linearGradient>
          <radialGradient
            id={`gMeadow-${expanded ? "exp" : "card"}`}
            cx="48%"
            cy="28%"
            r="68%"
          >
            <stop offset="0%" stopColor={isNight ? "#4E8B63" : "#A4DB8B"} />
            <stop offset="65%" stopColor={isNight ? "#336547" : "#67B365"} />
            <stop offset="100%" stopColor={isNight ? "#224632" : "#44874C"} />
          </radialGradient>
          <linearGradient
            id={`gEarth-${expanded ? "exp" : "card"}`}
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop offset="0%" stopColor={isNight ? "#6D5444" : "#C49574"} />
            <stop offset="100%" stopColor={isNight ? "#443228" : "#8F654B"} />
          </linearGradient>
          <radialGradient
            id={`gCanopyLight-${expanded ? "exp" : "card"}`}
            cx="32%"
            cy="26%"
            r="72%"
          >
            <stop offset="0%" stopColor={isNight ? "#66AC7B" : "#9EE07A"} />
            <stop offset="55%" stopColor={isNight ? "#3D7E55" : "#4CA85D"} />
            <stop offset="100%" stopColor={isNight ? "#245439" : "#2D7747"} />
          </radialGradient>
          <radialGradient
            id={`gSunGlow-${expanded ? "exp" : "card"}`}
            cx="50%"
            cy="50%"
            r="50%"
          >
            <stop
              offset="0%"
              stopColor={
                timeOfDay === "evening"
                  ? "#FF8A42"
                  : isNight
                    ? "#FFF6C8"
                    : "#FFD782"
              }
              stopOpacity="0.95"
            />
            <stop
              offset="100%"
              stopColor={timeOfDay === "evening" ? "#FF5900" : "#FFE09E"}
              stopOpacity="0"
            />
          </radialGradient>
        </defs>

        {/* Backdrop sky */}
        <rect
          width="360"
          height="220"
          rx="20"
          fill={`url(#gSky-${expanded ? "exp" : "card"})`}
        />

        {/* Celestial light: sun / sunset / crescent moon */}
        {isNight ? (
          <g>
            <circle cx="294" cy="44" r="24" fill="#FFF7CC" opacity="0.14" />
            <path
              d="M300 31a13 13 0 1 0 9 22 10.5 10.5 0 1 1-9-22Z"
              fill="#FFF4C2"
            />
            {[
              [42, 34],
              [88, 22],
              [142, 36],
              [220, 26],
              [254, 48],
              [332, 62],
            ].map(([cx, cy], idx) => (
              <circle
                key={idx}
                cx={cx}
                cy={cy}
                r={idx % 2 === 0 ? 1.8 : 1.2}
                fill="#FFF8D6"
                className={styles.starTwinkle}
                style={{ animationDelay: `${idx * 450}ms` }}
              />
            ))}
          </g>
        ) : (
          <g>
            <circle
              cx={timeOfDay === "morning" ? 68 : 294}
              cy={timeOfDay === "evening" ? 72 : 46}
              r="38"
              fill={`url(#gSunGlow-${expanded ? "exp" : "card"})`}
            />
            <circle
              cx={timeOfDay === "morning" ? 68 : 294}
              cy={timeOfDay === "evening" ? 72 : 46}
              r="14"
              fill={timeOfDay === "evening" ? "#FF8A42" : "#FFCF70"}
            />
            {/* Soft clouds */}
            <g className={styles.cloudDrift} opacity="0.82">
              <ellipse cx="104" cy="40" rx="22" ry="9" fill="#FFFFFF" />
              <ellipse cx="118" cy="36" rx="14" ry="8" fill="#FFFFFF" />
            </g>
            <g className={styles.cloudDriftSlow} opacity="0.65">
              <ellipse cx="242" cy="54" rx="18" ry="7" fill="#FFFFFF" />
            </g>
          </g>
        )}

        {/* Diorama floating island soft drop shadow */}
        <ellipse
          cx="180"
          cy="198"
          rx="126"
          ry="14"
          fill={isNight ? "#111329" : "#2D4B34"}
          opacity="0.16"
        />

        {/* 3D Miniature Earth Rim */}
        <path
          d="M54 156 C54 186 112 198 180 198 C248 198 306 186 306 156 L306 168 C306 196 248 208 180 208 C112 208 54 196 54 168 Z"
          fill={`url(#gEarth-${expanded ? "exp" : "card"})`}
        />

        {/* Miniature Grass Island Top */}
        <ellipse
          cx="180"
          cy="158"
          rx="126"
          ry="36"
          fill={`url(#gMeadow-${expanded ? "exp" : "card"})`}
        />

        {/* Soft sunlit meadow highlight */}
        <ellipse
          cx="166"
          cy="148"
          rx="74"
          ry="18"
          fill="#FFFFFF"
          opacity={isNight ? "0.06" : "0.18"}
        />

        {/* Rounded warm stepping stones */}
        <ellipse cx="136" cy="176" rx="13" ry="5" fill="#EDE1D2" />
        <ellipse cx="164" cy="183" rx="15" ry="5.5" fill="#E3D2BE" />
        <ellipse cx="195" cy="181" rx="11" ry="4.5" fill="#EDE1D2" />

        {/* Tiny wooden garden bench (Stage 2+) */}
        {showBench && (
          <g transform="translate(226, 138)">
            <ellipse cx="20" cy="24" rx="18" ry="4" fill="#2A4D33" opacity="0.22" />
            <rect x="4" y="12" width="4" height="12" rx="1.5" fill="#7D4F30" />
            <rect x="32" y="12" width="4" height="12" rx="1.5" fill="#7D4F30" />
            <rect x="2" y="11" width="36" height="5.5" rx="2.5" fill="#C98A56" />
            <rect x="4" y="3" width="32" height="5" rx="2.2" fill="#D99B66" />
          </g>
        )}

        {/* Warm garden lantern (Stage 4+ or Night) */}
        {showLantern && (
          <g transform="translate(96, 124)">
            <rect x="8" y="14" width="3" height="24" rx="1.5" fill="#5A4A42" />
            <circle
              cx="9.5"
              cy="12"
              r={isNight ? 18 : 10}
              fill="#FFBD6B"
              opacity={isNight ? 0.34 : 0.16}
            />
            <rect x="5" y="7" width="9" height="9" rx="3" fill="#FFE6B3" stroke="#7A5B47" strokeWidth="1.2" />
          </g>
        )}

        {/* Decorative miniature plants (earned by Daily Fun puzzles) */}
        {Array.from({ length: visiblePlants }).map((_, idx) => {
          const coords = [
            [86, 162],
            [114, 150],
            [266, 160],
            [246, 174],
          ][idx];
          return (
            <g key={idx} transform={`translate(${coords[0]}, ${coords[1]})`}>
              <ellipse cx="0" cy="7" rx="11" ry="4" fill="#295A3A" opacity="0.2" />
              <path d="M0 6 C-8 2 -11 -7 -4 -9 C0 -6 2 0 0 6Z" fill="#4BA862" />
              <path d="M0 6 C8 2 11 -7 4 -9 C0 -6 -2 0 0 6Z" fill="#6EC277" />
              <path d="M0 6 C-2 -3 2 -12 0 -13 C3 -8 3 -1 0 6Z" fill="#89D685" />
            </g>
          );
        })}

        {/* Central Living Tree (interactive tap button!) */}
        <g
          role="button"
          tabIndex={0}
          aria-label={
            isBn
              ? "গাছে ট্যাপ করে পাতা নাড়ুন"
              : "Tap the garden tree to rustle the leaves"
          }
          onClick={onTapTree}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onTapTree();
            }
          }}
          className={`cursor-pointer ${rustling ? styles.gardenTreeTap : ""}`}
        >
          {/* Trunk shadow */}
          <ellipse cx="180" cy="158" rx={stage === 1 ? 14 : 26} ry="7" fill="#244B31" opacity="0.26" />

          {stage === 1 ? (
            /* Stage 1: Tender glowing seedling */
            <g className={styles.gardenCanopy}>
              <path
                d="M180 158 C180 144 179 135 180 124"
                stroke="#6AA85E"
                strokeWidth="4.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M180 132 C164 128 158 114 171 112 C178 113 181 122 180 132Z"
                fill="#73C46C"
              />
              <path
                d="M180 126 C196 121 202 108 189 106 C182 108 179 117 180 126Z"
                fill="#97DF83"
              />
            </g>
          ) : (
            /* Stages 2-5: Sculpted warm tree with scaling canopy */
            <g>
              {/* Sculpted trunk & branches */}
              <path
                d="M170 158 C173 136 173 118 172 104 L188 104 C187 118 188 138 192 158 Z"
                fill="#8B5A3C"
              />
              <path
                d="M178 122 L158 102 M183 118 L202 99"
                stroke="#8B5A3C"
                strokeWidth="6"
                strokeLinecap="round"
              />

              {/* Layered canopy puffs */}
              <g className={styles.gardenCanopy}>
                <circle
                  cx="180"
                  cy="78"
                  r={stage >= 4 ? 42 : stage === 3 ? 36 : 30}
                  fill={`url(#gCanopyLight-${expanded ? "exp" : "card"})`}
                />
                <circle
                  cx={stage >= 4 ? 144 : 152}
                  cy="92"
                  r={stage >= 4 ? 29 : 24}
                  fill={`url(#gCanopyLight-${expanded ? "exp" : "card"})`}
                />
                <circle
                  cx={stage >= 4 ? 216 : 208}
                  cy="92"
                  r={stage >= 4 ? 29 : 24}
                  fill={`url(#gCanopyLight-${expanded ? "exp" : "card"})`}
                />
                {stage >= 4 && (
                  <>
                    <circle cx="160" cy="64" r="24" fill="#89D677" opacity="0.65" />
                    <circle cx="200" cy="68" r="21" fill="#77C96F" opacity="0.58" />
                  </>
                )}

                {/* Warm blossoms inside canopy (Stage 3+) */}
                {(stage >= 3 || flowersCount > 0) && (
                  <g>
                    {[
                      [156, 86, "#FFB37B"],
                      [194, 72, "#FFD5A6"],
                      [175, 96, "#FF8A42"],
                      [210, 94, "#FFE1BD"],
                    ]
                      .slice(0, stage >= 4 ? 4 : 2)
                      .map(([fx, fy, color], idx) => (
                        <circle
                          key={idx}
                          cx={fx as number}
                          cy={fy as number}
                          r="4.2"
                          fill={color as string}
                        />
                      ))}
                  </g>
                )}

                {/* Tiny floating heart buds when love has been shared */}
                {heartsCount > 0 && (
                  <g className={styles.gardenPollen}>
                    <path
                      d="M178 49s-5-3-6.2-6c-1-2.2.3-4.3 2.5-4.3 1.3 0 2.4.7 3.7 2 1.3-1.3 2.4-2 3.7-2 2.2 0 3.5 2.1 2.5 4.3-1.2 3-6.2 6-6.2 6Z"
                      fill="#FF6A3D"
                      opacity="0.9"
                    />
                  </g>
                )}
              </g>
            </g>
          )}
        </g>

        {/* Tappable meadow flowers revealing milestones */}
        {Array.from({ length: visibleFlowers }).map((_, idx) => {
          const spots = [
            [116, 168, "#FF7A38"],
            [212, 166, "#FF9A52"],
            [146, 160, "#FFB86C"],
            [244, 152, "#FF6E4A"],
            [98, 152, "#FFC978"],
            [274, 166, "#FF8E53"],
          ];
          const [cx, cy, color] = spots[idx];
          return (
            <g
              key={idx}
              role="button"
              tabIndex={0}
              aria-label={
                isBn
                  ? `ফুল ${idx + 1} — বাগানের স্মৃতি দেখুন`
                  : `Flower ${idx + 1} — reveal garden milestone`
              }
              onClick={() => onTapFlower(idx)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onTapFlower(idx);
                }
              }}
              className="cursor-pointer"
              transform={`translate(${cx}, ${cy})`}
            >
              <line x1="0" y1="0" x2="0" y2="10" stroke="#397B48" strokeWidth="2" />
              <circle cx="0" cy="-4" r="3.6" fill={color as string} />
              <circle cx="4" cy="0" r="3.6" fill={color as string} />
              <circle cx="-4" cy="0" r="3.6" fill={color as string} />
              <circle cx="0" cy="4" r="3.6" fill={color as string} />
              <circle cx="0" cy="0" r="2.6" fill="#FFF4C2" />
            </g>
          );
        })}

        {/* Perched or gliding songbird */}
        {showBird && (
          <g className={styles.birdGlide} transform="translate(122, 66)">
            <ellipse cx="8" cy="8" rx="6" ry="4" fill="#FF8A42" />
            <circle cx="13" cy="6" r="3" fill="#FF6B2B" />
            <polygon points="16,5.5 19.5,6.5 16,7.5" fill="#F9C74F" />
            <path d="M2 7 L-3 4 L2 10 Z" fill="#E65100" />
          </g>
        )}

        {/* Interactive Butterflies */}
        {showButterflies && (
          <g
            role="button"
            tabIndex={0}
            aria-label={
              isBn ? "প্রজাপতিতে ট্যাপ করুন" : "Tap the butterfly"
            }
            onClick={onTapButterfly}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onTapButterfly();
              }
            }}
            className={`cursor-pointer ${
              butterflyFlutter ? styles.gardenTreeTap : styles.gardenButterfly
            }`}
            transform="translate(232, 74)"
          >
            <ellipse cx="-4" cy="-2" rx="5.5" ry="4" fill="#FF9852" opacity="0.92" />
            <ellipse cx="4" cy="-2" rx="5.5" ry="4" fill="#FFBB82" opacity="0.92" />
            <ellipse cx="-3" cy="3" rx="3.5" ry="2.6" fill="#FF5900" />
            <ellipse cx="3" cy="3" rx="3.5" ry="2.6" fill="#FF8A42" />
            <rect x="-1" y="-5" width="2" height="10" rx="1" fill="#3A281E" />
          </g>
        )}

        {/* Floating golden pollen or evening/night fireflies */}
        {(timeOfDay === "evening" || isNight
          ? [
              [84, 114],
              [136, 94],
              [248, 112],
              [278, 134],
            ]
          : [
              [110, 96],
              [224, 114],
              [152, 54],
            ]
        ).map(([px, py], idx) => (
          <circle
            key={idx}
            cx={px}
            cy={py}
            r={timeOfDay === "evening" || isNight ? 2.6 : 1.9}
            fill={timeOfDay === "evening" || isNight ? "#FFE27A" : "#FFF3C4"}
            className={
              timeOfDay === "evening" || isNight
                ? styles.gardenFirefly
                : styles.gardenPollen
            }
            style={{ animationDelay: `${idx * 650}ms` }}
          />
        ))}
      </svg>
    </div>
  );
}

export function FamilyGardenCard({
  lang,
  nowMs,
  timeOfDay,
  garden,
}: FamilyGardenCardProps) {
  const isBn = lang === "bn";
  const { ref, inView } = useInViewActive();
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [rustling, setRustling] = useState(false);
  const [butterflyFlutter, setButterflyFlutter] = useState(false);
  const [tiltDeg, setTiltDeg] = useState(0);
  const [activeTip, setActiveTip] = useState<string | null>(null);

  const stage = (garden?.stage ?? 1) as 1 | 2 | 3 | 4 | 5;
  const stageInfo = STAGE_META[stage];
  const recentEvents = garden?.recentEvents ?? [];

  function triggerTreeTap() {
    setRustling(false);
    requestAnimationFrame(() => setRustling(true));
    setActiveTip(
      isBn
        ? "পাতাগুলো বাতাসে দুলছে! পরিবারের প্রতিটি সুন্দর মুহূর্ত বাগানকে বড় করে।"
        : "The leaves rustled gently! Every shared family moment helps the garden flourish."
    );
    setTimeout(() => setRustling(false), 680);
  }

  function triggerFlowerTap(idx: number) {
    const ev = recentEvents[idx] ?? recentEvents[0] ?? null;
    if (ev) {
      setActiveTip(
        `${isBn ? ev.labelBn : ev.labelEn} · ${ev.actorName}`
      );
    } else {
      setActiveTip(
        isBn
          ? "পরিবারের সাথে কল করলে বা ভালোবাসা পাঠালে নতুন ফুল ফুটবে।"
          : "New flowers bloom when your family shares calls, photos, and love."
      );
    }
  }

  function triggerButterflyTap() {
    setButterflyFlutter(false);
    requestAnimationFrame(() => setButterflyFlutter(true));
    setActiveTip(
      isBn
        ? "প্রজাপতিটা বাগান ঘুরে দেখছে!"
        : "The butterfly fluttered across your family garden!"
    );
    setTimeout(() => setButterflyFlutter(false), 680);
  }

  return (
    <section
      ref={ref}
      aria-labelledby="family-garden-heading"
      data-testid="family-garden-section"
      className={`${styles.gardenCard} ${styles.enterUp} ${styles.stagger4} ${
        !inView ? styles.paused : ""
      } p-4 sm:p-5 space-y-3.5`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#2E7D52]">
            <Leaf className="h-3.5 w-3.5" />
            <span>
              {isBn
                ? `ধাপ ${stage} · ${stageInfo.bn}`
                : `Stage ${stage} · ${stageInfo.en}`}
            </span>
          </p>
          <h2
            id="family-garden-heading"
            className="text-xl font-semibold tracking-tight text-[#191919] mt-0.5"
          >
            {isBn ? "আমাদের পারিবারিক বাগান" : "Our family garden"}
          </h2>
          <p className="text-sm text-[#555555]">
            {isBn
              ? "দেখুন, সবাই মিলে আমরা কী সুন্দর বাগান গড়ে তুলছি।"
              : "Look what we are growing together."}
          </p>
        </div>

        <button
          type="button"
          data-testid="visit-garden-btn"
          onClick={() => setExpandedOpen(true)}
          className="min-h-10 px-3.5 rounded-full bg-white border border-[#D8E5D4] hover:border-[#2E7D52] text-xs font-bold text-[#1E5939] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          <Expand className="h-3.5 w-3.5" />
          <span>{isBn ? "বাগান দেখুন" : "Visit garden"}</span>
        </button>
      </div>

      {/* Miniature Living Diorama */}
      <GardenDioramaSvg
        stage={stage}
        timeOfDay={timeOfDay}
        flowersCount={garden?.flowersCount ?? 0}
        butterfliesCount={garden?.butterfliesCount ?? 0}
        plantsCount={garden?.plantsCount ?? 0}
        heartsCount={garden?.heartsCount ?? 0}
        rustling={rustling}
        butterflyFlutter={butterflyFlutter}
        onTapTree={triggerTreeTap}
        onTapFlower={triggerFlowerTap}
        onTapButterfly={triggerButterflyTap}
        lang={lang}
      />

      {activeTip && (
        <p
          role="status"
          data-testid="garden-interaction-tip"
          className="rounded-[14px] bg-white/90 border border-[#DFEAD9] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#214D34]"
        >
          {activeTip}
        </p>
      )}

      {/* Accessible text progress summary */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#3C5644]">
        <span className="rounded-full bg-white border border-[#E2EBDE] px-2.5 py-1 inline-flex items-center gap-1">
          <Leaf className="h-3 w-3 text-[#2E7D52]" />
          <span>
            {garden?.leavesCount ?? 0} {isBn ? "পাতা" : "leaves"}
          </span>
        </span>
        <span className="rounded-full bg-white border border-[#E2EBDE] px-2.5 py-1 inline-flex items-center gap-1">
          <Flower2 className="h-3 w-3 text-[#FF5900]" />
          <span>
            {garden?.flowersCount ?? 0} {isBn ? "ফুল" : "flowers"}
          </span>
        </span>
        <span className="rounded-full bg-white border border-[#E2EBDE] px-2.5 py-1 inline-flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-[#E27B29]" />
          <span>
            {garden?.butterfliesCount ?? 0} {isBn ? "প্রজাপতি" : "butterflies"}
          </span>
        </span>
        <span className="rounded-full bg-white border border-[#E2EBDE] px-2.5 py-1 inline-flex items-center gap-1">
          <Heart className="h-3 w-3 text-[#FF5900]" />
          <span>
            {garden?.heartsCount ?? 0} {isBn ? "ভালোবাসা" : "hearts"}
          </span>
        </span>
      </div>

      {/* Expanded Interactive Family Garden Modal */}
      <Modal
        open={expandedOpen}
        onClose={() => {
          setExpandedOpen(false);
          setTiltDeg(0);
        }}
        title={isBn ? "আমাদের পারিবারিক বাগান" : "Our Family Garden"}
      >
        <div className="space-y-4">
          <GardenDioramaSvg
            stage={stage}
            timeOfDay={timeOfDay}
            flowersCount={garden?.flowersCount ?? 0}
            butterfliesCount={garden?.butterfliesCount ?? 0}
            plantsCount={garden?.plantsCount ?? 0}
            heartsCount={garden?.heartsCount ?? 0}
            rustling={rustling}
            butterflyFlutter={butterflyFlutter}
            onTapTree={triggerTreeTap}
            onTapFlower={triggerFlowerTap}
            onTapButterfly={triggerButterflyTap}
            expanded
            tiltDeg={tiltDeg}
            lang={lang}
          />

          {/* Gentle Camera Rotation Control */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[#F7FAF5] border border-[#E2EBDE] px-3.5 py-2.5">
            <span className="text-xs font-bold text-[#214D34] inline-flex items-center gap-1.5">
              <RotateCw className="h-3.5 w-3.5" />
              <span>{isBn ? "বাগান ঘুরিয়ে দেখুন" : "Gentle garden view"}</span>
            </span>
            <div className="flex items-center gap-1.5">
              {[
                { label: isBn ? "বাম" : "Left", val: -10 },
                { label: isBn ? "মাঝখানে" : "Center", val: 0 },
                { label: isBn ? "ডান" : "Right", val: 10 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setTiltDeg(opt.val)}
                  className={`min-h-8 px-3 rounded-full text-xs font-bold cursor-pointer ${
                    tiltDeg === opt.val
                      ? "bg-[#2E7D52] text-white"
                      : "bg-white border border-[#D8E5D4] text-[#191919]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-[18px] bg-[#FFF8F2] border border-[#F3DEC9] p-4 space-y-1.5">
            <p className="text-sm font-bold text-[#191919]">
              {isBn
                ? `ধাপ ${stage} / ৫ — ${stageInfo.bn}`
                : `Stage ${stage} of 5 — ${stageInfo.en}`}
            </p>
            <p className="text-xs sm:text-sm text-[#555555]">
              {isBn ? stageInfo.nextHintBn : stageInfo.nextHintEn}
            </p>
            <p className="text-xs text-[#666666] pt-1">
              {isBn
                ? "প্রতিদিনের খোঁজখবর (পাতা), কল (ফুল), ছবি (প্রজাপতি), দৈনিক ধাঁধা (গাছ) ও ভালোবাসা (হৃদয়) দিয়ে বাগান বাড়ে। এই বাগান কখনো শুকিয়ে যায় না।"
                : "Grows from daily check-ins (leaf), family calls (flower), shared photos (butterfly), daily puzzles (plant), and love moments (heart). Progress is never lost."}
            </p>
          </div>

          {recentEvents.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                {isBn ? "সাম্প্রতিক বাগানের স্মৃতি" : "Recent garden milestones"}
              </p>
              <ul className="space-y-2 max-h-[200px] overflow-y-auto">
                {recentEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#191919]">
                        {isBn ? ev.labelBn : ev.labelEn}
                      </p>
                      <p className="text-xs text-[#666666]">{ev.actorName}</p>
                    </div>
                    <span className="text-[11px] text-[#666666] shrink-0">
                      {formatRelativeTime(ev.createdAtUtc, lang, nowMs)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Modal>
    </section>
  );
}
