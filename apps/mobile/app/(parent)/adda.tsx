import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import {
  getGreetingPeriod,
  toBanglaDigits,
  type LudoMode,
  type LudoRoomRecord,
} from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
import { mobileRealtime } from "@/lib/realtime-mobile";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
  type KeyboardAwareScrollViewHandle,
} from "@/components/KeyboardAware";
import { SosSheet } from "@/components/SosSheet";
import {
  AddaMemoriesPanel,
  type AddaFamilyMember,
  type AddaMemoryAlbum,
  type AddaMemoryPhoto,
} from "@/components/adda/AddaMemoriesPanel";
import {
  AddaLettersPanel,
  type AddaFamilyLetter,
} from "@/components/adda/AddaLettersPanel";
import { NativeFamilyLudoModal } from "@/components/adda/NativeFamilyLudoModal";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

type AddaTab = "adda" | "courtyard" | "leisure" | "memories" | "letters";
type ViewMode = "veranda" | "simple";

interface CourtyardGameDef {
  key:
    | "aam_kurano"
    | "hate_bajare"
    | "purono_sur"
    | "probader_ashor"
    | "amader_gram"
    | "ghuri_utshob"
    | "rannaghor"
    | "chobir_mela"
    | "fuler_bagan";
  titleBn: string;
  titleEn: string;
  promptBn: string;
  promptEn: string;
  options: { labelBn: string; labelEn: string; correct?: boolean }[];
}

const COURTYARD_GAMES: CourtyardGameDef[] = [
  {
    key: "probader_ashor",
    titleBn: "প্রবাদের আসর",
    titleEn: "Bengali Proverbs",
    promptBn: "“অতি ভক্তি ___ লক্ষণ” — শূন্যস্থানে কী বসবে?",
    promptEn: "Complete the classic Bangla proverb: 'Oti bhokti ___ lokkhon'",
    options: [
      { labelBn: "চোরের", labelEn: "Chorer", correct: true },
      { labelBn: "রাজার", labelEn: "Rajar" },
      { labelBn: "বন্ধুর", labelEn: "Bondhur" },
    ],
  },
  {
    key: "hate_bajare",
    titleBn: "হাটে-বাজারে হিসাব",
    titleEn: "Village Bazar Count",
    promptBn: "২ কেজি আলু ৬০ টাকা ও ১ কেজি পেঁয়াজ ৫০ টাকা হলে মোট কত?",
    promptEn: "2 kg potatoes (৳60) + 1 kg onions (৳50) = ?",
    options: [
      { labelBn: "১১০ টাকা", labelEn: "৳110", correct: true },
      { labelBn: "৯০ টাকা", labelEn: "৳90" },
      { labelBn: "১২৫ টাকা", labelEn: "৳125" },
    ],
  },
  {
    key: "aam_kurano",
    titleBn: "আম কুড়ানো",
    titleEn: "Mango Orchard",
    promptBn: "বৈশাখী ঝড়ে কোন আমটি সবচেয়ে মিষ্টি সুবাস ছড়ায়?",
    promptEn: "Which beloved Bangladeshi mango ripens early with sweet aroma?",
    options: [
      { labelBn: "হিমসাগর", labelEn: "Himsagar", correct: true },
      { labelBn: "কাঁচা মরিচ", labelEn: "Green Chili" },
      { labelBn: "শসা", labelEn: "Cucumber" },
    ],
  },
  {
    key: "purono_sur",
    titleBn: "পুরোনো দিনের সুর",
    titleEn: "Classic Melodies",
    promptBn: "“আমার সোনার বাংলা” গানটির রচয়িতা কে?",
    promptEn: "Who composed 'Amar Shonar Bangla'?",
    options: [
      { labelBn: "রবীন্দ্রনাথ ঠাকুর", labelEn: "Rabindranath Tagore", correct: true },
      { labelBn: "জসীমউদ্দীন", labelEn: "Jasimuddin" },
    ],
  },
  {
    key: "amader_gram",
    titleBn: "আমাদের গ্রাম",
    titleEn: "Our Village",
    promptBn: "বাংলাদেশের জাতীয় পাখির নাম কী?",
    promptEn: "What is the national bird of Bangladesh?",
    options: [
      { labelBn: "দোয়েল", labelEn: "Doyel (Magpie-Robin)", correct: true },
      { labelBn: "চড়ুই", labelEn: "Sparrow" },
    ],
  },
  {
    key: "ghuri_utshob",
    titleBn: "ঘুড়ি উৎসব",
    titleEn: "Kite Festival",
    promptBn: "পুরান ঢাকার ঐতিহ্যবাহী ঘুড়ি উৎসবের নাম কী?",
    promptEn: "What is Old Dhaka's traditional winter kite festival called?",
    options: [
      { labelBn: "সাকরাইন", labelEn: "Shakrain", correct: true },
      { labelBn: "বসন্ত মেলা", labelEn: "Spring Fair" },
    ],
  },
  {
    key: "rannaghor",
    titleBn: "রান্নাঘরের গল্প",
    titleEn: "Kitchen Classics",
    promptBn: "ইলিশ ভাপায় প্রধান মসলা কোনটি?",
    promptEn: "Which signature spice defines Bhapa Ilish?",
    options: [
      { labelBn: "সরিষা বাটা", labelEn: "Mustard paste", correct: true },
      { labelBn: "দারুচিনি", labelEn: "Cinnamon" },
    ],
  },
  {
    key: "chobir_mela",
    titleBn: "ছবির মেলা",
    titleEn: "Memory Pairs",
    promptBn: "শীতের সকালে গ্রামবাংলায় কোন পিঠা সবচেয়ে প্রিয়?",
    promptEn: "Which steamed winter pitha is a Bengali morning favorite?",
    options: [
      { labelBn: "ভাপা পিঠা", labelEn: "Bhapa Pitha", correct: true },
      { labelBn: "বার্গার", labelEn: "Burger" },
    ],
  },
  {
    key: "fuler_bagan",
    titleBn: "ফুলের বাগান",
    titleEn: "Flower Garden",
    promptBn: "সন্ধ্যায় বারান্দায় কোন সাদা ফুলের মিষ্টি গন্ধ ছড়ায়?",
    promptEn: "Which white flower scents Bengali verandas at dusk?",
    options: [
      { labelBn: "বেলি / জুঁই", labelEn: "Beli / Jasmine", correct: true },
      { labelBn: "সূর্যমুখী", labelEn: "Sunflower" },
    ],
  },
];

