import crypto from "node:crypto";
import type {
  AccountDeletionPreview,
  CaregiverAvailability,
  CaregiverProfileBundle,
  CaregiverRoleTemplate,
  ExtendedCaregiverProfile,
  ParentLinkDetail,
} from "@/lib/domain/caregiver-types";
import type { AuthProfile } from "@/lib/domain/types";
import { normalizeTimezone } from "@/lib/timezone";
import { AuthError, verifyPassword } from "./auth";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";
import {
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  parseJsonValue,
} from "./db";
import { publishRealtimeEvent } from "./realtime";

const ALLOWED_AVATAR_PREFIXES = [
  "data:image/jpeg;base64,",
  "data:image/jpg;base64,",
  "data:image/png;base64,",
  "data:image/webp;base64,",
];

function validateAvatarInput(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.length > 1_600_000) {
    throw new AuthError(
      "Avatar photo is too large (max ~1.2 MB). Please pick a smaller image.",
      413,
      "AVATAR_TOO_LARGE"
    );
  }
  if (
    !ALLOWED_AVATAR_PREFIXES.some((p) => trimmed.toLowerCase().startsWith(p))
  ) {
    throw new AuthError(
      "Avatar must be a PNG, JPG, or WEBP image.",
      400,
      "INVALID_AVATAR_FORMAT"
    );
  }
  return trimmed;
}

const DEFAULT_AVAILABILITY = (userId: string): CaregiverAvailability => ({
  userId,
  workStartHhmm: "09:00",
  workEndHhmm: "17:30",
  sleepStartHhmm: "23:00",
  sleepEndHhmm: "07:00",
  weekendDays: [0, 6],
  callWindowStartHhmm: "18:00",
  callWindowEndHhmm: "21:30",
  shareCallHours: false,
  temporaryAbsenceEnabled: false,
  absenceStartUtc: null,
  absenceEndUtc: null,
  absenceNote: "",
  backupContactUserId: null,
  backupContactName: "",
  backupContactPhone: "",
  updatedAtUtc: new Date().toISOString(),
});

export async function getExtendedProfile(
  userId: string
): Promise<ExtendedCaregiverProfile> {
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE id = ?",
    [userId]
  );
  if (!row) throw new AuthError("Profile not found.", 404);
  return {
    id: String(row.id),
    role: row.role === "guardian" ? "guardian" : "caregiver",
    displayName: String(row.display_name ?? ""),
    fullName: String(row.full_name ?? ""),
    relationshipLabel: String(row.relationship_label ?? ""),
    email: String(row.email ?? ""),
    emailVerified: Boolean(row.verified_email_at),
    phone: String(row.phone ?? ""),
    phoneVerified: Boolean(row.verified_phone_at),
    language: row.language === "bn" ? "bn" : "en",
    timezone: normalizeTimezone(String(row.timezone ?? "Asia/Dhaka")),
    avatarColor: String(row.avatar_color ?? "#FFF1E6"),
    avatarUrl: String(row.avatar_url ?? ""),
    city: String(row.city ?? ""),
    country: String(row.country ?? ""),
    lowDataMode: Boolean(row.low_data_mode),
    autoDownloadMedia:
      row.auto_download_media === undefined
        ? true
        : Boolean(row.auto_download_media),
    bengaliCalendarOptIn: Boolean(row.bengali_calendar_opt_in),
    ramadanRoutineOptIn: Boolean(row.ramadan_routine_opt_in),
    analyticsConsent: Boolean(row.analytics_consent),
    aiProcessingConsent:
      row.ai_processing_consent === undefined
        ? true
        : Boolean(row.ai_processing_consent),
    createdAt: String(row.created_at ?? ""),
  };
}

