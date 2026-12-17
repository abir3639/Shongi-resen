import React, { useMemo, useState } from "react";
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";
import * as Crypto from "expo-crypto";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import {
  DAILY_FUN_CATALOG,
  getTodayFunIndex,
  toBanglaDigits,
  type DailyMoodLevel,
  type FamilyGardenState,
  type FamilyMemory,
  type GuardianSharingGrant,
  type TodayHubPayload,
} from "@shongi/shared";
import { shongiApi, ShongiApiError } from "@/lib/api-client";
import { enqueueOfflineAction } from "@/lib/encrypted-offline-store";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import {
  FullScreenPhotoModal,
  PhotoAttachmentField,
} from "@/components/PhotoAttachmentField";
import { VoiceRecorderCard } from "@/components/VoiceRecorderCard";
import { SHONGI_RADII } from "@/theme/tokens";

const MOOD_LEVELS: {
  key: DailyMoodLevel;
  bn: string;
  en: string;
  dotColor: string;
}[] = [
  { key: "great", bn: "খুব ভালো", en: "Great", dotColor: "#17803D" },
  { key: "good", bn: "ভালো", en: "Good", dotColor: "#2F9E44" },
  { key: "okay", bn: "মোটামুটি", en: "Okay", dotColor: "#FF8A42" },
  { key: "sad", bn: "মন খারাপ", en: "Low", dotColor: "#D97706" },
  { key: "unwell", bn: "অসুস্থ", en: "Unwell", dotColor: "#DC2626" },
];

