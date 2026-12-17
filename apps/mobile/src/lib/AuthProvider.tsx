import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import NetInfo from "@react-native-community/netinfo";
import type {
  AuthProfile,
  CaregiverOverviewPayload,
  GuardianTodayPayload,
  MobileSessionPayload,
  UserRole,
} from "@shongi/shared";
import {
  clearSecureSession,
  getOrCreateInstallationId,
  readSecureSession,
  writeSecureSession,
  type StoredMobileSession,
} from "./secure-session";
import {
  listOfflineQueue,
  readAccountCache,
  recordOfflineQueueAttempt,
  removeOfflineQueueItem,
  wipeAccountLocalState,
  writeAccountCache,
} from "./encrypted-offline-store";
import {
  onSessionInvalidated,
  setInMemorySession,
  shongiApi,
  ShongiApiError,
} from "./api-client";
import { loadServerUrlOverride } from "./config";
import {
  mobileRealtime,
  type RealtimeTransportState,
} from "./realtime-mobile";
import {
  cancelAllLocalMedicineReminders,
  reconcileLocalMedicineReminders,
  registerDeviceForPushNotifications,
} from "./notifications-service";
import { useA11yTheme } from "@/theme/A11yThemeProvider";

export interface AuthContextValue {
  bootstrapping: boolean;
  profile: AuthProfile | null;
  guardianData: GuardianTodayPayload | null;
  caregiverData: CaregiverOverviewPayload | null;
  isOnline: boolean;
  realtimeState: RealtimeTransportState;
  lastSyncedAt: string | null;
  pendingOfflineCount: number;
  pendingInviteCode: string | null;
  setPendingInviteCode: (code: string | null) => void;
  signIn: (email: string, password: string) => Promise<AuthProfile>;
  signUp: (input: {
    email: string;
    password: string;
    role: UserRole;
    fullName: string;
    displayName: string;
    relationshipLabel: string;
    language: "en" | "bn";
    timezone: string;
    phone?: string;
  }) => Promise<{ profile: AuthProfile; verificationCode?: string }>;
  signOut: () => Promise<void>;
  refreshData: (options?: {
    parentId?: string;
    silent?: boolean;
  }) => Promise<void>;
  updateLocalProfile: (profile: AuthProfile) => void;
  setGuardianData: React.Dispatch<
    React.SetStateAction<GuardianTodayPayload | null>
  >;
  setCaregiverData: React.Dispatch<
    React.SetStateAction<CaregiverOverviewPayload | null>
  >;
  flushOfflineQueue: () => Promise<{ flushed: number; failed: number }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setLanguage } = useA11yTheme();
  const [bootstrapping, setBootstrapping] = useState(true);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [guardianData, setGuardianData] =
    useState<GuardianTodayPayload | null>(null);
  const [caregiverData, setCaregiverData] =
    useState<CaregiverOverviewPayload | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [realtimeState, setRealtimeState] =
    useState<RealtimeTransportState>("disconnected");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(
    null
  );

  const profileRef = useRef<AuthProfile | null>(null);
  profileRef.current = profile;
  const activeParentFilterRef = useRef<string | undefined>(undefined);
  const flushingRef = useRef(false);

  const updatePendingCount = useCallback(async (userId: string) => {
    const items = await listOfflineQueue(userId);
    setPendingOfflineCount(items.length);
  }, []);

  const fetchFreshPayload = useCallback(
    async (
      currentProfile: AuthProfile,
      parentId?: string
    ): Promise<void> => {
      if (parentId !== undefined) {
        activeParentFilterRef.current = parentId || undefined;
      }
      if (currentProfile.role === "guardian") {
        const fresh = await shongiApi<GuardianTodayPayload>("/api/guardian/today");
        setProfile(fresh.profile);
        setGuardianData(fresh);
        setCaregiverData(null);
        setIsOnline(true);
        setLastSyncedAt(new Date().toISOString());
        await writeAccountCache(currentProfile.id, "guardian_today", fresh);
        reconcileLocalMedicineReminders(
          fresh.doses ?? [],
          fresh.profile.language
        ).catch(() => undefined);
      } else {
        const qs = activeParentFilterRef.current
          ? `?parent=${encodeURIComponent(activeParentFilterRef.current)}`
          : "";
        const fresh = await shongiApi<CaregiverOverviewPayload>(
          `/api/caregiver/overview${qs}`
        );
        setProfile(fresh.profile);
        setCaregiverData(fresh);
        setGuardianData(null);
        setLastSyncedAt(fresh.serverTimestampUtc || new Date().toISOString());
        await writeAccountCache(
          currentProfile.id,
          `caregiver_overview:${activeParentFilterRef.current || "all"}`,
          fresh
        );
      }
    },
    []
  );

  const flushOfflineQueue = useCallback(async (): Promise<{
    flushed: number;
    failed: number;
  }> => {
    const user = profileRef.current;
    if (!user || flushingRef.current) return { flushed: 0, failed: 0 };
    flushingRef.current = true;
    let flushed = 0;
    let failed = 0;
    try {
      const items = await listOfflineQueue(user.id);
      for (const item of items) {
        try {
          await shongiApi(item.endpoint, {
            method: item.method,
            body: item.body,
            retries: 0,
          });
          await removeOfflineQueueItem(item.id);
          flushed += 1;
        } catch (err) {
          failed += 1;
          const msg = err instanceof Error ? err.message : "Sync failed";
          // Drop permanently invalid 4xx mutations (except 401/408/429) so queue never jams
          if (
            err instanceof ShongiApiError &&
            err.status >= 400 &&
            err.status < 500 &&
            err.status !== 401 &&
            err.status !== 408 &&
            err.status !== 429
          ) {
            await removeOfflineQueueItem(item.id);
          } else {
            await recordOfflineQueueAttempt(item.id, item.attempts + 1, msg);
          }
        }
      }
      await updatePendingCount(user.id);
      if (flushed > 0) {
        await fetchFreshPayload(user).catch(() => undefined);
      }
    } finally {
      flushingRef.current = false;
    }
    return { flushed, failed };
  }, [fetchFreshPayload, updatePendingCount]);

  const refreshData = useCallback(
    async (options?: { parentId?: string; silent?: boolean }) => {
      const current = profileRef.current;
      if (!current) return;
      try {
        await fetchFreshPayload(current, options?.parentId);
        await updatePendingCount(current.id);
      } catch (err) {
        if (!options?.silent) {
          throw err;
        }
      }
    },
    [fetchFreshPayload, updatePendingCount]
  );

  const clearLocalSessionState = useCallback(async () => {
    const prevUserId = profileRef.current?.id;
    mobileRealtime.stop();
    await cancelAllLocalMedicineReminders().catch(() => undefined);
    setInMemorySession(null);
    await clearSecureSession();
    if (prevUserId) {
      await wipeAccountLocalState(prevUserId);
    }
    setProfile(null);
    setGuardianData(null);
    setCaregiverData(null);
    setLastSyncedAt(null);
    setPendingOfflineCount(0);
    activeParentFilterRef.current = undefined;
  }, []);

  // Bootstrap saved session + encrypted cache + live server validation
  useEffect(() => {
    let active = true;

    (async () => {
      await loadServerUrlOverride();
      const net = await NetInfo.fetch().catch(() => ({
        isConnected: true,
        isInternetReachable: true,
      }));
      if (active) {
        setIsOnline(
          Boolean(net.isConnected && net.isInternetReachable !== false)
        );
      }

      const stored = await readSecureSession();
      if (!stored) {
        if (active) setBootstrapping(false);
        return;
      }
      setInMemorySession(stored);

      // Hydrate account-scoped encrypted cache first for instant warm UI
      if (stored.role === "guardian") {
        const cached = await readAccountCache<GuardianTodayPayload>(
          stored.userId,
          "guardian_today"
        );
        if (active && cached) {
          setProfile(cached.data.profile);
          setGuardianData(cached.data);
          setLanguage(cached.data.profile.language);
          setLastSyncedAt(cached.updatedAt);
        }
      } else {
        const cached = await readAccountCache<CaregiverOverviewPayload>(
          stored.userId,
          "caregiver_overview:all"
        );
        if (active && cached) {
          setProfile(cached.data.profile);
          setCaregiverData(cached.data);
          setLanguage(cached.data.profile.language);
          setLastSyncedAt(cached.updatedAt);
        }
      }
      await updatePendingCount(stored.userId);

      // Validate live session & pull fresh data from server
      try {
        const me = await shongiApi<{
          profile: AuthProfile | null;
          guardianData?: GuardianTodayPayload | null;
          caregiverData?: CaregiverOverviewPayload | null;
        }>("/api/auth/me?include=initial");

        if (!active) return;

        if (!me.profile) {
          await clearLocalSessionState();
        } else {
          setProfile(me.profile);
          setLanguage(me.profile.language);
          if (me.guardianData) {
            setGuardianData(me.guardianData);
            setLastSyncedAt(new Date().toISOString());
            await writeAccountCache(
              me.profile.id,
              "guardian_today",
              me.guardianData
            );
          } else if (me.caregiverData) {
            setCaregiverData(me.caregiverData);
            setLastSyncedAt(
              me.caregiverData.serverTimestampUtc || new Date().toISOString()
            );
            await writeAccountCache(
              me.profile.id,
              "caregiver_overview:all",
              me.caregiverData
            );
          }
          mobileRealtime.start();
        }
      } catch (err) {
        if (
          err instanceof ShongiApiError &&
          (err.status === 401 || err.status === 403)
        ) {
          await clearLocalSessionState();
        }
        // Offline / transient network errors keep cached session safely intact
      } finally {
        if (active) setBootstrapping(false);
      }
    })();

    const unsubInvalid = onSessionInvalidated(() => {
      clearLocalSessionState().catch(() => undefined);
    });

    const unsubNet = NetInfo.addEventListener((net) => {
      const online = Boolean(
        net.isConnected && net.isInternetReachable !== false
      );
      setIsOnline(online);
      if (online && profileRef.current) {
        flushOfflineQueue().catch(() => undefined);
      }
    });

    const unsubRtState = mobileRealtime.onStateChange(setRealtimeState);
    const unsubRtMsg = mobileRealtime.subscribe(() => {
      if (profileRef.current) {
        fetchFreshPayload(profileRef.current).catch(() => undefined);
      }
    });
    const unsubCatchUp = mobileRealtime.onCatchUp(() => {
      if (profileRef.current) {
        flushOfflineQueue()
          .then(() => {
            if (profileRef.current) {
              return fetchFreshPayload(profileRef.current);
            }
          })
          .catch(() => undefined);
      }
    });

    return () => {
      active = false;
      unsubInvalid();
      unsubNet();
      unsubRtState();
      unsubRtMsg();
      unsubCatchUp();
    };
  }, [
    clearLocalSessionState,
    fetchFreshPayload,
    flushOfflineQueue,
    setLanguage,
    updatePendingCount,
  ]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthProfile> => {
      // Clear any previous account's in-memory + cached data before switching
      if (profileRef.current) {
        await clearLocalSessionState();
      }
      const res = await shongiApi<{
        profile: AuthProfile;
        mobileSession?: MobileSessionPayload;
      }>("/api/auth/login", {
        method: "POST",
        skipAuth: true,
        timeoutMs: 25000,
        body: {
          email: email.trim().toLowerCase(),
          password,
          client: "mobile",
        },
      });
      if (!res.profile || !res.mobileSession?.accessToken) {
        throw new Error(
          "Server did not issue a mobile session token. Check backend version."
        );
      }
      const stored: StoredMobileSession = {
        ...res.mobileSession,
        userId: res.profile.id,
        role: res.profile.role,
        email: res.profile.email,
      };
      setInMemorySession(stored);
      await writeSecureSession(stored);
      setProfile(res.profile);
      setLanguage(res.profile.language);
      await fetchFreshPayload(res.profile).catch(() => undefined);
      await updatePendingCount(res.profile.id);
      mobileRealtime.start();
      registerDeviceForPushNotifications().catch(() => undefined);
      return res.profile;
    },
    [clearLocalSessionState, fetchFreshPayload, setLanguage, updatePendingCount]
  );

  const signUp = useCallback(
    async (input: {
      email: string;
      password: string;
      role: UserRole;
      fullName: string;
      displayName: string;
      relationshipLabel: string;
      language: "en" | "bn";
      timezone: string;
      phone?: string;
    }) => {
      if (profileRef.current) {
        await clearLocalSessionState();
      }
      const res = await shongiApi<{
        profile: AuthProfile;
        localVerificationCode?: string;
        verificationCode?: string;
        mobileSession?: MobileSessionPayload;
      }>("/api/auth/signup", {
        method: "POST",
        skipAuth: true,
        timeoutMs: 25000,
        body: {
          ...input,
          email: input.email.trim().toLowerCase(),
          client: "mobile",
        },
      });
      if (!res.profile || !res.mobileSession?.accessToken) {
        throw new Error("Could not establish mobile session after signup.");
      }
      const stored: StoredMobileSession = {
        ...res.mobileSession,
        userId: res.profile.id,
        role: res.profile.role,
        email: res.profile.email,
      };
      setInMemorySession(stored);
      await writeSecureSession(stored);
      setProfile(res.profile);
      setLanguage(res.profile.language);
      await fetchFreshPayload(res.profile).catch(() => undefined);
      mobileRealtime.start();
      return {
        profile: res.profile,
        verificationCode: res.localVerificationCode || res.verificationCode,
      };
    },
    [clearLocalSessionState, fetchFreshPayload, setLanguage]
  );

  const signOut = useCallback(async () => {
    const installationId = await getOrCreateInstallationId().catch(
      () => undefined
    );
    try {
      await shongiApi("/api/auth/logout", {
        method: "POST",
        body: { installationId },
        timeoutMs: 6000,
      });
    } catch {
      // Proceed with guaranteed local wipe even if network is offline
    }
    await clearLocalSessionState();
  }, [clearLocalSessionState]);

  const updateLocalProfile = useCallback(
    (next: AuthProfile) => {
      setProfile(next);
      setLanguage(next.language);
    },
    [setLanguage]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      bootstrapping,
      profile,
      guardianData,
      caregiverData,
      isOnline,
      realtimeState,
      lastSyncedAt,
      pendingOfflineCount,
      pendingInviteCode,
      setPendingInviteCode,
      signIn,
      signUp,
      signOut,
      refreshData,
      updateLocalProfile,
      setGuardianData,
      setCaregiverData,
      flushOfflineQueue,
    }),
    [
      bootstrapping,
      profile,
      guardianData,
      caregiverData,
      isOnline,
      realtimeState,
      lastSyncedAt,
      pendingOfflineCount,
      pendingInviteCode,
      signIn,
      signUp,
      signOut,
      refreshData,
      updateLocalProfile,
      flushOfflineQueue,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
