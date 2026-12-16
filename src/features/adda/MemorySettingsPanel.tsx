"use client";

import React, { useState } from "react";
import {
  Brain,
  Check,
  Edit3,
  Lock,
  Plus,
  Trash2,
} from "lucide-react";
import type {
  AddaHubPayload,
  AddaPreferences,
  CompanionMemoryCategory,
  CompanionMemoryRecord,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";
import { CompanionSelector } from "./CompanionCharacter";

const CATEGORY_LABELS: Record<
  CompanionMemoryCategory,
  { bn: string; en: string }
> = {
  hometown: { bn: "গ্রামের বাড়ি", en: "Hometown" },
  favorite: { bn: "প্রিয় জিনিস", en: "Favorites" },
  family: { bn: "পরিবার", en: "Family" },
  hobby: { bn: "শখ", en: "Hobbies" },
  upcoming_event: { bn: "আসন্ন দিন", en: "Upcoming event" },
  story: { bn: "গল্প", en: "Story" },
  topic: { bn: "পছন্দের বিষয়", en: "Topic" },
};

export function MemorySettingsPanel({
  hub,
  lang,
  onUpdatePrefs,
  onSaveMemory,
  onPatchMemory,
  onDeleteMemory,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  onUpdatePrefs: (patch: Partial<AddaPreferences>) => Promise<unknown>;
  onSaveMemory: (input: {
    category: CompanionMemoryCategory;
    summaryText: string;
    followUpDate?: string | null;
    confirmedByUser?: boolean;
  }) => Promise<void>;
  onPatchMemory: (patch: {
    id: string;
    summaryText?: string;
    confirmedByUser?: boolean;
  }) => Promise<void>;
  onDeleteMemory: (idOrAll: string | "ALL") => Promise<void>;
}) {
  const isBn = lang === "bn";
  const prefs = hub.preferences;

  const [preferredAddress, setPreferredAddress] = useState(
    prefs.preferredAddress
  );
  const [newText, setNewText] = useState("");
  const [newCategory, setNewCategory] =
    useState<CompanionMemoryCategory>("favorite");
  const [newFollowUpDate, setNewFollowUpDate] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onUpdatePrefs({ preferredAddress });
      setStatusMsg(
        isBn ? "আপনার পছন্দের সম্বোধন সংরক্ষিত হয়েছে।" : "Preferred name saved."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!newText.trim() || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await onSaveMemory({
        category: newCategory,
        summaryText: newText.trim(),
        followUpDate: newFollowUpDate || null,
        confirmedByUser: true,
      });
      setNewText("");
      setNewFollowUpDate("");
      setStatusMsg(
        isBn ? "নতুন স্মৃতিটি সংরক্ষিত হয়েছে।" : "Memory saved privately."
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not save memory.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(mem: CompanionMemoryRecord) {
    if (!editingText.trim() || busy) return;
    setBusy(true);
    try {
      await onPatchMemory({
        id: mem.id,
        summaryText: editingText.trim(),
        confirmedByUser: true,
      });
      setEditingId(null);
      setEditingText("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6" data-testid="adda-memory-settings">
      {/* 1. Choose Companion & Preferred Form of Address */}
      <section className={`${styles.paperSurface} rounded-[28px] p-5 sm:p-6 space-y-4`}>
        <h2 className={`${styles.headingSerif} text-2xl font-bold text-[#191919]`}>
          {isBn ? "বারান্দার সঙ্গী ও সম্বোধন" : "Companion & How Shongi Greets You"}
        </h2>

        <CompanionSelector
          activeId={prefs.companionId}
          lang={lang}
          onSelect={(companionId) => void onUpdatePrefs({ companionId })}
        />

        <form
          onSubmit={(e) => void handleSaveAddress(e)}
          className="flex flex-col sm:flex-row gap-2.5 pt-2"
        >
          <input
            value={preferredAddress}
            onChange={(e) => setPreferredAddress(e.target.value)}
            placeholder={
              isBn
                ? "যে নামে ডাকলে ভালো লাগে (যেমন: রহিমা খালা বা দাদু)"
                : "Preferred name or form of address (e.g. Rahima Khala)"
            }
            className="flex-1 min-h-12 rounded-2xl bg-white border border-[#EFE3D6] px-4 text-base text-[#191919]"
          />
          <button
            type="submit"
            disabled={busy}
            className={`${styles.forestBtn} min-h-12 px-5 rounded-2xl text-sm font-bold cursor-pointer`}
          >
            {isBn ? "সংরক্ষণ করুন" : "Save name"}
          </button>
        </form>
      </section>

      {/* 2. Consent-Based Private Memory Management ("সঙ্গী আমার সম্পর্কে যা মনে রেখেছে") */}
      <section className={`${styles.verandaCard} rounded-[28px] p-5 sm:p-6 space-y-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className={`${styles.headingSerif} text-2xl font-bold text-[#191919] flex items-center gap-2`}>
              <Brain className="h-6 w-6 text-[#FF5900]" />
              <span>
                {isBn
                  ? "সঙ্গী আমার সম্পর্কে যা মনে রেখেছে"
                  : "What Shongi remembers about me"}
              </span>
            </h2>
            <p className="text-sm sm:text-base text-[#626262] flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-[#FF5900] shrink-0" />
              <span>
                {isBn
                  ? "এগুলো সম্পূর্ণ ব্যক্তিগত — আপনার অনুমতি ছাড়া পরিবারের কেউ দেখতে পায় না।"
                  : "Strictly private to you — never shared with caregivers or family by default."}
              </span>
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={prefs.memoryConsentEnabled}
            data-testid="toggle-memory-consent-btn"
            onClick={() =>
              void onUpdatePrefs({
                memoryConsentEnabled: !prefs.memoryConsentEnabled,
              })
            }
            className={`min-h-12 px-4 rounded-2xl border-2 text-sm font-bold inline-flex items-center gap-2 cursor-pointer ${
              prefs.memoryConsentEnabled
                ? "bg-[#FFF1E6] border-[#FF5900] text-[#191919]"
                : "bg-[#FFF7F0] border-[#EFE3D6] text-[#626262]"
            }`}
          >
            <span>
              {prefs.memoryConsentEnabled
                ? isBn
                  ? "স্মৃতি মনে রাখা চালু আছে"
                  : "Memory saving ON"
                : isBn
                  ? "স্মৃতি মনে রাখা বন্ধ আছে"
                  : "Memory saving OFF"}
            </span>
          </button>
        </div>

        {statusMsg && (
          <p
            role="status"
            className="rounded-2xl bg-[#FFF1E6] px-4 py-2.5 text-sm font-bold text-[#191919]"
          >
            {statusMsg}
          </p>
        )}

        {/* Add Memory Manually */}
        <form
          onSubmit={(e) => void handleAddMemory(e)}
          className="rounded-[20px] bg-[#FFF7F0] border border-[#EFE3D6] p-4 space-y-3"
        >
          <p className="text-sm font-bold text-[#191919]">
            {isBn
              ? "সঙ্গীকে নতুন কিছু মনে রাখতে বলুন (যেমন: প্রিয় ফুল বা আগামীকালের কোনো অনুষ্ঠান)"
              : "Add something you want Shongi to remember"}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={newCategory}
              onChange={(e) =>
                setNewCategory(e.target.value as CompanionMemoryCategory)
              }
              aria-label="Memory category"
              className="min-h-12 rounded-xl bg-white border border-[#EFE3D6] px-3 text-sm font-semibold text-[#191919]"
            >
              {(Object.keys(CATEGORY_LABELS) as CompanionMemoryCategory[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {isBn ? CATEGORY_LABELS[cat].bn : CATEGORY_LABELS[cat].en}
                  </option>
                )
              )}
            </select>
            <input
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              data-testid="add-memory-input"
              placeholder={
                isBn
                  ? "যেমন: আমার নাতনির কাল পরীক্ষা"
                  : "e.g. My granddaughter has her exam tomorrow"
              }
              className="sm:col-span-2 min-h-12 rounded-xl bg-white border border-[#EFE3D6] px-3.5 text-base text-[#191919]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#626262]">
              <span>{isBn ? "খোঁজ নেওয়ার তারিখ (ঐচ্ছিক):" : "Follow-up date (optional):"}</span>
              <input
                type="date"
                value={newFollowUpDate}
                onChange={(e) => setNewFollowUpDate(e.target.value)}
                className="min-h-10 rounded-xl bg-white border border-[#EFE3D6] px-2.5 text-sm text-[#191919]"
              />
            </label>
            <button
              type="submit"
              data-testid="add-memory-submit-btn"
              disabled={!newText.trim() || busy}
              className={`${styles.forestBtn} min-h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
            >
              <Plus className="h-4 w-4" />
              <span>{isBn ? "মনে রাখুন" : "Save memory"}</span>
            </button>
          </div>
        </form>

        {/* Saved Memories List */}
        {hub.memories.length === 0 ? (
          <p className="text-base text-[#626262] py-3">
            {isBn
              ? "সঙ্গী এখনো কিছু মনে রাখেনি। উপরে অনুমতি চালু করলে অথবা নিজ হাতে যোগ করলে এখানে দেখতে পাবেন।"
              : "No memories saved yet. Enable consent above or add a note anytime."}
          </p>
        ) : (
          <div className="space-y-2.5">
            {hub.memories.map((mem) => (
              <div
                key={mem.id}
                data-testid={`memory-row-${mem.id}`}
                className="rounded-[18px] bg-white border border-[#EFE3D6] p-4 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#FFF1E6] px-2.5 py-0.5 text-xs font-bold text-[#191919]">
                      {isBn
                        ? CATEGORY_LABELS[mem.category].bn
                        : CATEGORY_LABELS[mem.category].en}
                    </span>
                    {mem.followUpDate && (
                      <span className="rounded-full bg-[#FFF3E8] border border-[#FFBB82] px-2.5 py-0.5 text-xs font-bold text-[#C84400]">
                        {mem.followUpDate}
                      </span>
                    )}
                    {!mem.confirmedByUser && (
                      <button
                        type="button"
                        onClick={() =>
                          void onPatchMemory({
                            id: mem.id,
                            confirmedByUser: true,
                          })
                        }
                        className="rounded-full bg-[#FF5900] text-white px-2.5 py-0.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        <span>{isBn ? "নিশ্চিত করুন" : "Confirm"}</span>
                      </button>
                    )}
                  </div>

                  {editingId === mem.id ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <input
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className="flex-1 min-h-10 rounded-xl bg-white border border-[#FF5900] px-3 text-base"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(mem)}
                        className="min-h-10 px-4 rounded-xl bg-[#FF5900] text-white text-xs font-bold cursor-pointer"
                      >
                        {isBn ? "সংরক্ষণ" : "Save"}
                      </button>
                    </div>
                  ) : (
                    <p className="text-base font-medium text-[#191919]">
                      {mem.summaryText}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={isBn ? "সম্পাদনা" : "Edit memory"}
                    onClick={() => {
                      setEditingId(mem.id);
                      setEditingText(mem.summaryText);
                    }}
                    className="min-h-11 min-w-11 rounded-xl bg-[#FFF7F0] border border-[#EFE3D6] text-[#191919] flex items-center justify-center cursor-pointer"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    data-testid={`delete-memory-${mem.id}`}
                    aria-label={isBn ? "মুছে ফেলুন" : "Delete memory"}
                    onClick={() => void onDeleteMemory(mem.id)}
                    className="min-h-11 min-w-11 rounded-xl bg-[#FFF0EC] border border-[#E8B5A7] text-[#A53520] flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                data-testid="delete-all-memories-btn"
                onClick={() => void onDeleteMemory("ALL")}
                className="min-h-11 px-4 rounded-xl bg-[#FFF0EC] border border-[#E8B5A7] text-sm font-bold text-[#A53520] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>{isBn ? "সব স্মৃতি মুছে ফেলুন" : "Delete all memories"}</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