export async function getCaregiverAvailability(
  userId: string
): Promise<CaregiverAvailability> {
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM caregiver_availability WHERE user_id = ?",
    [userId]
  );
  if (!row) return DEFAULT_AVAILABILITY(userId);
  return {
    userId,
    workStartHhmm: String(row.work_start_hhmm ?? "09:00"),
    workEndHhmm: String(row.work_end_hhmm ?? "17:30"),
    sleepStartHhmm: String(row.sleep_start_hhmm ?? "23:00"),
    sleepEndHhmm: String(row.sleep_end_hhmm ?? "07:00"),
    weekendDays: parseJsonValue<number[]>(row.weekend_days_json, [0, 6]),
    callWindowStartHhmm: String(row.call_window_start_hhmm ?? "18:00"),
    callWindowEndHhmm: String(row.call_window_end_hhmm ?? "21:30"),
    shareCallHours: Boolean(row.share_call_hours),
    temporaryAbsenceEnabled: Boolean(row.temporary_absence_enabled),
    absenceStartUtc: (row.absence_start_utc as string | null) ?? null,
    absenceEndUtc: (row.absence_end_utc as string | null) ?? null,
    absenceNote: String(row.absence_note ?? ""),
    backupContactUserId: (row.backup_contact_user_id as string | null) ?? null,
    backupContactName: String(row.backup_contact_name ?? ""),
    backupContactPhone: String(row.backup_contact_phone ?? ""),
    updatedAtUtc: String(row.updated_at_utc ?? ""),
  };
}

export async function getCaregiverParentLinks(
  caregiverId: string
): Promise<ParentLinkDetail[]> {
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT g.*, fp.name AS pool_name,
            p.display_name AS guardian_display_name,
            p.full_name AS guardian_full_name,
            p.phone AS guardian_phone,
            p.timezone AS guardian_timezone,
            p.avatar_color AS guardian_avatar_color,
            c.relationship_label AS fallback_rel,
            c.display_name AS fallback_nick
     FROM guardian_sharing_grants g
     JOIN family_pools fp ON fp.id = g.pool_id
     JOIN profiles p ON p.id = g.guardian_id
     JOIN profiles c ON c.id = g.caregiver_id
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.caregiver_id = ?
     ORDER BY g.updated_at DESC`,
    [caregiverId]
  );

  return rows.map((r) => ({
    grantId: String(r.id),
    poolId: String(r.pool_id),
    poolName: String(r.pool_name ?? "Family Pool"),
    guardianId: String(r.guardian_id),
    guardianName: String(r.guardian_display_name ?? ""),
    guardianFullName: String(r.guardian_full_name ?? ""),
    guardianPhone: String(r.guardian_phone ?? ""),
    guardianTimezone: normalizeTimezone(
      String(r.guardian_timezone ?? "Asia/Dhaka")
    ),
    guardianAvatarColor: String(r.guardian_avatar_color ?? "#FFF1E6"),
    relationshipToParent:
      String(r.relationship_to_parent ?? "").trim() ||
      String(r.fallback_rel ?? "Family"),
    parentFacingNickname:
      String(r.parent_facing_nickname ?? "").trim() ||
      String(r.fallback_nick ?? ""),
    roleTemplate: (String(r.role_template ?? "co_caregiver") ||
      "co_caregiver") as CaregiverRoleTemplate,
    status: String(r.status) as "pending_approval" | "approved" | "revoked",
    connectedSinceUtc:
      r.status === "approved"
        ? ((r.connected_since_utc as string | null) ??
          (r.approved_at as string | null) ??
          null)
        : null,
    shareMedicines: Boolean(r.share_medicines),
    shareMeals: Boolean(r.share_meals),
    shareGames: Boolean(r.share_games),
    shareCheckIns: Boolean(r.share_check_ins),
    shareEmergency: Boolean(r.share_emergency),
    shareFinancial: Boolean(r.share_financial),
  }));
}

export async function getCaregiverProfileBundle(
  user: AuthProfile
): Promise<CaregiverProfileBundle> {
  const [profile, availability, parentLinks] = await Promise.all([
    getExtendedProfile(user.id),
    getCaregiverAvailability(user.id),
    getCaregiverParentLinks(user.id),
  ]);

  // Co-caregivers across all active pools the user belongs to
  const coRows = await dbQueryAll<Record<string, unknown>>(
    `SELECT DISTINCT p.id, p.display_name, p.full_name, p.phone, p.timezone,
            pm2.pool_id, fp.name AS pool_name
     FROM pool_memberships pm1
     JOIN pool_memberships pm2 ON pm2.pool_id = pm1.pool_id AND pm2.status = 'active'
     JOIN family_pools fp ON fp.id = pm2.pool_id
     JOIN profiles p ON p.id = pm2.user_id
     WHERE pm1.user_id = ? AND pm1.status = 'active'
       AND pm2.user_id <> ? AND pm2.member_role = 'caregiver'
     ORDER BY p.display_name ASC`,
    [user.id, user.id]
  );

  const sessRow = await dbQueryOne<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND expires_at > ?",
    [user.id, new Date().toISOString()]
  ).catch(() => ({ cnt: 1 }));

  const taskRow = await dbQueryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM care_tasks
     WHERE (owner_id = ? OR backup_id = ?) AND status IN ('open', 'assigned', 'accepted')`,
    [user.id, user.id]
  ).catch(() => ({ cnt: 0 }));

  const covRow = await dbQueryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM caregiver_coverage_requests
     WHERE (requester_id = ? OR assignee_id = ?) AND status IN ('pending', 'accepted')`,
    [user.id, user.id]
  ).catch(() => ({ cnt: 0 }));

  const invRow = await dbQueryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM pool_invitations
     WHERE inviter_id = ? AND status IN ('pending', 'awaiting_inviter_approval')`,
    [user.id]
  ).catch(() => ({ cnt: 0 }));

  return {
    profile,
    availability,
    parentLinks,
    coCaregivers: coRows.map((r) => ({
      userId: String(r.id),
      displayName: String(r.display_name ?? ""),
      fullName: String(r.full_name ?? ""),
      phone: String(r.phone ?? ""),
      timezone: normalizeTimezone(String(r.timezone ?? "Asia/Dhaka")),
      poolId: String(r.pool_id),
      poolName: String(r.pool_name ?? ""),
    })),
    activeSessionsCount: Math.max(1, Number(sessRow?.cnt ?? 1)),
    openTasksCount: Number(taskRow?.cnt ?? 0),
    pendingCoverageCount: Number(covRow?.cnt ?? 0),
    pendingInvitationsCount: Number(invRow?.cnt ?? 0),
  };
}

