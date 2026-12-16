"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export function Modal({ open, onClose, title, children }: ModalProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevActive = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const raf = requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevActive?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="shongi-backdrop-enter fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-ink/45 backdrop-blur-[3px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="shongi-sheet-enter w-full sm:max-w-lg rounded-t-[26px] sm:rounded-3xl bg-surface border border-border-soft shadow-2xl max-h-[88vh] max-h-[88dvh] overflow-y-auto overscroll-contain p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] focus:outline-none"
      >
        <div
          aria-hidden="true"
          className="sm:hidden h-1.5 w-12 rounded-full bg-border-soft mx-auto mb-3"
        />
        <div className="flex items-start justify-between gap-3 mb-4 sm:mb-5">
          <h2
            id={headingId}
            className="font-serif text-[clamp(1.2rem,5vw,1.5rem)] font-semibold text-ink leading-snug min-w-0 flex-1 break-words"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="shongi-tap-scale min-h-11 min-w-11 sm:min-h-12 sm:min-w-12 rounded-full bg-canvas border border-border-soft flex items-center justify-center text-ink hover:bg-peach-soft transition-colors cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
