"use client";

import React from "react";

interface ShongiWordmarkProps {
  tone?: "light" | "dark";
  lang?: "en" | "bn";
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Geometric Shongi wordmark aligned with Kivo's `kivo.` proportion
 * on light surfaces and Cyera's clean white mark on violet stages.
 */
export function ShongiWordmark({
  tone = "light",
  lang = "en",
  size = "md",
  className = "",
}: ShongiWordmarkProps) {
  const isBn = lang === "bn";
  const textSize =
    size === "lg"
      ? "text-[1.95rem]"
      : size === "sm"
        ? "text-[1.15rem]"
        : "text-[1.45rem]";
  const dotSize =
    size === "lg"
      ? "h-2 w-2 ml-0.5 mb-0.5"
      : size === "sm"
        ? "h-1.5 w-1.5 ml-0.5 mb-0.5"
        : "h-1.5 w-1.5 ml-0.5 mb-0.5";

  return (
    <span
      className={`inline-flex items-baseline font-bold tracking-[-0.045em] leading-none select-none ${textSize} ${
        tone === "dark" ? "text-white" : "text-[#191919]"
      } ${className}`}
    >
      {tone === "dark" && (
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="h-[0.9em] w-[0.9em] mr-2 self-center shrink-0 text-white"
          fill="currentColor"
        >
          <circle cx="12" cy="4.2" r="2.2" />
          <circle cx="18.2" cy="7.5" r="2.1" />
          <circle cx="18.8" cy="14.5" r="2.1" />
          <circle cx="14.5" cy="19.6" r="2.1" />
          <circle cx="7.8" cy="18.8" r="2.1" />
          <circle cx="4.8" cy="12.5" r="2.1" />
          <circle cx="7.2" cy="6.6" r="2.1" />
        </svg>
      )}
      <span>{isBn ? "সঙ্গী" : "shongi"}</span>
      <span
        aria-hidden="true"
        className={`inline-block rounded-full ${dotSize} ${
          tone === "dark" ? "bg-[#C5FF80]" : "bg-[#FF5900]"
        }`}
      />
    </span>
  );
}