export async function updateCaregiverProfileExtended(
  user: AuthProfile,
  patch: {
    displayName?: string;
    fullName?: string;
    relationshipLabel?: string;
    language?: "en" | "bn";
    timezone?: string;
    phone?: string;
    avatarUrl?: string;
    city?: string;
    country?: string;
    lowDataMode?: boolean;
    autoDownloadMedia?: boolean;
    bengaliCalendarOptIn?: boolean;
    ramadanRoutineOptIn?: boolean;
    analyticsConsent?: boolean;
    aiProcessingConsent?: boolean;
  }
): Promise<ExtendedCaregiverProfile> {
  const existing = await getExtendedProfile(user.id);
  const nextAvatar = validateAvatarInput(patch.avatarUrl);
  const nextTz =
    patch.timezone !== undefined
      ? normalizeTimezone(patch.timezone)
      : existing.timezone;

  const nextPhone =
    patch.phone !== undefined ? patch.phone.trim().slice(0, 40) : existing.phone;
  const phoneChanged = nextPhone !== existing.phone;

  const nowIso = new Date().toISOString();
  await dbExecute(
    `UPDATE profiles
     SET display_name = ?,
         full_name = ?,
         relationship_label = ?,
         language = ?,
         timezone = ?,
         phone = ?,
         verified_phone_at = CASE WHEN ? THEN NULL ELSE verified_phone_at END,
         avatar_url = ?,
         city = ?,
         country = ?,
         low_data_mode = ?,
         auto_download_media = ?,
         bengali_calendar_opt_in = ?,
         ramadan_routine_opt_in = ?,
         analytics_consent = ?,
         ai_processing_consent = ?,
         updated_at = ?
     WHERE id = ?`,
    [
      patch.displayName?.trim() || existing.displayName,
      patch.fullName?.trim() || existing.fullName,
      patch.relationshipLabel !== undefined
        ? patch.relationshipLabel.trim().slice(0, 60)
        : existing.relationshipLabel,
      patch.language ?? existing.language,
      nextTz,
      nextPhone,
      phoneChanged,
      nextAvatar !== undefined ? nextAvatar : existing.avatarUrl,
      patch.city !== undefined ? patch.city.trim().slice(0, 80) : existing.city,
      patch.country !== undefined
        ? patch.country.trim().slice(0, 80)
        : existing.country,
      patch.lowDataMode !== undefined ? patch.lowDataMode : existing.lowDataMode,
      patch.autoDownloadMedia !== undefined
        ? patch.autoDownloadMedia
        : existing.autoDownloadMedia,
      patch.bengaliCalendarOptIn !== undefined
        ? patch.bengaliCalendarOptIn
        : existing.bengaliCalendarOptIn,
      patch.ramadanRoutineOptIn !== undefined
        ? patch.ramadanRoutineOptIn
        : existing.ramadanRoutineOptIn,
      patch.analyticsConsent !== undefined
        ? patch.analyticsConsent
        : existing.analyticsConsent,
      patch.aiProcessingConsent !== undefined
        ? patch.aiProcessingConsent
        : existing.aiProcessingConsent,
      nowIso,
      user.id,
    ]
  );

  return getExtendedProfile(user.id);
}

