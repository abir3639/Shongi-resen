"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { clearCaregiverAccountOfflineData } from "@/lib/caregiver-offline-queue";
import { subscribeRealtimeClient } from "@/lib/realtime-client";
import type {
  AuthProfile,
  CaregiverOverviewPayload,
  GuardianTodayPayload,
  MealAdequacy,
  MealSlot,
  SosIncident,
} from "@/lib/domain/types";
import { createInitialState, generateCompanionReply } from "./mock-data";
import type {
  AccessibilitySettings,
  BazarCartItem,
  EmergencyContact,
  FamilyAlert,
  FamilyContact,
  FoodDiaryEntry,
  Language,
  MedicalSafetyProfile,
  MoodLevel,
  ScheduledCall,
  ShongiStoreState,
  SugarTiming,
} from "./types";

const A11Y_STORAGE_KEY = "shongi.a11y.prefs.v1";
const LEGACY_STORAGE_KEY = "shongi.web.state.v1";
const PENDING_QUEUE_PREFIX = "shongi.pending.";

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";

export interface PendingWriteItem {
  id: string;
  url: string;
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  createdAt: string;
}

export interface LegacyImportCandidate {
  medications: {
    label: string;
    genericName?: string;
    dosage?: string;
    instructions?: string;
    reminderTime: string;
  }[];
  emergencyContact: { name: string; relationship?: string; phone: string } | null;
  homeAddress: string;
  bloodGroup: string;
}

interface ShongiContextValue {
  // Authoritative authenticated server state
  authLoading: boolean;
  sessionProfile: AuthProfile | null;
  guardianData: GuardianTodayPayload | null;
  caregiverData: CaregiverOverviewPayload | null;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  pendingWrites: PendingWriteItem[];
  realtimeConnected: boolean;
  legacyCandidate: LegacyImportCandidate | null;
  dismissLegacyCandidate: () => void;
  importLegacyCandidate: () => Promise<void>;
  refreshSessionAndData: () => Promise<void>;
  seedInitialSession: (input: {
    profile: AuthProfile;
    guardianData?: GuardianTodayPayload | null;
    caregiverData?: CaregiverOverviewPayload | null;
  }) => void;
  signOutReal: () => Promise<void>;
  // Legacy / shared UI state adapter
  state: ShongiStoreState;
  hydrated: boolean;
  toast: string | null;
  notify: (message: string) => void;
  setLanguage: (lang: Language) => void;
  updateA11y: (patch: Partial<AccessibilitySettings>) => void;
  completeWelcome: (userName?: string) => void;
  signInDemo: (name: string, email: string) => void;
  signOutDemo: () => void;
  // Guardian Actions (server-backed when authenticated)
  submitDailyCheckIn: (mood: MoodLevel, note?: string) => void;
  sendQuickImOkay: (note?: string) => Promise<void>;
  incrementWater: () => void;
  addSteps: (amount: number) => void;
  toggleMedicationTaken: (id: string) => void;
  performDoseAction: (
    occurrenceId: string,
    action: "take" | "skip" | "snooze" | "undo",
    options?: { snoozeMinutes?: number; reason?: string }
  ) => Promise<void>;
  snoozeMedication: (id: string, minutes?: number) => void;
  saveMedVoiceClip: (id: string, audioDataUrl?: string) => void;
  addMedication: (input: {
    label: string;
    genericName?: string;
    dosage: string;
    instructions: string;
    reminderTime: string;
  }) => void;
  deleteMedication: (id: string) => void;
  toggleAdherenceDay: (date: string) => void;
  // Meals
  logMeal: (input: {
    mealSlot: MealSlot;
    adequacy: MealAdequacy;
    foodNote?: string;
  }) => Promise<void>;
  addFoodEntry: (
    input: Omit<FoodDiaryEntry, "id" | "loggedAt" | "timeLabel"> & {
      timeLabel?: string;
    }
  ) => void;
  updateFoodEntry: (
    id: string,
    patch: Partial<Omit<FoodDiaryEntry, "id">>
  ) => void;
  deleteFoodEntry: (id: string) => void;
  toggleFavoriteRecipe: (recipeId: string) => void;
  // Games
  sendGameEvent: (input: {
    sessionId?: string;
    gameKind: string;
    gameTitle: string;
    action: "start" | "heartbeat" | "pause" | "complete" | "abandon";
    activeSecondsDelta?: number;
  }) => Promise<string | null>;
  // SOS & Alerts
  triggerSos: (options?: { isTest?: boolean }) => Promise<SosIncident | null>;
  cancelSos: (incidentId: string) => Promise<void>;
  resolveSos: (incidentId: string) => Promise<void>;
  acknowledgeSos: (incidentId: string) => Promise<void>;
  pushFamilyAlert: (
    alert: Omit<FamilyAlert, "id" | "createdAt" | "acknowledged">
  ) => void;
  acknowledgeFamilyAlert: (id: string) => void;
  updateMedicalProfile: (patch: Partial<MedicalSafetyProfile>) => void;
  // Bazar & Sugar & Contacts
  addBazarItems: (items: BazarCartItem[]) => void;
  removeBazarItem: (id: string) => void;
  swapBazarItemToHealthy: (id: string) => void;
  clearBazarCart: () => void;
  toggleMonthlyEssential: (id: string) => void;
  addMonthlyBundleToCart: () => void;
  submitFamilyBazarOrder: () => null;
  payFamilyBazarOrder: (orderId: string, paidBy: string, method: string) => void;
  advanceBazarOrderStatus: (orderId: string) => void;
  addSugarReading: (mmol: number, timing: SugarTiming) => void;
  deleteSugarReading: (id: string) => void;
  addContact: (input: Omit<FamilyContact, "id" | "initials" | "avatarColor">) => void;
  addCall: (input: Omit<ScheduledCall, "id">) => void;
  deleteCall: (id: string) => void;
  sendFamilyReply: (messageId: string, text: string) => void;
  markMessageRead: (messageId: string) => void;
  toggleCommunityJoin: (id: string) => void;
  // Companion
  sendCompanionMessage: (
    content: string,
    voiceLanguage?: "bn-BD" | "en-US"
  ) => Promise<{ reply: string; source: "gemini" | "fallback"; notice?: string } | null>;
  companionLoading: boolean;
  companionNotice: string | null;
  companionSource: "gemini" | "fallback" | null;
  clearCompanionChat: () => void;
  saveEmergencyContact: (contact: EmergencyContact) => void;
  resetDemoData: () => void;
}

