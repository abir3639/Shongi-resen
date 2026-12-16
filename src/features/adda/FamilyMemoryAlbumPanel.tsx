"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Image as ImageIcon,
  Lock,
  MapPin,
  Mic,
  Plus,
  RotateCcw,
  Share2,
  Square,
  Trash2,
  Users,
  Volume2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type { AddaHubPayload } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";

export function FamilyMemoryAlbumPanel({
  hub,
  lang,
  onCreateAlbum,
  onUploadPhoto,
  onSaveVoiceStory,
  onDeleteVoiceStory,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  onCreateAlbum: (input: { title: string; description?: string }) => Promise<void>;
  onUploadPhoto: (input: {
    imageDataUrl: string;
    caption?: string;
    capturedDate?: string;
    locationLabel?: string;
    peopleLabels?: string[];
    voiceCaptionUrl?: string | null;
    albumId?: string | null;
    audienceScope?: "family" | "selected" | "private";
  }) => Promise<void>;
  onSaveVoiceStory: (input: {
    memoryId: string;
    audioDataUrl: string;
    durationSeconds?: number;
    transcriptNote?: string;
    sharedWithFamily?: boolean;
  }) => Promise<void>;
  onDeleteVoiceStory: (storyId: string) => Promise<void>;
}) {
  const isBn = lang === "bn";
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoom, setZoom] = useState(1);

  // Story recording states
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [draftAudioUrl, setDraftAudioUrl] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [savingStory, setSavingStory] = useState(false);
  const [storyMsg, setStoryMsg] = useState<string | null>(null);

  // Add photo / album forms
  const [showUpload, setShowUpload] = useState(false);
  const [showNewAlbum, setShowNewAlbum] = useState(false);
  const [albumTitle, setAlbumTitle] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState("");
  const [photoLocation, setPhotoLocation] = useState("");
  const [photoPeople, setPhotoPeople] = useState("");
  const [photoDate, setPhotoDate] = useState(hub.localDate);
  const [photoAlbumId, setPhotoAlbumId] = useState("");
  const [photoScope, setPhotoScope] = useState<"family" | "private">("family");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.stop();
      }
      if (timerRef.current) clearInterval(timerRef.current);
      stopBanglaSpeech();
    };
  }, []);

  const filteredPhotos =
    selectedAlbumId === "all"
      ? hub.photos
      : hub.photos.filter((p) => p.albumId === selectedAlbumId);

  const safeIdx =
    filteredPhotos.length > 0
      ? Math.min(activeIndex, filteredPhotos.length - 1)
      : 0;
  const activePhoto = filteredPhotos[safeIdx] ?? null;

  async function startStoryRecording() {
    setErrMsg(null);
    setStoryMsg(null);
    setDraftAudioUrl(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrMsg(
        isBn
          ? "এই ব্রাউজারে মাইক্রোফোন রেকর্ডিং সমর্থিত নয়।"
          : "Microphone recording is unavailable in this browser."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      setRecordSecs(0);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setDraftAudioUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      timerRef.current = setInterval(() => {
        setRecordSecs((s) => s + 1);
      }, 1000);
    } catch {
      setErrMsg(
        isBn
          ? "মাইক্রোফোনের অনুমতি মেলেনি। অনুগ্রহ করে ব্রাউজার সেটিংস দেখুন।"
          : "Microphone permission was denied."
      );
    }
  }

  function stopStoryRecording() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }
    setRecording(false);
  }

  async function commitStory(sharedWithFamily: boolean) {
    if (!activePhoto || !draftAudioUrl || savingStory) return;
    setSavingStory(true);
    setErrMsg(null);
    try {
      await onSaveVoiceStory({
        memoryId: activePhoto.id,
        audioDataUrl: draftAudioUrl,
        durationSeconds: recordSecs,
        transcriptNote: draftNote,
        sharedWithFamily,
      });
      setDraftAudioUrl(null);
      setDraftNote("");
      setStoryMsg(
        sharedWithFamily
          ? isBn
            ? "আপনার গল্প পরিবারের সাথে শেয়ার করা হয়েছে!"
            : "Your voice story was shared with your family!"
          : isBn
            ? "গল্পটি শুধু আপনার কাছে ব্যক্তিগতভাবে সংরক্ষিত হয়েছে।"
            : "Your voice story is saved privately just for you."
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not save story.");
    } finally {
      setSavingStory(false);
    }
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrMsg(isBn ? "শুধুমাত্র ছবির ফাইল বেছে নিন।" : "Please pick an image file.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPhotoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitPhoto(e: React.FormEvent) {
    e.preventDefault();
    if (!photoDataUrl || busy) return;
    setBusy(true);
    setErrMsg(null);
    try {
      await onUploadPhoto({
        imageDataUrl: photoDataUrl,
        caption: photoCaption,
        capturedDate: photoDate,
        locationLabel: photoLocation,
        peopleLabels: photoPeople
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        albumId: photoAlbumId || null,
        audienceScope: photoScope,
      });
      setPhotoDataUrl(null);
      setPhotoCaption("");
      setPhotoLocation("");
      setPhotoPeople("");
      setShowUpload(false);
      setActiveIndex(0);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not upload photo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitAlbum(e: React.FormEvent) {
    e.preventDefault();
    if (!albumTitle.trim() || busy) return;
    setBusy(true);
    try {
      await onCreateAlbum({ title: albumTitle.trim() });
      setAlbumTitle("");
      setShowNewAlbum(false);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not create album.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      data-testid="family-memory-album-panel"
      className={`${styles.paperSurface} rounded-[28px] p-5 sm:p-7 space-y-6`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs sm:text-sm font-bold text-[#C65D36]">
            {isBn ? "স্মৃতির অ্যালবাম" : "Family Memory Lane"}
          </p>
          <h2 className={`${styles.headingSerif} text-2xl sm:text-3xl font-bold text-[#243B30]`}>
            {isBn ? "পরিবারের ছবি ও কণ্ঠের গল্প" : "Family Photographs & Voice Stories"}
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {hub.poolId && (
            <button
              type="button"
              onClick={() => setShowNewAlbum((v) => !v)}
              className="min-h-12 px-4 rounded-2xl bg-white border border-[#E2D5BE] text-sm font-bold text-[#243B30] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="h-4 w-4 text-[#285943]" />
              <span>{isBn ? "নতুন অ্যালবাম" : "New Album"}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="album-upload-photo-toggle"
            onClick={() => setShowUpload((v) => !v)}
            className={`${styles.forestBtn} min-h-12 px-4 rounded-2xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer`}
          >
            <Plus className="h-4 w-4" />
            <span>{isBn ? "ছবি যোগ করুন" : "Add Photo"}</span>
          </button>
        </div>
      </div>

      {/* Album Pills */}
      {hub.albums.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedAlbumId("all");
              setActiveIndex(0);
            }}
            className={`min-h-10 px-4 rounded-full text-sm font-bold cursor-pointer border ${
              selectedAlbumId === "all"
                ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                : "bg-white text-[#243B30] border-[#E2D5BE]"
            }`}
          >
            {isBn ? `সব ছবি (${hub.photos.length})` : `All Photos (${hub.photos.length})`}
          </button>
          {hub.albums.map((alb) => (
            <button
              key={alb.id}
              type="button"
              onClick={() => {
                setSelectedAlbumId(alb.id);
                setActiveIndex(0);
              }}
              className={`min-h-10 px-4 rounded-full text-sm font-bold cursor-pointer border ${
                selectedAlbumId === alb.id
                  ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                  : "bg-white text-[#243B30] border-[#E2D5BE]"
              }`}
            >
              {alb.title} ({alb.photoCount})
            </button>
          ))}
        </div>
      )}

      {/* Create Album Inline Form */}
      {showNewAlbum && (
        <form
          onSubmit={(e) => void handleSubmitAlbum(e)}
          className="rounded-[20px] bg-white border border-[#E2D5BE] p-4 flex flex-wrap gap-2.5"
        >
          <input
            value={albumTitle}
            onChange={(e) => setAlbumTitle(e.target.value)}
            required
            placeholder={
              isBn ? "অ্যালবামের নাম (যেমন: ঈদ ২০২৬)" : "Album title (e.g. Eid 2026)"
            }
            className="flex-1 min-h-12 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-4 text-base"
          />
          <button
            type="submit"
            disabled={busy}
            className={`${styles.forestBtn} min-h-12 px-5 rounded-xl font-bold text-sm cursor-pointer`}
          >
            {isBn ? "তৈরি করুন" : "Create"}
          </button>
        </form>
      )}

      {/* Upload Photo Form */}
      {showUpload && (
        <form
          onSubmit={(e) => void handleSubmitPhoto(e)}
          className="rounded-[22px] bg-white border border-[#E2D5BE] p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-12 px-4 rounded-2xl bg-[#FFF3DF] border border-[#E9B65B] text-sm font-bold text-[#73533E] inline-flex items-center gap-2 cursor-pointer"
            >
              <ImageIcon className="h-4 w-4" />
              <span>{isBn ? "ছবি বেছে নিন" : "Choose photograph"}</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              data-testid="album-photo-file-input"
              onChange={handleFilePick}
              className="hidden"
            />
            {photoDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoDataUrl}
                alt="Preview"
                className="h-16 w-16 rounded-xl object-cover border border-[#E2D5BE]"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={photoCaption}
              onChange={(e) => setPhotoCaption(e.target.value)}
              placeholder={
                isBn
                  ? "ছবির বিবরণ (যেমন: গ্রামের বাড়ির বারান্দায় বিকেল)"
                  : "Caption (e.g. Afternoon tea on the veranda)"
              }
              className="min-h-12 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-3.5 text-base"
            />
            <input
              value={photoLocation}
              onChange={(e) => setPhotoLocation(e.target.value)}
              placeholder={isBn ? "স্থান (ঐচ্ছিক)" : "Location (optional)"}
              className="min-h-12 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-3.5 text-base"
            />
            <input
              value={photoPeople}
              onChange={(e) => setPhotoPeople(e.target.value)}
              placeholder={
                isBn
                  ? "ছবিতে কারা আছেন (কমা দিয়ে লিখুন)"
                  : "People in photo (comma-separated, manual)"
              }
              className="min-h-12 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-3.5 text-base"
            />
            <input
              type="date"
              value={photoDate}
              onChange={(e) => setPhotoDate(e.target.value)}
              className="min-h-12 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-3.5 text-base"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {hub.albums.length > 0 && (
                <select
                  value={photoAlbumId}
                  onChange={(e) => setPhotoAlbumId(e.target.value)}
                  className="min-h-11 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-3 text-sm font-semibold"
                >
                  <option value="">{isBn ? "কোনো অ্যালবাম নয়" : "No album"}</option>
                  {hub.albums.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={photoScope}
                onChange={(e) =>
                  setPhotoScope(e.target.value as "family" | "private")
                }
                className="min-h-11 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-3 text-sm font-semibold"
              >
                <option value="family">
                  {isBn ? "পরিবারের সবার সাথে শেয়ার" : "Share with family"}
                </option>
                <option value="private">
                  {isBn ? "শুধু আমার কাছে রাখুন" : "Private only"}
                </option>
              </select>
            </div>
            <button
              type="submit"
              disabled={!photoDataUrl || busy}
              data-testid="album-photo-submit-btn"
              className={`${styles.forestBtn} min-h-12 px-6 rounded-xl font-bold text-sm cursor-pointer disabled:opacity-50`}
            >
              {isBn ? "অ্যালবামে সংরক্ষণ" : "Save to album"}
            </button>
          </div>
        </form>
      )}

      {errMsg && (
        <p role="alert" className="rounded-2xl bg-[#FFF0EC] border border-[#E8B5A7] px-4 py-3 text-sm font-bold text-[#8A2D19]">
          {errMsg}
        </p>
      )}
      {storyMsg && (
        <p role="status" className="rounded-2xl bg-[#DCE9D8] px-4 py-3 text-sm font-bold text-[#243B30]">
          {storyMsg}
        </p>
      )}

      {/* Empty State */}
      {!activePhoto ? (
        <div className="rounded-[24px] bg-white border border-[#E7DCC8] p-8 text-center space-y-3">
          <ImageIcon className="h-10 w-10 text-[#C65D36] mx-auto" />
          <p className={`${styles.headingSerif} text-xl font-bold text-[#243B30]`}>
            {isBn
              ? "এখনো কোনো ছবি যোগ করা হয়নি।"
              : "No family photographs added yet."}
          </p>
          <p className="text-base text-[#536451]">
            {isBn
              ? "পরিবারের কেউ ছবি পাঠালে এখানে দেখতে পাবেন এবং আপনার কণ্ঠে স্মৃতির গল্প রেকর্ড করতে পারবেন।"
              : "When family shares photographs—or when you add one—you can view them large and record your voice stories here."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Large Digital Photo Frame + Zoom + Prev/Next */}
          <div className="lg:col-span-7 space-y-3">
            <div className="rounded-[24px] bg-[#1E2B24] border-4 border-[#E7DCC8] overflow-hidden shadow-md">
              <div className="overflow-auto max-h-[440px] flex items-center justify-center bg-[#18241E]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePhoto.imageDataUrl}
                  alt={activePhoto.caption || "Family memory photograph"}
                  style={{ width: `${Math.round(zoom * 100)}%` }}
                  className="max-w-none transition-all duration-200 object-contain"
                />
              </div>
              <div className="bg-[#FFFDF7] px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7DCC8]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={filteredPhotos.length <= 1}
                    onClick={() =>
                      setActiveIndex((i) =>
                        i === 0 ? filteredPhotos.length - 1 : i - 1
                      )
                    }
                    className="min-h-12 px-4 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] font-bold text-sm text-[#243B30] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="h-5 w-5" />
                    <span>{isBn ? "আগের ছবি" : "Previous"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={filteredPhotos.length <= 1}
                    onClick={() =>
                      setActiveIndex((i) => (i + 1) % filteredPhotos.length)
                    }
                    className="min-h-12 px-4 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] font-bold text-sm text-[#243B30] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <span>{isBn ? "পরের ছবি" : "Next"}</span>
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                    className="min-h-11 min-w-11 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] flex items-center justify-center cursor-pointer"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoom((z) => Math.min(2.25, Number((z + 0.25).toFixed(2))))}
                    className="min-h-11 min-w-11 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] flex items-center justify-center cursor-pointer"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Thumbnail Archive Strip */}
            {filteredPhotos.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {filteredPhotos.map((ph, idx) => (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setZoom(1);
                    }}
                    className={`h-16 w-16 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                      idx === safeIdx ? "border-[#C65D36]" : "border-transparent opacity-75"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ph.imageDataUrl}
                      alt={ph.caption || "Thumbnail"}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Panel: Prompt + Voice Story Recorder + Saved Stories */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-[24px] bg-white border border-[#E7DCC8] p-5 space-y-3">
              <p className="text-sm font-bold text-[#C65D36]">
                {isBn
                  ? `এই ছবিটা ${activePhoto.uploaderName} পাঠিয়েছেন।`
                  : `Shared by ${activePhoto.uploaderName}`}
              </p>
              <h3 className={`${styles.headingSerif} text-xl font-bold text-[#243B30]`}>
                {activePhoto.caption ||
                  (isBn
                    ? "এই দিনের কোনো গল্প মনে পড়ে?"
                    : "Do you remember a story from this day?")}
              </h3>
              <div className="flex flex-wrap gap-2 text-xs text-[#536451]">
                <span>{activePhoto.capturedDate}</span>
                {activePhoto.locationLabel && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {activePhoto.locationLabel}
                  </span>
                )}
                {activePhoto.peopleLabels.length > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {activePhoto.peopleLabels.join(", ")}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {activePhoto.caption && (
                  <button
                    type="button"
                    onClick={() =>
                      speakWarmFemaleVoice(activePhoto.caption, { lang })
                    }
                    className="min-h-11 px-4 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] text-sm font-bold text-[#243B30] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4 text-[#C65D36]" />
                    <span>{isBn ? "বিবরণ শুনুন" : "Read caption aloud"}</span>
                  </button>
                )}
                {activePhoto.voiceCaptionUrl && (
                  <audio
                    controls
                    src={activePhoto.voiceCaptionUrl}
                    className="w-full h-10 mt-1"
                  />
                )}
              </div>
            </div>

            {/* Record Parent Voice Story Card */}
            <div className="rounded-[24px] bg-[#FFF8ED] border-2 border-[#E9B65B] p-5 space-y-3.5">
              <h4 className={`${styles.headingSerif} text-lg font-bold text-[#243B30]`}>
                {isBn
                  ? "এই দিনের কোনো গল্প মনে পড়ে?"
                  : "Record your memory about this photograph"}
              </h4>

              {!recording && !draftAudioUrl && (
                <button
                  type="button"
                  data-testid="record-story-btn"
                  onClick={() => void startStoryRecording()}
                  className={`${styles.terracottaBtn} w-full min-h-14 rounded-2xl text-lg font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer`}
                >
                  <Mic className="h-5 w-5" />
                  <span>{isBn ? "আমার গল্প রেকর্ড করি" : "Record my story"}</span>
                </button>
              )}

              {recording && (
                <div className="space-y-2.5">
                  <p className="text-base font-bold text-[#A53520]">
                    {isBn
                      ? `রেকর্ডিং চলছে... ${recordSecs} সেকেন্ড`
                      : `Recording... ${recordSecs}s`}
                  </p>
                  <button
                    type="button"
                    onClick={stopStoryRecording}
                    className="w-full min-h-14 rounded-2xl bg-[#A53520] text-white text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Square className="h-5 w-5 fill-current" />
                    <span>{isBn ? "রেকর্ডিং শেষ করুন" : "Stop recording"}</span>
                  </button>
                </div>
              )}

              {draftAudioUrl && (
                <div className="space-y-3">
                  <audio controls src={draftAudioUrl} className="w-full" />
                  <input
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder={
                      isBn
                        ? "ছোট্ট নোট (ঐচ্ছিক)"
                        : "Optional short title for this story"
                    }
                    className="w-full min-h-11 rounded-xl bg-white border border-[#E2D5BE] px-3 text-sm"
                  />
                  <p className="font-bold text-base text-[#243B30]">
                    {isBn
                      ? "এই গল্পটা কি পরিবারের সাথে শেয়ার করতে চান?"
                      : "Would you like to share this story with your family?"}
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      disabled={savingStory}
                      onClick={() => void commitStory(true)}
                      className={`${styles.forestBtn} min-h-12 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer`}
                    >
                      <Share2 className="h-4 w-4" />
                      <span>{isBn ? "হ্যাঁ, পাঠিয়ে দিন" : "Yes, share with family"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingStory}
                      onClick={() => void commitStory(false)}
                      className="min-h-12 rounded-xl bg-white border border-[#E2D5BE] text-sm font-bold text-[#243B30] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Lock className="h-4 w-4 text-[#285943]" />
                      <span>{isBn ? "শুধু আমার কাছে রাখুন" : "Keep private for me"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftAudioUrl(null);
                        void startStoryRecording();
                      }}
                      className="min-h-11 rounded-xl bg-[#FFFDF7] border border-[#E2D5BE] text-sm font-semibold text-[#536451] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>{isBn ? "আবার রেকর্ড করি" : "Record again"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Recorded Voice Stories on This Photo */}
            {activePhoto.stories.length > 0 && (
              <div className="rounded-[24px] bg-white border border-[#E7DCC8] p-4 space-y-3">
                <h4 className="font-bold text-base text-[#243B30]">
                  {isBn ? "এই ছবির রেকর্ড করা গল্প" : "Recorded Voice Stories"}
                </h4>
                {activePhoto.stories.map((st) => (
                  <div
                    key={st.id}
                    data-testid={`voice-story-${st.id}`}
                    className="rounded-2xl bg-[#FFF8ED] border border-[#E7DCC8] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-[#243B30]">
                          {st.authorName}{" "}
                          <span className="text-xs font-semibold text-[#536451]">
                            · {st.sharedWithFamily ? (isBn ? "শেয়ারকৃত" : "Shared") : isBn ? "ব্যক্তিগত" : "Private"}
                          </span>
                        </p>
                        {st.transcriptNote && (
                          <p className="text-xs text-[#536451]">{st.transcriptNote}</p>
                        )}
                      </div>
                      {st.authorId === hub.viewerId && (
                        <button
                          type="button"
                          aria-label="Delete story"
                          onClick={() => void onDeleteVoiceStory(st.id)}
                          className="min-h-9 min-w-9 rounded-lg bg-white border border-[#E2D5BE] text-[#A53520] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <audio controls src={st.audioDataUrl} className="w-full h-10" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
