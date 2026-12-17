import React, { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, TextInput, View } from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { ShongiButton, ShongiCard, ShongiText } from "./ShongiUI";
import { SHONGI_RADII } from "@/theme/tokens";

export const MAX_AUDIO_DATA_URL_CHARS = 3_400_000;

export interface VoiceRecordingResult {
  audioDataUrl: string | null;
  fallbackText: string;
  durationSeconds?: number;
}

/**
 * Reusable native audio recorder & player using expo-av.
 * Guarantees Audio.Recording and Audio.Sound native resources are released on
 * unmount or app backgrounding, preserves recording/text if save fails, and
 * degrades gracefully to a warm text note whenever microphone permission is denied.
 */
export function VoiceRecorderCard({
  title,
  onSave,
  saving = false,
}: {
  title: string;
  onSave: (result: VoiceRecordingResult) => Promise<void> | void;
  saving?: boolean;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [recording, setRecording] = useState(false);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [fallbackText, setFallbackText] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const [localSaving, setLocalSaving] = useState(false);

  const recRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const startedAtRef = useRef<number>(0);

  const releaseAllAudio = async () => {
    if (recRef.current) {
      const r = recRef.current;
      recRef.current = null;
      await r.stopAndUnloadAsync().catch(() => undefined);
    }
    if (soundRef.current) {
      const s = soundRef.current;
      soundRef.current = null;
      await s.stopAsync().catch(() => undefined);
      await s.unloadAsync().catch(() => undefined);
    }
    setRecording(false);
    setPlaying(false);
  };

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") {
        releaseAllAudio().catch(() => undefined);
      }
    });
    return () => {
      sub.remove();
      releaseAllAudio().catch(() => undefined);
    };
  }, []);

  const handleStartRecord = async () => {
    setStatusMsg("");
    setStatusIsError(false);
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (perm.status !== "granted") {
        setMicDenied(true);
        setStatusIsError(true);
        setStatusMsg(
          isBengali
            ? "মাইক্রোফোন অনুমতি দেওয়া হয়নি — নিচে লিখিত বার্তা পাঠাতে পারেন।"
            : "Microphone permission denied — you can still type a warm text message below."
        );
        return;
      }
      setMicDenied(false);
      await releaseAllAudio();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const created = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recRef.current = created.recording;
      startedAtRef.current = Date.now();
      setRecording(true);
    } catch {
      setMicDenied(true);
      setStatusIsError(true);
      setStatusMsg(
        isBengali
          ? "ভয়েস রেকর্ড শুরু করা যায়নি — নিচে লিখে পাঠান।"
          : "Could not start recording — please type a text note instead."
      );
    }
  };

  const handleStopRecord = async () => {
    if (!recRef.current) return;
    const activeRec = recRef.current;
    recRef.current = null;
    try {
      await activeRec.stopAndUnloadAsync();
      const uri = activeRec.getURI();
      const elapsed = Math.max(
        1,
        Math.round((Date.now() - startedAtRef.current) / 1000)
      );
      setDurationSec(elapsed);
      setRecordedUri(uri || null);
      setStatusIsError(false);
      setStatusMsg(
        isBengali ? "ভয়েস রেকর্ড প্রস্তুত আছে।" : "Voice recording ready."
      );
    } finally {
      setRecording(false);
    }
  };

  const handlePlayPreview = async () => {
    if (!recordedUri) return;
    try {
      if (soundRef.current) {
        await soundRef.current.stopAsync().catch(() => undefined);
        await soundRef.current.unloadAsync().catch(() => undefined);
        soundRef.current = null;
      }
      const { sound } = await Audio.Sound.createAsync({ uri: recordedUri });
      soundRef.current = sound;
      setPlaying(true);
      sound.setOnPlaybackStatusUpdate((st) => {
        if ("didJustFinish" in st && st.didJustFinish) {
          setPlaying(false);
          sound.unloadAsync().catch(() => undefined);
          soundRef.current = null;
        }
      });
      await sound.playAsync();
    } catch {
      setPlaying(false);
    }
  };

  const handleSave = async () => {
    if (saving || localSaving) return;
    setStatusMsg("");
    setStatusIsError(false);
    setLocalSaving(true);
    try {
      let audioDataUrl: string | null = null;
      if (recordedUri) {
        let b64 = "";
        try {
          b64 = await FileSystem.readAsStringAsync(recordedUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
        } catch {
          setStatusIsError(true);
          setStatusMsg(
            isBengali
              ? "ভয়েস ফাইলটি পড়া যায়নি। আবার চেষ্টা করুন।"
              : "Could not read your voice recording. Please try again."
          );
          return;
        }
        audioDataUrl = `data:audio/mp4;base64,${b64}`;
        if (audioDataUrl.length > MAX_AUDIO_DATA_URL_CHARS) {
          setStatusIsError(true);
          setStatusMsg(
            isBengali
              ? "ভয়েস রেকর্ডটি খুব বড়। একটু ছোট করে রেকর্ড করুন।"
              : "Voice recording is too large. Please record a shorter clip."
          );
          return;
        }
      }

      await onSave({
        audioDataUrl,
        fallbackText: fallbackText.trim(),
        ...(recordedUri ? { durationSeconds: durationSec } : {}),
      });

      // Reset ONLY after onSave succeeds without throwing!
      setRecordedUri(null);
      setDurationSec(0);
      setFallbackText("");
      setStatusIsError(false);
      setStatusMsg(
        isBengali ? "সফলভাবে পাঠানো হয়েছে।" : "Sent successfully."
      );
    } catch (err) {
      // Preserve recordedUri and fallbackText on failure so the user can retry!
      setStatusIsError(true);
      setStatusMsg(
        err instanceof Error
          ? err.message
          : isBengali
            ? "পাঠানো যায়নি — আপনার বার্তা সুরক্ষিত আছে, আবার চেষ্টা করুন।"
            : "Could not send — your recording and note are kept so you can retry."
      );
    } finally {
      setLocalSaving(false);
    }
  };

  return (
    <ShongiCard tone="peach">
      <ShongiText size={17} weight="800">
        {title}
      </ShongiText>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {!recording ? (
          <ShongiButton
            testID="voice-record-start"
            label={isBengali ? "ভয়েস রেকর্ড করুন" : "Record Voice"}
            onPress={handleStartRecord}
            variant="primary"
            icon="mic-outline"
            style={{ flex: 1 }}
          />
        ) : (
          <ShongiButton
            testID="voice-record-stop"
            label={isBengali ? "রেকর্ড থামান" : "Stop Recording"}
            onPress={handleStopRecord}
            variant="danger"
            icon="stop-circle-outline"
            style={{ flex: 1 }}
          />
        )}

        {recordedUri && !recording ? (
          <ShongiButton
            testID="voice-play-preview"
            label={
              playing
                ? isBengali
                  ? "চলছে..."
                  : "Playing..."
                : isBengali
                  ? "শুনুন"
                  : "Listen"
            }
            onPress={handlePlayPreview}
            variant="secondary"
            icon="play-outline"
          />
        ) : null}
      </View>

      {statusMsg ? (
        <ShongiText
          testID="voice-status-msg"
          size={13}
          weight="700"
          color={
            statusIsError
              ? micDenied
                ? palette.pendingAmber
                : palette.sosRed
              : palette.confirmedGreen
          }
        >
          {statusMsg}
        </ShongiText>
      ) : null}

      <TextInput
        testID="voice-fallback-text"
        value={fallbackText}
        onChangeText={setFallbackText}
        placeholder={
          isBengali
            ? "লিখিত বার্তা (যেমন: মা, সকালের ওষুধ খেয়ে নিও)"
            : "Written message / script (e.g. Ma, please take your morning medicine)"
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
        testID="voice-save-btn"
        label={isBengali ? "ভয়েস / বার্তা পাঠান" : "Save & Send"}
        onPress={() => void handleSave()}
        loading={saving || localSaving}
        disabled={!recordedUri && !fallbackText.trim()}
      />
    </ShongiCard>
  );
}

/**
 * Compact inline voice attachment recorder for embedding inside Photo Story
 * or Family Letter composers. Converts to base64 data URL on stop and preserves
 * the clip until explicitly removed or cleared by the parent composer.
 */
export function InlineVoiceAttachment({
  audioDataUrl,
  durationSeconds,
  onChange,
  label,
  testIDPrefix = "inline-voice",
}: {
  audioDataUrl: string | null;
  durationSeconds?: number;
  onChange: (nextAudioDataUrl: string | null, durationSec: number) => void;
  label?: string;
  testIDPrefix?: string;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [statusError, setStatusError] = useState("");
  const recRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const startedAtRef = useRef(0);

  const releaseAll = async () => {
    if (recRef.current) {
      const r = recRef.current;
      recRef.current = null;
      await r.stopAndUnloadAsync().catch(() => undefined);
    }
    if (soundRef.current) {
      const s = soundRef.current;
      soundRef.current = null;
      await s.stopAsync().catch(() => undefined);
      await s.unloadAsync().catch(() => undefined);
    }
    setRecording(false);
    setPlaying(false);
  };

  useEffect(() => {
    return () => {
      releaseAll().catch(() => undefined);
    };
  }, []);

  const handleStart = async () => {
    setStatusError("");
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (perm.status !== "granted") {
        setStatusError(
          isBengali
            ? "মাইক্রোফোনের অনুমতি দেওয়া হয়নি — তবুও ছবি বা লেখা পাঠাতে পারবেন।"
            : "Microphone permission denied — you can still attach a photo or text."
        );
        return;
      }
      await releaseAll();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const created = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recRef.current = created.recording;
      startedAtRef.current = Date.now();
      setRecording(true);
    } catch {
      setStatusError(
        isBengali
          ? "ভয়েস রেকর্ড শুরু করা যায়নি।"
          : "Could not start voice recording."
      );
    }
  };

  const handleStop = async () => {
    if (!recRef.current) return;
    const active = recRef.current;
    recRef.current = null;
    try {
      await active.stopAndUnloadAsync();
      const uri = active.getURI();
      const dur = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      if (!uri) {
        setStatusError(
          isBengali ? "ভয়েস ফাইল সংরক্ষণ করা যায়নি।" : "Could not save audio clip."
        );
        return;
      }
      const b64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const dataUrl = `data:audio/mp4;base64,${b64}`;
      if (dataUrl.length > MAX_AUDIO_DATA_URL_CHARS) {
        setStatusError(
          isBengali
            ? "ভয়েস ক্লিপটি খুব বড় — একটু ছোট করে রেকর্ড করুন।"
            : "Audio clip is too large — please record a shorter message."
        );
        return;
      }
      onChange(dataUrl, dur);
    } catch {
      setStatusError(
        isBengali ? "ভয়েস ফাইল পড়া যায়নি।" : "Could not read audio recording."
      );
    } finally {
      setRecording(false);
    }
  };

  const handlePlay = async () => {
    if (!audioDataUrl) return;
    try {
      if (soundRef.current) {
        await soundRef.current.stopAsync().catch(() => undefined);
        await soundRef.current.unloadAsync().catch(() => undefined);
        soundRef.current = null;
        if (playing) {
          setPlaying(false);
          return;
        }
      }
      const { sound } = await Audio.Sound.createAsync({ uri: audioDataUrl });
      soundRef.current = sound;
      setPlaying(true);
      sound.setOnPlaybackStatusUpdate((st) => {
        if ("didJustFinish" in st && st.didJustFinish) {
          setPlaying(false);
          sound.unloadAsync().catch(() => undefined);
          soundRef.current = null;
        }
      });
      await sound.playAsync();
    } catch {
      setPlaying(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <ShongiText size={14} weight="700" color={palette.inkSecondary}>
          {label}
        </ShongiText>
      ) : null}

      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {!recording ? (
          <ShongiButton
            testID={`${testIDPrefix}-record`}
            label={
              audioDataUrl
                ? isBengali
                  ? "আবার রেকর্ড করুন"
                  : "Re-record"
                : isBengali
                  ? "ভয়েস যোগ করুন (ঐচ্ছিক)"
                  : "Record voice (optional)"
            }
            onPress={() => void handleStart()}
            variant="secondary"
            icon="mic-outline"
            style={{ flex: 1 }}
          />
        ) : (
          <ShongiButton
            testID={`${testIDPrefix}-stop`}
            label={isBengali ? "রেকর্ড থামান" : "Stop recording"}
            onPress={() => void handleStop()}
            variant="danger"
            icon="stop-circle-outline"
            style={{ flex: 1 }}
          />
        )}

        {audioDataUrl && !recording ? (
          <>
            <ShongiButton
              testID={`${testIDPrefix}-play`}
              label={
                playing
                  ? isBengali
                    ? "থামান"
                    : "Stop"
                  : isBengali
                    ? `শুনুন (${durationSeconds || 1}সে)`
                    : `Play (${durationSeconds || 1}s)`
              }
              onPress={() => void handlePlay()}
              variant="soft"
              icon={playing ? "stop-outline" : "play-outline"}
            />
            <ShongiButton
              testID={`${testIDPrefix}-remove`}
              label={isBengali ? "মুছুন" : "Remove"}
              onPress={() => onChange(null, 0)}
              variant="ghost"
              icon="trash-outline"
            />
          </>
        ) : null}
      </View>

      {statusError ? (
        <ShongiText size={13} weight="600" color={palette.pendingAmber}>
          {statusError}
        </ShongiText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
});
