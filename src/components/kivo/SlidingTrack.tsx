"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

export type SlidingSwatch = "orange" | "silver" | "sandstone" | "charcoal";

export interface SlidingTrackItem {
  id: string;
  label: string;
  href?: string;
  swatch?: SlidingSwatch;
  hasDropdown?: boolean;
  expanded?: boolean;
  onSelect?: () => void;
  testId?: string;
  badgeCount?: number;
}

interface SlidingTrackProps {
  variant: "header-rail" | "orange-capsule" | "secondary-pills";
  items: SlidingTrackItem[];
  activeId: string;
  onChange?: (id: string) => void;
  roleMode?: "navigation" | "tablist" | "group";
  ariaLabel: string;
  className?: string;
}

const SWATCH_STYLES: Record<SlidingSwatch, string> = {
  orange:
    "radial-gradient(circle at 32% 28%, #FFD6B0 0%, #FF7828 48%, #B83A00 100%)",
  silver:
    "radial-gradient(circle at 32% 28%, #FFFFFF 0%, #CFCFCF 52%, #7D7D7D 100%)",
  sandstone:
    "radial-gradient(circle at 32% 28%, #FFF7EC 0%, #E7C3A8 52%, #A67E63 100%)",
  charcoal:
    "radial-gradient(circle at 32% 28%, #777777 0%, #2C2C2C 55%, #0D0D0D 100%)",
};

/**
 * Shared Kivo sliding-pill selection track.
 * Uses a single absolutely positioned indicator measured from real item bounds
 * with ResizeObserver, document.fonts.ready, and smooth translateX/width ease.
 */