export async function upsertCaregiverAvailability(
  user: AuthProfile,
  input: Partial<Omit<CaregiverAvailability, "userId" | "updatedAtUtc">>
): Promise<CaregiverAvailability> {
  const cur = await getCaregiverAvailability(user.id);
  const next: CaregiverAvailability = {
    userId: user.id,
    workStartHhmm: input.workStartHhmm ?? cur.workStartHhmm,
    workEndHhmm: input.workEndHhmm ?? cur.workEndHhmm,
    sleepStartHhmm: input.sleepStartHhmm ?? cur.sleepStartHhmm,
    sleepEndHhmm: input.sleepEndHhmm ?? cur.sleepEndHhmm,
    weekendDays: input.weekendDays ?? cur.weekendDays,
    callWindowStartHhmm: input.callWindowStartHhmm ?? cur.callWindowStartHhmm,
    callWindowEndHhmm: input.callWindowEndHhmm ?? cur.callWindowEndHhmm,
    shareCallHours:
      input.shareCallHours !== undefined
        ? input.shareCallHours
        : cur.shareCallHours,
    temporaryAbsenceEnabled:
      input.temporaryAbsenceEnabled !== undefined
        ? input.temporaryAbsenceEnabled
        : cur.temporaryAbsenceEnabled,
    absenceStartUtc:
      input.absenceStartUtc !== undefined
        ? input.absenceStartUtc
        : cur.absenceStartUtc,
    absenceEndUtc:
      input.absenceEndUtc !== undefined
        ? input.absenceEndUtc
        : cur.absenceEndUtc,
    absenceNote:
      input.absenceNote !== undefined
        ? input.absenceNote.trim().slice(0, 200)
        : cur.absenceNote,
    backupContactUserId:
      input.backupContactUserId !== undefined
        ? input.backupContactUserId
        : cur.backupContactUserId,
    backupContactName:
      input.backupContactName !== undefined
        ? input.backupContactName.trim().slice(0, 80)
        : cur.backupContactName,
    backupContactPhone:
      input.backupContactPhone !== undefined
        ? input.backupContactPhone.trim().slice(0, 40)
        : cur.backupContactPhone,
    updatedAtUtc: new Date().toISOString(),
  };

  await dbExecute(
    `INSERT INTO caregiver_availability (
      user_id, work_start_hhmm, work_end_hhmm, sleep_start_hhmm, sleep_end_hhmm,
      weekend_days_json, call_window_start_hhmm, call_window_end_hhmm, share_call_hours,
      temporary_absence_enabled, absence_start_utc, absence_end_utc, absence_note,
      backup_contact_user_id, backup_contact_name, backup_contact_phone, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET
      work_start_hhmm = excluded.work_start_hhmm,
      work_end_hhmm = excluded.work_end_hhmm,
      sleep_start_hhmm = excluded.sleep_start_hhmm,
      sleep_end_hhmm = excluded.sleep_end_hhmm,
      weekend_days_json = excluded.weekend_days_json,
      call_window_start_hhmm = excluded.call_window_start_hhmm,
      call_window_end_hhmm = excluded.call_window_end_hhmm,
      share_call_hours = excluded.share_call_hours,
      temporary_absence_enabled = excluded.temporary_absence_enabled,
      absence_start_utc = excluded.absence_start_utc,
      absence_end_utc = excluded.absence_end_utc,
      absence_note = excluded.absence_note,
      backup_contact_user_id = excluded.backup_contact_user_id,
      backup_contact_name = excluded.backup_contact_name,
      backup_contact_phone = excluded.backup_contact_phone,
      updated_at_utc = excluded.updated_at_utc`,
    [
      next.userId,
      next.workStartHhmm,
      next.workEndHhmm,
      next.sleepStartHhmm,
      next.sleepEndHhmm,
      JSON.stringify(next.weekendDays),
      next.callWindowStartHhmm,
      next.callWindowEndHhmm,
      next.shareCallHours,
      next.temporaryAbsenceEnabled,
      next.absenceStartUtc,
      next.absenceEndUtc,
      next.absenceNote,
      next.backupContactUserId,
      next.backupContactName,
      next.backupContactPhone,
      next.updatedAtUtc,
    ]
  );

  return getCaregiverAvailability(user.id);
}

