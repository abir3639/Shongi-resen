"use client";

import React, { useEffect, useMemo, useRef } from "react";
import {
  CloudRain,
  Coffee,
  Flower2,
  Gamepad2,
  Image as ImageIcon,
  LayoutList,
  Mail,
  Moon,
  PauseCircle,
  Radio,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  AddaHubPayload,
  AddaPreferences,
  AddaSectionId,
  ResolvedAtmosphere,
  VerandaAtmosphere,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";
import { COMPANION_META, CompanionCharacter } from "./CompanionCharacter";

export function resolveVerandaAtmosphere(
  override: VerandaAtmosphere,
  timezone: string,
  nowMs: number
): ResolvedAtmosphere {
  if (override !== "auto") return override;
  const hour =
    nowMs > 0
      ? Number(
          new Intl.DateTimeFormat("en-GB", {
            hour: "2-digit",
            hour12: false,
            timeZone: timezone || "Asia/Dhaka",
          }).format(new Date(nowMs))
        )
      : 9;
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 16) return "afternoon";
  if (hour >= 16 && hour < 19) return "evening";
  return "night";
}

export function buildVerandaGreeting(
  atmosphere: ResolvedAtmosphere,
  name: string,
  lang: AppLanguage
): { line1: string; line2: string } {
  const isBn = lang === "bn";
  const safeName = name.trim() || (isBn ? "আপনি" : "Friend");

  if (atmosphere === "rainy") {
    return isBn
      ? {
          line1: `বৃষ্টিভেজা সুন্দর দিন, ${safeName}।`,
          line2: "এক কাপ গরম চায়ের সাথে একটু গল্প করবেন?",
        }
      : {
          line1: `A peaceful rainy moment, ${safeName}.`,
          line2: "Would you like some warm tea and quiet conversation?",
        };
  }
  if (atmosphere === "morning") {
    return isBn
      ? {
          line1: `শুভ সকাল, ${safeName}।`,
          line2: "আজকের সকালটা কেমন কাটছে?",
        }
      : {
          line1: `Good morning, ${safeName}.`,
          line2: "How is your morning unfolding today?",
        };
  }
  if (atmosphere === "afternoon") {
    return isBn
      ? {
          line1: `দুপুরের খাবার খেয়েছেন, ${safeName}?`,
          line2: "চলুন, বারান্দায় বসে একটু গল্প করি।",
        }
      : {
          line1: `Have you had a restful lunch, ${safeName}?`,
          line2: "Let us sit on the veranda and chat for a while.",
        };
  }
  if (atmosphere === "evening") {
    return isBn
      ? {
          line1: `শুভ সন্ধ্যা, ${safeName}।`,
          line2: "চলুন, এক কাপ চায়ের সাথে একটু গল্প করি।",
        }
      : {
          line1: `Good evening, ${safeName}.`,
          line2: "Shall we share a quiet evening chat over tea?",
        };
  }
  return isBn
    ? {
        line1: `আজকের দিনটা কেমন কাটলো, ${safeName}?`,
        line2: "ঘুমানোর আগে একটু গল্প করবেন?",
      }
    : {
        line1: `How was your day, ${safeName}?`,
        line2: "Would you like a gentle story or chat before rest?",
      };
}

interface VerandaHotspotItem {
  id: string;
  target: AddaSectionId;
  labelBn: string;
  labelEn: string;
  subBn: string;
  subEn: string;
  posClass: string;
  badgeCount?: number;
  icon: React.ComponentType<{ className?: string }>;
}

