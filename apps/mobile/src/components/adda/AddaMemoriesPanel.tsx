import React, { useMemo, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Audio } from "expo-av";
import { getLocalDateInTimezone, toBanglaDigits } from "@shongi/shared";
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
import { SHONGI_RADII } from "@/theme/tokens";

export interface AddaMemoryStory {
  id: string;
  memoryId: string;
  authorId: string;
  authorName: string;
  audioDataUrl: string;
  durationSeconds: number;
  transcriptNote: string;
  sharedWithFamily: boolean;
  recipientIds: string[];
  createdAtUtc: string;
}

export interface AddaMemoryPhoto {
  id: string;
  poolId: string | null;
  albumId: string | null;
  uploaderId: string;
  uploaderName: string;
  uploaderRelationship: string;
  caption: string;
  locationLabel?: string;
  imageDataUrl: string;
  capturedDate: string;
  audienceScope: "family" | "selected" | "private";
  audienceUserIds: string[];
  isFavorite: boolean;
  createdAtUtc: string;
  stories: AddaMemoryStory[];
}

export interface AddaMemoryAlbum {
  id: string;
  poolId: string;
  title: string;
  description: string;
  coverPhotoUrl: string | null;
  photoCount: number;
}

export interface AddaFamilyMember {
  id: string;
  displayName: string;
  fullName: string;
  relationshipLabel: string;
  role: "guardian" | "caregiver";
  phone?: string;
  avatarColor?: string;
}