export async function updateParentLinkDetails(
  caregiver: AuthProfile,
  guardianId: string,
  patch: {
    relationshipToParent?: string;
    parentFacingNickname?: string;
  }
): Promise<ParentLinkDetail> {
  if (caregiver.role !== "caregiver") {
    throw new AuthError("Caregiver role required.", 403, "ROLE_FORBIDDEN");
  }
  const existing = await dbQueryOne<Record<string, unknown>>(
    `SELECT g.* FROM guardian_sharing_grants g
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.caregiver_id = ? AND g.guardian_id = ?
     LIMIT 1`,
    [caregiver.id, guardianId]
  );
  if (!existing) {
    throw new AuthError("Parent link not found.", 404, "LINK_NOT_FOUND");
  }

  const nextRel =
    patch.relationshipToParent !== undefined
      ? patch.relationshipToParent.trim().slice(0, 60)
      : String(existing.relationship_to_parent ?? "");
  const nextNick =
    patch.parentFacingNickname !== undefined
      ? patch.parentFacingNickname.trim().slice(0, 60)
      : String(existing.parent_facing_nickname ?? "");

  await dbExecute(
    `UPDATE guardian_sharing_grants
     SET relationship_to_parent = ?, parent_facing_nickname = ?, updated_at = ?
     WHERE id = ?`,
    [nextRel, nextNick, new Date().toISOString(), String(existing.id)]
  );

  const links = await getCaregiverParentLinks(caregiver.id);
  const updated = links.find((l) => l.guardianId === guardianId);
  if (!updated) throw new AuthError("Parent link not found.", 404);
  return updated;
}