export function LivingVerandaScene({
  hub,
  lang,
  nowMs,
  onNavigate,
  onUpdatePrefs,
  onOpenCompanionPrefs,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  nowMs: number;
  onNavigate: (section: AddaSectionId) => void;
  onUpdatePrefs: (patch: Partial<AddaPreferences>) => Promise<unknown>;
  onOpenCompanionPrefs: () => void;
}) {
  const isBn = lang === "bn";
  const prefs = hub.preferences;
  const atmosphere = resolveVerandaAtmosphere(
    prefs.atmosphereOverride,
    hub.timezone,
    nowMs
  );
  const displayName = prefs.preferredAddress || hub.viewerName;
  const greeting = buildVerandaGreeting(atmosphere, displayName, lang);
  const compMeta = COMPANION_META[prefs.companionId];
  const isNight = atmosphere === "night";

  // Optional gentle Web Audio rain ambience (NEVER autoplays — user clicks Sound toggle explicitly)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    const shouldPlayRain =
      atmosphere === "rainy" && prefs.ambientSoundEnabled;

    if (!shouldPlayRain) {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        gainRef.current = null;
      }
      return;
    }

    if (typeof window === "undefined" || audioCtxRef.current) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        output[i] = (b0 + b1 + b2) * 0.14;
      }
      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 650;

      const gain = ctx.createGain();
      gain.gain.value = 0.16;

      whiteNoise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      whiteNoise.start(0);

      audioCtxRef.current = ctx;
      gainRef.current = gain;
    } catch {
      // ignore autoplay restriction cleanly
    }

    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [atmosphere, prefs.ambientSoundEnabled]);

  const objects: VerandaHotspotItem[] = useMemo(
    () => [
      {
        id: "teacup",
        target: "adda",
        labelBn: "একটু আড্ডা দিই",
        labelEn: "Tea & Adda Chat",
        subBn: `${compMeta.nameBn}-এর সাথে গল্প ও কথা`,
        subEn: `Voice chat with ${compMeta.nameEn}`,
        posClass: "md:left-[39%] md:top-[77%]",
        icon: Coffee,
      },
      {
        id: "radio",
        target: "leisure",
        labelBn: "গল্প ও গান",
        labelEn: "Stories & Radio",
        subBn: "বাংলা গল্প, কবিতা ও অবসর",
        subEn: "Bengali stories, poems & audio",
        posClass: "md:left-[11%] md:top-[41%]",
        icon: Radio,
      },
      {
        id: "album",
        target: "memories",
        labelBn: "স্মৃতির অ্যালবাম",
        labelEn: "Memory Album",
        subBn: "পরিবারের ছবি ও গল্পের রেকর্ডিং",
        subEn: "Family photos & voice stories",
        posClass: "md:left-[54%] md:top-[45%]",
        badgeCount: hub.photos.length > 0 ? hub.photos.length : undefined,
        icon: ImageIcon,
      },
      {
        id: "gameboard",
        target: "courtyard",
        labelBn: "খেলার উঠান",
        labelEn: "Games Courtyard",
        subBn: "লুডু, আম কুড়ানো, প্রবাদ ও আরও খেলা",
        subEn: "Ludo, mango orchard, proverbs & more",
        posClass: "md:left-[8%] md:top-[82%]",
        icon: Gamepad2,
      },
      {
        id: "flowerpot",
        target: "garden",
        labelBn: "আমাদের বাগান",
        labelEn: "Family Garden",
        subBn: "সবাই মিলে ফুল লাগাই ও পানি দিই",
        subEn: "Grow Bengali flowers together",
        posClass: "md:right-[3%] md:top-[80%]",
        badgeCount: hub.garden.plants.length || undefined,
        icon: Flower2,
      },
      {
        id: "letterbox",
        target: "letters",
        labelBn: "আজকের চিঠি",
        labelEn: "Letters From Home",
        subBn:
          hub.unreadLettersCount > 0
            ? `${hub.unreadLettersCount}টি নতুন চিঠি এসেছে!`
            : "পরিবারের চিঠি ও ভয়েস নোট",
        subEn:
          hub.unreadLettersCount > 0
            ? `${hub.unreadLettersCount} new letter(s) waiting!`
            : "Family letters & voice notes",
        posClass: "md:right-[7%] md:top-[22%]",
        badgeCount: hub.unreadLettersCount || undefined,
        icon: Mail,
      },
      {
        id: "companion",
        target: "memory-settings",
        labelBn: compMeta.nameBn,
        labelEn: compMeta.nameEn,
        subBn: "সঙ্গী বদলান ও স্মৃতি সেটিংস",
        subEn: "Companion & memory settings",
        posClass: "md:left-[50%] md:top-[16%]",
        icon: Sparkles,
      },
    ],
    [compMeta.nameBn, compMeta.nameEn, hub.garden.plants.length, hub.photos.length, hub.unreadLettersCount]
  );

  const skyClass =
    atmosphere === "morning"
      ? styles.skyMorning
      : atmosphere === "afternoon"
        ? styles.skyAfternoon
        : atmosphere === "evening"
          ? styles.skyEvening
          : atmosphere === "night"
            ? styles.skyNight
            : styles.skyRainy;

  const atmospheres: {
    id: VerandaAtmosphere;
    labelBn: string;
    labelEn: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "auto", labelBn: "স্বয়ংক্রিয়", labelEn: "Auto", Icon: Sparkles },
    { id: "morning", labelBn: "সকাল", labelEn: "Morning", Icon: Sunrise },
    { id: "afternoon", labelBn: "দুপুর", labelEn: "Afternoon", Icon: Sun },
    { id: "evening", labelBn: "সন্ধ্যা", labelEn: "Evening", Icon: Sunset },
    { id: "night", labelBn: "রাত", labelEn: "Night", Icon: Moon },
    { id: "rainy", labelBn: "বৃষ্টি", labelEn: "Rainy", Icon: CloudRain },
  ];

  // =========================================================================
  // SIMPLE VIEW MODE — Large Illustrated Accessible List (100% feature parity)
  // =========================================================================
  if (prefs.viewMode === "simple") {
    return (
      <section
        data-testid="veranda-simple-view"
        className={`${styles.paperSurface} rounded-[28px] p-5 sm:p-7 space-y-6`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <CompanionCharacter
              companionId={prefs.companionId}
              state={isNight ? "resting" : "greeting"}
              size="md"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-bold text-[#C65D36]">
                {isBn ? "দূরে থেকেও, কাছেই।" : "Far from home, close at heart."}
              </p>
              <h2
                className={`${styles.headingSerif} text-2xl sm:text-3xl font-bold text-[#243B30]`}
              >
                {greeting.line1}
              </h2>
              <p className="text-lg text-[#536451]">{greeting.line2}</p>
            </div>
          </div>

          <button
            type="button"
            data-testid="switch-to-veranda-view-btn"
            onClick={() => void onUpdatePrefs({ viewMode: "veranda" })}
            className="min-h-12 px-4 rounded-2xl bg-white border border-[#D8CCB7] text-sm font-bold text-[#243B30] inline-flex items-center gap-2 cursor-pointer"
          >
            <Sun className="h-4 w-4 text-[#C65D36]" />
            <span>{isBn ? "বারান্দা দৃশ্য দেখুন" : "Veranda View"}</span>
          </button>
        </div>

        {/* Unread letter gentle banner */}
        {hub.unreadLettersCount > 0 && (
          <button
            type="button"
            onClick={() => onNavigate("letters")}
            className="w-full min-h-16 rounded-[22px] bg-[#FFF2DF] border-2 border-[#E9B65B] p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Mail className="h-7 w-7 text-[#C65D36] shrink-0" />
              <div>
                <p className="font-bold text-lg text-[#243B30]">
                  {isBn
                    ? "আপনার জন্য একটি চিঠি এসেছে!"
                    : "A letter from family has arrived!"}
                </p>
                <p className="text-sm text-[#536451]">
                  {isBn
                    ? `${hub.unreadLettersCount}টি নতুন চিঠি পড়তে এখানে চাপ দিন`
                    : `Tap here to open ${hub.unreadLettersCount} unread letter(s)`}
                </p>
              </div>
            </div>
          </button>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {objects.map((obj) => {
            const Icon = obj.icon;
            return (
              <button
                key={obj.id}
                type="button"
                data-testid={`simple-obj-${obj.id}`}
                onClick={() =>
                  obj.id === "companion"
                    ? onOpenCompanionPrefs()
                    : onNavigate(obj.target)
                }
                className="min-h-[82px] rounded-[22px] bg-white border-2 border-[#E7DCC8] hover:border-[#285943] p-4 flex items-center justify-between gap-3 text-left cursor-pointer shadow-xs transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="h-14 w-14 rounded-2xl bg-[#FFF4E2] text-[#285943] border border-[#EADBC3] flex items-center justify-center shrink-0">
                    <Icon className="h-7 w-7" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-lg sm:text-xl font-bold text-[#243B30] leading-snug">
                      {isBn ? obj.labelBn : obj.labelEn}
                    </p>
                    <p className="text-sm text-[#536451]">
                      {isBn ? obj.subBn : obj.subEn}
                    </p>
                  </div>
                </div>
                {obj.badgeCount !== undefined && obj.badgeCount > 0 && (
                  <span className="min-w-8 h-8 px-2.5 rounded-full bg-[#C65D36] text-white text-sm font-extrabold flex items-center justify-center shrink-0">
                    {obj.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // =========================================================================
  // SIGNATURE VERANDA VIEW — Hand-Painted Interactive Bengali Living Veranda
  // =========================================================================
  return (
    <section
      data-testid="living-veranda-scene"
      className={`${!prefs.animationsEnabled ? styles.staticMode : ""} space-y-4`}
    >
      {/* Top Greeting + View/Atmosphere Bar */}
      <div
        className={`rounded-[28px] overflow-hidden border border-[#E2D5BE] shadow-[0_14px_38px_rgba(36,59,48,0.09)] ${skyClass}`}
      >
        {/* Header Bar Inside Veranda */}
        <div className="p-4 sm:p-6 pb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <p
              className={`text-xs sm:text-sm font-bold tracking-wide ${
                isNight ? "text-[#E9B65B]" : "text-[#9B4524]"
              }`}
            >
              {isBn
                ? "জীবন্ত বারান্দা · দূরে থেকেও, কাছেই।"
                : "The Living Veranda · Close at heart, even from afar."}
            </p>
            <h2
              className={`${styles.headingSerif} text-[clamp(1.65rem,4.6vw,2.35rem)] font-bold leading-snug ${
                isNight ? "text-[#FFF8ED]" : "text-[#243B30]"
              }`}
            >
              {greeting.line1}
            </h2>
            <p
              className={`text-base sm:text-xl ${
                isNight ? "text-[#DCE9D8]" : "text-[#3C5347]"
              }`}
            >
              {greeting.line2}
            </p>
          </div>

          {/* Quick Controls: Simple View, Rain Sound (manual only), Motion Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="switch-to-simple-view-btn"
              onClick={() => void onUpdatePrefs({ viewMode: "simple" })}
              className="min-h-11 px-3.5 rounded-2xl bg-white/90 text-[#243B30] border border-[#E2D5BE] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LayoutList className="h-4 w-4 text-[#285943]" />
              <span>{isBn ? "সহজ তালিকা" : "Simple View"}</span>
            </button>

            {atmosphere === "rainy" && (
              <button
                type="button"
                onClick={() =>
                  void onUpdatePrefs({
                    ambientSoundEnabled: !prefs.ambientSoundEnabled,
                  })
                }
                aria-pressed={prefs.ambientSoundEnabled}
                className="min-h-11 px-3.5 rounded-2xl bg-white/90 text-[#243B30] border border-[#E2D5BE] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {prefs.ambientSoundEnabled ? (
                  <Volume2 className="h-4 w-4 text-[#C65D36]" />
                ) : (
                  <VolumeX className="h-4 w-4 text-[#536451]" />
                )}
                <span>{isBn ? "বৃষ্টির শব্দ" : "Rain Sound"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                void onUpdatePrefs({
                  animationsEnabled: !prefs.animationsEnabled,
                })
              }
              aria-pressed={!prefs.animationsEnabled}
              title={isBn ? "দৃশ্যের নড়াচড়া কমান" : "Toggle scene motion"}
              className="min-h-11 px-3 rounded-2xl bg-white/85 text-[#243B30] border border-[#E2D5BE] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <PauseCircle className="h-4 w-4 text-[#285943]" />
              <span className="hidden sm:inline">
                {prefs.animationsEnabled
                  ? isBn
                    ? "অ্যানিমেশন চালু"
                    : "Motion On"
                  : isBn
                    ? "স্থির দৃশ্য"
                    : "Calm Still"}
              </span>
            </button>
          </div>
        </div>

        {/* Unread Family Letter Banner directly on Veranda */}
        {hub.unreadLettersCount > 0 && (
          <div className="px-4 sm:px-6 pb-2">
            <button
              type="button"
              data-testid="veranda-unread-letter-banner"
              onClick={() => onNavigate("letters")}
              className="w-full rounded-[20px] bg-[#FFF8ED]/95 border-2 border-[#E9B65B] px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer shadow-sm"
            >
              <span className="flex items-center gap-2.5 text-sm sm:text-base font-bold text-[#243B30]">
                <Mail className={`h-5 w-5 text-[#C65D36] shrink-0 ${styles.envelopeAnim}`} />
                <span>
                  {isBn
                    ? `আপনার জন্য ${hub.unreadLettersCount}টি চিঠি এসেছে! পড়তে চাপ দিন।`
                    : `A letter from home has arrived (${hub.unreadLettersCount})! Tap to read.`}
                </span>
              </span>
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#C65D36] shrink-0">
                {isBn ? "খুলুন →" : "Open →"}
              </span>
            </button>
          </div>
        )}

        {/* Layered Watercolor Bengali Veranda Stage (Desktop Positioned Hotspots + Clean Responsive Scene) */}
        <div className="relative w-full overflow-hidden">
          <svg
            viewBox="0 0 1120 460"
            className="w-full h-[260px] sm:h-[360px] md:h-[430px] object-cover block select-none"
            role="img"
            aria-label={
              isBn
                ? "বাংলার ঐতিহ্যবাহী কাঠের বারান্দা — চায়ের কাপ, রেডিও, অ্যালবাম, খেলার বোর্ড, ফুলের টব, ডাকবাক্স ও দোয়েল পাখি"
                : "Illustrated traditional Bengali wooden veranda with teacup, radio, photo album, game board, flowerpots, letterbox and veranda companion"
            }
          >
            <defs>
              <linearGradient id="woodBeam" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#845E45" />
                <stop offset="100%" stopColor="#5D402E" />
              </linearGradient>
              <linearGradient id="verandaFloor" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F5E5CA" />
                <stop offset="100%" stopColor="#E4CEAA" />
              </linearGradient>
              <radialGradient id="sunOrb" cx="50%" cy="50%" r="50%">
                <stop
                  offset="0%"
                  stopColor={
                    isNight
                      ? "#FFFBE6"
                      : atmosphere === "evening"
                        ? "#FFD48A"
                        : "#FFF3BE"
                  }
                />
                <stop
                  offset="100%"
                  stopColor={
                    isNight
                      ? "#DCE9D8"
                      : atmosphere === "evening"
                        ? "#E98B52"
                        : "#F7D382"
                  }
                  stopOpacity="0"
                />
              </radialGradient>
            </defs>

            {/* Distant Sun / Crescent Moon */}
            {atmosphere !== "rainy" && (
              <g>
                <circle
                  cx={atmosphere === "evening" ? 860 : 240}
                  cy={atmosphere === "evening" ? 130 : 96}
                  r="76"
                  fill="url(#sunOrb)"
                  opacity="0.85"
                />
                {isNight ? (
                  <path
                    d="M242 64 A28 28 0 1 0 272 108 A22 22 0 1 1 242 64 Z"
                    fill="#FFF7D6"
                  />
                ) : (
                  <circle
                    cx={atmosphere === "evening" ? 860 : 240}
                    cy={atmosphere === "evening" ? 130 : 96}
                    r="28"
                    fill={atmosphere === "evening" ? "#F7B76B" : "#FFE69C"}
                  />
                )}
              </g>
            )}

            {/* Distant Bengali Village Trees & Palms Silhouette */}
            <path
              d="M0 248 Q120 195 250 232 Q390 175 560 226 Q730 170 900 222 Q1030 185 1120 225 L1120 300 L0 300 Z"
              fill={isNight ? "#1D382F" : atmosphere === "rainy" ? "#6D897C" : "#6F9B7B"}
              opacity="0.55"
            />
            <path
              d="M0 276 Q200 222 420 264 Q640 218 870 256 Q1010 232 1120 260 L1120 320 L0 320 Z"
              fill={isNight ? "#163026" : "#3E7054"}
              opacity="0.72"
            />

            {/* Swaying Mango Tree Leaves at Top Left */}
            <g className={styles.leafAnim}>
              <path d="M-10 0 Q70 50 155 42" stroke="#285943" strokeWidth="6" fill="none" />
              <ellipse cx="58" cy="36" rx="34" ry="12" transform="rotate(-18 58 36)" fill="#2F6B4E" />
              <ellipse cx="114" cy="48" rx="32" ry="11" transform="rotate(14 114 48)" fill="#3F7E5B" />
              <ellipse cx="152" cy="34" rx="28" ry="10" transform="rotate(-10 152 34)" fill="#285943" />
              <circle cx="94" cy="64" r="10" fill="#E9B65B" opacity="0.92" />
            </g>

            {/* Veranda Floor & Traditional Red-Ochre Border */}
            <rect x="0" y="295" width="1120" height="165" fill="url(#verandaFloor)" />
            <rect x="0" y="295" width="1120" height="10" fill="#C65D36" opacity="0.32" />

            {/* Wooden Veranda Pillars & Carved Bengali Railings */}
            <rect x="34" y="0" width="30" height="320" fill="url(#woodBeam)" />
            <rect x="1056" y="0" width="30" height="320" fill="url(#woodBeam)" />
            {/* Decorative Bengali Top Arch Lattice */}
            <path
              d="M64 32 Q220 82 390 22 Q560 76 730 22 Q900 82 1056 32"
              fill="none"
              stroke="#6D4B36"
              strokeWidth="8"
              opacity="0.75"
            />
            {/* Veranda Railing */}
            <rect x="64" y="216" width="992" height="13" rx="6" fill="#73533E" />
            <rect x="64" y="286" width="992" height="11" rx="5" fill="#73533E" />
            {[110, 170, 230, 290, 350, 410, 470, 530, 590, 650, 710, 770, 830, 890, 950, 1010].map(
              (x) => (
                <rect key={x} x={x} y="228" width="9" height="58" rx="3" fill="#8C664A" />
              )
            )}

            {/* Cane Chair (বেতের চেয়ার) on Left */}
            <g transform="translate(86, 260)">
              <path d="M16 42 C16 4 114 4 114 42 L110 92 H20 Z" fill="#D5A86E" stroke="#73533E" strokeWidth="3" />
              <ellipse cx="65" cy="92" rx="52" ry="12" fill="#E6C28F" stroke="#73533E" strokeWidth="2.5" />
              <path d="M28 100 L18 148 M102 100 L112 148" stroke="#6B4B35" strokeWidth="5" strokeLinecap="round" />
            </g>

            {/* Wooden Tea Table + Steaming Milk Tea + Bengali Newspaper + Photo Album */}
            <g transform="translate(360, 286)">
              <ellipse cx="195" cy="136" rx="178" ry="16" fill="#73533E" opacity="0.16" />
              <rect x="30" y="34" width="330" height="22" rx="11" fill="#8A6145" stroke="#5D402E" strokeWidth="2" />
              <rect x="68" y="56" width="14" height="78" rx="5" fill="#6D4B36" />
              <rect x="308" y="56" width="14" height="78" rx="5" fill="#6D4B36" />

              {/* Folded Bengali Newspaper */}
              <rect x="52" y="18" width="76" height="18" rx="4" fill="#FFFDF7" stroke="#CFC4B0" strokeWidth="1.5" />
              <line x1="62" y1="25" x2="112" y2="25" stroke="#536451" strokeWidth="2" />

              {/* Steaming Cup of Milk Tea */}
              <g transform="translate(152, -4)">
                <ellipse cx="26" cy="39" rx="28" ry="6" fill="#FFFDF7" stroke="#D2C2AA" />
                <path d="M8 10 H44 L39 36 C37 40 15 40 13 36 Z" fill="#FFF8ED" stroke="#C65D36" strokeWidth="2" />
                <ellipse cx="26" cy="11" rx="17" ry="4.5" fill="#D69E66" />
                <path d="M43 16 C52 16 52 28 41 29" fill="none" stroke="#C65D36" strokeWidth="2.5" />
                {/* Rising steam */}
                <path d="M20 4 Q16 -8 23 -18" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" className={styles.steamAnim} />
                <path d="M31 2 Q35 -10 28 -22" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" className={styles.steamAnim} style={{ animationDelay: "1.1s" }} />
              </g>

              {/* Family Photo Album */}
              <g transform="translate(244, 6)">
                <rect x="0" y="0" width="90" height="28" rx="6" fill="#285943" stroke="#1B3E2E" strokeWidth="1.8" />
                <rect x="12" y="6" width="66" height="16" rx="3" fill="#E9B65B" opacity="0.88" />
              </g>
            </g>

            {/* Traditional Wooden Bengali Radio on Left Table */}
            <g transform="translate(175, 250)">
              <rect x="0" y="12" width="110" height="68" rx="14" fill="#7D5338" stroke="#4F3322" strokeWidth="2.5" />
              <rect x="12" y="24" width="52" height="44" rx="8" fill="#EBD7B4" />
              <line x1="20" y1="34" x2="56" y2="34" stroke="#73533E" strokeWidth="2.5" />
              <line x1="20" y1="45" x2="56" y2="45" stroke="#73533E" strokeWidth="2.5" />
              <line x1="20" y1="56" x2="56" y2="56" stroke="#73533E" strokeWidth="2.5" />
              <circle cx="84" cy="36" r="9" fill="#E9B65B" stroke="#4F3322" strokeWidth="1.8" />
              <circle cx="84" cy="60" r="7" fill="#C65D36" />
              <line x1="94" y1="12" x2="118" y2="-28" stroke="#536451" strokeWidth="2.5" />
            </g>

            {/* Wooden Ludo / Game Board Resting Near Cushion */}
            <g transform="translate(215, 365)">
              <rect x="0" y="0" width="106" height="58" rx="10" fill="#FFF6E5" stroke="#73533E" strokeWidth="3" />
              <rect x="8" y="8" width="22" height="18" rx="4" fill="#285943" />
              <rect x="76" y="8" width="22" height="18" rx="4" fill="#C65D36" />
              <rect x="8" y="32" width="22" height="18" rx="4" fill="#E9B65B" />
              <rect x="76" y="32" width="22" height="18" rx="4" fill="#5A8F73" />
              <polygon points="44,29 53,20 62,29 53,38" fill="#C65D36" />
            </g>

            {/* Terracotta Flowerpots on Right Veranda */}
            <g transform="translate(865, 315)">
              <polygon points="16,66 76,66 66,112 26,112" fill="#C65D36" stroke="#8C3D21" strokeWidth="2" />
              <rect x="10" y="54" width="72" height="14" rx="5" fill="#D56C44" stroke="#8C3D21" strokeWidth="2" />
              <path d="M46 54 Q30 22 22 10 M46 54 Q48 18 48 2 M46 54 Q66 24 78 14" stroke="#285943" strokeWidth="4" fill="none" strokeLinecap="round" />
              <circle cx="22" cy="10" r="9" fill="#FFFDF7" stroke="#E9B65B" strokeWidth="2" />
              <circle cx="48" cy="4" r="10" fill="#E9B65B" />
              <circle cx="78" cy="14" r="9" fill="#FFFDF7" stroke="#E9B65B" strokeWidth="2" />
            </g>

            {/* Veranda Letterbox Mounted on Right Pillar */}
            <g transform="translate(972, 138)">
              <rect x="0" y="0" width="72" height="86" rx="14" fill="#285943" stroke="#18382A" strokeWidth="2.5" />
              <rect x="12" y="16" width="48" height="9" rx="4" fill="#142C21" />
              {hub.unreadLettersCount > 0 && (
                <g className={styles.envelopeAnim}>
                  <rect x="16" y="2" width="40" height="24" rx="4" fill="#FFF8ED" stroke="#C65D36" strokeWidth="2" />
                  <path d="M16 4 L36 16 L56 4" fill="none" stroke="#C65D36" strokeWidth="2" />
                </g>
              )}
              <circle cx="36" cy="56" r="10" fill="#E9B65B" />
            </g>

            {/* Night Fireflies */}
            {isNight &&
              [
                [310, 140],
                [460, 120],
                [690, 155],
                [810, 110],
                [930, 165],
              ].map(([fx, fy], idx) => (
                <circle
                  key={idx}
                  cx={fx}
                  cy={fy}
                  r="4"
                  fill="#FFE699"
                  className={styles.fireflyAnim}
                  style={{ animationDelay: `${idx * 650}ms` }}
                />
              ))}

            {/* Rainy Day Falling Raindrops Outside Veranda */}
            {atmosphere === "rainy" &&
              [140, 240, 360, 480, 600, 720, 840, 940].map((rx, idx) => (
                <line
                  key={idx}
                  x1={rx}
                  y1={20 + (idx % 3) * 35}
                  x2={rx - 10}
                  y2={56 + (idx % 3) * 35}
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  opacity="0.55"
                  className={styles.rainAnim}
                  style={{ animationDelay: `${idx * 170}ms` }}
                />
              ))}
          </svg>

          {/* Perched Companion Character Overlay (Real React Component) */}
          <button
            type="button"
            onClick={onOpenCompanionPrefs}
            aria-label={
              isBn
                ? `${compMeta.nameBn} — সঙ্গী পছন্দ ও স্মৃতি সেটিংস`
                : `${compMeta.nameEn} — companion preferences`
            }
            className="hidden md:flex absolute left-[46%] top-[24%] -translate-x-1/2 -translate-y-1/2 flex-col items-center cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#C65D36] rounded-full"
          >
            <CompanionCharacter
              companionId={prefs.companionId}
              state={isNight ? "sleeping" : "idle"}
              size="md"
              className="drop-shadow-md transition-transform group-hover:scale-105"
            />
          </button>

          {/* Desktop Interactive Accessible Veranda Object Controls */}
          <div className="hidden md:block">
            {objects.map((obj) => {
              const Icon = obj.icon;
              return (
                <button
                  key={obj.id}
                  type="button"
                  data-testid={`veranda-obj-${obj.id}`}
                  onClick={() =>
                    obj.id === "companion"
                      ? onOpenCompanionPrefs()
                      : onNavigate(obj.target)
                  }
                  className={`${styles.verandaHotspot} absolute ${obj.posClass} min-h-12 px-4 py-2 rounded-full inline-flex items-center gap-2 text-sm font-bold cursor-pointer`}
                >
                  <Icon className="h-4 w-4 text-[#C65D36] shrink-0" />
                  <span>{isBn ? obj.labelBn : obj.labelEn}</span>
                  {obj.badgeCount !== undefined && obj.badgeCount > 0 && (
                    <span className="min-w-6 h-6 px-1.5 rounded-full bg-[#C65D36] text-white text-xs font-extrabold flex items-center justify-center">
                      {obj.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mobile & Small Tablet Touch-Friendly Object List (Zero Overlap!) */}
        <div className="md:hidden bg-[#FFF8ED] p-3.5 sm:p-4 border-t border-[#E7DCC8] space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-2.5">
              <CompanionCharacter
                companionId={prefs.companionId}
                state={isNight ? "sleeping" : "idle"}
                size="sm"
              />
              <div>
                <p className="font-bold text-base text-[#243B30]">
                  {isBn ? compMeta.nameBn : compMeta.nameEn}
                </p>
                <p className="text-xs text-[#536451]">
                  {isBn ? "বারান্দায় আপনার সাথে আছেন" : "Keeping you company on the veranda"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenCompanionPrefs}
              className="min-h-10 px-3 rounded-xl bg-white border border-[#E2D5BE] text-xs font-bold text-[#285943] cursor-pointer"
            >
              {isBn ? "বদলান" : "Switch"}
            </button>
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
            {objects
              .filter((o) => o.id !== "companion")
              .map((obj) => {
                const Icon = obj.icon;
                return (
                  <button
                    key={obj.id}
                    type="button"
                    data-testid={`veranda-mobile-obj-${obj.id}`}
                    onClick={() => onNavigate(obj.target)}
                    className="min-h-14 rounded-[18px] bg-white border border-[#E2D5BE] hover:border-[#C65D36] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer shadow-xs"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="h-9 w-9 rounded-xl bg-[#FFF3DF] text-[#285943] flex items-center justify-center shrink-0">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="text-sm font-bold text-[#243B30] leading-tight break-words">
                        {isBn ? obj.labelBn : obj.labelEn}
                      </span>
                    </span>
                    {obj.badgeCount !== undefined && obj.badgeCount > 0 && (
                      <span className="min-w-6 h-6 px-1.5 rounded-full bg-[#C65D36] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                        {obj.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>

        {/* Dynamic Atmosphere Selector Strip (No Location Access Needed) */}
        <div className="bg-[#FFFDF7] border-t border-[#E7DCC8] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#536451]">
            {isBn ? "বারান্দার আবহ:" : "Veranda atmosphere:"}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {atmospheres.map(({ id, labelBn, labelEn, Icon }) => {
              const active = prefs.atmosphereOverride === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`atmosphere-${id}`}
                  onClick={() => void onUpdatePrefs({ atmosphereOverride: id })}
                  className={`min-h-9 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                    active
                      ? "bg-[#285943] text-[#FFF8ED] border-[#285943]"
                      : "bg-[#FFF8ED] text-[#243B30] border-[#E2D5BE] hover:border-[#285943]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{isBn ? labelBn : labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
