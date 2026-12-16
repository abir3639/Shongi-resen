"use client";

import React from "react";
import styles from "./MedicinesModule.module.css";

/** Original dimensional cream & coral pill organizer with floating sculpted capsule */
export function DimensionalPillOrganizerArt({
  className = "w-36 h-28",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 180 132"
      className={`${className} select-none shrink-0`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="medTrayBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F8E7D9" />
        </linearGradient>
        <linearGradient id="medLidWarm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFD2AA" />
          <stop offset="100%" stopColor="#FF8A42" />
        </linearGradient>
        <radialGradient id="medCapOrange" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFD6B5" />
          <stop offset="55%" stopColor="#FF7A2F" />
          <stop offset="100%" stopColor="#D64800" />
        </radialGradient>
      </defs>
      {/* Contact shadow */}
      <ellipse cx="90" cy="116" rx="68" ry="10" fill="#D46622" opacity="0.16" />
      {/* Organizer base */}
      <rect
        x="22"
        y="48"
        width="136"
        height="58"
        rx="18"
        fill="url(#medTrayBody)"
        stroke="#F0D5BF"
        strokeWidth="1.5"
      />
      {/* 4 Compartments: Morning / Afternoon / Evening / Night */}
      {[32, 62, 92, 122].map((x, idx) => (
        <g key={x}>
          <rect
            x={x}
            y="58"
            width="24"
            height="36"
            rx="8"
            fill={idx === 0 ? "#FFF1E4" : "#FAF7F2"}
            stroke="#ECD5C2"
          />
          {idx === 0 && (
            <circle cx={x + 12} cy="76" r="7" fill="url(#medCapOrange)" />
          )}
          {idx === 1 && (
            <rect
              x={x + 6}
              y="69"
              width="12"
              height="16"
              rx="6"
              fill="#FFBB82"
            />
          )}
          {idx === 2 && (
            <circle cx={x + 12} cy="76" r="6.5" fill="#2E7D52" opacity="0.82" />
          )}
          {idx === 3 && (
            <rect
              x={x + 6}
              y="71"
              width="12"
              height="12"
              rx="6"
              fill="#7A6AD4"
              opacity="0.72"
            />
          )}
        </g>
      ))}
      {/* Open translucent peach lid */}
      <path
        d="M28 48 L36 22 C38 16 44 13 50 13 L130 13 C136 13 142 16 144 22 L152 48 Z"
        fill="url(#medLidWarm)"
        opacity="0.24"
        stroke="#FFBB82"
        strokeWidth="1.2"
      />
      {/* Floating sculptural capsule */}
      <g transform="translate(132, 14) rotate(28)">
        <g className={styles.capsuleDrift}>
          <rect x="0" y="0" width="28" height="13" rx="6.5" fill="#FFFFFF" stroke="#F0D5BF" />
          <path
            d="M14 0 H21.5 C25.1 0 28 2.9 28 6.5 C28 10.1 25.1 13 21.5 13 H14 Z"
            fill="url(#medCapOrange)"
          />
          <ellipse cx="19" cy="4" rx="4" ry="1.6" fill="#FFFFFF" opacity="0.55" />
        </g>
      </g>
    </svg>
  );
}

/** Signature Osudh Chokh Scanning Eye + Floating Prescription Sheet + Animated Beam */
export function DimensionalOsudhChokhEye({
  className = "w-44 h-36 sm:w-52 sm:h-40",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 220 160"
      className={`${className} select-none shrink-0`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="rxPaperGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#FFF7F0" />
        </linearGradient>
        <radialGradient id="rxLensIris" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#FFE1C4" />
          <stop offset="45%" stopColor="#FF8A42" />
          <stop offset="85%" stopColor="#FF5900" />
          <stop offset="100%" stopColor="#B83800" />
        </radialGradient>
        <linearGradient id="rxBeamGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FF5900" stopOpacity="0" />
          <stop offset="20%" stopColor="#FF8A42" stopOpacity="0.95" />
          <stop offset="50%" stopColor="#FF5900" stopOpacity="1" />
          <stop offset="80%" stopColor="#FF8A42" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FF5900" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Ambient contact shadow */}
      <ellipse cx="108" cy="146" rx="72" ry="9" fill="#C94B0A" opacity="0.18" />

      {/* Floating Prescription Sheet */}
      <g className={styles.scanSheetFloat}>
        <rect
          x="44"
          y="20"
          width="110"
          height="112"
          rx="16"
          fill="url(#rxPaperGrad)"
          stroke="#F1CEB3"
          strokeWidth="1.6"
        />
        {/* Rx Header */}
        <text
          x="58"
          y="42"
          fontSize="14"
          fontWeight="800"
          fill="#FF5900"
          fontFamily="serif"
        >
          Rx
        </text>
        <rect x="82" y="34" width="54" height="5" rx="2.5" fill="#E8D8CA" />
        <rect x="58" y="54" width="80" height="4.5" rx="2.2" fill="#2A2A2A" opacity="0.72" />
        <rect x="58" y="65" width="56" height="4" rx="2" fill="#FF8A42" opacity="0.65" />
        <rect x="58" y="79" width="76" height="4.5" rx="2.2" fill="#2A2A2A" opacity="0.62" />
        <rect x="58" y="90" width="64" height="4" rx="2" fill="#FF8A42" opacity="0.55" />
        <rect x="58" y="104" width="68" height="4.5" rx="2.2" fill="#2A2A2A" opacity="0.52" />

        {/* Animated orange scanning beam */}
        <g className={styles.scanBeam}>
          <rect x="46" y="32" width="106" height="3" rx="1.5" fill="url(#rxBeamGrad)" />
          <rect x="46" y="35" width="106" height="14" fill="#FF8A42" opacity="0.14" />
        </g>
      </g>

      {/* Glowing Corner Detection Brackets */}
      <g
        className={styles.scanCornerPulse}
        stroke="#FF5900"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      >
        <path d="M34 34 V20 H48" />
        <path d="M164 20 H150 M164 20 V34" />
        <path d="M34 126 V140 H48" />
        <path d="M164 126 V140 H150" />
      </g>

      {/* Sculpted Dimensional Scanning Eye / Lens Badge */}
      <g transform="translate(154, 96)">
        <g className={styles.eyeAperture}>
          <circle cx="0" cy="0" r="34" fill="#FFFFFF" stroke="#F4D3B8" strokeWidth="2" />
          <path
            d="M-24 0 C-15 -14 15 -14 24 0 C15 14 -15 14 -24 0 Z"
            fill="#FFF3E8"
            stroke="#FF8A42"
            strokeWidth="2"
          />
          <circle cx="0" cy="0" r="11" fill="url(#rxLensIris)" />
          <circle cx="0" cy="0" r="4.5" fill="#1E1815" />
          <circle cx="-3.5" cy="-3.5" r="2.4" fill="#FFFFFF" opacity="0.92" />
        </g>
      </g>

      {/* Fine recognition spark particles */}
      {[
        [24, 62, 3.2],
        [188, 38, 3.6],
        [28, 108, 2.6],
        [194, 72, 2.4],
      ].map(([cx, cy, r], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={r}
          fill={idx % 2 === 0 ? "#FF5900" : "#FFBB82"}
          className={styles.scanParticle}
          style={{ animationDelay: `${idx * 450}ms` }}
        />
      ))}
    </svg>
  );
}

/** Stacked Prescription Vault Artwork */
export function DimensionalPrescriptionStackArt({
  className = "w-24 h-20",
}: {
  className?: string;
}) {
  return (
    <svg viewBox="0 0 120 96" className={`${className} select-none shrink-0`} aria-hidden="true">
      <ellipse cx="60" cy="86" rx="44" ry="6" fill="#191919" opacity="0.09" />
      <rect x="26" y="12" width="68" height="68" rx="12" fill="#FFE8D6" transform="rotate(-6 60 46)" />
      <rect x="26" y="12" width="68" height="68" rx="12" fill="#FFF4EA" stroke="#F2D4BB" transform="rotate(3 60 46)" />
      <rect x="24" y="14" width="72" height="68" rx="13" fill="#FFFFFF" stroke="#EAD9CA" strokeWidth="1.5" />
      <text x="34" y="34" fontSize="13" fontWeight="800" fill="#FF5900" fontFamily="serif">
        Rx
      </text>
      <rect x="54" y="26" width="32" height="4" rx="2" fill="#EAEAEA" />
      <rect x="34" y="44" width="52" height="4" rx="2" fill="#2A2A2A" opacity="0.7" />
      <rect x="34" y="54" width="42" height="4" rx="2" fill="#FF8A42" opacity="0.65" />
      <rect x="34" y="64" width="46" height="4" rx="2" fill="#2A2A2A" opacity="0.45" />
    </svg>
  );
}

/** Animated Time-of-Day Icon for Daily Timeline Periods */
export function TimePeriodIcon({
  period,
}: {
  period: "morning" | "afternoon" | "evening" | "night";
}) {
  if (period === "morning") {
    return (
      <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
        <circle cx="18" cy="19" r="8" fill="#FFB866" />
        <path d="M6 25 H30" stroke="#FF8A42" strokeWidth="2.5" strokeLinecap="round" />
        <path
          d="M18 5 V9 M9 11 L12 14 M27 11 L24 14"
          stroke="#FF5900"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (period === "afternoon") {
    return (
      <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
        <circle cx="18" cy="18" r="8.5" fill="#FF8A42" />
        <circle cx="15.5" cy="15.5" r="3" fill="#FFE6C7" opacity="0.7" />
        <path
          d="M18 4 V7 M18 29 V32 M4 18 H7 M29 18 H32 M8 8 L10.5 10.5 M25.5 25.5 L28 28 M28 8 L25.5 10.5 M10.5 25.5 L8 28"
          stroke="#FF5900"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (period === "evening") {
    return (
      <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
        <path d="M9 22 A9 9 0 0 1 27 22 Z" fill="#FF7338" />
        <path d="M5 24 H31" stroke="#D9531E" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="14" cy="13" rx="6" ry="3" fill="#FFD3B0" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className="w-8 h-8 shrink-0" aria-hidden="true">
      <path
        d="M22 9 A9.5 9.5 0 1 0 28 23 A7.6 7.6 0 1 1 22 9 Z"
        fill="#5B53B8"
      />
      <circle cx="26" cy="12" r="1.6" fill="#FFB866" />
      <circle cx="12" cy="11" r="1.2" fill="#FFBB82" />
    </svg>
  );
}