const ShongiContext = createContext<ShongiContextValue | null>(null);

function emptyGuardianState(profile: AuthProfile): ShongiStoreState {
  return {
    profile: {
      id: profile.id,
      name: profile.displayName,
      fullName: profile.fullName,
      email: profile.email,
      timezone: profile.timezone,
      language: profile.language,
      isSignedIn: true,
      hasSeenWelcome: true,
    },
    a11y: { largeText: false, highContrast: false, reducedMotion: false },
    medications: [],
    weekChecklist: [],
    vitals: {
      steps: 0,
      stepsGoal: 6000,
      heartRate: 0,
      sleepHours: 0,
      sleepMinutes: 0,
      waterCups: 0,
      waterGoal: 8,
      dailyCheckInDone: false,
    },
    contacts: [],
    calls: [],
    messages: [],
    community: [],
    foodDiary: [],
    dailyCalorieGoal: 1800,
    favoriteRecipeIds: [],
    companionMessages: [
      {
        id: "comp-welcome",
        role: "assistant",
        content:
          profile.language === "bn"
            ? "নমস্কার! আমি সঙ্গী। আজ আপনার দিন কেমন কাটছে?"
            : "Hello! I am Shongi, your friendly companion. How is your day going?",
        createdAt: "",
      },
    ],
    emergencyContact: { name: "", relationship: "", phone: "" },
    medicalProfile: {
      bloodGroup: "",
      allergies: [],
      conditions: [],
      homeAddress: "",
    },
    familyAlerts: [],
    bazarCart: [],
    monthlyEssentials: createInitialState().monthlyEssentials,
    bazarOrders: [],
    sugarReadings: [],
  };
}

function detectLegacyImportCandidate(): LegacyImportCandidate | null {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ShongiStoreState>;
    const defaults = createInitialState();
    const defaultLabels = new Set(defaults.medications.map((m) => m.label));
    const customMeds = (parsed.medications ?? []).filter(
      (m) => m.label && !defaultLabels.has(m.label)
    );
    const customEmergency =
      parsed.emergencyContact &&
      parsed.emergencyContact.phone &&
      parsed.emergencyContact.phone !== defaults.emergencyContact.phone
        ? parsed.emergencyContact
        : null;
    const customAddr =
      parsed.medicalProfile?.homeAddress &&
      parsed.medicalProfile.homeAddress !== defaults.medicalProfile.homeAddress
        ? parsed.medicalProfile.homeAddress
        : "";

    if (!customMeds.length && !customEmergency && !customAddr) return null;

    return {
      medications: customMeds.map((m) => ({
        label: m.label,
        genericName: m.genericName,
        dosage: m.dosage,
        instructions: m.instructions,
        reminderTime: m.reminderTime,
      })),
      emergencyContact: customEmergency,
      homeAddress: customAddr,
      bloodGroup: parsed.medicalProfile?.bloodGroup ?? "",
    };
  } catch {
    return null;
  }
}

