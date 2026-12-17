import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RefreshControl,
  Share,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import {
  formatMinorAmount,
  getLocalDateInTimezone,
  type LudoMode,
  type LudoRoomRecord,
} from "@shongi/shared";
import { useAuth } from "@/lib/AuthProvider";
import {
  getActiveSession,
  shongiApi,
  ShongiApiError,
} from "@/lib/api-client";
import { getApiBaseUrl } from "@/lib/config";
import {
  enqueueOfflineAction,
  getPrivateAccountFileDir,
} from "@/lib/encrypted-offline-store";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  ShongiBadge,
  ShongiButton,
  ShongiCard,
  ShongiHeader,
  ShongiText,
  SlidingSegmentTrack,
} from "@/components/ShongiUI";
import { VoiceRecorderCard } from "@/components/VoiceRecorderCard";
import {
  KeyboardAwareScrollView,
  useTabBarScrollPadding,
} from "@/components/KeyboardAware";
import {
  AddaMemoriesPanel,
  type AddaFamilyMember,
  type AddaMemoryAlbum,
  type AddaMemoryPhoto,
} from "@/components/adda/AddaMemoriesPanel";
import {
  AddaLettersPanel,
  type AddaFamilyLetter,
} from "@/components/adda/AddaLettersPanel";
import { NativeFamilyLudoModal } from "@/components/adda/NativeFamilyLudoModal";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

type FamilyTab =
  | "tasks"
  | "warmth"
  | "letters"
  | "ludo"
  | "celebrations"
  | "expenses"
  | "invites";

interface CareTask {
  id: string;
  title: string;
  status: string;
  ownerName?: string | null;
  category?: string;
}

interface CelebrationItem {
  id: string;
  title: string;
  kind: string;
  localDate: string;
  status: string;
  messageText?: string;
}

interface ExpenseItem {
  id: string;
  title: string;
  category: string;
  currency: string;
  amountMinor: number;
  expenseDate: string;
}

