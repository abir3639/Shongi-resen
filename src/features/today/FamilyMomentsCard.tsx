"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Check,
  Heart,
  History,
  Mic,
  RefreshCw,
  Send,
  Square,
  UserPlus,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type {
  AppLanguage,
  FamilyCircleMember,
  FamilyMoment,
  FamilyMomentType,
  MomentReactionKey,
} from "@/lib/domain/types";
import {
  compressImageFileToDataUrl,
  formatRelativeTime,
  getInitials,
} from "./media-utils";
import styles from "./TodayExperience.module.css";
import { useInViewActive } from "./useTodayHub";

interface FamilyMomentsCardProps {
  currentUserId: string;
  lang: AppLanguage;
  nowMs: number;
  moments: FamilyMoment[];
  familyCircle: FamilyCircleMember[];
  connectHref?: string;
  onSendMoment: (input: {
    recipientId: string;
    momentType: FamilyMomentType;
    messageText?: string;
    audioDataUrl?: string | null;
    photoDataUrl?: string | null;
    replyToMomentId?: string | null;
  }) => Promise<unknown>;
  onPatchMoment: (
    momentId: string,
    patch: { markRead?: boolean; reactionKey?: MomentReactionKey | null }
  ) => Promise<void>;
  externalCompose?: {
    open: boolean;
    recipientId?: string;
    initialType?: FamilyMomentType;
  } | null;
  onClearExternalCompose?: () => void;
}

/** Original glossy dimensional coral-to-orange heart artwork */
function DimensionalLoveHeart({ bursting }: { bursting: boolean }) {
  return (
    <div className={styles.heartStage} aria-hidden="true">
      <span
        className={`${styles.heartGlowRing} ${
          bursting ? styles.heartGlowActive : ""
        }`}
      />
      {bursting &&
        [
          { tx: "-32px", ty: "-44px", delay: "0ms" },
          { tx: "28px", ty: "-50px", delay: "60ms" },
          { tx: "-14px", ty: "-58px", delay: "120ms" },
          { tx: "38px", ty: "-28px", delay: "90ms" },
          { tx: "-38px", ty: "-24px", delay: "140ms" },
        ].map((p, idx) => (
          <svg
            key={idx}
            viewBox="0 0 24 24"
            className={`${styles.miniBurstHeart} h-4 w-4`}
            style={
              {
                "--tx": p.tx,
                "--ty": p.ty,
                animationDelay: p.delay,
              } as React.CSSProperties
            }
          >
            <path
              d="M12 20.5s-7.5-4.7-9.6-9.1C.8 8 2.8 4.5 6.3 4.5c2 0 3.7 1.1 5.7 3.1 2-2 3.7-3.1 5.7-3.1 3.5 0 5.5 3.5 3.9 6.9-2.1 4.4-9.6 9.1-9.6 9.1Z"
              fill={idx % 2 === 0 ? "#FF5900" : "#FF8A42"}
            />
          </svg>
        ))}

      <svg
        viewBox="0 0 96 92"
        className={`w-[78px] h-[74px] sm:w-[92px] sm:h-[88px] ${styles.heartIdle} ${
          bursting ? styles.heartBurst : ""
        }`}
      >
        <defs>
          <radialGradient id="shongiHeartBody" cx="32%" cy="26%" r="76%">
            <stop offset="0%" stopColor="#FFD2B3" />
            <stop offset="28%" stopColor="#FF8A42" />
            <stop offset="68%" stopColor="#FF5900" />
            <stop offset="100%" stopColor="#C93A00" />
          </radialGradient>
          <linearGradient id="shongiHeartRim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFF7F0" stopOpacity="0.92" />
            <stop offset="50%" stopColor="#FFBB82" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#8E2200" stopOpacity="0.4" />
          </linearGradient>
        </defs>
        {/* Ground soft contact shadow */}
        <ellipse cx="48" cy="86" rx="22" ry="4.5" fill="#C9450A" opacity="0.18" />
        {/* Sculpted dimensional heart */}
        <path
          d="M48 79C48 79 13 58.2 9.5 35.8C7.1 20.4 18.8 9 32.1 9C40.1 9 45.4 13.6 48 18.6C50.6 13.6 55.9 9 63.9 9C77.2 9 88.9 20.4 86.5 35.8C83 58.2 48 79 48 79Z"
          fill="url(#shongiHeartBody)"
          stroke="url(#shongiHeartRim)"
          strokeWidth="1.5"
        />
        {/* Glossy upper-left specular reflection */}
        <ellipse
          cx="31"
          cy="26"
          rx="11"
          ry="6.2"
          transform="rotate(-28 31 26)"
          fill="#FFFFFF"
          opacity="0.46"
        />
        <circle cx="24" cy="36" r="2.8" fill="#FFFFFF" opacity="0.34" />
        {/* Warm coral bottom bounce light */}
        <path
          d="M36 62C42 66 54 66 60 61"
          stroke="#FFD2B3"
          strokeWidth="2.4"
          strokeLinecap="round"
          fill="none"
          opacity="0.4"
        />
      </svg>
    </div>
  );
}

