"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Heart,
  Moon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
} from "lucide-react";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import type { AddaHubPayload } from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";

type LeisureCategoryId =
  | "stories"
  | "folktales"
  | "village"
  | "poetry"
  | "riddles"
  | "proverbs"
  | "nostalgia"
  | "nature"
  | "bedtime"
  | "family";

interface LeisureItem {
  id: string;
  category: LeisureCategoryId;
  titleBn: string;
  titleEn: string;
  bodyBn: string;
  bodyEn: string;
  sourceKind: "curated" | "nature" | "family" | "ai";
  natureKind?: "rain" | "river" | "evening";
  audioDataUrl?: string | null;
  authorLabel?: string;
}

const CATEGORIES: { id: LeisureCategoryId; bn: string; en: string }[] = [
  { id: "stories", bn: "বাংলা গল্প", en: "Bengali Stories" },
  { id: "folktales", bn: "লোককথা", en: "Folk Tales" },
  { id: "village", bn: "গ্রামের গল্প", en: "Village Tales" },
  { id: "poetry", bn: "কবিতা", en: "Poetry" },
  { id: "riddles", bn: "ধাঁধা", en: "Riddles" },
  { id: "proverbs", bn: "প্রবাদ", en: "Proverbs" },
  { id: "nostalgia", bn: "পুরোনো দিনের স্মৃতি", en: "Nostalgia" },
  { id: "nature", bn: "প্রকৃতির শব্দ", en: "Nature Sounds" },
  { id: "bedtime", bn: "ঘুমের আগে গল্প", en: "Bedtime Stories" },
  { id: "family", bn: "পরিবারের রেকর্ডিং", en: "Family Recordings" },
];