export default function CaregiverFamilyScreen() {
  const { profile, caregiverData, isOnline, refreshData } = useAuth();
  const { palette, isBengali } = useA11yTheme();
  const tabBottomPad = useTabBarScrollPadding();
  const parents = useMemo(
    () => caregiverData?.parents ?? [],
    [caregiverData?.parents]
  );

  const [selectedParentId, setSelectedParentId] = useState(
    parents[0]?.guardian.id || ""
  );
  const [tab, setTab] = useState<FamilyTab>("tasks");
  const [refreshing, setRefreshing] = useState(false);

  const [tasks, setTasks] = useState<CareTask[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [celebrations, setCelebrations] = useState<CelebrationItem[]>([]);
  const [celTitle, setCelTitle] = useState("");
  const [celMsg, setCelMsg] = useState("");
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expCurrency, setExpCurrency] = useState<"BDT" | "GBP" | "USD">("BDT");
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Two-way Family Letters, Memories & Live Family Ludo from /api/adda/hub
  const [addaPoolId, setAddaPoolId] = useState<string | null>(null);
  const [addaAlbums, setAddaAlbums] = useState<AddaMemoryAlbum[]>([]);
  const [addaPhotos, setAddaPhotos] = useState<AddaMemoryPhoto[]>([]);
  const [addaLetters, setAddaLetters] = useState<AddaFamilyLetter[]>([]);
  const [addaFamilyMembers, setAddaFamilyMembers] = useState<AddaFamilyMember[]>([]);
  const [addaLudoRooms, setAddaLudoRooms] = useState<LudoRoomRecord[]>([]);
  const [openLudoRoom, setOpenLudoRoom] = useState<LudoRoomRecord | null>(null);
  const [ludoModalOpen, setLudoModalOpen] = useState(false);
  const [ludoJoinCode, setLudoJoinCode] = useState("");

  const loadAddaHub = useCallback(async () => {
    try {
      const hub = await shongiApi<{
        poolId?: string | null;
        albums?: AddaMemoryAlbum[];
        photos?: AddaMemoryPhoto[];
        letters?: AddaFamilyLetter[];
        familyMembers?: AddaFamilyMember[];
        activeLudoRooms?: LudoRoomRecord[];
      }>("/api/adda/hub");
      if (!hub) return;
      setAddaPoolId(hub.poolId ?? null);
      setAddaAlbums(hub.albums ?? []);
      setAddaPhotos(hub.photos ?? []);
      setAddaLetters(hub.letters ?? []);
      setAddaFamilyMembers(hub.familyMembers ?? []);
      setAddaLudoRooms(hub.activeLudoRooms ?? []);
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    void loadAddaHub();
  }, [loadAddaHub]);

  useEffect(() => {
    if (!selectedParentId && parents[0]?.guardian.id) {
      setSelectedParentId(parents[0].guardian.id);
    }
  }, [parents, selectedParentId]);

  const loadSectionData = useCallback(async (guardianId: string) => {
    if (!guardianId) return;
    const [tRes, cRes, eRes] = await Promise.allSettled([
      shongiApi<{ tasks: CareTask[] }>(
        `/api/caregiver/tasks?parent=${encodeURIComponent(guardianId)}`
      ),
      shongiApi<{ celebrations: CelebrationItem[] }>(
        `/api/caregiver/celebrations?parent=${encodeURIComponent(guardianId)}`
      ),
      shongiApi<{ expenses: ExpenseItem[] }>(
        `/api/caregiver/expenses?parent=${encodeURIComponent(guardianId)}`
      ),
    ]);
    if (tRes.status === "fulfilled") setTasks(tRes.value.tasks ?? []);
    if (cRes.status === "fulfilled")
      setCelebrations(cRes.value.celebrations ?? []);
    if (eRes.status === "fulfilled") setExpenses(eRes.value.expenses ?? []);
  }, []);

  useEffect(() => {
    if (selectedParentId) {
      loadSectionData(selectedParentId);
    }
  }, [loadSectionData, selectedParentId]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData({ silent: true });
      if (selectedParentId) await loadSectionData(selectedParentId);
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateTask = async () => {
    if (!selectedParentId || !taskTitle.trim()) return;
    setBusy(true);
    setErrorMsg("");
    try {
      await shongiApi("/api/caregiver/tasks", {
        method: "POST",
        body: {
          guardianId: selectedParentId,
          title: taskTitle.trim(),
          category: "general",
        },
      });
      setTaskTitle("");
      await loadSectionData(selectedParentId);
      setFeedback(isBengali ? "নতুন কাজ যুক্ত হয়েছে।" : "Family task added.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add task.");
    } finally {
      setBusy(false);
    }
  };

  const handleTaskAction = async (
    taskId: string,
    action: "accept" | "complete"
  ) => {
    setBusy(true);
    try {
      await shongiApi(`/api/caregiver/tasks/${taskId}`, {
        method: "PATCH",
        body: { action },
      });
      await loadSectionData(selectedParentId);
    } finally {
      setBusy(false);
    }
  };

  const handleThinkingOfYou = async () => {
    if (!selectedParentId || !profile) return;
    setBusy(true);
    setErrorMsg("");
    const body = {
      guardianId: selectedParentId,
      presetKey: "thinking_of_you",
      messageText: isBengali
        ? "আপনার কথা খুব মনে পড়ছে!"
        : "Thinking of you with love today!",
    };
    try {
      await shongiApi("/api/caregiver/thinking-of-you", {
        method: "POST",
        body,
      });
      setFeedback(
        isBengali
          ? "ভালোবাসার বার্তা পাঠানো হয়েছে।"
          : "Thinking-of-you note sent!"
      );
    } catch (err) {
      if (!isOnline || (err instanceof ShongiApiError && err.isNetworkError)) {
        await enqueueOfflineAction({
          accountId: profile.id,
          kind: "thinking_of_you",
          endpoint: "/api/caregiver/thinking-of-you",
          body,
          idempotencyKey: Crypto.randomUUID(),
        });
        setFeedback(
          isBengali
            ? "অফলাইনে সংরক্ষিত — সংযোগ এলেই পৌঁছে যাবে।"
            : "Queued offline — will deliver automatically once connected."
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to send.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddCelebration = async () => {
    if (!selectedParentId || !celTitle.trim()) return;
    setBusy(true);
    try {
      const today = getLocalDateInTimezone(
        new Date(),
        profile?.timezone || "Asia/Dhaka"
      );
      await shongiApi("/api/caregiver/celebrations", {
        method: "POST",
        body: {
          guardianId: selectedParentId,
          kind: "scheduled_greeting",
          title: celTitle.trim(),
          localDate: today,
          messageText: celMsg.trim() || celTitle.trim(),
        },
      });
      setCelTitle("");
      setCelMsg("");
      await loadSectionData(selectedParentId);
      setFeedback(isBengali ? "শুভেচ্ছা নির্ধারিত হয়েছে।" : "Celebration scheduled.");
    } finally {
      setBusy(false);
    }
  };

  const handleCelebrationAction = async (
    id: string,
    action: "dispatch_now" | "cancel"
  ) => {
    setBusy(true);
    try {
      await shongiApi("/api/caregiver/celebrations", {
        method: "PATCH",
        body: { celebrationId: id, action },
      });
      await loadSectionData(selectedParentId);
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpense = async () => {
    if (!selectedParentId || !expTitle.trim()) return;
    const major = Number.parseFloat(expAmount.trim());
    if (!Number.isFinite(major) || major < 0) return;
    setBusy(true);
    try {
      const today = getLocalDateInTimezone(
        new Date(),
        profile?.timezone || "Asia/Dhaka"
      );
      await shongiApi("/api/caregiver/expenses", {
        method: "POST",
        body: {
          guardianId: selectedParentId,
          title: expTitle.trim(),
          category: "medicine",
          expenseDate: today,
          currency: expCurrency,
          amountMinor: Math.round(major * 100),
        },
      });
      setExpTitle("");
      setExpAmount("");
      await loadSectionData(selectedParentId);
      setFeedback(
        isBengali ? "খরচ নিরাপদে নথিভুক্ত হয়েছে।" : "Expense recorded privately."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    if (!selectedParentId || !profile) return;
    setBusy(true);
    try {
      const session = await getActiveSession();
      const dir = getPrivateAccountFileDir(profile.id);
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const csvPath = `${dir}shongi-expenses-${selectedParentId}.csv`;
      await FileSystem.downloadAsync(
        `${getApiBaseUrl()}/api/caregiver/expenses/csv?parent=${encodeURIComponent(selectedParentId)}`,
        csvPath,
        {
          headers: session?.accessToken
            ? { Authorization: `Bearer ${session.accessToken}` }
            : undefined,
        }
      );
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(csvPath, {
          mimeType: "text/csv",
          dialogTitle: "Shongi Family Expense Ledger",
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvite = async (intendedRole: "guardian" | "caregiver") => {
    setBusy(true);
    try {
      const res = await shongiApi<{ rawCode: string; inviteUrl: string }>(
        "/api/invites",
        {
          method: "POST",
          body: {
            intendedRole,
            isBound: false,
            poolNameIfCreating: `${profile?.displayName || "Shongi"} Family`,
          },
        }
      );
      setInviteCode(res.rawCode);
      await Share.share({
        message: `Join our Shongi Family Pool: ${res.inviteUrl} (Code: ${res.rawCode})`,
      }).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShongiHeader
        subtitle={isBengali ? "পরিবার সমন্বয়" : "Family Coordination"}
      />

      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        baseBottomPadding={tabBottomPad}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={palette.orange}
          />
        }
      >
        <ShongiText size={26} weight="800">
          {isBengali ? "পরিবার ও সমন্বয়" : "Family & Coordination"}
        </ShongiText>

        {parents.length > 0 ? (
          <SlidingSegmentTrack
            items={parents.map((p) => ({
              key: p.guardian.id,
              label: p.guardian.displayName,
            }))}
            selectedKey={selectedParentId}
            onSelect={setSelectedParentId}
          />
        ) : null}

        <SlidingSegmentTrack
          items={[
            { key: "tasks" as FamilyTab, label: isBengali ? "কাজ" : "Tasks" },
            { key: "warmth" as FamilyTab, label: isBengali ? "ভালোবাসা" : "Warmth" },
            { key: "letters" as FamilyTab, label: isBengali ? "চিঠি ও ছবি" : "Letters & Photos" },
            { key: "ludo" as FamilyTab, label: isBengali ? "লুডু" : "Ludo" },
            { key: "celebrations" as FamilyTab, label: isBengali ? "উৎসব" : "Celebrations" },
            { key: "expenses" as FamilyTab, label: isBengali ? "খরচ" : "Expenses" },
            { key: "invites" as FamilyTab, label: isBengali ? "আমন্ত্রণ" : "Invites" },
          ]}
          selectedKey={tab}
          onSelect={setTab}
        />

        {feedback ? (
          <ShongiCard tone="confirmed">
            <ShongiText size={14} weight="700" color={palette.confirmedGreen}>
              {feedback}
            </ShongiText>
          </ShongiCard>
        ) : null}
        {errorMsg ? (
          <ShongiCard tone="danger">
            <ShongiText size={14} weight="700" color={palette.sosRed}>
              {errorMsg}
            </ShongiText>
          </ShongiCard>
        ) : null}

        {/* TASKS */}
        {tab === "tasks" ? (
          <View style={{ gap: 10 }}>
            <ShongiCard tone="peach">
              <TextInput
                testID="cg-task-title"
                value={taskTitle}
                onChangeText={setTaskTitle}
                placeholder={
                  isBengali ? "নতুন পারিবারিক কাজ (যেমন: ওষুধ রিফিল)" : "New shared task (e.g. Refill blood pressure tablets)"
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
                testID="cg-task-create-btn"
                label={isBengali ? "কাজ যোগ করুন" : "Add Shared Task"}
                onPress={handleCreateTask}
                loading={busy}
              />
            </ShongiCard>
            {tasks.map((t) => (
              <ShongiCard key={t.id} tone="white">
                <View style={styles.rowBetween}>
                  <ShongiText size={16} weight="700" style={{ flex: 1 }}>
                    {t.title}
                  </ShongiText>
                  <ShongiBadge label={t.status} tone="orange" />
                </View>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <ShongiButton
                    testID={`cg-task-claim-${t.id}`}
                    label={isBengali ? "আমি নেব" : "Claim"}
                    onPress={() => handleTaskAction(t.id, "accept")}
                    variant="secondary"
                    style={{ flex: 1 }}
                  />
                  <ShongiButton
                    testID={`cg-task-complete-${t.id}`}
                    label={isBengali ? "সম্পন্ন" : "Complete"}
                    onPress={() => handleTaskAction(t.id, "complete")}
                    variant="soft"
                    style={{ flex: 1 }}
                  />
                </View>
              </ShongiCard>
            ))}
          </View>
        ) : null}

        {/* WARMTH & APONKONTHO VOICE */}
        {tab === "warmth" ? (
          <View style={{ gap: 12 }}>
            <ShongiButton
              testID="cg-thinking-of-you-btn"
              label={
                isBengali
                  ? "“আপনার কথা মনে পড়ছে” পাঠান"
                  : 'Send "Thinking of you" love tap'
              }
              onPress={handleThinkingOfYou}
              loading={busy}
              size="lg"
              icon="heart-outline"
            />
            <VoiceRecorderCard
              title={
                isBengali
                  ? "আপনকণ্ঠ · আপনার কণ্ঠে স্মরণবার্তা"
                  : "AponKontho · Record a Personal Voice Note"
              }
              saving={busy}
              onSave={async ({ audioDataUrl, fallbackText }) => {
                if (!selectedParentId) return;
                setBusy(true);
                try {
                  await shongiApi("/api/today/moments", {
                    method: "POST",
                    body: {
                      recipientId: selectedParentId,
                      momentType: audioDataUrl ? "voice" : "note",
                      messageText:
                        fallbackText ||
                        (isBengali ? "আপনকণ্ঠ ভয়েস বার্তা" : "Voice message"),
                      audioDataUrl,
                    },
                  });
                  setFeedback(
                    isBengali
                      ? "আপনকণ্ঠ বার্তা পাঠানো হয়েছে।"
                      : "AponKontho message delivered!"
                  );
                } finally {
                  setBusy(false);
                }
              }}
            />
          </View>
        ) : null}

        {/* LETTERS & SHARED PHOTOS */}
        {tab === "letters" ? (
          <View style={{ gap: 16 }}>
            <AddaLettersPanel
              currentUserId={profile?.id || ""}
              timezone={profile?.timezone || "Asia/Dhaka"}
              letters={addaLetters}
              familyMembers={addaFamilyMembers}
              onReloadHub={loadAddaHub}
              onConnectFamily={() => setTab("invites")}
            />
            <AddaMemoriesPanel
              poolId={addaPoolId}
              timezone={profile?.timezone || "Asia/Dhaka"}
              albums={addaAlbums}
              photos={addaPhotos}
              familyMembers={addaFamilyMembers}
              onReloadHub={loadAddaHub}
            />
          </View>
        ) : null}

        {/* FAMILY LUDO */}
        {tab === "ludo" ? (
          <ShongiCard tone="peach">
            <ShongiText size={19} weight="800">
              {isBengali ? "পারিবারিক লুডু" : "Family Ludo"}
            </ShongiText>
            <ShongiText size={14} color={palette.inkSecondary}>
              {isBengali
                ? "মা-বাবার তৈরি লুডু কোড দিয়ে যোগ দিন অথবা নতুন পারিবারিক খেলা শুরু করুন।"
                : "Join a parent's live Ludo game with their invite code or start a new family room."}
            </ShongiText>
            {addaLudoRooms.slice(0, 3).map((room) => (
              <ShongiCard key={room.id} tone="white">
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <ShongiText size={15} weight="700">
                      {room.state.seats[0].name} vs {room.state.seats[1].name}
                    </ShongiText>
                    <ShongiText size={12} color={palette.inkSecondary}>
                      {isBengali ? room.state.lastEventBn : room.state.lastEventEn}
                    </ShongiText>
                  </View>
                  <ShongiButton
                    label={isBengali ? "খেলুন" : "Open"}
                    onPress={() => {
                      setOpenLudoRoom(room);
                      setLudoModalOpen(true);
                    }}
                    variant="primary"
                  />
                </View>
              </ShongiCard>
            ))}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                testID="cg-ludo-code-input"
                value={ludoJoinCode}
                onChangeText={setLudoJoinCode}
                autoCapitalize="characters"
                placeholder={isBengali ? "রুম কোড লিখুন..." : "Enter room code..."}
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
                testID="cg-ludo-join-btn"
                label={isBengali ? "যোগ দিন" : "Join"}
                onPress={async () => {
                  if (!ludoJoinCode.trim()) return;
                  setBusy(true);
                  setErrorMsg("");
                  try {
                    const res = await shongiApi<{ room: LudoRoomRecord }>(
                      "/api/adda/ludo",
                      {
                        method: "POST",
                        body: {
                          intent: "join",
                          roomIdOrCode: ludoJoinCode.trim().toUpperCase(),
                        },
                      }
                    );
                    setLudoJoinCode("");
                    setOpenLudoRoom(res.room);
                    setLudoModalOpen(true);
                    await loadAddaHub();
                  } catch (err) {
                    setErrorMsg(
                      err instanceof Error
                        ? err.message
                        : "Could not join Ludo room."
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
                loading={busy}
                disabled={!ludoJoinCode.trim()}
              />
            </View>
            <ShongiButton
              label={isBengali ? "নতুন পারিবারিক লুডু শুরু করুন" : "Start Family Ludo"}
              onPress={async () => {
                setBusy(true);
                setErrorMsg("");
                try {
                  const res = await shongiApi<{ room: LudoRoomRecord }>(
                    "/api/adda/ludo",
                    {
                      method: "POST",
                      body: { intent: "create", mode: "family" },
                    }
                  );
                  setOpenLudoRoom(res.room);
                  setLudoModalOpen(true);
                  await loadAddaHub();
                } catch (err) {
                  setErrorMsg(
                    err instanceof Error ? err.message : "Could not start Ludo."
                  );
                } finally {
                  setBusy(false);
                }
              }}
              loading={busy}
              variant="soft"
              icon="dice-outline"
            />
          </ShongiCard>
        ) : null}

        {/* CELEBRATIONS */}
        {tab === "celebrations" ? (
          <View style={{ gap: 10 }}>
            <ShongiCard tone="peach">
              <TextInput
                value={celTitle}
                onChangeText={setCelTitle}
                placeholder={isBengali ? "উপলক্ষ (যেমন: শুভ জন্মদিন)" : "Occasion (e.g. Eid Mubarak, Birthday)"}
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
                value={celMsg}
                onChangeText={setCelMsg}
                placeholder={isBengali ? "শুভেচ্ছা বার্তা" : "Warm message"}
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
                label={isBengali ? "উৎসব নির্ধারণ করুন" : "Schedule Celebration"}
                onPress={handleAddCelebration}
                loading={busy}
              />
            </ShongiCard>
            {celebrations.map((c) => (
              <ShongiCard key={c.id} tone="white">
                <View style={styles.rowBetween}>
                  <ShongiText size={16} weight="800">
                    {c.title}
                  </ShongiText>
                  <ShongiBadge label={c.status} tone="orange" />
                </View>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <ShongiButton
                    label={isBengali ? "এখনই পাঠান" : "Send now"}
                    onPress={() => handleCelebrationAction(c.id, "dispatch_now")}
                    variant="soft"
                    style={{ flex: 1 }}
                  />
                  <ShongiButton
                    label={isBengali ? "বাতিল" : "Cancel"}
                    onPress={() => handleCelebrationAction(c.id, "cancel")}
                    variant="ghost"
                  />
                </View>
              </ShongiCard>
            ))}
          </View>
        ) : null}

        {/* PRIVATE MULTI-CURRENCY EXPENSES */}
        {tab === "expenses" ? (
          <View style={{ gap: 10 }}>
            <ShongiCard tone="peach">
              <ShongiText size={15} weight="700">
                {isBengali
                  ? "ব্যক্তিগত পারিবারিক খরচ (সন্তানদের মধ্যে)"
                  : "Private Caregiver Expense Ledger"}
              </ShongiText>
              <SlidingSegmentTrack
                items={[
                  { key: "BDT", label: "BDT (৳)" },
                  { key: "GBP", label: "GBP (£)" },
                  { key: "USD", label: "USD ($)" },
                ]}
                selectedKey={expCurrency}
                onSelect={(c) => setExpCurrency(c as "BDT" | "GBP" | "USD")}
              />
              <TextInput
                testID="cg-expense-title"
                value={expTitle}
                onChangeText={setExpTitle}
                placeholder={isBengali ? "খরচের বিবরণ" : "Expense title"}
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
                testID="cg-expense-amount"
                value={expAmount}
                onChangeText={setExpAmount}
                keyboardType="decimal-pad"
                placeholder="1250.00"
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
              <View style={{ flexDirection: "row", gap: 8 }}>
                <ShongiButton
                  testID="cg-expense-save-btn"
                  label={isBengali ? "খরচ যোগ করুন" : "Add Expense"}
                  onPress={handleAddExpense}
                  loading={busy}
                  style={{ flex: 1 }}
                />
                <ShongiButton
                  label="CSV"
                  onPress={handleExportCsv}
                  variant="secondary"
                  icon="download-outline"
                />
              </View>
            </ShongiCard>

            {expenses.map((e) => (
              <ShongiCard key={e.id} tone="white">
                <View style={styles.rowBetween}>
                  <ShongiText size={16} weight="700">
                    {e.title}
                  </ShongiText>
                  <ShongiText size={16} weight="800" color={palette.orange} bengali={false}>
                    {formatMinorAmount(e.amountMinor, e.currency)}
                  </ShongiText>
                </View>
                <ShongiText size={13} color={palette.inkSecondary}>
                  {e.expenseDate} · {e.category}
                </ShongiText>
              </ShongiCard>
            ))}
          </View>
        ) : null}

        {/* INVITES */}
        {tab === "invites" ? (
          <ShongiCard tone="peach">
            <ShongiText size={18} weight="800">
              {isBengali ? "পরিবারের সদস্যদের আমন্ত্রণ জানান" : "Invite Family Members"}
            </ShongiText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <ShongiButton
                label={isBengali ? "মা/বাবাকে আমন্ত্রণ" : "Invite Parent"}
                onPress={() => handleCreateInvite("guardian")}
                loading={busy}
                style={{ flex: 1 }}
              />
              <ShongiButton
                label={isBengali ? "ভাই/বোনকে আমন্ত্রণ" : "Invite Sibling"}
                onPress={() => handleCreateInvite("caregiver")}
                loading={busy}
                variant="secondary"
                style={{ flex: 1 }}
              />
            </View>
            {inviteCode ? (
              <ShongiText size={20} weight="800" color={palette.orange} bengali={false}>
                Code: {inviteCode}
              </ShongiText>
            ) : null}
          </ShongiCard>
        ) : null}
      </KeyboardAwareScrollView>

      <NativeFamilyLudoModal
        visible={ludoModalOpen}
        room={openLudoRoom}
        currentUserId={profile?.id || ""}
        onRoomUpdated={(updated) => {
          setOpenLudoRoom(updated);
          setAddaLudoRooms((prev) => [
            updated,
            ...prev.filter((r) => r.id !== updated.id),
          ]);
        }}
        onStartNewRoom={async (mode: LudoMode) => {
          const res = await shongiApi<{ room: LudoRoomRecord }>("/api/adda/ludo", {
            method: "POST",
            body: { intent: "create", mode },
          });
          setOpenLudoRoom(res.room);
          await loadAddaHub();
        }}
        onClose={() => {
          setLudoModalOpen(false);
          void loadAddaHub();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: {
    padding: SHONGI_SPACING.lg,
    gap: SHONGI_SPACING.md,
    paddingBottom: 40,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
});
