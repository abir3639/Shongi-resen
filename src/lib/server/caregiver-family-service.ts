import crypto from "node:crypto";
import type {
  CareTaskCategory,
  CareTaskRecord,
  CareTaskStatus,
  CaregiverCoverageRecord,
  CaregiverRoleTemplate,
  FamilyCoordinationNoteRecord,
  GoodTimeToCallResult,
} from "@/lib/domain/caregiver-types";
import type { AuthProfile } from "@/lib/domain/types";
import { getLocalDateInTimezone, normalizeTimezone } from "@/lib/timezone";
import { AuthError } from "./auth";
import { getCaregiverAvailability } from "./caregiver-profile-service";
import {
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  parseJsonValue,
} from "./db";
import { createAndDispatchNotification } from "./push";
import { publishRealtimeEvent } from "./realtime";

interface ActiveGrantAccess {
  poolId: string;
  guardianId: string;
  roleTemplate: CaregiverRoleTemplate;
  joinedAt: string;
  status: string;
}

async function getCaregiverAccessForGuardian(
  caregiverId: string,
  guardianId: string
): Promise<ActiveGrantAccess | null> {
  const row = await dbQueryOne<{
    pool_id: string;
    guardian_id: string;
    role_template: string | null;
    status: string;
    joined_at: string;
  }>(
    `SELECT g.pool_id, g.guardian_id, g.role_template, g.status, cm.joined_at
     FROM guardian_sharing_grants g
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.caregiver_id = ? AND g.guardian_id = ? AND g.status = 'approved'
     LIMIT 1`,
    [caregiverId, guardianId]
  );
  if (!row) return null;
  return {
    poolId: row.pool_id,
    guardianId: row.guardian_id,
    roleTemplate: (row.role_template || "co_caregiver") as CaregiverRoleTemplate,
    joinedAt: row.joined_at,
    status: row.status,
  };
}

/**
 * Phase 8: every user id supplied by a client (task owner/backup, assignee,
 * coverage assignee, appointment assignee) must be an active caregiver with an
 * approved grant for the SAME parent and pool. Prevents cross-family
 * notifications, name enumeration and data leaks via arbitrary ids.
 */
export async function assertSameCareCircle(
  guardianId: string,
  poolId: string,
  targetUserId: string | null | undefined,
  fieldLabel = "assignee"
): Promise<void> {
  if (!targetUserId) return;
  const row = await dbQueryOne<{ ok: number }>(
    `SELECT 1 AS ok
     FROM guardian_sharing_grants g
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.guardian_id = ? AND g.pool_id = ? AND g.caregiver_id = ? AND g.status = 'approved'
     LIMIT 1`,
    [guardianId, poolId, targetUserId]
  );
  if (!row) {
    throw new AuthError(
      `The selected ${fieldLabel} is not an approved member of this parent's care circle.`,
      400,
      "NOT_IN_CARE_CIRCLE"
    );
  }
}

async function getAllCaregiverAccesses(
  caregiverId: string
): Promise<ActiveGrantAccess[]> {
  const rows = await dbQueryAll<{
    pool_id: string;
    guardian_id: string;
    role_template: string | null;
    status: string;
    joined_at: string;
  }>(
    `SELECT g.pool_id, g.guardian_id, g.role_template, g.status, cm.joined_at
     FROM guardian_sharing_grants g
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.caregiver_id = ? AND g.status = 'approved'`,
    [caregiverId]
  );
  return rows.map((r) => ({
    poolId: r.pool_id,
    guardianId: r.guardian_id,
    roleTemplate: (r.role_template || "co_caregiver") as CaregiverRoleTemplate,
    joinedAt: r.joined_at,
    status: r.status,
  }));
}

