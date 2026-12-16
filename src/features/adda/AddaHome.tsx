"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BookHeart,
  Flower2,
  Gamepad2,
  Home,
  Mail,
  MessageCircleHeart,
  Radio,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import type { AddaSectionId } from "@/lib/domain/adda-types";
import { useShongi } from "@/lib/store";
import styles from "./AddaTheme.module.css";
import { BengaliFamilyGardenPanel } from "./BengaliFamilyGardenPanel";
import { FamilyLettersPanel } from "./FamilyLettersPanel";
import { FamilyMemoryAlbumPanel } from "./FamilyMemoryAlbumPanel";
import { GamesCourtyard } from "./games/GamesCourtyard";
import { LeisureRadioPanel } from "./LeisureRadioPanel";
import { LivingVerandaScene } from "./LivingVerandaScene";
import { MemorySettingsPanel } from "./MemorySettingsPanel";
import { useAddaHub } from "./useAddaHub";
import { VoiceConversationExperience } from "./VoiceConversationExperience";

function mapQueryToSection(tabParam: string | null): AddaSectionId {
  switch (tabParam) {
    case "adda":
    case "companion":
    case "talk":
      return "adda";
    case "courtyard":
    case "care":
    case "games":
    case "activities":
      return "courtyard";
    case "leisure":
    case "radio":
      return "leisure";
    case "memories":
    case "album":
      return "memories";
    case "letters":
      return "letters";
    case "garden":
      return "garden";
    case "memory-settings":
    case "settings":
      return "memory-settings";
    default:
      return "veranda";
  }
}

