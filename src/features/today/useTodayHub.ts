"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DailyMoodLevel,
  FamilyMomentType,
  GardenEventKind,
  MemoryAudienceScope,
  MomentReactionKey,
  TodayHubPayload,
  UserTodayPreferences,
} from "@/lib/domain/types";
import { useShongi } from "@/lib/store";

export interface WeatherState {
  loading: boolean;
  available: boolean;
  city: string;
  temperatureC: number | null;
  condition:
    | "clear"
    | "partly_cloudy"
    | "cloudy"
    | "rain"
    | "storm"
    | "fog"
    | "unknown";
}

export function useInViewActive() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: "80px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return { ref, inView };
}

export function useTodayHub() {
  const { sessionProfile, lastSyncedAt, notify } = useShongi();
  const [hub, setHub] = useState<TodayHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherState>({
    loading: false,
    available: false,
    city: "",
    temperatureC: null,
    condition: "unknown",
  });

  const isBn = sessionProfile?.language === "bn";

  const refreshHub = useCallback(async () => {
    if (!sessionProfile) return;
    try {
      const res = await fetch("/api/today/hub", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Status ${res.status}`);
      }
      const data = (await res.json()) as TodayHubPayload;
      setHub(data);
      setError(null);
    } catch {
      setError(
        isBn
          ? "আজকের তথ্য লোড করা যায়নি। আবার চেষ্টা করুন।"
          : "Could not load today's family updates. Tap to retry."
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

  // Listen for live SSE refreshes on new moments/memories/garden updates
  useEffect(() => {
    if (!sessionProfile || typeof EventSource === "undefined") return;
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/realtime/stream");
      es.addEventListener("shongi", (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as { type?: string };
          if (
            parsed.type === "moment_created" ||
            parsed.type === "moment_updated" ||
            parsed.type === "garden_updated" ||
            parsed.type === "memory_created" ||
            parsed.type === "mood_shared" ||
            parsed.type === "pool_membership_changed"
          ) {
            void refreshHub();
          }
        } catch {
          // ignore malformed SSE data
        }
      });
    } catch {
      // SSE optional
    }
    return () => {
      es?.close();
    };
  }, [refreshHub, sessionProfile]);

  // Fetch optional real weather based on saved city / coordinates (never invents temperature)
  const loadWeather = useCallback(
    async (opts: { city?: string; lat?: number | null; lng?: number | null }) => {
      const city = opts.city?.trim() || "";
      const hasCoords =
        typeof opts.lat === "number" && typeof opts.lng === "number";
      if (!city && !hasCoords) {
        setWeather({
          loading: false,
          available: false,
          city: "",
          temperatureC: null,
          condition: "unknown",
        });
        return;
      }

      setWeather((prev) => ({ ...prev, loading: true }));
      try {
        const params = new URLSearchParams();
        if (city) params.set("city", city);
        if (hasCoords) {
          params.set("lat", String(opts.lat));
          params.set("lon", String(opts.lng));
        }
        const res = await fetch(`/api/today/weather?${params.toString()}`);
        if (!res.ok) throw new Error("weather failed");
        const data = (await res.json()) as {
          available: boolean;
          city: string;
          temperatureC: number | null;
          condition: WeatherState["condition"];
        };
        setWeather({
          loading: false,
          available: Boolean(data.available),
          city: data.city || city,
          temperatureC: data.temperatureC,
          condition: data.condition || "unknown",
        });
      } catch {
        setWeather({
          loading: false,
          available: false,
          city,
          temperatureC: null,
          condition: "unknown",
        });
      }
    },
    []
  );

  const hubLoaded = hub !== null;
  const prefCity = hub?.preferences.preferredCity ?? "";
  const prefLat = hub?.preferences.cityLat ?? null;
  const prefLng = hub?.preferences.cityLng ?? null;

  useEffect(() => {
    if (!hubLoaded) return;
    if (!prefCity && (prefLat === null || prefLng === null)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void loadWeather({ city: prefCity, lat: prefLat, lng: prefLng });
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hubLoaded, prefCity, prefLat, prefLng, loadWeather]);

  const sendMoment = useCallback(
    async (input: {
      recipientId: string;
      momentType: FamilyMomentType;
      messageText?: string;
      audioDataUrl?: string | null;
      photoDataUrl?: string | null;
      replyToMomentId?: string | null;
    }) => {
      const res = await fetch("/api/today/moments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...input,
          idempotencyKey: `mom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isBn ? "পাঠানো যায়নি। আবার চেষ্টা করুন।" : "Could not send. Please retry.")
        );
      }
      await refreshHub();
      return data;
    },
    [isBn, refreshHub]
  );

  const patchMoment = useCallback(
    async (
      momentId: string,
      patch: { markRead?: boolean; reactionKey?: MomentReactionKey | null }
    ) => {
      const res = await fetch(`/api/today/moments/${momentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await refreshHub();
      }
    },
    [refreshHub]
  );

  const saveMood = useCallback(
    async (input: {
      moodLevel: DailyMoodLevel;
      note?: string;
      audioDataUrl?: string | null;
      isShared?: boolean;
      sharedWithUserIds?: string[];
    }) => {
      const res = await fetch("/api/today/mood", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not save mood.");
      }
      await refreshHub();
      return data;
    },
    [refreshHub]
  );

  const logGardenEvent = useCallback(
    async (
      eventKind: GardenEventKind,
      opts?: { labelEn?: string; labelBn?: string; dedupeSuffix?: string }
    ) => {
      const res = await fetch("/api/today/garden", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventKind, ...opts }),
      });
      if (res.ok) {
        await refreshHub();
      }
    },
    [refreshHub]
  );

  const uploadMemory = useCallback(
    async (input: {
      imageDataUrl: string;
      caption?: string;
      voiceCaptionUrl?: string | null;
      capturedDate?: string;
      audienceScope?: MemoryAudienceScope;
      audienceUserIds?: string[];
    }) => {
      const res = await fetch("/api/today/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not upload memory.");
      }
      await refreshHub();
      return data;
    },
    [refreshHub]
  );

  const patchMemory = useCallback(
    async (
      memoryId: string,
      patch: { toggleReaction?: boolean; isFavorite?: boolean; commentBody?: string }
    ) => {
      const res = await fetch(`/api/today/memories/${memoryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await refreshHub();
      }
    },
    [refreshHub]
  );

  const removeMemory = useCallback(
    async (memoryId: string) => {
      const res = await fetch(`/api/today/memories/${memoryId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await refreshHub();
        notify(isBn ? "স্মৃতি মুছে ফেলা হয়েছে।" : "Memory removed.");
      }
    },
    [isBn, notify, refreshHub]
  );

  const completeDailyFun = useCallback(
    async (activityId: string, activityKind: string, activityTitle?: string) => {
      const res = await fetch("/api/today/fun", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activityId, activityKind, activityTitle }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { rewardedPlant?: boolean };
      await refreshHub();
      return data;
    },
    [refreshHub]
  );

  const savePreferences = useCallback(
    async (patch: Partial<UserTodayPreferences>) => {
      const res = await fetch("/api/today/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        await refreshHub();
      }
    },
    [refreshHub]
  );

  return {
    hub: sessionProfile ? hub : null,
    loading: sessionProfile ? loading : false,
    error,
    weather,
    refreshHub,
    loadWeather,
    sendMoment,
    patchMoment,
    saveMood,
    logGardenEvent,
    uploadMemory,
    patchMemory,
    removeMemory,
    completeDailyFun,
    savePreferences,
  };
}