export function NativeMoodCheckInCard({
  userId,
  isOnline,
  hub,
  onRefreshHub,
}: {
  userId: string;
  isOnline: boolean;
  hub: TodayHubPayload | null;
  onRefreshHub: () => Promise<void>;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [selected, setSelected] = useState<DailyMoodLevel>(
    hub?.moodToday?.moodLevel || "good"
  );
  const [note, setNote] = useState(hub?.moodToday?.note || "");
  const [shareWithFamily, setShareWithFamily] = useState(
    hub?.moodToday?.isShared ?? true
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  const handleSaveMood = async (level: DailyMoodLevel) => {
    setSelected(level);
    setBusy(true);
    setFeedback("");
    const body = {
      moodLevel: level,
      note: note.trim(),
      isShared: shareWithFamily,
    };
    try {
      await shongiApi("/api/today/mood", { method: "POST", body });
      await onRefreshHub();
      setFeedback(
        isBengali ? "আজকের মনের অবস্থা সংরক্ষিত হয়েছে।" : "Today's mood saved."
      );
    } catch (err) {
      if (!isOnline || (err instanceof ShongiApiError && err.isNetworkError)) {
        await enqueueOfflineAction({
          accountId: userId,
          kind: "mood_log",
          endpoint: "/api/today/mood",
          body,
          idempotencyKey: Crypto.randomUUID(),
        });
        setFeedback(
          isBengali
            ? "অফলাইনে সংরক্ষিত হয়েছে — সংযোগ ফিরলে সিঙ্ক হবে।"
            : "Saved offline — will sync when connected."
        );
      } else {
        setFeedback(
          err instanceof Error ? err.message : "Could not save mood."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const history = hub?.moodHistory7d ?? [];

  return (
    <ShongiCard tone="white">
      <View style={styles.rowBetween}>
        <ShongiText size={18} weight="800">
          {isBengali ? "আজ মনটা কেমন লাগছে?" : "How are you feeling today?"}
        </ShongiText>
        {hub?.moodToday ? (
          <ShongiBadge
            label={
              isBengali
                ? MOOD_LEVELS.find((m) => m.key === hub.moodToday?.moodLevel)?.bn || ""
                : MOOD_LEVELS.find((m) => m.key === hub.moodToday?.moodLevel)?.en || ""
            }
            tone="confirmed"
          />
        ) : null}
      </View>

      <View style={styles.chipWrap}>
        {MOOD_LEVELS.map((m) => {
          const active = selected === m.key;
          return (
            <Pressable
              key={m.key}
              testID={`mood-btn-${m.key}`}
              onPress={() => void handleSaveMood(m.key)}
              disabled={busy}
              style={[
                styles.moodChip,
                {
                  backgroundColor: active
                    ? palette.surfacePeachStrong
                    : palette.surfaceMuted,
                  borderColor: active ? palette.orange : palette.border,
                },
              ]}
            >
              <View style={[styles.moodDot, { backgroundColor: m.dotColor }]} />
              <ShongiText
                size={14}
                weight="700"
                color={active ? palette.orange : palette.ink}
              >
                {isBengali ? m.bn : m.en}
              </ShongiText>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder={
          isBengali ? "একটু কথা লিখতে পারেন (ঐচ্ছিক)..." : "Add a short note (optional)..."
        }
        placeholderTextColor={palette.inkMuted}
        style={[
          styles.input,
          {
            borderColor: palette.borderStrong,
            color: palette.ink,
            backgroundColor: palette.surface,
          },
        ]}
      />

      <View style={styles.rowBetween}>
        <ShongiText size={13} color={palette.inkSecondary}>
          {isBengali ? "পরিবারের সাথে ভাগ করুন" : "Share with family"}
        </ShongiText>
        <Switch
          value={shareWithFamily}
          onValueChange={setShareWithFamily}
          trackColor={{ false: palette.borderStrong, true: palette.orangePeach }}
          thumbColor={shareWithFamily ? palette.orange : "#FFFFFF"}
        />
      </View>

      {history.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <ShongiText size={12} color={palette.inkSecondary}>
            {isBengali ? "গত ৭ দিন:" : "Last 7 days:"}
          </ShongiText>
          {history.slice(0, 7).map((entry) => {
            const c =
              MOOD_LEVELS.find((m) => m.key === entry.moodLevel)?.dotColor ||
              palette.orange;
            return (
              <View
                key={entry.id}
                style={[styles.historyDot, { backgroundColor: c }]}
              />
            );
          })}
        </View>
      ) : null}

      {feedback ? (
        <ShongiText size={13} weight="700" color={palette.confirmedGreen}>
          {feedback}
        </ShongiText>
      ) : null}
    </ShongiCard>
  );
}

export function NativeFamilyCircleStrip({
  hub,
  emergencyContacts,
  onAddFamily,
  onSendLoveTo,
  onOpenLetters,
}: {
  hub: TodayHubPayload | null;
  emergencyContacts: {
    id: string;
    name: string;
    relationship: string;
    phone: string;
    isPrimary: boolean;
  }[];
  onAddFamily: () => void;
  onSendLoveTo: (userId: string) => void;
  onOpenLetters: () => void;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [activeMember, setActiveMember] = useState<{
    id: string;
    userId?: string;
    name: string;
    relationship: string;
    phone: string;
    color: string;
  } | null>(null);

  const circleItems = useMemo(() => {
    const out: {
      id: string;
      userId?: string;
      name: string;
      relationship: string;
      phone: string;
      color: string;
    }[] = [];

    for (const m of hub?.familyCircle ?? []) {
      out.push({
        id: m.userId,
        userId: m.userId,
        name: m.displayName || m.fullName,
        relationship: m.relationshipLabel || (m.role === "caregiver" ? "Family" : "Parent"),
        phone: m.phone || "",
        color: m.avatarColor || "#FF5900",
      });
    }

    for (const c of emergencyContacts) {
      if (!out.some((o) => o.phone && c.phone && o.phone === c.phone)) {
        out.push({
          id: `ec-${c.id}`,
          name: c.name,
          relationship: c.relationship,
          phone: c.phone,
          color: "#FF8A42",
        });
      }
    }
    return out;
  }, [emergencyContacts, hub?.familyCircle]);

  return (
    <ShongiCard tone="white">
      <View style={styles.rowBetween}>
        <ShongiText size={18} weight="800">
          {isBengali ? "আমার পরিবার" : "My Family"}
        </ShongiText>
        <Pressable onPress={onAddFamily}>
          <ShongiText size={13} weight="700" color={palette.orange}>
            {isBengali ? "+ যুক্ত করুন" : "+ Add"}
          </ShongiText>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 14, paddingVertical: 4 }}
      >
        {circleItems.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => setActiveMember(m)}
            style={styles.circleMember}
          >
            <View style={[styles.circleAvatar, { backgroundColor: m.color }]}>
              <ShongiText size={18} weight="800" color="#FFFFFF" bengali={false}>
                {m.name.slice(0, 1).toUpperCase()}
              </ShongiText>
            </View>
            <ShongiText size={13} weight="700" numberOfLines={1} align="center">
              {m.name}
            </ShongiText>
            <ShongiText
              size={11}
              color={palette.inkSecondary}
              numberOfLines={1}
              align="center"
            >
              {m.relationship}
            </ShongiText>
          </Pressable>
        ))}

        <Pressable onPress={onAddFamily} style={styles.circleMember}>
          <View
            style={[
              styles.circleAvatar,
              {
                backgroundColor: palette.surfacePeach,
                borderColor: palette.orangePeach,
                borderWidth: 1.5,
              },
            ]}
          >
            <Ionicons name="add" size={24} color={palette.orange} />
          </View>
          <ShongiText size={13} weight="700" color={palette.orange} align="center">
            {isBengali ? "পরিবার" : "Connect"}
          </ShongiText>
        </Pressable>
      </ScrollView>

      <BottomSheetModal
        visible={Boolean(activeMember)}
        title={activeMember?.name || ""}
        onClose={() => setActiveMember(null)}
      >
        {activeMember ? (
          <View style={{ gap: 10 }}>
            <ShongiText size={14} color={palette.inkSecondary}>
              {activeMember.relationship}
            </ShongiText>
            {activeMember.phone ? (
              <ShongiButton
                label={
                  isBengali
                    ? `কল করুন (${activeMember.phone})`
                    : `Call ${activeMember.phone}`
                }
                onPress={() => {
                  const clean = activeMember.phone.replace(/[^\d+]/g, "");
                  Linking.openURL(`tel:${clean}`).catch(() => undefined);
                  setActiveMember(null);
                }}
                variant="primary"
                size="lg"
                icon="call-outline"
              />
            ) : null}
            {activeMember.userId ? (
              <ShongiButton
                label={isBengali ? "ভালোবাসা পাঠান" : "Send love"}
                onPress={() => {
                  const uid = activeMember.userId!;
                  setActiveMember(null);
                  onSendLoveTo(uid);
                }}
                variant="soft"
                size="lg"
                icon="heart-outline"
              />
            ) : null}
            <ShongiButton
              label={isBengali ? "চিঠি বা ছবি পাঠান" : "Send a letter or photo"}
              onPress={() => {
                setActiveMember(null);
                onOpenLetters();
              }}
              variant="secondary"
              icon="mail-outline"
            />
          </View>
        ) : null}
      </BottomSheetModal>
    </ShongiCard>
  );
}

export function NativeFamilyGardenCard({
  garden,
}: {
  garden: FamilyGardenState | null | undefined;
}) {
  const { palette, isBengali } = useA11yTheme();
  const stage = garden?.stage ?? 1;
  const flowers = garden?.flowersCount ?? 0;
  const leaves = garden?.leavesCount ?? 0;
  const hearts = garden?.heartsCount ?? 0;
  const butterflies = garden?.butterfliesCount ?? 0;

  return (
    <ShongiCard tone="white">
      <View style={styles.rowBetween}>
        <View>
          <ShongiText size={11} weight="800" color={palette.orange}>
            {isBengali ? "পারিবারিক বাগান" : "LIVING FAMILY GARDEN"}
          </ShongiText>
          <ShongiText size={19} weight="800">
            {isBengali ? "আমাদের বাগান" : "Our Family Garden"}
          </ShongiText>
        </View>
        <ShongiBadge
          label={
            isBengali
              ? `ধাপ ${toBanglaDigits(stage)}/৫`
              : `Stage ${stage}/5`
          }
          tone="confirmed"
        />
      </View>

      <View
        style={[
          styles.gardenCanvas,
          { backgroundColor: "#FFF8F2", borderColor: palette.orangePeach },
        ]}
      >
        <Svg width="100%" height={116} viewBox="0 0 320 116">
          <Rect x="0" y="84" width="320" height="32" rx="12" fill="#E8F3E6" />
          <Ellipse cx="160" cy="88" rx="115" ry="12" fill="#D5E8D1" />
          {/* Main stem grows with stage */}
          <Path
            d={`M160 88 Q156 ${70 - stage * 5} 160 ${54 - stage * 6}`}
            stroke="#2E7D52"
            strokeWidth={5}
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M158 72 Q132 62 126 70 Q138 80 158 76 Z"
            fill="#4CAF50"
          />
          <Path
            d="M162 66 Q188 56 194 64 Q182 74 162 70 Z"
            fill="#43A047"
          />
          {stage >= 2 ? (
            <Circle cx="160" cy={50 - stage * 5} r="12" fill="#FF8A42" />
          ) : null}
          {stage >= 2 ? (
            <Circle cx="160" cy={50 - stage * 5} r="5" fill="#FFF3D6" />
          ) : null}
          {stage >= 3 ? (
            <>
              <Path d="M104 86 Q102 68 106 58" stroke="#2E7D52" strokeWidth={3.5} fill="none" />
              <Circle cx="106" cy="54" r="8" fill="#FF5900" />
              <Circle cx="106" cy="54" r="3" fill="#FFF8E1" />
            </>
          ) : null}
          {stage >= 4 ? (
            <>
              <Path d="M216 86 Q218 66 214 56" stroke="#2E7D52" strokeWidth={3.5} fill="none" />
              <Circle cx="214" cy="52" r="9" fill="#FFB07C" />
              <Circle cx="214" cy="52" r="3.5" fill="#FF5900" />
            </>
          ) : null}
          {stage >= 5 ? (
            <>
              <Circle cx="82" cy="34" r="4" fill="#FF8A42" opacity={0.85} />
              <Circle cx="242" cy="30" r="4.5" fill="#FF5900" opacity={0.75} />
            </>
          ) : null}
        </Svg>
      </View>

      <ShongiText size={13} color={palette.inkSecondary}>
        {isBengali
          ? `ফুল: ${toBanglaDigits(flowers)} · পাতা: ${toBanglaDigits(leaves)} · প্রজাপতি: ${toBanglaDigits(butterflies)} · ভালোবাসা: ${toBanglaDigits(hearts)}`
          : `Flowers: ${flowers} · Leaves: ${leaves} · Butterflies: ${butterflies} · Hearts: ${hearts}`}
      </ShongiText>
    </ShongiCard>
  );
}

export function NativeCompanionCard() {
  const { palette, prefs, isBengali, speak } = useA11yTheme();
  const [chatOpen, setChatOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<
    { id: string; role: "user" | "assistant"; text: string }[]
  >([]);

  const quickPrompts = isBengali
    ? [
        "আজকের জন্য একটি সুন্দর গল্প বলো",
        "বিকেলের হালকা নাশতার পরামর্শ দাও",
        "মন ভালো করার একটি কথা বলো",
      ]
    : [
        "Tell me a warm short Bengali story",
        "Suggest a gentle evening snack",
        "Share a calming reflection for today",
      ];

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || busy) return;
    setChatOpen(true);
    setBusy(true);
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: clean },
    ]);
    try {
      const res = await shongiApi<{ reply?: string; message?: string }>(
        "/api/companion",
        {
          method: "POST",
          body: {
            message: clean,
            voiceLanguage: prefs.language === "bn" ? "bn-BD" : "en-US",
          },
        }
      );
      const replyText =
        res.reply ||
        res.message ||
        (isBengali
          ? "আমি আপনার সাথেই আছি। বলুন আর কী নিয়ে কথা বলবেন?"
          : "I am right here with you. What else would you like to talk about?");
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", text: replyText },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: isBengali
            ? "এই মুহূর্তে উত্তর আনা যায়নি। একটু পরে আবার চেষ্টা করুন।"
            : "Could not reach your companion right now. Please try again in a moment.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ShongiCard tone="peach">
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <ShongiText size={11} weight="800" color={palette.orange}>
            {isBengali ? "সঙ্গী বন্ধু" : "SHONGI COMPANION"}
          </ShongiText>
          <ShongiText size={19} weight="800">
            {isBengali ? "একটু গল্প করবেন?" : "Chat with Shongi"}
          </ShongiText>
        </View>
        <Ionicons name="sparkles-outline" size={24} color={palette.orange} />
      </View>

      <View style={styles.chipWrap}>
        {quickPrompts.map((p) => (
          <Pressable
            key={p}
            onPress={() => void sendPrompt(p)}
            style={[
              styles.promptChip,
              { backgroundColor: palette.surface, borderColor: palette.orangePeach },
            ]}
          >
            <ShongiText size={13} weight="600" color={palette.ink}>
              {p}
            </ShongiText>
          </Pressable>
        ))}
      </View>

      <ShongiButton
        testID="today-companion-open-btn"
        label={isBengali ? "কথা শুরু করুন" : "Open companion"}
        onPress={() => setChatOpen(true)}
        variant="primary"
        icon="chatbubble-ellipses-outline"
      />

      <BottomSheetModal
        visible={chatOpen}
        title={isBengali ? "সঙ্গী এআই বন্ধু" : "Shongi Companion"}
        onClose={() => setChatOpen(false)}
      >
        <View style={{ gap: 10 }}>
          {messages.length === 0 ? (
            <ShongiText size={14} color={palette.inkSecondary}>
              {isBengali
                ? "গল্প, রান্না, কবিতা বা যেকোনো বিষয়ে কথা বলুন।"
                : "Ask for a calm story, recipe tip, or friendly conversation."}
            </ShongiText>
          ) : (
            messages.map((m) => (
              <ShongiCard
                key={m.id}
                tone={m.role === "user" ? "muted" : "peach"}
              >
                <ShongiText size={15}>{m.text}</ShongiText>
                {m.role === "assistant" ? (
                  <Pressable
                    onPress={() => speak(m.text, prefs.language)}
                    style={{ alignSelf: "flex-start", paddingTop: 4 }}
                  >
                    <ShongiText size={13} weight="700" color={palette.orange}>
                      {isBengali ? "পড়ে শোনাও" : "Read aloud"}
                    </ShongiText>
                  </Pressable>
                ) : null}
              </ShongiCard>
            ))
          )}

          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={
              isBengali ? "আপনার কথা লিখুন..." : "Write a message..."
            }
            placeholderTextColor={palette.inkMuted}
            style={[
              styles.input,
              {
                borderColor: palette.borderStrong,
                color: palette.ink,
                backgroundColor: palette.surface,
              },
            ]}
          />
          <ShongiButton
            label={isBengali ? "পাঠান" : "Send"}
            onPress={() => void sendPrompt(input)}
            loading={busy}
            disabled={!input.trim()}
          />
        </View>
      </BottomSheetModal>
    </ShongiCard>
  );
}

const MINI_PAIR_ICONS = ["🌺", "☕", "🌙", "🌺", "☕", "🌙"];

export function NativeDailyFunCard({
  localDate,
  onRefreshHub,
}: {
  localDate: string;
  onRefreshHub: () => Promise<void>;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [mode, setMode] = useState<"riddle" | "match">("riddle");
  const [offset, setOffset] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [funDoneMsg, setFunDoneMsg] = useState("");

  // 6-tile mini memory match
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);

  const item =
    DAILY_FUN_CATALOG[(getTodayFunIndex(localDate) + offset) % DAILY_FUN_CATALOG.length];

  const recordFunCompletion = async (
    activityId: string,
    activityKind: string,
    activityTitle: string
  ) => {
    try {
      await shongiApi("/api/today/fun", {
        method: "POST",
        body: { activityId, activityKind, activityTitle },
      });
      await onRefreshHub();
      setFunDoneMsg(
        isBengali
          ? "দারুণ! আপনার বাগানে একটি নতুন পাতা যোগ হয়েছে।"
          : "Lovely! A fresh leaf grew in your family garden."
      );
    } catch {
      // non-blocking
    }
  };

  const handleTileTap = (idx: number) => {
    if (matched.includes(idx) || flipped.includes(idx) || flipped.length >= 2) {
      return;
    }
    const next = [...flipped, idx];
    setFlipped(next);
    if (next.length === 2) {
      const [a, b] = next;
      if (MINI_PAIR_ICONS[a] === MINI_PAIR_ICONS[b]) {
        const nextMatched = [...matched, a, b];
        setMatched(nextMatched);
        setFlipped([]);
        if (nextMatched.length === MINI_PAIR_ICONS.length) {
          void recordFunCompletion(
            `mini-match-${localDate}`,
            "memory_match",
            "Mini Memory Match"
          );
        }
      } else {
        setTimeout(() => setFlipped([]), 650);
      }
    }
  };

  return (
    <ShongiCard tone="white">
      <View style={styles.rowBetween}>
        <View>
          <ShongiText size={11} weight="800" color={palette.orange}>
            {isBengali ? "আজকের আনন্দ" : "DAILY FUN"}
          </ShongiText>
          <ShongiText size={19} weight="800">
            {isBengali ? "ধাঁধা ও মজার খেলা" : "Gentle Brain Play"}
          </ShongiText>
        </View>
        <ShongiBadge
          label={isBengali ? item.badgeBn : item.badgeEn}
          tone="orange"
        />
      </View>

      <SlidingSegmentTrack
        items={[
          { key: "riddle" as const, label: isBengali ? "ধাঁধা" : "Riddle" },
          { key: "match" as const, label: isBengali ? "মিল খেলা" : "Memory Match" },
        ]}
        selectedKey={mode}
        onSelect={setMode}
      />

      {mode === "riddle" ? (
        <View style={{ gap: 10 }}>
          <ShongiText size={17} weight="700">
            {isBengali ? item.promptBn : item.promptEn}
          </ShongiText>
          {showHint ? (
            <ShongiText size={14} color={palette.inkSecondary}>
              {isBengali ? `ইঙ্গিত: ${item.hintBn}` : `Hint: ${item.hintEn}`}
            </ShongiText>
          ) : null}
          {showAnswer ? (
            <ShongiCard tone="confirmed">
              <ShongiText size={16} weight="800" color={palette.confirmedGreen}>
                {isBengali ? item.answerBn : item.answerEn}
              </ShongiText>
              <ShongiText size={13} color={palette.inkSecondary}>
                {isBengali ? item.explanationBn : item.explanationEn}
              </ShongiText>
            </ShongiCard>
          ) : null}

          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {!showHint && !showAnswer ? (
              <ShongiButton
                label={isBengali ? "ইঙ্গিত দেখুন" : "Hint"}
                onPress={() => setShowHint(true)}
                variant="secondary"
              />
            ) : null}
            {!showAnswer ? (
              <ShongiButton
                label={isBengali ? "উত্তর দেখুন" : "Reveal answer"}
                onPress={() => {
                  setShowAnswer(true);
                  void recordFunCompletion(
                    item.id,
                    item.kind,
                    isBengali ? item.badgeBn : item.badgeEn
                  );
                }}
                variant="primary"
              />
            ) : (
              <ShongiButton
                label={isBengali ? "আরেকটি ধাঁধা" : "Next riddle"}
                onPress={() => {
                  setOffset((o) => o + 1);
                  setShowHint(false);
                  setShowAnswer(false);
                  setFunDoneMsg("");
                }}
                variant="soft"
              />
            )}
          </View>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={styles.matchGrid}>
            {MINI_PAIR_ICONS.map((symbol, idx) => {
              const revealed = flipped.includes(idx) || matched.includes(idx);
              return (
                <Pressable
                  key={idx}
                  onPress={() => handleTileTap(idx)}
                  style={[
                    styles.matchTile,
                    {
                      backgroundColor: matched.includes(idx)
                        ? palette.confirmedGreenBg
                        : revealed
                          ? palette.surfacePeach
                          : palette.surfaceMuted,
                      borderColor: matched.includes(idx)
                        ? palette.confirmedGreenBorder
                        : palette.border,
                    },
                  ]}
                >
                  <ShongiText size={24} weight="800">
                    {revealed ? symbol : "?"}
                  </ShongiText>
                </Pressable>
              );
            })}
          </View>
          {matched.length === MINI_PAIR_ICONS.length ? (
            <ShongiButton
              label={isBengali ? "আবার খেলুন" : "Play again"}
              onPress={() => {
                setMatched([]);
                setFlipped([]);
              }}
              variant="soft"
            />
          ) : null}
        </View>
      )}

      {funDoneMsg ? (
        <ShongiText size={13} weight="700" color={palette.confirmedGreen}>
          {funDoneMsg}
        </ShongiText>
      ) : null}
    </ShongiCard>
  );
}

export function NativeTodaysMemoryCard({
  hub,
  onRefreshHub,
}: {
  hub: TodayHubPayload | null;
  onRefreshHub: () => Promise<void>;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewerMemory, setViewerMemory] = useState<FamilyMemory | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [audienceScope, setAudienceScope] = useState<"private" | "family">(
    "private"
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const latestMemory = hub?.memories?.[0] ?? null;

  const handleUpload = async () => {
    if (!photoDataUrl) {
      setErrorMsg(
        isBengali ? "প্রথমে একটি ছবি বেছে নিন।" : "Please choose a photo first."
      );
      return;
    }
    setBusy(true);
    setErrorMsg("");
    try {
      await shongiApi("/api/today/memories", {
        method: "POST",
        body: {
          imageDataUrl: photoDataUrl,
          caption: caption.trim(),
          audienceScope,
        },
      });
      setPhotoDataUrl(null);
      setCaption("");
      setUploadOpen(false);
      await onRefreshHub();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBengali
            ? "ছবি সংরক্ষণ করা যায়নি।"
            : "Could not save photo memory."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFavorite = async (mem: FamilyMemory) => {
    try {
      await shongiApi(`/api/today/memories/${mem.id}`, {
        method: "PATCH",
        body: { isFavorite: !mem.isFavorite },
      });
      await onRefreshHub();
    } catch {
      // non-blocking
    }
  };

  return (
    <ShongiCard tone="white">
      <View style={styles.rowBetween}>
        <View>
          <ShongiText size={11} weight="800" color={palette.orange}>
            {isBengali ? "স্মৃতির ফ্রেম" : "TODAY'S MEMORY"}
          </ShongiText>
          <ShongiText size={19} weight="800">
            {isBengali ? "আজকের স্মৃতি" : "Today's Memory"}
          </ShongiText>
        </View>
        <ShongiButton
          testID="today-memory-add-btn"
          label={isBengali ? "+ ছবি যোগ" : "+ Add photo"}
          onPress={() => setUploadOpen(true)}
          variant="soft"
        />
      </View>

      {latestMemory ? (
        <View style={{ gap: 8 }}>
          <Pressable onPress={() => setViewerMemory(latestMemory)}>
            <Image
              source={{ uri: latestMemory.imageDataUrl }}
              style={styles.memoryFrameImage}
              resizeMode="cover"
            />
          </Pressable>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <ShongiText size={15} weight="700">
                {latestMemory.caption ||
                  (isBengali ? "পারিবারিক স্মৃতি" : "Family memory")}
              </ShongiText>
              <ShongiText size={12} color={palette.inkSecondary}>
                {latestMemory.uploaderName} · {latestMemory.capturedDate}
              </ShongiText>
            </View>
            <Pressable
              onPress={() => void handleToggleFavorite(latestMemory)}
              accessibilityRole="button"
              style={styles.favBtn}
            >
              <Ionicons
                name={latestMemory.isFavorite ? "heart" : "heart-outline"}
                size={22}
                color={palette.orange}
              />
            </Pressable>
          </View>
        </View>
      ) : (
        <ShongiText size={14} color={palette.inkSecondary}>
          {isBengali
            ? "আপনার প্রিয় একটি মুহূর্তের ছবি এখানে সাজিয়ে রাখুন।"
            : "Frame a warm family photo here to revisit anytime."}
        </ShongiText>
      )}

      <BottomSheetModal
        visible={uploadOpen}
        title={isBengali ? "আজকের স্মৃতিতে ছবি যোগ করুন" : "Add a photo memory"}
        onClose={() => setUploadOpen(false)}
      >
        <View style={{ gap: 12 }}>
          <PhotoAttachmentField
            photoDataUrl={photoDataUrl}
            onChange={setPhotoDataUrl}
            testIDPrefix="today-memory-photo"
          />
          <TextInput
            value={caption}
            onChangeText={setCaption}
            placeholder={
              isBengali ? "ছবির ক্যাপশন (ঐচ্ছিক)..." : "Photo caption (optional)..."
            }
            placeholderTextColor={palette.inkMuted}
            style={[
              styles.input,
              {
                borderColor: palette.borderStrong,
                color: palette.ink,
                backgroundColor: palette.surface,
              },
            ]}
          />
          <SlidingSegmentTrack
            items={[
              { key: "private" as const, label: isBengali ? "শুধু আমি" : "Only me" },
              ...(hub?.poolId
                ? [
                    {
                      key: "family" as const,
                      label: isBengali ? "পরিবারের সবাই" : "Family",
                    },
                  ]
                : []),
            ]}
            selectedKey={audienceScope}
            onSelect={setAudienceScope}
          />
          {errorMsg ? (
            <ShongiText size={13} weight="700" color={palette.sosRed}>
              {errorMsg}
            </ShongiText>
          ) : null}
          <ShongiButton
            label={isBengali ? "স্মৃতি সংরক্ষণ করুন" : "Save memory"}
            onPress={() => void handleUpload()}
            loading={busy}
            size="lg"
          />
        </View>
      </BottomSheetModal>

      <FullScreenPhotoModal
        visible={Boolean(viewerMemory)}
        imageUri={viewerMemory?.imageDataUrl ?? null}
        caption={viewerMemory?.caption}
        onClose={() => setViewerMemory(null)}
      />
    </ShongiCard>
  );
}

export function NativeSharingFooterCard({
  grants,
  hub,
  onEditSharing,
  onSavePreferences,
}: {
  grants: GuardianSharingGrant[];
  hub: TodayHubPayload | null;
  onEditSharing: () => void;
  onSavePreferences: (patch: {
    notifyMoments?: boolean;
    notifyMemories?: boolean;
    notifyGarden?: boolean;
    notifyFun?: boolean;
  }) => Promise<void>;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);

  const approved = grants.filter((g) => g.status === "approved");

  const handleSaveVoiceCheckIn = async (res: {
    audioDataUrl: string | null;
    fallbackText: string;
  }) => {
    setSavingVoice(true);
    try {
      await shongiApi("/api/guardian/check-ins", {
        method: "POST",
        body: {
          kind: "im_okay",
          mood: "good",
          note:
            res.fallbackText ||
            (isBengali ? "ভয়েস খোঁজ পাঠানো হয়েছে" : "Voice check-in recorded"),
          audioDataUrl: res.audioDataUrl,
          idempotencyKey: Crypto.randomUUID(),
        },
      });
    } finally {
      setSavingVoice(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <ShongiCard tone="white">
        <View style={styles.rowBetween}>
          <ShongiText size={17} weight="800" style={{ flex: 1 }}>
            {isBengali ? "আপনার আপডেট কে কে পান" : "Who gets your updates"}
          </ShongiText>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable onPress={() => setPrefsOpen(true)}>
              <ShongiText size={13} weight="700" color={palette.inkSecondary}>
                {isBengali ? "অ্যালার্ট" : "Alerts"}
              </ShongiText>
            </Pressable>
            <Pressable onPress={onEditSharing}>
              <ShongiText size={13} weight="700" color={palette.orange}>
                {isBengali ? "পরিবর্তন" : "Edit"}
              </ShongiText>
            </Pressable>
          </View>
        </View>

        {approved.length === 0 ? (
          <ShongiText size={14} color={palette.inkSecondary}>
            {isBengali
              ? "এই মুহূর্তে আপনার তথ্য কেবল আপনিই দেখতে পারেন।"
              : "Only you can see your records right now."}
          </ShongiText>
        ) : (
          <View style={{ gap: 6 }}>
            {approved.map((g) => (
              <View key={g.id} style={styles.rowBetween}>
                <ShongiText size={14} weight="700">
                  {g.caregiverName}
                </ShongiText>
                <ShongiBadge
                  label={
                    isBengali ? "অনুমোদিত পরিবার" : g.caregiverRelationship || "Approved"
                  }
                  tone="confirmed"
                />
              </View>
            ))}
          </View>
        )}

        <Pressable
          onPress={() => setVoiceOpen((v) => !v)}
          style={[styles.voiceToggle, { borderTopColor: palette.border }]}
        >
          <Ionicons name="mic-outline" size={18} color={palette.orange} />
          <ShongiText size={14} weight="700" color={palette.orange} style={{ flex: 1 }}>
            {isBengali ? "বাংলা ভয়েস খোঁজখবর" : "Daily Voice Check-in"}
          </ShongiText>
          <Ionicons
            name={voiceOpen ? "chevron-up" : "chevron-down"}
            size={18}
            color={palette.inkSecondary}
          />
        </Pressable>

        {voiceOpen ? (
          <VoiceRecorderCard
            title={
              isBengali ? "আজ কেমন আছেন বলে পাঠান" : "Record a quick voice check-in"
            }
            onSave={handleSaveVoiceCheckIn}
            saving={savingVoice}
          />
        ) : null}
      </ShongiCard>

      <BottomSheetModal
        visible={prefsOpen}
        title={isBengali ? "আজকের নোটিফিকেশন পছন্দ" : "Today Notification Preferences"}
        onClose={() => setPrefsOpen(false)}
      >
        <View style={{ gap: 12 }}>
          {(
            [
              ["notifyMoments", "ভালোবাসার মুহূর্ত", "Family Moments"],
              ["notifyMemories", "নতুন ছবি ও স্মৃতি", "Photo Memories"],
              ["notifyGarden", "বাগানের আপডেট", "Family Garden"],
              ["notifyFun", "দৈনিক ধাঁধা", "Daily Fun"],
            ] as const
          ).map(([key, bn, en]) => {
            const val = hub?.preferences?.[key] ?? true;
            return (
              <View key={key} style={styles.rowBetween}>
                <ShongiText size={15} weight="600">
                  {isBengali ? bn : en}
                </ShongiText>
                <Switch
                  value={val}
                  onValueChange={(next) =>
                    void onSavePreferences({ [key]: next })
                  }
                  trackColor={{
                    false: palette.borderStrong,
                    true: palette.orangePeach,
                  }}
                  thumbColor={val ? palette.orange : "#FFFFFF"}
                />
              </View>
            );
          })}
        </View>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  moodChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
    minHeight: 44,
  },
  moodDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  historyDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  circleMember: {
    width: 72,
    alignItems: "center",
    gap: 4,
  },
  circleAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
  },
  gardenCanvas: {
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
    overflow: "hidden",
    paddingTop: 6,
  },
  promptChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  matchGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 8,
  },
  matchTile: {
    width: "31%",
    minHeight: 68,
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  memoryFrameImage: {
    width: "100%",
    height: 196,
    borderRadius: SHONGI_RADII.md,
    backgroundColor: "#F4F4F4",
  },
  favBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  voiceToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 4,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
});