async function hydrateTasks(
  rows: Record<string, unknown>[]
): Promise<CareTaskRecord[]> {
  if (rows.length === 0) return [];
  const taskIds = rows.map((r) => String(r.id));
  const placeholders = taskIds.map(() => "?").join(",");
  const eventRows = await dbQueryAll<{
    id: string;
    task_id: string;
    actor_id: string;
    actor_name: string;
    action: string;
    note: string;
    created_at_utc: string;
  }>(
    `SELECT e.*, p.display_name AS actor_name
     FROM care_task_events e
     JOIN profiles p ON p.id = e.actor_id
     WHERE e.task_id IN (${placeholders})
     ORDER BY e.created_at_utc ASC`,
    taskIds
  );

  const eventsByTask = new Map<string, CareTaskRecord["events"]>();
  for (const e of eventRows) {
    const list = eventsByTask.get(e.task_id) ?? [];
    list.push({
      id: e.id,
      actorId: e.actor_id,
      actorName: e.actor_name,
      action: e.action,
      note: e.note,
      createdAtUtc: e.created_at_utc,
    });
    eventsByTask.set(e.task_id, list);
  }

  return rows.map((r) => {
    const rawRec = String(r.recurrence_rule ?? "none");
    const recurrenceRule: CareTaskRecord["recurrenceRule"] =
      rawRec === "daily" || rawRec === "weekly" || rawRec === "monthly"
        ? rawRec
        : "none";
    return {
      id: String(r.id),
      poolId: String(r.pool_id),
      guardianId: String(r.guardian_id),
      guardianName: String(r.guardian_name ?? "Parent"),
      title: String(r.title ?? ""),
      instructions: String(r.instructions ?? ""),
      category: (String(r.category ?? "general") || "general") as CareTaskCategory,
      status: (String(r.status ?? "open") || "open") as CareTaskStatus,
      ownerId: (r.owner_id as string | null) ?? null,
      ownerName: (r.owner_name as string | null) ?? null,
      backupId: (r.backup_id as string | null) ?? null,
      backupName: (r.backup_name as string | null) ?? null,
      createdBy: String(r.created_by),
      createdByName: String(r.created_by_name ?? "Family"),
      dueAtUtc: (r.due_at_utc as string | null) ?? null,
      dueLocalDate: (r.due_local_date as string | null) ?? null,
      timezone: normalizeTimezone(String(r.timezone ?? "Asia/Dhaka")),
      recurrenceRule,
      linkedAppointmentId: (r.linked_appointment_id as string | null) ?? null,
      version: Number(r.version ?? 1),
      createdAtUtc: String(r.created_at_utc ?? ""),
      updatedAtUtc: String(r.updated_at_utc ?? ""),
      events: eventsByTask.get(String(r.id)) ?? [],
    };
  });
}

/**
 * Lists care tasks scoped strictly by approved parent links.
 * CRITICAL ISOLATION RULE: A caregiver with roleTemplate === 'local_helper'
 * sees ONLY tasks explicitly assigned to them (owner_id or backup_id) — NEVER
 * unassigned group tasks or other siblings' tasks!
 */
export async function listCareTasksForCaregiver(
  user: AuthProfile,
  guardianIdFilter?: string | null
): Promise<CareTaskRecord[]> {
  if (user.role !== "caregiver") {
    throw new AuthError("Caregiver account required.", 403);
  }
  const accesses = await getAllCaregiverAccesses(user.id);
  const scoped = guardianIdFilter
    ? accesses.filter((a) => a.guardianId === guardianIdFilter)
    : accesses;
  if (scoped.length === 0) return [];

  const allRows: Record<string, unknown>[] = [];
  for (const acc of scoped) {
    const isLocalHelper = acc.roleTemplate === "local_helper";
    const rows = await dbQueryAll<Record<string, unknown>>(
      `SELECT t.*,
              g.display_name AS guardian_name,
              o.display_name AS owner_name,
              b.display_name AS backup_name,
              cb.display_name AS created_by_name
       FROM care_tasks t
       JOIN profiles g ON g.id = t.guardian_id
       JOIN profiles cb ON cb.id = t.created_by
       LEFT JOIN profiles o ON o.id = t.owner_id
       LEFT JOIN profiles b ON b.id = t.backup_id
       WHERE t.pool_id = ? AND t.guardian_id = ?
         ${isLocalHelper ? "AND (t.owner_id = ? OR t.backup_id = ?)" : ""}
       ORDER BY COALESCE(t.due_at_utc, t.created_at_utc) ASC`,
      isLocalHelper
        ? [acc.poolId, acc.guardianId, user.id, user.id]
        : [acc.poolId, acc.guardianId]
    );
    allRows.push(...rows);
  }

  return hydrateTasks(allRows);
}

