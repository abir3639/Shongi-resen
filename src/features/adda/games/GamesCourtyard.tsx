"use client";

import React, { Suspense, lazy, useState } from "react";
import { Users } from "lucide-react";
import type {
  AddaHubPayload,
  BengaliFlowerVariety,
  CourtyardGameKey,
  LudoRoomRecord,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "../AddaTheme.module.css";

// Lazy-loaded courtyard games so game bundles never bloat the Adda homepage
const AamKuranoGame = lazy(() => import("./AamKuranoGame"));
const HateBajareGame = lazy(() => import("./HateBajareGame"));
const PuronoSurGame = lazy(() => import("./PuronoSurGame"));
const ProbaderAshorGame = lazy(() => import("./ProbaderAshorGame"));
const AmaderGramGame = lazy(() => import("./AmaderGramGame"));
const GhuriUtshobGame = lazy(() => import("./GhuriUtshobGame"));
const RannaghorGame = lazy(() => import("./RannaghorGame"));
const ChobirMelaGame = lazy(() => import("./ChobirMelaGame"));
const FamilyLudoGame = lazy(() => import("./FamilyLudoGame"));
const FulerBaganGame = lazy(() => import("./FulerBaganGame"));

interface GameCatalogItem {
  key: CourtyardGameKey;
  bn: string;
  en: string;
  descBn: string;
  descEn: string;
  tint: string;
  badgeBn?: string;
  badgeEn?: string;
}

const COURTYARD_GAMES: GameCatalogItem[] = [
  {
    key: "ludo",
    bn: "লুডু",
    en: "Family Ludo",
    descBn: "পরিবার, পাশাপাশি বা কম্পিউটারের সাথে চেনা লুডু",
    descEn: "Classic Ludo with family remotely, locally, or vs Computer",
    tint: "#FFF3E8",
    badgeBn: "পরিবারের সাথে",
    badgeEn: "Multiplayer",
  },
  {
    key: "aam_kurano",
    bn: "আম কুড়ানো",
    en: "Aam Kurano",
    descBn: "বাংলার আমবাগানে পাকা আম ঝুড়িতে তুলুন",
    descEn: "Gather ripe golden mangoes from the Bengali orchard",
    tint: "#FFFFFF",
  },
  {
    key: "hate_bajare",
    bn: "হাটে বাজারে",
    en: "Hate Bajare",
    descBn: "বাজারের ফর্দ মনে রেখে থলে ভরে নিন",
    descEn: "Remember familiar Bangladeshi bazaar items",
    tint: "#FFF9F4",
  },
  {
    key: "probader_ashor",
    bn: "প্রবাদের আসর",
    en: "Probader Ashor",
    descBn: "বাংলার চিরচেনা প্রবাদ-প্রবচন সম্পূর্ণ করুন",
    descEn: "Complete timeless Bengali proverbs with warm meanings",
    tint: "#FFFFFF",
  },
  {
    key: "purono_sur",
    bn: "পুরোনো দিনের সুর",
    en: "Purono Diner Sur",
    descBn: "ভাটিয়ালি, বাউল ও সাঁঝের বাঁশির সুর চিনুন",
    descEn: "Recognize nostalgic Bengali folk-inspired melodies",
    tint: "#FFF7F0",
  },
  {
    key: "amader_gram",
    bn: "আমাদের গ্রাম",
    en: "Amader Gram",
    descBn: "শান্ত গ্রামের দুটি ছবির ৫টি অমিল খুঁজুন",
    descEn: "Spot gentle differences in a Bengali village painting",
    tint: "#FFFFFF",
  },
  {
    key: "ghuri_utshob",
    bn: "ঘুড়ি উৎসব",
    en: "Ghuri Utshob",
    descBn: "বিকেলের আকাশে রঙিন ঘুড়ি ওড়ানোর আনন্দ",
    descEn: "Lift colorful Bengali kites into the golden sky",
    tint: "#FFF5EC",
  },
  {
    key: "rannaghor",
    bn: "রান্নাঘর",
    en: "Rannaghor",
    descBn: "খিচুড়ি, পায়েস ও পিঠার উপকরণ সাজান",
    descEn: "Match traditional ingredients for beloved Bengali dishes",
    tint: "#FFFFFF",
  },
  {
    key: "chobir_mela",
    bn: "ছবির মেলা",
    en: "Chobir Mela",
    descBn: "পরিবারের ছবি ও বাংলার নকশায় জোড়া মেলানো",
    descEn: "Gentle memory pairs with family photos & watercolor art",
    tint: "#FFF8F2",
  },
  {
    key: "fuler_bagan",
    bn: "ফুলের বাগান",
    en: "Fuler Bagan",
    descBn: "বীজ বুনে ফুল ফোটান ও পারিবারিক বাগানে লাগান",
    descEn: "Nurture flower seeds into your Shared Family Garden",
    tint: "#FFFFFF",
    badgeBn: "বাগানের সাথে যুক্ত",
    badgeEn: "Linked to Garden",
  },
];

function GameEmblemSvg({ gameKey }: { gameKey: CourtyardGameKey }) {
  switch (gameKey) {
    case "ludo":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <rect x="6" y="6" width="36" height="36" rx="8" fill="#FFFDF7" stroke="#73533E" strokeWidth="2" />
          <rect x="9" y="9" width="13" height="13" rx="3" fill="#285943" />
          <rect x="26" y="9" width="13" height="13" rx="3" fill="#C65D36" />
          <rect x="9" y="26" width="13" height="13" rx="3" fill="#E9B65B" />
          <rect x="26" y="26" width="13" height="13" rx="3" fill="#8FBDC2" />
          <circle cx="24" cy="24" r="4" fill="#FFFDF7" stroke="#73533E" strokeWidth="1.5" />
        </svg>
      );
    case "aam_kurano":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <path d="M24 8 Q29 4 34 9" stroke="#285943" strokeWidth="2.5" fill="none" />
          <path d="M23 12 C13 14 12 29 18 38 C23 44 33 42 36 33 C39 24 33 12 23 12 Z" fill="#F0B13D" stroke="#73533E" strokeWidth="1.5" />
        </svg>
      );
    case "hate_bajare":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <path d="M10 18 L38 18 L34 40 L14 40 Z" fill="#C99655" stroke="#73533E" strokeWidth="1.8" />
          <path d="M17 18 Q24 8 31 18" stroke="#73533E" strokeWidth="2.5" fill="none" />
          <circle cx="20" cy="24" r="4" fill="#D9533F" />
          <circle cx="28" cy="24" r="4" fill="#4D8A4D" />
        </svg>
      );
    case "purono_sur":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <circle cx="24" cy="28" r="11" fill="#D99B58" stroke="#73533E" strokeWidth="2" />
          <line x1="24" y1="7" x2="24" y2="28" stroke="#73533E" strokeWidth="3" />
          <circle cx="24" cy="9" r="3" fill="#C65D36" />
        </svg>
      );
    case "probader_ashor":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <rect x="8" y="10" width="32" height="28" rx="6" fill="#FFFDF7" stroke="#73533E" strokeWidth="1.8" />
          <line x1="14" y1="19" x2="34" y2="19" stroke="#285943" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="14" y1="26" x2="29" y2="26" stroke="#C65D36" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="14" y1="32" x2="24" y2="32" stroke="#E9B65B" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case "amader_gram":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <circle cx="34" cy="14" r="5" fill="#E9B65B" />
          <polygon points="10,26 22,16 34,26" fill="#C65D36" />
          <rect x="14" y="26" width="16" height="12" fill="#E9D6B5" stroke="#73533E" strokeWidth="1.4" />
          <ellipse cx="26" cy="40" rx="16" ry="4" fill="#8FBDC2" />
        </svg>
      );
    case "ghuri_utshob":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <polygon points="24,6 39,21 24,36 9,21" fill="#C65D36" stroke="#FFFDF7" strokeWidth="1.8" />
          <line x1="24" y1="6" x2="24" y2="36" stroke="#F6D78F" strokeWidth="1.6" />
          <path d="M24 36 Q19 42 26 45" stroke="#73533E" strokeWidth="1.6" fill="none" />
        </svg>
      );
    case "rannaghor":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <ellipse cx="24" cy="30" rx="14" ry="10" fill="#B86B43" stroke="#73533E" strokeWidth="1.8" />
          <rect x="14" y="19" width="20" height="5" rx="2.5" fill="#73533E" />
          <path d="M19 15 Q20 10 22 14 M26 14 Q28 9 29 14" stroke="#C65D36" strokeWidth="1.8" fill="none" />
        </svg>
      );
    case "chobir_mela":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <rect x="8" y="12" width="22" height="24" rx="5" fill="#285943" />
          <rect x="18" y="14" width="22" height="24" rx="5" fill="#FFFDF7" stroke="#C65D36" strokeWidth="1.8" />
          <circle cx="29" cy="24" r="5" fill="#E9B65B" />
        </svg>
      );
    case "fuler_bagan":
      return (
        <svg viewBox="0 0 48 48" className="w-12 h-12" aria-hidden="true">
          <line x1="24" y1="22" x2="24" y2="40" stroke="#285943" strokeWidth="3" />
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse key={deg} cx="24" cy="14" rx="4.5" ry="7.5" transform={`rotate(${deg} 24 20)`} fill="#E9B65B" />
          ))}
          <circle cx="24" cy="20" r="4.5" fill="#C65D36" />
        </svg>
      );
  }
}