export async function unlinkParentLink(
  caregiver: AuthProfile,
  guardianId: string
): Promise<{ unlinkedGuardianId: string; leftPool: boolean }> {
  if (caregiver.role !== "caregiver") {
    throw new AuthError("Caregiver role required.", 403, "ROLE_FORBIDDEN");
  }
  const nowIso = new Date().toISOString();

  const result = await dbTransaction(async (tx) => {
    const grant = await tx.queryOne<{ id: string; pool_id: string }>(
      `SELECT id, pool_id FROM guardian_sharing_grants
       WHERE caregiver_id = ? AND guardian_id = ?`,
      [caregiver.id, guardianId]
    );
    if (!grant) {
      throw new AuthError("Parent link not found.", 404, "LINK_NOT_FOUND");
    }

    await tx.execute(
      `UPDATE guardian_sharing_grants
       SET status = 'revoked', revoked_at = ?, updated_at = ?
       WHERE id = ?`,
      [nowIso, nowIso, grant.id]
    );

    // Reassign any open tasks owned by this caregiver for this guardian back to unassigned/open
    await tx.execute(
      `UPDATE care_tasks
       SET owner_id = NULL, status = 'open', updated_at_utc = ?
       WHERE guardian_id = ? AND owner_id = ? AND status IN ('assigned', 'accepted')`,
      [nowIso, guardianId, caregiver.id]
    );

    // Cancel pending/accepted coverage for this guardian by/for this caregiver
    await tx.execute(
      `UPDATE caregiver_coverage_requests
       SET status = 'cancelled', responded_at_utc = ?
       WHERE guardian_id = ? AND (requester_id = ? OR assignee_id = ?) AND status IN ('pending', 'accepted')`,
      [nowIso, guardianId, caregiver.id, caregiver.id]
    );

    // Purge unread notifications for this guardian
    await tx.execute(
      `DELETE FROM notifications WHERE recipient_id = ? AND guardian_id = ?`,
      [caregiver.id, guardianId]
    );

    // Check if any other non-revoked parent link remains in this pool
    const remaining = await tx.queryOne<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM guardian_sharing_grants
       WHERE pool_id = ? AND caregiver_id = ? AND status <> 'revoked'`,
      [grant.pool_id, caregiver.id]
    );
    let leftPool = false;
    if (Number(remaining?.cnt ?? 0) === 0) {
      await tx.execute(
        `UPDATE pool_memberships SET status = 'left', left_at = ?
         WHERE pool_id = ? AND user_id = ? AND status = 'active'`,
        [nowIso, grant.pool_id, caregiver.id]
      );
      leftPool = true;
    }

    return { unlinkedGuardianId: guardianId, leftPool };
  });

  await publishRealtimeEvent([caregiver.id, guardianId], "consent_updated", {
    guardianId,
    status: "revoked",
  });

  return result;
}

export async function exportCaregiverScopedData(user: AuthProfile) {
  const [profile, availability, parentLinks, notifications, tasks, sentNudges] =
    await Promise.all([
      getExtendedProfile(user.id),
      getCaregiverAvailability(user.id),
      getCaregiverParentLinks(user.id),
      dbQueryAll<Record<string, unknown>>(
        "SELECT id, category, priority, title_en, body_en, created_at_utc, read_at_utc FROM notifications WHERE recipient_id = ? ORDER BY created_at_utc DESC LIMIT 200",
        [user.id]
      ),
      dbQueryAll<Record<string, unknown>>(
        "SELECT id, guardian_id, title, category, status, due_local_date, timezone, created_at_utc FROM care_tasks WHERE owner_id = ? OR created_by = ? ORDER BY created_at_utc DESC LIMIT 200",
        [user.id, user.id]
      ).catch(() => []),
      dbQueryAll<Record<string, unknown>>(
        "SELECT id, guardian_id, preset_key, message_en, created_at_utc FROM caregiver_nudges WHERE sender_id = ? ORDER BY created_at_utc DESC LIMIT 200",
        [user.id]
      ).catch(() => []),
    ]);

  return {
    exportedAtUtc: new Date().toISOString(),
    scopeNotice:
      "Contains only your own Caregiver account profile, availability, parent link metadata, notifications, tasks, and sent nudges. Other people's private health records are excluded.",
    profile: {
      ...profile,
      avatarUrl: profile.avatarUrl ? "[attached-image-redacted-from-json]" : "",
    },
    availability,
    parentLinks,
    notifications,
    careTasks: tasks,
    sentNudges,
  };
}

export async function getAccountDeletionPreview(
  user: AuthProfile
): Promise<AccountDeletionPreview> {
  const links = await getCaregiverParentLinks(user.id);
  const activeLinks = links.filter((l) => l.status !== "revoked");
  const tasksRow = await dbQueryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM care_tasks
     WHERE owner_id = ? AND status IN ('assigned', 'accepted')`,
    [user.id]
  ).catch(() => ({ cnt: 0 }));
  const covRow = await dbQueryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM caregiver_coverage_requests
     WHERE (requester_id = ? OR assignee_id = ?) AND status IN ('pending', 'accepted')`,
    [user.id, user.id]
  ).catch(() => ({ cnt: 0 }));
  const expRow = await dbQueryOne<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM family_expenses WHERE payer_id = ?`,
    [user.id]
  ).catch(() => ({ cnt: 0 }));

  const linkedParentsCount = activeLinks.length;
  const openOwnedTasksCount = Number(tasksRow?.cnt ?? 0);
  const activeCoverageCount = Number(covRow?.cnt ?? 0);
  const expenseEntriesCount = Number(expRow?.cnt ?? 0);

  return {
    linkedParentsCount,
    openOwnedTasksCount,
    activeCoverageCount,
    expenseEntriesCount,
    impactSummaryEn: [
      `Your name, contact details, photo, sessions, availability and personal notification preferences will be erased. Shared family records you created (tasks, SOS notes) stay with the family, labelled "Former family member".`,
      linkedParentsCount > 0
        ? `You will be unlinked from ${linkedParentsCount} parent connection(s). Their own health records, medicines and memories will NOT be erased.`
        : "You currently have no active parent links.",
      openOwnedTasksCount > 0
        ? `${openOwnedTasksCount} open task(s) assigned to you will be returned to unassigned so other family members can cover them.`
        : "No open care tasks need handover.",
      activeCoverageCount > 0
        ? `${activeCoverageCount} coverage request(s) involving you will be cancelled.`
        : "No pending coverage requests are affected.",
    ],
    impactSummaryBn: [
      `আপনার নাম, যোগাযোগের তথ্য, ছবি, সেশন, সময়সূচী ও ব্যক্তিগত নোটিফিকেশন সেটিংস মুছে যাবে। আপনার তৈরি পারিবারিক রেকর্ড (কাজ, SOS নোট) পরিবারের কাছে "পূর্বের পরিবারের সদস্য" নামে থাকবে।`,
      linkedParentsCount > 0
        ? `${linkedParentsCount} জন অভিভাবকের সাথে আপনার সংযোগ বিচ্ছিন্ন হবে। তাঁদের ওষুধ, খাবার বা কোনো ব্যক্তিগত রেকর্ড মুছবে না।`
        : "আপনার বর্তমানে কোনো সক্রিয় অভিভাবক সংযোগ নেই।",
      openOwnedTasksCount > 0
        ? `আপনার দায়িত্বে থাকা ${openOwnedTasksCount}টি অসম্পূর্ণ কাজ 'অনির্ধারিত' হিসেবে পরিবারে ফিরিয়ে দেওয়া হবে।`
        : "কোনো অসম্পূর্ণ দায়িত্ব হস্তান্তরের প্রয়োজন নেই।",
      activeCoverageCount > 0
        ? `আপনার সাথে যুক্ত ${activeCoverageCount}টি কভারেজ অনুরোধ বাতিল হবে।`
        : "কোনো সক্রিয় কভারেজ অনুরোধ প্রভাবিত হবে না।",
    ],
  };
}