export async function createCareTask(
  user: AuthProfile,
  input: {
    guardianId: string;
    title: string;
    instructions?: string;
    category?: CareTaskCategory;
    ownerId?: string | null;
    backupId?: string | null;
    dueAtUtc?: string | null;
    dueTimezone?: string;
    recurrenceRule?: "none" | "daily" | "weekly" | "monthly" | string;
    linkedAppointmentId?: string | null;
  }
): Promise<CareTaskRecord> {
  if (user.role !== "caregiver") {
    throw new AuthError("Caregiver account required.", 403);
  }
  const access = await getCaregiverAccessForGuardian(user.id, input.guardianId);
  if (!access) {
    throw new AuthError("Approved parent link required to create tasks.", 403);
  }
  if (access.roleTemplate === "local_helper") {
    throw new AuthError(
      "Local helpers cannot create group tasks for other family members.",
      403
    );
  }

  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new AuthError("Task title is required.", 400);

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const ownerId = input.ownerId?.trim() || null;
  const backupId = input.backupId?.trim() || null;
  await assertSameCareCircle(input.guardianId, access.poolId, ownerId, "task owner");
  await assertSameCareCircle(input.guardianId, access.poolId, backupId, "backup person");
  if (input.dueAtUtc && Number.isNaN(Date.parse(input.dueAtUtc))) {
    throw new AuthError("Due time is not a valid date.", 400);
  }
  const status: CareTaskStatus = ownerId ? "assigned" : "open";
  const tz = normalizeTimezone(input.dueTimezone || user.timezone || "Asia/Dhaka");
  const dueLocalDate = input.dueAtUtc
    ? getLocalDateInTimezone(new Date(input.dueAtUtc), tz)
    : null;
  const rec =
    input.recurrenceRule === "daily" ||
    input.recurrenceRule === "weekly" ||
    input.recurrenceRule === "monthly"
      ? input.recurrenceRule
      : "none";

  await dbTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO care_tasks (
        id, pool_id, guardian_id, title, instructions, category, status,
        owner_id, backup_id, created_by, due_at_utc, due_local_date, timezone,
        recurrence_rule, linked_appointment_id, version, created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        access.poolId,
        input.guardianId,
        cleanTitle.slice(0, 140),
        (input.instructions ?? "").trim().slice(0, 500),
        input.category ?? "general",
        status,
        ownerId,
        backupId,
        user.id,
        input.dueAtUtc ?? null,
        dueLocalDate,
        tz,
        rec,
        input.linkedAppointmentId ?? null,
        nowIso,
        nowIso,
      ]
    );

    await tx.execute(
      `INSERT INTO care_task_events (id, task_id, actor_id, action, note, created_at_utc)
       VALUES (?, ?, ?, 'created', ?, ?)`,
      [
        crypto.randomUUID(),
        id,
        user.id,
        ownerId ? "Created and assigned" : "Requested help from family circle",
        nowIso,
      ]
    );
  });

  // Notify co-caregivers in pool
  const siblings = await dbQueryAll<{ caregiver_id: string }>(
    `SELECT caregiver_id FROM guardian_sharing_grants
     WHERE pool_id = ? AND guardian_id = ? AND status = 'approved' AND caregiver_id <> ?`,
    [access.poolId, input.guardianId, user.id]
  );
  const recipientIds = ownerId
    ? [ownerId]
    : siblings.map((s) => s.caregiver_id);

  for (const rid of recipientIds) {
    if (rid === user.id) continue;
    await createAndDispatchNotification({
      recipientId: rid,
      guardianId: input.guardianId,
      category: "tasks",
      priority: "routine",
      titleEn: ownerId
        ? `${user.displayName} assigned you: ${cleanTitle}`
        : `${user.displayName} asked for help: ${cleanTitle}`,
      titleBn: ownerId
        ? `${user.displayName} আপনাকে দায়িত্ব দিয়েছেন: ${cleanTitle}`
        : `${user.displayName} সাহায্য চেয়েছেন: ${cleanTitle}`,
      bodyEn: input.instructions?.trim() || "Open Family to accept or respond.",
      bodyBn: input.instructions?.trim() || "গ্রহণ করতে পরিবার ট্যাব খুলুন।",
      deepLink: `/caregiver?tab=family&parent=${input.guardianId}`,
      dedupeKey: `task-new:${id}:${rid}`,
    });
  }

  await publishRealtimeEvent(
    [...siblings.map((s) => s.caregiver_id), user.id],
    "care_task_updated",
    { taskId: id, guardianId: input.guardianId }
  );

  const list = await listCareTasksForCaregiver(user, input.guardianId);
  return list.find((t) => t.id === id)!;
}

/**
 * Atomic task state transitions:
 * - accept: compare-and-set so two siblings racing to accept CANNOT overwrite the first!
 * - decline: releases ownership back to open (visible unassigned) with event log
 * - reschedule / complete / reopen / cancel / assign
 */
