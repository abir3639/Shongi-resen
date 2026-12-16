"use client";

import React, { useState } from "react";
import {
  BookHeart,
  Flower2,
  Gamepad2,
  HeartHandshake,
  Mail,
} from "lucide-react";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";
import { BengaliFamilyGardenPanel } from "./BengaliFamilyGardenPanel";
import { FamilyLettersPanel } from "./FamilyLettersPanel";
import { FamilyMemoryAlbumPanel } from "./FamilyMemoryAlbumPanel";
import FamilyLudoGame from "./games/FamilyLudoGame";
import { useAddaHub } from "./useAddaHub";

type ConnectionTab = "letters" | "memories" | "garden" | "ludo";

export function CaregiverFamilyConnectionSection({
  lang,
}: {
  lang: AppLanguage;
}) {
  const isBn = lang === "bn";
  const [activeTab, setActiveTab] = useState<ConnectionTab>("letters");
  const {
    hub,
    loading,
    createAlbum,
    uploadPhoto,
    saveVoiceStory,
    deleteVoiceStory,
    sendLetter,
    patchLetter,
    replyToLetter,
    gardenAction,
    createLudo,
    joinLudo,
    playLudoAction,
  } = useAddaHub();

  if (loading && !hub) {
    return (
      <section className="rounded-[24px] bg-[#FFF8ED] border border-[#E7DCC8] p-6 text-[#536451] text-sm font-semibold">
        {isBn
          ? "পরিবারের সাথে সংযোগ লোড হচ্ছে..."
          : "Loading Family Connection..."}
      </section>
    );
  }

  if (!hub) return null;

  const sharedStoriesCount = hub.photos.reduce(
    (sum, p) => sum + p.stories.length,
    0
  );

  const tabs: {
    id: ConnectionTab;
    bn: string;
    en: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    {
      id: "letters",
      bn: "চিঠি পাঠান",
      en: "Send a Letter",
      icon: Mail,
      badge: hub.unreadLettersCount,
    },
    {
      id: "memories",
      bn: "স্মৃতি ও গল্প",
      en: "Photos & Stories",
      icon: BookHeart,
      badge: sharedStoriesCount,
    },
    {
      id: "garden",
      bn: "পারিবারিক বাগান",
      en: "Family Garden",
      icon: Flower2,
      badge: hub.garden.plants.length,
    },
    {
      id: "ludo",
      bn: "একসাথে লুডু",
      en: "Play Ludo Together",
      icon: Gamepad2,
      badge: hub.activeLudoRooms.length,
    },
  ];

  return (
    <section
      aria-label={isBn ? "পরিবারের সাথে সংযোগ" : "Family Connection"}
      className={`${styles.addaRoot} kivo-peach-bloom rounded-[28px] border border-[#EAEAEA] p-5 sm:p-6 space-y-5 shadow-[0_8px_28px_rgba(25,25,25,0.04)]`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wider text-[#FF5900]">
            <HeartHandshake className="w-4 h-4" />
            <span>
              {isBn ? "পরিবারের সাথে সংযোগ" : "Family Connection"}
            </span>
          </div>
          <h2
            className={`${styles.headingSerif} text-[24px] sm:text-[28px] font-bold text-[#191919] mt-0.5`}
          >
            {isBn
              ? "দূরে থেকেও ভালোবাসা ও আনন্দ ভাগ করে নিন"
              : "Share warmth, photos, flowers & Ludo across miles"}
          </h2>
          <p className="text-[15px] text-[#626262]">
            {isBn
              ? "শুধু অনুমতিপ্রাপ্ত পারিবারিক স্মৃতি, চিঠি, বাগান ও লুডু এখানে দেখা যায় — মা-বাবার ব্যক্তিগত আলাপ সম্পূর্ণ গোপন থাকে।"
              : "Only shared family letters, photos, stories, garden updates, and Ludo appear here — your parent's private companion chats always stay private."}
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 p-1.5 rounded-[18px] bg-[#F7F5F2]">
        {tabs.map(({ id, bn, en, icon: Icon, badge }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`min-h-[44px] px-4 rounded-[14px] text-[15px] font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === id
                ? "bg-white text-[#FF5900] shadow-[0_4px_14px_rgba(255,89,0,0.14)] ring-1 ring-[#FFE0C8]"
                : "text-[#4D4D4D] hover:text-[#191919] hover:bg-white/70"
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{isBn ? bn : en}</span>
            {typeof badge === "number" && badge > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-[12px] font-bold ${
                  activeTab === id
                    ? "bg-[#FFF1E6] text-[#FF5900]"
                    : "bg-white text-[#626262]"
                }`}
              >
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeTab === "letters" && (
        <FamilyLettersPanel
          hub={hub}
          lang={lang}
          defaultOpenComposer
          onSendLetter={sendLetter}
          onPatchLetter={patchLetter}
          onReplyLetter={replyToLetter}
        />
      )}

      {activeTab === "memories" && (
        <FamilyMemoryAlbumPanel
          hub={hub}
          lang={lang}
          onCreateAlbum={createAlbum}
          onUploadPhoto={uploadPhoto}
          onSaveVoiceStory={saveVoiceStory}
          onDeleteVoiceStory={deleteVoiceStory}
        />
      )}

      {activeTab === "garden" && (
        <BengaliFamilyGardenPanel
          hub={hub}
          lang={lang}
          onGardenAction={gardenAction}
        />
      )}

      {activeTab === "ludo" && (
        <FamilyLudoGame
          embedded
          lang={lang}
          viewerId={hub.viewerId}
          rooms={hub.activeLudoRooms}
          familyMembers={hub.familyMembers}
          onCreateLudo={createLudo}
          onJoinLudo={joinLudo}
          onPlayLudoAction={playLudoAction}
        />
      )}
    </section>
  );
}