export function AddaHome() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const querySection = useMemo(() => mapQueryToSection(tabParam), [tabParam]);
  const [override, setOverride] = useState<{
    forParam: string | null;
    section: AddaSectionId;
  } | null>(null);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => {
      clearTimeout(init);
      clearInterval(interval);
    };
  }, []);

  const activeSection: AddaSectionId =
    override && override.forParam === tabParam
      ? override.section
      : querySection;

  const { state } = useShongi();
  const lang = state.profile.language;
  const isBn = lang === "bn";

  const {
    hub,
    loading,
    error,
    refreshHub,
    updatePreferences,
    saveMemory,
    patchMemory,
    deleteMemory,
    createAlbum,
    uploadPhoto,
    saveVoiceStory,
    deleteVoiceStory,
    sendLetter,
    patchLetter,
    replyToLetter,
    gardenAction,
    recordGameProgress,
    createLudo,
    joinLudo,
    playLudoAction,
    saveLeisureState,
  } = useAddaHub();

  function navigateSection(section: AddaSectionId) {
    setOverride({ forParam: tabParam, section });
  }

  const primaryTabs: {
    id: AddaSectionId;
    bn: string;
    en: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "veranda", bn: "বারান্দা", en: "Veranda", icon: Home },
    { id: "adda", bn: "আড্ডা", en: "Adda", icon: MessageCircleHeart },
    { id: "courtyard", bn: "উঠান", en: "Courtyard", icon: Gamepad2 },
    { id: "leisure", bn: "অবসর", en: "Leisure", icon: Radio },
    { id: "memories", bn: "স্মৃতি", en: "Memories", icon: BookHeart },
  ];

  return (
    <AppShell>
      <div className={`${styles.addaRoot} space-y-5`}>
        {/* Clean Internal Adda Navigation (4 primary spaces + Veranda + quick utility pills) */}
        <nav
          aria-label={isBn ? "আড্ডার বিভাগ" : "Adda sections"}
          className="rounded-[24px] bg-[#FFFDF7] border border-[#E7DCC8] p-2.5 shadow-xs space-y-2.5"
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {primaryTabs.map(({ id, bn, en, icon: Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateSection(id)}
                  aria-current={active ? "page" : undefined}
                  className={`min-h-[48px] px-4 rounded-2xl text-[16px] sm:text-[17px] font-semibold inline-flex items-center gap-2 transition-colors ${
                    active
                      ? "bg-[#285943] text-[#FFF8ED] shadow-xs"
                      : "bg-[#FFF8ED] text-[#243B30] hover:bg-[#EFE6D4]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{isBn ? bn : en}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EFE5D3]">
            <button
              type="button"
              onClick={() => navigateSection("letters")}
              className={`min-h-[42px] px-3.5 rounded-full text-[14px] font-semibold inline-flex items-center gap-1.5 border ${
                activeSection === "letters"
                  ? "bg-[#C65D36] text-[#FFFDF7] border-[#C65D36]"
                  : "bg-[#FFF8ED] text-[#243B30] border-[#E7DCC8] hover:border-[#C65D36]"
              }`}
            >
              <Mail className="w-4 h-4" />
              <span>{isBn ? "আজকের চিঠি" : "Letters"}</span>
              {hub && hub.unreadLettersCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#E9B65B] text-[#243B30] text-[12px] font-bold">
                  {hub.unreadLettersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateSection("garden")}
              className={`min-h-[42px] px-3.5 rounded-full text-[14px] font-semibold inline-flex items-center gap-1.5 border ${
                activeSection === "garden"
                  ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                  : "bg-[#FFF8ED] text-[#243B30] border-[#E7DCC8] hover:border-[#285943]"
              }`}
            >
              <Flower2 className="w-4 h-4 text-[#285943]" />
              <span>{isBn ? "আমাদের বাগান" : "Family Garden"}</span>
            </button>

            <button
              type="button"
              onClick={() => navigateSection("memory-settings")}
              className={`min-h-[42px] px-3.5 rounded-full text-[14px] font-semibold inline-flex items-center gap-1.5 border ${
                activeSection === "memory-settings"
                  ? "bg-[#73533E] text-[#FFF8ED] border-[#73533E]"
                  : "bg-[#FFF8ED] text-[#536451] border-[#E7DCC8] hover:border-[#73533E]"
              }`}
            >
              <Settings2 className="w-4 h-4" />
              <span>{isBn ? "সঙ্গী ও স্মৃতি" : "Companion & Memory"}</span>
            </button>
          </div>
        </nav>

        {/* Loading / Offline / Error States */}
        {loading && !hub && (
          <div className={`${styles.paperSurface} rounded-[28px] p-10 text-center space-y-2`}>
            <p className={`${styles.headingSerif} text-[22px] font-bold text-[#243B30]`}>
              {isBn ? "আপনার বারান্দা সাজানো হচ্ছে..." : "Opening your peaceful veranda..."}
            </p>
            <p className="text-[16px] text-[#536451]">
              {isBn ? "একটু অপেক্ষা করুন" : "Just a gentle moment"}
            </p>
          </div>
        )}

        {error && !hub && (
          <div
            role="alert"
            className="rounded-[24px] bg-[#FCECE0] border border-[#E0A588] p-6 text-center space-y-3"
          >
            <p className="text-[18px] font-semibold text-[#8E351B]">{error}</p>
            <button
              type="button"
              onClick={() => void refreshHub()}
              className={`${styles.terracottaBtn} min-h-[50px] px-6 rounded-2xl text-[16px] font-semibold inline-flex items-center gap-2`}
            >
              <RefreshCw className="w-4 h-4" />
              <span>{isBn ? "আবার চেষ্টা করুন" : "Try Again"}</span>
            </button>
          </div>
        )}

        {/* Active Adda Section */}
        {hub && (
          <>
            {activeSection === "veranda" && (
              <LivingVerandaScene
                hub={hub}
                lang={lang}
                nowMs={nowMs}
                onNavigate={navigateSection}
                onUpdatePrefs={updatePreferences}
                onOpenCompanionPrefs={() => navigateSection("memory-settings")}
              />
            )}

            {activeSection === "adda" && (
              <VoiceConversationExperience
                hub={hub}
                lang={lang}
                onOpenMemorySettings={() => navigateSection("memory-settings")}
                onDeleteSavedMemory={(id) => deleteMemory(id)}
                onRefreshHub={refreshHub}
              />
            )}

            {activeSection === "courtyard" && (
              <GamesCourtyard
                hub={hub}
                lang={lang}
                onRecordProgress={recordGameProgress}
                onGardenAction={gardenAction}
                onCreateLudo={createLudo}
                onJoinLudo={joinLudo}
                onPlayLudoAction={playLudoAction}
              />
            )}

            {activeSection === "leisure" && (
              <LeisureRadioPanel
                hub={hub}
                lang={lang}
                onSaveLeisureState={saveLeisureState}
              />
            )}

            {activeSection === "memories" && (
              <FamilyMemoryAlbumPanel
                hub={hub}
                lang={lang}
                onCreateAlbum={createAlbum}
                onUploadPhoto={uploadPhoto}
                onSaveVoiceStory={saveVoiceStory}
                onDeleteVoiceStory={deleteVoiceStory}
              />
            )}

            {activeSection === "letters" && (
              <FamilyLettersPanel
                hub={hub}
                lang={lang}
                onSendLetter={sendLetter}
                onPatchLetter={patchLetter}
                onReplyLetter={replyToLetter}
              />
            )}

            {activeSection === "garden" && (
              <BengaliFamilyGardenPanel
                hub={hub}
                lang={lang}
                onGardenAction={gardenAction}
              />
            )}

            {activeSection === "memory-settings" && (
              <MemorySettingsPanel
                hub={hub}
                lang={lang}
                onUpdatePrefs={updatePreferences}
                onSaveMemory={saveMemory}
                onPatchMemory={patchMemory}
                onDeleteMemory={deleteMemory}
              />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
