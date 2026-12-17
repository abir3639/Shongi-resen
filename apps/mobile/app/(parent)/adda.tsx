import React, { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { getGreetingPeriod, toBanglaDigits } from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { SosSheet } from "@/components/SosSheet";
import { VoiceRecorderCard } from "@/components/VoiceRecorderCard";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

type AddaTab = "adda" | "courtyard" | "leisure" | "memories";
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

interface LudoRoomState {
  id: string;
  roomCode?: string;
  status: string;
  diceValue?: number | null;
  turnIndex?: number;
  players?: { name: string; color: string; tokens?: number[] }[];
}

export default function ParentAddaScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { profile } = useAuth();
  const { palette, prefs, isBengali, speak } = useA11yTheme();

  const [tab, setTab] = useState<AddaTab>(
    params.tab === "courtyard" ? "courtyard" : "adda"
  );
  const [viewMode, setViewMode] = useState<ViewMode>("veranda");
  const [sosOpen, setSosOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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

  // Family Ludo
  const [ludoRoom, setLudoRoom] = useState<LudoRoomState | null>(null);
  const [ludoBusy, setLudoBusy] = useState(false);

  // Courtyard nostalgic games
  const [activeGameIdx, setActiveGameIdx] = useState(0);
  const [gameFeedback, setGameFeedback] = useState("");

  // Leisure & Memories
  const [storyText, setStoryText] = useState("");
  const [storyBusy, setStoryBusy] = useState(false);
  const [letters, setLetters] = useState<
    { id: string; senderName?: string; bodyText?: string; createdAtUtc?: string }[]
  >([]);
  const [feedback, setFeedback] = useState("");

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
      const hub = await shongiApi<{
        preferences?: { viewMode?: string };
        ludoRooms?: LudoRoomState[];
        letters?: { id: string; senderName?: string; bodyText?: string; createdAtUtc?: string }[];
      }>("/api/adda/hub");
      if (hub.preferences?.viewMode === "simple") setViewMode("simple");
      if (hub.ludoRooms?.[0]) setLudoRoom(hub.ludoRooms[0]);
      if (hub.letters) setLetters(hub.letters);
    } catch {
      // resilient offline fallback
    }
  }, []);

  useEffect(() => {
    loadAddaHub();
  }, [loadAddaHub]);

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

  const handleStartLudo = async () => {
    setLudoBusy(true);
    try {
      const res = await shongiApi<{ room: LudoRoomState }>("/api/adda/ludo", {
        method: "POST",
        body: { intent: "create", mode: "computer" },
      });
      setLudoRoom(res.room);
    } finally {
      setLudoBusy(false);
    }
  };

  const handleLudoAction = async (
    action: "roll" | "move",
    tokenId?: number
  ) => {
    if (!ludoRoom) return;
    setLudoBusy(true);
    try {
      const res = await shongiApi<{ room: LudoRoomState }>("/api/adda/ludo", {
        method: "PATCH",
        body: { roomId: ludoRoom.id, action, tokenId },
      });
      setLudoRoom(res.room);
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
      onPress: () => setTab("adda"),
    },
    {
      id: "radio",
      labelBn: "গল্প ও গান",
      labelEn: "Stories & Radio",
      icon: "radio-outline",
      onPress: () => setTab("leisure"),
    },
    {
      id: "gameboard",
      labelBn: "খেলার উঠান",
      labelEn: "Games Courtyard",
      icon: "game-controller-outline",
      onPress: () => setTab("courtyard"),
    },
    {
      id: "album",
      labelBn: "স্মৃতির অ্যালবাম",
      labelEn: "Photo Album",
      icon: "images-outline",
      onPress: () => setTab("memories"),
    },
    {
      id: "letterbox",
      labelBn: "আজকের চিঠি",
      labelEn: "Family Letters",
      icon: "mail-outline",
      onPress: () => setTab("memories"),
    },
    {
      id: "doyel",
      labelBn: "টুনি (সঙ্গী)",
      labelEn: "Tuni Companion",
      icon: "sparkles-outline",
      onPress: () => {
        setTab("adda");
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

      <ScrollView
        contentContainerStyle={styles.scroll}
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
            <Svg width="100%" height={128} viewBox="0 0 360 128">
              <Rect x="0" y="0" width="360" height="128" fill={skyColor} rx="18" />
              {/* Warm Sun / Moon */}
              <Circle
                cx="300"
                cy="32"
                r="18"
                fill={period === "night" ? "#FCE8B2" : "#FF8A42"}
                opacity={0.9}
              />
              {/* Wooden Veranda Railing */}
              <Rect x="0" y="88" width="360" height="8" fill="#8D4E2A" />
              <Rect x="24" y="88" width="8" height="40" fill="#8D4E2A" />
              <Rect x="108" y="88" width="8" height="40" fill="#8D4E2A" />
              <Rect x="192" y="88" width="8" height="40" fill="#8D4E2A" />
              <Rect x="276" y="88" width="8" height="40" fill="#8D4E2A" />
              {/* Steaming Teacup on Table */}
              <Rect x="48" y="68" width="32" height="20" rx="6" fill="#FFFFFF" />
              <Path
                d="M58 62 Q60 54 57 48 M68 62 Q70 54 67 48"
                stroke="#FF5900"
                strokeWidth="2"
                fill="none"
              />
              {/* Potted Jasmine Plant */}
              <Rect x="292" y="66" width="26" height="22" rx="4" fill="#D96B27" />
              <Ellipse cx="305" cy="56" rx="18" ry="12" fill="#2E7D32" />
              {/* Doyel Bird Silhouette on Railing */}
              <Circle cx="164" cy="79" r="7" fill="#191919" />
              <Circle cx="171" cy="73" r="4.5" fill="#191919" />
              <Path d="M161 81 L167 81 L164 85 Z" fill="#FFFFFF" />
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

        <SlidingSegmentTrack
          items={[
            { key: "adda" as AddaTab, label: isBengali ? "আড্ডা" : "Adda" },
            { key: "courtyard" as AddaTab, label: isBengali ? "উঠান (খেলা)" : "Courtyard" },
            { key: "leisure" as AddaTab, label: isBengali ? "অবসর" : "Leisure" },
            { key: "memories" as AddaTab, label: isBengali ? "স্মৃতি ও চিঠি" : "Memories" },
          ]}
          selectedKey={tab}
          onSelect={setTab}
        />

        {feedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          </ShongiCard>
        ) : null}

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
                  isBengali
                    ? "টুনির সাথে কথা বলুন..."
                    : "Talk with Tuni..."
                }
                placeholderTextColor={palette.inkMuted}
                style={[
                  styles.input,
                  { flex: 1, borderColor: palette.borderStrong, color: palette.ink },
                ]}
              />
              <ShongiButton
                testID="adda-chat-send"
                label={isBengali ? "পাঠান" : "Send"}
                onPress={() => sendCompanionMessage()}
                loading={chatBusy}
              />
            </View>
          </View>
        ) : null}

        {/* TAB 2: COURTYARD — FAMILY LUDO + 9 NOSTALGIC BENGALI GAMES */}
        {tab === "courtyard" ? (
          <View style={{ gap: 14 }}>
            {/* Native Family Ludo */}
            <ShongiCard tone="peach">
              <View style={styles.rowBetween}>
                <ShongiText size={20} weight="800">
                  {isBengali ? "পারিবারিক লুডু" : "Family Ludo"}
                </ShongiText>
                <ShongiBadge
                  label={
                    ludoRoom
                      ? isBengali
                        ? `ছক্কা: ${toBanglaDigits(ludoRoom.diceValue ?? 0)}`
                        : `Dice: ${ludoRoom.diceValue ?? "-"}`
                      : isBengali
                        ? "নতুন খেলা"
                        : "Ready"
                  }
                  tone="orange"
                />
              </View>
              {!ludoRoom ? (
                <ShongiButton
                  testID="ludo-start-btn"
                  label={isBengali ? "লুডু খেলা শুরু করুন" : "Start Family Ludo"}
                  onPress={handleStartLudo}
                  loading={ludoBusy}
                  size="lg"
                  icon="dice-outline"
                />
              ) : (
                <View style={{ gap: 10 }}>
                  <View style={styles.ludoBoard}>
                    {[0, 1, 2, 3].map((tok) => (
                      <Pressable
                        key={tok}
                        testID={`ludo-token-${tok}`}
                        onPress={() => handleLudoAction("move", tok)}
                        style={[
                          styles.ludoToken,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.orange,
                          },
                        ]}
                      >
                        <ShongiText size={14} weight="800" color={palette.orange}>
                          {isBengali
                            ? `গুটি ${toBanglaDigits(tok + 1)}`
                            : `Token ${tok + 1}`}
                        </ShongiText>
                      </Pressable>
                    ))}
                  </View>
                  <ShongiButton
                    testID="ludo-roll-btn"
                    label={isBengali ? "ছক্কা চালুন 🎲" : "Roll Dice"}
                    onPress={() => handleLudoAction("roll")}
                    loading={ludoBusy}
                    size="hero"
                  />
                </View>
              )}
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
                      handleAnswerGame(currentGame, Boolean(opt.correct))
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
                sendCompanionMessage(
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
                <ShongiText size={16}>{storyText}</ShongiText>
              </ShongiCard>
            ) : null}
          </ShongiCard>
        ) : null}

        {/* TAB 4: MEMORIES & FAMILY LETTERS */}
        {tab === "memories" ? (
          <View style={{ gap: 12 }}>
            <VoiceRecorderCard
              title={
                isBengali
                  ? "পরিবারের জন্য গল্প বা চিঠি রেকর্ড করুন"
                  : "Record a Story or Memory for Family"
              }
              onSave={async ({ audioDataUrl, fallbackText }) => {
                await shongiApi("/api/adda/stories", {
                  method: "POST",
                  body: {
                    title: isBengali ? "বারান্দার স্মৃতি" : "Veranda Memory",
                    transcript: fallbackText || "Recorded voice memory",
                    audioDataUrl,
                  },
                }).catch(() => undefined);
                setFeedback(
                  isBengali
                    ? "আপনার স্মৃতি নিরাপদে সংরক্ষিত হয়েছে।"
                    : "Your memory has been saved."
                );
              }}
            />

            <ShongiText size={18} weight="800">
              {isBengali ? "আজকের চিঠি" : "Family Letters"}
            </ShongiText>
            {letters.length === 0 ? (
              <ShongiCard tone="muted">
                <ShongiText size={14} color={palette.inkSecondary}>
                  {isBengali
                    ? "পরিবারের কোনো চিঠি এলেই এখানে দেখা যাবে।"
                    : "Letters from your family will appear right here."}
                </ShongiText>
              </ShongiCard>
            ) : (
              letters.map((l) => (
                <ShongiCard key={l.id} tone="white">
                  <ShongiText size={15} weight="800">
                    {l.senderName || "Family"}
                  </ShongiText>
                  <ShongiText size={15}>{l.bodyText}</ShongiText>
                </ShongiCard>
              ))
            )}
          </View>
        ) : null}
      </ScrollView>

      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.md,
    paddingBottom: 40,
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
    gap: 6,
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
  ludoBoard: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  ludoToken: {
    width: "47%",
    padding: 14,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1.5,
    alignItems: "center",
  },
});