export async function performCareTaskAction(
  user: AuthProfile,
  taskId: string,
  input: {
    action:
      | "accept"
      | "decline"
      | "reschedule"
      | "complete"
      | "reopen"
      | "cancel"
      | "assign";
    dueAtUtc?: string | null;
    dueTimezone?: string;
    ownerId?: string | null;
    note?: string;
  }
): Promise<CareTaskRecord> {
  if (user.role !== "caregiver") {
    throw new AuthError("Caregiver account required.", 403);
  }

  const nowIso = new Date().toISOString();

  const meta = await dbTransaction(async (tx) => {
    const task = await tx.queryOne<{
      id: string;
      pool_id: string;
      guardian_id: string;
      title: string;
      status: CareTaskStatus;
      owner_id: string | null;
      backup_id: string | null;
      timezone: string;
    }>("SELECT * FROM care_tasks WHERE id = ?", [taskId]);
    if (!task) throw new AuthError("Task not found.", 404);

    const grant = await tx.queryOne<{
      role_template: string | null;
    }>(
      `SELECT g.role_template
       FROM guardian_sharing_grants g
       JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
       WHERE g.pool_id = ? AND g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved'`,
      [task.pool_id, task.guardian_id, user.id]
    );
    if (!grant) {
      throw new AuthError("You do not have access to this parent's tasks.", 403);
    }
    const isLocalHelper = (grant.role_template || "co_caregiver") === "local_helper";
    if (
      isLocalHelper &&
      task.owner_id !== user.id &&
      task.backup_id !== user.id
    ) {
      throw new AuthError(
        "Local helpers can only view or update tasks explicitly assigned to them.",
        403
      );
    }

    if (input.action === "accept") {
      if (task.status === "accepted" && task.owner_id && task.owner_id !== user.id) {
        const owner = await tx.queryOne<{ display_name: string }>(
          "SELECT display_name FROM profiles WHERE id = ?",
          [task.owner_id]
        );
        throw new AuthError(
          `${owner?.display_name || "Another family member"} already accepted this task.`,
          409,
          "TASK_ALREADY_ACCEPTED"
        );
      }
      if (task.status === "completed" || task.status === "cancelled") {
        throw new AuthError("This task is already closed.", 409);
      }

      // Atomic compare-and-set
      const upd = await tx.execute(
        `UPDATE care_tasks
         SET status = 'accepted', owner_id = ?, version = version + 1, updated_at_utc = ?
         WHERE id = ?
           AND status IN ('open', 'assigned', 'declined')
           AND (owner_id IS NULL OR owner_id = ? OR status = 'declined')`,
        [user.id, nowIso, taskId, user.id]
      );
      if (upd.rowCount === 0) {
        throw new AuthError(
          "This task was just accepted by another family member.",
          409,
          "TASK_ALREADY_ACCEPTED"
        );
      }
    } else if (input.action === "decline") {
      // Only the current owner (or an unassigned task) can be declined; otherwise
      // the status would flip to 'open' while someone else still owns it.
      if (task.owner_id && task.owner_id !== user.id) {
        throw new AuthError("Only the person assigned can decline this task.", 409);
      }
      await tx.execute(
        `UPDATE care_tasks
         SET status = 'open',
             owner_id = CASE WHEN owner_id = ? THEN NULL ELSE owner_id END,
             version = version + 1,
             updated_at_utc = ?
         WHERE id = ?`,
        [user.id, nowIso, taskId]
      );
    } else if (input.action === "reschedule") {
      if (!input.dueAtUtc || Number.isNaN(Date.parse(input.dueAtUtc))) {
        throw new AuthError("A valid new due time is required to reschedule.", 400);
      }
      const nextTz = input.dueTimezone
        ? normalizeTimezone(input.dueTimezone)
        : normalizeTimezone(task.timezone || "Asia/Dhaka");
      const nextLocalDate = getLocalDateInTimezone(
        new Date(input.dueAtUtc),
        nextTz
      );
      await tx.execute(
        `UPDATE care_tasks
         SET due_at_utc = ?, due_local_date = ?, timezone = ?, version = version + 1, updated_at_utc = ?
         WHERE id = ?`,
        [input.dueAtUtc, nextLocalDate, nextTz, nowIso, taskId]
      );
    } else if (input.action === "complete") {
      await tx.execute(
        `UPDATE care_tasks
         SET status = 'completed', version = version + 1, updated_at_utc = ?
         WHERE id = ?`,
        [nowIso, taskId]
      );
    } else if (input.action === "reopen") {
      await tx.execute(
        `UPDATE care_tasks
         SET status = CASE WHEN owner_id IS NOT NULL THEN 'accepted' ELSE 'open' END,
             version = version + 1,
             updated_at_utc = ?
         WHERE id = ?`,
        [nowIso, taskId]
      );
    } else if (input.action === "cancel") {
      await tx.execute(
        "UPDATE care_tasks SET status = 'cancelled', version = version + 1, updated_at_utc = ? WHERE id = ?",
        [nowIso, taskId]
      );
    } else if (input.action === "assign") {
      if (isLocalHelper) {
        throw new AuthError("Local helpers cannot reassign tasks.", 403);
      }
      const nextOwner = input.ownerId?.trim() || null;
      if (nextOwner) {
        const member = await tx.queryOne<{ ok: number }>(
          `SELECT 1 AS ok FROM guardian_sharing_grants g
           JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
           WHERE g.guardian_id = ? AND g.pool_id = ? AND g.caregiver_id = ? AND g.status = 'approved' LIMIT 1`,
          [task.guardian_id, task.pool_id, nextOwner]
        );
        if (!member) {
          throw new AuthError(
            "The selected person is not an approved member of this parent's care circle.",
            400,
            "NOT_IN_CARE_CIRCLE"
          );
        }
      }
      await tx.execute(
        `UPDATE care_tasks
         SET owner_id = ?, status = ?, version = version + 1, updated_at_utc = ?
         WHERE id = ?`,
        [nextOwner, nextOwner ? "assigned" : "open", nowIso, taskId]
      );
    }

    await tx.execute(
      `INSERT INTO care_task_events (id, task_id, actor_id, action, note, created_at_utc)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        taskId,
        user.id,
        input.action,
        (input.note ?? "").trim().slice(0, 240),
        nowIso,
      ]
    );

    return {
      poolId: task.pool_id,
      guardianId: task.guardian_id,
      title: task.title,
    };
  });

  const siblings = await dbQueryAll<{ caregiver_id: string }>(
    `SELECT caregiver_id FROM guardian_sharing_grants
     WHERE pool_id = ? AND guardian_id = ? AND status = 'approved' AND caregiver_id <> ?`,
    [meta.poolId, meta.guardianId, user.id]
  );

  if (input.action === "accept") {
    for (const s of siblings) {
      await createAndDispatchNotification({
        recipientId: s.caregiver_id,
        guardianId: meta.guardianId,
        category: "tasks",
        priority: "routine",
        titleEn: `${user.displayName} accepted ${meta.title}.`,
        titleBn: `${meta.title}-এর দায়িত্ব ${user.displayName} নিয়েছেন।`,
        bodyEn: "Everyone in the family circle can see this confirmation.",
        bodyBn: "পরিবারের সবাই এই দায়িত্ব গ্রহণ দেখতে পাচ্ছেন।",
        deepLink: `/caregiver?tab=family&parent=${meta.guardianId}`,
        dedupeKey: `task-accept:${taskId}:${user.id}:${nowIso.slice(0, 16)}`,
      });
    }
  }

  await publishRealtimeEvent(
    [...siblings.map((s) => s.caregiver_id), user.id],
    "care_task_updated",
    { taskId, guardianId: meta.guardianId, action: input.action }
  );

  const list = await listCareTasksForCaregiver(user, meta.guardianId);
  return list.find((t) => t.id === taskId)!;
}

/**
 * Planned travel coverage requests.
 * Automatically marks expired requests when end_at_utc <= now.
 * Coverage NEVER grants or widens parent data access!
 */
export async function listCoverageRequests(
  user: AuthProfile,
  now = new Date()
): Promise<CaregiverCoverageRecord[]> {
  if (user.role !== "caregiver") {
    throw new AuthError("Caregiver account required.", 403);
  }
  const nowIso = now.toISOString();

  await dbExecute(
    `UPDATE caregiver_coverage_requests
     SET status = 'expired'
     WHERE status IN ('pending', 'accepted') AND end_at_utc <= ?`,
    [nowIso]
  );

  const accesses = await getAllCaregiverAccesses(user.id);
  if (accesses.length === 0) return [];
  const guardianIds = accesses.map((a) => a.guardianId);
  const ph = guardianIds.map(() => "?").join(",");

  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT c.*,
            g.display_name AS guardian_name,
            req.display_name AS requester_name,
            asg.display_name AS assignee_name
     FROM caregiver_coverage_requests c
     JOIN profiles g ON g.id = c.guardian_id
     JOIN profiles req ON req.id = c.requester_id
     LEFT JOIN profiles asg ON asg.id = c.assignee_id
     WHERE c.guardian_id IN (${ph})
       AND (c.requester_id = ? OR c.assignee_id = ? OR c.assignee_id IS NULL)
     ORDER BY c.start_at_utc DESC`,
    [...guardianIds, user.id, user.id]
  );

  return rows.map((r) => ({
    id: String(r.id),
    poolId: String(r.pool_id),
    guardianId: String(r.guardian_id),
    guardianName: String(r.guardian_name ?? "Parent"),
    requesterId: String(r.requester_id),
    requesterName: String(r.requester_name ?? "Family"),
    assigneeId: (r.assignee_id as string | null) ?? null,
    assigneeName: (r.assignee_name as string | null) ?? null,
    startAtUtc: String(r.start_at_utc),
    endAtUtc: String(r.end_at_utc),
    note: String(r.note ?? ""),
    status: String(r.status) as CaregiverCoverageRecord["status"],
    respondedAtUtc: (r.responded_at_utc as string | null) ?? null,
    createdAtUtc: String(r.created_at_utc),
  }));
}

export async function createCoverageRequest(
  user: AuthProfile,
  input: {
    guardianId: string;
    assigneeId?: string | null;
    startAtUtc: string;
    endAtUtc: string;
    note?: string;
  }
): Promise<CaregiverCoverageRecord> {
  const access = await getCaregiverAccessForGuardian(user.id, input.guardianId);
  if (!access) {
    throw new AuthError("Approved parent link required.", 403);
  }
  const startMs = Date.parse(input.startAtUtc);
  const endMs = Date.parse(input.endAtUtc);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new AuthError("Coverage start and end must be valid dates.", 400);
  }
  if (endMs <= startMs) {
    throw new AuthError("Coverage end time must be after start time.", 400);
  }
  await assertSameCareCircle(
    input.guardianId,
    access.poolId,
    input.assigneeId?.trim() || null,
    "coverage person"
  );

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO caregiver_coverage_requests (
      id, pool_id, guardian_id, requester_id, assignee_id,
      start_at_utc, end_at_utc, note, status, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [
      id,
      access.poolId,
      input.guardianId,
      user.id,
      input.assigneeId?.trim() || null,
      input.startAtUtc,
      input.endAtUtc,
      (input.note ?? "").trim().slice(0, 280),
      nowIso,
    ]
  );

  if (input.assigneeId && input.assigneeId !== user.id) {
    await createAndDispatchNotification({
      recipientId: input.assigneeId,
      guardianId: input.guardianId,
      category: "tasks",
      priority: "routine",
      titleEn: `${user.displayName} requested travel coverage`,
      titleBn: `${user.displayName} ভ্রমণকালীন কভারেজের অনুরোধ করেছেন`,
      bodyEn: input.note?.trim() || "Review dates in Family to accept or decline.",
      bodyBn: input.note?.trim() || "পরিবার ট্যাবে তারিখ দেখে অনুমোদন বা প্রত্যাখ্যান করুন।",
      deepLink: `/caregiver?tab=family&parent=${input.guardianId}`,
      dedupeKey: `cov-req:${id}`,
    });
  }

  const list = await listCoverageRequests(user);
  return list.find((c) => c.id === id)!;
}

export async function respondToCoverageRequest(
  user: AuthProfile,
  coverageId: string,
  action: "accept" | "decline" | "cancel",
  now = new Date()
): Promise<CaregiverCoverageRecord> {
  const row = await dbQueryOne<{
    id: string;
    guardian_id: string;
    requester_id: string;
    assignee_id: string | null;
    end_at_utc: string;
    status: string;
  }>("SELECT * FROM caregiver_coverage_requests WHERE id = ?", [coverageId]);
  if (!row) throw new AuthError("Coverage request not found.", 404);

  if (Date.parse(row.end_at_utc) <= now.getTime()) {
    await dbExecute(
      "UPDATE caregiver_coverage_requests SET status = 'expired' WHERE id = ? AND status IN ('pending', 'accepted')",
      [coverageId]
    );
    throw new AuthError("This coverage period has already expired.", 409);
  }

  const nowIso = now.toISOString();
  if (action === "cancel") {
    if (row.requester_id !== user.id) {
      throw new AuthError("Only the requester can cancel.", 403);
    }
    await dbExecute(
      "UPDATE caregiver_coverage_requests SET status = 'cancelled', responded_at_utc = ? WHERE id = ?",
      [nowIso, coverageId]
    );
  } else {
    if (row.assignee_id && row.assignee_id !== user.id) {
      throw new AuthError("This coverage request is assigned to another family member.", 403);
    }
    const access = await getCaregiverAccessForGuardian(user.id, row.guardian_id);
    if (!access) {
      throw new AuthError(
        "Parent approval is required before accepting coverage — coverage never expands data access.",
        403
      );
    }
    const nextStatus = action === "accept" ? "accepted" : "declined";
    await dbExecute(
      `UPDATE caregiver_coverage_requests
       SET status = ?, assignee_id = ?, responded_at_utc = ?
       WHERE id = ? AND status = 'pending'`,
      [nextStatus, user.id, nowIso, coverageId]
    );
  }

  const list = await listCoverageRequests(user, now);
  return list.find((c) => c.id === coverageId)!;
}

/**
 * Family-only coordination notes (NEVER shown to parents).
 * Enforces explicit recipients AND prevents newly joined helpers from seeing historical notes
 * created before they joined the pool!
 */
export async function listFamilyCoordinationNotes(
  user: AuthProfile,
  guardianId: string
): Promise<FamilyCoordinationNoteRecord[]> {
  if (user.role !== "caregiver") {
    throw new AuthError("Caregiver account required.", 403);
  }
  const access = await getCaregiverAccessForGuardian(user.id, guardianId);
  if (!access) {
    throw new AuthError("Approved parent link required.", 403);
  }

  const rows = await dbQueryAll<{
    id: string;
    pool_id: string;
    guardian_id: string;
    author_id: string;
    author_name: string;
    recipient_ids_json: unknown;
    body_text: string;
    created_at_utc: string;
  }>(
    `SELECT n.*, p.display_name AS author_name
     FROM family_coordination_notes n
     JOIN profiles p ON p.id = n.author_id
     WHERE n.pool_id = ? AND n.guardian_id = ? AND n.created_at_utc >= ?
     ORDER BY n.created_at_utc DESC
     LIMIT 60`,
    [access.poolId, guardianId, access.joinedAt]
  );

  const visible = rows.filter((r) => {
    const recIds = parseJsonValue<string[]>(r.recipient_ids_json, []);
    return r.author_id === user.id || recIds.includes(user.id);
  });

  const allUserIds = new Set<string>();
  for (const r of visible) {
    for (const id of parseJsonValue<string[]>(r.recipient_ids_json, [])) {
      allUserIds.add(id);
    }
  }
  const nameMap = new Map<string, string>();
  if (allUserIds.size > 0) {
    const ids = Array.from(allUserIds);
    const ph = ids.map(() => "?").join(",");
    const profs = await dbQueryAll<{ id: string; display_name: string }>(
      `SELECT id, display_name FROM profiles WHERE id IN (${ph})`,
      ids
    );
    for (const p of profs) nameMap.set(p.id, p.display_name);
  }

  return visible.map((r) => {
    const recIds = parseJsonValue<string[]>(r.recipient_ids_json, []);
    return {
      id: r.id,
      poolId: r.pool_id,
      guardianId: r.guardian_id,
      authorId: r.author_id,
      authorName: r.author_name,
      recipientIds: recIds,
      recipientNames: recIds.map((id) => nameMap.get(id) || "Family"),
      bodyText: r.body_text,
      createdAtUtc: r.created_at_utc,
    };
  });
}

export async function createFamilyCoordinationNote(
  user: AuthProfile,
  input: {
    guardianId: string;
    recipientIds: string[];
    bodyText: string;
  }
): Promise<FamilyCoordinationNoteRecord> {
  if (user.role !== "caregiver") {
    throw new AuthError("Caregiver account required.", 403);
  }
  const access = await getCaregiverAccessForGuardian(user.id, input.guardianId);
  if (!access) {
    throw new AuthError("Approved parent link required.", 403);
  }
  const bodyText = input.bodyText.trim();
  if (!bodyText) throw new AuthError("Note text is required.", 400);

  const validSiblings = await dbQueryAll<{ user_id: string }>(
    `SELECT user_id FROM pool_memberships
     WHERE pool_id = ? AND status = 'active' AND member_role = 'caregiver'`,
    [access.poolId]
  );
  const validSet = new Set(validSiblings.map((s) => s.user_id));
  const cleanRecipients = Array.from(
    new Set(
      input.recipientIds.filter((id) => id !== user.id && validSet.has(id))
    )
  );
  if (cleanRecipients.length === 0) {
    throw new AuthError(
      "Choose at least one family caregiver recipient before sending.",
      400
    );
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO family_coordination_notes (
      id, pool_id, guardian_id, author_id, recipient_ids_json, body_text, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      access.poolId,
      input.guardianId,
      user.id,
      JSON.stringify(cleanRecipients),
      bodyText.slice(0, 600),
      nowIso,
    ]
  );

  await publishRealtimeEvent(
    [...cleanRecipients, user.id],
    "coordination_note_created",
    { noteId: id, guardianId: input.guardianId }
  );

  // Phase 8: also deliver inbox notifications to selected siblings (never the parent)
  for (const rid of cleanRecipients) {
    await createAndDispatchNotification({
      recipientId: rid,
      guardianId: input.guardianId,
      category: "tasks",
      priority: "routine",
      titleEn: `${user.displayName} shared a family coordination note`,
      titleBn: `${user.displayName} একটি পারিবারিক সমন্বয় নোট লিখেছেন`,
      bodyEn: bodyText.slice(0, 140),
      bodyBn: bodyText.slice(0, 140),
      deepLink: `/caregiver?tab=family&parent=${input.guardianId}`,
      dedupeKey: `coord-note:${id}:${rid}`,
    });
  }

  const notes = await listFamilyCoordinationNotes(user, input.guardianId);
  return notes.find((n) => n.id === id)!;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h % 24) * 60 + (m % 60);
}

