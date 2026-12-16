"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  Heart,
  Image as ImageIcon,
  Mail,
  MailOpen,
  Mic,
  PenTool,
  Plus,
  Send,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type {
  AddaHubPayload,
  FamilyLetterRecord,
  LetterPaperStyle,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";

const PAPER_CLASS: Record<LetterPaperStyle, string> = {
  ivory: styles.paperIvory,
  floral: styles.paperFloral,
  vintage: styles.paperVintage,
  sage: styles.paperSage,
};

export function FamilyLettersPanel({
  hub,
  lang,
  defaultOpenComposer = false,
  onSendLetter,
  onPatchLetter,
  onReplyLetter,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  defaultOpenComposer?: boolean;
  onSendLetter: (input: {
    recipientId: string;
    title?: string;
    bodyText?: string;
    paperStyle?: LetterPaperStyle;
    audioDataUrl?: string | null;
    photoDataUrl?: string | null;
    videoDataUrl?: string | null;
    drawingDataUrl?: string | null;
    asDraft?: boolean;
  }) => Promise<void>;
  onPatchLetter: (patch: {
    letterId: string;
    markRead?: boolean;
    isFavorite?: boolean;
    isArchived?: boolean;
    sendDraft?: boolean;
  }) => Promise<void>;
  onReplyLetter: (
    letterId: string,
    input: { bodyText?: string; audioDataUrl?: string | null }
  ) => Promise<void>;
}) {
  const isBn = lang === "bn";
  const otherFamily = hub.familyMembers.filter((m) => m.id !== hub.viewerId);

  const [showComposer, setShowComposer] = useState(defaultOpenComposer);
  const [showArchived, setShowArchived] = useState(false);
  const [openedLetterId, setOpenedLetterId] = useState<string | null>(null);

  // Composer state
  const [recipientId, setRecipientId] = useState(otherFamily[0]?.id ?? "");
  const [paperStyle, setPaperStyle] = useState<LetterPaperStyle>("floral");
  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [drawingDataUrl, setDrawingDataUrl] = useState<string | null>(null);
  const [showSketchPad, setShowSketchPad] = useState(false);
  const [recordingFor, setRecordingFor] = useState<"compose" | "reply" | null>(
    null
  );

  // Reply state
  const [replyText, setReplyText] = useState("");
  const [replyAudioUrl, setReplyAudioUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
      stopBanglaSpeech();
    };
  }, []);

  const visibleLetters = hub.letters.filter((l) =>
    showArchived ? l.isArchived : !l.isArchived
  );
  const openedLetter: FamilyLetterRecord | null =
    hub.letters.find((l) => l.id === openedLetterId) ?? null;

  async function startVoiceCapture(target: "compose" | "reply") {
    setFeedback(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setFeedback(
        isBn
          ? "এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং চালু নেই।"
          : "Voice recording is unavailable in this browser."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            if (target === "compose") setAudioDataUrl(reader.result);
            else setReplyAudioUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecordingFor(target);
    } catch {
      setFeedback(
        isBn ? "মাইক্রোফোনের অনুমতি মেলেনি।" : "Microphone permission denied."
      );
    }
  }

  function stopVoiceCapture() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
    setRecordingFor(null);
  }

  function handleOpenLetter(letter: FamilyLetterRecord) {
    setOpenedLetterId(letter.id);
    if (letter.recipientId === hub.viewerId && letter.status !== "read") {
      void onPatchLetter({ letterId: letter.id, markRead: true });
    }
  }

  async function handleSubmitLetter(asDraft: boolean) {
    const targetId = recipientId || otherFamily[0]?.id;
    if (!targetId || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onSendLetter({
        recipientId: targetId,
        title,
        bodyText,
        paperStyle,
        audioDataUrl,
        photoDataUrl,
        drawingDataUrl,
        asDraft,
      });
      setTitle("");
      setBodyText("");
      setPhotoDataUrl(null);
      setAudioDataUrl(null);
      setDrawingDataUrl(null);
      setShowComposer(false);
      setFeedback(
        asDraft
          ? isBn
            ? "চিঠির খসড়া সংরক্ষিত হয়েছে।"
            : "Draft saved."
          : isBn
            ? "আপনার চিঠি পরিবারের কাছে পৌঁছে গেছে!"
            : "Your letter has been sent!"
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not send letter.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!openedLetter || (!replyText.trim() && !replyAudioUrl) || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onReplyLetter(openedLetter.id, {
        bodyText: replyText,
        audioDataUrl: replyAudioUrl,
      });
      setReplyText("");
      setReplyAudioUrl(null);
      setFeedback(isBn ? "আপনার উত্তর পাঠানো হয়েছে!" : "Reply sent!");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not send reply.");
    } finally {
      setBusy(false);
    }
  }

  function startCanvasStroke(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawingRef.current = true;
    ctx.strokeStyle = "#285943";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
  }

  function moveCanvasStroke(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    ctx.stroke();
  }

  function endCanvasStroke() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (canvasRef.current) {
      setDrawingDataUrl(canvasRef.current.toDataURL("image/png"));
    }
  }

  return (
    <section
      data-testid="family-letters-panel"
      className={`${styles.paperSurface} rounded-[28px] p-5 sm:p-7 space-y-6`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs sm:text-sm font-bold text-[#FF5900]">
            {isBn ? "আজকের চিঠি" : "A Letter From Home"}
          </p>
          <h2 className={`${styles.headingSerif} text-2xl sm:text-3xl font-bold text-[#191919]`}>
            {isBn ? "পরিবারের চিঠি ও ভালোবাসার বার্তা" : "Family Letters & Voice Notes"}
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="min-h-11 px-4 rounded-2xl bg-white border border-[#EFE3D6] text-sm font-bold text-[#626262] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Archive className="h-4 w-4" />
            <span>
              {showArchived
                ? isBn
                  ? "ডাকবাক্স দেখুন"
                  : "Inbox"
                : isBn
                  ? "আগের চিঠি"
                  : "Archived"}
            </span>
          </button>

          {otherFamily.length > 0 && (
            <button
              type="button"
              data-testid="compose-letter-toggle-btn"
              onClick={() => setShowComposer((v) => !v)}
              className={`${styles.terracottaBtn} min-h-12 px-5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer`}
            >
              <Plus className="h-4 w-4" />
              <span>{isBn ? "চিঠি লিখুন" : "Write a Letter"}</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <p
          role="status"
          className="rounded-2xl bg-[#FFF1E6] px-4 py-3 text-sm font-bold text-[#191919]"
        >
          {feedback}
        </p>
      )}

      {/* Letter Composer */}
      {showComposer && (
        <div
          data-testid="letter-composer"
          className={`${PAPER_CLASS[paperStyle]} rounded-[26px] p-5 space-y-4`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className={`${styles.headingSerif} text-xl font-bold text-[#191919]`}>
              {isBn ? "নতুন চিঠি লিখুন" : "Compose a Family Letter"}
            </h3>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              aria-label="Close composer"
              className="min-h-10 min-w-10 rounded-full bg-white/80 flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {otherFamily.length === 0 ? (
            <p className="text-sm text-[#626262]">
              {isBn
                ? "চিঠি পাঠাতে আগে ফ্যামিলি পুলে যুক্ত হোন।"
                : "Connect to a family member in your Family Pool first."}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-bold text-[#626262]">
                  <span>{isBn ? "যাঁকে পাঠাচ্ছেন" : "To"}</span>
                  <select
                    value={recipientId || otherFamily[0]?.id}
                    onChange={(e) => setRecipientId(e.target.value)}
                    className="w-full min-h-11 rounded-xl bg-white border border-[#EFE3D6] px-3 text-sm font-bold text-[#191919]"
                  >
                    {otherFamily.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.relationshipLabel})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1 text-xs font-bold text-[#626262]">
                  <span>{isBn ? "কাগজের ধরন" : "Letter paper"}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(["ivory", "floral", "vintage", "sage"] as const).map(
                      (ps) => (
                        <button
                          key={ps}
                          type="button"
                          onClick={() => setPaperStyle(ps)}
                          className={`min-h-10 px-3 rounded-xl text-xs font-bold border capitalize cursor-pointer ${
                            paperStyle === ps
                              ? "bg-[#FF5900] text-white border-[#FF5900]"
                              : "bg-white text-[#191919] border-[#EFE3D6]"
                          }`}
                        >
                          {ps}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>

              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                data-testid="letter-title-input"
                placeholder={
                  isBn
                    ? "চিঠির শিরোনাম (যেমন: প্রিয় আম্মু, কেমন আছো?)"
                    : "Greeting title (e.g. Dear Ma, thinking of you)"
                }
                className="w-full min-h-12 rounded-xl bg-white/90 border border-[#EFE3D6] px-4 text-base font-semibold text-[#191919]"
              />

              <textarea
                rows={4}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                data-testid="letter-body-input"
                placeholder={
                  isBn
                    ? "আপনার মনের কথা লিখুন..."
                    : "Write your warm letter here..."
                }
                className="w-full rounded-2xl bg-white/90 border border-[#EFE3D6] p-4 text-base leading-relaxed text-[#191919]"
              />

              {/* Multimedia Attachments: Voice, Photo, Sketch */}
              <div className="flex flex-wrap gap-2">
                {recordingFor === "compose" ? (
                  <button
                    type="button"
                    onClick={stopVoiceCapture}
                    className="min-h-11 px-4 rounded-xl bg-[#A53520] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>{isBn ? "রেকর্ডিং থামান" : "Stop voice"}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startVoiceCapture("compose")}
                    className="min-h-11 px-3.5 rounded-xl bg-white border border-[#EFE3D6] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Mic className="h-4 w-4 text-[#FF5900]" />
                    <span>{isBn ? "ভয়েস যোগ করুন" : "Add voice"}</span>
                  </button>
                )}

                <label className="min-h-11 px-3.5 rounded-xl bg-white border border-[#EFE3D6] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer">
                  <ImageIcon className="h-4 w-4 text-[#FF5900]" />
                  <span>{isBn ? "ছবি যোগ করুন" : "Add photo"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => {
                        if (typeof r.result === "string") setPhotoDataUrl(r.result);
                      };
                      r.readAsDataURL(f);
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setShowSketchPad((v) => !v)}
                  className="min-h-11 px-3.5 rounded-xl bg-white border border-[#EFE3D6] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PenTool className="h-4 w-4 text-[#C84400]" />
                  <span>{isBn ? "হাতে আঁকুন" : "Add drawing"}</span>
                </button>
              </div>

              {showSketchPad && (
                <div className="space-y-2">
                  <canvas
                    ref={canvasRef}
                    width={360}
                    height={140}
                    onPointerDown={startCanvasStroke}
                    onPointerMove={moveCanvasStroke}
                    onPointerUp={endCanvasStroke}
                    onPointerLeave={endCanvasStroke}
                    className="w-full max-w-md h-36 rounded-xl bg-white border border-[#EFE3D6] touch-none cursor-crosshair"
                  />
                </div>
              )}

              {audioDataUrl && (
                <audio controls src={audioDataUrl} className="w-full h-10" />
              )}
              {photoDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoDataUrl}
                  alt="Letter attachment"
                  className="h-24 rounded-xl object-cover border border-[#EFE3D6]"
                />
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  data-testid="letter-send-btn"
                  disabled={busy}
                  onClick={() => void handleSubmitLetter(false)}
                  className={`${styles.forestBtn} min-h-12 px-6 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50`}
                >
                  <Send className="h-4 w-4" />
                  <span>{isBn ? "চিঠি পাঠান" : "Send Letter"}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSubmitLetter(true)}
                  className="min-h-12 px-4 rounded-xl bg-white border border-[#EFE3D6] text-sm font-bold text-[#626262] cursor-pointer"
                >
                  {isBn ? "খসড়া রাখুন" : "Save Draft"}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Opened Letter Full Paper View + Replies */}
      {openedLetter && (
        <article
          data-testid={`opened-letter-${openedLetter.id}`}
          className={`${PAPER_CLASS[openedLetter.paperStyle]} rounded-[26px] p-5 sm:p-7 space-y-5 shadow-md`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE3D6] pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#FF5900]">
                {isBn
                  ? `প্রেরক: ${openedLetter.senderName} (${openedLetter.senderRelationship})`
                  : `From ${openedLetter.senderName} (${openedLetter.senderRelationship})`}
              </p>
              <h3 className={`${styles.headingSerif} text-2xl font-bold text-[#191919] mt-1`}>
                {openedLetter.title ||
                  (isBn ? "ভালোবাসার চিঠি" : "A Letter From Home")}
              </h3>
              <p className="text-xs text-[#626262] mt-1">
                {openedLetter.createdAtUtc.slice(0, 10)} · {openedLetter.status}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {openedLetter.bodyText && (
                <button
                  type="button"
                  onClick={() =>
                    speakWarmFemaleVoice(
                      `${openedLetter.title}. ${openedLetter.bodyText}`,
                      { lang }
                    )
                  }
                  className="min-h-11 px-3.5 rounded-xl bg-white border border-[#EFE3D6] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="h-4 w-4 text-[#FF5900]" />
                  <span>{isBn ? "পড়ে শোনাও" : "Read aloud"}</span>
                </button>
              )}
              <button
                type="button"
                aria-label="Favorite letter"
                onClick={() =>
                  void onPatchLetter({
                    letterId: openedLetter.id,
                    isFavorite: !openedLetter.isFavorite,
                  })
                }
                className={`min-h-11 min-w-11 rounded-xl border flex items-center justify-center cursor-pointer ${
                  openedLetter.isFavorite
                    ? "bg-[#FFE7DC] border-[#FF5900] text-[#FF5900]"
                    : "bg-white border-[#EFE3D6] text-[#626262]"
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${openedLetter.isFavorite ? "fill-current" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={() => setOpenedLetterId(null)}
                className="min-h-11 px-3.5 rounded-xl bg-white border border-[#EFE3D6] text-xs font-bold text-[#191919] cursor-pointer"
              >
                {isBn ? "বন্ধ করুন" : "Close"}
              </button>
            </div>
          </div>

          {openedLetter.bodyText && (
            <p className="text-lg sm:text-xl leading-relaxed text-[#191919] whitespace-pre-wrap">
              {openedLetter.bodyText}
            </p>
          )}

          {openedLetter.photoDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={openedLetter.photoDataUrl}
              alt="Letter photograph"
              className="w-full max-h-[360px] object-contain rounded-2xl border border-[#EFE3D6] bg-white"
            />
          )}

          {openedLetter.drawingDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={openedLetter.drawingDataUrl}
              alt="Hand-drawn sketch"
              className="max-w-sm rounded-2xl border border-[#EFE3D6] bg-white p-2"
            />
          )}

          {openedLetter.audioDataUrl && (
            <div className="space-y-1">
              <p className="text-xs font-bold text-[#626262]">
                {isBn ? "সংযুক্ত ভয়েস বার্তা:" : "Attached voice message:"}
              </p>
              <audio controls src={openedLetter.audioDataUrl} className="w-full" />
            </div>
          )}

          {openedLetter.videoDataUrl && (
            <video
              controls
              src={openedLetter.videoDataUrl}
              className="w-full max-h-80 rounded-2xl border border-[#EFE3D6]"
            />
          )}

          {/* Replies Thread */}
          {openedLetter.replies.length > 0 && (
            <div className="space-y-2.5 pt-3 border-t border-[#EFE3D6]">
              <p className="text-sm font-bold text-[#FF5900]">
                {isBn ? "উত্তরসমূহ" : "Replies"}
              </p>
              {openedLetter.replies.map((rep) => (
                <div
                  key={rep.id}
                  data-testid={`letter-reply-${rep.id}`}
                  className="rounded-2xl bg-white/90 border border-[#EFE3D6] p-3.5 space-y-2"
                >
                  <p className="text-xs font-bold text-[#FF5900]">
                    {rep.authorName}
                  </p>
                  {rep.bodyText && (
                    <p className="text-base text-[#191919]">{rep.bodyText}</p>
                  )}
                  {rep.audioDataUrl && (
                    <audio controls src={rep.audioDataUrl} className="w-full h-10" />
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Reply Form (Voice or Text) */}
          <form
            onSubmit={(e) => void handleSendReply(e)}
            className="pt-3 border-t border-[#EFE3D6] space-y-2.5"
          >
            <p className="text-sm font-bold text-[#191919]">
              {isBn ? "উত্তর পাঠান (লিখে বা কণ্ঠে)" : "Send a reply (voice or text)"}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                data-testid="letter-reply-input"
                placeholder={
                  isBn ? "একটি ছোট্ট উত্তর লিখুন..." : "Write a warm reply..."
                }
                className="flex-1 min-h-12 rounded-xl bg-white border border-[#EFE3D6] px-4 text-base"
              />
              {recordingFor === "reply" ? (
                <button
                  type="button"
                  onClick={stopVoiceCapture}
                  className="min-h-12 px-4 rounded-xl bg-[#A53520] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Square className="h-4 w-4 fill-current" />
                  <span>{isBn ? "থামান" : "Stop"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startVoiceCapture("reply")}
                  className="min-h-12 px-4 rounded-xl bg-white border border-[#EFE3D6] text-sm font-bold text-[#191919] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Mic className="h-4 w-4 text-[#FF5900]" />
                  <span>{isBn ? "কণ্ঠের উত্তর" : "Voice reply"}</span>
                </button>
              )}
              <button
                type="submit"
                data-testid="letter-reply-send-btn"
                disabled={busy || (!replyText.trim() && !replyAudioUrl)}
                className={`${styles.forestBtn} min-h-12 px-5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50`}
              >
                {isBn ? "উত্তর পাঠান" : "Send Reply"}
              </button>
            </div>
            {replyAudioUrl && (
              <audio controls src={replyAudioUrl} className="w-full h-10" />
            )}
          </form>
        </article>
      )}

      {/* Letter Envelope List */}
      {visibleLetters.length === 0 ? (
        <div className="rounded-[24px] bg-white border border-[#EFE3D6] p-8 text-center space-y-2">
          <Mail className="h-10 w-10 text-[#FF5900] mx-auto" />
          <p className={`${styles.headingSerif} text-xl font-bold text-[#191919]`}>
            {isBn ? "নতুন কোনো চিঠি আসেনি।" : "No letters here right now."}
          </p>
          <p className="text-base text-[#626262]">
            {isBn
              ? "পরিবারের কেউ চিঠি পাঠালে বারান্দার ডাকবাক্সে খাম দেখতে পাবেন।"
              : "When family sends a letter or voice note, an envelope appears on your veranda."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {visibleLetters.map((letter) => {
            const isUnread =
              letter.recipientId === hub.viewerId && letter.status !== "read";
            return (
              <button
                key={letter.id}
                type="button"
                data-testid={`letter-envelope-${letter.id}`}
                onClick={() => handleOpenLetter(letter)}
                className={`rounded-[22px] p-4 sm:p-5 text-left border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  isUnread
                    ? "bg-[#FFF3E8] border-[#FFBB82] shadow-sm"
                    : "bg-white border-[#EFE3D6] hover:border-[#FF5900]"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      isUnread
                        ? "bg-[#FF5900] text-white"
                        : "bg-[#FFF1E6] text-[#FF5900]"
                    }`}
                  >
                    {isUnread ? (
                      <Mail className={`h-6 w-6 ${styles.envelopeAnim}`} />
                    ) : (
                      <MailOpen className="h-6 w-6" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#FF5900]">
                      {letter.senderId === hub.viewerId
                        ? isBn
                          ? `প্রাপক: ${letter.recipientName}`
                          : `To: ${letter.recipientName}`
                        : letter.senderName}
                    </p>
                    <p className="font-bold text-lg text-[#191919] truncate">
                      {letter.title ||
                        (isBn ? "আপনার জন্য একটি চিঠি" : "A Letter From Home")}
                    </p>
                    <p className="text-sm text-[#626262] line-clamp-2 mt-0.5">
                      {letter.bodyText ||
                        (letter.audioDataUrl
                          ? isBn
                            ? "ভয়েস বার্তা সংযুক্ত"
                            : "Voice message attached"
                          : "")}
                    </p>
                  </div>
                </div>
                {isUnread && (
                  <span className="rounded-full bg-[#FF5900] text-white text-[11px] font-extrabold px-2.5 py-1 shrink-0">
                    {isBn ? "নতুন" : "NEW"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