export function GamesCourtyard({
  hub,
  lang,
  onRecordProgress,
  onGardenAction,
  onCreateLudo,
  onJoinLudo,
  onPlayLudoAction,
  initialGame = null,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  onRecordProgress: (input: {
    gameKey: CourtyardGameKey;
    score?: number;
    difficulty?: "easy" | "medium" | "relaxed";
    activeSeconds?: number;
    completed?: boolean;
  }) => Promise<void>;
  onGardenAction: (input: {
    actionKind: "plant" | "water" | "send_flower" | "send_butterfly" | "decorate";
    variety?: BengaliFlowerVariety;
    messageText?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  onCreateLudo: (input: {
    mode: "family" | "local" | "computer";
    invitedUserId?: string | null;
    localGuestName?: string;
  }) => Promise<LudoRoomRecord>;
  onJoinLudo: (roomIdOrCode: string) => Promise<LudoRoomRecord>;
  onPlayLudoAction: (input: {
    roomId: string;
    action: "roll" | "move";
    tokenId?: number;
    idempotencyKey?: string;
  }) => Promise<LudoRoomRecord>;
  initialGame?: CourtyardGameKey | null;
}) {
  const isBn = lang === "bn";
  const [activeGame, setActiveGame] = useState<CourtyardGameKey | null>(
    initialGame
  );

  if (activeGame) {
    return (
      <Suspense
        fallback={
          <div className={`${styles.paperSurface} rounded-[28px] p-10 text-center text-[18px] text-[#536451]`}>
            {isBn ? "খেলার উঠান সাজানো হচ্ছে..." : "Preparing your courtyard game..."}
          </div>
        }
      >
        {activeGame === "aam_kurano" && (
          <AamKuranoGame
            lang={lang}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "hate_bajare" && (
          <HateBajareGame
            lang={lang}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "purono_sur" && (
          <PuronoSurGame
            lang={lang}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "probader_ashor" && (
          <ProbaderAshorGame
            lang={lang}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "amader_gram" && (
          <AmaderGramGame
            lang={lang}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "ghuri_utshob" && (
          <GhuriUtshobGame
            lang={lang}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "rannaghor" && (
          <RannaghorGame
            lang={lang}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "chobir_mela" && (
          <ChobirMelaGame
            lang={lang}
            photos={hub.photos}
            onExit={() => setActiveGame(null)}
            onRecordProgress={onRecordProgress}
          />
        )}
        {activeGame === "ludo" && (
          <FamilyLudoGame
            lang={lang}
            viewerId={hub.viewerId}
            rooms={hub.activeLudoRooms}
            familyMembers={hub.familyMembers}
            onCreateLudo={onCreateLudo}
            onJoinLudo={onJoinLudo}
            onPlayLudoAction={onPlayLudoAction}
            onExit={() => setActiveGame(null)}
          />
        )}
        {activeGame === "fuler_bagan" && (
          <FulerBaganGame
            lang={lang}
            onGardenAction={onGardenAction}
            onRecordProgress={onRecordProgress}
            onExit={() => setActiveGame(null)}
          />
        )}
      </Suspense>
    );
  }

  return (
    <div className="space-y-5">
      {/* Warm Courtyard Intro Header */}
      <div className={`${styles.paperSurface} rounded-[28px] p-5 sm:p-6`}>
        <h2
          className={`${styles.headingSerif} text-[26px] sm:text-[30px] font-bold text-[#191919]`}
        >
          {isBn ? "খেলার উঠান" : "The Games Courtyard"}
        </h2>
        <p className="text-[17px] text-[#626262] mt-1">
          {isBn
            ? "কোনো তাড়া বা কঠিন নিয়ম নেই — মন ভালো রাখার ১০টি চেনা বাঙালি খেলা।"
            : "No rush or stressful timers — 10 warm, nostalgic Bengali games for joyful afternoons."}
        </p>

        {/* Active Remote Family Ludo Banner if any room exists */}
        {hub.activeLudoRooms.length > 0 && (
          <div className="mt-4 rounded-[20px] bg-white border-2 border-[#FFBB82] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Users className="w-6 h-6 text-[#FF5900] shrink-0" />
              <div>
                <p className="text-[16px] font-bold text-[#191919]">
                  {isBn
                    ? `লুডু খেলার বোর্ড অপেক্ষা করছে (${hub.activeLudoRooms.length}টি)`
                    : `${hub.activeLudoRooms.length} active Ludo match ready to continue`}
                </p>
                <p className="text-[14px] text-[#626262]">
                  {isBn
                    ? hub.activeLudoRooms[0].state.lastEventBn
                    : hub.activeLudoRooms[0].state.lastEventEn}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveGame("ludo")}
              className={`${styles.terracottaBtn} min-h-[48px] px-5 rounded-2xl text-[16px] font-semibold cursor-pointer`}
            >
              {isBn ? "লুডু বোর্ডে যান" : "Open Ludo"}
            </button>
          </div>
        )}
      </div>

      {/* 10 Nostalgic Bengali Games Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {COURTYARD_GAMES.map((game) => {
          const prog = hub.gameProgress.find((p) => p.gameKey === game.key);
          return (
            <button
              key={game.key}
              type="button"
              data-testid={
                game.key === "chobir_mela"
                  ? "game-card-cards"
                  : `game-card-${game.key}`
              }
              onClick={() => setActiveGame(game.key)}
              style={{ backgroundColor: game.tint }}
              className="rounded-[24px] p-5 border border-[#EFE3D6] text-left flex flex-col justify-between gap-4 hover:border-[#FF5900] hover:-translate-y-0.5 hover:shadow-[0_12px_26px_rgba(255,89,0,0.1)] transition-all shadow-[0_4px_16px_rgba(25,25,25,0.03)] min-h-[168px] cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-14 h-14 rounded-2xl bg-[#FFF6EE] border border-[#F6DFC9] flex items-center justify-center shrink-0">
                  <GameEmblemSvg gameKey={game.key} />
                </div>
                {game.badgeBn && (
                  <span className="px-3 py-1 rounded-full bg-[#FF5900] text-white text-[13px] font-semibold">
                    {isBn ? game.badgeBn : game.badgeEn}
                  </span>
                )}
              </div>

              <div>
                <h3
                  className={`${styles.headingSerif} text-[22px] font-bold text-[#191919]`}
                >
                  {isBn ? game.bn : game.en}
                </h3>
                <p className="text-[15px] text-[#626262] mt-1 leading-snug">
                  {isBn ? game.descBn : game.descEn}
                </p>
              </div>

              <div className="flex items-center justify-between text-[14px] font-semibold text-[#FF5900] pt-1 border-t border-[#F0E3D6]">
                <span>
                  {prog && prog.sessionsPlayed > 0
                    ? isBn
                      ? `${prog.sessionsPlayed} বার খেলেছেন`
                      : `Played ${prog.sessionsPlayed}×`
                    : isBn
                      ? "খেলতে ট্যাপ করুন"
                      : "Tap to play"}
                </span>
                <span aria-hidden="true">→</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
