import React, { useMemo, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Audio } from "expo-av";
import { Ionicons } from "@expo/vector-icons";
import { formatTimeInTimezone } from "@shongi/shared";
import { shongiApi } from "@/lib/api-client";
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
import { InlineVoiceAttachment } from "@/components/VoiceRecorderCard";
import type { AddaFamilyMember } from "./AddaMemoriesPanel";
import { SHONGI_RADII } from "@/theme/tokens";

export type LetterPaperStyle = "ivory" | "floral" | "vintage" | "sage";

export interface AddaFamilyLetterReply {
  id: string;
  letterId: string;
  authorId: string;
  authorName: string;
  bodyText: string;
  audioDataUrl: string | null;
  createdAtUtc: string;
}

export interface AddaFamilyLetter {
  id: string;
  poolId: string;
  senderId: string;
  senderName: string;
  senderRelationship: string;
  recipientId: string;
  recipientName: string;
  title: string;
  bodyText: string;
  paperStyle: LetterPaperStyle;
  audioDataUrl: string | null;
  photoDataUrl: string | null;
  status: "draft" | "sent" | "delivered" | "read";
  isFavorite: boolean;
  readAtUtc: string | null;
  createdAtUtc: string;
  replies: AddaFamilyLetterReply[];
}

const PAPER_THEMES: Record<
  LetterPaperStyle,
  { bg: string; border: string; labelBn: string; labelEn: string }
> = {
  ivory: {
    bg: "#FFFDF9",
    border: "#EFE4D6",
    labelBn: "আইভরি",
    labelEn: "Ivory",
  },
  floral: {
    bg: "#FFF6F0",
    border: "#F9D6C0",
    labelBn: "ফুলেল",
    labelEn: "Floral",
  },
  vintage: {
    bg: "#FDF7EC",
    border: "#E8D5B7",
    labelBn: "পুরোনো চিঠি",
    labelEn: "Vintage",
  },
  sage: {
    bg: "#F5FAF6",
    border: "#CFE4D3",
    labelBn: "সবুজ ছায়া",
    labelEn: "Sage",
  },
};