export function ShongiProvider({ children }: { children: React.ReactNode }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [sessionProfile, setSessionProfile] = useState<AuthProfile | null>(null);
  const [guardianData, setGuardianData] = useState<GuardianTodayPayload | null>(null);
  const [caregiverData, setCaregiverData] = useState<CaregiverOverviewPayload | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingWrites, setPendingWrites] = useState<PendingWriteItem[]>([]);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [legacyCandidate, setLegacyCandidate] = useState<LegacyImportCandidate | null>(null);

  const [a11y, setA11y] = useState<AccessibilitySettings>({
    largeText: false,
    highContrast: false,
    reducedMotion: false,
  });
  const [localLanguage, setLocalLanguage] = useState<Language>("en");
  const [companionMessages, setCompanionMessages] = useState(
    createInitialState().companionMessages
  );
  const [favoriteRecipeIds, setFavoriteRecipeIds] = useState<string[]>([]);
  const [localVitals, setLocalVitals] = useState({
    waterCups: 0,
    steps: 0,
  });

  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [companionLoading, setCompanionLoading] = useState(false);
  const [companionNotice, setCompanionNotice] = useState<string | null>(null);
  const [companionSource, setCompanionSource] = useState<
    "gemini" | "fallback" | null
  >(null);

  const pendingRef = useRef<PendingWriteItem[]>([]);
  const syncingRef = useRef(false);
  const sessionProfileRef = useRef<AuthProfile | null>(null);

  useEffect(() => {
    sessionProfileRef.current = sessionProfile;
  }, [sessionProfile]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  // Load accessibility preferences from localStorage (UI comfort only, never PHI)
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const rawA11y = localStorage.getItem(A11Y_STORAGE_KEY);
        if (rawA11y) {
          const parsed = JSON.parse(rawA11y) as Partial<
            AccessibilitySettings & { language?: Language }
          >;
          setA11y({
            largeText: Boolean(parsed.largeText),
            highContrast: Boolean(parsed.highContrast),
            reducedMotion: Boolean(parsed.reducedMotion),
          });
          if (parsed.language === "bn" || parsed.language === "en") {
            setLocalLanguage(parsed.language);
          }
        }
      } catch {
        // ignore
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        A11Y_STORAGE_KEY,
        JSON.stringify({ ...a11y, language: sessionProfile?.language ?? localLanguage })
      );
    } catch {
      // ignore
    }
  }, [a11y, hydrated, localLanguage, sessionProfile?.language]);

  const effectiveLang: Language = sessionProfile?.language ?? localLanguage;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("a11y-large-text", a11y.largeText);
    root.classList.toggle("a11y-high-contrast", a11y.highContrast);
    root.classList.toggle("a11y-reduced-motion", a11y.reducedMotion);
    root.lang = effectiveLang;
  }, [a11y, effectiveLang]);

  const persistPendingQueue = useCallback(
    (userId: string, queue: PendingWriteItem[]) => {
      pendingRef.current = queue;
      setPendingWrites(queue);
      try {
        if (queue.length === 0) {
          localStorage.removeItem(`${PENDING_QUEUE_PREFIX}${userId}`);
        } else {
          localStorage.setItem(
            `${PENDING_QUEUE_PREFIX}${userId}`,
            JSON.stringify(queue)
          );
        }
      } catch {
        // ignore
      }
    },
    []
  );

  const loadPendingQueue = useCallback((userId: string) => {
    try {
      const raw = localStorage.getItem(`${PENDING_QUEUE_PREFIX}${userId}`);
      if (raw) {
        const list = JSON.parse(raw) as PendingWriteItem[];
        pendingRef.current = list;
        setPendingWrites(list);
      } else {
        pendingRef.current = [];
        setPendingWrites([]);
      }
    } catch {
      pendingRef.current = [];
      setPendingWrites([]);
    }
  }, []);

  const roleFetchSeqRef = useRef(0);
  const roleFetchAbortRef = useRef<AbortController | null>(null);
  const sseDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seededFromSsrRef = useRef(false);

  const fetchRolePayload = useCallback(async (profile: AuthProfile | null) => {
    if (!profile) {
      setGuardianData(null);
      setCaregiverData(null);
      setSyncStatus("idle");
      return;
    }

    roleFetchAbortRef.current?.abort();
    const controller = new AbortController();
    roleFetchAbortRef.current = controller;
    const reqId = ++roleFetchSeqRef.current;

    setSyncStatus("syncing");
    try {
      if (profile.role === "guardian") {
        const res = await fetch("/api/guardian/today", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (reqId !== roleFetchSeqRef.current) return;
        if (res.ok) {
          const data = (await res.json()) as GuardianTodayPayload;
          if (reqId !== roleFetchSeqRef.current) return;
          setGuardianData(data);
          setCaregiverData(null);
          setSyncStatus("synced");
          setLastSyncedAt(new Date().toISOString());
          return;
        }
      } else {
        const res = await fetch("/api/caregiver/overview", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (reqId !== roleFetchSeqRef.current) return;
        if (res.ok) {
          const data = (await res.json()) as CaregiverOverviewPayload;
          if (reqId !== roleFetchSeqRef.current) return;
          setCaregiverData(data);
          setGuardianData(null);
          setSyncStatus("synced");
          setLastSyncedAt(new Date().toISOString());
          return;
        }
      }
      setSyncStatus("error");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (reqId !== roleFetchSeqRef.current) return;
      setSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error"
      );
    }
  }, []);

  const flushPendingQueue = useCallback(
    async (profile: AuthProfile) => {
      if (syncingRef.current || pendingRef.current.length === 0) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSyncStatus("offline");
        return;
      }
      syncingRef.current = true;
      setSyncStatus("syncing");
      try {
        const remaining: PendingWriteItem[] = [];
        let broken = false;
        for (const item of pendingRef.current) {
          if (broken) {
            remaining.push(item);
            continue;
          }
          try {
            const res = await fetch(item.url, {
              method: item.method,
              headers: { "Content-Type": "application/json" },
              body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
            });
            if (!res.ok && res.status >= 500) {
              broken = true;
              remaining.push(item);
            }
          } catch {
            broken = true;
            remaining.push(item);
          }
        }
        persistPendingQueue(profile.id, remaining);
        await fetchRolePayload(profile);
      } finally {
        syncingRef.current = false;
      }
    },
    [fetchRolePayload, persistPendingQueue]
  );

  const seedInitialSession = useCallback(
    (input: {
      profile: AuthProfile;
      guardianData?: GuardianTodayPayload | null;
      caregiverData?: CaregiverOverviewPayload | null;
    }) => {
      seededFromSsrRef.current = true;
      sessionProfileRef.current = input.profile;
      setSessionProfile((prev) =>
        prev?.id === input.profile.id ? prev : input.profile
      );
      if (input.guardianData !== undefined) {
        setGuardianData((prev) => prev ?? input.guardianData ?? null);
        if (input.guardianData) setCaregiverData(null);
      }
      if (input.caregiverData !== undefined) {
        setCaregiverData((prev) => prev ?? input.caregiverData ?? null);
        if (input.caregiverData) setGuardianData(null);
      }
      loadPendingQueue(input.profile.id);
      if (input.profile.role === "guardian") {
        setLegacyCandidate(detectLegacyImportCandidate());
      } else {
        setLegacyCandidate(null);
      }
      setSyncStatus("synced");
      setLastSyncedAt((prev) => prev ?? new Date().toISOString());
      setAuthLoading(false);
    },
    [loadPendingQueue]
  );

  const refreshSessionAndData = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me?include=initial", {
        cache: "no-store",
      });
      if (!res.ok) {
        setSessionProfile(null);
        setGuardianData(null);
        setCaregiverData(null);
        return;
      }
      const data = (await res.json()) as {
        profile: AuthProfile | null;
        guardianData?: GuardianTodayPayload | null;
        caregiverData?: CaregiverOverviewPayload | null;
      };
      const profile = data.profile ?? null;
      setSessionProfile(profile);
      if (profile) {
        loadPendingQueue(profile.id);
        if (profile.role === "guardian") {
          setLegacyCandidate(detectLegacyImportCandidate());
        } else {
          setLegacyCandidate(null);
        }
        if (profile.role === "guardian" && data.guardianData) {
          setGuardianData(data.guardianData);
          setCaregiverData(null);
          setSyncStatus("synced");
          setLastSyncedAt(new Date().toISOString());
        } else if (profile.role === "caregiver" && data.caregiverData) {
          setCaregiverData(data.caregiverData);
          setGuardianData(null);
          setSyncStatus("synced");
          setLastSyncedAt(new Date().toISOString());
        } else {
          await fetchRolePayload(profile);
        }
      } else {
        setGuardianData(null);
        setCaregiverData(null);
      }
    } catch {
      setSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error"
      );
    } finally {
      setAuthLoading(false);
    }
  }, [fetchRolePayload, loadPendingQueue]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (seededFromSsrRef.current) return;
      void refreshSessionAndData();
    }, 0);
    return () => clearTimeout(timer);
  }, [refreshSessionAndData]);

  // Online/offline/visibility listeners + auto-flush pending writes AND recover syncStatus on reconnect
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => {
      const prof = sessionProfileRef.current;
      if (!prof) return;
      if (pendingRef.current.length > 0) {
        void flushPendingQueue(prof);
      } else {
        void fetchRolePayload(prof);
      }
    };
    const handleOffline = () => {
      setSyncStatus("offline");
      setRealtimeConnected(false);
    };
    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        (typeof navigator === "undefined" || navigator.onLine) &&
        sessionProfileRef.current
      ) {
        void fetchRolePayload(sessionProfileRef.current);
      }
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchRolePayload, flushPendingQueue]);

  // Shared single-connection SSE subscription while signed in
  const sessionUserId = sessionProfile?.id ?? null;
  const realtimeConnectedRef = useRef(false);
  useEffect(() => {
    realtimeConnectedRef.current = realtimeConnected;
  }, [realtimeConnected]);

  useEffect(() => {
    if (!sessionUserId) {
      return;
    }

    const scheduleRefetch = () => {
      if (sseDebounceRef.current) clearTimeout(sseDebounceRef.current);
      sseDebounceRef.current = setTimeout(() => {
        sseDebounceRef.current = null;
        if (sessionProfileRef.current) {
          void fetchRolePayload(sessionProfileRef.current);
        }
      }, 150);
    };

    const unsub = subscribeRealtimeClient(sessionUserId, {
      onStatusChange(connected, reconnected) {
        realtimeConnectedRef.current = connected;
        setRealtimeConnected(connected);
        if (connected && reconnected && sessionProfileRef.current) {
          void fetchRolePayload(sessionProfileRef.current);
        }
      },
      onEvent(parsed) {
        if (parsed.type === "grant_revoked") {
          setCaregiverData(null);
        }
        scheduleRefetch();
      },
    });

    // Fallback poll while realtime SSE is disconnected on serverless / flaky mobile networks
    const fallbackPoll = setInterval(() => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return;
      }
      if (!realtimeConnectedRef.current && sessionProfileRef.current) {
        void fetchRolePayload(sessionProfileRef.current);
      }
    }, 45_000);

    return () => {
      if (sseDebounceRef.current) {
        clearTimeout(sseDebounceRef.current);
        sseDebounceRef.current = null;
      }
      clearInterval(fallbackPoll);
      unsub();
      setRealtimeConnected(false);
    };
  }, [fetchRolePayload, sessionUserId]);

  const mutateWithOfflineQueue = useCallback(
    async (
      url: string,
      method: "POST" | "PATCH" | "PUT" | "DELETE",
      body?: unknown
    ): Promise<Response | null> => {
      if (!sessionProfile) return null;
      const isOffline =
        typeof navigator !== "undefined" && !navigator.onLine;
      if (isOffline) {
        const queued: PendingWriteItem = {
          id: `pq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url,
          method,
          body,
          createdAt: new Date().toISOString(),
        };
        persistPendingQueue(sessionProfile.id, [...pendingRef.current, queued]);
        setSyncStatus("offline");
        notify(
          effectiveLang === "bn"
            ? "অফলাইন — ইন্টারনেট ফিরলে সিঙ্ক হবে"
            : "Saved offline — will sync when connected"
        );
        return null;
      }

      try {
        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          if (errJson.error) notify(errJson.error);
        } else {
          await fetchRolePayload(sessionProfile);
        }
        return res;
      } catch {
        const queued: PendingWriteItem = {
          id: `pq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url,
          method,
          body,
          createdAt: new Date().toISOString(),
        };
        persistPendingQueue(sessionProfile.id, [...pendingRef.current, queued]);
        setSyncStatus("offline");
        notify(
          effectiveLang === "bn"
            ? "নেটওয়ার্ক সমস্যা — পরে সিঙ্ক হবে"
            : "Connection interrupted — queued to sync"
        );
        return null;
      }
    },
    [effectiveLang, fetchRolePayload, notify, persistPendingQueue, sessionProfile]
  );

  const signOutReal = useCallback(async () => {
    const uid = sessionProfile?.id;
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    if (uid) {
      try {
        localStorage.removeItem(`${PENDING_QUEUE_PREFIX}${uid}`);
        clearCaregiverAccountOfflineData(uid);
      } catch {
        // ignore
      }
    }
    seededFromSsrRef.current = false;
    setSessionProfile(null);
    setGuardianData(null);
    setCaregiverData(null);
    setLegacyCandidate(null);
    setPendingWrites([]);
    pendingRef.current = [];
    setSyncStatus("idle");
  }, [sessionProfile]);

  const setLanguage = useCallback(
    (language: Language) => {
      setLocalLanguage(language);
      if (sessionProfile) {
        setSessionProfile((prev) => (prev ? { ...prev, language } : prev));
        void fetch("/api/auth/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language }),
        }).then(() => fetchRolePayload(sessionProfile));
      }
    },
    [fetchRolePayload, sessionProfile]
  );

  const updateA11y = useCallback((patch: Partial<AccessibilitySettings>) => {
    setA11y((prev) => ({ ...prev, ...patch }));
  }, []);

  const performDoseAction = useCallback(
    async (
      occurrenceId: string,
      action: "take" | "skip" | "snooze" | "undo",
      options?: { snoozeMinutes?: number; reason?: string }
    ) => {
      if (!sessionProfile || sessionProfile.role !== "guardian") return;
      const idempotencyKey = `${occurrenceId}:${action}:${Math.floor(Date.now() / 4000)}`;
      // Optimistic local state update when offline or in progress
      setGuardianData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          doses: prev.doses.map((d) => {
            if (d.id !== occurrenceId) return d;
            if (action === "take") {
              return {
                ...d,
                status: "taken",
                derivedState: "confirmed",
                confirmedAtUtc: new Date().toISOString(),
              };
            }
            if (action === "skip") {
              return { ...d, status: "skipped", derivedState: "skipped" };
            }
            if (action === "undo") {
              return {
                ...d,
                status: "scheduled",
                derivedState: "upcoming",
                confirmedAtUtc: null,
              };
            }
            return {
              ...d,
              snoozedUntilUtc: new Date(
                Date.now() + (options?.snoozeMinutes ?? 15) * 60_000
              ).toISOString(),
              derivedState: "snoozed",
            };
          }),
        };
      });

      await mutateWithOfflineQueue(
        `/api/guardian/doses/${occurrenceId}/action`,
        "POST",
        {
          action,
          snoozeMinutes: options?.snoozeMinutes,
          reason: options?.reason,
          idempotencyKey,
        }
      );
    },
    [mutateWithOfflineQueue, sessionProfile]
  );

  const toggleMedicationTaken = useCallback(
    (id: string) => {
      if (!guardianData) return;
      const target = guardianData.doses.find((d) => d.id === id);
      if (!target) return;
      void performDoseAction(
        id,
        target.status === "taken" ? "undo" : "take"
      );
    },
    [guardianData, performDoseAction]
  );

  const snoozeMedication = useCallback(
    (id: string, minutes = 10) => {
      void performDoseAction(id, "snooze", { snoozeMinutes: minutes });
    },
    [performDoseAction]
  );

  const saveMedVoiceClip = useCallback(
    (id: string, audioDataUrl?: string) => {
      const dose = guardianData?.doses.find((d) => d.id === id);
      const scheduleId = dose?.scheduleId || id;
      void mutateWithOfflineQueue(
        `/api/guardian/medications/${scheduleId}`,
        "PATCH",
        { recordedAudioUrl: audioDataUrl ?? null }
      );
    },
    [guardianData?.doses, mutateWithOfflineQueue]
  );

  const addMedication = useCallback(
    (input: {
      label: string;
      genericName?: string;
      dosage: string;
      instructions: string;
      reminderTime: string;
    }) => {
      void mutateWithOfflineQueue("/api/guardian/medications", "POST", input);
      notify(
        effectiveLang === "bn"
          ? `${input.label} যোগ করা হয়েছে।`
          : `Added ${input.label} to your schedule.`
      );
    },
    [effectiveLang, mutateWithOfflineQueue, notify]
  );

  const deleteMedication = useCallback(
    (id: string) => {
      const dose = guardianData?.doses.find((d) => d.id === id);
      const scheduleId = dose?.scheduleId || id;
      void mutateWithOfflineQueue(
        `/api/guardian/medications/${scheduleId}`,
        "DELETE"
      );
    },
    [guardianData?.doses, mutateWithOfflineQueue]
  );

  const logMeal = useCallback(
    async (input: {
      mealSlot: MealSlot;
      adequacy: MealAdequacy;
      foodNote?: string;
    }) => {
      await mutateWithOfflineQueue("/api/guardian/meals", "POST", input);
      notify(
        effectiveLang === "bn"
          ? "খাবারের তথ্য সংরক্ষিত হয়েছে।"
          : "Meal check-in saved."
      );
    },
    [effectiveLang, mutateWithOfflineQueue, notify]
  );

  const addFoodEntry = useCallback(
    (
      input: Omit<FoodDiaryEntry, "id" | "loggedAt" | "timeLabel"> & {
        timeLabel?: string;
      }
    ) => {
      const mealSlot = input.meal.toLowerCase() as MealSlot;
      void logMeal({
        mealSlot:
          mealSlot === "breakfast" ||
          mealSlot === "lunch" ||
          mealSlot === "dinner" ||
          mealSlot === "snack"
            ? mealSlot
            : "lunch",
        adequacy: "full",
        foodNote: `${input.food}${input.portion ? ` (${input.portion})` : ""}`,
      });
    },
    [logMeal]
  );

  const updateFoodEntry = useCallback(
    (id: string, patch: Partial<Omit<FoodDiaryEntry, "id">>) => {
      void mutateWithOfflineQueue(`/api/guardian/meals/${id}`, "PATCH", {
        foodNote: patch.food,
      });
    },
    [mutateWithOfflineQueue]
  );

  const deleteFoodEntry = useCallback(
    (id: string) => {
      void mutateWithOfflineQueue(`/api/guardian/meals/${id}`, "DELETE");
    },
    [mutateWithOfflineQueue]
  );

  const sendGameEvent = useCallback(
    async (input: {
      sessionId?: string;
      gameKind: string;
      gameTitle: string;
      action: "start" | "heartbeat" | "pause" | "complete" | "abandon";
      activeSecondsDelta?: number;
    }): Promise<string | null> => {
      if (!sessionProfile || sessionProfile.role !== "guardian") return null;
      try {
        const res = await fetch("/api/guardian/games", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          keepalive: input.action === "pause" || input.action === "abandon",
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { session?: { id: string } };
        return data.session?.id ?? null;
      } catch {
        return null;
      }
    },
    [sessionProfile]
  );

  const submitDailyCheckIn = useCallback(
    (mood: MoodLevel, note?: string) => {
      void mutateWithOfflineQueue("/api/guardian/check-ins", "POST", {
        kind: "mood",
        mood,
        note: note ?? "",
      });
      notify(
        effectiveLang === "bn"
          ? "দৈনিক খোঁজ সংরক্ষিত হয়েছে।"
          : "Daily check-in saved."
      );
    },
    [effectiveLang, mutateWithOfflineQueue, notify]
  );

  const sendQuickImOkay = useCallback(
    async (note?: string) => {
      await mutateWithOfflineQueue("/api/guardian/check-ins", "POST", {
        kind: "im_okay",
        mood: "good",
        note: note ?? "",
      });
      notify(
        effectiveLang === "bn"
          ? "পরিবারকে জানানো হয়েছে: আমি ভালো আছি।"
          : "Shared with family: I'm okay."
      );
    },
    [effectiveLang, mutateWithOfflineQueue, notify]
  );

  const triggerSos = useCallback(
    async (options?: { isTest?: boolean }): Promise<SosIncident | null> => {
      if (!sessionProfile || sessionProfile.role !== "guardian") return null;
      const res = await fetch("/api/sos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: `sos-${sessionProfile.id}-${Math.floor(Date.now() / 5000)}-${options?.isTest ? "t" : "l"}`,
          isTest: Boolean(options?.isTest),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Could not create SOS incident.");
      }
      const data = (await res.json()) as { incident: SosIncident };
      await fetchRolePayload(sessionProfile);
      return data.incident;
    },
    [fetchRolePayload, sessionProfile]
  );

  const cancelSos = useCallback(
    async (incidentId: string) => {
      await mutateWithOfflineQueue(`/api/sos/${incidentId}/cancel`, "POST", {});
    },
    [mutateWithOfflineQueue]
  );

  const resolveSos = useCallback(
    async (incidentId: string) => {
      if (!sessionProfile) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        notify(
          effectiveLang === "bn"
            ? "অফলাইনে জরুরি SOS বন্ধ করা যাবে না। ইন্টারনেট সংযোগ পরীক্ষা করুন।"
            : "Cannot resolve an active SOS while offline. Check your connection."
        );
        return;
      }
      try {
        const res = await fetch(`/api/sos/${incidentId}/resolve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          notify(
            err.error ||
              (effectiveLang === "bn"
                ? "SOS বন্ধ করা যায়নি।"
                : "Could not resolve SOS.")
          );
          return;
        }
        await fetchRolePayload(sessionProfile);
      } catch {
        notify(
          effectiveLang === "bn"
            ? "নেটওয়ার্ক সমস্যা — SOS বন্ধ করা যায়নি।"
            : "Network error — could not resolve SOS."
        );
      }
    },
    [effectiveLang, fetchRolePayload, notify, sessionProfile]
  );

  const acknowledgeSos = useCallback(
    async (incidentId: string) => {
      await mutateWithOfflineQueue(`/api/sos/${incidentId}/acknowledge`, "POST", {
        status: "responding",
      });
    },
    [mutateWithOfflineQueue]
  );

  const pushFamilyAlert = useCallback(
    (alert: Omit<FamilyAlert, "id" | "createdAt" | "acknowledged">) => {
      if (alert.kind === "sos") {
        void triggerSos();
      } else {
        void mutateWithOfflineQueue("/api/guardian/check-ins", "POST", {
          kind: "symptom",
          symptomCode: alert.kind,
          note: `${alert.title}: ${alert.details}`,
          isUrgent: alert.severity === "red",
        });
      }
    },
    [mutateWithOfflineQueue, triggerSos]
  );

  const updateMedicalProfile = useCallback(
    (patch: Partial<MedicalSafetyProfile>) => {
      void mutateWithOfflineQueue("/api/guardian/medical-profile", "PATCH", patch);
      notify("Medical safety profile updated.");
    },
    [mutateWithOfflineQueue, notify]
  );

  const saveEmergencyContact = useCallback(
    (contact: EmergencyContact) => {
      void mutateWithOfflineQueue("/api/guardian/emergency-contacts", "POST", {
        ...contact,
        isPrimary: true,
      });
      notify("Trusted emergency contact saved.");
    },
    [mutateWithOfflineQueue, notify]
  );

  const addSugarReading = useCallback(
    (mmol: number, timing: SugarTiming) => {
      void mutateWithOfflineQueue("/api/guardian/sugar", "POST", { mmol, timing });
      notify(`Saved ${mmol.toFixed(1)} mmol/L.`);
    },
    [mutateWithOfflineQueue, notify]
  );

  const deleteSugarReading = useCallback(
    (id: string) => {
      void mutateWithOfflineQueue(`/api/guardian/sugar?id=${encodeURIComponent(id)}`, "DELETE");
    },
    [mutateWithOfflineQueue]
  );

  const addCall = useCallback(
    (input: Omit<ScheduledCall, "id">) => {
      void mutateWithOfflineQueue("/api/guardian/calls", "POST", {
        contactName: input.contactName,
        relationship: input.relationship,
        callType: input.callType,
        locationOrNote: input.locationOrNote,
        scheduledAtUtc: input.scheduledAt,
      });
    },
    [mutateWithOfflineQueue]
  );

  const deleteCall = useCallback(
    (id: string) => {
      void mutateWithOfflineQueue(`/api/guardian/calls?id=${encodeURIComponent(id)}`, "DELETE");
    },
    [mutateWithOfflineQueue]
  );

  const sendCompanionMessage = useCallback(
    async (
      content: string,
      voiceLanguage: "bn-BD" | "en-US" = "bn-BD"
    ): Promise<{
      reply: string;
      source: "gemini" | "fallback";
      notice?: string;
    } | null> => {
      const clean = content.trim();
      if (!clean) return null;

      const userMsgId = `u-${Date.now()}`;
      const now = new Date().toISOString();
      const historySnapshot = companionMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setCompanionMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", content: clean, createdAt: now },
      ]);
      setCompanionLoading(true);
      try {
        const res = await fetch("/api/companion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: clean,
            history: historySnapshot,
            voiceLanguage,
            userName: sessionProfile?.displayName || "Friend",
          }),
        });
        const data = (await res.json()) as {
          reply?: string;
          source?: "gemini" | "fallback";
          notice?: string;
        };
        const replyText =
          data.reply?.trim() ||
          generateCompanionReply(
            clean,
            voiceLanguage === "bn-BD" ? "bn" : "en"
          );
        const source = data.source ?? "fallback";
        setCompanionSource(source);
        setCompanionNotice(data.notice ?? null);
        setCompanionMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: replyText,
            createdAt: new Date().toISOString(),
          },
        ]);
        return { reply: replyText, source, notice: data.notice };
      } catch {
        const fallback = generateCompanionReply(
          clean,
          voiceLanguage === "bn-BD" ? "bn" : "en"
        );
        setCompanionSource("fallback");
        setCompanionMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: fallback,
            createdAt: new Date().toISOString(),
          },
        ]);
        return { reply: fallback, source: "fallback" };
      } finally {
        setCompanionLoading(false);
      }
    },
    [companionMessages, sessionProfile]
  );

  const clearCompanionChat = useCallback(() => {
    setCompanionNotice(null);
    setCompanionMessages([
      {
        id: `comp-reset-${Date.now()}`,
        role: "assistant",
        content:
          effectiveLang === "bn"
            ? "নমস্কার! আমি সঙ্গী। আজ আপনার দিন কেমন কাটছে?"
            : "Hello! I am Shongi. How is your day going?",
        createdAt: new Date().toISOString(),
      },
    ]);
  }, [effectiveLang]);

  const importLegacyCandidate = useCallback(async () => {
    if (!legacyCandidate || !sessionProfile) return;
    await fetch("/api/guardian/import-legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(legacyCandidate),
    });
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    setLegacyCandidate(null);
    await fetchRolePayload(sessionProfile);
    notify("Imported your saved local items.");
  }, [fetchRolePayload, legacyCandidate, notify, sessionProfile]);

  const dismissLegacyCandidate = useCallback(() => {
    setLegacyCandidate(null);
  }, []);

  // Derive legacy ShongiStoreState adapter purely from server data when signed in (never mock data!)
  const adaptedState = useMemo<ShongiStoreState>(() => {
    if (!sessionProfile) {
      const base = emptyGuardianState({
        id: "anonymous",
        role: "guardian",
        relationshipLabel: "",
        displayName: "Friend",
        fullName: "Friend",
        email: "",
        emailVerified: false,
        phone: "",
        phoneVerified: false,
        language: localLanguage,
        timezone: "Asia/Dhaka",
        onboardingCompleted: false,
        avatarColor: "#FFF1E6",
        createdAt: "",
      });
      base.profile.isSignedIn = false;
      base.a11y = a11y;
      base.companionMessages = companionMessages;
      base.favoriteRecipeIds = favoriteRecipeIds;
      return base;
    }

    const base = emptyGuardianState(sessionProfile);
    base.a11y = a11y;
    base.companionMessages = companionMessages;
    base.favoriteRecipeIds = favoriteRecipeIds;

    if (guardianData) {
      const scheduleMap = new Map(
        guardianData.schedules.map((s) => [s.id, s])
      );
      base.medications = guardianData.doses.map((d) => {
        const sched = d.scheduleId ? scheduleMap.get(d.scheduleId) : undefined;
        return {
          id: d.id,
          label: d.labelSnapshot,
          genericName: d.genericNameSnapshot,
          dosage: d.dosageSnapshot,
          instructions: d.instructionsSnapshot,
          reminderTime: d.scheduledTime,
          taken: d.status === "taken",
          confirmedAt: d.confirmedAtUtc ?? undefined,
          snoozedUntil: d.snoozedUntilUtc ?? undefined,
          stripImage: d.stripImageSnapshot || "/images/med-strip-bp.jpg",
          childVoiceScriptBn: sched?.childVoiceScriptBn,
          recordedAudioUrl: sched?.recordedAudioUrl ?? undefined,
        };
      });

      base.foodDiary = guardianData.meals.map((m) => ({
        id: m.id,
        meal: (m.mealSlot.charAt(0).toUpperCase() + m.mealSlot.slice(1)) as FoodDiaryEntry["meal"],
        food: m.foodNote || `${m.adequacy} meal`,
        portion: m.adequacy,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        timeLabel: new Intl.DateTimeFormat("en-US", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: sessionProfile.timezone,
        }).format(new Date(m.loggedAtUtc)),
        image: m.photoUrl ?? undefined,
        loggedAt: m.loggedAtUtc,
      }));

      base.vitals = {
        steps: localVitals.steps,
        stepsGoal: 6000,
        heartRate: guardianData.latestHeartRate?.bpm ?? 0,
        sleepHours: 0,
        sleepMinutes: 0,
        waterCups: localVitals.waterCups,
        waterGoal: 8,
        dailyCheckInDone: guardianData.checkIns.length > 0,
        dailyMood: (guardianData.checkIns[0]?.mood as MoodLevel | undefined) ?? undefined,
        dailyNote: guardianData.checkIns[0]?.note,
      };

      base.emergencyContact = guardianData.emergencyContacts[0]
        ? {
            name: guardianData.emergencyContacts[0].name,
            relationship: guardianData.emergencyContacts[0].relationship,
            phone: guardianData.emergencyContacts[0].phone,
          }
        : { name: "", relationship: "", phone: "" };

      base.medicalProfile = guardianData.medicalProfile;
      base.sugarReadings = guardianData.sugarReadings.map((s) => ({
        id: s.id,
        mmol: s.mmol,
        timing: s.timing,
        timeLabel: new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: sessionProfile.timezone,
        }).format(new Date(s.recordedAtUtc)),
        recordedAt: s.recordedAtUtc,
      }));

      base.calls = guardianData.scheduledCalls.map((c) => ({
        id: c.id,
        contactName: c.contactName,
        relationship: c.relationship,
        callType: c.callType,
        locationOrNote: c.locationOrNote,
        scheduledAt: c.scheduledAtUtc,
      }));

      base.contacts = guardianData.grants
        .filter((g) => g.status === "approved")
        .map((g) => ({
          id: g.caregiverId,
          name: g.caregiverName || "Family",
          relationship: g.caregiverRelationship || "Caregiver",
          phone: "",
          avatarColor: "#FFF1E6",
          initials: (g.caregiverName || "FM").slice(0, 2).toUpperCase(),
          isTrustedEmergency: g.shareEmergency,
        }));

      base.bazarCart = guardianData.bazarItems.map((b) => ({
        id: b.id,
        name: b.name,
        quantityLabel: b.quantityLabel,
        category: b.category as BazarCartItem["category"],
        priceBdt: 0,
        guardWarning: (b.guardWarning ?? undefined) as unknown as BazarCartItem["guardWarning"],
      }));
    }

    return base;
  }, [
    a11y,
    companionMessages,
    favoriteRecipeIds,
    guardianData,
    localLanguage,
    localVitals.steps,
    localVitals.waterCups,
    sessionProfile,
  ]);

  const saveBazarToServer = useCallback(
    (nextItems: BazarCartItem[]) => {
      void mutateWithOfflineQueue("/api/guardian/bazar", "PUT", {
        items: nextItems.map((i) => ({
          id: i.id,
          name: i.name,
          quantityLabel: i.quantityLabel,
          category: i.category,
          guardWarning: i.guardWarning ?? null,
        })),
      });
    },
    [mutateWithOfflineQueue]
  );

  const value = useMemo<ShongiContextValue>(
    () => ({
      authLoading,
      sessionProfile,
      guardianData,
      caregiverData,
      syncStatus,
      lastSyncedAt,
      pendingWrites,
      realtimeConnected: Boolean(sessionProfile) && realtimeConnected,
      legacyCandidate,
      dismissLegacyCandidate,
      importLegacyCandidate,
      refreshSessionAndData,
      seedInitialSession,
      signOutReal,
      state: adaptedState,
      hydrated,
      toast,
      notify,
      setLanguage,
      updateA11y,
      completeWelcome: () => {},
      signInDemo: () => {},
      signOutDemo: () => {
        void signOutReal();
      },
      submitDailyCheckIn,
      sendQuickImOkay,
      incrementWater: () =>
        setLocalVitals((v) => ({ ...v, waterCups: Math.min(12, v.waterCups + 1) })),
      addSteps: (amount: number) =>
        setLocalVitals((v) => ({ ...v, steps: v.steps + amount })),
      toggleMedicationTaken,
      performDoseAction,
      snoozeMedication,
      saveMedVoiceClip,
      addMedication,
      deleteMedication,
      toggleAdherenceDay: () => {},
      logMeal,
      addFoodEntry,
      updateFoodEntry,
      deleteFoodEntry,
      toggleFavoriteRecipe: (recipeId: string) =>
        setFavoriteRecipeIds((prev) =>
          prev.includes(recipeId)
            ? prev.filter((id) => id !== recipeId)
            : [...prev, recipeId]
        ),
      sendGameEvent,
      triggerSos,
      cancelSos,
      resolveSos,
      acknowledgeSos,
      pushFamilyAlert,
      acknowledgeFamilyAlert: () => {},
      updateMedicalProfile,
      addBazarItems: (items: BazarCartItem[]) =>
        saveBazarToServer([...items, ...adaptedState.bazarCart]),
      removeBazarItem: (id: string) =>
        saveBazarToServer(adaptedState.bazarCart.filter((i) => i.id !== id)),
      swapBazarItemToHealthy: (id: string) =>
        saveBazarToServer(
          adaptedState.bazarCart.map((item) =>
            item.id === id && item.guardWarning
              ? {
                  ...item,
                  swappedFrom: item.name,
                  name: item.guardWarning.swapLabel,
                  guardWarning: undefined,
                }
              : item
          )
        ),
      clearBazarCart: () => saveBazarToServer([]),
      toggleMonthlyEssential: () => {},
      addMonthlyBundleToCart: () => {},
      submitFamilyBazarOrder: () => null,
      payFamilyBazarOrder: () => {},
      advanceBazarOrderStatus: () => {},
      addSugarReading,
      deleteSugarReading,
      addContact: (input) => saveEmergencyContact(input),
      addCall,
      deleteCall,
      sendFamilyReply: () => {},
      markMessageRead: () => {},
      toggleCommunityJoin: () => {},
      sendCompanionMessage,
      companionLoading,
      companionNotice,
      companionSource,
      clearCompanionChat,
      saveEmergencyContact,
      resetDemoData: () => {},
    }),
    [
      acknowledgeSos,
      adaptedState,
      addCall,
      addFoodEntry,
      addMedication,
      addSugarReading,
      authLoading,
      cancelSos,
      caregiverData,
      clearCompanionChat,
      companionLoading,
      companionNotice,
      companionSource,
      deleteCall,
      deleteFoodEntry,
      deleteMedication,
      deleteSugarReading,
      dismissLegacyCandidate,
      guardianData,
      hydrated,
      importLegacyCandidate,
      lastSyncedAt,
      legacyCandidate,
      logMeal,
      notify,
      pendingWrites,
      performDoseAction,
      pushFamilyAlert,
      realtimeConnected,
      refreshSessionAndData,
      seedInitialSession,
      resolveSos,
      saveBazarToServer,
      saveEmergencyContact,
      saveMedVoiceClip,
      sendCompanionMessage,
      sendGameEvent,
      sendQuickImOkay,
      sessionProfile,
      setLanguage,
      signOutReal,
      snoozeMedication,
      submitDailyCheckIn,
      syncStatus,
      toast,
      toggleMedicationTaken,
      triggerSos,
      updateA11y,
      updateFoodEntry,
      updateMedicalProfile,
    ]
  );

  return (
    <ShongiContext.Provider value={value}>{children}</ShongiContext.Provider>
  );
}

export function useShongi() {
  const ctx = useContext(ShongiContext);
  if (!ctx) throw new Error("useShongi must be used inside ShongiProvider");
  return ctx;
}
