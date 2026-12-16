"use client";

import React, { useId } from "react";

export function BrandLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="2" y="2" width="44" height="44" rx="14" fill="#191919" />
      <path
        d="M24 35C24 35 13 28.2 13 20.6C13 16.6 16.2 13.8 20 13.8C22 13.8 23.2 14.9 24 16.3C24.8 14.9 26 13.8 28 13.8C31.8 13.8 35 16.6 35 20.6C35 28.2 24 35 24 35Z"
        fill="#FFF1E6"
      />
      <circle cx="24" cy="22" r="4" fill="#FF5900" />
    </svg>
  );
}

export function GuardianChoiceIllustration({
  className = "h-20 w-24",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 96"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="8" y="8" width="104" height="80" rx="20" fill="#FFF1E6" />
      <circle cx="60" cy="40" r="16" fill="#E9B896" />
      <path
        d="M44 38C44 28.5 51.2 22 60 22C68.8 22 76 28.5 76 38C72.5 34.5 67 32.5 60 32.5C53 32.5 47.5 34.5 44 38Z"
        fill="#E5E1DB"
      />
      <path
        d="M53 40.5C54 39.2 55.6 39.2 56.6 40.5"
        stroke="#191919"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M63.4 40.5C64.4 39.2 66 39.2 67 40.5"
        stroke="#191919"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M56 46.5C58 48.5 62 48.5 64 46.5"
        stroke="#FF5900"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M34 80C36.5 65 47 58 60 58C73 58 83.5 65 86 80H34Z"
        fill="#191919"
      />
      <circle cx="92" cy="24" r="10" fill="#FF5900" />
      <path
        d="M92 20V28M88 24H96"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CaregiverChoiceIllustration({
  className = "h-20 w-24",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 96"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="8" y="8" width="104" height="80" rx="20" fill="#F4F4F4" />
      <circle cx="44" cy="40" r="13" fill="#E9B896" />
      <path
        d="M31 38C31 29.5 36.8 24.5 44 24.5C51.2 24.5 57 29.5 57 38C53.5 35 49 33.5 44 33.5C39 33.5 34.5 35 31 38Z"
        fill="#191919"
      />
      <path
        d="M22 78C24 65 32.5 58 44 58C55.5 58 64 65 66 78H22Z"
        fill="#FF5900"
      />
      <circle cx="77" cy="42" r="12" fill="#F1C7A8" />
      <path
        d="M65 40C65 32.5 70.5 28 77 28C83.5 28 89 32.5 89 40C85.5 37.5 81.5 36.2 77 36.2C72.5 36.2 68.5 37.5 65 40Z"
        fill="#D9D4CE"
      />
      <path
        d="M58 78C60 66.5 67.5 60 77 60C86.5 60 94 66.5 96 78H58Z"
        fill="#191919"
      />
      <path
        d="M60 24C60 24 53 19.6 53 15.2C53 12.8 54.9 11 57.2 11C58.5 11 59.5 11.7 60 12.6C60.5 11.7 61.5 11 62.8 11C65.1 11 67 12.8 67 15.2C67 19.6 60 24 60 24Z"
        fill="#FF5900"
      />
    </svg>
  );
}

export function GirlAvatarIcon({
  className = "h-11 w-11",
}: {
  className?: string;
}) {
  const clipId = useId();
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="30" />
        </clipPath>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#FFF1E6" />
      <g clipPath={`url(#${clipId})`}>
        <circle cx="32" cy="12" r="7.5" fill="#191919" />
        <path
          d="M17 31C17 20.5 23.5 14 32 14C40.5 14 47 20.5 47 31V42C47 44 45 45 43 45H21C19 45 17 44 17 42V31Z"
          fill="#191919"
        />
        <path
          d="M12 63C13.5 51.5 21.5 46 32 46C42.5 46 50.5 51.5 52 63H12Z"
          fill="#FF5900"
        />
        <rect x="28" y="40" width="8" height="8" rx="4" fill="#E8B896" />
        <ellipse cx="32" cy="31" rx="11.5" ry="12.5" fill="#F2C6A5" />
        <path
          d="M20.5 28.5C21.5 21 26.2 17.5 32 17.5C37.8 17.5 42.5 21 43.5 28.5C41 24.5 37.2 22.8 33.5 23C30 23.2 26.5 24.8 20.5 28.5Z"
          fill="#191919"
        />
        <path
          d="M25.5 30.2C26.3 29 27.9 29 28.7 30.2"
          stroke="#191919"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M35.3 30.2C36.1 29 37.7 29 38.5 30.2"
          stroke="#191919"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M28.2 35.5C29.6 37.6 34.4 37.6 35.8 35.5"
          stroke="#C84400"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
      <circle
        cx="32"
        cy="32"
        r="29.2"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        opacity="0.9"
      />
    </svg>
  );
}

export function WelcomeCareEmblem({
  className = "h-16 w-16",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 80 76"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="27.5" cy="18.5" r="7.2" fill="#FF5900" />
      <path
        d="M11 35.5C11 26.8 17.5 22.8 24.5 24.8C30 26.4 33.8 31.6 38.2 38.6C39.2 40.2 38.2 42.3 36.4 42.3C33.4 42.3 30.8 40.3 28.4 38.5C24.5 35.6 21.6 36.8 21.6 41.2C21.6 48.2 28.4 55.6 38.8 63.2C39.5 63.7 39.2 64.9 38.3 64.9C24.4 61.5 11 49.4 11 35.5Z"
        fill="#FF5900"
      />
      <circle cx="52.5" cy="17.5" r="7.6" fill="#191919" />
      <path
        d="M69 35.5C69 26.2 62.2 22.4 55.2 24.6C49.5 26.4 45.6 31.8 41.2 39.2C40.2 40.9 41.3 43 43.2 43C46.4 43 49.2 40.8 51.6 39C55.4 36.2 58.2 37.4 58.2 41.6C58.2 48.4 51.6 55.6 41.2 63.2C40.5 63.7 40.8 64.9 41.7 64.9C55.6 61.5 69 49.4 69 35.5Z"
        fill="#191919"
      />
    </svg>
  );
}

export function WellnessScoreRing({
  score,
  label,
  statusText,
}: {
  score: number;
  label: string;
  statusText: string;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75;
  const filled = arcLength * (clamped / 100);

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative h-36 w-36 flex items-center justify-center">
        <svg
          viewBox="0 0 132 132"
          className="h-full w-full -rotate-[225deg]"
          aria-hidden="true"
        >
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke="#EAEAEA"
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={`${arcLength} ${circumference}`}
          />
          <circle
            cx="66"
            cy="66"
            r={radius}
            fill="none"
            stroke="#FF5900"
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${circumference}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-serif text-4xl font-semibold text-ink tracking-tight leading-none">
            {clamped}
          </span>
        </div>
      </div>
      <div className="-mt-3 text-center">
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="text-xs font-medium text-brand-ink mt-0.5">{statusText}</p>
      </div>
    </div>
  );
}

export function MoodSunburstIllustration({
  mood = "good",
}: {
  mood?: "great" | "good" | "okay" | "tired";
}) {
  return (
    <svg viewBox="0 0 84 84" fill="none" aria-hidden="true" className="h-20 w-20 shrink-0">
      <circle cx="42" cy="42" r="38" fill="#FFF1E6" />
      <circle cx="42" cy="42" r="24" fill="#FFBB82" />
      <circle cx="35" cy="39" r="2.4" fill="#191919" />
      <circle cx="49" cy="39" r="2.4" fill="#191919" />
      {mood === "great" || mood === "good" ? (
        <path d="M34 46.5C36.2 50 47.8 50 50 46.5" stroke="#191919" strokeWidth="2.8" strokeLinecap="round" />
      ) : mood === "okay" ? (
        <path d="M35 47.5H49" stroke="#191919" strokeWidth="2.8" strokeLinecap="round" />
      ) : (
        <path d="M35 49C37.5 46.5 46.5 46.5 49 49" stroke="#191919" strokeWidth="2.8" strokeLinecap="round" />
      )}
    </svg>
  );
}
