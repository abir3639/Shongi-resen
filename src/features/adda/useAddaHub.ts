"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AddaHubPayload,
  AddaPreferences,
  BengaliFlowerVariety,
  CompanionMemoryCategory,
  CourtyardGameKey,
  LetterPaperStyle,
  LudoRoomRecord,
} from "@/lib/domain/adda-types";
import { useShongi } from "@/lib/store";

export function useAddaHub() {
  const { sessionProfile, lastSyncedAt } = useShongi();
  const [hub, setHub] = useState<AddaHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isBn = sessionProfile?.language === "bn";

  const refreshHub = useCallback(async () => {
    if (!sessionProfile) return;
    try {
      const res = await fetch("/api/adda/hub", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Status ${res.status}`);
      }
      const data = (await res.json()) as AddaHubPayload;
      setHub(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? "ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। আবার চেষ্টা করুন।"
            : "Could not load your veranda right now. Please retry."
      );
    } finally {
      setLoading(false);
    }
  }, [isBn, sessionProfile]);

  useEffect(() => {
    if (!sessionProfile) return;
    let active = true;
    const timer = setTimeout(() => {
      if (active) void refreshHub();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [refreshHub, sessionProfile, lastSyncedAt]);

  // Live SSE sync for letters, shared garden, memory stories & multiplayer Ludo
  useEffect(() => {
    if (!sessionProfile || typeof EventSource === "undefined") return;
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/realtime/stream");
      es.addEventListener("shongi", (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as { type?: string };
          if (
            parsed.type === "adda_updated" ||
            parsed.type === "ludo_updated"
          ) {
            void refreshHub();
          }
        } catch {
          // ignore malformed event
        }
      });
    } catch {
      // ignore SSE fallback
    }
    return () => es?.close();
  }, [refreshHub, sessionProfile]);

  const updatePreferences = useCallback(
    async (patch: Partial<AddaPreferences>) => {
      const res = await fetch("/api/adda/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not update preferences.");
      }
      const data = (await res.json()) as { preferences: AddaPreferences };
      setHub((prev) =>
        prev ? { ...prev, preferences: data.preferences } : prev
      );
      return data.preferences;
    },
    []
  );

  const saveMemory = useCallback(
    async (input: {
      category: CompanionMemoryCategory;
      summaryText: string;
      followUpDate?: string | null;
      confirmedByUser?: boolean;
    }) => {
      const res = await fetch("/api/adda/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not save memory.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const patchMemory = useCallback(
    async (patch: {
      id: string;
      summaryText?: string;
      category?: CompanionMemoryCategory;
      followUpDate?: string | null;
      confirmedByUser?: boolean;
    }) => {
      const res = await fetch("/api/adda/memories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Could not update memory.");
      await refreshHub();
    },
    [refreshHub]
  );

  const deleteMemory = useCallback(
    async (idOrAll: string | "ALL") => {
      const qs =
        idOrAll === "ALL" ? "?all=1" : `?id=${encodeURIComponent(idOrAll)}`;
      const res = await fetch(`/api/adda/memories${qs}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Could not delete memory.");
      await refreshHub();
    },
    [refreshHub]
  );

  const createAlbum = useCallback(
    async (input: { title: string; description?: string }) => {
      const res = await fetch("/api/adda/albums", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "album", ...input }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not create album.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const uploadPhoto = useCallback(
    async (input: {
      imageDataUrl: string;
      caption?: string;
      capturedDate?: string;
      locationLabel?: string;
      peopleLabels?: string[];
      voiceCaptionUrl?: string | null;
      albumId?: string | null;
      audienceScope?: "family" | "selected" | "private";
      audienceUserIds?: string[];
    }) => {
      const res = await fetch("/api/adda/albums", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "photo", ...input }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not upload photo.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const saveVoiceStory = useCallback(
    async (input: {
      memoryId: string;
      audioDataUrl: string;
      durationSeconds?: number;
      transcriptNote?: string;
      sharedWithFamily?: boolean;
      recipientIds?: string[];
    }) => {
      const res = await fetch("/api/adda/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not save story.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const deleteVoiceStory = useCallback(
    async (storyId: string) => {
      const res = await fetch(
        `/api/adda/stories?id=${encodeURIComponent(storyId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Could not delete story.");
      await refreshHub();
    },
    [refreshHub]
  );

  const sendLetter = useCallback(
    async (input: {
      recipientId: string;
      title?: string;
      bodyText?: string;
      paperStyle?: LetterPaperStyle;
      audioDataUrl?: string | null;
      photoDataUrl?: string | null;
      videoDataUrl?: string | null;
      drawingDataUrl?: string | null;
      asDraft?: boolean;
    }) => {
      const res = await fetch("/api/adda/letters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not send letter.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const patchLetter = useCallback(
    async (patch: {
      letterId: string;
      markRead?: boolean;
      isFavorite?: boolean;
      isArchived?: boolean;
      sendDraft?: boolean;
    }) => {
      const res = await fetch("/api/adda/letters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Could not update letter.");
      await refreshHub();
    },
    [refreshHub]
  );

  const replyToLetter = useCallback(
    async (
      letterId: string,
      input: { bodyText?: string; audioDataUrl?: string | null }
    ) => {
      const res = await fetch(`/api/adda/letters/${letterId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not send reply.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const gardenAction = useCallback(
    async (input: {
      actionKind:
        | "plant"
        | "water"
        | "send_flower"
        | "send_butterfly"
        | "decorate";
      variety?: BengaliFlowerVariety;
      plantId?: string;
      plotX?: number;
      plotY?: number;
      decoration?: string;
      messageText?: string;
      voiceNoteUrl?: string | null;
      idempotencyKey?: string;
    }) => {
      const res = await fetch("/api/adda/garden", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "Could not update family garden.");
      }
      await refreshHub();
    },
    [refreshHub]
  );

  const recordGameProgress = useCallback(
    async (input: {
      gameKey: CourtyardGameKey;
      score?: number;
      difficulty?: "easy" | "medium" | "relaxed";
      activeSeconds?: number;
      completed?: boolean;
    }) => {
      await fetch("/api/adda/games/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      await refreshHub();
    },
    [refreshHub]
  );

  const createLudo = useCallback(
    async (input: {
      mode: "family" | "local" | "computer";
      invitedUserId?: string | null;
      localGuestName?: string;
    }): Promise<LudoRoomRecord> => {
      const res = await fetch("/api/adda/ludo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "create", ...input }),
      });
      const data = (await res.json()) as { room?: LudoRoomRecord; error?: string };
      if (!res.ok || !data.room) {
        throw new Error(data.error || "Could not start Ludo room.");
      }
      await refreshHub();
      return data.room;
    },
    [refreshHub]
  );

  const joinLudo = useCallback(
    async (roomIdOrCode: string): Promise<LudoRoomRecord> => {
      const res = await fetch("/api/adda/ludo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "join", roomIdOrCode }),
      });
      const data = (await res.json()) as { room?: LudoRoomRecord; error?: string };
      if (!res.ok || !data.room) {
        throw new Error(data.error || "Could not join Ludo room.");
      }
      await refreshHub();
      return data.room;
    },
    [refreshHub]
  );

  const playLudoAction = useCallback(
    async (input: {
      roomId: string;
      action: "roll" | "move";
      tokenId?: number;
      idempotencyKey?: string;
    }): Promise<LudoRoomRecord> => {
      const res = await fetch("/api/adda/ludo", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { room?: LudoRoomRecord; error?: string };
      if (!res.ok || !data.room) {
        throw new Error(data.error || "Move could not be completed.");
      }
      await refreshHub();
      return data.room;
    },
    [refreshHub]
  );

  const saveLeisureState = useCallback(
    async (input: {
      itemId: string;
      isFavorite?: boolean;
      lastPositionSec?: number;
      incrementPlay?: boolean;
    }) => {
      await fetch("/api/adda/leisure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      await refreshHub();
    },
    [refreshHub]
  );

  return {
    hub,
    loading,
    error,
    refreshHub,
    updatePreferences,
    saveMemory,
    patchMemory,
    deleteMemory,
    createAlbum,
    uploadPhoto,
    saveVoiceStory,
    deleteVoiceStory,
    sendLetter,
    patchLetter,
    replyToLetter,
    gardenAction,
    recordGameProgress,
    createLudo,
    joinLudo,
    playLudoAction,
    saveLeisureState,
  };
}