const CURATED_LIBRARY: LeisureItem[] = [
  {
    id: "story-bikel-cha",
    category: "stories",
    titleBn: "বারান্দার বিকেলের চা",
    titleEn: "Afternoon Tea on the Veranda",
    bodyBn:
      "পড়ন্ত বিকেলে দক্ষিণের জানালা দিয়ে মিষ্টি হাওয়া ঢুকছিল। পুরোনো চায়ের কাপ হাতে দাদু বলছিলেন, ভালো কথা আর ভালোবাসা কখনো পুরোনো হয় না। দূরের শহরে থাকা নাতি-নাতনিরা যখন ফোন করে, তখন পুরো ঘরটাই যেন হাসিতে ভরে ওঠে।",
    bodyEn:
      "A gentle southern breeze drifted across the veranda in the late afternoon. Holding a warm teacup, Grandpa remarked that kindness and warm stories never grow old — whenever family calls from afar, the whole house brightens.",
    sourceKind: "curated",
  },
  {
    id: "folk-tuntuni",
    category: "folktales",
    titleBn: "বুদ্ধিমতী টুনটুনির গল্প",
    titleEn: "The Clever Little Tailorbird",
    bodyBn:
      "এক গ্রামের বেগুন গাছে ছোট্ট এক টুনটুনি পাখি বাসা বেঁধেছিল। ঝড়ের দিনেও সে একটুও ভয় পেত না, বরং মধুর গান গেয়ে বাগানের সব পাখিকে সাহস দিত। তার মিষ্টি সুর শুনে গ্রামের মানুষও সকালবেলা হাসিমুখে দিন শুরু করত।",
    bodyEn:
      "In a quiet village garden, a tiny tailorbird built her nest among the brinjal leaves. Even on windy afternoons she sang softly, cheering every bird and greeting the village with warmth each morning.",
    sourceKind: "curated",
  },
  {
    id: "village-pukur-ghat",
    category: "village",
    titleBn: "শানবাঁধানো পুকুরঘাট",
    titleEn: "The Quiet Village Pond Steps",
    bodyBn:
      "গ্রামের পশ্চিম পাড়ার পুকুরঘাটে সকালবেলা শিউলি ফুল ঝরে থাকত। সাদা হাঁসের দল ধীরে ধীরে সাঁতার কাটত, আর পাড়ের আমগাছে শালিক পাখি কিচিরমিচির করত। সেই শান্ত সকালের ঘ্রাণ আজও মনে প্রশান্তি এনে দেয়।",
    bodyEn:
      "Every autumn morning, fragrant Shiuli blossoms rested along the stone steps of the village pond while white ducks glided peacefully and mango leaves rustled overhead.",
    sourceKind: "curated",
  },
  {
    id: "poetry-shondhya",
    category: "poetry",
    titleBn: "সাঁঝের আলোয় শান্ত মন",
    titleEn: "Peace at Twilight",
    bodyBn:
      "সাঁঝের আকাশে সোনা রঙ মেখে, ঘরে ফেরে পাখির দল। বারান্দায় জ্বলে নরম বাতি, হৃদয়ে বয়ে যায় শান্তির জল। দূরে থাকলেও মন থাকে কাছে, ভালোবাসার নেই কোনো শেষ।",
    bodyEn:
      "Painted in twilight gold, birds glide gently home. A soft lamp glows upon the veranda, carrying quiet peace — even across miles, love remains close.",
    sourceKind: "curated",
  },
  {
    id: "riddle-dhadha-1",
    category: "riddles",
    titleBn: "বাংলার মজার ধাঁধা",
    titleEn: "Classic Bengali Riddle",
    bodyBn:
      "ধাঁধা: গাছের উপর লাল টুপি, ভিতরে তার সাদা বুটি — বলুন তো কী? একটু ভেবে দেখুন... উত্তর হলো: লিচু! আরেকটি শুনুন: হাত নেই পা নেই, তবু চলে সবার আগে — উত্তর হলো: নদী বা সময়!",
    bodyEn:
      "Riddle: A red cap high on a summer branch, sweet white treasure inside — what is it? Take a gentle guess... It is a Lychee!",
    sourceKind: "curated",
  },
  {
    id: "proverb-ekota",
    category: "proverbs",
    titleBn: "প্রবাদের মিষ্টি কথা",
    titleEn: "Warmth of Old Proverbs",
    bodyBn:
      "আমাদের মুরুব্বিরা বলতেন, 'দশের লাঠি একের বোঝা' — অর্থাৎ পরিবার ও আপনজন পাশে থাকলে জীবনের যেকোনো পথ সহজ হয়ে যায়। আবার 'অল্প বিদ্যা ভয়ংকরী' আমাদের বিনয়ী থাকতে শেখায়।",
    bodyEn:
      "Our elders always said 'Ten sticks carry one person's load' — reminding us that when family stands together, every journey becomes lighter.",
    sourceKind: "curated",
  },
  {
    id: "nostalgia-radio",
    category: "nostalgia",
    titleBn: "দুপুরের রেডিও আর নাটক",
    titleEn: "Afternoon Radio Plays",
    bodyBn:
      "মনে আছে, একসময় দুপুরের খাবার শেষে কাঠের রেডিওটা চালিয়ে সবাই বারান্দায় বসত? হালকা সুরের ফাঁকে ফাঁকে ভেসে আসত অনুরোধের গানের আসর, আর বাইরে কোকিল ডাকত।",
    bodyEn:
      "Remember gathering on the veranda after lunch while a wooden radio hummed softly with afternoon melodies and familiar voices?",
    sourceKind: "curated",
  },
  {
    id: "nature-rain",
    category: "nature",
    titleBn: "টিনের চালে নরম বৃষ্টি",
    titleEn: "Gentle Monsoon Rain",
    bodyBn: "শান্ত বৃষ্টির মৃদু শব্দ — মন শান্ত করার জন্য।",
    bodyEn: "Soft synthesized rain ambience for calm relaxation.",
    sourceKind: "nature",
    natureKind: "rain",
  },
  {
    id: "nature-river",
    category: "nature",
    titleBn: "নদীর পাড়ের মৃদু বাতাস",
    titleEn: "Peaceful River Breeze",
    bodyBn: "নদীর তীরে নরম হাওয়া আর ঢেউয়ের শান্ত শব্দ।",
    bodyEn: "Calm flowing river breeze soundscape.",
    sourceKind: "nature",
    natureKind: "river",
  },
  {
    id: "bedtime-chander-alo",
    category: "bedtime",
    titleBn: "চাঁদের আলোয় শান্ত ঘুমের গল্প",
    titleEn: "Moonlight Bedtime Story",
    bodyBn:
      "রাত গভীর হয়েছে। জানালার বাইরে রুপালি চাঁদের আলো পাতার ফাঁক দিয়ে ঘরে উঁকি দিচ্ছে। সারাদিনের সব ক্লান্তি এখন দূরে সরে যাচ্ছে। গভীর শ্বাস নিন, চোখ বন্ধ করুন — আগামীকাল আবার নতুন সুন্দর সকাল আসবে। শুভ রাত্রি।",
    bodyEn:
      "Silvery moonlight rests gently on the leaves outside. Let the day's tiredness drift away with a calm breath. Tomorrow brings another peaceful morning. Good night.",
    sourceKind: "curated",
  },
];