export async function deleteCaregiverAccountSafely(
  user: AuthProfile,
  input: { password?: string; confirmPhrase: string }
): Promise<{ deleted: true }> {
  // Phase 8: this endpoint is caregiver-only. A parent calling it previously
  // cascaded away their own medicines, meals, SOS history and memories.
  if (user.role !== "caregiver") {
    throw new AuthError("Only caregiver accounts can be deleted here.", 403);
  }
  if (input.confirmPhrase.trim().toUpperCase() !== "DELETE") {
    throw new AuthError(
      "Type DELETE to confirm permanent account deletion.",
      400,
      "CONFIRMATION_REQUIRED"
    );
  }

  // Reauthenticate: local password hash, or Supabase Auth password check
  const authRow = await dbQueryOne<{ password_hash?: string | null; email: string }>(
    "SELECT password_hash, email FROM profiles WHERE id = ?",
    [user.id]
  );
  if (isSupabaseServerConfigured()) {
    const probe = createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await probe.auth.signInWithPassword({
      email: authRow?.email || user.email,
      password: input.password ?? "",
    });
    if (error) {
      throw new AuthError(
        "Password verification failed. Please enter your current password.",
        401,
        "REAUTH_FAILED"
      );
    }
  } else if (
    !authRow?.password_hash ||
    !input.password ||
    !verifyPassword(input.password, authRow.password_hash)
  ) {
    throw new AuthError(
      "Password verification failed. Please enter your current password.",
      401,
      "REAUTH_FAILED"
    );
  }

  const nowIso = new Date().toISOString();
  await dbTransaction(async (tx) => {
    // 1. Preserve parents' & family's shared records — hand back owned tasks & cancel coverage
    await tx.execute(
      `UPDATE care_tasks SET owner_id = NULL, status = 'open', updated_at_utc = ?
       WHERE owner_id = ? AND status IN ('assigned', 'accepted')`,
      [nowIso, user.id]
    );
    await tx.execute(
      `UPDATE care_tasks SET backup_id = NULL WHERE backup_id = ?`,
      [user.id]
    );
    await tx.execute(
      `UPDATE caregiver_coverage_requests SET status = 'cancelled', responded_at_utc = ?
       WHERE (requester_id = ? OR assignee_id = ?) AND status IN ('pending', 'accepted')`,
      [nowIso, user.id, user.id]
    );

    // 2. Revoke grants & leave pools without deleting any family_pool that still has guardians
    await tx.execute(
      `UPDATE guardian_sharing_grants SET status = 'revoked', revoked_at = ?, updated_at = ?
       WHERE caregiver_id = ?`,
      [nowIso, nowIso, user.id]
    );
    await tx.execute(
      `UPDATE pool_memberships SET status = 'left', left_at = ?
       WHERE user_id = ? AND status = 'active'`,
      [nowIso, user.id]
    );

    // 3. Reassign family_pools.created_by if this caregiver originally created a pool.
    //    Pools are never deleted here: they may hold a parent's historical records.
    const ownedPools = await tx.queryAll<{ id: string }>(
      "SELECT id FROM family_pools WHERE created_by = ?",
      [user.id]
    );
    for (const p of ownedPools) {
      const otherMember = await tx.queryOne<{ user_id: string }>(
        "SELECT user_id FROM pool_memberships WHERE pool_id = ? AND user_id <> ? AND status = 'active' LIMIT 1",
        [p.id, user.id]
      );
      if (otherMember) {
        await tx.execute("UPDATE family_pools SET created_by = ? WHERE id = ?", [
          otherMember.user_id,
          p.id,
        ]);
      }
    }

    // 4. Delete the caregiver's own private data
    await tx.execute("DELETE FROM sessions WHERE user_id = ?", [user.id]);
    await tx.execute("DELETE FROM push_subscriptions WHERE user_id = ?", [user.id]);
    await tx.execute("DELETE FROM notifications WHERE recipient_id = ?", [user.id]);
    for (const sql of [
      "DELETE FROM caregiver_availability WHERE user_id = ?",
      "DELETE FROM notification_preferences WHERE caregiver_id = ?",
      "DELETE FROM consented_analytics_events WHERE user_id = ?",
    ]) {
      await tx.execute(sql, [user.id]);
    }

    // 5. Tombstone (anonymize) the profile instead of DELETE. ~80 foreign keys
    //    reference profiles(id) ON DELETE CASCADE; a hard delete erased tasks,
    //    SOS audit events, nudges and inventory history that belong to the
    //    parent and siblings. Shared records now show "Former family member".
    await tx.execute(
      `UPDATE profiles SET
         email = ?, full_name = 'Former family member', display_name = 'Former family member',
         relationship_label = '', phone = '', verified_phone_at = NULL,
         password_hash = ?, avatar_url = '', city = '', country = '',
         analytics_consent = FALSE, deleted_at = ?, updated_at = ?
       WHERE id = ?`,
      [
        `deleted+${user.id}@deleted.shongi.invalid`,
        `deleted:${crypto.randomBytes(16).toString("hex")}`,
        nowIso,
        nowIso,
        user.id,
      ]
    );
  });

  // 6. Hosted: block future Supabase sign-ins for this identity (best effort).
  if (isSupabaseServerConfigured()) {
    try {
      const admin = createSupabaseAdminClient();
      await admin.auth.admin.updateUserById(user.id, { ban_duration: "876000h" });
    } catch {
      // Session lookups already reject profiles with deleted_at set.
    }
  }

  return { deleted: true };
}

export async function submitCaregiverFeedback(
  user: AuthProfile,
  input: { category: string; message: string }
): Promise<{ id: string; createdAtUtc: string }> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO caregiver_feedback (id, user_id, category, message, created_at_utc)
     VALUES (?, ?, ?, ?, ?)`,
    [id, user.id, input.category.slice(0, 40), input.message.trim().slice(0, 1200), nowIso]
  );
  return { id, createdAtUtc: nowIso };
}
