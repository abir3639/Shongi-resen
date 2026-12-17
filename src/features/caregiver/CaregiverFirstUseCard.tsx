"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Circle,
  Heart,
  Mic,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from "lucide-react";
import type { CaregiverProfileBundle } from "@/lib/domain/caregiver-types";
import type { AppLanguage, CaregiverOverviewPayload } from "@/lib/domain/types";
import type { CaregiverTab } from "./CaregiverShell";

const DISMISS_PRELINK_KEY = "shongi_cg_prelink_dismissed_v1";
const DISMISS_POSTLINK_KEY = "shongi_cg_postlink_dismissed_v1";

export function CaregiverFirstUseCard({
  payload,
  bundle,
  lang,
  onSelectTab,
  onSendFirstGreeting,
}: {
  payload: CaregiverOverviewPayload;
  bundle: CaregiverProfileBundle | null;
  lang: AppLanguage;
  onSelectTab: (tab: CaregiverTab) => void;
  /** Resolves true only when the server confirmed the greeting was stored. */
  onSendFirstGreeting: (guardianId: string) => Promise<boolean>;
}) {
  const isBn = lang === "bn";
  const [prelinkDismissed, setPrelinkDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(DISMISS_PRELINK_KEY) === "1";
  });
  const [postlinkDismissed, setPostlinkDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(DISMISS_POSTLINK_KEY) === "1";
  });
  const [sendingFirst, setSendingFirst] = useState(false);
  const [sentFirst, setSentFirst] = useState(false);

  const hasApprovedParent = payload.availableParents.length > 0;
  const firstParent = payload.availableParents[0];

  // Case 1: Not yet linked to any approved parent -> Pre-link checklist & plain visibility guide
  if (!hasApprovedParent) {
    if (prelinkDismissed) return null;

    // Phase 8: only count the step as done when the caregiver actually added
    // location or contact details (display name is always present after signup).
    const hasProfileDetails = Boolean(
      bundle && (bundle.profile.city || bundle.profile.phone || bundle.profile.avatarUrl)
    );
    const hasAvailabilityConfigured = Boolean(
      bundle?.availability.updatedAtUtc &&
        (bundle.availability.shareCallHours ||
          bundle.availability.backupContactName ||
          bundle.availability.workStartHhmm !== "09:00")
    );
    const hasPoolOrInvite = Boolean(
      payload.pool || payload.pendingInvitations.length > 0
    );

    const steps = [
      {
        id: "profile",
        done: hasProfileDetails,
        title: isBn
          ? "আপনার প্রোফাইল ও সময় অঞ্চল সেট করুন"
          : "Review your profile & timezone",
        desc: isBn
          ? "আপনার নাম, শহর ও স্থানীয় সময় ঠিক করলে পরিবার সহজে চিনতে পারবে।"
          : "Set your name, location, and local timezone so family times align accurately.",
        actionLabel: isBn ? "প্রোফাইল দেখুন" : "Open Profile",
        onClick: () => onSelectTab("profile"),
      },
      {
        id: "availability",
        done: hasAvailabilityConfigured,
        title: isBn
          ? "কাজের ও ঘুমের সময় জানিয়ে রাখুন"
          : "Set your availability & backup contact",
        desc: isBn
          ? "ঐচ্ছিক — ভাইবোন ও বাবা-মা বুঝবেন কখন কল করলে সুবিধা হয়।"
          : "Optional — helps siblings and parents know good times to call.",
        actionLabel: isBn ? "সময়সূচী দিন" : "Set hours",
        onClick: () => onSelectTab("profile"),
      },
      {
        id: "connect",
        done: hasPoolOrInvite,
        title: isBn
          ? "বাবা বা মা-কে আমন্ত্রণ জানান অথবা কোড দিন"
          : "Invite a parent or join with a code",
        desc: isBn
          ? "দূর থেকে লিংক বা ৮-অক্ষরের কোড পাঠান; সংযুক্ত হওয়ার পর বাবা-মা নিজে শেয়ারিং বেছে নেবেন।"
          : "Send an invite link or code remotely; once joined, your parent chooses what to share.",
        actionLabel: isBn ? "পরিবার ট্যাবে যান" : "Go to Family",
        onClick: () => onSelectTab("family"),
      },
    ];

    return (
      <section
        aria-label={isBn ? "শুরু করার নির্দেশিকা" : "Getting started checklist"}
        className="rounded-[24px] bg-white border border-[#EAEAEA] p-5 sm:p-6 space-y-5 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C84400]">
              <Sparkles className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>{isBn ? "শুরু করার প্রস্তুতি" : "Setup checklist"}</span>
            </p>
            <h2 className="text-xl font-semibold tracking-tight text-[#191919]">
              {isBn
                ? "বাবা-মায়ের সাথে সংযুক্ত হওয়ার আগে প্রস্তুত হোন"
                : "Get ready before your parent connects"}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              setPrelinkDismissed(true);
              if (typeof window !== "undefined") {
                window.localStorage.setItem(DISMISS_PRELINK_KEY, "1");
              }
            }}
            aria-label={isBn ? "এখন এড়িয়ে যান" : "Skip setup for now"}
            className="min-h-10 px-3 rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#626262] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>{isBn ? "পরে করব" : "Skip for now"}</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Plain-language visibility explanation */}
        <div className="rounded-[18px] bg-[#FFF7F1] border border-[#F3D9C4] p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-[#FF5900] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-[#191919] space-y-1">
            <p className="font-bold">
              {isBn
                ? "কে কী দেখতে পাবেন — সম্পূর্ণ স্বচ্ছতা"
                : "What each person can see — clear by design"}
            </p>
            <p className="text-[#4D4D4D] leading-relaxed">
              {isBn
                ? "বাবা বা মা নিজে প্রতিটি বিভাগ (ওষুধ, খাবার, খেলা, দৈনিক খোঁজ ও জরুরি SOS) আলাদাভাবে অনুমোদন করেন এবং যেকোনো সময় পরিবর্তন করতে পারেন। আপনার তথ্যও শুধু আপনার অনুমোদিত পরিবারের সদস্যরাই দেখেন।"
                : "Each parent individually chooses which categories to share (medicines, meals, games, check-ins, and Emergency SOS) and can pause or revoke sharing anytime. One parent's permissions never carry over to another."}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {steps.map((step) => (
            <div
              key={step.id}
              className="rounded-[18px] bg-[#F8F8F8] border border-[#EAEAEA] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  {step.done ? (
                    <CheckCircle2 className="h-4 w-4 text-[#157F47] shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 text-[#FF5900] shrink-0" />
                  )}
                  <p className="font-bold text-sm text-[#191919]">
                    {step.title}
                  </p>
                </div>
                <p className="text-xs text-[#626262] leading-relaxed">
                  {step.desc}
                </p>
              </div>
              <button
                type="button"
                onClick={step.onClick}
                className="min-h-10 px-3.5 rounded-[12px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-xs font-bold text-[#191919] self-start cursor-pointer"
              >
                {step.actionLabel}
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link
            href="/join"
            className="min-h-11 px-4 rounded-[14px] bg-[#191919] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <UserPlus className="h-4 w-4" />
            <span>
              {isBn ? "আমন্ত্রণ কোড দিয়ে যুক্ত হোন" : "Join with an invite code"}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => onSelectTab("family")}
            className="min-h-11 px-4 rounded-[14px] bg-[#FFF1E6] text-[#C84400] border border-[#F3D9C4] text-xs font-bold cursor-pointer"
          >
            {isBn ? "দূর থেকে আমন্ত্রণ পাঠান" : "Send remote invite"}
          </button>
        </div>
      </section>
    );
  }

  // Case 2: Linked to at least 1 parent, no sent nudges yet -> meaningful first warm action
  const anyPriorNudge = payload.parents.some((p) => p.nudges.length > 0);
  if (postlinkDismissed || anyPriorNudge || !firstParent) return null;

  return (
    <section
      aria-label={isBn ? "প্রথম ভালোবাসার বার্তা" : "First warm action"}
      className="rounded-[24px] bg-[#FFF7F1] border border-[#F3D9C4] p-5 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="space-y-1 max-w-xl">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C84400]">
          <Heart className="h-3.5 w-3.5 text-[#FF5900]" />
          <span>{isBn ? "সংযুক্ত হওয়ার পর প্রথম ধাপ" : "You're connected"}</span>
        </p>
        <h2 className="text-lg sm:text-xl font-semibold text-[#191919]">
          {isBn
            ? `${firstParent.displayName}-কে একটি ভালোবাসার শুভেচ্ছা পাঠান`
            : `Send a warm first greeting to ${firstParent.displayName}`}
        </h2>
        <p className="text-xs sm:text-sm text-[#626262]">
          {isBn
            ? "শুরুতে একটি আন্তরিক খোঁজখবর বা ভয়েস বার্তা পাঠিয়ে তাঁদের জানান আপনি পাশে আছেন।"
            : "Break the ice with a quick warm check-in or record a short voice greeting they can replay anytime."}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {sentFirst ? (
          <span className="min-h-11 px-4 rounded-[14px] bg-white border border-[#BFE6CE] text-[#116638] text-xs font-bold inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" />
            <span>{isBn ? "শুভেচ্ছা পাঠানো হয়েছে!" : "Warm greeting sent!"}</span>
          </span>
        ) : (
          <button
            type="button"
            disabled={sendingFirst}
            onClick={async () => {
              setSendingFirst(true);
              try {
                const ok = await onSendFirstGreeting(firstParent.id);
                if (ok) setSentFirst(true);
              } finally {
                setSendingFirst(false);
              }
            }}
            className="kivo-primary-cta min-h-12 px-5 rounded-[14px] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Heart className="h-4 w-4" />
            <span>
              {sendingFirst
                ? isBn
                  ? "পাঠানো হচ্ছে..."
                  : "Sending..."
                : isBn
                  ? `“কেমন আছেন?” পাঠান`
                  : `Send “Checking in”`}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectTab("health")}
          className="min-h-12 px-4 rounded-[14px] bg-white border border-[#EAEAEA] hover:border-[#FF5900] text-xs sm:text-sm font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Mic className="h-4 w-4 text-[#FF5900]" />
          <span>{isBn ? "ভয়েস শুভেচ্ছা" : "Voice greeting"}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setPostlinkDismissed(true);
            if (typeof window !== "undefined") {
              window.localStorage.setItem(DISMISS_POSTLINK_KEY, "1");
            }
          }}
          aria-label={isBn ? "বন্ধ করুন" : "Dismiss"}
          className="min-h-10 min-w-10 rounded-full hover:bg-[#F3D9C4]/50 text-[#626262] flex items-center justify-center cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
