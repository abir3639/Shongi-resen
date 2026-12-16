"use client";

import React, { useId } from "react";
import type {
  CompanionCharacterId,
  CompanionVisualState,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";

export const COMPANION_META: Record<
  CompanionCharacterId,
  {
    nameBn: string;
    nameEn: string;
    descBn: string;
    descEn: string;
  }
> = {
  tuni: {
    nameBn: "টুনি",
    nameEn: "Tuni (Doyel)",
    descBn: "বাংলার চঞ্চল ও মিষ্টি দোয়েল পাখি",
    descEn: "Cheerful, curious Bengali doyel bird",
  },
  mini: {
    nameBn: "মিনি",
    nameEn: "Mini (Cat)",
    descBn: "শান্ত ও স্নেহময় ঘরের বিড়াল",
    descEn: "Calm, comforting household cat",
  },
  mithu: {
    nameBn: "মিঠু",
    nameEn: "Mithu (Parrot)",
    descBn: "গল্পপ্রিয় ও প্রাণবন্ত সবুজ টিয়া",
    descEn: "Friendly, talkative green parrot",
  },
  niribili: {
    nameBn: "নিরিবিলি",
    nameEn: "Niribili (Quiet)",
    descBn: "কোনো চরিত্র ছাড়া শান্ত বারান্দার পরিবেশ",
    descEn: "Peaceful veranda without a character",
  },
};

export function CompanionCharacter({
  companionId,
  state = "idle",
  size = "md",
  className = "",
}: {
  companionId: CompanionCharacterId;
  state?: CompanionVisualState;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const niribiliId = `niribiliGlow-${uid}`;
  const miniId = `miniFur-${uid}`;
  const mithuId = `mithuGreen-${uid}`;
  const doyelSlateId = `doyelSlate-${uid}`;
  const doyelBellyId = `doyelBelly-${uid}`;

  const sizeClass =
    size === "sm"
      ? "w-16 h-16"
      : size === "lg"
        ? "w-36 h-36 sm:w-44 sm:h-44"
        : "w-24 h-24 sm:w-28 sm:h-28";

  const isSleeping = state === "sleeping" || state === "resting";
  const isListening = state === "listening";
  const isSpeaking = state === "speaking";
  const isGreeting = state === "greeting" || state === "happy";
  const isThinking = state === "thinking";
  const isError = state === "error";

  const bodyMotionClass = isListening
    ? styles.listenTilt
    : isSpeaking
      ? styles.speakBob
      : "";

  if (companionId === "niribili") {
    return (
      <svg
        viewBox="0 0 140 140"
        className={`${sizeClass} ${className} select-none`}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={niribiliId} cx="50%" cy="48%" r="48%">
            <stop offset="0%" stopColor="#FFE9B5" stopOpacity="0.9" />
            <stop offset="65%" stopColor="#E9B65B" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#E9B65B" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="70" cy="70" r="58" fill={`url(#${niribiliId})`} />
        {/* Brass Bengali veranda lantern + jasmine sprig */}
        <path d="M56 32 H84 L78 44 H62 Z" fill="#73533E" />
        <rect
          x="52"
          y="44"
          width="36"
          height="50"
          rx="12"
          fill="#FFF6DF"
          stroke="#8C6544"
          strokeWidth="2.5"
        />
        <ellipse
          cx="70"
          cy="70"
          rx={isSpeaking ? 10 : 8}
          ry={isListening ? 14 : 11}
          fill="#E9B65B"
          opacity={isSleeping ? 0.55 : 0.92}
        />
        <rect x="48" y="94" width="44" height="10" rx="5" fill="#73533E" />
        <path
          d="M28 106 Q46 94 62 104"
          fill="none"
          stroke="#285943"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="34" cy="100" r="4.5" fill="#FFFDF7" stroke="#DCE9D8" />
        <circle cx="46" cy="96" r="4" fill="#FFFDF7" stroke="#DCE9D8" />
      </svg>
    );
  }

  if (companionId === "mini") {
    // Calm affectionate Bengali cream-ginger cat
    return (
      <svg
        viewBox="0 0 140 140"
        className={`${sizeClass} ${className} select-none`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={miniId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F5D5A8" />
            <stop offset="100%" stopColor="#D69C63" />
          </linearGradient>
        </defs>
        <ellipse cx="70" cy="122" rx="42" ry="8" fill="#73533E" opacity="0.18" />
        <g className={bodyMotionClass}>
          {/* Curled tail */}
          <path
            d="M96 106 C116 104 120 82 106 74"
            fill="none"
            stroke="#C9884B"
            strokeWidth="8"
            strokeLinecap="round"
          />
          {/* Body */}
          <ellipse cx="70" cy="94" rx="31" ry="26" fill={`url(#${miniId})`} stroke="#8B5E3C" strokeWidth="1.6" />
          <ellipse cx="70" cy="98" rx="17" ry="16" fill="#FFF7EA" opacity="0.9" />
          {/* Head & Ears */}
          <polygon points="44,58 50,32 64,48" fill="#D99F66" stroke="#8B5E3C" strokeWidth="1.5" />
          <polygon points="96,58 90,32 76,48" fill="#D99F66" stroke="#8B5E3C" strokeWidth="1.5" />
          <polygon points="48,53 52,38 60,48" fill="#F4C2B2" />
          <polygon points="92,53 88,38 80,48" fill="#F4C2B2" />
          <circle cx="70" cy="60" r="24" fill={`url(#${miniId})`} stroke="#8B5E3C" strokeWidth="1.6" />
          {/* Forehead stripes */}
          <path d="M64 40 V46 M70 38 V46 M76 40 V46" stroke="#9B673C" strokeWidth="2" strokeLinecap="round" />
          {/* Eyes */}
          <g className={isSleeping ? "" : styles.blinkAnim}>
            {isSleeping ? (
              <>
                <path d="M56 59 Q60 63 64 59" fill="none" stroke="#36261B" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M76 59 Q80 63 84 59" fill="none" stroke="#36261B" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="60" cy="58" r="3.6" fill="#243B30" />
                <circle cx="80" cy="58" r="3.6" fill="#243B30" />
                <circle cx="58.8" cy="56.8" r="1.2" fill="#FFFFFF" />
                <circle cx="78.8" cy="56.8" r="1.2" fill="#FFFFFF" />
              </>
            )}
          </g>
          {/* Nose & gentle smile */}
          <polygon points="67,65 73,65 70,69" fill="#C65D36" />
          <path
            d={isSpeaking ? "M64 72 Q70 77 76 72" : "M64 71 Q70 74 76 71"}
            fill="none"
            stroke="#593B28"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Whiskers */}
          <path d="M40 63 L52 65 M40 69 L52 69 M88 65 L100 63 M88 69 L100 69" stroke="#73533E" strokeWidth="1.2" opacity="0.7" />
        </g>
        {isThinking && (
          <g opacity="0.85">
            <circle cx="108" cy="34" r="3" fill="#285943" />
            <circle cx="116" cy="24" r="4.5" fill="#E9B65B" />
          </g>
        )}
        {isError && <circle cx="112" cy="30" r="8" fill="#C65D36" />}
      </svg>
    );
  }

  if (companionId === "mithu") {
    // Friendly green Bengali rose-ringed parrot (টিয়া)
    return (
      <svg
        viewBox="0 0 140 140"
        className={`${sizeClass} ${className} select-none`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={mithuId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6BBF6A" />
            <stop offset="100%" stopColor="#2F7A4D" />
          </linearGradient>
        </defs>
        <ellipse cx="70" cy="124" rx="34" ry="7" fill="#285943" opacity="0.16" />
        {/* Wooden perch */}
        <path d="M26 112 Q70 107 114 114" stroke="#73533E" strokeWidth="6" strokeLinecap="round" />
        <g className={bodyMotionClass}>
          {/* Long green tail */}
          <path d="M58 100 L34 128 L52 108 Z" fill="#285943" />
          {/* Body */}
          <ellipse cx="70" cy="80" rx="24" ry="30" fill={`url(#${mithuId})`} stroke="#23573A" strokeWidth="1.5" />
          {/* Wing */}
          <g className={isGreeting ? styles.wingFlutter : ""}>
            <path d="M58 66 C44 76 46 98 64 102 C72 90 72 72 58 66 Z" fill="#41945A" stroke="#23573A" strokeWidth="1.3" />
          </g>
          {/* Head */}
          <circle cx="76" cy="48" r="19" fill={`url(#${mithuId})`} stroke="#23573A" strokeWidth="1.5" />
          {/* Rose neck ring */}
          <path d="M59 61 Q75 68 92 59" fill="none" stroke="#C65D36" strokeWidth="3.5" strokeLinecap="round" />
          {/* Curved coral beak */}
          <path d="M92 44 C106 44 108 57 96 60 C95 54 91 52 89 52 Z" fill="#D85B37" stroke="#8C341A" strokeWidth="1.2" />
          {/* Eye */}
          <g className={isSleeping ? "" : styles.blinkAnim}>
            {isSleeping ? (
              <path d="M77 45 Q81 49 85 45" fill="none" stroke="#1E2C24" strokeWidth="2.2" strokeLinecap="round" />
            ) : (
              <>
                <circle cx="81" cy="45" r="3.6" fill="#1D2A24" />
                <circle cx="80" cy="43.8" r="1.3" fill="#FFFFFF" />
              </>
            )}
          </g>
        </g>
        {isThinking && (
          <g opacity="0.85">
            <circle cx="110" cy="30" r="3" fill="#285943" />
            <circle cx="118" cy="21" r="4.5" fill="#E9B65B" />
          </g>
        )}
      </svg>
    );
  }

  // Signature Default: টুনি (Tuni) — Handcrafted Bengali Doyel (Oriental Magpie-Robin)
  return (
    <svg
      viewBox="0 0 140 140"
      className={`${sizeClass} ${className} select-none`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={doyelSlateId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#263832" />
          <stop offset="65%" stopColor="#1B2824" />
          <stop offset="100%" stopColor="#111A18" />
        </linearGradient>
        <linearGradient id={doyelBellyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFDF9" />
          <stop offset="100%" stopColor="#F1E8D8" />
        </linearGradient>
      </defs>

      {/* Soft branch shadow & wooden veranda rail perch */}
      <ellipse cx="70" cy="126" rx="38" ry="6" fill="#243B30" opacity="0.14" />
      <path d="M22 114 Q70 109 118 115" stroke="#73533E" strokeWidth="5.5" strokeLinecap="round" />

      <g className={bodyMotionClass}>
        {/* Upright graceful Doyel tail (black with white outer feather) */}
        <path d="M48 88 L18 52 L28 48 L56 80 Z" fill={`url(#${doyelSlateId})`} />
        <path d="M46 90 L22 61 L27 58 L50 84 Z" fill="#FFFDF8" opacity="0.92" />

        {/* Legs */}
        <path d="M68 102 L65 113 M77 102 L79 113" stroke="#5E4636" strokeWidth="2.4" strokeLinecap="round" />

        {/* Body — classic white breast + slate-black back */}
        <ellipse cx="73" cy="82" rx="25" ry="22" fill={`url(#${doyelBellyId})`} stroke="#D9CEBC" strokeWidth="1.2" />
        <path
          d="M50 74 C52 56 72 52 88 60 C78 72 68 82 52 88 C49 84 49 78 50 74 Z"
          fill={`url(#${doyelSlateId})`}
        />

        {/* Wing with signature white Doyel wing bar */}
        <g className={isGreeting ? styles.wingFlutter : ""}>
          <path
            d="M52 72 C62 66 78 70 84 82 C72 88 58 86 50 80 Z"
            fill={`url(#${doyelSlateId})`}
          />
          <path
            d="M58 75 C66 73 74 75 78 79"
            fill="none"
            stroke="#FFFDF9"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </g>

        {/* Head */}
        <circle cx="84" cy="54" r="17.5" fill={`url(#${doyelSlateId})`} />
        {/* Soft warm cheek blush when happy/supportive */}
        {(isGreeting || state === "supportive") && (
          <circle cx="88" cy="60" r="3.4" fill="#E9B65B" opacity="0.45" />
        )}

        {/* Delicate beak */}
        <path
          d={
            isSpeaking
              ? "M99 51 L113 48 L101 56 Z M100 56 L112 60 L99 59 Z"
              : "M99 52 L113 54 L99 58 Z"
          }
          fill="#E9B65B"
          stroke="#9E742E"
          strokeWidth="0.9"
        />

        {/* Expressive eye */}
        <g className={isSleeping ? "" : styles.blinkAnim}>
          {isSleeping ? (
            <path d="M85 52 Q89 56 93 52" fill="none" stroke="#FFF8ED" strokeWidth="2.2" strokeLinecap="round" />
          ) : (
            <>
              <circle cx="89" cy="51.5" r="3.5" fill="#FFFDF7" />
              <circle cx="89.6" cy="51.5" r="2.1" fill="#141E1B" />
              <circle cx="88.6" cy="50.4" r="0.9" fill="#FFFFFF" />
            </>
          )}
        </g>
      </g>

      {/* Subtle state badges */}
      {isThinking && (
        <g opacity="0.9">
          <circle cx="110" cy="30" r="3" fill="#285943" />
          <circle cx="119" cy="21" r="4.5" fill="#E9B65B" />
        </g>
      )}
      {isListening && (
        <path
          d="M112 42 Q120 52 112 62"
          fill="none"
          stroke="#C65D36"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.85"
        />
      )}
      {isError && (
        <circle cx="114" cy="28" r="7" fill="#C65D36" />
      )}
    </svg>
  );
}

export function CompanionSelector({
  activeId,
  lang,
  onSelect,
}: {
  activeId: CompanionCharacterId;
  lang: AppLanguage;
  onSelect: (id: CompanionCharacterId) => void;
}) {
  const isBn = lang === "bn";
  const ids: CompanionCharacterId[] = ["tuni", "mini", "mithu", "niribili"];

  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-4 gap-3"
      role="radiogroup"
      aria-label={isBn ? "আপনার সঙ্গী বেছে নিন" : "Choose your veranda companion"}
    >
      {ids.map((id) => {
        const meta = COMPANION_META[id];
        const selected = activeId === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            data-testid={`companion-choice-${id}`}
            onClick={() => onSelect(id)}
            className={`min-h-[124px] rounded-[20px] p-3 text-center flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all border-2 ${
              selected
                ? "bg-[#FFF8ED] border-[#C65D36] shadow-[0_8px_20px_rgba(198,93,54,0.16)]"
                : "bg-white border-[#E7DCC8] hover:border-[#285943]"
            }`}
          >
            <CompanionCharacter
              companionId={id}
              state={selected ? "greeting" : "idle"}
              size="sm"
            />
            <span className="font-bold text-base text-[#243B30]">
              {isBn ? meta.nameBn : meta.nameEn}
            </span>
            <span className="text-xs text-[#536451] leading-snug">
              {isBn ? meta.descBn : meta.descEn}
            </span>
          </button>
        );
      })}
    </div>
  );
}