export function LeisureRadioPanel({
  hub,
  lang,
  onSaveLeisureState,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  onSaveLeisureState: (input: {
    itemId: string;
    isFavorite?: boolean;
    lastPositionSec?: number;
    incrementPlay?: boolean;
  }) => Promise<void>;
}) {
  const isBn = lang === "bn";
  const [category, setCategory] = useState<LeisureCategoryId>("stories");
  const [aiStories, setAiStories] = useState<LeisureItem[]>([]);
  const [aiPrompt, setAiPrompt] = useState("");
  const [generatingAi, setGeneratingAi] = useState(false);

  const [activeItemId, setActiveItemId] = useState<string>(CURATED_LIBRARY[0].id);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(0.95);
  const [volume, setVolume] = useState<number>(0.85);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const webAudioGainRef = useRef<GainNode | null>(null);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [playRequest, setPlayRequest] = useState<{
    item: LeisureItem;
    seq: number;
  } | null>(null);

  // Combine curated library + on-demand AI stories + real authorized Family Recordings
  const familyRecordings = useMemo<LeisureItem[]>(() => {
    const out: LeisureItem[] = [];
    for (const p of hub.photos) {
      for (const s of p.stories) {
        out.push({
          id: `fam-story-${s.id}`,
          category: "family",
          titleBn: p.caption || `${s.authorName}-এর স্মৃতির গল্প`,
          titleEn: p.caption || `${s.authorName}'s voice story`,
          bodyBn: s.transcriptNote || `${s.authorName}-এর কণ্ঠে ধারণ করা স্মৃতি`,
          bodyEn: s.transcriptNote || `Voice memory recorded by ${s.authorName}`,
          sourceKind: "family",
          audioDataUrl: s.audioDataUrl,
          authorLabel: s.authorName,
        });
      }
    }
    for (const l of hub.letters) {
      if (l.audioDataUrl) {
        out.push({
          id: `fam-letter-${l.id}`,
          category: "family",
          titleBn: l.title || `${l.senderName}-এর কণ্ঠবার্তা`,
          titleEn: l.title || `Voice letter from ${l.senderName}`,
          bodyBn: l.bodyText || `${l.senderName}-এর পাঠানো ভালোবাসার চিঠি`,
          bodyEn: l.bodyText || `Audio letter sent by ${l.senderName}`,
          sourceKind: "family",
          audioDataUrl: l.audioDataUrl,
          authorLabel: l.senderName,
        });
      }
    }
    return out;
  }, [hub.photos, hub.letters]);

  const allItems = useMemo(
    () => [...CURATED_LIBRARY, ...aiStories, ...familyRecordings],
    [aiStories, familyRecordings]
  );

  const visibleItems = useMemo(
    () => allItems.filter((i) => i.category === category),
    [allItems, category]
  );

  const activeItem = useMemo(
    () => allItems.find((i) => i.id === activeItemId) ?? visibleItems[0] ?? CURATED_LIBRARY[0],
    [allItems, activeItemId, visibleItems]
  );

  const favoriteIds = useMemo(
    () => new Set(hub.leisureState.filter((s) => s.isFavorite).map((s) => s.itemId)),
    [hub.leisureState]
  );

  function stopAllAudio() {
    setPlayRequest(null);
    stopBanglaSpeech();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (webAudioCtxRef.current) {
      void webAudioCtxRef.current.close().catch(() => {});
      webAudioCtxRef.current = null;
      webAudioGainRef.current = null;
    }
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setIsPlaying(false);
  }

  useEffect(() => {
    return () => {
      stopBanglaSpeech();
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (webAudioCtxRef.current) {
        void webAudioCtxRef.current.close().catch(() => {});
        webAudioCtxRef.current = null;
        webAudioGainRef.current = null;
      }
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
        progressIntervalRef.current = null;
      }
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.volume = volume;
      audioElRef.current.playbackRate = speed;
    }
    if (webAudioGainRef.current) {
      webAudioGainRef.current.gain.value = volume * 0.08;
    }
  }, [volume, speed]);

  useEffect(() => {
    if (!playRequest) return;
    const { item } = playRequest;
    stopBanglaSpeech();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (webAudioCtxRef.current) {
      void webAudioCtxRef.current.close().catch(() => {});
      webAudioCtxRef.current = null;
      webAudioGainRef.current = null;
    }
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }

    if (item.sourceKind === "nature" && item.natureKind) {
      if (typeof window === "undefined") return;
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) return;
      const ctx = new AudioCtor();
      const bufSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = item.natureKind === "rain" ? "bandpass" : "lowpass";
      filter.frequency.value = item.natureKind === "rain" ? 850 : 380;

      const gain = ctx.createGain();
      gain.gain.value = volume * 0.08;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();

      webAudioCtxRef.current = ctx;
      webAudioGainRef.current = gain;
      const t0 = setTimeout(() => {
        setIsPlaying(true);
        setProgressPct(45);
      }, 0);
      return () => clearTimeout(t0);
    }

    if (item.audioDataUrl && typeof Audio !== "undefined") {
      const audio = new Audio(item.audioDataUrl);
      audio.volume = volume;
      audio.playbackRate = speed;
      audioElRef.current = audio;
      audio.onplay = () => setIsPlaying(true);
      audio.ontimeupdate = () => {
        if (audio.duration > 0) {
          setProgressPct(Math.round((audio.currentTime / audio.duration) * 100));
        }
      };
      audio.onended = () => {
        setIsPlaying(false);
        setProgressPct(100);
      };
      void audio.play().catch(() => setIsPlaying(false));
      return;
    }

    const spokenText = isBn
      ? `${item.titleBn}। ${item.bodyBn}`
      : `${item.titleEn}. ${item.bodyEn}`;
    const startTimer = setTimeout(() => setIsPlaying(true), 0);
    progressIntervalRef.current = setInterval(() => {
      setProgressPct((p) => (p >= 95 ? 95 : p + 4));
    }, 800);

    speakWarmFemaleVoice(spokenText, {
      lang,
      rate: speed,
      onEnd: () => {
        if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
        setIsPlaying(false);
        setProgressPct(100);
      },
      onError: () => {
        if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
        setIsPlaying(false);
      },
    });
    return () => clearTimeout(startTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playRequest]);

  function playItem(item: LeisureItem) {
    setActiveItemId(item.id);
    setProgressPct(5);
    setPlayRequest((prev) => ({ item, seq: (prev?.seq ?? 0) + 1 }));
    void onSaveLeisureState({ itemId: item.id, incrementPlay: true });
  }

  function stepTrack(delta: -1 | 1) {
    const list = visibleItems.length > 0 ? visibleItems : allItems;
    const currentIdx = list.findIndex((i) => i.id === activeItem.id);
    const nextIdx =
      currentIdx === -1
        ? 0
        : (currentIdx + delta + list.length) % list.length;
    playItem(list[nextIdx]);
  }

  function applySleepTimer(mins: number) {
    setSleepMinutes(mins);
    if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    if (mins > 0) {
      sleepTimerRef.current = setTimeout(() => {
        stopAllAudio();
        setSleepMinutes(0);
      }, mins * 60_000);
    }
  }

  async function handleRequestAiStory(e: React.FormEvent) {
    e.preventDefault();
    const topic = aiPrompt.trim() || (isBn ? "একটি শান্ত গ্রামের গল্প শোনাও" : "Tell me a peaceful Bengali village story");
    setGeneratingAi(true);
    try {
      const res = await fetch("/api/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: topic,
          language: lang,
          companionId: hub.preferences.companionId,
          mode: "story",
        }),
      });
      const data = (await res.json()) as { reply?: string };
      if (data.reply) {
        const created: LeisureItem = {
          id: `ai-story-${Date.now()}`,
          category: "stories",
          titleBn: topic.slice(0, 44),
          titleEn: topic.slice(0, 44),
          bodyBn: data.reply,
          bodyEn: data.reply,
          sourceKind: "ai",
        };
        setAiStories((prev) => [created, ...prev]);
        setCategory("stories");
        setAiPrompt("");
        setActiveItemId(created.id);
      }
    } finally {
      setGeneratingAi(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Warm White & Shongi Orange Tabletop Radio Player */}
      <section className="rounded-[28px] bg-gradient-to-br from-[#FF8A42] via-[#FF6E24] to-[#FF5900] text-white p-5 sm:p-7 shadow-[0_14px_34px_rgba(255,89,0,0.24)] border border-[#FF9E61]">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-5">
          {/* Crisp White Speaker Grille + Title */}
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-20 h-20 rounded-[20px] bg-white/95 border border-white/80 p-2.5 flex flex-col justify-between shrink-0 shadow-sm">
              <div className="space-y-1.5">
                <div className="h-1.5 rounded-full bg-[#FF8A42]/60" />
                <div className="h-1.5 rounded-full bg-[#FFBB82]/70" />
                <div className="h-1.5 rounded-full bg-[#FF8A42]/60" />
                <div className="h-1.5 rounded-full bg-[#FFBB82]/70" />
              </div>
              <div className="flex items-center justify-between">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isPlaying ? "bg-[#FF5900]" : "bg-[#D1C6BC]"
                  }`}
                />
                <Radio className="w-4 h-4 text-[#FF5900]" />
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-bold uppercase tracking-wider text-white/90">
                  {isBn ? "অবসর রেডিও" : "Oboshor Radio"}
                </span>
                {activeItem.sourceKind === "ai" && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white text-[#FF5900] text-[12px] font-bold">
                    {isBn ? "AI গল্প" : "AI Story"}
                  </span>
                )}
                {activeItem.sourceKind === "family" && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#191919] text-white text-[12px] font-semibold">
                    {isBn
                      ? `পরিবারের কণ্ঠ · ${activeItem.authorLabel ?? ""}`
                      : `Family Voice · ${activeItem.authorLabel ?? ""}`}
                  </span>
                )}
              </div>
              <h2
                className={`${styles.headingSerif} text-[24px] sm:text-[28px] font-bold text-white mt-0.5 truncate`}
              >
                {isBn ? activeItem.titleBn : activeItem.titleEn}
              </h2>
              <p className="text-[15px] text-white/90 line-clamp-2 mt-1">
                {isBn ? activeItem.bodyBn : activeItem.bodyEn}
              </p>
            </div>
          </div>

          {/* Warm Illuminated Tuning Bar + Primary Controls */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => stepTrack(-1)}
              aria-label={isBn ? "আগেরটি" : "Previous"}
              className="w-12 h-12 rounded-full bg-white/18 hover:bg-white/28 flex items-center justify-center border border-white/30 cursor-pointer"
            >
              <SkipBack className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() =>
                isPlaying ? stopAllAudio() : playItem(activeItem)
              }
              aria-label={isPlaying ? (isBn ? "থামান" : "Pause") : (isBn ? "চালু করুন" : "Play")}
              className="min-h-[56px] px-6 rounded-full bg-white hover:bg-[#FFF6EE] text-[#FF5900] font-bold text-[18px] inline-flex items-center gap-2 shadow-md cursor-pointer"
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              <span>
                {isPlaying
                  ? isBn
                    ? "থামান"
                    : "Pause"
                  : isBn
                    ? "শুনুন"
                    : "Play"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => stepTrack(1)}
              aria-label={isBn ? "পরেরটি" : "Next"}
              className="w-12 h-12 rounded-full bg-white/18 hover:bg-white/28 flex items-center justify-center border border-white/30 cursor-pointer"
            >
              <SkipForward className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => playItem(activeItem)}
              aria-label={isBn ? "আবার শুনুন" : "Replay"}
              className="w-12 h-12 rounded-full bg-white/18 hover:bg-white/28 flex items-center justify-center border border-white/30 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                void onSaveLeisureState({
                  itemId: activeItem.id,
                  isFavorite: !favoriteIds.has(activeItem.id),
                })
              }
              aria-label={isBn ? "পছন্দে রাখুন" : "Toggle favorite"}
              className={`w-12 h-12 rounded-full flex items-center justify-center border cursor-pointer ${
                favoriteIds.has(activeItem.id)
                  ? "bg-white border-white text-[#FF5900]"
                  : "bg-white/18 border-white/30 text-white"
              }`}
            >
              <Heart className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Progress Bar + Speed, Volume & Sleep Timer */}
        <div className="mt-5 pt-4 border-t border-white/25 space-y-3">
          <div className="h-2 rounded-full bg-white/25 overflow-hidden">
            <div
              className="h-full bg-white transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-[14px]">
            <div className="flex items-center gap-2">
              <span className="text-white/90 font-semibold">
                {isBn ? "গতি:" : "Speed:"}
              </span>
              {[0.8, 0.95, 1.15].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                    speed === s
                      ? "bg-white text-[#FF5900]"
                      : "bg-white/18 text-white"
                  }`}
                >
                  {s === 0.8 ? "0.8×" : s === 0.95 ? "1×" : "1.2×"}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-white">
              <Volume2 className="w-4 h-4 text-white" />
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.1}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label={isBn ? "শব্দের মাত্রা" : "Volume"}
                className="w-24 accent-white"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <Moon className="w-4 h-4 text-white" />
              <span className="text-white/90 font-semibold">
                {isBn ? "ঘুমের টাইমার:" : "Sleep:"}
              </span>
              {[0, 5, 15, 30].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => applySleepTimer(m)}
                  className={`px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                    sleepMinutes === m
                      ? "bg-white text-[#FF5900]"
                      : "bg-white/18 text-white"
                  }`}
                >
                  {m === 0 ? (isBn ? "বন্ধ" : "Off") : `${m}m`}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Full Readable Text of Current Selection */}
      <div className={`${styles.verandaCard} rounded-[24px] p-5 sm:p-6`}>
        <p className="text-[18px] sm:text-[20px] text-[#191919] leading-relaxed">
          {isBn ? activeItem.bodyBn : activeItem.bodyEn}
        </p>
      </div>

      {/* 10 Leisure Categories */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`min-h-[46px] px-4 rounded-full text-[16px] font-semibold border transition-colors cursor-pointer ${
              category === cat.id
                ? "bg-[#FF5900] text-white border-[#FF5900] shadow-xs"
                : "bg-white text-[#191919] border-[#EAEAEA] hover:border-[#FF8A42]"
            }`}
          >
            {isBn ? cat.bn : cat.en}
          </button>
        ))}
      </div>

      {/* Items in Active Category */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {visibleItems.length > 0 ? (
          visibleItems.map((item) => {
            const selected = item.id === activeItem.id;
            return (
              <div
                key={item.id}
                className={`rounded-[22px] p-5 border-2 flex flex-col justify-between gap-3 ${
                  selected
                    ? "bg-[#FFF7F0] border-[#FF5900]"
                    : "bg-white border-[#EAEAEA]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className={`${styles.headingSerif} text-[21px] font-bold text-[#191919]`}
                    >
                      {isBn ? item.titleBn : item.titleEn}
                    </h3>
                    {favoriteIds.has(item.id) && (
                      <Heart className="w-4 h-4 fill-[#FF5900] text-[#FF5900] shrink-0" />
                    )}
                  </div>
                  <p className="text-[16px] text-[#626262] mt-1 line-clamp-2">
                    {isBn ? item.bodyBn : item.bodyEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => playItem(item)}
                  className={`${styles.forestBtn} self-start min-h-[46px] px-5 rounded-2xl text-[16px] font-semibold inline-flex items-center gap-2 cursor-pointer`}
                >
                  <Play className="w-4 h-4" />
                  <span>{isBn ? "শুনুন" : "Listen Now"}</span>
                </button>
              </div>
            );
          })
        ) : (
          <div className="md:col-span-2 rounded-[22px] bg-white border border-[#EAEAEA] p-6 text-center text-[17px] text-[#626262]">
            {isBn
              ? "এখনো পরিবারের কোনো কণ্ঠ রেকর্ডিং যুক্ত হয়নি। 'স্মৃতির অ্যালবাম' বা 'আজকের চিঠি' থেকে কণ্ঠবার্তা এলে এখানে শোনা যাবে।"
              : "No family voice recordings yet. Voice stories from the Photo Album and voice letters will appear here."}
          </div>
        )}
      </div>

      {/* On-Demand AI Storyteller (clearly transparent & optional) */}
      <form
        onSubmit={handleRequestAiStory}
        className={`${styles.paperSurface} rounded-[24px] p-5 space-y-3`}
      >
        <div className="flex items-center gap-2 text-[#191919] font-bold text-[17px]">
          <Sparkles className="w-5 h-5 text-[#FF5900]" />
          <span>
            {isBn
              ? "মনের মতো নতুন বাংলা গল্প শুনুন (AI গল্পকার)"
              : "Ask for a Custom Bengali Story (AI Storyteller)"}
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder={
              isBn
                ? "যেমন: একটা বর্ষার গ্রামের গল্প শোনাও..."
                : "e.g. Tell me a gentle rainy village story..."
            }
            className="flex-1 min-h-[52px] rounded-2xl bg-white border border-[#EAEAEA] px-4 text-[17px] text-[#191919]"
          />
          <button
            type="submit"
            disabled={generatingAi}
            className={`${styles.terracottaBtn} min-h-[52px] px-6 rounded-2xl text-[17px] font-semibold disabled:opacity-50`}
          >
            {generatingAi
              ? isBn
                ? "গল্প তৈরি হচ্ছে..."
                : "Writing story..."
              : isBn
                ? "গল্প তৈরি করুন"
                : "Create Story"}
          </button>
        </div>
      </form>
    </div>
  );
}
