import React, { useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import * as Crypto from "expo-crypto";
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import {
  formatTimeInTimezone,
  type FamilyMoment,
  type FamilyMomentType,
  type TodayHubPayload,
} from "@shongi/shared";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiText,
} from "@/components/ShongiUI";
import {
  FullScreenPhotoModal,
  PhotoAttachmentField,
} from "@/components/PhotoAttachmentField";
import { InlineVoiceAttachment } from "@/components/VoiceRecorderCard";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

const MOMENT_OPTIONS: {
  type: FamilyMomentType;
  en: string;
  bn: string;
  defaultEn: string;
  defaultBn: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    type: "love",
    en: "Send love",
    bn: "ভালোবাসা",
    defaultEn: "Sending lots of love and prayers.",
    defaultBn: "অনেক ভালোবাসা ও দোয়া রইলো।",
    icon: "heart-outline",
  },
  {
    type: "hug",
    en: "Virtual hug",
    bn: "আলিঙ্গন",
    defaultEn: "Sending a warm hug across the miles.",
    defaultBn: "তোমাকে একটি উষ্ণ আলিঙ্গন পাঠালাম।",
    icon: "happy-outline",
  },
  {
    type: "good_morning",
    en: "Good morning",
    bn: "শুভ সকাল",
    defaultEn: "Good morning! Hope you have a gentle day.",
    defaultBn: "শুভ সকাল! আজকের দিনটা সুন্দর কাটুক।",
    icon: "sunny-outline",
  },
  {
    type: "good_night",
    en: "Good night",
    bn: "শুভ রাত্রি",
    defaultEn: "Good night and peaceful rest.",
    defaultBn: "শুভ রাত্রি, ভালো ঘুম হোক।",
    icon: "moon-outline",
  },
  {
    type: "note",
    en: "Personal note",
    bn: "ছোট বার্তা",
    defaultEn: "",
    defaultBn: "",
    icon: "create-outline",
  },
  {
    type: "photo",
    en: "Share photo",
    bn: "ছবি পাঠান",
    defaultEn: "",
    defaultBn: "",
    icon: "image-outline",
  },
  {
    type: "voice",
    en: "Voice note",
    bn: "ভয়েস বার্তা",
    defaultEn: "",
    defaultBn: "",
    icon: "mic-outline",
  },
];

function GlossyDimensionalHeart() {
  return (
    <Svg width={66} height={62} viewBox="0 0 80 76">
      <Defs>
        <RadialGradient id="heartBody" cx="35%" cy="30%" r="72%">
          <Stop offset="0%" stopColor="#FFB07C" />
          <Stop offset="45%" stopColor="#FF6B2B" />
          <Stop offset="100%" stopColor="#D93D00" />
        </RadialGradient>
        <RadialGradient id="heartGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#FF8A42" stopOpacity="0.34" />
          <Stop offset="100%" stopColor="#FF8A42" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx="40" cy="66" rx="22" ry="6" fill="url(#heartGlow)" />
      <Path
        d="M40 64 C37 61.5 12 45 12 26.5 C12 16 20 9 29 9 C34.5 9 38.2 11.8 40 15.6 C41.8 11.8 45.5 9 51 9 C60 9 68 16 68 26.5 C68 45 43 61.5 40 64 Z"
        fill="url(#heartBody)"
      />
      <Ellipse
        cx="28"
        cy="22"
        rx="7.5"
        ry="4.2"
        transform="rotate(-26 28 22)"
        fill="#FFFFFF"
        opacity={0.42}
      />
      <Circle cx="60" cy="14" r="2.6" fill="#FF8A42" opacity={0.65} />
      <Circle cx="16" cy="12" r="2" fill="#FFB07C" opacity={0.8} />
    </Svg>
  );
}