export function AddaMemoriesPanel({
  poolId,
  timezone,
  albums,
  photos,
  familyMembers,
  onReloadHub,
}: {
  poolId: string | null;
  timezone: string;
  albums: AddaMemoryAlbum[];
  photos: AddaMemoryPhoto[];
  familyMembers: AddaFamilyMember[];
  onReloadHub: () => Promise<void>;
}) {
  const { palette, isBengali } = useA11yTheme();
  const todayIso = getLocalDateInTimezone(new Date(), timezone || "Asia/Dhaka");

  // Add photo modal state
  const [addOpen, setAddOpen] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [capturedDate, setCapturedDate] = useState(todayIso);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [newAlbumTitle, setNewAlbumTitle] = useState("");
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  // Default strictly to "private" until user explicitly chooses family or selected
  const [audienceScope, setAudienceScope] = useState<
    "private" | "family" | "selected"
  >("private");
  const [audienceUserIds, setAudienceUserIds] = useState<string[]>([]);
  const [voiceStoryUrl, setVoiceStoryUrl] = useState<string | null>(null);
  const [voiceStoryDur, setVoiceStoryDur] = useState(0);
  const [pendingSavedPhoto, setPendingSavedPhoto] =
    useState<AddaMemoryPhoto | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [panelFeedback, setPanelFeedback] = useState("");

  // Gallery filter + Detail modal
  const [albumFilter, setAlbumFilter] = useState<string>("all");
  const [detailPhoto, setDetailPhoto] = useState<AddaMemoryPhoto | null>(null);
  const [fullScreenPhoto, setFullScreenPhoto] = useState<AddaMemoryPhoto | null>(
    null
  );
  const [detailVoiceUrl, setDetailVoiceUrl] = useState<string | null>(null);
  const [detailVoiceDur, setDetailVoiceDur] = useState(0);
  const [detailVoiceNote, setDetailVoiceNote] = useState("");
  const [savingDetailStory, setSavingDetailStory] = useState(false);
  const [detailStoryError, setDetailStoryError] = useState("");
  const [playingStoryId, setPlayingStoryId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  const filteredPhotos = useMemo(() => {
    if (albumFilter === "all") return photos;
    return photos.filter((p) => p.albumId === albumFilter);
  }, [albumFilter, photos]);

  // Keep open detail photo synced when hub reloads
  const activeDetailPhoto = useMemo(() => {
    if (!detailPhoto) return null;
    return photos.find((p) => p.id === detailPhoto.id) ?? detailPhoto;
  }, [detailPhoto, photos]);

  const resetComposer = () => {
    setPhotoDataUrl(null);
    setCaption("");
    setCapturedDate(todayIso);
    setSelectedAlbumId(null);
    setAudienceScope("private");
    setAudienceUserIds([]);
    setVoiceStoryUrl(null);
    setVoiceStoryDur(0);
    setPendingSavedPhoto(null);
    setSaveError("");
  };

  const handleToggleRecipient = (uid: string) => {
    setAudienceUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreateAlbum = async () => {
    if (!newAlbumTitle.trim() || !poolId || creatingAlbum) return;
    setCreatingAlbum(true);
    setSaveError("");
    try {
      const res = await shongiApi<{ album: AddaMemoryAlbum }>("/api/adda/albums", {
        method: "POST",
        body: {
          kind: "album",
          title: newAlbumTitle.trim(),
          description: "",
        },
      });
      setNewAlbumTitle("");
      if (res?.album?.id) {
        setSelectedAlbumId(res.album.id);
      }
      await onReloadHub();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "অ্যালবাম তৈরি করা যায়নি।"
            : "Could not create album."
      );
    } finally {
      setCreatingAlbum(false);
    }
  };

  const handleSavePhotoAndOptionalStory = async () => {
    if (saving) return;
    if (!photoDataUrl && !pendingSavedPhoto) {
      setSaveError(
        isBengali
          ? "প্রথমে একটি ছবি যোগ করুন।"
          : "Please choose or take a photo first."
      );
      return;
    }
    if (audienceScope === "selected" && audienceUserIds.length === 0) {
      setSaveError(
        isBengali
          ? "যাদের সাথে ভাগ করবেন অন্তত একজনকে বেছে নিন।"
          : "Choose at least one family member for Selected sharing."
      );
      return;
    }

    setSaving(true);
    setSaveError("");

    let savedPhoto = pendingSavedPhoto;
    // Step 1: Upload photo ONLY if not already saved from an earlier partial attempt
    if (!savedPhoto) {
      try {
        const res = await shongiApi<{ photo: AddaMemoryPhoto }>(
          "/api/adda/albums",
          {
            method: "POST",
            body: {
              kind: "photo",
              imageDataUrl: photoDataUrl,
              caption: caption.trim() || undefined,
              capturedDate: /^\d{4}-\d{2}-\d{2}$/.test(capturedDate.trim())
                ? capturedDate.trim()
                : todayIso,
              albumId: selectedAlbumId || null,
              audienceScope,
              audienceUserIds:
                audienceScope === "selected" ? audienceUserIds : [],
            },
          }
        );
        savedPhoto = res.photo;
        setPendingSavedPhoto(savedPhoto);
      } catch (err) {
        setSaveError(
          err instanceof Error
            ? err.message
            : isBengali
              ? "ছবি সংরক্ষণ করা যায়নি — আবার চেষ্টা করুন।"
              : "Could not save your photo — your draft is kept, please retry."
        );
        setSaving(false);
        return;
      }
    }

    // Step 2: Optional voice story linked to savedPhoto.id
    if (voiceStoryUrl && savedPhoto?.id) {
      try {
        await shongiApi("/api/adda/stories", {
          method: "POST",
          body: {
            memoryId: savedPhoto.id,
            audioDataUrl: voiceStoryUrl,
            durationSeconds: voiceStoryDur,
            transcriptNote: caption.trim(),
            sharedWithFamily: audienceScope !== "private",
            recipientIds: audienceScope === "selected" ? audienceUserIds : [],
          },
        });
      } catch (err) {
        // Photo IS saved on server; keep voice recording intact and retry ONLY Step 2!
        await onReloadHub();
        setSaveError(
          isBengali
            ? "ছবিটি সংরক্ষিত হয়েছে, কিন্তু ভয়েস গল্পটি পাঠানো যায়নি। আবার চেষ্টা করুন চাপলে শুধু ভয়েস গল্পটি যুক্ত হবে।"
            : err instanceof Error
              ? `Photo saved, but voice story failed (${err.message}). Tap Retry to save only the voice story.`
              : "Photo saved, but voice story failed — tap Retry to save only the voice story."
        );
        setSaving(false);
        return;
      }
    }

    await onReloadHub();
    resetComposer();
    setAddOpen(false);
    setPanelFeedback(
      isBengali
        ? "আপনার ছবির স্মৃতি অ্যালবামে সংরক্ষিত হয়েছে!"
        : "Your photo memory has been saved to your album!"
    );
    setSaving(false);
  };

  const handleSaveDetailVoiceStory = async () => {
    if (!activeDetailPhoto || !detailVoiceUrl || savingDetailStory) return;
    setSavingDetailStory(true);
    setDetailStoryError("");
    try {
      await shongiApi("/api/adda/stories", {
        method: "POST",
        body: {
          memoryId: activeDetailPhoto.id,
          audioDataUrl: detailVoiceUrl,
          durationSeconds: detailVoiceDur,
          transcriptNote: detailVoiceNote.trim(),
          sharedWithFamily: activeDetailPhoto.audienceScope !== "private",
          recipientIds:
            activeDetailPhoto.audienceScope === "selected"
              ? activeDetailPhoto.audienceUserIds
              : [],
        },
      });
      setDetailVoiceUrl(null);
      setDetailVoiceDur(0);
      setDetailVoiceNote("");
      await onReloadHub();
    } catch (err) {
      setDetailStoryError(
        err instanceof Error
          ? err.message
          : isBengali
            ? "ভয়েস গল্প সংরক্ষণ করা যায়নি — আবার চেষ্টা করুন।"
            : "Could not save voice story — your recording is preserved, please retry."
      );
    } finally {
      setSavingDetailStory(false);
    }
  };

  const handleToggleStoryAudio = async (story: AddaMemoryStory) => {
    try {
      if (soundRef.current) {
        await soundRef.current.stopAsync().catch(() => undefined);
        await soundRef.current.unloadAsync().catch(() => undefined);
        soundRef.current = null;
        if (playingStoryId === story.id) {
          setPlayingStoryId(null);
          return;
        }
      }
      const { sound } = await Audio.Sound.createAsync({
        uri: story.audioDataUrl,
      });
      soundRef.current = sound;
      setPlayingStoryId(story.id);
      sound.setOnPlaybackStatusUpdate((st) => {
        if ("didJustFinish" in st && st.didJustFinish) {
          setPlayingStoryId(null);
          sound.unloadAsync().catch(() => undefined);
          soundRef.current = null;
        }
      });
      await sound.playAsync();
    } catch {
      setPlayingStoryId(null);
    }
  };

  const audienceLabel = (scope: AddaMemoryPhoto["audienceScope"]) => {
    if (scope === "private") return isBengali ? "শুধু আমি" : "Private";
    if (scope === "selected") return isBengali ? "নির্বাচিত পরিবার" : "Selected";
    return isBengali ? "পরিবার" : "Family";
  };

  const audienceOptions = useMemo(() => {
    const base: { key: "private" | "family" | "selected"; label: string }[] = [
      { key: "private", label: isBengali ? "শুধু আমি" : "Only me" },
    ];
    if (poolId) {
      base.push({
        key: "family",
        label: isBengali ? "পরিবারের সবাই" : "All family",
      });
      if (familyMembers.length > 0) {
        base.push({
          key: "selected",
          label: isBengali ? "নির্বাচিত সদস্য" : "Selected",
        });
      }
    }
    return base;
  }, [familyMembers.length, isBengali, poolId]);

  return (
    <View style={{ gap: 12 }} testID="adda-memories-panel">
      <ShongiCard tone="peach">
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <ShongiText size={20} weight="800">
              {isBengali ? "স্মৃতির অ্যালবাম" : "Photo Album & Memories"}
            </ShongiText>
            <ShongiText size={14} color={palette.inkSecondary}>
              {isBengali
                ? "প্রিয় ছবি সংরক্ষণ করুন এবং চাইলে ছবির পেছনের গল্প ভয়েসে রেকর্ড করুন।"
                : "Save cherished family photos — and optionally attach a voice story to any photo."}
            </ShongiText>
          </View>
        </View>

        <ShongiButton
          testID="memories-add-photo-btn"
          label={isBengali ? "ছবি যোগ করুন" : "Add photo"}
          onPress={() => {
            setSaveError("");
            setAddOpen(true);
          }}
          variant="primary"
          size="lg"
          icon="camera-outline"
        />
      </ShongiCard>

      {panelFeedback ? (
        <ShongiCard tone="confirmed">
          <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
            {panelFeedback}
          </ShongiText>
        </ShongiCard>
      ) : null}

      {albums.length > 0 ? (
        <SlidingSegmentTrack
          items={[
            { key: "all", label: isBengali ? "সব ছবি" : "All photos" },
            ...albums.map((a) => ({ key: a.id, label: a.title })),
          ]}
          selectedKey={albumFilter}
          onSelect={setAlbumFilter}
        />
      ) : null}

      {filteredPhotos.length === 0 ? (
        <ShongiCard tone="white">
          <ShongiText size={17} weight="700">
            {isBengali ? "এখনো কোনো ছবি যোগ করা হয়নি" : "No photos saved yet"}
          </ShongiText>
          <ShongiText size={14} color={palette.inkSecondary}>
            {isBengali
              ? "আপনার প্রথম স্মৃতির ছবি যোগ করুন — কোনো ভয়েস রেকর্ডিং ছাড়াই ছবি সংরক্ষণ করতে পারবেন।"
              : "Tap Add photo above to save your first photo memory — no voice recording required."}
          </ShongiText>
        </ShongiCard>
      ) : (
        <View style={styles.photoGrid}>
          {filteredPhotos.map((photo) => (
            <Pressable
              key={photo.id}
              testID={`memory-photo-card-${photo.id}`}
              onPress={() => {
                setDetailPhoto(photo);
                setDetailVoiceUrl(null);
                setDetailVoiceNote("");
                setDetailStoryError("");
              }}
              style={[
                styles.photoCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <Image
                source={{ uri: photo.imageDataUrl }}
                style={styles.photoThumb}
                resizeMode="cover"
              />
              <View style={{ padding: 10, gap: 4 }}>
                <ShongiText size={14} weight="700" numberOfLines={2}>
                  {photo.caption ||
                    (isBengali ? "পারিবারিক ছবি" : "Family photo")}
                </ShongiText>
                <View style={styles.rowBetween}>
                  <ShongiBadge
                    label={audienceLabel(photo.audienceScope)}
                    tone={photo.audienceScope === "private" ? "neutral" : "orange"}
                  />
                  {photo.stories.length > 0 ? (
                    <ShongiText size={12} weight="700" color={palette.orange}>
                      🎙{" "}
                      {isBengali
                        ? toBanglaDigits(photo.stories.length)
                        : photo.stories.length}
                    </ShongiText>
                  ) : null}
                </View>
                <ShongiText size={11} color={palette.inkSecondary} numberOfLines={1}>
                  {photo.uploaderName} · {photo.capturedDate}
                </ShongiText>
              </View>
            </Pressable>
          ))}
        </View>
      )}

      {/* Add Photo + Optional Voice Story Composer Sheet */}
      <BottomSheetModal
        visible={addOpen}
        title={isBengali ? "অ্যালবামে ছবি যোগ করুন" : "Add Photo Memory"}
        onClose={() => {
          setAddOpen(false);
          if (pendingSavedPhoto) {
            // Keep photo already persisted; clear transient modal state cleanly
            resetComposer();
          }
        }}
      >
        <View style={{ gap: 12 }}>
          <PhotoAttachmentField
            photoDataUrl={pendingSavedPhoto?.imageDataUrl ?? photoDataUrl}
            onChange={(next) => {
              if (!pendingSavedPhoto) setPhotoDataUrl(next);
            }}
            buttonLabel={
              isBengali ? "ছবি তুলুন বা গ্যালারি থেকে নিন" : "Take or choose photo"
            }
            testIDPrefix="memory-photo"
            recoverPendingOnMount
          />

          <TextInput
            testID="memory-caption-input"
            value={caption}
            onChangeText={setCaption}
            maxLength={320}
            editable={!pendingSavedPhoto}
            placeholder={
              isBengali
                ? "ছবির ক্যাপশন লিখুন (ঐচ্ছিক, যেমন: ঈদের বিকেলে ছাদে)"
                : "Caption (optional, e.g. Afternoon tea on the veranda)"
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

          <View style={{ gap: 6 }}>
            <ShongiText size={14} weight="700" color={palette.inkSecondary}>
              {isBengali ? "কে এই ছবিটি দেখতে পাবেন?" : "Who can see this photo?"}
            </ShongiText>
            <SlidingSegmentTrack
              items={audienceOptions}
              selectedKey={audienceScope}
              onSelect={(next) => {
                if (!pendingSavedPhoto) setAudienceScope(next);
              }}
            />
            {!poolId ? (
              <ShongiText size={12} color={palette.inkSecondary}>
                {isBengali
                  ? "এখন এটি ব্যক্তিগতভাবে সংরক্ষিত হবে। ফ্যামিলি পুলে যুক্ত হলে পরিবারের সাথেও ভাগ করতে পারবেন।"
                  : "Saved privately to your personal album. Connect a Family Pool anytime to share with family."}
              </ShongiText>
            ) : null}
          </View>

          {audienceScope === "selected" && familyMembers.length > 0 ? (
            <View style={styles.chipWrap}>
              {familyMembers.map((m) => {
                const chosen = audienceUserIds.includes(m.id);
                return (
                  <Pressable
                    key={m.id}
                    testID={`memory-audience-${m.id}`}
                    onPress={() => handleToggleRecipient(m.id)}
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
                      size={13}
                      weight="700"
                      color={chosen ? palette.orange : palette.ink}
                    >
                      {chosen ? "✓ " : ""}
                      {m.displayName}
                    </ShongiText>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {poolId ? (
            <View style={{ gap: 6 }}>
              <ShongiText size={14} weight="700" color={palette.inkSecondary}>
                {isBengali ? "অ্যালবাম (ঐচ্ছিক)" : "Album (optional)"}
              </ShongiText>
              {albums.length > 0 ? (
                <View style={styles.chipWrap}>
                  <Pressable
                    onPress={() => setSelectedAlbumId(null)}
                    style={[
                      styles.pickChip,
                      {
                        backgroundColor: !selectedAlbumId
                          ? palette.surfacePeachStrong
                          : palette.surfaceMuted,
                        borderColor: !selectedAlbumId
                          ? palette.orange
                          : palette.border,
                      },
                    ]}
                  >
                    <ShongiText
                      size={13}
                      weight="700"
                      color={!selectedAlbumId ? palette.orange : palette.ink}
                    >
                      {isBengali ? "সাধারণ" : "General"}
                    </ShongiText>
                  </Pressable>
                  {albums.map((a) => (
                    <Pressable
                      key={a.id}
                      onPress={() => setSelectedAlbumId(a.id)}
                      style={[
                        styles.pickChip,
                        {
                          backgroundColor:
                            selectedAlbumId === a.id
                              ? palette.surfacePeachStrong
                              : palette.surfaceMuted,
                          borderColor:
                            selectedAlbumId === a.id
                              ? palette.orange
                              : palette.border,
                        },
                      ]}
                    >
                      <ShongiText
                        size={13}
                        weight="700"
                        color={
                          selectedAlbumId === a.id ? palette.orange : palette.ink
                        }
                      >
                        {a.title}
                      </ShongiText>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  value={newAlbumTitle}
                  onChangeText={setNewAlbumTitle}
                  placeholder={
                    isBengali ? "নতুন অ্যালবামের নাম..." : "New album name..."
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
                  label={isBengali ? "তৈরি" : "Create"}
                  onPress={() => void handleCreateAlbum()}
                  loading={creatingAlbum}
                  disabled={!newAlbumTitle.trim()}
                  variant="secondary"
                />
              </View>
            </View>
          ) : null}

          <InlineVoiceAttachment
            audioDataUrl={voiceStoryUrl}
            durationSeconds={voiceStoryDur}
            onChange={(url, dur) => {
              setVoiceStoryUrl(url);
              setVoiceStoryDur(dur);
            }}
            label={
              isBengali
                ? "ছবির সাথে ভয়েস গল্প (ঐচ্ছিক)"
                : "Attach a voice story to this photo (optional)"
            }
            testIDPrefix="memory-story-voice"
          />

          {saveError ? (
            <ShongiCard tone="danger">
              <ShongiText
                testID="memory-save-error"
                size={13}
                weight="700"
                color={palette.sosRed}
              >
                {saveError}
              </ShongiText>
            </ShongiCard>
          ) : null}

          <ShongiButton
            testID="memory-save-submit-btn"
            label={
              pendingSavedPhoto
                ? isBengali
                  ? "ভয়েস গল্প আবার পাঠান"
                  : "Retry saving voice story"
                : isBengali
                  ? "ছবি সংরক্ষণ করুন"
                  : "Save photo memory"
            }
            onPress={() => void handleSavePhotoAndOptionalStory()}
            loading={saving}
            size="lg"
            icon="checkmark-circle-outline"
          />
        </View>
      </BottomSheetModal>

      {/* Photo Detail + Voice Stories Sheet */}
      <BottomSheetModal
        visible={Boolean(activeDetailPhoto)}
        title={
          activeDetailPhoto?.caption ||
          (isBengali ? "স্মৃতির ছবি ও গল্প" : "Photo Memory & Stories")
        }
        onClose={() => setDetailPhoto(null)}
      >
        {activeDetailPhoto ? (
          <View style={{ gap: 12 }}>
            <Pressable onPress={() => setFullScreenPhoto(activeDetailPhoto)}>
              <Image
                source={{ uri: activeDetailPhoto.imageDataUrl }}
                style={styles.detailImage}
                resizeMode="cover"
              />
            </Pressable>

            <View style={styles.rowBetween}>
              <ShongiText size={13} color={palette.inkSecondary}>
                {activeDetailPhoto.uploaderName} · {activeDetailPhoto.capturedDate}
              </ShongiText>
              <ShongiBadge
                label={audienceLabel(activeDetailPhoto.audienceScope)}
                tone={
                  activeDetailPhoto.audienceScope === "private"
                    ? "neutral"
                    : "orange"
                }
              />
            </View>

            <View style={{ gap: 8 }}>
              <ShongiText size={16} weight="800">
                {isBengali ? "এই ছবির ভয়েস গল্প" : "Voice stories on this photo"}
              </ShongiText>
              {activeDetailPhoto.stories.length === 0 ? (
                <ShongiText size={14} color={palette.inkSecondary}>
                  {isBengali
                    ? "এখনো কোনো ভয়েস গল্প নেই — নিচে একটি গল্প রেকর্ড করতে পারেন।"
                    : "No voice stories attached yet — record one below."}
                </ShongiText>
              ) : (
                activeDetailPhoto.stories.map((st) => (
                  <ShongiCard key={st.id} tone="muted">
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <ShongiText size={14} weight="700">
                          {st.authorName}
                        </ShongiText>
                        {st.transcriptNote ? (
                          <ShongiText size={13} color={palette.inkSecondary}>
                            {st.transcriptNote}
                          </ShongiText>
                        ) : null}
                      </View>
                      <ShongiButton
                        label={
                          playingStoryId === st.id
                            ? isBengali
                              ? "থামান"
                              : "Stop"
                            : isBengali
                              ? "শুনুন"
                              : "Play"
                        }
                        onPress={() => void handleToggleStoryAudio(st)}
                        variant="soft"
                        icon={
                          playingStoryId === st.id
                            ? "stop-outline"
                            : "play-outline"
                        }
                      />
                    </View>
                  </ShongiCard>
                ))
              )}
            </View>

            <ShongiCard tone="peach">
              <ShongiText size={15} weight="800">
                {isBengali ? "নতুন ভয়েস গল্প যোগ করুন" : "Record a voice story"}
              </ShongiText>
              <InlineVoiceAttachment
                audioDataUrl={detailVoiceUrl}
                durationSeconds={detailVoiceDur}
                onChange={(url, dur) => {
                  setDetailVoiceUrl(url);
                  setDetailVoiceDur(dur);
                }}
                testIDPrefix="detail-story-voice"
              />
              <TextInput
                value={detailVoiceNote}
                onChangeText={setDetailVoiceNote}
                placeholder={
                  isBengali ? "গল্পের সংক্ষিপ্ত নোট (ঐচ্ছিক)" : "Short story note (optional)"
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
              {detailStoryError ? (
                <ShongiText size={13} weight="700" color={palette.sosRed}>
                  {detailStoryError}
                </ShongiText>
              ) : null}
              <ShongiButton
                testID="detail-story-save-btn"
                label={isBengali ? "ভয়েস গল্প সংরক্ষণ করুন" : "Save voice story"}
                onPress={() => void handleSaveDetailVoiceStory()}
                loading={savingDetailStory}
                disabled={!detailVoiceUrl}
              />
            </ShongiCard>
          </View>
        ) : null}
      </BottomSheetModal>

      <FullScreenPhotoModal
        visible={Boolean(fullScreenPhoto)}
        imageUri={fullScreenPhoto?.imageDataUrl ?? null}
        caption={fullScreenPhoto?.caption}
        onClose={() => setFullScreenPhoto(null)}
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
  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
  },
  photoCard: {
    width: "48%",
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  photoThumb: {
    width: "100%",
    height: 132,
    backgroundColor: "#F4F4F4",
  },
  detailImage: {
    width: "100%",
    height: 224,
    borderRadius: SHONGI_RADII.lg,
    backgroundColor: "#F4F4F4",
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pickChip: {
    paddingHorizontal: 12,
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
});