interface AddaHubResponse {
  poolId?: string | null;
  timezone?: string;
  preferences?: { viewMode?: string };
  activeLudoRooms?: LudoRoomRecord[];
  albums?: AddaMemoryAlbum[];
  photos?: AddaMemoryPhoto[];
  letters?: AddaFamilyLetter[];
  unreadLettersCount?: number;
  familyMembers?: AddaFamilyMember[];
}

function resolveTabParam(raw?: string): AddaTab {
  if (
    raw === "adda" ||
    raw === "courtyard" ||
    raw === "leisure" ||
    raw === "memories" ||
    raw === "letters"
  ) {
    return raw;
  }
  return "adda";
}

export default function ParentAddaScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { profile } = useAuth();
  const { palette, prefs, isBengali, speak } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();

  const scrollRef = useRef<KeyboardAwareScrollViewHandle>(null);
  const sectionYRef = useRef(0);

  const [tab, setTab] = useState<AddaTab>(() => resolveTabParam(params.tab));
  const [viewMode, setViewMode] = useState<ViewMode>("veranda");
  const [sosOpen, setSosOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Hub state from /api/adda/hub
  const [poolId, setPoolId] = useState<string | null>(null);
  const [albums, setAlbums] = useState<AddaMemoryAlbum[]>([]);
  const [photos, setPhotos] = useState<AddaMemoryPhoto[]>([]);
  const [letters, setLetters] = useState<AddaFamilyLetter[]>([]);
  const [unreadLettersCount, setUnreadLettersCount] = useState(0);
  const [familyMembers, setFamilyMembers] = useState<AddaFamilyMember[]>([]);

  // Family Ludo (authoritative activeLudoRooms + dedicated board modal)
  const [activeLudoRooms, setActiveLudoRooms] = useState<LudoRoomRecord[]>([]);
  const [openLudoRoom, setOpenLudoRoom] = useState<LudoRoomRecord | null>(null);
  const [ludoModalOpen, setLudoModalOpen] = useState(false);
  const [ludoBusy, setLudoBusy] = useState(false);
  const [ludoJoinCode, setLudoJoinCode] = useState("");
  const [ludoError, setLudoError] = useState("");

  // Companion chat
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [messages, setMessages] = useState<
    { role: "user" | "assistant"; content: string }[]
  >([
    {
      role: "assistant",
      content: isBengali
        ? "আসসালামু আলাইকুম! আমি টুনি। চলুন এক কাপ চায়ের সাথে একটু গল্প করি।"
        : "Hello! I am Tuni on your veranda. Would you like to chat or hear a calming Bengali story?",
    },
  ]);

  // Courtyard nostalgic games
  const [activeGameIdx, setActiveGameIdx] = useState(0);
  const [gameFeedback, setGameFeedback] = useState("");

  // Leisure
  const [storyText, setStoryText] = useState("");
  const [storyBusy, setStoryBusy] = useState(false);

  useEffect(() => {
    if (params.tab) {
      setTab(resolveTabParam(params.tab));
    }
  }, [params.tab]);

  const tz = profile?.timezone || "Asia/Dhaka";
  const period = getGreetingPeriod(new Date(), tz);
  const skyColor =
    period === "morning"
      ? "#FFF3E0"
      : period === "afternoon"
        ? "#FFF7EE"
        : period === "evening"
          ? "#FFE4CC"
          : "#2B2438";
  const verandaInk = period === "night" ? "#FFF7F1" : palette.ink;

  const loadAddaHub = useCallback(async () => {
    try {
      const hub = await shongiApi<AddaHubResponse>("/api/adda/hub");
      if (!hub) return;
      setPoolId(hub.poolId ?? null);
      if (hub.preferences?.viewMode === "simple") {
        setViewMode("simple");
      } else if (hub.preferences?.viewMode === "veranda") {
        setViewMode("veranda");
      }
      setAlbums(hub.albums ?? []);
      setPhotos(hub.photos ?? []);
      setLetters(hub.letters ?? []);
      setUnreadLettersCount(hub.unreadLettersCount ?? 0);
      setFamilyMembers(hub.familyMembers ?? []);
      const rooms = hub.activeLudoRooms ?? [];
      setActiveLudoRooms(rooms);
      setOpenLudoRoom((prev) => {
        if (!prev) return prev;
        return rooms.find((r) => r.id === prev.id) ?? prev;
      });
    } catch {
      // resilient offline fallback
    }
  }, []);

  useEffect(() => {
    void loadAddaHub();
  }, [loadAddaHub]);

  useEffect(() => {
    return mobileRealtime.subscribe((evt) => {
      if (
        evt.type === "adda_updated" ||
        evt.type === "letter_created" ||
        evt.type === "memory_created" ||
        evt.type === "ludo_updated"
      ) {
        void loadAddaHub();
      }
    });
  }, [loadAddaHub]);

  const jumpToSection = (nextTab: AddaTab) => {
    setTab(nextTab);
    if (sectionYRef.current > 0) {
      setTimeout(() => {
        scrollRef.current?.scrollTo({
          y: Math.max(0, sectionYRef.current - 12),
          animated: true,
        });
      }, 60);
    }
  };

  const toggleViewMode = async (next: ViewMode) => {
    setViewMode(next);
    await shongiApi("/api/adda/preferences", {
      method: "PATCH",
      body: { viewMode: next },
    }).catch(() => undefined);
  };

  const sendCompanionMessage = async (
    textOverride?: string,
    mode: "conversation" | "story" = "conversation"
  ) => {
    const text = (textOverride ?? chatInput).trim();
    if (!text) return;
    if (mode === "story") {
      setStoryBusy(true);
    } else {
      setChatBusy(true);
      setChatInput("");
      setMessages((prev) => [...prev, { role: "user", content: text }]);
    }
    try {
      const res = await shongiApi<{ reply: string }>("/api/companion", {
        method: "POST",
        body: {
          message: text,
          history: messages.slice(-6),
          voiceLanguage: prefs.language === "bn" ? "bn-BD" : "en-US",
          companionId: "tuni",
          mode,
        },
      });
      if (mode === "story") {
        setStoryText(res.reply);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: res.reply },
        ]);
      }
      speak(res.reply, prefs.language);
    } finally {
      setChatBusy(false);
      setStoryBusy(false);
    }
  };

  const resumableLudoRoom =
    activeLudoRooms.find(
      (r) => r.status === "active" || r.status === "waiting"
    ) ?? null;

  const handleStartLudo = async (mode: LudoMode) => {
    if (ludoBusy) return;
    setLudoBusy(true);
    setLudoError("");
    try {
      const res = await shongiApi<{ room: LudoRoomRecord }>("/api/adda/ludo", {
        method: "POST",
        body: { intent: "create", mode },
      });
      if (res?.room) {
        setOpenLudoRoom(res.room);
        setActiveLudoRooms((prev) => [
          res.room,
          ...prev.filter((r) => r.id !== res.room.id),
        ]);
        setLudoModalOpen(true);
      }
    } catch (err) {
      setLudoError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "লুডু রুম তৈরি করা যায়নি।"
            : "Could not start Ludo game."
      );
    } finally {
      setLudoBusy(false);
    }
  };

  const handleJoinLudoByCode = async () => {
    const clean = ludoJoinCode.trim().toUpperCase();
    if (!clean || ludoBusy) return;
    setLudoBusy(true);
    setLudoError("");
    try {
      const res = await shongiApi<{ room: LudoRoomRecord }>("/api/adda/ludo", {
        method: "POST",
        body: { intent: "join", roomIdOrCode: clean },
      });
      if (res?.room) {
        setLudoJoinCode("");
        setOpenLudoRoom(res.room);
        setActiveLudoRooms((prev) => [
          res.room,
          ...prev.filter((r) => r.id !== res.room.id),
        ]);
        setLudoModalOpen(true);
      }
    } catch (err) {
      setLudoError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "রুম কোডটি সঠিক নয় বা খেলা শেষ হয়ে গেছে।"
            : "Could not join Ludo room — please check the invite code."
      );
    } finally {
      setLudoBusy(false);
    }
  };

  const handleAnswerGame = async (
    game: CourtyardGameDef,
    correct: boolean
  ) => {
    setGameFeedback(
      correct
        ? isBengali
          ? "দারুণ! সঠিক উত্তর দিয়েছেন।"
          : "Wonderful! That is right."
        : isBengali
          ? "চমৎকার চেষ্টা! পরের খেলায় আরও মজা পাবেন।"
          : "Nice try! Enjoy exploring the next prompt."
    );
    await shongiApi("/api/adda/games/progress", {
      method: "POST",
      body: {
        gameKey: game.key,
        score: correct ? 10 : 5,
        difficulty: "relaxed",
        activeSeconds: 45,
        completed: true,
      },
    }).catch(() => undefined);
  };

  const verandaHotspots: {
    id: string;
    labelBn: string;
    labelEn: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  }[] = [
    {
      id: "teacup",
      labelBn: "একটু আড্ডা দিই",
      labelEn: "Chat over Tea",
      icon: "cafe-outline",
      onPress: () => jumpToSection("adda"),
    },
    {
      id: "radio",
      labelBn: "গল্প ও গান",
      labelEn: "Stories & Radio",
      icon: "radio-outline",
      onPress: () => jumpToSection("leisure"),
    },
    {
      id: "gameboard",
      labelBn: "খেলার উঠান",
      labelEn: "Games Courtyard",
      icon: "game-controller-outline",
      onPress: () => jumpToSection("courtyard"),
    },
    {
      id: "album",
      labelBn: "স্মৃতির অ্যালবাম",
      labelEn: "Photo Album",
      icon: "images-outline",
      onPress: () => jumpToSection("memories"),
    },
    {
      id: "letterbox",
      labelBn: "আজকের চিঠি",
      labelEn: "Family Letters",
      icon: "mail-outline",
      onPress: () => jumpToSection("letters"),
    },
    {
      id: "doyel",
      labelBn: "টুনি (সঙ্গী)",
      labelEn: "Tuni Companion",
      icon: "sparkles-outline",
      onPress: () => {
        jumpToSection("adda");
        speak(
          isBengali
            ? "আমি টুনি, আজ কেমন আছেন?"
            : "Hello from Tuni! How is your day going?"
        );
      },
    },
  ];

  const currentGame = COURTYARD_GAMES[activeGameIdx];

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        showSos
        onPressSos={() => setSosOpen(true)}
        subtitle={isBengali ? "বারান্দায় আড্ডা" : "The Living Veranda"}
      />

      <KeyboardAwareScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        baseBottomPadding={tabBottomPad + 12}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadAddaHub();
              setRefreshing(false);
            }}
            tintColor={palette.orange}
          />
        }
      >
        <View style={styles.rowBetween}>
          <ShongiText size={25} weight="800">
            {isBengali ? "আড্ডা ও উঠান" : "Adda & Veranda"}
          </ShongiText>
          <Pressable
            testID="adda-view-toggle"
            onPress={() =>
              toggleViewMode(viewMode === "veranda" ? "simple" : "veranda")
            }
            style={[
              styles.modePill,
              {
                backgroundColor: palette.surfacePeachStrong,
                borderColor: palette.orangePeach,
              },
            ]}
          >
            <ShongiText size={13} weight="700" color={palette.orange}>
              {viewMode === "veranda"
                ? isBengali
                  ? "সহজ ভিউ"
                  : "Simple View"
                : isBengali
                  ? "বারান্দা ভিউ"
                  : "Veranda View"}
            </ShongiText>
          </Pressable>
        </View>

        {/* Living Veranda Interactive Scene OR Simple Accessible List */}
        {viewMode === "veranda" ? (
          <View
            style={[
              styles.verandaCard,
              { backgroundColor: skyColor, borderColor: palette.orangePeach },
            ]}
          >
            <Svg width="100%" height={124} viewBox="0 0 360 124">
              <Rect x="0" y="0" width="360" height="124" fill={skyColor} rx="18" />
              <Circle
                cx="300"
                cy="32"
                r="18"
                fill={period === "night" ? "#FCE8B2" : "#FF8A42"}
                opacity={0.9}
              />
              <Rect x="0" y="84" width="360" height="8" fill="#8D4E2A" />
              <Rect x="24" y="84" width="8" height="40" fill="#8D4E2A" />
              <Rect x="108" y="84" width="8" height="40" fill="#8D4E2A" />
              <Rect x="192" y="84" width="8" height="40" fill="#8D4E2A" />
              <Rect x="276" y="84" width="8" height="40" fill="#8D4E2A" />
              <Rect x="48" y="64" width="32" height="20" rx="6" fill="#FFFFFF" />
              <Path
                d="M58 58 Q60 50 57 44 M68 58 Q70 50 67 44"
                stroke="#FF5900"
                strokeWidth="2"
                fill="none"
              />
              <Rect x="292" y="62" width="26" height="22" rx="4" fill="#D96B27" />
              <Ellipse cx="305" cy="52" rx="18" ry="12" fill="#2E7D32" />
              <Circle cx="164" cy="75" r="7" fill="#191919" />
              <Circle cx="171" cy="69" r="4.5" fill="#191919" />
              <Path d="M161 77 L167 77 L164 81 Z" fill="#FFFFFF" />
            </Svg>

            <ShongiText size={16} weight="800" color={verandaInk}>
              {isBengali
                ? "আপনার প্রিয় বারান্দা — যেকোনো বস্তুতে ট্যাপ করুন"
                : "Your Living Veranda — tap any familiar corner"}
            </ShongiText>

            <View style={styles.hotspotGrid}>
              {verandaHotspots.map((h) => (
                <Pressable
                  key={h.id}
                  testID={`veranda-${h.id}`}
                  onPress={h.onPress}
                  accessibilityRole="button"
                  style={[
                    styles.hotspotBtn,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.orangePeach,
                    },
                  ]}
                >
                  <Ionicons name={h.icon} size={20} color={palette.orange} />
                  <ShongiText size={13} weight="700" color={palette.ink}>
                    {isBengali ? h.labelBn : h.labelEn}
                  </ShongiText>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {verandaHotspots.map((h) => (
              <ShongiButton
                key={h.id}
                testID={`simple-veranda-${h.id}`}
                label={isBengali ? h.labelBn : h.labelEn}
                onPress={h.onPress}
                variant="soft"
                size="lg"
                icon={h.icon}
              />
            ))}
          </View>
        )}

        {/* Section anchor so Veranda shortcuts land cleanly here */}
        <View
          onLayout={(e) => {
            sectionYRef.current = e.nativeEvent.layout.y;
          }}
        >
          <SlidingSegmentTrack
            items={[
              { key: "adda" as AddaTab, label: isBengali ? "আড্ডা" : "Adda" },
              {
                key: "courtyard" as AddaTab,
                label: isBengali ? "উঠান" : "Courtyard",
              },
              {
                key: "leisure" as AddaTab,
                label: isBengali ? "অবসর" : "Leisure",
              },
              {
                key: "memories" as AddaTab,
                label: isBengali ? "স্মৃতির অ্যালবাম" : "Album",
              },
              {
                key: "letters" as AddaTab,
                label: isBengali ? "আজকের চিঠি" : "Letters",
                badge: unreadLettersCount > 0 ? unreadLettersCount : undefined,
              },
            ]}
            selectedKey={tab}
            onSelect={setTab}
          />
        </View>

        {/* TAB 1: ADDA AI COMPANION */}
        {tab === "adda" ? (
          <View style={{ gap: 10 }}>
            {messages.map((m, idx) => (
              <ShongiCard
                key={idx}
                tone={m.role === "assistant" ? "peach" : "white"}
              >
                <ShongiBadge
                  label={
                    m.role === "assistant"
                      ? isBengali
                        ? "টুনি (AI সঙ্গী)"
                        : "Tuni (AI Companion)"
                      : isBengali
                        ? "আপনি"
                        : "You"
                  }
                  tone={m.role === "assistant" ? "orange" : "neutral"}
                />
                <ShongiText size={16}>{m.content}</ShongiText>
              </ShongiCard>
            ))}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                testID="adda-chat-input"
                value={chatInput}
                onChangeText={setChatInput}
                placeholder={
                  isBengali ? "টুনির সাথে কথা বলুন..." : "Talk with Tuni..."
                }
                placeholderTextColor={palette.inkMuted}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    borderColor: palette.borderStrong,
                    color: palette.ink,
                    backgroundColor: palette.surface,
                  },
                ]}
              />
              <ShongiButton
                testID="adda-chat-send"
                label={isBengali ? "পাঠান" : "Send"}
                onPress={() => void sendCompanionMessage()}
                loading={chatBusy}
              />
            </View>
          </View>
        ) : null}

        {/* TAB 2: COURTYARD — FULL 15x15 FAMILY LUDO + 9 NOSTALGIC BENGALI GAMES */}
        {tab === "courtyard" ? (
          <View style={{ gap: 14 }}>
            <ShongiCard tone="peach">
              <View style={styles.rowBetween}>
                <ShongiText size={20} weight="800">
                  {isBengali ? "পারিবারিক লুডু" : "Family Ludo"}
                </ShongiText>
                <ShongiBadge
                  label={
                    resumableLudoRoom
                      ? resumableLudoRoom.state.diceValue !== null
                        ? isBengali
                          ? `ছক্কা: ${toBanglaDigits(resumableLudoRoom.state.diceValue)}`
                          : `Dice: ${resumableLudoRoom.state.diceValue}`
                        : isBengali
                          ? "খেলা চলছে"
                          : "Active game"
                      : isBengali
                        ? "১৫×১৫ বোর্ড"
                        : "15×15 Board"
                  }
                  tone="orange"
                />
              </View>

              <ShongiText size={14} color={palette.inkSecondary}>
                {isBengali
                  ? "কম্পিউটার, পরিবারের সদস্য অথবা পাশাপাশি বসে ঐতিহ্যবাহী লুডু বোর্ডে খেলুন।"
                  : "Play on the full 15×15 Ludo board against the computer, pass-and-play locally, or live with family."}
              </ShongiText>

              {resumableLudoRoom ? (
                <View
                  style={[
                    styles.resumeBox,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.orangePeach,
                    },
                  ]}
                >
                  <View style={{ gap: 3 }}>
                    <ShongiText size={15} weight="800">
                      {resumableLudoRoom.state.seats[0].name} vs{" "}
                      {resumableLudoRoom.state.seats[1].name}
                    </ShongiText>
                    <ShongiText size={13} color={palette.inkSecondary}>
                      {isBengali
                        ? resumableLudoRoom.state.lastEventBn
                        : resumableLudoRoom.state.lastEventEn}
                    </ShongiText>
                    {resumableLudoRoom.mode === "family" &&
                    resumableLudoRoom.inviteCode ? (
                      <ShongiText size={13} weight="700" color={palette.orange} bengali={false}>
                        {isBengali ? "কোড: " : "Code: "}
                        {resumableLudoRoom.inviteCode}
                      </ShongiText>
                    ) : null}
                  </View>
                  <ShongiButton
                    testID="ludo-resume-btn"
                    label={
                      isBengali
                        ? "লুডু বোর্ডে ফিরে যান"
                        : "Resume Ludo Board"
                    }
                    onPress={() => {
                      setOpenLudoRoom(resumableLudoRoom);
                      setLudoModalOpen(true);
                    }}
                    variant="primary"
                    size="lg"
                    icon="game-controller-outline"
                  />
                </View>
              ) : null}

              <View style={styles.ludoModesRow}>
                <ShongiButton
                  testID="ludo-start-btn"
                  label={isBengali ? "কম্পিউটার" : "vs Computer"}
                  onPress={() => void handleStartLudo("computer")}
                  loading={ludoBusy}
                  variant={resumableLudoRoom ? "secondary" : "primary"}
                  icon="hardware-chip-outline"
                  style={{ flexGrow: 1, minWidth: "46%" }}
                />
                <ShongiButton
                  testID="ludo-start-local-btn"
                  label={isBengali ? "পাশাপাশি ২ জন" : "Pass & Play"}
                  onPress={() => void handleStartLudo("local")}
                  loading={ludoBusy}
                  variant="secondary"
                  icon="people-outline"
                  style={{ flexGrow: 1, minWidth: "46%" }}
                />
                <ShongiButton
                  testID="ludo-start-family-btn"
                  label={
                    isBengali
                      ? "পরিবারের সাথে লাইভ খেলুন"
                      : "Invite Family (Live)"
                  }
                  onPress={() => void handleStartLudo("family")}
                  loading={ludoBusy}
                  variant="soft"
                  icon="heart-outline"
                  style={{ width: "100%" }}
                />
              </View>

              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  testID="ludo-join-code-input"
                  value={ludoJoinCode}
                  onChangeText={setLudoJoinCode}
                  autoCapitalize="characters"
                  placeholder={
                    isBengali ? "লুডু রুম কোড লিখুন..." : "Enter Ludo room code..."
                  }
                  placeholderTextColor={palette.inkMuted}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      borderColor: palette.borderStrong,
                      color: palette.ink,
                      backgroundColor: palette.surface,
                    },
                  ]}
                />
                <ShongiButton
                  testID="ludo-join-code-btn"
                  label={isBengali ? "যোগ দিন" : "Join"}
                  onPress={() => void handleJoinLudoByCode()}
                  loading={ludoBusy}
                  disabled={!ludoJoinCode.trim()}
                  variant="secondary"
                />
              </View>

              {ludoError ? (
                <ShongiText size={13} weight="700" color={palette.sosRed}>
                  {ludoError}
                </ShongiText>
              ) : null}
            </ShongiCard>

            {/* 9 Nostalgic Bengali Games */}
            <ShongiCard tone="white">
              <View style={styles.rowBetween}>
                <ShongiText size={19} weight="800">
                  {isBengali ? currentGame.titleBn : currentGame.titleEn}
                </ShongiText>
                <ShongiBadge
                  label={`${activeGameIdx + 1}/${COURTYARD_GAMES.length}`}
                  tone="orange"
                />
              </View>
              <ShongiText size={16}>
                {isBengali ? currentGame.promptBn : currentGame.promptEn}
              </ShongiText>
              <View style={{ gap: 8 }}>
                {currentGame.options.map((opt, idx) => (
                  <ShongiButton
                    key={idx}
                    testID={`courtyard-opt-${idx}`}
                    label={isBengali ? opt.labelBn : opt.labelEn}
                    onPress={() =>
                      void handleAnswerGame(currentGame, Boolean(opt.correct))
                    }
                    variant="secondary"
                  />
                ))}
              </View>
              {gameFeedback ? (
                <ShongiText
                  testID="courtyard-game-feedback"
                  size={15}
                  weight="700"
                  color={palette.confirmedGreen}
                >
                  {gameFeedback}
                </ShongiText>
              ) : null}
              <ShongiButton
                label={isBengali ? "পরের খেলায় যান →" : "Next Courtyard Game →"}
                onPress={() => {
                  setGameFeedback("");
                  setActiveGameIdx((i) => (i + 1) % COURTYARD_GAMES.length);
                }}
                variant="soft"
              />
            </ShongiCard>
          </View>
        ) : null}

        {/* TAB 3: LEISURE & STORIES */}
        {tab === "leisure" ? (
          <ShongiCard tone="peach">
            <ShongiText size={20} weight="800">
              {isBengali ? "অবসর · গল্প ও শান্ত সময়" : "Leisure & Bengali Stories"}
            </ShongiText>
            <ShongiButton
              testID="leisure-story-btn"
              label={
                isBengali ? "একটি ছোট্ট গল্প শোনাও" : "Tell me a soothing story"
              }
              onPress={() =>
                void sendCompanionMessage(
                  isBengali
                    ? "আমাকে বাংলার গ্রামের শান্ত একটি ছোট্ট গল্প বলুন।"
                    : "Tell me a calm nostalgic Bengali veranda story.",
                  "story"
                )
              }
              loading={storyBusy}
              size="lg"
              icon="book-outline"
            />
            {storyText ? (
              <ShongiCard tone="white">
                <ShongiText size={17}>{storyText}</ShongiText>
              </ShongiCard>
            ) : null}
          </ShongiCard>
        ) : null}

        {/* TAB 4: PHOTO ALBUM & VOICE STORIES */}
        {tab === "memories" ? (
          <AddaMemoriesPanel
            poolId={poolId}
            timezone={tz}
            albums={albums}
            photos={photos}
            familyMembers={familyMembers}
            onReloadHub={loadAddaHub}
          />
        ) : null}

        {/* TAB 5: FAMILY LETTERS WITH PHOTO ATTACHMENTS */}
        {tab === "letters" ? (
          <AddaLettersPanel
            currentUserId={profile?.id || ""}
            timezone={tz}
            letters={letters}
            familyMembers={familyMembers}
            onReloadHub={loadAddaHub}
            onConnectFamily={() => router.push("/(parent)/family" as never)}
          />
        ) : null}
      </KeyboardAwareScrollView>

      <NativeFamilyLudoModal
        visible={ludoModalOpen}
        room={openLudoRoom}
        currentUserId={profile?.id || ""}
        onRoomUpdated={(updated) => {
          setOpenLudoRoom(updated);
          setActiveLudoRooms((prev) => [
            updated,
            ...prev.filter((r) => r.id !== updated.id),
          ]);
        }}
        onStartNewRoom={handleStartLudo}
        onClose={() => {
          setLudoModalOpen(false);
          void loadAddaHub();
        }}
      />

      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.md,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  modePill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  verandaCard: {
    borderRadius: SHONGI_RADII.xl,
    borderWidth: 1.5,
    padding: SHONGI_SPACING.md,
    gap: 10,
  },
  hotspotGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  hotspotBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    minHeight: 44,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  resumeBox: {
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  ludoModesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