function minutesToHhmm12(mins: number): string {
  const norm = ((mins % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const m = norm % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function getTzOffsetMinutes(date: Date, timeZone: string): number {
  const utcStr = date.toLocaleString("en-US", { timeZone: "UTC" });
  const tzStr = date.toLocaleString("en-US", { timeZone });
  return Math.round((Date.parse(tzStr) - Date.parse(utcStr)) / 60_000);
}

/**
 * Computes "Good time to call" strictly from voluntarily shared hours — NEVER
 * infers presence from app usage!
 */
export async function computeGoodTimeToCall(
  caregiverId: string,
  guardianId: string,
  now = new Date()
): Promise<GoodTimeToCallResult> {
  // Phase 8: require an approved, active link before revealing a parent's
  // name, timezone or shared call window (previously an IDOR).
  const access = await getCaregiverAccessForGuardian(caregiverId, guardianId);
  if (!access) {
    throw new AuthError("Approved parent link required.", 403);
  }
  const [cgProfile, parentProfile, cgAvail, parentAvail] = await Promise.all([
    dbQueryOne<{ timezone: string }>(
      "SELECT timezone FROM profiles WHERE id = ?",
      [caregiverId]
    ),
    dbQueryOne<{ timezone: string; display_name: string }>(
      "SELECT timezone, display_name FROM profiles WHERE id = ?",
      [guardianId]
    ),
    getCaregiverAvailability(caregiverId),
    dbQueryOne<{
      share_call_hours: number | boolean;
      call_window_start_hhmm: string;
      call_window_end_hhmm: string;
    }>("SELECT * FROM caregiver_availability WHERE user_id = ?", [guardianId]),
  ]);

  const cgTz = normalizeTimezone(cgProfile?.timezone || "Asia/Dhaka");
  const pTz = normalizeTimezone(parentProfile?.timezone || "Asia/Dhaka");

  if (!cgAvail.shareCallHours) {
    return {
      available: false,
      caregiverTimezone: cgTz,
      parentTimezone: pTz,
      overlapCaregiverLabel: null,
      overlapParentLabel: null,
      reasonEn:
        "Share your preferred call hours in Profile → Availability to calculate overlapping times.",
      reasonBn:
        "সুবিধাজনক সময় হিসাব করতে প্রোফাইল → সময়সূচী থেকে আপনার কল করার সময় শেয়ার করুন।",
    };
  }

  const pHasExplicit = Boolean(parentAvail?.share_call_hours);
  const pStartLocal = pHasExplicit
    ? hhmmToMinutes(parentAvail!.call_window_start_hhmm)
    : hhmmToMinutes("08:30");
  const pEndLocal = pHasExplicit
    ? hhmmToMinutes(parentAvail!.call_window_end_hhmm)
    : hhmmToMinutes("21:00");

  const cgStartLocal = hhmmToMinutes(cgAvail.callWindowStartHhmm);
  const cgEndLocal = hhmmToMinutes(cgAvail.callWindowEndHhmm);

  const cgOffset = getTzOffsetMinutes(now, cgTz);
  const pOffset = getTzOffsetMinutes(now, pTz);

  const overlapSteps: number[] = [];
  for (let utcMin = 0; utcMin < 1440; utcMin += 15) {
    const cgMin = ((utcMin + cgOffset) % 1440 + 1440) % 1440;
    const pMin = ((utcMin + pOffset) % 1440 + 1440) % 1440;
    const inCg =
      cgStartLocal <= cgEndLocal
        ? cgMin >= cgStartLocal && cgMin < cgEndLocal
        : cgMin >= cgStartLocal || cgMin < cgEndLocal;
    const inP =
      pStartLocal <= pEndLocal
        ? pMin >= pStartLocal && pMin < pEndLocal
        : pMin >= pStartLocal || pMin < pEndLocal;
    if (inCg && inP) overlapSteps.push(utcMin);
  }

  if (overlapSteps.length === 0) {
    return {
      available: false,
      caregiverTimezone: cgTz,
      parentTimezone: pTz,
      overlapCaregiverLabel: null,
      overlapParentLabel: null,
      reasonEn: `No overlapping call window found between your shared hours (${cgAvail.callWindowStartHhmm}–${cgAvail.callWindowEndHhmm} ${cgTz}) and ${parentProfile?.display_name || "parent"}'s daytime window (${pTz}).`,
      reasonBn: `আপনার নির্ধারিত সময় (${cgAvail.callWindowStartHhmm}–${cgAvail.callWindowEndHhmm}) এবং ${parentProfile?.display_name || "অভিভাবকের"} সময়ের সাথে কোনো মিল পাওয়া যায়নি।`,
    };
  }

  const startUtc = overlapSteps[0];
  const endUtc = overlapSteps[overlapSteps.length - 1] + 15;
  const cgRange = `${minutesToHhmm12(startUtc + cgOffset)} – ${minutesToHhmm12(endUtc + cgOffset)}`;
  const pRange = `${minutesToHhmm12(startUtc + pOffset)} – ${minutesToHhmm12(endUtc + pOffset)}`;

  return {
    available: true,
    caregiverTimezone: cgTz,
    parentTimezone: pTz,
    overlapCaregiverLabel: `${cgRange} (${cgTz})`,
    overlapParentLabel: `${pRange} (${pTz})`,
    reasonEn: pHasExplicit
      ? "Computed strictly from both your voluntarily shared call windows."
      : "Computed from your shared call window and standard parent daytime hours (8:30 AM–9:00 PM local).",
    reasonBn: pHasExplicit
      ? "আপনাদের দুজনের স্বেচ্ছায় দেওয়া কল সময়ের ভিত্তিতে হিসাব করা হয়েছে।"
      : "আপনার শেয়ার করা কল সময় এবং অভিভাবকের দিনের স্বাভাবিক সময়ের ভিত্তিতে হিসাব করা হয়েছে।",
  };
}