export function NativeFamilyMomentsCard({
  currentUserId,
  hub,
  tz,
  onRefreshHub,
  onConnectFamily,
  externalComposeRecipientId,
  onClearExternalCompose,
}: {
  currentUserId: string;
  hub: TodayHubPayload | null;
  tz: string;
  onRefreshHub: () => Promise<void>;
  onConnectFamily: () => void;
  externalComposeRecipientId?: string | null;
  onClearExternalCompose?: () => void;
}) {
  const { palette, prefs, isBengali } = useA11yTheme();
  const [composeOpen, setComposeOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewerImage, setViewerImage] = useState<string | null>(null);

  const [recipientId, setRecipientId] = useState<string>("");
  const [momentType, setMomentType] = useState<FamilyMomentType>("love");
  const [messageText, setMessageText] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const familyCircle = useMemo(
    () => hub?.familyCircle ?? [],
    [hub?.familyCircle]
  );
  const moments = useMemo(() => hub?.moments ?? [], [hub?.moments]);
  const latestReceived = useMemo(
    () => moments.find((m) => m.senderId !== currentUserId) ?? moments[0] ?? null,
    [currentUserId, moments]
  );

  // Allow Family Circle strip to trigger composer for a chosen member
  React.useEffect(() => {
    if (externalComposeRecipientId) {
      setRecipientId(externalComposeRecipientId);
      setMomentType("love");
      setReplyToId(null);
      setComposeOpen(true);
      onClearExternalCompose?.();
    }
  }, [externalComposeRecipientId, onClearExternalCompose]);

  const openComposer = (opts?: {
    targetRecipientId?: string;
    initialType?: FamilyMomentType;
    replyTo?: string | null;
  }) => {
    const defaultRecipient =
      opts?.targetRecipientId ||
      (latestReceived && latestReceived.senderId !== currentUserId
        ? latestReceived.senderId
        : familyCircle[0]?.userId) ||
      "";
    setRecipientId(defaultRecipient);
    setMomentType(opts?.initialType || "love");
    setReplyToId(opts?.replyTo ?? null);
    setErrorMsg("");
    setComposeOpen(true);
  };

  const handleQuickSendLoveBack = async () => {
    const targetId =
      latestReceived && latestReceived.senderId !== currentUserId
        ? latestReceived.senderId
        : familyCircle[0]?.userId;
    if (!targetId) {
      onConnectFamily();
      return;
    }
    setSending(true);
    setFeedback("");
    setErrorMsg("");
    try {
      await shongiApi("/api/today/moments", {
        method: "POST",
        body: {
          recipientId: targetId,
          momentType: "love",
          messageText: isBengali
            ? "অনেক ভালোবাসা ও দোয়া রইলো।"
            : "Sending lots of love your way.",
          replyToMomentId: latestReceived?.id ?? null,
          idempotencyKey: Crypto.randomUUID(),
        },
      });
      await onRefreshHub();
      setFeedback(isBengali ? "ভালোবাসা পাঠানো হয়েছে!" : "Love sent!");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBengali
            ? "পাঠানো যায়নি — আবার চেষ্টা করুন।"
            : "Could not send — please try again."
      );
    } finally {
      setSending(false);
    }
  };

  const handleSendComposer = async () => {
    const targetId = recipientId || familyCircle[0]?.userId;
    if (!targetId) {
      setErrorMsg(
        isBengali
          ? "প্রথমে পরিবারের কাউকে বেছে নিন।"
          : "Please select a family member first."
      );
      return;
    }
    const preset = MOMENT_OPTIONS.find((o) => o.type === momentType);
    const trimmed = messageText.trim();
    const resolvedText =
      trimmed || (isBengali ? preset?.defaultBn || "" : preset?.defaultEn || "");

    if (!resolvedText && !photoDataUrl && !audioDataUrl) {
      setErrorMsg(
        isBengali
          ? "একটি বার্তা লিখুন, ছবি বা ভয়েস যোগ করুন।"
          : "Write a short message or attach a photo or voice clip."
      );
      return;
    }

    setSending(true);
    setErrorMsg("");
    setFeedback("");
    try {
      await shongiApi("/api/today/moments", {
        method: "POST",
        body: {
          recipientId: targetId,
          momentType,
          messageText: resolvedText,
          photoDataUrl,
          audioDataUrl,
          replyToMomentId: replyToId,
          idempotencyKey: Crypto.randomUUID(),
        },
      });
      setMessageText("");
      setPhotoDataUrl(null);
      setAudioDataUrl(null);
      setAudioDuration(0);
      setReplyToId(null);
      setComposeOpen(false);
      await onRefreshHub();
      setFeedback(isBengali ? "ভালোবাসা পাঠানো হয়েছে!" : "Love sent!");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBengali
            ? "পাঠানো যায়নি — আবার চেষ্টা করুন।"
            : "Could not send — please try again."
      );
    } finally {
      setSending(false);
    }
  };

  const handleReact = async (
    moment: FamilyMoment,
    reactionKey: "heart" | "hug" | "smile" | "pray"
  ) => {
    try {
      await shongiApi(`/api/today/moments/${moment.id}`, {
        method: "PATCH",
        body: { reactionKey, markRead: true },
      });
      await onRefreshHub();
    } catch {
      // ignore transient reaction failure
    }
  };

  const formatMomentHeadline = (m: FamilyMoment) => {
    const actor =
      m.senderId === currentUserId
        ? isBengali
          ? "আপনি"
          : "You"
        : m.senderName;
    if (isBengali) {
      if (m.momentType === "hug") return `${actor} একটি আলিঙ্গন পাঠিয়েছেন।`;
      if (m.momentType === "good_morning") return `${actor} শুভ সকাল জানিয়েছেন।`;
      if (m.momentType === "good_night") return `${actor} শুভ রাত্রি জানিয়েছেন।`;
      if (m.momentType === "photo") return `${actor} একটি ছবি পাঠিয়েছেন।`;
      if (m.momentType === "voice") return `${actor} ভয়েস বার্তা পাঠিয়েছেন।`;
      return `${actor} আপনাকে ভালোবাসা পাঠিয়েছেন।`;
    }
    if (m.momentType === "hug") return `${actor} sent you a warm hug.`;
    if (m.momentType === "good_morning") return `${actor} wished you good morning.`;
    if (m.momentType === "good_night") return `${actor} wished you good night.`;
    if (m.momentType === "photo") return `${actor} shared a photo moment.`;
    if (m.momentType === "voice") return `${actor} sent you a voice note.`;
    return `${actor} sent you love.`;
  };

  return (
    <View testID="family-moments-section">
      <ShongiCard tone="peach" style={styles.momentCard}>
        <View style={styles.topRow}>
          <View style={{ flex: 1, gap: 6 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              <ShongiBadge
                label={isBengali ? "আপনার জন্য একটু ভালোবাসা" : "A LITTLE LOVE"}
                tone="orange"
              />
              {(hub?.unreadMomentsCount ?? 0) > 0 ? (
                <ShongiBadge
                  label={`${hub?.unreadMomentsCount} ${isBengali ? "নতুন" : "new"}`}
                  tone="confirmed"
                />
              ) : null}
            </View>
            <ShongiText size={20} weight="800" color={palette.ink}>
              {latestReceived
                ? isBengali
                  ? "প্রিয়জন আপনাকে মনে করছেন।"
                  : "Someone is thinking of you."
                : familyCircle.length > 0
                  ? isBengali
                    ? "প্রিয়জনের দিনটি সুন্দর করুন।"
                    : "Make someone's day."
                  : isBengali
                    ? "পরিবারকে আরও কাছে আনুন।"
                    : "Bring your family closer."}
            </ShongiText>
          </View>
          <GlossyDimensionalHeart />
        </View>

        {latestReceived ? (
          <View
            style={[
              styles.latestBox,
              {
                backgroundColor: palette.surface,
                borderColor: palette.orangePeach,
              },
            ]}
          >
            <View style={styles.senderRow}>
              <View
                style={[
                  styles.avatarCircle,
                  {
                    backgroundColor:
                      latestReceived.senderAvatarColor &&
                      !/^#f/i.test(latestReceived.senderAvatarColor)
                        ? latestReceived.senderAvatarColor
                        : palette.orange,
                  },
                ]}
              >
                <ShongiText size={14} weight="800" color="#FFFFFF" bengali={false}>
                  {(latestReceived.senderName || "F").slice(0, 1).toUpperCase()}
                </ShongiText>
              </View>
              <View style={{ flex: 1 }}>
                <ShongiText size={15} weight="700" color={palette.ink}>
                  {formatMomentHeadline(latestReceived)}
                </ShongiText>
                <ShongiText size={12} color={palette.inkSecondary}>
                  {formatTimeInTimezone(
                    latestReceived.createdAtUtc,
                    tz,
                    prefs.language
                  )}
                </ShongiText>
              </View>
            </View>

            {latestReceived.messageText ? (
              <ShongiText size={15} color={palette.inkSecondary}>
                “{latestReceived.messageText}”
              </ShongiText>
            ) : null}

            {latestReceived.photoDataUrl ? (
              <Pressable onPress={() => setViewerImage(latestReceived.photoDataUrl)}>
                <Image
                  source={{ uri: latestReceived.photoDataUrl }}
                  style={styles.momentPhoto}
                  resizeMode="cover"
                />
              </Pressable>
            ) : null}

            <View style={styles.reactionRow}>
              {(
                [
                  ["heart", "❤️"],
                  ["hug", "🤗"],
                  ["pray", "🙏"],
                ] as const
              ).map(([key, emoji]) => {
                const count =
                  latestReceived.reactions?.filter((r) => r.reactionKey === key)
                    .length ?? 0;
                return (
                  <Pressable
                    key={key}
                    onPress={() => void handleReact(latestReceived, key)}
                    style={[
                      styles.reactionChip,
                      {
                        backgroundColor: palette.surfaceMuted,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <ShongiText size={13} weight="700">
                      {emoji} {count > 0 ? count : ""}
                    </ShongiText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : (
          <ShongiText size={15} color={palette.inkSecondary}>
            {familyCircle.length > 0
              ? isBengali
                ? "আপনার পরিবারকে একটু ভালোবাসা, আলিঙ্গন বা শুভ সকাল পাঠান।"
                : "Send a little love, a hug, or a warm greeting to your family."
              : isBengali
                ? "ফ্যামিলি পুলে যুক্ত হলে প্রতিদিন প্রিয়জনের সাথে ভালোবাসা ও ছবি ভাগ করতে পারবেন।"
                : "Connect your Family Pool to share daily warmth, hugs, and photos."}
          </ShongiText>
        )}

        {familyCircle.length > 0 || latestReceived ? (
          <View style={styles.ctaRow}>
            <ShongiButton
              testID="today-send-love-btn"
              label={
                latestReceived && latestReceived.senderId !== currentUserId
                  ? isBengali
                    ? "ভালোবাসা ফিরিয়ে দিন"
                    : "Send love back"
                  : isBengali
                    ? "ভালোবাসা পাঠান"
                    : "Send love"
              }
              onPress={() => void handleQuickSendLoveBack()}
              loading={sending}
              icon="heart"
              style={{ flex: 1 }}
            />
            <ShongiButton
              testID="today-open-moment-composer"
              label={
                latestReceived
                  ? isBengali
                    ? "উত্তর দিন"
                    : "Reply"
                  : isBengali
                    ? "আরও বার্তা"
                    : "More"
              }
              onPress={() =>
                openComposer({
                  replyTo: latestReceived?.id ?? null,
                })
              }
              variant="secondary"
              icon="chatbubble-outline"
            />
          </View>
        ) : (
          <ShongiButton
            testID="moments-connect-family-btn"
            label={isBengali ? "পরিবার যুক্ত করুন" : "Connect family"}
            onPress={onConnectFamily}
            icon="people-outline"
          />
        )}

        {moments.length > 1 ? (
          <Pressable
            onPress={() => setHistoryOpen(true)}
            style={{ alignSelf: "flex-start", paddingVertical: 4 }}
          >
            <ShongiText size={13} weight="700" color={palette.orange}>
              {isBengali
                ? `সব মুহূর্ত দেখুন (${moments.length})`
                : `View all moments (${moments.length})`}
            </ShongiText>
          </Pressable>
        ) : null}

        {feedback ? (
          <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
            {feedback}
          </ShongiText>
        ) : null}
        {errorMsg ? (
          <ShongiText size={13} weight="700" color={palette.sosRed}>
            {errorMsg}
          </ShongiText>
        ) : null}
      </ShongiCard>

      {/* Send Moment Bottom Sheet */}
      <BottomSheetModal
        visible={composeOpen}
        title={isBengali ? "ভালোবাসার মুহূর্ত পাঠান" : "Send a Family Moment"}
        onClose={() => setComposeOpen(false)}
      >
        <View style={{ gap: 12 }}>
          {familyCircle.length > 0 ? (
            <View style={{ gap: 6 }}>
              <ShongiText size={14} weight="700" color={palette.inkSecondary}>
                {isBengali ? "কাকে পাঠাবেন?" : "Send to"}
              </ShongiText>
              <View style={styles.chipWrap}>
                {familyCircle.map((m) => {
                  const selected = recipientId === m.userId;
                  return (
                    <Pressable
                      key={m.userId}
                      onPress={() => setRecipientId(m.userId)}
                      style={[
                        styles.pickChip,
                        {
                          backgroundColor: selected
                            ? palette.surfacePeachStrong
                            : palette.surfaceMuted,
                          borderColor: selected ? palette.orange : palette.border,
                        },
                      ]}
                    >
                      <ShongiText
                        size={14}
                        weight="700"
                        color={selected ? palette.orange : palette.ink}
                      >
                        {m.displayName}
                      </ShongiText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.chipWrap}>
            {MOMENT_OPTIONS.map((opt) => {
              const selected = momentType === opt.type;
              return (
                <Pressable
                  key={opt.type}
                  onPress={() => setMomentType(opt.type)}
                  style={[
                    styles.pickChip,
                    {
                      backgroundColor: selected
                        ? palette.orange
                        : palette.surfaceMuted,
                      borderColor: selected ? palette.orange : palette.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={15}
                    color={selected ? "#FFFFFF" : palette.ink}
                  />
                  <ShongiText
                    size={13}
                    weight="700"
                    color={selected ? "#FFFFFF" : palette.ink}
                  >
                    {isBengali ? opt.bn : opt.en}
                  </ShongiText>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            testID="moment-note-input"
            value={messageText}
            onChangeText={setMessageText}
            multiline
            placeholder={
              isBengali
                ? "আপনার মনের কথা লিখুন (ঐচ্ছিক)..."
                : "Add a personal note (optional)..."
            }
            placeholderTextColor={palette.inkMuted}
            style={[
              styles.textArea,
              {
                borderColor: palette.borderStrong,
                color: palette.ink,
                backgroundColor: palette.surface,
              },
            ]}
          />

          <PhotoAttachmentField
            photoDataUrl={photoDataUrl}
            onChange={setPhotoDataUrl}
            buttonLabel={
              isBengali ? "ছবি সংযুক্ত করুন (ঐচ্ছিক)" : "Attach photo (optional)"
            }
            testIDPrefix="moment-photo"
          />

          <InlineVoiceAttachment
            audioDataUrl={audioDataUrl}
            durationSeconds={audioDuration}
            onChange={(url, dur) => {
              setAudioDataUrl(url);
              setAudioDuration(dur);
            }}
            testIDPrefix="moment-voice"
          />

          {errorMsg ? (
            <ShongiText size={13} weight="700" color={palette.sosRed}>
              {errorMsg}
            </ShongiText>
          ) : null}

          <ShongiButton
            testID="moment-send-confirm-btn"
            label={isBengali ? "পাঠিয়ে দিন" : "Send moment"}
            onPress={() => void handleSendComposer()}
            loading={sending}
            size="lg"
            icon="send-outline"
          />
        </View>
      </BottomSheetModal>

      {/* Moment History Sheet */}
      <BottomSheetModal
        visible={historyOpen}
        title={isBengali ? "পারিবারিক মুহূর্তের তালিকা" : "Family Moments History"}
        onClose={() => setHistoryOpen(false)}
      >
        <View style={{ gap: 10 }}>
          {moments.map((m) => (
            <ShongiCard key={m.id} tone="white">
              <ShongiText size={15} weight="700">
                {formatMomentHeadline(m)}
              </ShongiText>
              <ShongiText size={12} color={palette.inkSecondary}>
                {formatTimeInTimezone(m.createdAtUtc, tz, prefs.language)}
              </ShongiText>
              {m.messageText ? (
                <ShongiText size={14} color={palette.inkSecondary}>
                  “{m.messageText}”
                </ShongiText>
              ) : null}
              {m.photoDataUrl ? (
                <Pressable onPress={() => setViewerImage(m.photoDataUrl)}>
                  <Image
                    source={{ uri: m.photoDataUrl }}
                    style={styles.momentPhoto}
                    resizeMode="cover"
                  />
                </Pressable>
              ) : null}
            </ShongiCard>
          ))}
        </View>
      </BottomSheetModal>

      <FullScreenPhotoModal
        visible={Boolean(viewerImage)}
        imageUri={viewerImage}
        onClose={() => setViewerImage(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  momentCard: {
    padding: SHONGI_SPACING.xl,
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  latestBox: {
    borderRadius: SHONGI_RADII.md,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  senderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  momentPhoto: {
    width: "100%",
    height: 168,
    borderRadius: SHONGI_RADII.md,
    backgroundColor: "#F4F4F4",
  },
  reactionRow: {
    flexDirection: "row",
    gap: 8,
  },
  reactionChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  ctaRow: {
    flexDirection: "row",
    gap: 8,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  textArea: {
    minHeight: 82,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
});