export function AddaLettersPanel({
  currentUserId,
  timezone,
  letters,
  familyMembers,
  onReloadHub,
  onConnectFamily,
}: {
  currentUserId: string;
  timezone: string;
  letters: AddaFamilyLetter[];
  familyMembers: AddaFamilyMember[];
  onReloadHub: () => Promise<void>;
  onConnectFamily: () => void;
}) {
  const { palette, prefs, isBengali } = useA11yTheme();
  const [boxFilter, setBoxFilter] = useState<"all" | "received" | "sent">("all");
  const [composeOpen, setComposeOpen] = useState(false);

  // Composer state (preserved across failures!)
  const [recipientId, setRecipientId] = useState<string>(
    familyMembers[0]?.id || ""
  );
  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [paperStyle, setPaperStyle] = useState<LetterPaperStyle>("ivory");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [audioDur, setAudioDur] = useState(0);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [panelFeedback, setPanelFeedback] = useState("");
  const inFlightRef = useRef(false);

  // Letter reader & reply state
  const [openLetterId, setOpenLetterId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyAudioUrl, setReplyAudioUrl] = useState<string | null>(null);
  const [replyAudioDur, setReplyAudioDur] = useState(0);
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState("");
  const [viewerImage, setViewerImage] = useState<{
    uri: string;
    caption?: string;
  } | null>(null);
  const [playingAudioKey, setPlayingAudioKey] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  const visibleLetters = useMemo(() => {
    if (boxFilter === "received") {
      return letters.filter((l) => l.recipientId === currentUserId);
    }
    if (boxFilter === "sent") {
      return letters.filter((l) => l.senderId === currentUserId);
    }
    return letters;
  }, [boxFilter, currentUserId, letters]);

  const activeLetter = useMemo(
    () => letters.find((l) => l.id === openLetterId) ?? null,
    [letters, openLetterId]
  );

  const openComposer = () => {
    if (!recipientId && familyMembers[0]?.id) {
      setRecipientId(familyMembers[0].id);
    }
    setSendError("");
    setComposeOpen(true);
  };

  const handleSendLetter = async () => {
    if (inFlightRef.current || sending) return;
    const targetRecipient = recipientId || familyMembers[0]?.id || "";
    if (!targetRecipient) {
      setSendError(
        isBengali
          ? "প্রথমে পরিবারের কাউকে প্রাপক হিসেবে বেছে নিন।"
          : "Please select a family recipient first."
      );
      return;
    }
    if (!bodyText.trim() && !photoDataUrl && !audioDataUrl) {
      setSendError(
        isBengali
          ? "চিঠিতে অন্তত কিছু লেখা, একটি ছবি বা একটি ভয়েস যুক্ত করুন।"
          : "Please add a message, a photo, or a voice recording before sending."
      );
      return;
    }

    inFlightRef.current = true;
    setSending(true);
    setSendError("");
    try {
      await shongiApi("/api/adda/letters", {
        method: "POST",
        body: {
          recipientId: targetRecipient,
          title: title.trim() || undefined,
          bodyText: bodyText.trim(),
          paperStyle,
          photoDataUrl: photoDataUrl || null,
          audioDataUrl: audioDataUrl || null,
        },
        retries: 0,
      });
      // Reset ONLY after server confirms creation!
      setTitle("");
      setBodyText("");
      setPhotoDataUrl(null);
      setAudioDataUrl(null);
      setAudioDur(0);
      setComposeOpen(false);
      await onReloadHub();
      setPanelFeedback(
        isBengali ? "আপনার চিঠি পাঠানো হয়েছে!" : "Your letter has been sent!"
      );
    } catch (err) {
      // Preserve complete draft (text + photo + voice) so user can retry cleanly!
      setSendError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "চিঠি পাঠানো যায়নি — আপনার লেখা ও ছবি সুরক্ষিত আছে, আবার চেষ্টা করুন।"
            : "Could not send letter — your draft and photo are preserved, please retry."
      );
    } finally {
      inFlightRef.current = false;
      setSending(false);
    }
  };

  const handleOpenLetter = async (letter: AddaFamilyLetter) => {
    setOpenLetterId(letter.id);
    setReplyText("");
    setReplyAudioUrl(null);
    setReplyError("");
    if (letter.recipientId === currentUserId && !letter.readAtUtc) {
      try {
        await shongiApi("/api/adda/letters", {
          method: "PATCH",
          body: { letterId: letter.id, markRead: true },
        });
        await onReloadHub();
      } catch {
        // non-blocking
      }
    }
  };

  const handleSendReply = async () => {
    if (!activeLetter || replyBusy) return;
    if (!replyText.trim() && !replyAudioUrl) {
      setReplyError(
        isBengali
          ? "উত্তরে কিছু লিখুন বা ভয়েস রেকর্ড করুন।"
          : "Write a reply or record a voice note."
      );
      return;
    }
    setReplyBusy(true);
    setReplyError("");
    try {
      await shongiApi(`/api/adda/letters/${activeLetter.id}/reply`, {
        method: "POST",
        body: {
          bodyText: replyText.trim(),
          audioDataUrl: replyAudioUrl || null,
        },
      });
      setReplyText("");
      setReplyAudioUrl(null);
      setReplyAudioDur(0);
      await onReloadHub();
    } catch (err) {
      setReplyError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "উত্তর পাঠানো যায়নি।"
            : "Could not send reply."
      );
    } finally {
      setReplyBusy(false);
    }
  };

  const handleTogglePlayAudio = async (key: string, uri: string) => {
    try {
      if (soundRef.current) {
        await soundRef.current.stopAsync().catch(() => undefined);
        await soundRef.current.unloadAsync().catch(() => undefined);
        soundRef.current = null;
        if (playingAudioKey === key) {
          setPlayingAudioKey(null);
          return;
        }
      }
      const { sound } = await Audio.Sound.createAsync({ uri });
      soundRef.current = sound;
      setPlayingAudioKey(key);
      sound.setOnPlaybackStatusUpdate((st) => {
        if ("didJustFinish" in st && st.didJustFinish) {
          setPlayingAudioKey(null);
          sound.unloadAsync().catch(() => undefined);
          soundRef.current = null;
        }
      });
      await sound.playAsync();
    } catch {
      setPlayingAudioKey(null);
    }
  };

  return (
    <View style={{ gap: 12 }} testID="adda-letters-panel">
      <ShongiCard tone="peach">
        <ShongiText size={20} weight="800">
          {isBengali ? "আজকের চিঠি" : "Family Letters"}
        </ShongiText>
        <ShongiText size={14} color={palette.inkSecondary}>
          {isBengali
            ? "পরিবারের প্রিয়জনকে লেখা, ছবি বা ভয়েসসহ আন্তরিক চিঠি পাঠান।"
            : "Send heartfelt letters with photos, text, or voice notes to your family."}
        </ShongiText>

        {familyMembers.length === 0 ? (
          <View style={{ gap: 8 }}>
            <ShongiText size={14} weight="600" color={palette.ink}>
              {isBengali
                ? "চিঠি পাঠাতে প্রথমে আপনার পরিবারের সদস্যদের ফ্যামিলি পুলে যুক্ত করুন।"
                : "Connect with family in a Family Pool to send and receive letters."}
            </ShongiText>
            <ShongiButton
              testID="letters-connect-family-btn"
              label={isBengali ? "পরিবার যুক্ত করুন" : "Connect Family"}
              onPress={onConnectFamily}
              variant="primary"
              icon="people-outline"
            />
          </View>
        ) : (
          <ShongiButton
            testID="letters-compose-btn"
            label={isBengali ? "চিঠি লিখুন" : "Write a letter"}
            onPress={openComposer}
            variant="primary"
            size="lg"
            icon="mail-outline"
          />
        )}
      </ShongiCard>

      {panelFeedback ? (
        <ShongiCard tone="confirmed">
          <ShongiText
            testID="letters-feedback-text"
            size={14}
            weight="700"
            color={palette.confirmedGreen}
          >
            {panelFeedback}
          </ShongiText>
        </ShongiCard>
      ) : null}

      <SlidingSegmentTrack
        items={[
          { key: "all" as const, label: isBengali ? "সব চিঠি" : "All" },
          { key: "received" as const, label: isBengali ? "প্রাপ্ত" : "Received" },
          { key: "sent" as const, label: isBengali ? "পাঠানো" : "Sent" },
        ]}
        selectedKey={boxFilter}
        onSelect={setBoxFilter}
      />

      {visibleLetters.length === 0 ? (
        <ShongiCard tone="white">
          <ShongiText size={16} weight="700">
            {isBengali ? "এখনো কোনো চিঠি নেই" : "No letters yet"}
          </ShongiText>
          <ShongiText size={14} color={palette.inkSecondary}>
            {isBengali
              ? "পরিবারের কারো চিঠি এলে বা আপনি পাঠালে এখানে দেখা যাবে।"
              : "Letters you send or receive from your family will appear here."}
          </ShongiText>
        </ShongiCard>
      ) : (
        visibleLetters.map((letter) => {
          const isIncoming = letter.recipientId === currentUserId;
          const isUnread = isIncoming && !letter.readAtUtc;
          const theme = PAPER_THEMES[letter.paperStyle] || PAPER_THEMES.ivory;
          return (
            <Pressable
              key={letter.id}
              testID={`letter-card-${letter.id}`}
              onPress={() => void handleOpenLetter(letter)}
              style={[
                styles.letterCard,
                {
                  backgroundColor: theme.bg,
                  borderColor: isUnread ? palette.orange : theme.border,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <ShongiText size={15} weight="800" style={{ flex: 1 }}>
                  {isIncoming
                    ? isBengali
                      ? `${letter.senderName} থেকে`
                      : `From ${letter.senderName}`
                    : isBengali
                      ? `${letter.recipientName}-কে পাঠানো`
                      : `To ${letter.recipientName}`}
                </ShongiText>
                {isUnread ? (
                  <ShongiBadge label={isBengali ? "নতুন" : "New"} tone="orange" />
                ) : (
                  <ShongiText size={12} color={palette.inkSecondary}>
                    {formatTimeInTimezone(
                      letter.createdAtUtc,
                      timezone,
                      prefs.language
                    )}
                  </ShongiText>
                )}
              </View>

              {letter.title ? (
                <ShongiText size={17} weight="800">
                  {letter.title}
                </ShongiText>
              ) : null}

              {letter.bodyText ? (
                <ShongiText
                  size={15}
                  color={palette.inkSecondary}
                  numberOfLines={3}
                >
                  {letter.bodyText}
                </ShongiText>
              ) : null}

              {letter.photoDataUrl ? (
                <Image
                  testID={`letter-card-photo-${letter.id}`}
                  source={{ uri: letter.photoDataUrl }}
                  style={styles.letterThumb}
                  resizeMode="cover"
                />
              ) : null}

              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {letter.photoDataUrl ? (
                  <ShongiBadge
                    label={isBengali ? "ছবি সংযুক্ত" : "Photo attached"}
                    tone="orange"
                  />
                ) : null}
                {letter.audioDataUrl ? (
                  <ShongiBadge
                    label={isBengali ? "ভয়েস বার্তা" : "Voice note"}
                    tone="neutral"
                  />
                ) : null}
                {letter.replies.length > 0 ? (
                  <ShongiBadge
                    label={
                      isBengali
                        ? `${letter.replies.length}টি উত্তর`
                        : `${letter.replies.length} replies`
                    }
                    tone="confirmed"
                  />
                ) : null}
              </View>
            </Pressable>
          );
        })
      )}

      {/* Letter Composer Bottom Sheet */}
      <BottomSheetModal
        visible={composeOpen}
        title={isBengali ? "নতুন চিঠি লিখুন" : "Write a Family Letter"}
        onClose={() => setComposeOpen(false)}
      >
        <View style={{ gap: 12 }}>
          <View style={{ gap: 6 }}>
            <ShongiText size={14} weight="700" color={palette.inkSecondary}>
              {isBengali ? "কাকে চিঠি লিখবেন?" : "Recipient"}
            </ShongiText>
            <View style={styles.chipWrap}>
              {familyMembers.map((m) => {
                const chosen = (recipientId || familyMembers[0]?.id) === m.id;
                return (
                  <Pressable
                    key={m.id}
                    testID={`letter-recipient-${m.id}`}
                    onPress={() => setRecipientId(m.id)}
                    style={[
                      styles.pickChip,
                      {
                        backgroundColor: chosen
                          ? palette.surfacePeachStrong
                          : palette.surfaceMuted,
                        borderColor: chosen ? palette.orange : palette.border,
                      },
                    ]}
                  >
                    <ShongiText
                      size={14}
                      weight="700"
                      color={chosen ? palette.orange : palette.ink}
                    >
                      {m.displayName}
                    </ShongiText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <SlidingSegmentTrack
            items={(
              ["ivory", "floral", "vintage", "sage"] as LetterPaperStyle[]
            ).map((styleKey) => ({
              key: styleKey,
              label: isBengali
                ? PAPER_THEMES[styleKey].labelBn
                : PAPER_THEMES[styleKey].labelEn,
            }))}
            selectedKey={paperStyle}
            onSelect={setPaperStyle}
          />

          <TextInput
            testID="letter-title-input"
            value={title}
            onChangeText={setTitle}
            maxLength={140}
            placeholder={
              isBengali ? "চিঠির শিরোনাম (ঐচ্ছিক)" : "Letter title (optional)"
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

          <TextInput
            testID="letter-body-input"
            value={bodyText}
            onChangeText={setBodyText}
            multiline
            maxLength={4000}
            placeholder={
              isBengali
                ? "আপনার মনের কথা লিখুন... (যেমন: প্রিয় মা, কেমন আছো?)"
                : "Write your letter here... (you can also send a photo or voice letter)"
            }
            placeholderTextColor={palette.inkMuted}
            style={[
              styles.textArea,
              {
                borderColor: palette.borderStrong,
                color: palette.ink,
                backgroundColor: PAPER_THEMES[paperStyle].bg,
              },
            ]}
          />

          <PhotoAttachmentField
            photoDataUrl={photoDataUrl}
            onChange={setPhotoDataUrl}
            buttonLabel={isBengali ? "ছবি সংযুক্ত করুন" : "Attach photo"}
            testIDPrefix="letter-photo"
            recoverPendingOnMount
          />

          <InlineVoiceAttachment
            audioDataUrl={audioDataUrl}
            durationSeconds={audioDur}
            onChange={(url, dur) => {
              setAudioDataUrl(url);
              setAudioDur(dur);
            }}
            label={
              isBengali
                ? "ভয়েস বার্তা যোগ করুন (ঐচ্ছিক)"
                : "Attach a voice note (optional)"
            }
            testIDPrefix="letter-voice"
          />

          {sendError ? (
            <ShongiCard tone="danger">
              <ShongiText
                testID="letter-send-error"
                size={13}
                weight="700"
                color={palette.sosRed}
              >
                {sendError}
              </ShongiText>
            </ShongiCard>
          ) : null}

          <ShongiButton
            testID="letter-send-submit-btn"
            label={isBengali ? "চিঠি পাঠান" : "Send letter"}
            onPress={() => void handleSendLetter()}
            loading={sending}
            size="lg"
            icon="send-outline"
          />
        </View>
      </BottomSheetModal>

      {/* Letter Detail & Reply Sheet */}
      <BottomSheetModal
        visible={Boolean(activeLetter)}
        title={
          activeLetter?.title ||
          (isBengali
            ? `${activeLetter?.senderName || "পরিবার"}-এর চিঠি`
            : `Letter from ${activeLetter?.senderName || "Family"}`)
        }
        onClose={() => setOpenLetterId(null)}
      >
        {activeLetter ? (
          <View style={{ gap: 12 }}>
            <View
              style={[
                styles.stationeryBox,
                {
                  backgroundColor:
                    (PAPER_THEMES[activeLetter.paperStyle] || PAPER_THEMES.ivory)
                      .bg,
                  borderColor:
                    (PAPER_THEMES[activeLetter.paperStyle] || PAPER_THEMES.ivory)
                      .border,
                },
              ]}
            >
              <ShongiText size={13} color={palette.inkSecondary}>
                {isBengali
                  ? `প্রেরক: ${activeLetter.senderName} → প্রাপক: ${activeLetter.recipientName}`
                  : `From ${activeLetter.senderName} to ${activeLetter.recipientName}`}
              </ShongiText>

              {activeLetter.bodyText ? (
                <ShongiText size={17} color={palette.ink}>
                  {activeLetter.bodyText}
                </ShongiText>
              ) : null}

              {activeLetter.photoDataUrl ? (
                <Pressable
                  testID="letter-detail-photo-press"
                  onPress={() =>
                    setViewerImage({
                      uri: activeLetter.photoDataUrl!,
                      caption: activeLetter.title || activeLetter.senderName,
                    })
                  }
                >
                  <Image
                    testID="letter-detail-photo"
                    source={{ uri: activeLetter.photoDataUrl }}
                    style={styles.detailPhoto}
                    resizeMode="cover"
                  />
                  <View style={styles.enlargeRow}>
                    <Ionicons
                      name="expand-outline"
                      size={14}
                      color={palette.orange}
                    />
                    <ShongiText size={12} weight="700" color={palette.orange}>
                      {isBengali ? "ছবি বড় করে দেখুন" : "Tap photo to enlarge"}
                    </ShongiText>
                  </View>
                </Pressable>
              ) : null}

              {activeLetter.audioDataUrl ? (
                <ShongiButton
                  label={
                    playingAudioKey === `letter-${activeLetter.id}`
                      ? isBengali
                        ? "ভয়েস থামান"
                        : "Stop voice"
                      : isBengali
                        ? "ভয়েস বার্তা শুনুন"
                        : "Play voice message"
                  }
                  onPress={() =>
                    void handleTogglePlayAudio(
                      `letter-${activeLetter.id}`,
                      activeLetter.audioDataUrl!
                    )
                  }
                  variant="soft"
                  icon={
                    playingAudioKey === `letter-${activeLetter.id}`
                      ? "stop-outline"
                      : "play-outline"
                  }
                />
              ) : null}
            </View>

            {/* Replies */}
            {activeLetter.replies.length > 0 ? (
              <View style={{ gap: 8 }}>
                <ShongiText size={15} weight="800">
                  {isBengali ? "উত্তরসমূহ" : "Replies"}
                </ShongiText>
                {activeLetter.replies.map((r) => (
                  <ShongiCard key={r.id} tone="muted">
                    <ShongiText size={13} weight="800">
                      {r.authorName}
                    </ShongiText>
                    {r.bodyText ? (
                      <ShongiText size={15}>{r.bodyText}</ShongiText>
                    ) : null}
                    {r.audioDataUrl ? (
                      <ShongiButton
                        label={
                          playingAudioKey === `reply-${r.id}`
                            ? isBengali
                              ? "থামান"
                              : "Stop"
                            : isBengali
                              ? "শুনুন"
                              : "Play"
                        }
                        onPress={() =>
                          void handleTogglePlayAudio(
                            `reply-${r.id}`,
                            r.audioDataUrl!
                          )
                        }
                        variant="secondary"
                        icon="play-outline"
                      />
                    ) : null}
                  </ShongiCard>
                ))}
              </View>
            ) : null}

            {/* Reply Composer */}
            <ShongiCard tone="peach">
              <ShongiText size={15} weight="800">
                {isBengali ? "উত্তর দিন" : "Send a reply"}
              </ShongiText>
              <TextInput
                testID="letter-reply-input"
                value={replyText}
                onChangeText={setReplyText}
                multiline
                placeholder={
                  isBengali ? "আপনার উত্তর লিখুন..." : "Write a warm reply..."
                }
                placeholderTextColor={palette.inkMuted}
                style={[
                  styles.replyArea,
                  {
                    borderColor: palette.borderStrong,
                    color: palette.ink,
                    backgroundColor: palette.surface,
                  },
                ]}
              />
              <InlineVoiceAttachment
                audioDataUrl={replyAudioUrl}
                durationSeconds={replyAudioDur}
                onChange={(url, dur) => {
                  setReplyAudioUrl(url);
                  setReplyAudioDur(dur);
                }}
                testIDPrefix="letter-reply-voice"
              />
              {replyError ? (
                <ShongiText size={13} weight="700" color={palette.sosRed}>
                  {replyError}
                </ShongiText>
              ) : null}
              <ShongiButton
                testID="letter-reply-submit-btn"
                label={isBengali ? "উত্তর পাঠান" : "Send reply"}
                onPress={() => void handleSendReply()}
                loading={replyBusy}
              />
            </ShongiCard>
          </View>
        ) : null}
      </BottomSheetModal>

      <FullScreenPhotoModal
        visible={Boolean(viewerImage)}
        imageUri={viewerImage?.uri ?? null}
        caption={viewerImage?.caption}
        onClose={() => setViewerImage(null)}
      />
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
  letterCard: {
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1.5,
    padding: 14,
    gap: 8,
  },
  letterThumb: {
    width: "100%",
    height: 164,
    borderRadius: SHONGI_RADII.md,
    backgroundColor: "#F4F4F4",
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pickChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  textArea: {
    minHeight: 112,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    padding: 12,
    fontSize: 16,
    textAlignVertical: "top",
  },
  replyArea: {
    minHeight: 74,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    padding: 12,
    fontSize: 15,
    textAlignVertical: "top",
  },
  stationeryBox: {
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
  },
  detailPhoto: {
    width: "100%",
    height: 220,
    borderRadius: SHONGI_RADII.md,
    backgroundColor: "#F4F4F4",
  },
  enlargeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 6,
  },
});
