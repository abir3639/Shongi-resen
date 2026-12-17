import React, { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, TextInput, View } from "react-native";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import { ShongiButton, ShongiCard, ShongiText } from "./ShongiUI";
import { SHONGI_RADII } from "@/theme/tokens";

export interface VoiceRecordingResult {
  audioDataUrl: string | null;
  fallbackText: string;
}

/**
 * Reusable native audio recorder & player using expo-av.
 * Guarantees Audio.Recording and Audio.Sound native resources are released on
 * unmount or app backgrounding, and degrades gracefully to a warm text note
 * whenever microphone permission is denied.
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
  const [playing, setPlaying] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [fallbackText, setFallbackText] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const recRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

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
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (perm.status !== "granted") {
        setMicDenied(true);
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
      setRecording(true);
    } catch {
      setMicDenied(true);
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
      setRecordedUri(uri || null);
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
    let audioDataUrl: string | null = null;
    if (recordedUri) {
      try {
        const b64 = await FileSystem.readAsStringAsync(recordedUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        audioDataUrl = `data:audio/mp4;base64,${b64}`;
      } catch {
        audioDataUrl = null;
      }
    }
    await onSave({
      audioDataUrl,
      fallbackText: fallbackText.trim(),
    });
    setRecordedUri(null);
    setFallbackText("");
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
            label={playing ? (isBengali ? "চলছে..." : "Playing...") : isBengali ? "শুনুন" : "Listen"}
            onPress={handlePlayPreview}
            variant="secondary"
            icon="play-outline"
          />
        ) : null}
      </View>

      {statusMsg ? (
        <ShongiText
          size={13}
          weight="600"
          color={micDenied ? palette.pendingAmber : palette.confirmedGreen}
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
        onPress={handleSave}
        loading={saving}
        disabled={!recordedUri && !fallbackText.trim()}
      />
    </ShongiCard>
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
