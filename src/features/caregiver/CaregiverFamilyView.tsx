"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  EyeOff,
  Lock,
  MessageSquareLock,
  Phone,
  Plane,
  Plus,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { FamilyInviteCard } from "@/components/shared/FamilyInviteCard";
import { Modal } from "@/components/ui/Modal";
import { CaregiverFamilyConnectionSection } from "@/features/adda/CaregiverFamilyConnectionSection";
import { CaregiverExpensesAndConnectionPanel } from "./CaregiverExpensesAndConnectionPanel";
import {
  CAREGIVER_ROLE_TEMPLATES,
  type CareTaskCategory,
  type CareTaskRecord,
  type CaregiverCoverageRecord,
  type CaregiverProfileBundle,
  type FamilyCoordinationNoteRecord,
  type GoodTimeToCallResult,
} from "@/lib/domain/caregiver-types";
import type { AppLanguage, CaregiverOverviewPayload } from "@/lib/domain/types";
import { t } from "@/lib/i18n";
import { useShongi } from "@/lib/store";
import { formatDateInTimezone, formatTimeInTimezone } from "@/lib/timezone";

export function CaregiverFamilyView({
  payload,
  selectedParentId,
  lang,
  caregiverTz,
}: {
  payload: CaregiverOverviewPayload;
  selectedParentId: string;
  lang: AppLanguage;
  caregiverTz: string;
}) {
  const { notify } = useShongi();
  const isBn = lang === "bn";
  const dict = t(lang);

  const activeParentId =
    selectedParentId !== "all" &&
    payload.availableParents.some((p) => p.id === selectedParentId)
      ? selectedParentId
      : payload.availableParents[0]?.id ?? "";

  const [tasks, setTasks] = useState<CareTaskRecord[]>([]);
  const [coverageList, setCoverageList] = useState<CaregiverCoverageRecord[]>(
    []
  );
  const [notes, setNotes] = useState<FamilyCoordinationNoteRecord[]>([]);
  const [callWindow, setCallWindow] = useState<GoodTimeToCallResult | null>(
    null
  );
  const [bundle, setBundle] = useState<CaregiverProfileBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [taskFilter, setTaskFilter] = useState<"all" | "unassigned" | "mine">(
    "all"
  );
  const [taskError, setTaskError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create task modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskParentId, setNewTaskParentId] = useState(activeParentId);
  const [newTaskCategory, setNewTaskCategory] =
    useState<CareTaskCategory>("appointment");
  const [newTaskInstructions, setNewTaskInstructions] = useState("");
  const [newTaskDueLocal, setNewTaskDueLocal] = useState("");
  const [newTaskOwnerId, setNewTaskOwnerId] = useState("");
  const [newTaskRecurrence, setNewTaskRecurrence] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);

  // Coverage modal
  const [covModalOpen, setCovModalOpen] = useState(false);
  const [covParentId, setCovParentId] = useState(activeParentId);
  const [covAssigneeId, setCovAssigneeId] = useState("");
  const [covStart, setCovStart] = useState("");
  const [covEnd, setCovEnd] = useState("");
  const [covNote, setCovNote] = useState("");
  const [creatingCov, setCreatingCov] = useState(false);

  // Family-only note form
  const [noteBody, setNoteBody] = useState("");
  const [noteRecipientIds, setNoteRecipientIds] = useState<string[]>([]);
  const [sendingNote, setSendingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // Role templates info toggle
  const [showRoleTemplates, setShowRoleTemplates] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tasksRes, covRes, bundleRes, notesRes, cwRes] = await Promise.all([
        fetch(
          activeParentId
            ? `/api/caregiver/tasks?parent=${encodeURIComponent(activeParentId)}`
            : "/api/caregiver/tasks",
          { cache: "no-store" }
        ),
        fetch("/api/caregiver/coverage", { cache: "no-store" }),
        fetch("/api/caregiver/profile", { cache: "no-store" }),
        activeParentId
          ? fetch(
              `/api/caregiver/notes?parent=${encodeURIComponent(activeParentId)}`,
              { cache: "no-store" }
            )
          : Promise.resolve(null),
        activeParentId
          ? fetch(
              `/api/caregiver/call-window?parent=${encodeURIComponent(activeParentId)}`,
              { cache: "no-store" }
            )
          : Promise.resolve(null),
      ]);

      if (tasksRes.ok) {
        const d = (await tasksRes.json()) as { tasks: CareTaskRecord[] };
        setTasks(d.tasks ?? []);
      }
      if (covRes.ok) {
        const d = (await covRes.json()) as {
          requests: CaregiverCoverageRecord[];
        };
        setCoverageList(d.requests ?? []);
      }
      if (bundleRes.ok) {
        const b = (await bundleRes.json()) as CaregiverProfileBundle;
        setBundle(b);
      }
      if (notesRes && notesRes.ok) {
        const d = (await notesRes.json()) as {
          notes: FamilyCoordinationNoteRecord[];
        };
        setNotes(d.notes ?? []);
      } else {
        setNotes([]);
      }
      if (cwRes && cwRes.ok) {
        const d = (await cwRes.json()) as {
          result: GoodTimeToCallResult | null;
        };
        setCallWindow(d.result ?? null);
      } else {
        setCallWindow(null);
      }
    } finally {
      setLoading(false);
    }
  }, [activeParentId]);

  useEffect(() => {
    const tId = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(tId);
  }, [loadAll, payload.serverTimestampUtc]);

  const coCaregivers = bundle?.coCaregivers ?? [];

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    const targetParent = newTaskParentId || activeParentId;
    if (!targetParent || !newTaskTitle.trim()) return;
    setCreatingTask(true);
    setTaskError(null);
    try {
      const dueAtUtc = newTaskDueLocal
        ? new Date(newTaskDueLocal).toISOString()
        : null;
      const res = await fetch("/api/caregiver/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: targetParent,
          title: newTaskTitle.trim(),
          instructions: newTaskInstructions.trim(),
          category: newTaskCategory,
          ownerId: newTaskOwnerId || null,
          dueAtUtc,
          dueTimezone: caregiverTz,
          recurrenceRule: newTaskRecurrence.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setTaskError(data.error || "Could not create task.");
        return;
      }
      setNewTaskTitle("");
      setNewTaskInstructions("");
      setNewTaskDueLocal("");
      setNewTaskOwnerId("");
      setNewTaskRecurrence("");
      setTaskModalOpen(false);
      await loadAll();
      notify(isBn ? "দায়িত্ব তৈরি হয়েছে।" : "Shared care task created.");
    } finally {
      setCreatingTask(false);
    }
  }

  async function handleTaskAction(
    taskId: string,
    action: "accept" | "decline" | "complete" | "reopen" | "cancel"
  ) {
    setBusyId(`${taskId}:${action}`);
    setTaskError(null);
    try {
      const res = await fetch(`/api/caregiver/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setTaskError(
          data.error ||
            (isBn ? "কাজটি আপডেট করা যায়নি।" : "Could not update task.")
        );
        return;
      }
      await loadAll();
      notify(
        action === "accept"
          ? isBn
            ? "আপনি এই দায়িত্বটি গ্রহণ করেছেন।"
            : "Task accepted — siblings can now see you're covering it."
          : isBn
            ? "কাজের অবস্থা আপডেট হয়েছে।"
            : "Task status updated."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateCoverage(e: React.FormEvent) {
    e.preventDefault();
    const targetParent = covParentId || activeParentId;
    if (!targetParent || !covStart || !covEnd) return;
    setCreatingCov(true);
    try {
      const res = await fetch("/api/caregiver/coverage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: targetParent,
          assigneeId: covAssigneeId || null,
          startAtUtc: new Date(covStart).toISOString(),
          endAtUtc: new Date(covEnd).toISOString(),
          note: covNote.trim(),
        }),
      });
      if (res.ok) {
        setCovModalOpen(false);
        setCovNote("");
        await loadAll();
        notify(
          isBn ? "কভারেজ অনুরোধ পাঠানো হয়েছে।" : "Travel coverage request sent."
        );
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        notify(
          d.error ||
            (isBn
              ? "কভারেজ অনুরোধ পাঠানো যায়নি।"
              : "Could not create coverage request.")
        );
      }
    } catch {
      notify(
        isBn
          ? "ইন্টারনেট সংযোগ নেই। আবার চেষ্টা করুন।"
          : "No connection. Please try again."
      );
    } finally {
      setCreatingCov(false);
    }
  }

  async function handleCoverageAction(
    coverageId: string,
    action: "accept" | "decline" | "cancel"
  ) {
    setBusyId(`cov:${coverageId}`);
    try {
      const res = await fetch("/api/caregiver/coverage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coverageId, action }),
      });
      if (res.ok) {
        await loadAll();
        notify(
          isBn ? "কভারেজ অবস্থা আপডেট হয়েছে।" : "Coverage status updated."
        );
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        notify(
          d.error ||
            (isBn ? "কভারেজ আপডেট করা যায়নি।" : "Could not update coverage.")
        );
      }
    } catch {
      notify(
        isBn
          ? "ইন্টারনেট সংযোগ নেই। আবার চেষ্টা করুন।"
          : "No connection. Please try again."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendCoordinationNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeParentId || !noteBody.trim()) return;
    if (noteRecipientIds.length === 0) {
      setNoteError(
        isBn
          ? "পাঠানোর আগে অন্তত একজন পরিবারের সদস্য নির্বাচন করুন।"
          : "Select at least one family caregiver recipient before sending."
      );
      return;
    }
    setSendingNote(true);
    setNoteError(null);
    try {
      const res = await fetch("/api/caregiver/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guardianId: activeParentId,
          recipientIds: noteRecipientIds,
          bodyText: noteBody.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setNoteError(data.error || "Could not send note.");
        return;
      }
      setNoteBody("");
      await loadAll();
      notify(
        isBn
          ? "পারিবারিক সমন্বয় নোট পাঠানো হয়েছে।"
          : "Family-only coordination note sent."
      );
    } finally {
      setSendingNote(false);
    }
  }

  const filteredTasks = tasks.filter((item) => {
    if (taskFilter === "unassigned") {
      return !item.ownerId && item.status === "open";
    }
    if (taskFilter === "mine") {
      return (
        item.ownerId === payload.profile.id ||
        item.backupId === payload.profile.id
      );
    }
    return true;
  });

  const activeParent = payload.availableParents.find(
    (p) => p.id === activeParentId
  );

  return (
    <div className="space-y-6">
      {/* 1. Family Pool Invitations + Per-Parent Role Templates Guide */}
      <FamilyInviteCard
        pool={payload.pool}
        memberships={payload.memberships}
        invitations={payload.pendingInvitations}
        userRole="caregiver"
      />

      {/* Per-parent role templates transparency guide */}
      <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#FF5900]" />
              <span>
                {isBn
                  ? "অভিভাবক-ভিত্তিক ভূমিকা ও অনুমতি টেমপ্লেট"
                  : "Per-Parent Role Templates & Permission Rules"}
              </span>
            </h3>
            <p className="text-xs text-[#626262] mt-0.5">
              {isBn
                ? "ভূমিকার নাম একাই কোনো স্বাস্থ্য তথ্য দেখার অনুমতি দেয় না — প্রতিটি অনুমোদন অভিভাবক নিজেই দেন।"
                : "Role titles alone never grant data access — every parent individually approves or adjusts sharing categories."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRoleTemplates((v) => !v)}
            className="min-h-10 px-3.5 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] cursor-pointer"
          >
            {showRoleTemplates
              ? isBn
                ? "লুকান"
                : "Hide templates"
              : isBn
                ? "৬টি ভূমিকা দেখুন"
                : "Preview all 6 roles"}
          </button>
        </div>

        {showRoleTemplates && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            {CAREGIVER_ROLE_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5 space-y-1.5"
              >
                <p className="font-bold text-sm text-[#191919]">
                  {isBn ? tpl.labelBn : tpl.labelEn}
                </p>
                <p className="text-xs text-[#626262] leading-relaxed">
                  {isBn ? tpl.descBn : tpl.descEn}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pending Parent Consent Banner */}
      {payload.pendingGrants.length > 0 && (
        <div className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-3">
          <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#C84400]" />
            <span>
              {isBn
                ? "অভিভাবকের অনুমোদনের অপেক্ষায়"
                : "Parent Consent & Access Status"}
            </span>
          </h3>
          <div className="space-y-2.5">
            {payload.pendingGrants.map((g) => (
              <div
                key={g.id}
                className="rounded-2xl bg-[#F6F6F6] border border-[#EAEAEA] p-3.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-sm text-[#191919]">
                    {g.guardianName || "Parent"}
                  </p>
                  <p className="text-xs text-[#626262]">
                    {dict.caregiver.pendingApprovalDesc}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-white border border-[#EAEAEA] text-xs font-bold text-[#626262]">
                  {g.status === "revoked"
                    ? dict.consent.revoked
                    : dict.consent.pending}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. "Good Time to Call" Suggestion (strictly from voluntarily shared hours) */}
      {activeParent && (
        <section
          data-testid="good-time-to-call-card"
          className="rounded-[24px] bg-[#FFF7F1] border border-[#F3D9C4] p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#C84400] flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[#FF5900]" />
              <span>
                {isBn
                  ? `${activeParent.displayName}-কে কল করার সুবিধাজনক সময়`
                  : `Good time to call ${activeParent.displayName}`}
              </span>
            </p>
            {callWindow?.available ? (
              <>
                <p className="text-base sm:text-lg font-bold text-[#191919]">
                  {callWindow.overlapCaregiverLabel} ·{" "}
                  <span className="text-[#C84400]">
                    {callWindow.overlapParentLabel}
                  </span>
                </p>
                <p className="text-xs text-[#626262]">
                  {isBn ? callWindow.reasonBn : callWindow.reasonEn}
                </p>
              </>
            ) : (
              <p className="text-xs sm:text-sm text-[#4D4D4D]">
                {callWindow
                  ? isBn
                    ? callWindow.reasonBn
                    : callWindow.reasonEn
                  : isBn
                    ? "স্বেচ্ছায় শেয়ার করা সময় না থাকায় অনুমান করা হয়নি।"
                    : "Share your preferred call hours in Profile → Availability to see overlapping times."}
              </p>
            )}
          </div>
        </section>
      )}

      {/* 3. Shared Care Tasks & Calendar */}
      {payload.availableParents.length > 0 && (
        <section
          aria-label={isBn ? "পারিবারিক দায়িত্ব ও ক্যালেন্ডার" : "Shared tasks and calendar"}
          className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 sm:p-6 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-[#191919] flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-[#FF5900]" />
                <span>
                  {isBn
                    ? "পারিবারিক দায়িত্ব ও সময়সূচী"
                    : "Shared Tasks & Care Calendar"}
                </span>
              </h3>
              <p className="text-xs text-[#626262] mt-0.5">
                {isBn
                  ? "ডাক্তার দেখানো, ওষুধ রিফিল বা বাজারের দায়িত্ব নিন — একজন নিলে বাকিরা তাৎক্ষণিক দেখবেন।"
                  : "Coordinate appointments, refills, and visits — once someone accepts, siblings see it immediately."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-[12px] bg-[#F4F4F4] p-1 gap-1 text-xs font-bold">
                {(
                  [
                    { id: "all", en: "All", bn: "সব" },
                    { id: "unassigned", en: "Unassigned", bn: "অনির্ধারিত" },
                    { id: "mine", en: "Mine", bn: "আমার" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTaskFilter(f.id)}
                    className={`min-h-9 px-3 rounded-[9px] cursor-pointer ${
                      taskFilter === f.id
                        ? "bg-white text-[#C84400] shadow-sm"
                        : "text-[#626262]"
                    }`}
                  >
                    {isBn ? f.bn : f.en}
                  </button>
                ))}
              </div>

              <button
                type="button"
                data-testid="create-task-btn"
                onClick={() => {
                  setNewTaskParentId(activeParentId);
                  setTaskModalOpen(true);
                }}
                className="kivo-primary-cta min-h-11 px-4 rounded-[14px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{isBn ? "নতুন দায়িত্ব" : "Add task"}</span>
              </button>
            </div>
          </div>

          {taskError && (
            <p
              role="alert"
              className="rounded-xl bg-[#FDECEC] p-3 text-xs font-bold text-[#9B1C1C]"
            >
              {taskError}
            </p>
          )}

          {loading && tasks.length === 0 ? (
            <div className="h-24 rounded-[18px] bg-[#F4F4F4] animate-pulse" />
          ) : filteredTasks.length === 0 ? (
            <div className="rounded-[18px] bg-[#F8F8F8] border border-[#EAEAEA] p-6 text-center text-xs sm:text-sm text-[#626262]">
              {isBn
                ? "এই তালিকায় এখনো কোনো দায়িত্ব নেই।"
                : "No tasks in this view yet. Request help from your family or assign a visit above."}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((task) => {
                const isMine = task.ownerId === payload.profile.id;
                const isUnassigned = !task.ownerId && task.status === "open";
                return (
                  <article
                    key={task.id}
                    data-testid={`care-task-${task.id}`}
                    className="rounded-[18px] kivo-stipple border border-[#EAEAEA] p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-bold text-sm sm:text-base text-[#191919]">
                            {task.title}
                          </h4>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAEAEA] text-[11px] font-semibold text-[#626262]">
                            {task.guardianName}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                              task.status === "completed"
                                ? "bg-[#F4F4F4] text-[#4D4D4D]"
                                : task.status === "accepted"
                                  ? "bg-[#FFF1E6] text-[#C84400]"
                                  : isUnassigned
                                    ? "bg-[#FFF6E5] text-[#7A4F01]"
                                    : "bg-white text-[#191919] border border-[#EAEAEA]"
                            }`}
                          >
                            {isUnassigned
                              ? isBn
                                ? "অনির্ধারিত — সাহায্য প্রয়োজন"
                                : "Unassigned"
                              : task.status}
                          </span>
                        </div>
                        {task.instructions && (
                          <p className="text-xs text-[#626262]">
                            {task.instructions}
                          </p>
                        )}
                        <p className="text-xs text-[#626262] flex flex-wrap items-center gap-x-3 gap-y-1">
                          {task.dueAtUtc && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-[#FF5900]" />
                              <span>
                                {formatDateInTimezone(
                                  task.dueAtUtc,
                                  task.timezone,
                                  lang
                                )}{" "}
                                ·{" "}
                                {formatTimeInTimezone(
                                  task.dueAtUtc,
                                  task.timezone,
                                  lang
                                )}{" "}
                                ({task.timezone})
                              </span>
                            </span>
                          )}
                          {task.ownerName && (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#191919]">
                              <UserCheck className="h-3.5 w-3.5 text-[#FF5900]" />
                              <span>
                                {isBn ? "দায়িত্বে:" : "Owner:"}{" "}
                                {task.ownerName}
                              </span>
                            </span>
                          )}
                          {task.recurrenceRule !== "none" && (
                            <span>· {task.recurrenceRule}</span>
                          )}
                        </p>
                      </div>

                      {/* Task Actions */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(task.status === "open" ||
                          task.status === "assigned" ||
                          task.status === "declined") && (
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() =>
                              void handleTaskAction(task.id, "accept")
                            }
                            className="min-h-10 px-3 rounded-[12px] bg-[#FF5900] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{isBn ? "দায়িত্ব নিন" : "Accept"}</span>
                          </button>
                        )}
                        {(task.status === "assigned" ||
                          (task.status === "accepted" && isMine)) && (
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() =>
                              void handleTaskAction(task.id, "decline")
                            }
                            className="min-h-10 px-3 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#626262] cursor-pointer disabled:opacity-50"
                          >
                            {isBn ? "ছেড়ে দিন" : "Decline"}
                          </button>
                        )}
                        {task.status === "accepted" && (
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() =>
                              void handleTaskAction(task.id, "complete")
                            }
                            className="min-h-10 px-3 rounded-[12px] bg-[#191919] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{isBn ? "সম্পন্ন" : "Complete"}</span>
                          </button>
                        )}
                        {(task.status === "completed" ||
                          task.status === "cancelled") && (
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() =>
                              void handleTaskAction(task.id, "reopen")
                            }
                            className="min-h-10 px-3 rounded-[12px] bg-white border border-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{isBn ? "পুনরায় খুলুন" : "Reopen"}</span>
                          </button>
                        )}
                        {task.status !== "cancelled" &&
                          task.status !== "completed" && (
                            <button
                              type="button"
                              disabled={Boolean(busyId)}
                              onClick={() =>
                                void handleTaskAction(task.id, "cancel")
                              }
                              aria-label={isBn ? "বাতিল" : "Cancel task"}
                              className="min-h-10 min-w-10 rounded-[12px] bg-white border border-[#EAEAEA] text-[#626262] flex items-center justify-center cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 4. Planned Travel Coverage + Family-Only Coordination Notes */}
      {payload.availableParents.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Planned Coverage */}
          <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
                  <Plane className="h-4 w-4 text-[#FF5900]" />
                  <span>
                    {isBn ? "ভ্রমণকালীন কভারেজ" : "Planned Travel Coverage"}
                  </span>
                </h3>
                <p className="text-xs text-[#626262] mt-0.5">
                  {isBn
                    ? "কভারেজ মেয়াদ শেষ হলে স্বয়ংক্রিয়ভাবে বন্ধ হয় এবং কখনো বাড়তি ডেটা অনুমতি দেয় না।"
                    : "Coverage stays pending until accepted, expires automatically, and never widens parent data access."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCovParentId(activeParentId);
                  setCovModalOpen(true);
                }}
                className="min-h-10 px-3.5 rounded-[12px] bg-[#FFF1E6] text-[#C84400] text-xs font-bold cursor-pointer"
              >
                {isBn ? "+ কভারেজ অনুরোধ" : "+ Request coverage"}
              </button>
            </div>

            {coverageList.length === 0 ? (
              <p className="text-xs text-[#626262]">
                {isBn
                  ? "এখনো কোনো ভ্রমণকালীন কভারেজ অনুরোধ নেই।"
                  : "No travel coverage requests right now."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {coverageList.map((cov) => (
                  <div
                    key={cov.id}
                    className="rounded-[16px] kivo-stipple border border-[#EAEAEA] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-[#191919]">
                        {cov.guardianName} · {cov.requesterName} →{" "}
                        {cov.assigneeName || (isBn ? "যেকোনো ভাইবোন" : "Open to siblings")}
                      </p>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAEAEA] font-bold text-[#C84400]">
                        {cov.status}
                      </span>
                    </div>
                    <p className="text-[#626262] flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        {formatDateInTimezone(cov.startAtUtc, caregiverTz, lang)}{" "}
                        → {formatDateInTimezone(cov.endAtUtc, caregiverTz, lang)}
                      </span>
                    </p>
                    {cov.note && <p className="text-[#4D4D4D]">{cov.note}</p>}
                    {cov.status === "pending" &&
                      cov.requesterId !== payload.profile.id && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCoverageAction(cov.id, "accept")
                            }
                            className="min-h-9 px-3 rounded-[10px] bg-[#FF5900] text-white font-bold cursor-pointer"
                          >
                            {isBn ? "গ্রহণ করুন" : "Accept coverage"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCoverageAction(cov.id, "decline")
                            }
                            className="min-h-9 px-3 rounded-[10px] bg-white border border-[#EAEAEA] font-bold text-[#626262] cursor-pointer"
                          >
                            {isBn ? "প্রত্যাখ্যান" : "Decline"}
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Family-Only Coordination Notes */}
          <section className="bg-white rounded-[24px] border border-[#EAEAEA] p-5 space-y-4 shadow-[0_4px_16px_rgba(25,25,25,0.03)]">
            <div>
              <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
                <MessageSquareLock className="h-4 w-4 text-[#FF5900]" />
                <span>
                  {isBn
                    ? "শুধুমাত্র পরিবারের সমন্বয় নোট"
                    : "Family-Only Coordination Notes"}
                </span>
              </h3>
              <p className="text-xs text-[#626262] mt-0.5 flex items-center gap-1">
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isBn
                    ? "অভিভাবকের কাছে দেখানো হয় না। পাঠানোর আগে প্রাপক নিশ্চিত করুন।"
                    : "Strictly separate from parent messages — new helpers never see prior note history."}
                </span>
              </p>
            </div>

            {coCaregivers.length === 0 ? (
              <p className="text-xs text-[#626262] rounded-[14px] bg-[#F8F8F8] border border-[#EAEAEA] p-3.5 flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  {isBn
                    ? "সমন্বয় নোট পাঠাতে অন্তত আরেকজন ভাইবোন বা যত্নকারী ফ্যামিলি পুলে যুক্ত থাকতে হবে।"
                    : "Invite a sibling or co-caregiver to exchange private family-only coordination notes."}
                </span>
              </p>
            ) : (
              <form
                onSubmit={(e) => void handleSendCoordinationNote(e)}
                className="space-y-2.5"
              >
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#626262]">
                    {isBn ? "প্রাপক (পাঠানোর আগে নিশ্চিত করুন):" : "Visible recipients before sending:"}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {coCaregivers.map((cg) => {
                      const checked = noteRecipientIds.includes(cg.userId);
                      return (
                        <button
                          key={cg.userId}
                          type="button"
                          onClick={() =>
                            setNoteRecipientIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== cg.userId)
                                : [...prev, cg.userId]
                            )
                          }
                          className={`min-h-9 px-3 rounded-full border text-xs font-bold cursor-pointer ${
                            checked
                              ? "bg-[#FF5900] text-white border-[#FF5900]"
                              : "bg-[#F6F6F6] text-[#191919] border-[#EAEAEA]"
                          }`}
                        >
                          {cg.displayName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {noteError && (
                  <p role="alert" className="text-xs font-bold text-[#C62828]">
                    {noteError}
                  </p>
                )}

                <textarea
                  rows={2}
                  value={noteBody}
                  onChange={(e) => setNoteBody(e.target.value)}
                  placeholder={
                    isBn
                      ? "যেমন: বৃহস্পতিবারের অ্যাপয়েন্টমেন্টে আমি গাড়ি পাঠিয়ে দিচ্ছি..."
                      : "e.g. I can pick up the prescription on Thursday afternoon..."
                  }
                  className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-3 text-xs sm:text-sm"
                />

                <button
                  type="submit"
                  disabled={sendingNote || !noteBody.trim()}
                  className="min-h-11 px-4 rounded-[12px] bg-[#191919] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {sendingNote
                    ? isBn
                      ? "পাঠানো হচ্ছে..."
                      : "Sending..."
                    : isBn
                      ? "পরিবার-মাত্র নোট পাঠান"
                      : "Send family-only note"}
                </button>
              </form>
            )}

            {notes.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#EAEAEA]">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-[14px] kivo-stipple border border-[#EAEAEA] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#191919]">
                        {n.authorName} → {n.recipientNames.join(", ")}
                      </span>
                      <span className="text-[11px] text-[#626262]">
                        {formatTimeInTimezone(
                          n.createdAtUtc,
                          caregiverTz,
                          lang
                        )}
                      </span>
                    </div>
                    <p className="text-[#4D4D4D]">{n.bodyText}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 5. Thinking of You, Voice Reminders, Celebrations & Private Family Expense Ledger */}
      {activeParent && (
        <CaregiverExpensesAndConnectionPanel
          parentId={activeParent.id}
          parentName={activeParent.displayName}
          parentTz={activeParent.timezone}
          lang={lang}
        />
      )}

      {/* 6. Existing Living Veranda Family Connection Tools (Letters, Albums, Shared Garden, Remote Ludo) */}
      {payload.availableParents.length > 0 && (
        <CaregiverFamilyConnectionSection lang={lang} />
      )}

      {/* Modal: Create Shared Task */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={isBn ? "নতুন পারিবারিক দায়িত্ব যোগ করুন" : "Create Shared Care Task"}
      >
        <form onSubmit={(e) => void handleCreateTask(e)} className="space-y-3.5">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#191919]">
              {isBn ? "শিরোনাম *" : "Task title *"}
            </span>
            <input
              required
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={
                isBn
                  ? "যেমন: বৃহস্পতিবার মাকে ডাক্তারের কাছে নেওয়া"
                  : "e.g. Take Ma to Thursday doctor appointment"
              }
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "অভিভাবক" : "Parent"}
              </span>
              <select
                value={newTaskParentId}
                onChange={(e) => setNewTaskParentId(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              >
                {payload.availableParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "বিভাগ" : "Category"}
              </span>
              <select
                value={newTaskCategory}
                onChange={(e) =>
                  setNewTaskCategory(e.target.value as CareTaskCategory)
                }
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              >
                <option value="appointment">{isBn ? "ডাক্তার সাক্ষাৎ" : "Appointment"}</option>
                <option value="medicine_refill">{isBn ? "ওষুধ রিফিল" : "Medicine refill"}</option>
                <option value="grocery">{isBn ? "বাজার" : "Groceries"}</option>
                <option value="call">{isBn ? "ফোন কল" : "Check-in call"}</option>
                <option value="visit">{isBn ? "দেখা করা" : "Home visit"}</option>
                <option value="home_help">{isBn ? "বাসার সহায়তা" : "Home help"}</option>
                <option value="general">{isBn ? "সাধারণ" : "General"}</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "নির্ধারিত তারিখ ও সময়" : "Due date & time"}
              </span>
              <input
                type="datetime-local"
                value={newTaskDueLocal}
                onChange={(e) => setNewTaskDueLocal(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "কাকে নির্ধারণ করবেন" : "Assign to (optional)"}
              </span>
              <select
                value={newTaskOwnerId}
                onChange={(e) => setNewTaskOwnerId(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              >
                <option value="">
                  {isBn
                    ? "অনির্ধারিত — পরিবারে সাহায্য চান"
                    : "Unassigned (ask family circle)"}
                </option>
                <option value={payload.profile.id}>
                  {payload.profile.displayName} ({isBn ? "আমি" : "Me"})
                </option>
                {coCaregivers.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {c.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#191919]">
              {isBn ? "নির্দেশনা (ঐচ্ছিক)" : "Instructions (optional)"}
            </span>
            <textarea
              rows={2}
              value={newTaskInstructions}
              onChange={(e) => setNewTaskInstructions(e.target.value)}
              className="w-full rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] p-3 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#191919]">
              {isBn ? "পুনরাবৃত্তি (ঐচ্ছিক)" : "Recurrence (optional)"}
            </span>
            <select
              value={newTaskRecurrence}
              onChange={(e) => setNewTaskRecurrence(e.target.value)}
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            >
              <option value="none">{isBn ? "একবার মাত্র" : "One-time"}</option>
              <option value="daily">{isBn ? "প্রতিদিন" : "Daily"}</option>
              <option value="weekly">{isBn ? "প্রতি সপ্তাহে" : "Weekly"}</option>
              <option value="monthly">{isBn ? "প্রতি মাসে" : "Monthly"}</option>
            </select>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold text-[#191919] cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={creatingTask}
              className="kivo-primary-cta min-h-11 px-5 rounded-[12px] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {creatingTask
                ? isBn
                  ? "তৈরি হচ্ছে..."
                  : "Creating..."
                : isBn
                  ? "দায়িত্ব সংরক্ষণ"
                  : "Create task"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Request Travel Coverage */}
      <Modal
        open={covModalOpen}
        onClose={() => setCovModalOpen(false)}
        title={isBn ? "ভ্রমণকালীন কভারেজ অনুরোধ" : "Request Travel Coverage"}
      >
        <form
          onSubmit={(e) => void handleCreateCoverage(e)}
          className="space-y-3.5"
        >
          <p className="text-xs text-[#626262] flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4 text-[#FF5900] shrink-0" />
            <span>
              {isBn
                ? "অনুমোদন না হওয়া পর্যন্ত অনুরোধ অপেক্ষমাণ থাকবে এবং মেয়াদ শেষে স্বয়ংক্রিয়ভাবে বন্ধ হবে।"
                : "Remains pending until accepted and expires automatically — never widens parent permissions."}
            </span>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "অভিভাবক" : "Parent"}
              </span>
              <select
                value={covParentId}
                onChange={(e) => setCovParentId(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              >
                {payload.availableParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "কে কভার করবেন" : "Ask sibling / caregiver"}
              </span>
              <select
                value={covAssigneeId}
                onChange={(e) => setCovAssigneeId(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              >
                <option value="">
                  {isBn ? "যেকোনো ভাইবোন" : "Open to co-caregivers"}
                </option>
                {coCaregivers.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {c.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "শুরু *" : "Start *"}
              </span>
              <input
                type="datetime-local"
                required
                value={covStart}
                onChange={(e) => setCovStart(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#191919]">
                {isBn ? "শেষ *" : "End *"}
              </span>
              <input
                type="datetime-local"
                required
                value={covEnd}
                onChange={(e) => setCovEnd(e.target.value)}
                className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-[#191919]">
              {isBn ? "নোট (ঐচ্ছিক)" : "Note (optional)"}
            </span>
            <input
              value={covNote}
              onChange={(e) => setCovNote(e.target.value)}
              placeholder={
                isBn
                  ? "যেমন: বৃহস্পতিবার ফ্লাইটে থাকব"
                  : "e.g. On a flight Thursday — please watch morning meds"
              }
              className="w-full min-h-11 rounded-[12px] bg-[#F6F6F6] border border-[#EAEAEA] px-3 text-sm"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCovModalOpen(false)}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] text-xs font-bold text-[#191919] cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={creatingCov}
              className="kivo-primary-cta min-h-11 px-5 rounded-[12px] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {creatingCov
                ? isBn
                  ? "পাঠানো হচ্ছে..."
                  : "Sending..."
                : isBn
                  ? "অনুরোধ পাঠান"
                  : "Send request"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
