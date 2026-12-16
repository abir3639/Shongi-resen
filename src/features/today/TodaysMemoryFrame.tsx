"use client";

import React, { useRef, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Expand,
  Heart,
  ImagePlus,
  MessageCircle,
  Mic,
  Send,
  Sparkles,
  Square,
  Star,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type {
  AppLanguage,
  FamilyCircleMember,
  FamilyMemory,
  MemoryAudienceScope,
} from "@/lib/domain/types";
import { compressImageFileToDataUrl, formatRelativeTime } from "./media-utils";
import styles from "./TodayExperience.module.css";
import { useInViewActive } from "./useTodayHub";

interface TodaysMemoryFrameProps {
  currentUserId: string;
  lang: AppLanguage;
  nowMs: number;
  memories: FamilyMemory[];
  familyCircle: FamilyCircleMember[];
  onUploadMemory: (input: {
    imageDataUrl: string;
    caption?: string;
    voiceCaptionUrl?: string | null;
    capturedDate?: string;
    audienceScope?: MemoryAudienceScope;
    audienceUserIds?: string[];
  }) => Promise<unknown>;
  onPatchMemory: (
    memoryId: string,
    patch: { toggleReaction?: boolean; isFavorite?: boolean; commentBody?: string }
  ) => Promise<void>;
  onDeleteMemory: (memoryId: string) => Promise<void>;
}

export function TodaysMemoryFrame({
  currentUserId,
  lang,
  nowMs,
  memories,
  familyCircle,
  onUploadMemory,
  onPatchMemory,
  onDeleteMemory,
}: TodaysMemoryFrameProps) {
  const isBn = lang === "bn";
  const { ref, inView } = useInViewActive();
  const [activeIndex, setActiveIndex] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState("");

  // Upload state
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [capturedDate, setCapturedDate] = useState("");
  const [audienceScope, setAudienceScope] =
    useState<MemoryAudienceScope>("family");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [voiceCaptionUrl, setVoiceCaptionUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const safeIndex =
    memories.length > 0 ? activeIndex % memories.length : 0;
  const activeMemory = memories[safeIndex] ?? null;

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setImageDataUrl(compressed);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : isBn
            ? "ছবিটি পড়া যায়নি। অনুগ্রহ করে JPEG, PNG বা WebP বাছুন।"
            : "Could not read image. Please choose a JPEG, PNG, or WebP photo."
      );
    }
  }

  async function toggleVoiceCaption() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setVoiceCaptionUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!imageDataUrl || uploading) return;
    setUploading(true);
    setUploadError(null);
    try {
      await onUploadMemory({
        imageDataUrl,
        caption: caption.trim(),
        voiceCaptionUrl,
        capturedDate: capturedDate || undefined,
        audienceScope,
        audienceUserIds:
          audienceScope === "selected" ? selectedUserIds : [],
      });
      setImageDataUrl(null);
      setCaption("");
      setVoiceCaptionUrl(null);
      setAudienceScope("family");
      setSelectedUserIds([]);
      setUploadOpen(false);
      setActiveIndex(0);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : isBn
            ? "ছবি আপলোড করা যায়নি।"
            : "Could not share photo. Please retry."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeMemory || !commentText.trim()) return;
    await onPatchMemory(activeMemory.id, { commentBody: commentText.trim() });
    setCommentText("");
  }

  function toggleAudienceUser(userId: string) {
    setSelectedUserIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  }

  return (
    <section
      ref={ref}
      aria-labelledby="todays-memory-heading"
      data-testid="todays-memory-section"
      className={`${styles.memoryFrameOuter} ${styles.enterUp} ${styles.stagger5} ${
        !inView ? styles.paused : ""
      } p-4 sm:p-5 space-y-3.5`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#C84400]">
            <Camera className="h-3.5 w-3.5 text-[#FF5900]" />
            <span>{isBn ? "স্মৃতির পাতায়" : "Today's Memory"}</span>
          </p>
          <h2
            id="todays-memory-heading"
            className="text-xl font-semibold tracking-tight text-[#191919] mt-0.5"
          >
            {isBn ? "হাসি ফোটানো একটি স্মৃতি" : "A memory worth smiling about."}
          </h2>
        </div>

        <button
          type="button"
          data-testid="share-memory-open-btn"
          onClick={() => {
            if (!capturedDate && nowMs > 0) {
              setCapturedDate(new Date(nowMs).toISOString().slice(0, 10));
            }
            setUploadOpen(true);
          }}
          className="min-h-10 px-3.5 rounded-full bg-[#FFF3E8] hover:bg-[#FFE5CE] border border-[#F3D3B8] text-xs font-bold text-[#C84400] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          <span>{isBn ? "ছবি যোগ করুন" : "Share photo"}</span>
        </button>
      </div>

      {!activeMemory ? (
        /* Warm Empty State */
        <div
          data-testid="memory-empty-state"
          className={`${styles.memoryStackBack} p-5 text-center space-y-3`}
        >
          <div className="mx-auto h-14 w-14 rounded-2xl bg-white border border-[#F3D8C0] shadow-xs flex items-center justify-center">
            <Camera className="h-7 w-7 text-[#FF5900]" />
          </div>
          <div className="space-y-1">
            <p className="text-base sm:text-lg font-semibold text-[#191919]">
              {isBn
                ? "আপনার প্রথম পারিবারিক স্মৃতি তৈরি করুন।"
                : "Create your first family memory."}
            </p>
            <p className="text-xs sm:text-sm text-[#666666]">
              {isBn
                ? "প্রিয় ছবি আর ছোট্ট কথা পরিবারের সবার জন্য সংরক্ষণ করুন।"
                : "Upload a cherished family photo with a caption or voice note."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!capturedDate && nowMs > 0) {
                setCapturedDate(new Date(nowMs).toISOString().slice(0, 10));
              }
              setUploadOpen(true);
            }}
            className="kivo-primary-cta min-h-11 px-5 rounded-[14px] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <ImagePlus className="h-4 w-4" />
            <span>{isBn ? "ছবি শেয়ার করুন" : "Share a photo"}</span>
          </button>
        </div>
      ) : (
        /* Stacked Digital Photo Frame */
        <div className="space-y-3">
          <div className="relative">
            {/* Subtle stacked card edge underneath */}
            {memories.length > 1 && (
              <div
                aria-hidden="true"
                className="absolute inset-x-3 -bottom-1.5 h-6 rounded-b-[20px] bg-[#FFEBD9] border border-[#F1D5BD]"
              />
            )}

            <div className="relative rounded-[20px] overflow-hidden border border-[#F0DCC9] bg-[#1D1B1A] aspect-[4/3]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeMemory.imageDataUrl}
                alt={
                  activeMemory.caption ||
                  `${activeMemory.uploaderName} family memory`
                }
                className={`w-full h-full object-cover ${styles.memoryPhotoDrift}`}
              />

              {/* Top overlays: On This Day + Date badge + Expand */}
              <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeMemory.isOnThisDay && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FF5900] text-white px-2.5 py-1 text-[11px] font-bold shadow-sm">
                      <Sparkles className="h-3 w-3" />
                      <span>{isBn ? "এই দিনে" : "On This Day"}</span>
                    </span>
                  )}
                  <span className="rounded-full bg-black/55 backdrop-blur-xs text-white px-2.5 py-1 text-[11px] font-semibold">
                    {activeMemory.capturedDate ||
                      formatRelativeTime(activeMemory.createdAtUtc, lang, nowMs)}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label={isBn ? "বড় করে দেখুন" : "View full screen"}
                  onClick={() => setViewerOpen(true)}
                  className="h-9 w-9 rounded-full bg-black/55 text-white hover:bg-black/75 flex items-center justify-center cursor-pointer"
                >
                  <Expand className="h-4 w-4" />
                </button>
              </div>

              {/* Manual carousel navigation (never forces aggressive rotation) */}
              {memories.length > 1 && (
                <div className="absolute inset-y-0 inset-x-2 flex items-center justify-between pointer-events-none">
                  <button
                    type="button"
                    aria-label={isBn ? "আগের ছবি" : "Previous memory"}
                    onClick={() =>
                      setActiveIndex(
                        (prev) => (prev - 1 + memories.length) % memories.length
                      )
                    }
                    className="pointer-events-auto h-9 w-9 rounded-full bg-white/90 text-[#191919] shadow flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={isBn ? "পরের ছবি" : "Next memory"}
                    onClick={() =>
                      setActiveIndex((prev) => (prev + 1) % memories.length)
                    }
                    className="pointer-events-auto h-9 w-9 rounded-full bg-white/90 text-[#191919] shadow flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Bottom caption ribbon */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/40 to-transparent p-3.5 text-white">
                {activeMemory.caption && (
                  <p className="text-sm sm:text-base font-semibold leading-snug line-clamp-2">
                    {activeMemory.caption}
                  </p>
                )}
                <p className="text-[11px] text-white/85 mt-0.5">
                  {isBn
                    ? `শেয়ার করেছেন ${activeMemory.uploaderName}`
                    : `Shared by ${activeMemory.uploaderName}`}
                  {activeMemory.audienceScope === "private"
                    ? isBn
                      ? " · শুধু আপনার জন্য"
                      : " · Private"
                    : ""}
                </p>
              </div>
            </div>
          </div>

          {activeMemory.voiceCaptionUrl && (
            <audio
              controls
              src={activeMemory.voiceCaptionUrl}
              className="w-full h-9"
              aria-label={isBn ? "ভয়েস ক্যাপশন" : "Voice caption"}
            />
          )}

          {/* Reactions, Favorite, Comments & Delete own */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(() => {
                const myReacted = activeMemory.reactions.some(
                  (r) => r.userId === currentUserId
                );
                return (
                  <button
                    type="button"
                    data-testid="memory-react-btn"
                    onClick={() =>
                      void onPatchMemory(activeMemory.id, {
                        toggleReaction: true,
                      })
                    }
                    className={`min-h-10 px-3 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      myReacted
                        ? "bg-[#FFF1E6] border-[#FF8A42] text-[#C84400]"
                        : "bg-white border-[#EAEAEA] text-[#191919]"
                    }`}
                  >
                    <Heart
                      className={`h-3.5 w-3.5 ${
                        myReacted
                          ? "fill-[#FF5900] text-[#FF5900]"
                          : "text-[#FF5900]"
                      }`}
                    />
                    <span>{activeMemory.reactions.length}</span>
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() => setCommentsOpen((v) => !v)}
                className="min-h-10 px-3 rounded-full bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5 text-[#666666]" />
                <span>{activeMemory.comments.length}</span>
              </button>

              <button
                type="button"
                aria-label={isBn ? "প্রিয় চিহ্ন দিন" : "Favorite memory"}
                onClick={() =>
                  void onPatchMemory(activeMemory.id, {
                    isFavorite: !activeMemory.isFavorite,
                  })
                }
                className={`min-h-10 w-10 rounded-full border flex items-center justify-center cursor-pointer ${
                  activeMemory.isFavorite
                    ? "bg-[#FFF8E1] border-[#F6C453] text-[#C98A00]"
                    : "bg-white border-[#EAEAEA] text-[#666666]"
                }`}
              >
                <Star
                  className={`h-4 w-4 ${
                    activeMemory.isFavorite ? "fill-[#F6C453]" : ""
                  }`}
                />
              </button>
            </div>

            {activeMemory.uploaderId === currentUserId && (
              <button
                type="button"
                aria-label={isBn ? "ছবি মুছুন" : "Remove memory"}
                onClick={() => void onDeleteMemory(activeMemory.id)}
                className="min-h-10 px-3 rounded-full bg-white border border-[#EAEAEA] text-xs font-semibold text-[#666666] hover:text-[#C62828] inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isBn ? "মুছুন" : "Delete"}</span>
              </button>
            )}
          </div>

          {commentsOpen && (
            <div className="rounded-[18px] bg-[#FAFAFA] border border-[#EAEAEA] p-3 space-y-2.5">
              {activeMemory.comments.length > 0 && (
                <ul className="space-y-1.5 max-h-[140px] overflow-y-auto text-xs sm:text-sm">
                  {activeMemory.comments.map((c) => (
                    <li key={c.id} className="text-[#191919]">
                      <span className="font-bold">{c.authorName}: </span>
                      <span className="text-[#444444]">{c.body}</span>
                    </li>
                  ))}
                </ul>
              )}
              <form
                onSubmit={(e) => void handleSubmitComment(e)}
                className="flex gap-2"
              >
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  maxLength={240}
                  placeholder={
                    isBn ? "একটি মন্তব্য লিখুন..." : "Write a warm comment..."
                  }
                  className="flex-1 min-h-10 rounded-[12px] bg-white border border-[#EAEAEA] px-3 text-xs sm:text-sm text-[#191919]"
                />
                <button
                  type="submit"
                  className="kivo-primary-cta min-h-10 px-3 rounded-[12px] inline-flex items-center justify-center cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Share a Memory Upload Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title={isBn ? "পারিবারিক স্মৃতি শেয়ার করুন" : "Share a Family Memory"}
      >
        <form onSubmit={(e) => void handleUploadSubmit(e)} className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            data-testid="memory-file-input"
            onChange={(e) => void handleFileSelect(e)}
            className="hidden"
          />

          {imageDataUrl ? (
            <div className="relative rounded-[18px] overflow-hidden border border-[#EAEAEA] aspect-[4/3] bg-[#F5F5F5]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageDataUrl}
                alt="Selected preview"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-3 right-3 min-h-9 px-3 rounded-full bg-white/95 text-xs font-bold text-[#191919] shadow cursor-pointer"
              >
                {isBn ? "ছবি বদলান" : "Change photo"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[140px] rounded-[20px] border-2 border-dashed border-[#F0CBB0] bg-[#FFF8F2] hover:bg-[#FFF2E5] flex flex-col items-center justify-center gap-2 text-center p-4 cursor-pointer"
            >
              <ImagePlus className="h-8 w-8 text-[#FF5900]" />
              <span className="text-sm font-bold text-[#191919]">
                {isBn
                  ? "গ্যালারি বা ক্যামেরা থেকে ছবি বাছুন"
                  : "Choose a photo from device"}
              </span>
              <span className="text-xs text-[#666666]">
                JPEG, PNG, WebP · {isBn ? "স্বয়ংক্রিয়ভাবে হালকা করা হবে" : "Optimized automatically"}
              </span>
            </button>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#191919]">
              {isBn ? "ছবির গল্প / ক্যাপশন" : "Caption"}
            </label>
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={240}
              data-testid="memory-caption-input"
              placeholder={
                isBn
                  ? "যেমন: ঈদের সকালে সবাই মিলে..."
                  : "e.g., Sunday tea on the veranda..."
              }
              className="w-full min-h-11 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#191919]">
                {isBn ? "ছবির তারিখ" : "Memory date"}
              </label>
              <input
                type="date"
                value={capturedDate}
                onChange={(e) => setCapturedDate(e.target.value)}
                className="w-full min-h-11 rounded-[14px] bg-[#F7F7F7] border border-[#EAEAEA] px-3 text-sm text-[#191919]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#191919]">
                {isBn ? "ভয়েস ক্যাপশন (ঐচ্ছিক)" : "Voice caption (optional)"}
              </label>
              <button
                type="button"
                onClick={() => void toggleVoiceCaption()}
                className={`w-full min-h-11 px-3.5 rounded-[14px] border text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                  recording
                    ? "bg-[#C62828] border-[#C62828] text-white"
                    : "bg-[#F7F7F7] border-[#EAEAEA] text-[#191919]"
                }`}
              >
                {recording ? (
                  <>
                    <Square className="h-4 w-4" />
                    <span>{isBn ? "থামান" : "Stop"}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4 text-[#FF5900]" />
                    <span>
                      {voiceCaptionUrl
                        ? isBn
                          ? "আবার রেকর্ড করুন"
                          : "Re-record"
                        : isBn
                          ? "কথা যোগ করুন"
                          : "Add voice"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Privacy / Audience Control */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#191919]">
              {isBn ? "কে এই ছবি দেখতে পাবেন?" : "Who can see this memory?"}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "family", en: "Family Pool", bn: "পরিবার" },
                  { id: "selected", en: "Selected", bn: "নির্বাচিত" },
                  { id: "private", en: "Only me", bn: "শুধু আমি" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAudienceScope(opt.id)}
                  className={`min-h-10 rounded-[12px] border text-xs font-bold cursor-pointer ${
                    audienceScope === opt.id
                      ? "bg-[#FFF3E8] border-[#FF8A42] text-[#C84400]"
                      : "bg-white border-[#EAEAEA] text-[#555555]"
                  }`}
                >
                  {isBn ? opt.bn : opt.en}
                </button>
              ))}
            </div>

            {audienceScope === "selected" && familyCircle.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {familyCircle.map((m) => (
                  <label
                    key={m.userId}
                    className="flex items-center justify-between gap-2 rounded-[12px] bg-[#FAFAFA] border border-[#EAEAEA] px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <span>{m.displayName}</span>
                    <input
                      type="checkbox"
                      checked={selectedUserIds.includes(m.userId)}
                      onChange={() => toggleAudienceUser(m.userId)}
                      className="h-4 w-4 accent-[#FF5900]"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {uploadError && (
            <p role="alert" className="text-xs font-bold text-[#C62828]">
              {uploadError}
            </p>
          )}

          <button
            type="submit"
            data-testid="memory-submit-btn"
            disabled={!imageDataUrl || uploading}
            className="kivo-primary-cta w-full min-h-12 rounded-[14px] font-bold text-sm cursor-pointer disabled:opacity-50"
          >
            {uploading
              ? isBn
                ? "সংরক্ষণ হচ্ছে..."
                : "Saving memory..."
              : isBn
                ? "স্মৃতি সংরক্ষণ করুন"
                : "Save memory"}
          </button>
        </form>
      </Modal>

      {/* Full-Screen Photo Lightbox */}
      <Modal
        open={viewerOpen && activeMemory !== null}
        onClose={() => setViewerOpen(false)}
        title={activeMemory?.uploaderName ?? ""}
      >
        {activeMemory && (
          <div className="space-y-3">
            <div className="rounded-[18px] overflow-hidden bg-[#191919]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeMemory.imageDataUrl}
                alt={activeMemory.caption || "Family memory"}
                className="w-full max-h-[60vh] object-contain"
              />
            </div>
            {activeMemory.caption && (
              <p className="text-base font-semibold text-[#191919]">
                {activeMemory.caption}
              </p>
            )}
            <p className="text-xs text-[#666666]">
              {activeMemory.capturedDate} ·{" "}
              {isBn
                ? `শেয়ার করেছেন ${activeMemory.uploaderName}`
                : `Shared by ${activeMemory.uploaderName}`}
            </p>
          </div>
        )}
      </Modal>
    </section>
  );
}