export function SlidingTrack({
  variant,
  items,
  activeId,
  onChange,
  roleMode = "tablist",
  ariaLabel,
  className = "",
}: SlidingTrackProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});
  const [indicator, setIndicator] = useState<{
    x: number;
    w: number;
    ready: boolean;
  }>({ x: 0, w: 0, ready: false });

  const measure = useCallback(() => {
    const track = trackRef.current;
    const activeEl = itemRefs.current[activeId];
    if (!track || !activeEl) {
      setIndicator((prev) => (prev.ready ? { x: 0, w: 0, ready: false } : prev));
      return;
    }
    const nextX = activeEl.offsetLeft;
    const nextW = activeEl.offsetWidth;
    setIndicator((prev) =>
      Math.abs(prev.x - nextX) < 0.5 && Math.abs(prev.w - nextW) < 0.5 && prev.ready
        ? prev
        : { x: nextX, w: nextW, ready: true }
    );
  }, [activeId]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(measure);
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(measure);
    }
    const ro = new ResizeObserver(measure);
    if (trackRef.current) ro.observe(trackRef.current);
    Object.values(itemRefs.current).forEach((el) => {
      if (el) ro.observe(el);
    });
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, [measure, items]);

  // Keep active pill scrolled horizontally into overflowing tracks without shifting vertical scroll
  useEffect(() => {
    const track = trackRef.current;
    const activeEl = itemRefs.current[activeId];
    if (!track || !activeEl) return;
    if (track.scrollWidth <= track.clientWidth + 2) return;
    const elLeft = activeEl.offsetLeft;
    const elRight = elLeft + activeEl.offsetWidth;
    const viewLeft = track.scrollLeft;
    const viewRight = viewLeft + track.clientWidth;
    if (elLeft < viewLeft + 8) {
      track.scrollTo({ left: Math.max(0, elLeft - 12), behavior: "smooth" });
    } else if (elRight > viewRight - 8) {
      track.scrollTo({
        left: Math.max(0, elRight - track.clientWidth + 12),
        behavior: "smooth",
      });
    }
  }, [activeId]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (roleMode !== "tablist") return;
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % items.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = items.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = items[nextIdx];
      onChange?.(target.id);
      target.onSelect?.();
      itemRefs.current[target.id]?.focus();
    }
  };

  const trackClass =
    variant === "header-rail"
      ? "relative inline-flex items-center gap-0.5 rounded-[14px] bg-[#F4F4F4] p-1 border border-[#EAEAEA]/80 max-w-full overflow-x-auto no-scrollbar"
      : variant === "orange-capsule"
        ? "relative flex items-center justify-start sm:justify-between gap-1 rounded-full bg-white/24 p-1 backdrop-blur-[6px] border border-white/25 max-w-full overflow-x-auto no-scrollbar"
        : "relative inline-flex items-center gap-1 rounded-full bg-[#F4F4F4] p-1 border border-[#EAEAEA] max-w-full overflow-x-auto no-scrollbar";

  const pillClass =
    variant === "header-rail"
      ? "top-1 bottom-1 left-0 rounded-[10px] bg-white shadow-[0_2px_8px_rgba(25,25,25,0.08)]"
      : variant === "orange-capsule"
        ? "top-1 bottom-1 left-0 rounded-full bg-white shadow-[0_3px_10px_rgba(140,42,0,0.22)]"
        : "top-1 bottom-1 left-0 rounded-full bg-[#191919] shadow-[0_2px_6px_rgba(25,25,25,0.16)]";

  return (
    <div
      ref={trackRef}
      role={
        roleMode === "tablist"
          ? "tablist"
          : roleMode === "group"
            ? "group"
            : undefined
      }
      aria-label={ariaLabel}
      className={`${trackClass} ${className}`}
    >
      {/* Single sliding selection indicator */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute z-0 transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${pillClass}`}
        style={{
          width: `${indicator.w}px`,
          transform: `translate3d(${indicator.x}px, 0, 0)`,
          opacity: indicator.ready ? 1 : 0,
        }}
      />

      {items.map((item, idx) => {
        const isActive = item.id === activeId;

        const textClass =
          variant === "header-rail"
            ? isActive
              ? "text-[#C84400] font-semibold"
              : "text-[#4D4D4D] hover:text-[#191919] font-medium"
            : variant === "orange-capsule"
              ? isActive
                ? "text-[#191919] font-semibold"
                : "text-white/95 hover:text-white font-medium"
              : isActive
                ? "text-white font-semibold"
                : "text-[#4D4D4D] hover:text-[#191919] font-medium";

        const itemPadding =
          variant === "header-rail"
            ? "min-h-10 px-3 sm:px-3.5 py-1.5 text-[13.5px] sm:text-[14px] rounded-[10px]"
            : variant === "orange-capsule"
              ? "min-h-10 sm:min-h-9 px-2.5 sm:px-1.5 2xl:px-3 py-1 text-[11.5px] 2xl:text-[13px] rounded-full sm:flex-1 justify-center gap-1 2xl:gap-1.5"
              : "min-h-10 sm:min-h-9 px-3.5 py-1 text-[13px] rounded-full";

        const commonClass = `shongi-tap-scale relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-[3px] focus-visible:outline-[#FF5900] focus-visible:outline-offset-2 cursor-pointer ${itemPadding} ${textClass}`;

        const inner = (
          <>
            {item.swatch && (
              <span
                aria-hidden="true"
                className="h-3.5 w-3.5 rounded-full shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.22)] ring-1 ring-black/10"
                style={{ background: SWATCH_STYLES[item.swatch] }}
              />
            )}
            <span>{item.label}</span>
            {item.badgeCount && item.badgeCount > 0 ? (
              <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C62828] px-1 text-[10px] font-bold text-white">
                {item.badgeCount}
              </span>
            ) : null}
            {item.hasDropdown && (
              <svg
                viewBox="0 0 12 12"
                aria-hidden="true"
                className={`h-3 w-3 opacity-70 transition-transform duration-200 ${
                  item.expanded ? "rotate-180" : ""
                }`}
                fill="none"
              >
                <path
                  d="M2.5 4.5L6 8l3.5-3.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </>
        );

        if (item.href && roleMode === "navigation" && !item.onSelect) {
          return (
            <Link
              key={item.id}
              ref={(el) => {
                itemRefs.current[item.id] = el;
              }}
              href={item.href}
              data-testid={item.testId}
              aria-current={isActive ? "page" : undefined}
              className={commonClass}
            >
              {inner}
            </Link>
          );
        }

        return (
          <button
            key={item.id}
            ref={(el) => {
              itemRefs.current[item.id] = el;
            }}
            type="button"
            role={roleMode === "tablist" ? "tab" : undefined}
            aria-selected={roleMode === "tablist" ? isActive : undefined}
            aria-pressed={roleMode === "group" ? isActive : undefined}
            aria-expanded={item.hasDropdown ? Boolean(item.expanded) : undefined}
            aria-current={
              roleMode === "navigation" && isActive ? "page" : undefined
            }
            tabIndex={roleMode === "tablist" ? (isActive ? 0 : -1) : 0}
            data-testid={item.testId}
            onClick={() => {
              onChange?.(item.id);
              item.onSelect?.();
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={commonClass}
          >
            {inner}
          </button>
        );
      })}
    </div>
  );
}