/** Custom dimensional icon badges for the 7 moment types (no plain emoji) */
function MomentTypeGlyph({ type }: { type: FamilyMomentType }) {
  return (
    <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`mGrad-${type}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFBB82" />
          <stop offset="100%" stopColor="#FF5900" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="12" fill="#FFF3E8" />
      {type === "love" && (
        <path
          d="M18 26s-7.5-4.7-9-9.1C7.8 13.5 10.2 10.5 13.3 10.5c1.9 0 3.6 1 4.7 2.8 1.1-1.8 2.8-2.8 4.7-2.8 3.1 0 5.5 3 4.3 6.4-1.5 4.4-9 9.1-9 9.1Z"
          fill={`url(#mGrad-${type})`}
        />
      )}
      {type === "hug" && (
        <g fill="none" stroke="#FF5900" strokeWidth="2.4" strokeLinecap="round">
          <circle cx="18" cy="12" r="3.5" fill="#FF8A42" stroke="none" />
          <path d="M9.5 18c1.5 5 5.2 7.5 8.5 7.5s7-2.5 8.5-7.5" />
          <path d="M12.5 16.5c2 2.4 3.8 3.5 5.5 3.5s3.5-1.1 5.5-3.5" />
        </g>
      )}
      {type === "good_morning" && (
        <g>
          <circle cx="18" cy="20" r="6" fill={`url(#mGrad-${type})`} />
          <path d="M8 24h20" stroke="#FF8A42" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M18 9v3M11.5 12.5l2 2M24.5 12.5l-2 2" stroke="#FF5900" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {type === "good_night" && (
        <path
          d="M21 10a8 8 0 1 0 5.5 13.8A6.5 6.5 0 1 1 21 10Z"
          fill="#6C5CE7"
        />
      )}
      {type === "voice" && (
        <g>
          <rect x="14.5" y="9" width="7" height="12" rx="3.5" fill={`url(#mGrad-${type})`} />
          <path d="M11 19a7 7 0 0 0 14 0M18 26v2.5" stroke="#FF5900" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </g>
      )}
      {type === "photo" && (
        <g>
          <rect x="8.5" y="11" width="19" height="14" rx="4" fill={`url(#mGrad-${type})`} />
          <circle cx="18" cy="18" r="3.5" fill="#FFF3E8" />
        </g>
      )}
      {type === "note" && (
        <g>
          <rect x="10" y="9" width="16" height="18" rx="3.5" fill={`url(#mGrad-${type})`} />
          <path d="M13.5 15h9M13.5 19h6.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

const INTERACTION_OPTIONS: {
  type: FamilyMomentType;
  en: string;
  bn: string;
}[] = [
  { type: "love", en: "Send love", bn: "ভালোবাসা পাঠান" },
  { type: "hug", en: "Virtual hug", bn: "একটা আলিঙ্গন পাঠান" },
  { type: "good_morning", en: "Good morning", bn: "শুভ সকাল" },
  { type: "good_night", en: "Good night", bn: "শুভ রাত্রি" },
  { type: "voice", en: "Voice message", bn: "ভয়েস বার্তা" },
  { type: "photo", en: "Share a photo", bn: "ছবি পাঠান" },
  { type: "note", en: "Personal note", bn: "ব্যক্তিগত নোট" },
];

function describeMomentLine(
  moment: FamilyMoment,
  currentUserId: string,
  lang: AppLanguage
): string {
  const isMine = moment.senderId === currentUserId;
  const sender = isMine
    ? lang === "bn"
      ? "আপনি"
      : "You"
    : moment.senderName;
  const target = isMine ? moment.recipientName : lang === "bn" ? "আপনাকে" : "you";

  if (lang === "bn") {
    switch (moment.momentType) {
      case "love":
        return `${sender} ${target}${isMine ? "-কে" : ""} ভালোবাসা পাঠিয়েছেন।`;
      case "hug":
        return `${sender} ${target}${isMine ? "-কে" : ""} একটা আলিঙ্গন পাঠিয়েছেন।`;
      case "good_morning":
        return `${sender} ${target}${isMine ? "-কে" : ""} শুভ সকাল জানিয়েছেন।`;
      case "good_night":
        return `${sender} ${target}${isMine ? "-কে" : ""} শুভ রাত্রি জানিয়েছেন।`;
      case "voice":
        return `${sender} একটি ভয়েস বার্তা পাঠিয়েছেন।`;
      case "photo":
        return `${sender} একটি ছবি শেয়ার করেছেন।`;
      default:
        return `${sender} একটি নোট পাঠিয়েছেন।`;
    }
  }

  switch (moment.momentType) {
    case "love":
      return `${sender} sent ${target} a little love.`;
    case "hug":
      return `${sender} sent ${target} a warm hug.`;
    case "good_morning":
      return `${sender} wished ${target} good morning.`;
    case "good_night":
      return `${sender} wished ${target} a peaceful night.`;
    case "voice":
      return `${sender} sent ${target} a voice message.`;
    case "photo":
      return `${sender} shared a photo with ${target}.`;
    default:
      return `${sender} sent ${target} a personal note.`;
  }
}

export function FamilyMomentsCard({
  currentUserId,
  lang,
  nowMs,
  moments,
  familyCircle,
  connectHref = "/connect",
  onSendMoment,
  onPatchMoment,
  externalCompose,
  onClearExternalCompose,
}: FamilyMomentsCardProps) {
  const { ref, inView } = useInViewActive();
  const isBn = lang === "bn";

  const [bursting, setBursting] = useState(false);
  const [quickSentLabel, setQuickSentLabel] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<FamilyMomentType>("love");
  const [recipientId, setRecipientId] = useState<string>("");
  const [noteText, setNoteText] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [composeBusy, setComposeBusy] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Sync external compose requests (e.g. from Family Circle sheet or "Your day" empty CTA)
  const effectiveOpen = composeOpen || Boolean(externalCompose?.open);
  const effectiveRecipientId =
    recipientId ||
    externalCompose?.recipientId ||
    familyCircle[0]?.userId ||
    "";
  const effectiveType = composeOpen
    ? selectedType
    : externalCompose?.initialType ?? selectedType;

  const latestIncoming =
    moments.find((m) => m.recipientId === currentUserId) ?? moments[0] ?? null;

  function openCompose(opts?: {
    recipientId?: string;
    type?: FamilyMomentType;
    replyToId?: string | null;
  }) {
    setComposeError(null);
    setNoteText("");
    setPhotoPreview(null);
    setAudioDataUrl(null);
    setReplyTargetId(opts?.replyToId ?? null);
    setSelectedType(opts?.type ?? "love");
    setRecipientId(opts?.recipientId || familyCircle[0]?.userId || "");
    setComposeOpen(true);
  }

  function closeCompose() {
    setComposeOpen(false);
    onClearExternalCompose?.();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }

  async function handleQuickSendLoveBack(
    targetUserId: string,
    replyToId?: string
  ) {
    if (quickBusy || !targetUserId) return;
    setQuickBusy(true);
    setQuickError(null);
    try {
      await onSendMoment({
        recipientId: targetUserId,
        momentType: "love",
        replyToMomentId: replyToId ?? null,
      });
      if (replyToId) {
        void onPatchMoment(replyToId, { markRead: true });
      }
      // Animate ONLY after confirmed server storage!
      setBursting(true);
      setQuickSentLabel(isBn ? "ভালোবাসা পাঠানো হয়েছে" : "Love sent");
      setTimeout(() => setBursting(false), 900);
      setTimeout(() => setQuickSentLabel(null), 3200);
    } catch (err) {
      setQuickError(
        err instanceof Error
          ? err.message
          : isBn
            ? "পাঠানো যায়নি। আবার চেষ্টা করুন।"
            : "Could not send right now. Please retry."
      );
    } finally {
      setQuickBusy(false);
    }
  }

  async function handleToggleRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setComposeError(
        isBn
          ? "এই ব্রাউজারে ভয়েস রেকর্ডিং সমর্থিত নয়।"
          : "Voice recording is not supported in this browser."
      );
      return;
    }
    try {
      setComposeError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        const reader = new FileReader();
        reader.onload = () => setAudioDataUrl(String(reader.result || ""));
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setComposeError(
        isBn
          ? "মাইক্রোফোন অনুমতি দেওয়া হয়নি।"
          : "Microphone permission was not granted."
      );
    }
  }

  async function handleSubmitCompose(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveRecipientId) {
      setComposeError(
        isBn ? "পরিবারের একজন সদস্য বেছে নিন।" : "Choose a family member first."
      );
      return;
    }
    setComposeBusy(true);
    setComposeError(null);
    try {
      await onSendMoment({
        recipientId: effectiveRecipientId,
        momentType: effectiveType,
        messageText: noteText.trim(),
        audioDataUrl: effectiveType === "voice" ? audioDataUrl : null,
        photoDataUrl: effectiveType === "photo" ? photoPreview : null,
        replyToMomentId: replyTargetId,
      });
      closeCompose();
      setBursting(true);
      setQuickSentLabel(isBn ? "ভালোবাসা পাঠানো হয়েছে" : "Love sent");
      setTimeout(() => setBursting(false), 900);
      setTimeout(() => setQuickSentLabel(null), 3200);
    } catch (err) {
      setComposeError(
        err instanceof Error
          ? err.message
          : isBn
            ? "পাঠানো যায়নি। আবার চেষ্টা করুন।"
            : "Could not send moment. Please try again."
      );
    } finally {
      setComposeBusy(false);
    }
  }

  const hasFamily = familyCircle.length > 0;

  return (
    <section
      ref={ref}
      aria-labelledby="family-moments-heading"
      data-testid="family-moments-card"
      className={`${styles.momentsCard} ${styles.enterUp} ${styles.stagger1} ${
        !inView ? styles.paused : ""
      } p-5 sm:p-6`}
    >
      {/* Subtle ambient drifting light particles */}
      <span
        aria-hidden="true"
        className={styles.momentsParticle}
        style={{ width: 9, height: 9, top: "14%", right: "18%", animationDelay: "0s" }}
      />
      <span
        aria-hidden="true"
        className={styles.momentsParticle}
        style={{ width: 6, height: 6, bottom: "18%", right: "32%", animationDelay: "1.8s" }}
      />
      <span
        aria-hidden="true"
        className={styles.momentsParticle}
        style={{ width: 7, height: 7, top: "24%", left: "44%", animationDelay: "3.1s" }}
      />

      <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
        <h2
          id="family-moments-heading"
          className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.08em] text-[#B83D00]"
        >
          <span className="h-2 w-2 rounded-full bg-[#FF5900]" aria-hidden="true" />
          <span>{isBn ? "আপনার জন্য একটু ভালোবাসা" : "A LITTLE LOVE"}</span>
        </h2>

        {moments.length > 0 && (
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="min-h-9 px-3 rounded-full bg-white/75 hover:bg-white text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 border border-white/80 cursor-pointer"
          >
            <History className="h-3.5 w-3.5 text-[#FF5900]" />
            <span>{isBn ? "সব দেখুন" : "View all"}</span>
          </button>
        )}
      </div>

      {/* Main Content Body */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <DimensionalLoveHeart bursting={bursting} />

          <div className="min-w-0 space-y-1.5">
            {!hasFamily ? (
              <>
                <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#191919] leading-snug">
                  {isBn ? "পরিবারকে আরও কাছে আনুন।" : "Bring your family closer."}
                </h3>
                <p className="text-sm sm:text-base text-[#52433A]">
                  {isBn
                    ? "আপনার আপনজনকে যুক্ত করলে ভালোবাসা, আলিঙ্গন আর ভয়েস বার্তা বিনিময় করতে পারবেন।"
                    : "Connect your family to share warm hugs, voice notes, and everyday love."}
                </p>
              </>
            ) : !latestIncoming ? (
              <>
                <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#191919] leading-snug">
                  {isBn ? "আজ কারও মন ভালো করে দিন।" : "Make someone's day."}
                </h3>
                <p className="text-sm sm:text-base text-[#52433A]">
                  {isBn
                    ? "আপনার পরিবারকে একটু ভালোবাসা পাঠান।"
                    : "Send a little love to your family."}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-bold text-[#8A3B12]">
                  {latestIncoming.recipientId === currentUserId
                    ? isBn
                      ? "কেউ আপনার কথা ভাবছেন।"
                      : "Someone is thinking of you."
                    : isBn
                      ? "সর্বশেষ পারিবারিক মুহূর্ত"
                      : "Latest family moment"}
                </p>
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-extrabold text-[#191919] border border-white shadow-xs shrink-0"
                    style={{ background: latestIncoming.senderAvatarColor }}
                    aria-hidden="true"
                  >
                    {getInitials(latestIncoming.senderName)}
                  </span>
                  <p className="text-base sm:text-lg font-semibold text-[#191919] leading-snug">
                    {describeMomentLine(latestIncoming, currentUserId, lang)}
                  </p>
                </div>
                {latestIncoming.messageText && (
                  <p className="text-sm text-[#4A3B32] bg-white/70 rounded-[12px] px-3 py-1.5 inline-block max-w-full break-words">
                    “{latestIncoming.messageText}”
                  </p>
                )}
                {latestIncoming.audioDataUrl && (
                  <audio
                    controls
                    src={latestIncoming.audioDataUrl}
                    className="h-9 max-w-full mt-1"
                  />
                )}
                {latestIncoming.photoDataUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={latestIncoming.photoDataUrl}
                    alt={latestIncoming.messageText || "Family moment photo"}
                    className="mt-1.5 h-24 w-32 rounded-[14px] object-cover border border-white shadow-xs"
                  />
                )}
                <p className="text-xs font-medium text-[#705544]">
                  {formatRelativeTime(latestIncoming.createdAtUtc, lang, nowMs)}
                  {latestIncoming.reactions.length > 0
                    ? ` · ${latestIncoming.reactions.length} ${
                        isBn ? "সাড়া" : "reaction"
                      }${latestIncoming.reactions.length > 1 && !isBn ? "s" : ""}`
                    : ""}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Action Buttons Row */}
      <div className="relative z-10 mt-4 flex flex-wrap items-center gap-2.5">
        {!hasFamily ? (
          <Link
            href={connectHref}
            data-testid="moments-connect-family-btn"
            className="kivo-primary-cta min-h-[52px] px-5 rounded-[16px] font-bold text-base inline-flex items-center justify-center gap-2"
          >
            <UserPlus className="h-5 w-5 shrink-0" />
            <span>{isBn ? "পরিবার যুক্ত করুন" : "Connect family"}</span>
          </Link>
        ) : latestIncoming && latestIncoming.senderId !== currentUserId ? (
          <>
            <button
              type="button"
              data-testid="send-love-back-btn"
              disabled={quickBusy}
              onClick={() =>
                void handleQuickSendLoveBack(
                  latestIncoming.senderId,
                  latestIncoming.id
                )
              }
              className="kivo-primary-cta shongi-tap-scale min-h-[52px] px-5 rounded-[16px] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {quickSentLabel ? (
                <>
                  <Check className="h-5 w-5" />
                  <span>{quickSentLabel}</span>
                </>
              ) : (
                <>
                  <Heart className="h-5 w-5 fill-current" />
                  <span>
                    {quickBusy
                      ? isBn
                        ? "পাঠানো হচ্ছে..."
                        : "Sending..."
                      : isBn
                        ? "ভালোবাসা ফিরিয়ে দিন"
                        : "Send love back"}
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="reply-moment-btn"
              onClick={() =>
                openCompose({
                  recipientId: latestIncoming.senderId,
                  type: "note",
                  replyToId: latestIncoming.id,
                })
              }
              className="shongi-tap-scale min-h-[52px] px-5 rounded-[16px] bg-white/90 hover:bg-white border border-[#F0D1B8] text-[#191919] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="h-4 w-4 text-[#FF5900]" />
              <span>{isBn ? "উত্তর দিন" : "Reply"}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              data-testid="send-love-primary-btn"
              disabled={quickBusy}
              onClick={() =>
                familyCircle.length === 1
                  ? void handleQuickSendLoveBack(familyCircle[0].userId)
                  : openCompose({ type: "love" })
              }
              className="kivo-primary-cta shongi-tap-scale min-h-[52px] px-5 rounded-[16px] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {quickSentLabel ? (
                <>
                  <Check className="h-5 w-5" />
                  <span>{quickSentLabel}</span>
                </>
              ) : (
                <>
                  <Heart className="h-5 w-5 fill-current" />
                  <span>{isBn ? "ভালোবাসা পাঠান" : "Send love"}</span>
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="choose-moment-type-btn"
              onClick={() => openCompose({ type: "hug" })}
              className="shongi-tap-scale min-h-[52px] px-4 rounded-[16px] bg-white/90 hover:bg-white border border-[#F0D1B8] text-[#191919] font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{isBn ? "আলিঙ্গন বা বার্তা" : "Hug, voice or note"}</span>
            </button>
          </>
        )}
      </div>

      {quickError && (
        <div
          role="alert"
          className="relative z-10 mt-3 rounded-[14px] bg-white/95 border border-[#E5B7B7] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#9C1C1C]"
        >
          <span>{quickError}</span>
          <button
            type="button"
            onClick={() =>
              void handleQuickSendLoveBack(
                latestIncoming?.senderId || familyCircle[0]?.userId || ""
              )
            }
            className="inline-flex items-center gap-1 underline cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{isBn ? "আবার চেষ্টা" : "Retry"}</span>
          </button>
        </div>
      )}

      {/* Send Moment Bottom Sheet */}
      <Modal
        open={effectiveOpen}
        onClose={closeCompose}
        title={isBn ? "পরিবারকে ভালোবাসা পাঠান" : "Send a Family Moment"}
      >
        <form onSubmit={handleSubmitCompose} className="space-y-4">
          {familyCircle.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                {isBn ? "কাকে পাঠাবেন?" : "Send to"}
              </label>
              <div className="flex flex-wrap gap-2">
                {familyCircle.map((member) => {
                  const active = effectiveRecipientId === member.userId;
                  return (
                    <button
                      key={member.userId}
                      type="button"
                      onClick={() => setRecipientId(member.userId)}
                      className={`min-h-11 px-3.5 rounded-full text-sm font-bold border inline-flex items-center gap-2 cursor-pointer transition-colors ${
                        active
                          ? "bg-[#FFF3E8] border-[#FF5900] text-[#C84400]"
                          : "bg-[#F8F8F8] border-[#EAEAEA] text-[#191919]"
                      }`}
                    >
                      <span
                        className="h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold"
                        style={{ background: member.avatarColor }}
                      >
                        {getInitials(member.displayName)}
                      </span>
                      <span>{member.displayName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
              {isBn ? "কী পাঠাতে চান?" : "Choose interaction"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {INTERACTION_OPTIONS.map((opt) => {
                const active = effectiveType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    data-testid={`moment-type-${opt.type}`}
                    onClick={() => {
                      setSelectedType(opt.type);
                      setComposeOpen(true);
                    }}
                    className={`min-h-14 p-2.5 rounded-[16px] border flex items-center gap-2.5 text-left cursor-pointer transition-all ${
                      active
                        ? "bg-[#FFF3E8] border-[#FF5900] shadow-xs"
                        : "bg-white border-[#EAEAEA] hover:bg-[#FAFAFA]"
                    }`}
                  >
                    <MomentTypeGlyph type={opt.type} />
                    <span className="text-sm font-bold text-[#191919] leading-tight">
                      {isBn ? opt.bn : opt.en}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {effectiveType === "voice" && (
            <div className="rounded-[16px] bg-[#FFF8F2] border border-[#F0D7C5] p-3.5 space-y-2.5">
              <button
                type="button"
                onClick={() => void handleToggleRecording()}
                className={`w-full min-h-12 rounded-[14px] font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer ${
                  recording
                    ? "bg-[#C62828] text-white"
                    : "bg-white border border-[#EAEAEA] text-[#191919]"
                }`}
              >
                {recording ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    <span>{isBn ? "রেকর্ডিং থামান" : "Stop recording"}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4 text-[#FF5900]" />
                    <span>
                      {audioDataUrl
                        ? isBn
                          ? "আবার রেকর্ড করুন"
                          : "Record again"
                        : isBn
                          ? "ভয়েস রেকর্ড শুরু করুন"
                          : "Start voice recording"}
                    </span>
                  </>
                )}
              </button>
              {audioDataUrl && (
                <audio controls src={audioDataUrl} className="w-full h-10" />
              )}
            </div>
          )}

          {effectiveType === "photo" && (
            <div className="rounded-[16px] bg-[#FFF8F2] border border-[#F0D7C5] p-3.5 space-y-2.5">
              <label className="w-full min-h-12 rounded-[14px] bg-white border border-[#EAEAEA] text-sm font-bold text-[#191919] inline-flex items-center justify-center gap-2 cursor-pointer">
                <Camera className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "ছবি বাছাই করুন" : "Choose a photo"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const compressed = await compressImageFileToDataUrl(f);
                      setPhotoPreview(compressed);
                      setComposeError(null);
                    } catch (err) {
                      setComposeError(
                        err instanceof Error ? err.message : "Invalid photo."
                      );
                    }
                  }}
                />
              </label>
              {photoPreview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoPreview}
                  alt="Preview"
                  className="w-full max-h-48 object-cover rounded-[14px]"
                />
              )}
            </div>
          )}

          <textarea
            rows={2}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={
              isBn
                ? "ছোট্ট একটি ভালোবাসার কথা লিখুন (ঐচ্ছিক)..."
                : "Add a warm personal note (optional)..."
            }
            className="w-full rounded-[14px] bg-[#F8F8F8] border border-[#EAEAEA] p-3 text-base text-[#191919]"
          />

          {composeError && (
            <p role="alert" className="text-xs font-bold text-[#C62828]">
              {composeError}
            </p>
          )}

          <button
            type="submit"
            disabled={composeBusy || !effectiveRecipientId}
            data-testid="submit-family-moment-btn"
            className="kivo-primary-cta w-full min-h-[54px] rounded-[16px] font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            <span>
              {composeBusy
                ? isBn
                  ? "পাঠানো হচ্ছে..."
                  : "Sending..."
                : isBn
                  ? "পাঠান"
                  : "Send moment"}
            </span>
          </button>
        </form>
      </Modal>

      {/* Moments History Modal */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={isBn ? "পারিবারিক মুহূর্তের তালিকা" : "Family Moments"}
      >
        <div className="space-y-3">
          {moments.map((m) => {
            const isReceived = m.recipientId === currentUserId;
            return (
              <div
                key={m.id}
                className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MomentTypeGlyph type={m.momentType} />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#191919]">
                        {describeMomentLine(m, currentUserId, lang)}
                      </p>
                      <p className="text-xs text-[#666666]">
                        {formatRelativeTime(m.createdAtUtc, lang, nowMs)}
                      </p>
                    </div>
                  </div>
                  {isReceived && !m.readAtUtc && (
                    <button
                      type="button"
                      onClick={() => void onPatchMoment(m.id, { markRead: true })}
                      className="text-xs font-bold text-[#C84400] underline cursor-pointer shrink-0"
                    >
                      {isBn ? "পড়া হয়েছে" : "Mark read"}
                    </button>
                  )}
                </div>
                {m.messageText && (
                  <p className="text-sm text-[#191919] pl-11">{m.messageText}</p>
                )}
                {m.audioDataUrl && (
                  <audio controls src={m.audioDataUrl} className="w-full h-9" />
                )}
                {m.photoDataUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.photoDataUrl}
                    alt="Moment"
                    className="w-full max-h-56 object-cover rounded-[14px]"
                  />
                )}
                <div className="flex flex-wrap items-center gap-1.5 pl-11">
                  {(["heart", "hug", "smile", "pray"] as MomentReactionKey[]).map(
                    (rk) => {
                      const active = m.reactions.some(
                        (r) => r.userId === currentUserId && r.reactionKey === rk
                      );
                      const label =
                        rk === "heart"
                          ? isBn
                            ? "ভালোবাসা"
                            : "Love"
                          : rk === "hug"
                            ? isBn
                              ? "আলিঙ্গন"
                              : "Hug"
                            : rk === "smile"
                              ? isBn
                                ? "হাসি"
                                : "Smile"
                              : isBn
                                ? "দোয়া"
                                : "Blessings";
                      return (
                        <button
                          key={rk}
                          type="button"
                          onClick={() =>
                            void onPatchMoment(m.id, {
                              markRead: true,
                              reactionKey: active ? null : rk,
                            })
                          }
                          className={`min-h-8 px-2.5 rounded-full text-xs font-semibold border cursor-pointer ${
                            active
                              ? "bg-[#FFF3E8] border-[#FF5900] text-[#C84400]"
                              : "bg-white border-[#EAEAEA] text-[#666666]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Modal>
    </section>
  );
}
