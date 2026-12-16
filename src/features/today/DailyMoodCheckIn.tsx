"use client";

import React, { useRef, useState } from "react";
import {
  Check,
  History,
  Lock,
  MessageCircleHeart,
  Mic,
  Share2,
  Square,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type {
  AppLanguage,
  DailyMoodEntry,
  DailyMoodLevel,
  FamilyCircleMember,
} from "@/lib/domain/types";
import styles from "./TodayExperience.module.css";

interface DailyMoodCheckInProps {
  lang: AppLanguage;
  todayMood: DailyMoodEntry | null;
  moodHistory: DailyMoodEntry[];
  familyCircle: FamilyCircleMember[];
  onSaveMood: (input: {
    moodLevel: DailyMoodLevel;
    note?: string;
    audioDataUrl?: string | null;
    isShared?: boolean;
    sharedWithUserIds?: string[];
  }) => Promise<unknown>;
  onTalkToSomeone: () => void;
}

const MOOD_ITEMS: {
  level: DailyMoodLevel;
  labelEn: string;
  labelBn: string;
  supportEn: string;
  supportBn: string;
  tint: string;
  activeBorder: string;
}[] = [
  {
    level: "great",
    labelEn: "Great",
    labelBn: "দারুণ",
    supportEn: "Lovely to hear that!",
    supportBn: "শুনে খুব ভালো লাগল!",
    tint: "#FFF2E2",
    activeBorder: "#FF8A42",
  },
  {
    level: "good",
    labelEn: "Good",
    labelBn: "ভালো",
    supportEn: "Glad you're having a good day.",
    supportBn: "আপনার দিনটা ভালো যাচ্ছে জেনে আনন্দ লাগল।",
    tint: "#EEF9F1",
    activeBorder: "#2E8A57",
  },
  {
    level: "okay",
    labelEn: "Okay",
    labelBn: "মোটামুটি",
    supportEn: "Take your day at your own pace.",
    supportBn: "নিজের মতো করে আরামে দিনটা কাটান।",
    tint: "#F6F6F6",
    activeBorder: "#9A9A9A",
  },
  {
    level: "sad",
    labelEn: "Sad",
    labelBn: "মন খারাপ",
    supportEn: "Would you like to talk to someone?",
    supportBn: "কারো সাথে একটু কথা বলতে চান?",
    tint: "#F4F1FA",
    activeBorder: "#7B61C7",
  },
  {
    level: "unwell",
    labelEn: "Unwell",
    labelBn: "অসুস্থ লাগছে",
    supportEn: "Would you like to contact a family member?",
    supportBn: "পরিবারের কারো সাথে যোগাযোগ করতে চান?",
    tint: "#FFF1F0",
    activeBorder: "#D96652",
  },
];

/** Five original dimensional SVG facial illustrations with distinct personality */
function MoodCharacterFace({
  level,
  selected,
}: {
  level: DailyMoodLevel;
  selected: boolean;
}) {
  const animClass =
    level === "great"
      ? styles.moodFaceGreat
      : level === "good"
        ? styles.moodFaceGood
        : "";

  const palette: Record<
    DailyMoodLevel,
    { top: string; bottom: string; cheek: string }
  > = {
    great: { top: "#FFE3B8", bottom: "#FF9A4E", cheek: "#FF6A3D" },
    good: { top: "#FFF1C9", bottom: "#F7BE68", cheek: "#F08A5D" },
    okay: { top: "#F4EFE9", bottom: "#D9CFC3", cheek: "#D4A59A" },
    sad: { top: "#E8E3F8", bottom: "#B8A9E3", cheek: "#A08BD6" },
    unwell: { top: "#FCE4DC", bottom: "#E7A796", cheek: "#D67B68" },
  };

  const p = palette[level];
  const gradId = `moodFace-${level}`;

  return (
    <svg
      viewBox="0 0 60 60"
      className={`w-9 h-9 min-[360px]:w-10 min-[360px]:h-10 sm:w-12 sm:h-12 ${selected ? animClass : ""}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={gradId} cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor={p.top} />
          <stop offset="100%" stopColor={p.bottom} />
        </radialGradient>
      </defs>
      {/* Subtle contact shadow */}
      <ellipse cx="30" cy="54" rx="16" ry="3" fill="#191919" opacity="0.1" />
      {/* Sculpted sphere face */}
      <circle cx="30" cy="29" r="21" fill={`url(#${gradId})`} />
      {/* Glossy top-left highlight */}
      <ellipse
        cx="22"
        cy="18"
        rx="7"
        ry="4"
        transform="rotate(-22 22 18)"
        fill="#FFFFFF"
        opacity="0.46"
      />
      {/* Rosy cheeks */}
      <circle cx="19" cy="33" r="3.4" fill={p.cheek} opacity="0.34" />
      <circle cx="41" cy="33" r="3.4" fill={p.cheek} opacity="0.34" />

      {level === "great" && (
        <>
          <path
            d="M19 26c1.4-2.8 4.6-2.8 6 0M35 26c1.4-2.8 4.6-2.8 6 0"
            stroke="#2B1B12"
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M21 34c2.4 5.5 15.6 5.5 18 0"
            stroke="#2B1B12"
            strokeWidth="2.5"
            strokeLinecap="round"
            fill="#FFF7EE"
          />
        </>
      )}

      {level === "good" && (
        <>
          <circle cx="22.5" cy="26.5" r="2.3" fill="#2B1B12" />
          <circle cx="37.5" cy="26.5" r="2.3" fill="#2B1B12" />
          <circle cx="23.2" cy="25.7" r="0.8" fill="#FFFFFF" />
          <circle cx="38.2" cy="25.7" r="0.8" fill="#FFFFFF" />
          <path
            d="M23 34.5c2.2 3.6 11.8 3.6 14 0"
            stroke="#2B1B12"
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
        </>
      )}

      {level === "okay" && (
        <>
          <circle cx="22.5" cy="27" r="2.1" fill="#3B342E" />
          <circle cx="37.5" cy="27" r="2.1" fill="#3B342E" />
          <path
            d="M24 35.5h12"
            stroke="#3B342E"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        </>
      )}

      {level === "sad" && (
        <>
          <path
            d="M19 23.5l5-1.5M41 23.5l-5-1.5"
            stroke="#342C4A"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <circle cx="22.5" cy="28" r="2.1" fill="#342C4A" />
          <circle cx="37.5" cy="28" r="2.1" fill="#342C4A" />
          <path
            d="M24 38c2-2.8 10-2.8 12 0"
            stroke="#342C4A"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
        </>
      )}

      {level === "unwell" && (
        <>
          <path
            d="M19 27.5h6M35 27.5h6"
            stroke="#4A2B24"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M24 37.5c2.2-1.8 4.4-1.8 6 0 1.6-1.8 3.8-1.8 6 0"
            stroke="#4A2B24"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />
        </>
      )}
    </svg>
  );
}

export function DailyMoodCheckIn({
  lang,
  todayMood,
  moodHistory,
  familyCircle,
  onSaveMood,
  onTalkToSomeone,
}: DailyMoodCheckInProps) {
  const isBn = lang === "bn";
  const [selected, setSelected] = useState<DailyMoodLevel | null>(
    todayMood?.moodLevel ?? null
  );
  const [note, setNote] = useState(todayMood?.note ?? "");
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(
    todayMood?.audioDataUrl ?? null
  );
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMode, setSavedMode] = useState<"private" | "shared" | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const activeMood = selected ?? todayMood?.moodLevel ?? null;
  const activeMeta = MOOD_ITEMS.find((m) => m.level === activeMood) ?? null;

  async function toggleRecordVoice() {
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
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setAudioDataUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  }

  async function handleSavePrivate() {
    if (!activeMood || saving) return;
    setSaving(true);
    setSavedMode(null);
    try {
      await onSaveMood({
        moodLevel: activeMood,
        note: note.trim(),
        audioDataUrl,
        isShared: false,
        sharedWithUserIds: [],
      });
      setSavedMode("private");
    } finally {
      setSaving(false);
    }
  }

  async function handleShareSelected() {
    if (!activeMood || selectedRecipientIds.length === 0 || saving) return;
    setSaving(true);
    setSavedMode(null);
    try {
      await onSaveMood({
        moodLevel: activeMood,
        note: note.trim(),
        audioDataUrl,
        isShared: true,
        sharedWithUserIds: selectedRecipientIds,
      });
      setShareModalOpen(false);
      setSavedMode("shared");
    } finally {
      setSaving(false);
    }
  }

  function toggleRecipient(userId: string) {
    setSelectedRecipientIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  }

  return (
    <section
      aria-labelledby="daily-mood-heading"
      data-testid="daily-mood-section"
      className={`${styles.enterUp} ${styles.stagger3} bg-white rounded-[24px] border border-[#EAEAEA] p-4 sm:p-6 shadow-[0_4px_18px_rgba(25,25,25,0.03)] space-y-4`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2
            id="daily-mood-heading"
            className="text-xl font-semibold tracking-tight text-[#191919]"
          >
            {isBn ? "আজ আপনার মন কেমন?" : "How are you feeling today?"}
          </h2>
          <p className="text-xs sm:text-sm text-[#666666] inline-flex items-center gap-1.5 mt-0.5">
            <Lock className="h-3.5 w-3.5 text-[#888888]" />
            <span>
              {isBn
                ? "ডিফল্টভাবে ব্যক্তিগত — চাইলে নিজেই শেয়ার করতে পারবেন"
                : "Private by default — share only when you choose"}
            </span>
          </p>
        </div>

        {moodHistory.length > 0 && (
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="min-h-10 px-3 rounded-full bg-[#F5F5F5] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <History className="h-3.5 w-3.5 text-[#FF5900]" />
            <span>{isBn ? "৭ দিন" : "7 days"}</span>
          </button>
        )}
      </div>

      {/* Five Expressive Animated Characters */}
      <div
        role="radiogroup"
        aria-label={isBn ? "মনের অবস্থা বাছুন" : "Choose how you feel"}
        className="grid grid-cols-3 min-[375px]:grid-cols-5 gap-1.5 sm:gap-2.5"
      >
        {MOOD_ITEMS.map((item) => {
          const isSelected = activeMood === item.level;
          const isQuiet = activeMood !== null && !isSelected;
          return (
            <button
              key={item.level}
              type="button"
              role="radio"
              aria-checked={isSelected}
              data-testid={`mood-choice-${item.level}`}
              onClick={() => {
                setSelected(item.level);
                setSavedMode(null);
              }}
              style={{
                backgroundColor: isSelected ? item.tint : "#FAFAFA",
                borderColor: isSelected ? item.activeBorder : "#EAEAEA",
              }}
              className={`${styles.moodOption} ${
                isSelected ? styles.moodSelected : ""
              } ${
                isQuiet ? styles.moodQuiet : ""
              } min-w-0 rounded-[18px] border-2 py-2.5 px-0.5 flex flex-col items-center justify-center gap-1.5 cursor-pointer min-h-[84px]`}
            >
              <MoodCharacterFace level={item.level} selected={isSelected} />
              <span className="text-[10.5px] sm:text-[11px] font-bold text-[#191919] leading-tight text-center break-keep">
                {isBn ? item.labelBn : item.labelEn}
              </span>
            </button>
          );
        })}
      </div>

      {/* Contextual Supportive Response & Optional Note / Actions */}
      {activeMeta && (
        <div
          data-testid="mood-detail-panel"
          style={{ backgroundColor: activeMeta.tint }}
          className="rounded-[20px] border border-[#EFE3D8] p-4 space-y-3"
        >
          <p className="text-base font-semibold text-[#191919]">
            {isBn ? activeMeta.supportBn : activeMeta.supportEn}
          </p>

          <div className="flex items-center gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={240}
              placeholder={
                isBn
                  ? "কিছু লিখতে চান? (ঐচ্ছিক)"
                  : "Add a short note if you like (optional)"
              }
              className="min-w-0 flex-1 min-h-11 rounded-[14px] bg-white border border-[#EAEAEA] px-3.5 text-sm text-[#191919]"
            />
            <button
              type="button"
              onClick={() => void toggleRecordVoice()}
              aria-label={
                recording
                  ? isBn
                    ? "রেকর্ডিং থামান"
                    : "Stop recording"
                  : isBn
                    ? "ভয়েস নোট রেকর্ড করুন"
                    : "Record voice note"
              }
              className={`min-h-11 min-w-11 rounded-[14px] border flex items-center justify-center cursor-pointer shrink-0 ${
                recording
                  ? "bg-[#C62828] border-[#C62828] text-white"
                  : "bg-white border-[#EAEAEA] text-[#191919]"
              }`}
            >
              {recording ? (
                <Square className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4 text-[#FF5900]" />
              )}
            </button>
          </div>

          {audioDataUrl && (
            <audio
              controls
              src={audioDataUrl}
              className="w-full h-9"
              aria-label={isBn ? "রেকর্ড করা নোট" : "Recorded mood voice note"}
            />
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="save-mood-btn"
              disabled={saving}
              onClick={() => void handleSavePrivate()}
              className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              <span>{isBn ? "সংরক্ষণ করুন" : "Save mood"}</span>
            </button>

            {familyCircle.length > 0 && (
              <button
                type="button"
                data-testid="share-mood-open-btn"
                onClick={() => {
                  if (selectedRecipientIds.length === 0) {
                    setSelectedRecipientIds([familyCircle[0].userId]);
                  }
                  setShareModalOpen(true);
                }}
                className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] hover:border-[#FFBB82] text-sm font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "পরিবারকে জানান" : "Share with family"}</span>
              </button>
            )}

            {(activeMood === "sad" || activeMood === "unwell") && (
              <button
                type="button"
                onClick={onTalkToSomeone}
                className="min-h-11 px-4 rounded-[14px] bg-white border border-[#EAEAEA] text-sm font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircleHeart className="h-4 w-4 text-[#FF5900]" />
                <span>{isBn ? "কারো সাথে কথা বলুন" : "Talk to someone"}</span>
              </button>
            )}
          </div>

          {savedMode && (
            <p
              role="status"
              data-testid="mood-saved-status"
              className="text-xs font-bold text-[#116638]"
            >
              {savedMode === "shared"
                ? isBn
                  ? "নির্বাচিত পরিবারের সদস্যের সাথে শেয়ার করা হয়েছে।"
                  : "Shared with your chosen family member."
                : isBn
                  ? "আপনার মনের খবর শুধু আপনার জন্য সংরক্ষিত হয়েছে।"
                  : "Saved privately for you."}
            </p>
          )}
        </div>
      )}

      {/* Optional 7-Day Mood History */}
      {historyOpen && moodHistory.length > 0 && (
        <div className="pt-2 border-t border-[#EFEFEF] space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#666666]">
            {isBn ? "সাম্প্রতিক ৭ দিন" : "Recent 7 days"}
          </p>
          <ul className="space-y-1.5">
            {moodHistory.slice(0, 7).map((entry) => {
              const meta = MOOD_ITEMS.find((m) => m.level === entry.moodLevel);
              return (
                <li
                  key={entry.id}
                  className="rounded-[14px] bg-[#FAFAFA] border border-[#EAEAEA] px-3 py-2 flex items-center justify-between gap-2 text-xs sm:text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-[#191919]">
                      {isBn ? meta?.labelBn : meta?.labelEn}
                    </span>
                    {entry.note && (
                      <span className="text-[#666666] truncate">
                        · {entry.note}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-[#666666]">
                    <span>
                      {entry.isShared
                        ? isBn
                          ? "শেয়ার করা"
                          : "Shared"
                        : isBn
                          ? "ব্যক্তিগত"
                          : "Private"}
                    </span>
                    <span className="tabular-nums">{entry.localDate}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Explicit Family Member Sharing Modal */}
      <Modal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        title={
          isBn ? "কার সাথে মনের খবর শেয়ার করবেন?" : "Choose who to share with"
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[#666666]">
            {isBn
              ? "শুধুমাত্র আপনার বাছাই করা পরিবারের সদস্যরাই এটি দেখতে পাবেন।"
              : "Only the family members you select below will receive this update."}
          </p>

          <div className="space-y-2">
            {familyCircle.map((member) => {
              const checked = selectedRecipientIds.includes(member.userId);
              return (
                <label
                  key={member.userId}
                  className={`flex items-center justify-between gap-3 rounded-[16px] border p-3.5 cursor-pointer ${
                    checked
                      ? "bg-[#FFF6EE] border-[#FF8A42]"
                      : "bg-white border-[#EAEAEA]"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#191919]">
                      {member.displayName}
                    </p>
                    <p className="text-xs text-[#666666]">
                      {member.relationshipLabel || (isBn ? "পরিবার" : "Family")}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRecipient(member.userId)}
                    className="h-5 w-5 accent-[#FF5900]"
                  />
                </label>
              );
            })}
          </div>

          <button
            type="button"
            disabled={selectedRecipientIds.length === 0 || saving}
            onClick={() => void handleShareSelected()}
            className="kivo-primary-cta w-full min-h-12 rounded-[14px] font-bold text-sm cursor-pointer disabled:opacity-50"
          >
            {isBn ? "নির্বাচিতদের সাথে শেয়ার করুন" : "Share mood update"}
          </button>
        </div>
      </Modal>
    </section>
  );
}
