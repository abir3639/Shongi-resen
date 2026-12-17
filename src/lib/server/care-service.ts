import crypto from "node:crypto";
import type {
  AuthProfile,
  CaregiverOverviewPayload,
  CaregiverParentSummary,
  CaregiverTimelineEvent,
  CheckInRecord,
  DoseOccurrence,
  DoseStatus,
  FamilyPool,
  GameSession,
  GuardianSharingGrant,
  GuardianTodayPayload,
  InvitationPreview,
  MealAdequacy,
  MealLog,
  MealSlot,
  MedicationSchedule,
  PoolInvitation,
  PoolMembership,
  SharingCategory,
  SosIncident,
  UserRole,
} from "@/lib/domain/types";
import type { MedicineScheduleType } from "@/lib/domain/medicine-types";
import { shouldGenerateOccurrenceOnDate } from "@/lib/medicines/scheduler";
import {
  deriveDoseState,
  getLastNDatesInTimezone,
  getLocalDateInTimezone,
  isGameActivelyPlaying,
  localDateTimeToUtcIso,
  normalizeTimezone,
} from "@/lib/timezone";
import {
  AuthError,
  checkRateLimit,
  generateInviteCode,
  generateOpaqueToken,
  hashSecret,
  normalizeInviteCode,
} from "./auth";
import {
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  parseJsonValue,
  type DbClient,
} from "./db";
import {
  cancelStaleNotificationsForTarget,
  createAndDispatchNotification,
  getNotificationPreferences,
  listNotificationsForUser,
} from "./push";
import { publishRealtimeEvent } from "./realtime";
import {
  getActiveSosForGuardian,
  getLatestHeartRateForGuardian,
  listActiveSosForCaregiver,
  listRecentSosForCaregiver,
  listRecentSosForGuardian,
} from "./sos-service";

export function assertGuardian(profile: AuthProfile) {
  if (profile.role !== "guardian") {
    throw new AuthError(
      "Only Guardian (parent) accounts can perform this action.",
      403,
      "FORBIDDEN_ROLE"
    );
  }
}

export function assertCaregiver(profile: AuthProfile) {
  if (profile.role !== "caregiver") {
    throw new AuthError(
      "Only Caregiver (family supporter) accounts can access this view.",
      403,
      "FORBIDDEN_ROLE"
    );
  }
}

export async function getApprovedCaregiversForGuardian(
  guardianId: string,
  category?: SharingCategory
): Promise<string[]> {
  const catCol =
    category === "medicines"
      ? "g.share_medicines"
      : category === "meals"
        ? "g.share_meals"
        : category === "games"
          ? "g.share_games"
          : category === "check_ins"
            ? "g.share_check_ins"
            : category === "emergency"
              ? "g.share_emergency"
              : null;

  const sql = `
    SELECT DISTINCT g.caregiver_id
    FROM guardian_sharing_grants g
    JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
    JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
    WHERE g.guardian_id = ? AND g.status = 'approved'
    ${catCol ? `AND ${catCol} = TRUE` : ""}
  `;
  const rows = await dbQueryAll<{ caregiver_id: string }>(sql, [guardianId]);
  return rows.map((r) => r.caregiver_id);
}

export async function getUserActivePool(userId: string): Promise<{
  pool: FamilyPool | null;
  memberships: PoolMembership[];
}> {
  const membership = await dbQueryOne<{ pool_id: string }>(
    "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
    [userId]
  );
  if (!membership) return { pool: null, memberships: [] };

  const poolRow = await dbQueryOne<{
    id: string;
    name: string;
    created_by: string;
    created_at: string;
  }>("SELECT * FROM family_pools WHERE id = ?", [membership.pool_id]);
  if (!poolRow) return { pool: null, memberships: [] };

  const memberRows = await dbQueryAll<{
    id: string;
    pool_id: string;
    user_id: string;
    member_role: UserRole;
    status: "active" | "left" | "removed";
    joined_at: string;
    display_name: string;
    full_name: string;
    relationship_label: string;
    timezone: string;
    avatar_color: string;
  }>(
    `SELECT pm.*, p.display_name, p.full_name, p.relationship_label, p.timezone, p.avatar_color
     FROM pool_memberships pm
     JOIN profiles p ON p.id = pm.user_id
     WHERE pm.pool_id = ? AND pm.status = 'active'
     ORDER BY pm.joined_at ASC`,
    [poolRow.id]
  );

  return {
    pool: {
      id: poolRow.id,
      name: poolRow.name,
      createdBy: poolRow.created_by,
      createdAt: poolRow.created_at,
    },
    memberships: memberRows.map((m) => ({
      id: m.id,
      poolId: m.pool_id,
      userId: m.user_id,
      memberRole: m.member_role,
      status: m.status,
      joinedAt: m.joined_at,
      displayName: m.display_name,
      fullName: m.full_name,
      relationshipLabel: m.relationship_label,
      timezone: m.timezone,
      avatarColor: m.avatar_color,
    })),
  };
}

export async function createFamilyPool(
  user: AuthProfile,
  poolName: string
): Promise<FamilyPool> {
  const cleanName = poolName.trim() || `${user.displayName}'s Family Pool`;
  const nowIso = new Date().toISOString();

  return dbTransaction(async (tx) => {
    const existing = await tx.queryOne<{ pool_id: string }>(
      "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active'",
      [user.id]
    );
    if (existing) {
      throw new AuthError(
        "You already belong to an active Family Pool.",
        409,
        "ALREADY_IN_POOL"
      );
    }

    const poolId = crypto.randomUUID();
    await tx.execute(
      "INSERT INTO family_pools (id, name, created_by, created_at) VALUES (?, ?, ?, ?)",
      [poolId, cleanName, user.id, nowIso]
    );

    await tx.execute(
      `INSERT INTO pool_memberships (id, pool_id, user_id, member_role, status, joined_at)
       VALUES (?, ?, ?, ?, 'active', ?)`,
      [crypto.randomUUID(), poolId, user.id, user.role, nowIso]
    );

    return {
      id: poolId,
      name: cleanName,
      createdBy: user.id,
      createdAt: nowIso,
    };
  });
}

export async function leaveFamilyPool(user: AuthProfile): Promise<void> {
  const nowIso = new Date().toISOString();
  const affectedUserIds = await dbTransaction(async (tx) => {
    const active = await tx.queryOne<{ id: string; pool_id: string }>(
      "SELECT id, pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active'",
      [user.id]
    );
    if (!active) {
      throw new AuthError("No active Family Pool membership found.", 404);
    }

    await tx.execute(
      "UPDATE pool_memberships SET status = 'left', left_at = ? WHERE id = ?",
      [nowIso, active.id]
    );

    // Immediately revoke all sharing grants involving this user
    if (user.role === "guardian") {
      await tx.execute(
        "UPDATE guardian_sharing_grants SET status = 'revoked', revoked_at = ?, updated_at = ? WHERE pool_id = ? AND guardian_id = ?",
        [nowIso, nowIso, active.pool_id, user.id]
      );
    } else {
      await tx.execute(
        "UPDATE guardian_sharing_grants SET status = 'revoked', revoked_at = ?, updated_at = ? WHERE pool_id = ? AND caregiver_id = ?",
        [nowIso, nowIso, active.pool_id, user.id]
      );
    }

    const rows = await tx.queryAll<{ user_id: string }>(
      "SELECT user_id FROM pool_memberships WHERE pool_id = ? AND status = 'active'",
      [active.pool_id]
    );
    return rows.map((r) => r.user_id);
  });

  await publishRealtimeEvent(
    [...affectedUserIds, user.id],
    "pool_membership_changed",
    {
      userId: user.id,
      action: "left",
    }
  );
}

interface InvitationRow extends Record<string, unknown> {
  id: string;
  pool_id: string;
  inviter_id: string;
  intended_role: UserRole;
  relationship_hint: string;
  invitee_name_hint: string;
  is_bound: number | boolean;
  status: PoolInvitation["status"];
  claimed_by: string | null;
  claimed_at: string | null;
  accepted_by: string | null;
  accepted_at: string | null;
  expires_at: string;
  created_at: string;
}

function mapInvitationRow(r: InvitationRow): PoolInvitation {
  const effectiveStatus =
    (r.status === "pending" || r.status === "awaiting_inviter_approval") &&
    Date.parse(r.expires_at) <= Date.now()
      ? "expired"
      : r.status;
  return {
    id: r.id,
    poolId: r.pool_id,
    poolName: typeof r.pool_name === "string" ? r.pool_name : undefined,
    inviterId: r.inviter_id,
    inviterName: typeof r.inviter_name === "string" ? r.inviter_name : undefined,
    intendedRole: r.intended_role,
    relationshipHint: r.relationship_hint ?? "",
    inviteeNameHint: r.invitee_name_hint ?? "",
    isBound: Boolean(r.is_bound),
    status: effectiveStatus,
    claimedBy: r.claimed_by,
    claimedByName:
      typeof r.claimed_by_name === "string" ? r.claimed_by_name : null,
    claimedByRelationship:
      typeof r.claimed_by_relationship === "string"
        ? r.claimed_by_relationship
        : null,
    claimedAt: r.claimed_at,
    acceptedBy: r.accepted_by,
    acceptedAt: r.accepted_at,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
  };
}

export async function listPoolInvitations(
  userId: string
): Promise<PoolInvitation[]> {
  const membership = await dbQueryOne<{ pool_id: string }>(
    "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
    [userId]
  );
  if (!membership) return [];

  const rows = await dbQueryAll<InvitationRow>(
    `SELECT i.*, fp.name AS pool_name, inv.display_name AS inviter_name,
            cl.display_name AS claimed_by_name, cl.relationship_label AS claimed_by_relationship
     FROM pool_invitations i
     JOIN family_pools fp ON fp.id = i.pool_id
     JOIN profiles inv ON inv.id = i.inviter_id
     LEFT JOIN profiles cl ON cl.id = i.claimed_by
     WHERE i.pool_id = ?
     ORDER BY i.created_at DESC
     LIMIT 30`,
    [membership.pool_id]
  );

  return rows.map(mapInvitationRow);
}

export async function createPoolInvitation(
  inviter: AuthProfile,
  input: {
    intendedRole: UserRole;
    relationshipHint?: string;
    inviteeNameHint?: string;
    isBound?: boolean;
    expiresInHours?: number;
    poolNameIfCreating?: string;
  }
): Promise<{
  invitation: PoolInvitation;
  rawToken: string;
  rawCode: string;
}> {
  const now = new Date();
  const nowIso = now.toISOString();
  const ttlHours = Math.min(168, Math.max(1, input.expiresInHours ?? 72));
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();

  const rawToken = generateOpaqueToken(24);
  const rawCode = generateInviteCode();
  const tokenHash = hashSecret(rawToken);
  const codeHash = hashSecret(normalizeInviteCode(rawCode));

  const invitation = await dbTransaction(async (tx) => {
    let membership = await tx.queryOne<{ pool_id: string }>(
      "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
      [inviter.id]
    );

    if (!membership) {
      const poolId = crypto.randomUUID();
      const poolName =
        input.poolNameIfCreating?.trim() ||
        `${inviter.displayName}'s Family Care`;
      await tx.execute(
        "INSERT INTO family_pools (id, name, created_by, created_at) VALUES (?, ?, ?, ?)",
        [poolId, poolName, inviter.id, nowIso]
      );
      await tx.execute(
        `INSERT INTO pool_memberships (id, pool_id, user_id, member_role, status, joined_at)
         VALUES (?, ?, ?, ?, 'active', ?)`,
        [crypto.randomUUID(), poolId, inviter.id, inviter.role, nowIso]
      );
      membership = { pool_id: poolId };
    }

    const invId = crypto.randomUUID();
    await tx.execute(
      `INSERT INTO pool_invitations (
        id, pool_id, inviter_id, intended_role, relationship_hint, invitee_name_hint,
        is_bound, token_hash, code_hash, status, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        invId,
        membership.pool_id,
        inviter.id,
        input.intendedRole,
        (input.relationshipHint ?? "").trim(),
        (input.inviteeNameHint ?? "").trim(),
        Boolean(input.isBound),
        tokenHash,
        codeHash,
        expiresAt,
        nowIso,
      ]
    );

    const row = await tx.queryOne<InvitationRow>(
      `SELECT i.*, fp.name AS pool_name, inv.display_name AS inviter_name
       FROM pool_invitations i
       JOIN family_pools fp ON fp.id = i.pool_id
       JOIN profiles inv ON inv.id = i.inviter_id
       WHERE i.id = ?`,
      [invId]
    );
    return mapInvitationRow(row!);
  });

  return { invitation, rawToken, rawCode };
}

export async function previewInvitation(input: {
  token?: string;
  code?: string;
}): Promise<InvitationPreview> {
  const tokenClean = input.token?.trim();
  const codeClean = input.code ? normalizeInviteCode(input.code) : "";
  if (!tokenClean && !codeClean) {
    throw new AuthError("Invitation token or code is required.", 400);
  }

  const rl = await checkRateLimit(
    `invite-preview:${tokenClean ? hashSecret(tokenClean).slice(0, 12) : codeClean}`,
    30,
    300
  );
  if (!rl.allowed) {
    throw new AuthError("Too many lookup attempts. Please wait.", 429);
  }

  const row = await dbQueryOne<{
    id: string;
    intended_role: UserRole;
    relationship_hint: string;
    invitee_name_hint: string;
    is_bound: number | boolean;
    status: PoolInvitation["status"];
    expires_at: string;
    pool_name: string;
    inviter_name: string;
    inviter_relationship: string;
  }>(
    `SELECT i.id, i.intended_role, i.relationship_hint, i.invitee_name_hint,
            i.is_bound, i.status, i.expires_at,
            fp.name AS pool_name, inv.full_name AS inviter_name,
            inv.relationship_label AS inviter_relationship
     FROM pool_invitations i
     JOIN family_pools fp ON fp.id = i.pool_id
     JOIN profiles inv ON inv.id = i.inviter_id
     WHERE ${tokenClean ? "i.token_hash = ?" : "i.code_hash = ?"}
     LIMIT 1`,
    [tokenClean ? hashSecret(tokenClean) : hashSecret(codeClean)]
  );

  if (!row) {
    throw new AuthError(
      "Invitation not found or invalid.",
      404,
      "INVITE_NOT_FOUND"
    );
  }

  const expired = Date.parse(row.expires_at) <= Date.now();
  return {
    id: row.id,
    poolName: row.pool_name,
    inviterName: row.inviter_name,
    inviterRelationship: row.inviter_relationship ?? "",
    intendedRole: row.intended_role,
    relationshipHint: row.relationship_hint ?? "",
    inviteeNameHint: row.invitee_name_hint ?? "",
    isBound: Boolean(row.is_bound),
    status: expired && row.status === "pending" ? "expired" : row.status,
    expiresAt: row.expires_at,
    expired,
  };
}

async function createPendingGrantsForNewMember(
  tx: DbClient,
  poolId: string,
  newUserId: string,
  newUserRole: UserRole,
  nowIso: string
): Promise<void> {
  const others = await tx.queryAll<{ user_id: string; member_role: UserRole }>(
    "SELECT user_id, member_role FROM pool_memberships WHERE pool_id = ? AND status = 'active' AND user_id <> ?",
    [poolId, newUserId]
  );

  for (const other of others) {
    if (newUserRole === "caregiver" && other.member_role === "guardian") {
      await tx.execute(
        `INSERT INTO guardian_sharing_grants (
          id, pool_id, guardian_id, caregiver_id, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending_approval', ?, ?)
        ON CONFLICT (pool_id, guardian_id, caregiver_id) DO NOTHING`,
        [crypto.randomUUID(), poolId, other.user_id, newUserId, nowIso, nowIso]
      );
    } else if (newUserRole === "guardian" && other.member_role === "caregiver") {
      await tx.execute(
        `INSERT INTO guardian_sharing_grants (
          id, pool_id, guardian_id, caregiver_id, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending_approval', ?, ?)
        ON CONFLICT (pool_id, guardian_id, caregiver_id) DO NOTHING`,
        [crypto.randomUUID(), poolId, newUserId, other.user_id, nowIso, nowIso]
      );
    }
  }
}

export async function redeemInvitation(
  user: AuthProfile,
  input: { token?: string; code?: string }
): Promise<{
  outcome: "accepted" | "awaiting_inviter_approval";
  invitationId: string;
  poolId: string;
  poolName: string;
}> {
  const tokenClean = input.token?.trim();
  const codeClean = input.code ? normalizeInviteCode(input.code) : "";
  if (!tokenClean && !codeClean) {
    throw new AuthError("Invitation token or code is required.", 400);
  }

  const rl = await checkRateLimit(`invite-redeem:${user.id}`, 10, 300);
  if (!rl.allowed) {
    throw new AuthError(
      `Too many code attempts. Please wait ${rl.retryAfterSeconds}s.`,
      429,
      "RATE_LIMITED"
    );
  }

  const result = await dbTransaction(async (tx) => {
    const inv = await tx.queryOne<{
      id: string;
      pool_id: string;
      inviter_id: string;
      intended_role: UserRole;
      is_bound: number | boolean;
      status: PoolInvitation["status"];
      claimed_by: string | null;
      expires_at: string;
      pool_name: string;
    }>(
      `SELECT i.*, fp.name AS pool_name
       FROM pool_invitations i
       JOIN family_pools fp ON fp.id = i.pool_id
       WHERE ${tokenClean ? "i.token_hash = ?" : "i.code_hash = ?"}
       LIMIT 1`,
      [tokenClean ? hashSecret(tokenClean) : hashSecret(codeClean)]
    );

    if (!inv) {
      throw new AuthError(
        "Invitation code or link is invalid.",
        404,
        "INVITE_NOT_FOUND"
      );
    }

    if (inv.inviter_id === user.id) {
      throw new AuthError(
        "You cannot accept your own invitation.",
        400,
        "SELF_JOIN"
      );
    }

    if (inv.status === "revoked") {
      throw new AuthError("This invitation was revoked.", 410, "INVITE_REVOKED");
    }

    if (inv.status === "accepted" || inv.status === "declined") {
      throw new AuthError(
        "This invitation has already been used.",
        409,
        "INVITE_USED"
      );
    }

    if (Date.parse(inv.expires_at) <= Date.now()) {
      await tx.execute(
        "UPDATE pool_invitations SET status = 'expired' WHERE id = ?",
        [inv.id]
      );
      throw new AuthError("This invitation has expired.", 410, "INVITE_EXPIRED");
    }

    if (inv.intended_role !== user.role) {
      throw new AuthError(
        `This invite is for a ${inv.intended_role === "guardian" ? "Parent (Guardian)" : "Caregiver"}. You are signed in as a ${user.role}.`,
        403,
        "ROLE_MISMATCH"
      );
    }

    const samePoolMembership = await tx.queryOne<{ id: string; pool_id: string }>(
      "SELECT id, pool_id FROM pool_memberships WHERE user_id = ? AND pool_id = ? AND status = 'active' LIMIT 1",
      [user.id, inv.pool_id]
    );
    if (samePoolMembership) {
      throw new AuthError(
        "You are already a member of this Family Pool.",
        409,
        "DUPLICATE_MEMBERSHIP"
      );
    }

    // Caregivers may belong to multiple households (e.g. mother in Dhaka & father in a separate household).
    // Guardians remain scoped to one active household pool at a time.
    if (user.role === "guardian") {
      const otherMembership = await tx.queryOne<{ id: string; pool_id: string }>(
        "SELECT id, pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
        [user.id]
      );
      if (otherMembership) {
        throw new AuthError(
          "Leave your current Family Pool before joining another one.",
          409,
          "ALREADY_IN_ANOTHER_POOL"
        );
      }
    }

    const nowIso = new Date().toISOString();

    if (!inv.is_bound) {
      if (
        inv.status === "awaiting_inviter_approval" &&
        inv.claimed_by &&
        inv.claimed_by !== user.id
      ) {
        throw new AuthError(
          "This invite link has already been claimed by another person.",
          409,
          "ALREADY_CLAIMED"
        );
      }

      await tx.execute(
        `UPDATE pool_invitations
         SET status = 'awaiting_inviter_approval', claimed_by = ?, claimed_at = ?
         WHERE id = ?`,
        [user.id, nowIso, inv.id]
      );

      return {
        outcome: "awaiting_inviter_approval" as const,
        invitationId: inv.id,
        poolId: inv.pool_id,
        poolName: inv.pool_name,
        inviterId: inv.inviter_id,
      };
    }

    await tx.execute(
      `INSERT INTO pool_memberships (id, pool_id, user_id, member_role, status, joined_at)
       VALUES (?, ?, ?, ?, 'active', ?)
       ON CONFLICT (pool_id, user_id) DO UPDATE SET
         status = 'active', member_role = excluded.member_role, left_at = NULL, joined_at = excluded.joined_at`,
      [crypto.randomUUID(), inv.pool_id, user.id, user.role, nowIso]
    );

    await tx.execute(
      `UPDATE pool_invitations
       SET status = 'accepted', accepted_by = ?, accepted_at = ?
       WHERE id = ?`,
      [user.id, nowIso, inv.id]
    );

    await createPendingGrantsForNewMember(
      tx,
      inv.pool_id,
      user.id,
      user.role,
      nowIso
    );

    return {
      outcome: "accepted" as const,
      invitationId: inv.id,
      poolId: inv.pool_id,
      poolName: inv.pool_name,
      inviterId: inv.inviter_id,
    };
  });

  if (result.outcome === "awaiting_inviter_approval") {
    await createAndDispatchNotification({
      recipientId: result.inviterId,
      category: "invites",
      priority: "routine",
      titleEn: `${user.fullName} requested to join ${result.poolName}`,
      titleBn: `${user.fullName} ${result.poolName}-এ যোগ দিতে চান`,
      bodyEn: "Review and confirm their join request before sharing begins.",
      bodyBn: "তথ্য শেয়ার শুরু করার আগে অনুগ্রহ করে তাঁদের অনুরোধ নিশ্চিত করুন।",
      deepLink: "/connect",
      dedupeKey: `invite-claim:${result.invitationId}`,
    });
  } else {
    await createAndDispatchNotification({
      recipientId: result.inviterId,
      category: "invites",
      priority: "routine",
      titleEn: `${user.fullName} joined ${result.poolName}`,
      titleBn: `${user.fullName} ${result.poolName}-এ যোগ দিয়েছেন`,
      bodyEn: "Each parent chooses what health categories to share.",
      bodyBn: "প্রতিটি অভিভাবক কী তথ্য শেয়ার করবেন তা আলাদাভাবে ঠিক করবেন।",
      deepLink: "/connect",
      dedupeKey: `invite-accept:${result.invitationId}`,
    });
  }

  await publishRealtimeEvent([result.inviterId, user.id], "invitation_updated", {
    invitationId: result.invitationId,
    status: result.outcome,
    poolId: result.poolId,
  });

  return {
    outcome: result.outcome,
    invitationId: result.invitationId,
    poolId: result.poolId,
    poolName: result.poolName,
  };
}

export async function confirmInvitationClaim(
  inviter: AuthProfile,
  invitationId: string,
  approve: boolean
): Promise<PoolInvitation> {
  const result = await dbTransaction(async (tx) => {
    const inv = await tx.queryOne<{
      id: string;
      pool_id: string;
      inviter_id: string;
      intended_role: UserRole;
      status: PoolInvitation["status"];
      claimed_by: string | null;
      expires_at: string;
    }>("SELECT * FROM pool_invitations WHERE id = ?", [invitationId]);

    if (!inv) throw new AuthError("Invitation not found.", 404);
    if (inv.inviter_id !== inviter.id) {
      throw new AuthError("Only the inviter can confirm this join.", 403);
    }
    if (inv.status !== "awaiting_inviter_approval" || !inv.claimed_by) {
      throw new AuthError("Invitation is not awaiting confirmation.", 409);
    }

    const nowIso = new Date().toISOString();
    if (!approve) {
      await tx.execute(
        "UPDATE pool_invitations SET status = 'declined' WHERE id = ?",
        [inv.id]
      );
      return { inv, approved: false, claimedBy: inv.claimed_by };
    }

    const claimer = await tx.queryOne<{ id: string; role: UserRole }>(
      "SELECT id, role FROM profiles WHERE id = ?",
      [inv.claimed_by]
    );
    if (!claimer || claimer.role !== inv.intended_role) {
      throw new AuthError("Claimer role no longer matches.", 400);
    }

    await tx.execute(
      `INSERT INTO pool_memberships (id, pool_id, user_id, member_role, status, joined_at)
       VALUES (?, ?, ?, ?, 'active', ?)
       ON CONFLICT (pool_id, user_id) DO UPDATE SET
         status = 'active', member_role = excluded.member_role, left_at = NULL, joined_at = excluded.joined_at`,
      [crypto.randomUUID(), inv.pool_id, claimer.id, claimer.role, nowIso]
    );

    await tx.execute(
      `UPDATE pool_invitations
       SET status = 'accepted', accepted_by = ?, accepted_at = ?
       WHERE id = ?`,
      [claimer.id, nowIso, inv.id]
    );

    await createPendingGrantsForNewMember(
      tx,
      inv.pool_id,
      claimer.id,
      claimer.role,
      nowIso
    );
    return { inv, approved: true, claimedBy: claimer.id };
  });

  if (result.claimedBy) {
    await createAndDispatchNotification({
      recipientId: result.claimedBy,
      category: "invites",
      priority: "routine",
      titleEn: result.approved
        ? `${inviter.fullName} confirmed your join request`
        : `Join request was declined`,
      titleBn: result.approved
        ? `${inviter.fullName} আপনার যোগদানের অনুরোধ নিশ্চিত করেছেন`
        : `যোগদানের অনুরোধ গৃহীত হয়নি`,
      bodyEn: result.approved
        ? "You are now in the Family Pool. Parents approve sharing categories next."
        : "You can request a new invitation if needed.",
      bodyBn: result.approved
        ? "আপনি এখন ফ্যামিলি পুলে যুক্ত হয়েছেন। এরপর অভিভাবক অনুমোদন দেবেন।"
        : "প্রয়োজনে নতুন আমন্ত্রণ নিতে পারেন।",
      deepLink: "/",
      dedupeKey: `invite-confirm:${invitationId}:${result.approved}`,
    });
    await publishRealtimeEvent(
      [inviter.id, result.claimedBy],
      "invitation_updated",
      {
        invitationId,
        approved: result.approved,
      }
    );
  }

  const updatedList = await listPoolInvitations(inviter.id);
  return updatedList.find((i) => i.id === invitationId)!;
}

export async function resendInvitation(
  inviter: AuthProfile,
  invitationId: string
): Promise<{ invitation: PoolInvitation; rawToken: string; rawCode: string }> {
  const rawToken = generateOpaqueToken(24);
  const rawCode = generateInviteCode();
  const nextExpiry = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

  await dbTransaction(async (tx) => {
    const inv = await tx.queryOne<{
      id: string;
      inviter_id: string;
      status: string;
    }>("SELECT id, inviter_id, status FROM pool_invitations WHERE id = ?", [
      invitationId,
    ]);
    if (!inv) throw new AuthError("Invitation not found.", 404);
    if (inv.inviter_id !== inviter.id) {
      throw new AuthError("Only the inviter can resend.", 403);
    }
    if (inv.status === "accepted" || inv.status === "revoked") {
      throw new AuthError(
        "Cannot resend a completed or revoked invitation.",
        409
      );
    }

    await tx.execute(
      `UPDATE pool_invitations
       SET token_hash = ?, code_hash = ?, status = 'pending',
           claimed_by = NULL, claimed_at = NULL, expires_at = ?
       WHERE id = ?`,
      [
        hashSecret(rawToken),
        hashSecret(normalizeInviteCode(rawCode)),
        nextExpiry,
        invitationId,
      ]
    );
  });

  const updated = (await listPoolInvitations(inviter.id)).find(
    (i) => i.id === invitationId
  )!;
  return { invitation: updated, rawToken, rawCode };
}

export async function revokeInvitation(
  inviter: AuthProfile,
  invitationId: string
): Promise<void> {
  const inv = await dbQueryOne<{
    id: string;
    inviter_id: string;
    claimed_by: string | null;
  }>("SELECT id, inviter_id, claimed_by FROM pool_invitations WHERE id = ?", [
    invitationId,
  ]);
  if (!inv) throw new AuthError("Invitation not found.", 404);
  if (inv.inviter_id !== inviter.id) {
    throw new AuthError("Only the inviter can revoke.", 403);
  }
  await dbExecute(
    "UPDATE pool_invitations SET status = 'revoked' WHERE id = ?",
    [invitationId]
  );
  if (inv.claimed_by) {
    await publishRealtimeEvent([inv.claimed_by], "invitation_updated", {
      invitationId,
      status: "revoked",
    });
  }
}

export async function declineInvitation(
  user: AuthProfile,
  input: { token?: string; code?: string }
): Promise<void> {
  const tokenClean = input.token?.trim();
  const codeClean = input.code ? normalizeInviteCode(input.code) : "";
  if (!tokenClean && !codeClean) {
    throw new AuthError("Token or code required.", 400);
  }
  const inv = await dbQueryOne<{
    id: string;
    inviter_id: string;
    status: string;
  }>(
    `SELECT id, inviter_id, status FROM pool_invitations
     WHERE ${tokenClean ? "token_hash = ?" : "code_hash = ?"} LIMIT 1`,
    [tokenClean ? hashSecret(tokenClean) : hashSecret(codeClean)]
  );
  if (!inv) throw new AuthError("Invitation not found.", 404);
  if (inv.inviter_id === user.id) {
    throw new AuthError("Use revoke for your own invitation.", 400);
  }
  if (inv.status === "pending" || inv.status === "awaiting_inviter_approval") {
    await dbExecute(
      "UPDATE pool_invitations SET status = 'declined' WHERE id = ?",
      [inv.id]
    );
    await publishRealtimeEvent([inv.inviter_id], "invitation_updated", {
      invitationId: inv.id,
      status: "declined",
    });
  }
}

interface GrantRow extends Record<string, unknown> {
  id: string;
  pool_id: string;
  guardian_id: string;
  caregiver_id: string;
  status: GuardianSharingGrant["status"];
  share_medicines: number | boolean;
  share_meals: number | boolean;
  share_games: number | boolean;
  share_check_ins: number | boolean;
  share_emergency: number | boolean;
  approved_at: string | null;
  revoked_at: string | null;
  updated_at: string;
}

function mapGrantRow(r: GrantRow): GuardianSharingGrant {
  return {
    id: r.id,
    poolId: r.pool_id,
    guardianId: r.guardian_id,
    caregiverId: r.caregiver_id,
    caregiverName:
      typeof r.caregiver_name === "string" ? r.caregiver_name : undefined,
    caregiverRelationship:
      typeof r.caregiver_relationship === "string"
        ? r.caregiver_relationship
        : undefined,
    caregiverTimezone:
      typeof r.caregiver_timezone === "string"
        ? r.caregiver_timezone
        : undefined,
    guardianName:
      typeof r.guardian_name === "string" ? r.guardian_name : undefined,
    guardianRelationship:
      typeof r.guardian_relationship === "string"
        ? r.guardian_relationship
        : undefined,
    guardianTimezone:
      typeof r.guardian_timezone === "string"
        ? r.guardian_timezone
        : undefined,
    status: r.status,
    shareMedicines: Boolean(r.share_medicines),
    shareMeals: Boolean(r.share_meals),
    shareGames: Boolean(r.share_games),
    shareCheckIns: Boolean(r.share_check_ins),
    shareEmergency: Boolean(r.share_emergency),
    approvedAt: r.approved_at,
    revokedAt: r.revoked_at,
    updatedAt: r.updated_at,
  };
}

export async function listGrantsForUser(
  user: AuthProfile
): Promise<GuardianSharingGrant[]> {
  const whereCol =
    user.role === "guardian" ? "g.guardian_id = ?" : "g.caregiver_id = ?";
  const rows = await dbQueryAll<GrantRow>(
    `SELECT g.*,
            c.full_name AS caregiver_name, c.relationship_label AS caregiver_relationship, c.timezone AS caregiver_timezone,
            p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.timezone AS guardian_timezone
     FROM guardian_sharing_grants g
     JOIN profiles c ON c.id = g.caregiver_id
     JOIN profiles p ON p.id = g.guardian_id
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE ${whereCol}
     ORDER BY g.updated_at DESC`,
    [user.id]
  );
  return rows.map(mapGrantRow);
}

export async function updateGuardianGrant(
  guardian: AuthProfile,
  grantId: string,
  patch: {
    status?: "approved" | "revoked";
    shareMedicines?: boolean;
    shareMeals?: boolean;
    shareGames?: boolean;
    shareCheckIns?: boolean;
    shareEmergency?: boolean;
    shareFinancial?: boolean;
    roleTemplate?: string;
  }
): Promise<GuardianSharingGrant> {
  assertGuardian(guardian);
  const nowIso = new Date().toISOString();

  const { updated, wasRevoked } = await dbTransaction(async (tx) => {
    const existing = await tx.queryOne<GrantRow>(
      "SELECT * FROM guardian_sharing_grants WHERE id = ?",
      [grantId]
    );

    if (!existing) throw new AuthError("Sharing grant not found.", 404);
    if (existing.guardian_id !== guardian.id) {
      throw new AuthError(
        "Only this Guardian can manage their sharing grant.",
        403
      );
    }

    const nextStatus = patch.status ?? existing.status;
    const nextMed =
      patch.shareMedicines !== undefined
        ? Boolean(patch.shareMedicines)
        : Boolean(existing.share_medicines);
    const nextMeals =
      patch.shareMeals !== undefined
        ? Boolean(patch.shareMeals)
        : Boolean(existing.share_meals);
    const nextGames =
      patch.shareGames !== undefined
        ? Boolean(patch.shareGames)
        : Boolean(existing.share_games);
    const nextCheck =
      patch.shareCheckIns !== undefined
        ? Boolean(patch.shareCheckIns)
        : Boolean(existing.share_check_ins);
    const nextEmerg =
      patch.shareEmergency !== undefined
        ? Boolean(patch.shareEmergency)
        : Boolean(existing.share_emergency);
    const nextFinancial =
      patch.shareFinancial !== undefined
        ? Boolean(patch.shareFinancial)
        : Boolean((existing as Record<string, unknown>).share_financial);
    const nextRoleTemplate =
      patch.roleTemplate ||
      String((existing as Record<string, unknown>).role_template || "co_caregiver");

    const approvedAt =
      nextStatus === "approved"
        ? existing.approved_at ?? nowIso
        : existing.approved_at;
    const connectedSince =
      nextStatus === "approved"
        ? ((existing as Record<string, unknown>).connected_since_utc as string | null) ??
          approvedAt ??
          nowIso
        : ((existing as Record<string, unknown>).connected_since_utc as string | null) ??
          null;
    const revokedAt = nextStatus === "revoked" ? nowIso : null;

    await tx.execute(
      `UPDATE guardian_sharing_grants
       SET status = ?, share_medicines = ?, share_meals = ?, share_games = ?,
           share_check_ins = ?, share_emergency = ?, share_financial = ?,
           role_template = ?, connected_since_utc = ?,
           approved_at = ?, revoked_at = ?, updated_at = ?
       WHERE id = ?`,
      [
        nextStatus,
        nextMed,
        nextMeals,
        nextGames,
        nextCheck,
        nextEmerg,
        nextFinancial,
        nextRoleTemplate,
        connectedSince,
        approvedAt,
        revokedAt,
        nowIso,
        grantId,
      ]
    );

    // If revoked or specific categories disabled, purge unread notifications for those categories
    if (nextStatus === "revoked") {
      await tx.execute(
        "DELETE FROM notifications WHERE recipient_id = ? AND guardian_id = ? AND category <> 'invites'",
        [existing.caregiver_id, guardian.id]
      );
    } else {
      const disabledCats: string[] = [];
      if (!nextMed) disabledCats.push("'medicines'");
      if (!nextMeals) disabledCats.push("'meals'");
      if (!nextGames) disabledCats.push("'games'");
      if (!nextCheck) disabledCats.push("'check_ins'");
      if (!nextEmerg) disabledCats.push("'sos'");
      if (disabledCats.length > 0) {
        await tx.execute(
          `DELETE FROM notifications WHERE recipient_id = ? AND guardian_id = ? AND category IN (${disabledCats.join(",")})`,
          [existing.caregiver_id, guardian.id]
        );
      }
    }

    const row = await tx.queryOne<GrantRow>(
      `SELECT g.*,
              c.full_name AS caregiver_name, c.relationship_label AS caregiver_relationship, c.timezone AS caregiver_timezone,
              p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.timezone AS guardian_timezone
       FROM guardian_sharing_grants g
       JOIN profiles c ON c.id = g.caregiver_id
       JOIN profiles p ON p.id = g.guardian_id
       WHERE g.id = ?`,
      [grantId]
    );

    return {
      updated: mapGrantRow(row!),
      wasRevoked: nextStatus === "revoked",
    };
  });

  if (wasRevoked) {
    await publishRealtimeEvent(
      [updated.caregiverId, guardian.id],
      "grant_revoked",
      {
        grantId,
        guardianId: guardian.id,
        caregiverId: updated.caregiverId,
      }
    );
  } else {
    if (updated.status === "approved") {
      await createAndDispatchNotification({
        recipientId: updated.caregiverId,
        category: "invites",
        priority: "routine",
        titleEn: `${guardian.displayName} updated sharing preferences`,
        titleBn: `${guardian.displayName} তথ্য শেয়ার করার অনুমতি আপডেট করেছেন`,
        bodyEn: "You can now view approved updates in Caregiver overview.",
        bodyBn: "অনুমোদিত আপডেটগুলো এখন কেয়ারগিভার ড্যাশবোর্ডে দেখতে পারবেন।",
        deepLink: "/caregiver",
      });
    }
    await publishRealtimeEvent(
      [updated.caregiverId, guardian.id],
      "grant_updated",
      {
        grantId,
        guardianId: guardian.id,
        status: updated.status,
      }
    );
  }

  return updated;
}

export async function ensureDoseOccurrencesForDate(
  guardianId: string,
  guardianTz: string,
  localDate: string
): Promise<DoseOccurrence[]> {
  const tz = normalizeTimezone(guardianTz);
  const nowIso = new Date().toISOString();

  const activeSchedules = await dbQueryAll<{
    id: string;
    label: string;
    generic_name: string;
    dosage: string;
    instructions: string;
    reminder_time: string;
    strip_image: string;
    schedule_type: string | null;
    weekdays_json: string | number[] | null;
    start_date: string | null;
    end_date: string | null;
    skip_elapsed_on_start: number | boolean | null;
    course_status: string | null;
  }>(
    "SELECT * FROM medication_schedules WHERE guardian_id = ? AND active = TRUE ORDER BY reminder_time ASC",
    [guardianId]
  );

  for (const sched of activeSchedules) {
    const allowed = shouldGenerateOccurrenceOnDate({
      localDate,
      scheduleType: (sched.schedule_type as MedicineScheduleType) || "daily",
      startDate: sched.start_date ? String(sched.start_date).slice(0, 10) : null,
      endDate: sched.end_date ? String(sched.end_date).slice(0, 10) : null,
      weekdays: parseJsonValue<number[] | null>(sched.weekdays_json, null),
      reminderTime: sched.reminder_time,
      timezone: tz,
      skipElapsedOnStart: Boolean(sched.skip_elapsed_on_start),
      courseStatus: sched.course_status ?? "active",
    });
    if (!allowed) continue;

    const scheduledForUtc = localDateTimeToUtcIso(
      localDate,
      sched.reminder_time,
      tz
    );
    await dbExecute(
      `INSERT INTO dose_occurrences (
        id, schedule_id, guardian_id, local_date, scheduled_time, scheduled_for_utc,
        label_snapshot, generic_name_snapshot, dosage_snapshot, instructions_snapshot,
        strip_image_snapshot, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)
      ON CONFLICT (schedule_id, local_date) DO NOTHING`,
      [
        crypto.randomUUID(),
        sched.id,
        guardianId,
        localDate,
        sched.reminder_time,
        scheduledForUtc,
        sched.label,
        sched.generic_name,
        sched.dosage,
        sched.instructions,
        sched.strip_image,
        nowIso,
        nowIso,
      ]
    );
  }

  return listDoseOccurrencesForDate(guardianId, localDate);
}

interface DoseRow extends Record<string, unknown> {
  id: string;
  schedule_id: string | null;
  guardian_id: string;
  local_date: string;
  scheduled_time: string;
  scheduled_for_utc: string;
  label_snapshot: string;
  generic_name_snapshot: string;
  dosage_snapshot: string;
  instructions_snapshot: string;
  strip_image_snapshot: string;
  status: DoseStatus;
  snoozed_until_utc: string | null;
  confirmed_at_utc: string | null;
  confirmed_source: string | null;
  updated_at: string;
}

function mapDoseRow(r: DoseRow): DoseOccurrence {
  const occ: DoseOccurrence = {
    id: r.id,
    scheduleId: r.schedule_id,
    guardianId: r.guardian_id,
    localDate: r.local_date,
    scheduledTime: r.scheduled_time,
    scheduledForUtc: r.scheduled_for_utc,
    labelSnapshot: r.label_snapshot,
    genericNameSnapshot: r.generic_name_snapshot,
    dosageSnapshot: r.dosage_snapshot,
    instructionsSnapshot: r.instructions_snapshot,
    stripImageSnapshot: r.strip_image_snapshot,
    status: r.status,
    snoozedUntilUtc: r.snoozed_until_utc,
    confirmedAtUtc: r.confirmed_at_utc,
    confirmedSource: r.confirmed_source,
    updatedAt: r.updated_at,
  };
  occ.derivedState = deriveDoseState(occ);
  return occ;
}

export async function listDoseOccurrencesForDate(
  guardianId: string,
  localDate: string
): Promise<DoseOccurrence[]> {
  const rows = await dbQueryAll<DoseRow>(
    "SELECT * FROM dose_occurrences WHERE guardian_id = ? AND local_date = ? ORDER BY scheduled_time ASC",
    [guardianId, localDate]
  );
  return rows.map(mapDoseRow);
}

export async function listMedicationSchedules(
  guardianId: string
): Promise<MedicationSchedule[]> {
  const rows = await dbQueryAll<{
    id: string;
    guardian_id: string;
    label: string;
    generic_name: string;
    dosage: string;
    instructions: string;
    reminder_time: string;
    strip_image: string;
    child_voice_script_bn: string;
    recorded_audio_url: string | null;
    active: number | boolean;
    created_at: string;
  }>(
    "SELECT * FROM medication_schedules WHERE guardian_id = ? AND active = TRUE ORDER BY reminder_time ASC",
    [guardianId]
  );
  return rows.map((r) => ({
    id: r.id,
    guardianId: r.guardian_id,
    label: r.label,
    genericName: r.generic_name,
    dosage: r.dosage,
    instructions: r.instructions,
    reminderTime: r.reminder_time,
    stripImage: r.strip_image,
    childVoiceScriptBn: r.child_voice_script_bn,
    recordedAudioUrl: r.recorded_audio_url,
    active: Boolean(r.active),
    createdAt: r.created_at,
  }));
}

export async function createMedicationSchedule(
  guardian: AuthProfile,
  input: {
    label: string;
    genericName?: string;
    dosage?: string;
    instructions?: string;
    reminderTime: string;
    stripImage?: string;
    childVoiceScriptBn?: string;
  }
): Promise<MedicationSchedule> {
  assertGuardian(guardian);
  const id = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const label = input.label.trim();
  const genericName = (input.genericName ?? "").trim() || label;
  const dosage = (input.dosage ?? "").trim() || "1 tablet";
  const instructions = (input.instructions ?? "").trim();
  const stripImage = input.stripImage || "/images/med-strip-bp.jpg";
  const childVoiceScriptBn =
    input.childVoiceScriptBn?.trim() ||
    `${guardian.displayName}, এখন ${label} খাওয়ার সময় হয়েছে।`;

  await dbExecute(
    `INSERT INTO medication_schedules (
      id, guardian_id, label, generic_name, dosage, instructions, reminder_time,
      strip_image, child_voice_script_bn, active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
    [
      id,
      guardian.id,
      label,
      genericName,
      dosage,
      instructions,
      input.reminderTime,
      stripImage,
      childVoiceScriptBn,
      nowIso,
    ]
  );

  // Generate today's occurrence immediately
  const todayLocal = getLocalDateInTimezone(now, guardian.timezone);
  await ensureDoseOccurrencesForDate(guardian.id, guardian.timezone, todayLocal);

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "medicines"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "medication_updated", {
    guardianId: guardian.id,
    scheduleId: id,
  });

  return {
    id,
    guardianId: guardian.id,
    label,
    genericName,
    dosage,
    instructions,
    reminderTime: input.reminderTime,
    stripImage,
    childVoiceScriptBn,
    recordedAudioUrl: null,
    active: true,
    createdAt: nowIso,
  };
}

export async function updateMedicationSchedule(
  guardian: AuthProfile,
  scheduleId: string,
  patch: {
    label?: string;
    genericName?: string;
    dosage?: string;
    instructions?: string;
    reminderTime?: string;
    recordedAudioUrl?: string | null;
  }
): Promise<MedicationSchedule> {
  assertGuardian(guardian);
  const existing = await dbQueryOne<{
    id: string;
    guardian_id: string;
    label: string;
    generic_name: string;
    dosage: string;
    instructions: string;
    reminder_time: string;
    strip_image: string;
    child_voice_script_bn: string;
    recorded_audio_url: string | null;
    active: number | boolean;
    created_at: string;
  }>(
    "SELECT * FROM medication_schedules WHERE id = ? AND guardian_id = ?",
    [scheduleId, guardian.id]
  );
  if (!existing) throw new AuthError("Medication schedule not found.", 404);

  const nextLabel = patch.label?.trim() || existing.label;
  const nextGeneric = patch.genericName?.trim() ?? existing.generic_name;
  const nextDosage = patch.dosage?.trim() ?? existing.dosage;
  const nextInstructions = patch.instructions?.trim() ?? existing.instructions;
  const nextTime = patch.reminderTime ?? existing.reminder_time;
  const nextAudio =
    patch.recordedAudioUrl !== undefined
      ? patch.recordedAudioUrl
      : existing.recorded_audio_url;

  await dbExecute(
    `UPDATE medication_schedules
     SET label = ?, generic_name = ?, dosage = ?, instructions = ?, reminder_time = ?, recorded_audio_url = ?
     WHERE id = ?`,
    [
      nextLabel,
      nextGeneric,
      nextDosage,
      nextInstructions,
      nextTime,
      nextAudio,
      scheduleId,
    ]
  );

  // Only update today's UNCONFIRMED occurrence snapshot so historical confirmed doses stay immutable
  const todayLocal = getLocalDateInTimezone(new Date(), guardian.timezone);
  const newUtc = localDateTimeToUtcIso(todayLocal, nextTime, guardian.timezone);
  await dbExecute(
    `UPDATE dose_occurrences
     SET label_snapshot = ?, generic_name_snapshot = ?, dosage_snapshot = ?,
         instructions_snapshot = ?, scheduled_time = ?, scheduled_for_utc = ?, updated_at = ?
     WHERE schedule_id = ? AND local_date = ? AND status = 'scheduled'`,
    [
      nextLabel,
      nextGeneric,
      nextDosage,
      nextInstructions,
      nextTime,
      newUtc,
      new Date().toISOString(),
      scheduleId,
      todayLocal,
    ]
  );

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "medicines"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "medication_updated", {
    guardianId: guardian.id,
    scheduleId,
  });

  return {
    id: existing.id,
    guardianId: existing.guardian_id,
    label: nextLabel,
    genericName: nextGeneric,
    dosage: nextDosage,
    instructions: nextInstructions,
    reminderTime: nextTime,
    stripImage: existing.strip_image,
    childVoiceScriptBn: existing.child_voice_script_bn,
    recordedAudioUrl: nextAudio,
    active: Boolean(existing.active),
    createdAt: existing.created_at,
  };
}

export async function archiveMedicationSchedule(
  guardian: AuthProfile,
  scheduleId: string
): Promise<void> {
  assertGuardian(guardian);
  const now = new Date();
  const nowIso = now.toISOString();
  const res = await dbExecute(
    "UPDATE medication_schedules SET active = FALSE, archived_at = ? WHERE id = ? AND guardian_id = ?",
    [nowIso, scheduleId, guardian.id]
  );

  if (res.rowCount === 0) {
    throw new AuthError("Medication schedule not found.", 404);
  }

  // Remove today's unconfirmed future occurrence only; preserve all confirmed/historical records!
  const todayLocal = getLocalDateInTimezone(now, guardian.timezone);
  await dbExecute(
    "DELETE FROM dose_occurrences WHERE schedule_id = ? AND local_date = ? AND status = 'scheduled'",
    [scheduleId, todayLocal]
  );

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "medicines"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "medication_updated", {
    guardianId: guardian.id,
    scheduleId,
  });
}

export async function performDoseAction(
  guardian: AuthProfile,
  occurrenceId: string,
  input: {
    action: "take" | "skip" | "snooze" | "undo";
    snoozeMinutes?: number;
    reason?: string;
    source?: "guardian_tap" | "guardian_voice" | "guardian_correction";
    idempotencyKey?: string;
  }
): Promise<DoseOccurrence> {
  assertGuardian(guardian);
  const now = new Date();
  const nowIso = now.toISOString();

  const { occurrence, changed, previousStatus } = await dbTransaction(
    async (tx) => {
      // Idempotency check prevents duplicate confirmations on double-taps/retries
      if (input.idempotencyKey) {
        const dup = await tx.queryOne<DoseRow>(
          "SELECT * FROM dose_occurrences WHERE guardian_id = ? AND idempotency_key = ? LIMIT 1",
          [guardian.id, input.idempotencyKey]
        );
        if (dup) {
          return {
            occurrence: mapDoseRow(dup),
            changed: false,
            previousStatus: dup.status,
          };
        }
      }

      const row = await tx.queryOne<DoseRow>(
        "SELECT * FROM dose_occurrences WHERE id = ? AND guardian_id = ?",
        [occurrenceId, guardian.id]
      );
      if (!row) throw new AuthError("Dose occurrence not found.", 404);

      const prevStatus = row.status;

      if (input.action === "snooze") {
        if (row.status === "taken") {
          throw new AuthError(
            "Cannot snooze a dose that is already confirmed taken.",
            409
          );
        }
        const mins = Math.min(180, Math.max(5, input.snoozeMinutes ?? 15));
        const snoozeUntil = new Date(
          now.getTime() + mins * 60_000
        ).toISOString();
        await tx.execute(
          "UPDATE dose_occurrences SET snoozed_until_utc = ?, updated_at = ? WHERE id = ?",
          [snoozeUntil, nowIso, occurrenceId]
        );
      } else {
        const nextStatus: DoseStatus =
          input.action === "take"
            ? "taken"
            : input.action === "skip"
              ? "skipped"
              : "scheduled";

        // If already in that exact status and not a correction, avoid duplicate writes
        if (prevStatus === nextStatus) {
          return {
            occurrence: mapDoseRow(row),
            changed: false,
            previousStatus: prevStatus,
          };
        }

        const confirmedAt = nextStatus === "scheduled" ? null : nowIso;
        const source =
          nextStatus === "scheduled"
            ? "guardian_correction"
            : input.source ??
              (prevStatus !== "scheduled"
                ? "guardian_correction"
                : "guardian_tap");

        await tx.execute(
          `UPDATE dose_occurrences
           SET status = ?, snoozed_until_utc = NULL, confirmed_at_utc = ?,
               confirmed_source = ?, idempotency_key = ?, updated_at = ?
           WHERE id = ?`,
          [
            nextStatus,
            confirmedAt,
            source,
            input.idempotencyKey ?? null,
            nowIso,
            occurrenceId,
          ]
        );

        if (prevStatus !== "scheduled" || nextStatus === "scheduled") {
          await tx.execute(
            `INSERT INTO dose_corrections (
              id, occurrence_id, guardian_id, previous_status, new_status, reason, corrected_at_utc
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              occurrenceId,
              guardian.id,
              prevStatus,
              nextStatus,
              (input.reason ?? "").trim(),
              nowIso,
            ]
          );
        }
      }

      const updated = await tx.queryOne<DoseRow>(
        "SELECT * FROM dose_occurrences WHERE id = ?",
        [occurrenceId]
      );
      return {
        occurrence: mapDoseRow(updated!),
        changed: true,
        previousStatus: prevStatus,
      };
    }
  );

  if (changed) {
    if (
      (input.action === "take" && previousStatus !== "taken") ||
      (input.action === "undo" && previousStatus === "taken")
    ) {
      try {
        const { syncInventoryForDoseAction } = await import("./medicines-service");
        await syncInventoryForDoseAction({
          guardianId: guardian.id,
          actorId: guardian.id,
          occurrenceId: occurrence.id,
          scheduleId: occurrence.scheduleId,
          action: input.action === "take" ? "take" : "undo",
        });
      } catch {
        // Non-blocking: dose confirmation remains authoritative
      }
    }

    // Cancel stale overdue reminders when parent confirms, skips, or snoozes this dose
    if (
      input.action === "take" ||
      input.action === "skip" ||
      input.action === "snooze"
    ) {
      await cancelStaleNotificationsForTarget({
        guardianId: guardian.id,
        dedupePrefix: `overdue:${occurrence.id}:`,
      });
    }

    const caregivers = await getApprovedCaregiversForGuardian(
      guardian.id,
      "medicines"
    );
    await publishRealtimeEvent([...caregivers, guardian.id], "dose_updated", {
      guardianId: guardian.id,
      occurrenceId: occurrence.id,
      status: occurrence.status,
      derivedState: occurrence.derivedState,
    });

    if (
      (input.action === "take" || input.action === "skip") &&
      previousStatus === "scheduled"
    ) {
      for (const cgId of caregivers) {
        await createAndDispatchNotification({
          recipientId: cgId,
          guardianId: guardian.id,
          category: "medicines",
          priority: "routine",
          titleEn:
            input.action === "take"
              ? `${guardian.displayName} confirmed ${occurrence.labelSnapshot}`
              : `${guardian.displayName} skipped ${occurrence.labelSnapshot}`,
          titleBn:
            input.action === "take"
              ? `${guardian.displayName} ${occurrence.labelSnapshot} খেয়েছেন`
              : `${guardian.displayName} ${occurrence.labelSnapshot} বাদ দিয়েছেন`,
          bodyEn: `${occurrence.dosageSnapshot} · scheduled for ${occurrence.scheduledTime}`,
          bodyBn: `${occurrence.dosageSnapshot} · নির্ধারিত সময় ${occurrence.scheduledTime}`,
          deepLink: `/caregiver?parent=${guardian.id}`,
          dedupeKey: `dose:${occurrence.id}:${occurrence.status}:${occurrence.confirmedAtUtc}`,
          groupKey: `meds:${guardian.id}:${occurrence.localDate}`,
        });
      }
    }
  }

  return occurrence;
}

export async function logMealEntry(
  guardian: AuthProfile,
  input: {
    mealSlot: MealSlot;
    adequacy: MealAdequacy;
    foodNote?: string;
    photoUrl?: string | null;
  }
): Promise<MealLog> {
  assertGuardian(guardian);
  const now = new Date();
  const nowIso = now.toISOString();
  const localDate = getLocalDateInTimezone(now, guardian.timezone);
  const id = crypto.randomUUID();
  const foodNote = (input.foodNote ?? "").trim();

  await dbExecute(
    `INSERT INTO meal_logs (
      id, guardian_id, local_date, meal_slot, adequacy, food_note, photo_url, logged_at_utc, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      guardian.id,
      localDate,
      input.mealSlot,
      input.adequacy,
      foodNote,
      input.photoUrl ?? null,
      nowIso,
      nowIso,
    ]
  );

  const entry: MealLog = {
    id,
    guardianId: guardian.id,
    localDate,
    mealSlot: input.mealSlot,
    adequacy: input.adequacy,
    foodNote,
    photoUrl: input.photoUrl ?? null,
    loggedAtUtc: nowIso,
    updatedAtUtc: nowIso,
  };

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "meals"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "meal_updated", {
    guardianId: guardian.id,
    mealId: id,
    adequacy: input.adequacy,
  });

  for (const cgId of caregivers) {
    const adEn =
      input.adequacy === "full"
        ? "ate a full"
        : input.adequacy === "light"
          ? "ate a light"
          : input.adequacy === "skipped"
            ? "skipped"
            : "logged unsure for";
    const adBn =
      input.adequacy === "full"
        ? "পূর্ণ"
        : input.adequacy === "light"
          ? "হালকা"
          : input.adequacy === "skipped"
            ? "বাদ দেওয়া"
            : "নিশ্চিত নন";
    await createAndDispatchNotification({
      recipientId: cgId,
      guardianId: guardian.id,
      category: "meals",
      priority: "routine",
      titleEn: `${guardian.displayName} ${adEn} ${input.mealSlot}`,
      titleBn: `${guardian.displayName} ${input.mealSlot} (${adBn}) নথিভুক্ত করেছেন`,
      bodyEn: foodNote || "Meal check-in recorded.",
      bodyBn: foodNote || "খাবারের তথ্য সংরক্ষিত হয়েছে।",
      deepLink: `/caregiver?parent=${guardian.id}`,
      groupKey: `meals:${guardian.id}:${localDate}`,
    });
  }

  return entry;
}

export async function updateMealEntry(
  guardian: AuthProfile,
  mealId: string,
  patch: { mealSlot?: MealSlot; adequacy?: MealAdequacy; foodNote?: string }
): Promise<MealLog> {
  assertGuardian(guardian);
  const existing = await dbQueryOne<{
    id: string;
    guardian_id: string;
    local_date: string;
    meal_slot: MealSlot;
    adequacy: MealAdequacy;
    food_note: string;
    photo_url: string | null;
    logged_at_utc: string;
  }>("SELECT * FROM meal_logs WHERE id = ? AND guardian_id = ?", [
    mealId,
    guardian.id,
  ]);
  if (!existing) throw new AuthError("Meal entry not found.", 404);

  const nowIso = new Date().toISOString();
  const nextSlot = patch.mealSlot ?? existing.meal_slot;
  const nextAdequacy = patch.adequacy ?? existing.adequacy;
  const nextNote =
    patch.foodNote !== undefined ? patch.foodNote.trim() : existing.food_note;

  await dbExecute(
    "UPDATE meal_logs SET meal_slot = ?, adequacy = ?, food_note = ?, updated_at = ? WHERE id = ?",
    [nextSlot, nextAdequacy, nextNote, nowIso, mealId]
  );

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "meals"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "meal_updated", {
    guardianId: guardian.id,
    mealId,
  });

  return {
    id: existing.id,
    guardianId: existing.guardian_id,
    localDate: existing.local_date,
    mealSlot: nextSlot,
    adequacy: nextAdequacy,
    foodNote: nextNote,
    photoUrl: existing.photo_url,
    loggedAtUtc: existing.logged_at_utc,
    updatedAtUtc: nowIso,
  };
}

export async function deleteMealEntry(
  guardian: AuthProfile,
  mealId: string
): Promise<void> {
  assertGuardian(guardian);
  const res = await dbExecute(
    "DELETE FROM meal_logs WHERE id = ? AND guardian_id = ?",
    [mealId, guardian.id]
  );
  if (res.rowCount === 0) throw new AuthError("Meal entry not found.", 404);

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "meals"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "meal_updated", {
    guardianId: guardian.id,
    mealId,
  });
}

export async function recordGameSessionEvent(
  guardian: AuthProfile,
  input: {
    sessionId?: string;
    gameKind: string;
    gameTitle: string;
    action: "start" | "heartbeat" | "pause" | "complete" | "abandon";
    activeSecondsDelta?: number;
  }
): Promise<GameSession> {
  assertGuardian(guardian);
  const now = new Date();
  const nowIso = now.toISOString();
  const localDate = getLocalDateInTimezone(now, guardian.timezone);
  const delta = Math.max(
    0,
    Math.min(120, Math.round(input.activeSecondsDelta ?? 0))
  );

  let sessionId = input.sessionId;
  if (input.action === "start") {
    // Close any prior dangling 'playing' session for this guardian cleanly
    await dbExecute(
      `UPDATE game_sessions
       SET status = 'paused', ended_at_utc = COALESCE(ended_at_utc, ?)
       WHERE guardian_id = ? AND status = 'playing'`,
      [nowIso, guardian.id]
    );

    sessionId = crypto.randomUUID();
    await dbExecute(
      `INSERT INTO game_sessions (
        id, guardian_id, game_kind, game_title, local_date, status,
        active_seconds, started_at_utc, last_activity_at_utc, ended_at_utc
      ) VALUES (?, ?, ?, ?, ?, 'playing', 0, ?, ?, NULL)`,
      [
        sessionId,
        guardian.id,
        input.gameKind,
        input.gameTitle,
        localDate,
        nowIso,
        nowIso,
      ]
    );
  } else {
    if (!sessionId) {
      const latestPlaying = await dbQueryOne<{ id: string }>(
        "SELECT id FROM game_sessions WHERE guardian_id = ? AND status = 'playing' ORDER BY last_activity_at_utc DESC LIMIT 1",
        [guardian.id]
      );
      if (latestPlaying) {
        sessionId = latestPlaying.id;
      } else {
        const latestAny = await dbQueryOne<{ id: string }>(
          "SELECT id FROM game_sessions WHERE guardian_id = ? ORDER BY last_activity_at_utc DESC LIMIT 1",
          [guardian.id]
        );
        sessionId = latestAny?.id;
      }
    }

    if (!sessionId) {
      throw new AuthError("Game session not found.", 404);
    }

    const existing = await dbQueryOne<{ id: string; status: string }>(
      "SELECT id, status FROM game_sessions WHERE id = ? AND guardian_id = ?",
      [sessionId, guardian.id]
    );
    if (!existing) throw new AuthError("Game session not found.", 404);

    const nextStatus =
      input.action === "heartbeat"
        ? "playing"
        : input.action === "pause"
          ? "paused"
          : input.action === "complete"
            ? "completed"
            : "abandoned";

    const endedAt =
      nextStatus === "completed" || nextStatus === "abandoned" ? nowIso : null;

    await dbExecute(
      `UPDATE game_sessions
       SET status = ?, active_seconds = active_seconds + ?,
           last_activity_at_utc = ?, ended_at_utc = COALESCE(?, ended_at_utc)
       WHERE id = ?`,
      [nextStatus, delta, nowIso, endedAt, sessionId]
    );

    if (nextStatus === "paused" || nextStatus === "abandoned") {
      await dbExecute(
        `UPDATE game_sessions
         SET status = ?, ended_at_utc = COALESCE(ended_at_utc, ?)
         WHERE guardian_id = ? AND status = 'playing' AND id != ?`,
        [nextStatus, nowIso, guardian.id, sessionId]
      );
    }
  }

  const row = await dbQueryOne<{
    id: string;
    guardian_id: string;
    game_kind: string;
    game_title: string;
    local_date: string;
    status: GameSession["status"];
    active_seconds: number;
    started_at_utc: string;
    last_activity_at_utc: string;
    ended_at_utc: string | null;
  }>("SELECT * FROM game_sessions WHERE id = ?", [sessionId]);

  const session: GameSession = {
    id: row!.id,
    guardianId: row!.guardian_id,
    gameKind: row!.game_kind,
    gameTitle: row!.game_title,
    localDate: row!.local_date,
    status: row!.status,
    activeSeconds: Number(row!.active_seconds),
    startedAtUtc: row!.started_at_utc,
    lastActivityAtUtc: row!.last_activity_at_utc,
    endedAtUtc: row!.ended_at_utc,
    activelyPlaying: isGameActivelyPlaying({
      status: row!.status,
      lastActivityAtUtc: row!.last_activity_at_utc,
    }),
  };

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "games"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "game_updated", {
    guardianId: guardian.id,
    sessionId: session.id,
    status: session.status,
    activelyPlaying: session.activelyPlaying,
  });

  if (input.action === "complete") {
    const mins = Math.max(1, Math.round(session.activeSeconds / 60));
    for (const cgId of caregivers) {
      await createAndDispatchNotification({
        recipientId: cgId,
        guardianId: guardian.id,
        category: "games",
        priority: "routine",
        titleEn: `${guardian.displayName} played ${session.gameTitle}`,
        titleBn: `${guardian.displayName} ${session.gameTitle} খেলেছেন`,
        bodyEn: `Completed after ${mins} min`,
        bodyBn: `${mins} মিনিট খেলেছেন`,
        deepLink: `/caregiver?parent=${guardian.id}`,
        dedupeKey: `game:${session.id}:complete`,
        groupKey: `games:${guardian.id}:${localDate}`,
      });
    }
  }

  return session;
}

export async function recordCheckIn(
  guardian: AuthProfile,
  input: {
    kind: "im_okay" | "mood" | "symptom";
    mood?: string | null;
    symptomCode?: string | null;
    note?: string;
    isUrgent?: boolean;
  }
): Promise<CheckInRecord> {
  assertGuardian(guardian);
  const now = new Date();
  const nowIso = now.toISOString();
  const localDate = getLocalDateInTimezone(now, guardian.timezone);
  const id = crypto.randomUUID();
  const isUrgent = Boolean(input.isUrgent || input.kind === "symptom");
  const note = (input.note ?? "").trim();

  await dbExecute(
    `INSERT INTO check_ins (
      id, guardian_id, local_date, kind, mood, symptom_code, note, is_urgent, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      guardian.id,
      localDate,
      input.kind,
      input.mood ?? null,
      input.symptomCode ?? null,
      note,
      isUrgent,
      nowIso,
    ]
  );

  const record: CheckInRecord = {
    id,
    guardianId: guardian.id,
    localDate,
    kind: input.kind,
    mood: input.mood ?? null,
    symptomCode: input.symptomCode ?? null,
    note,
    isUrgent,
    createdAtUtc: nowIso,
  };

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "check_ins"
  );
  await publishRealtimeEvent([...caregivers, guardian.id], "checkin_created", {
    guardianId: guardian.id,
    checkInId: id,
    kind: input.kind,
    isUrgent,
  });

  for (const cgId of caregivers) {
    await createAndDispatchNotification({
      recipientId: cgId,
      guardianId: guardian.id,
      category: "check_ins",
      priority: isUrgent ? "urgent" : "routine",
      titleEn: isUrgent
        ? `${guardian.displayName} reported discomfort`
        : `${guardian.displayName} checked in: I'm okay`,
      titleBn: isUrgent
        ? `${guardian.displayName} অসুস্থতার কথা জানিয়েছেন`
        : `${guardian.displayName} জানিয়েছেন: আমি ভালো আছি`,
      bodyEn: note || (input.mood ? `Mood: ${input.mood}` : "Check-in saved."),
      bodyBn: note || "দৈনিক খোঁজ সংরক্ষিত হয়েছে।",
      deepLink: `/caregiver?parent=${guardian.id}`,
      groupKey: `checkins:${guardian.id}:${localDate}`,
    });
  }

  return record;
}

export async function getGuardianTodayPayload(
  guardian: AuthProfile
): Promise<GuardianTodayPayload> {
  assertGuardian(guardian);
  const now = new Date();
  const localDate = getLocalDateInTimezone(now, guardian.timezone);
  const doses = await ensureDoseOccurrencesForDate(
    guardian.id,
    guardian.timezone,
    localDate
  );
  const schedules = await listMedicationSchedules(guardian.id);

  const correctionRows = await dbQueryAll<{
    id: string;
    occurrence_id: string;
    guardian_id: string;
    previous_status: string;
    new_status: string;
    reason: string;
    corrected_at_utc: string;
  }>(
    "SELECT * FROM dose_corrections WHERE guardian_id = ? ORDER BY corrected_at_utc DESC LIMIT 20",
    [guardian.id]
  );
  const corrections = correctionRows.map((c) => ({
    id: c.id,
    occurrenceId: c.occurrence_id,
    guardianId: c.guardian_id,
    previousStatus: c.previous_status,
    newStatus: c.new_status,
    reason: c.reason,
    correctedAtUtc: c.corrected_at_utc,
  }));

  const mealRows = await dbQueryAll<{
    id: string;
    guardian_id: string;
    local_date: string;
    meal_slot: MealSlot;
    adequacy: MealAdequacy;
    food_note: string;
    photo_url: string | null;
    logged_at_utc: string;
    updated_at: string;
  }>(
    "SELECT * FROM meal_logs WHERE guardian_id = ? AND local_date = ? ORDER BY logged_at_utc DESC",
    [guardian.id, localDate]
  );
  const meals = mealRows.map((m) => ({
    id: m.id,
    guardianId: m.guardian_id,
    localDate: m.local_date,
    mealSlot: m.meal_slot,
    adequacy: m.adequacy,
    foodNote: m.food_note,
    photoUrl: m.photo_url,
    loggedAtUtc: m.logged_at_utc,
    updatedAtUtc: m.updated_at,
  }));

  const gameRows = await dbQueryAll<{
    id: string;
    guardian_id: string;
    game_kind: string;
    game_title: string;
    local_date: string;
    status: GameSession["status"];
    active_seconds: number;
    started_at_utc: string;
    last_activity_at_utc: string;
    ended_at_utc: string | null;
  }>(
    "SELECT * FROM game_sessions WHERE guardian_id = ? AND local_date = ? ORDER BY last_activity_at_utc DESC LIMIT 10",
    [guardian.id, localDate]
  );
  const games = gameRows.map((g) => ({
    id: g.id,
    guardianId: g.guardian_id,
    gameKind: g.game_kind,
    gameTitle: g.game_title,
    localDate: g.local_date,
    status: g.status,
    activeSeconds: Number(g.active_seconds),
    startedAtUtc: g.started_at_utc,
    lastActivityAtUtc: g.last_activity_at_utc,
    endedAtUtc: g.ended_at_utc,
    activelyPlaying: isGameActivelyPlaying({
      status: g.status,
      lastActivityAtUtc: g.last_activity_at_utc,
    }),
  }));

  const checkInRows = await dbQueryAll<{
    id: string;
    guardian_id: string;
    local_date: string;
    kind: CheckInRecord["kind"];
    mood: string | null;
    symptom_code: string | null;
    note: string;
    is_urgent: number | boolean;
    created_at_utc: string;
  }>(
    "SELECT * FROM check_ins WHERE guardian_id = ? AND local_date = ? ORDER BY created_at_utc DESC LIMIT 10",
    [guardian.id, localDate]
  );
  const checkIns = checkInRows.map((c) => ({
    id: c.id,
    guardianId: c.guardian_id,
    localDate: c.local_date,
    kind: c.kind,
    mood: c.mood,
    symptomCode: c.symptom_code,
    note: c.note,
    isUrgent: Boolean(c.is_urgent),
    createdAtUtc: c.created_at_utc,
  }));

  const nudgeRows = await dbQueryAll<{
    id: string;
    pool_id: string;
    guardian_id: string;
    sender_id: string;
    sender_name: string;
    sender_relationship: string;
    preset_key: string;
    message_en: string;
    message_bn: string;
    response_key: string | null;
    response_note: string | null;
    responded_at_utc: string | null;
    created_at_utc: string;
  }>(
    `SELECT n.*, p.display_name AS sender_name, p.relationship_label AS sender_relationship
     FROM caregiver_nudges n
     JOIN profiles p ON p.id = n.sender_id
     WHERE n.guardian_id = ?
     ORDER BY n.created_at_utc DESC LIMIT 15`,
    [guardian.id]
  );
  const nudges = nudgeRows.map((n) => ({
    id: n.id,
    poolId: n.pool_id,
    guardianId: n.guardian_id,
    senderId: n.sender_id,
    senderName: n.sender_name,
    senderRelationship: n.sender_relationship,
    presetKey: n.preset_key,
    messageEn: n.message_en,
    messageBn: n.message_bn,
    responseKey: n.response_key,
    responseNote: n.response_note,
    respondedAtUtc: n.responded_at_utc,
    createdAtUtc: n.created_at_utc,
  }));

  const emergencyContactRows = await dbQueryAll<{
    id: string;
    name: string;
    relationship: string;
    phone: string;
    is_primary: number | boolean;
  }>(
    "SELECT * FROM emergency_contacts WHERE guardian_id = ? ORDER BY is_primary DESC, created_at_utc ASC",
    [guardian.id]
  );
  const emergencyContacts = emergencyContactRows.map((e) => ({
    id: e.id,
    name: e.name,
    relationship: e.relationship,
    phone: e.phone,
    isPrimary: Boolean(e.is_primary),
  }));

  const medSafetyRow = await dbQueryOne<{
    blood_group: string;
    allergies: unknown;
    conditions: unknown;
    home_address: string;
  }>("SELECT * FROM medical_safety_profiles WHERE guardian_id = ?", [
    guardian.id,
  ]);

  const sugarRows = await dbQueryAll<{
    id: string;
    mmol: number;
    timing: "Fasting" | "After Meal" | "Bedtime";
    recorded_at_utc: string;
  }>(
    "SELECT * FROM sugar_readings WHERE guardian_id = ? ORDER BY recorded_at_utc DESC LIMIT 20",
    [guardian.id]
  );
  const sugarReadings = sugarRows.map((s) => ({
    id: s.id,
    mmol: Number(s.mmol),
    timing: s.timing,
    recordedAtUtc: s.recorded_at_utc,
  }));

  const bazarRows = await dbQueryAll<{
    id: string;
    name: string;
    quantity_label: string;
    category: string;
    guard_warning_json: unknown;
  }>(
    "SELECT * FROM bazar_items WHERE guardian_id = ? ORDER BY created_at_utc DESC",
    [guardian.id]
  );
  const bazarItems = bazarRows.map((b) => ({
    id: b.id,
    name: b.name,
    quantityLabel: b.quantity_label,
    category: b.category,
    guardWarning: parseJsonValue<Record<string, unknown> | null>(
      b.guard_warning_json,
      null
    ),
  }));

  const callRows = await dbQueryAll<{
    id: string;
    contact_name: string;
    relationship: string;
    call_type: "video" | "phone" | "appointment";
    location_or_note: string;
    scheduled_at_utc: string;
  }>(
    "SELECT * FROM scheduled_calls WHERE guardian_id = ? ORDER BY scheduled_at_utc ASC",
    [guardian.id]
  );
  const scheduledCalls = callRows.map((c) => ({
    id: c.id,
    contactName: c.contact_name,
    relationship: c.relationship,
    callType: c.call_type,
    locationOrNote: c.location_or_note,
    scheduledAtUtc: c.scheduled_at_utc,
  }));

  const [
    { pool, memberships },
    pendingInvitations,
    grants,
    activeSos,
    recentSos,
    latestHeartRate,
    notifications,
  ] = await Promise.all([
    getUserActivePool(guardian.id),
    listPoolInvitations(guardian.id),
    listGrantsForUser(guardian),
    getActiveSosForGuardian(guardian.id),
    listRecentSosForGuardian(guardian.id),
    getLatestHeartRateForGuardian(guardian.id),
    listNotificationsForUser(guardian.id),
  ]);

  return {
    profile: guardian,
    pool,
    memberships,
    pendingInvitations,
    grants,
    localDate,
    schedules,
    doses,
    corrections,
    meals,
    games,
    checkIns,
    nudges,
    activeSos,
    recentSos,
    latestHeartRate,
    emergencyContacts,
    medicalProfile: {
      bloodGroup: medSafetyRow?.blood_group ?? "",
      allergies: parseJsonValue<string[]>(medSafetyRow?.allergies, []),
      conditions: parseJsonValue<string[]>(medSafetyRow?.conditions, []),
      homeAddress: medSafetyRow?.home_address ?? "",
    },
    sugarReadings,
    bazarItems,
    scheduledCalls,
    notifications,
  };
}

export async function getCaregiverOverviewPayload(
  caregiver: AuthProfile,
  selectedGuardianId?: string | null
): Promise<CaregiverOverviewPayload> {
  assertCaregiver(caregiver);
  const { pool, memberships } = await getUserActivePool(caregiver.id);
  const allGrants = await listGrantsForUser(caregiver);
  const pendingGrants = allGrants.filter(
    (g) => g.status === "pending_approval"
  );
  const approvedGrants = allGrants.filter((g) => g.status === "approved");

  // Enforce per-Guardian isolation: if selectedGuardianId is provided but not approved, reject/omit
  if (
    selectedGuardianId &&
    !approvedGrants.some((g) => g.guardianId === selectedGuardianId)
  ) {
    throw new AuthError(
      "You do not have approved access to this parent's records.",
      403,
      "GRANT_REQUIRED"
    );
  }

  const now = new Date();
  const timeline: CaregiverTimelineEvent[] = [];
  const parents: CaregiverParentSummary[] = [];

  // Phase 8: batch parent profile lookup once and skip building unselected parents when ?parent= is passed
  type GuardianProfileRow = {
    id: string;
    display_name: string;
    full_name: string;
    relationship_label: string;
    phone: string;
    timezone: string;
    avatar_color: string;
  };
  const gProfileMap = new Map<string, GuardianProfileRow>();
  if (approvedGrants.length > 0) {
    const gIds = Array.from(new Set(approvedGrants.map((g) => g.guardianId)));
    const ph = gIds.map(() => "?").join(",");
    const gRows = await dbQueryAll<GuardianProfileRow>(
      `SELECT id, display_name, full_name, relationship_label, phone, timezone, avatar_color FROM profiles WHERE id IN (${ph})`,
      gIds
    );
    for (const r of gRows) gProfileMap.set(r.id, r);
  }

  const availableParents = approvedGrants
    .map((g) => gProfileMap.get(g.guardianId))
    .filter((r): r is GuardianProfileRow => Boolean(r))
    .map((r) => ({
      id: r.id,
      displayName: r.display_name,
      fullName: r.full_name,
      relationshipLabel: r.relationship_label,
      timezone: normalizeTimezone(r.timezone),
      avatarColor: r.avatar_color,
    }));

  const grantsToBuild = selectedGuardianId
    ? approvedGrants.filter((g) => g.guardianId === selectedGuardianId)
    : approvedGrants;

  for (const grant of grantsToBuild) {
    const gProfile = gProfileMap.get(grant.guardianId);
    if (!gProfile) continue;

    const gTz = normalizeTimezone(gProfile.timezone);
    const localDate = getLocalDateInTimezone(now, gTz);
    const last7Dates = getLastNDatesInTimezone(7, gTz, now);
    const oldestDate = last7Dates[last7Dates.length - 1];

    // Lazily ensure today's dose occurrences if medicines are shared
    const dosesToday = grant.shareMedicines
      ? await ensureDoseOccurrencesForDate(gProfile.id, gTz, localDate)
      : null;

    // Parallelize independent read queries per parent & derive today's rows from 7-day queries
    const [
      correctionsRaw,
      nudgesRaw,
      medSafety,
      emergencyContactsRaw,
      doses7d,
      meals7d,
      games7d,
      checkIns7d,
    ] = await Promise.all([
      grant.shareMedicines
        ? dbQueryAll<{
            id: string;
            occurrence_id: string;
            guardian_id: string;
            previous_status: string;
            new_status: string;
            reason: string;
            corrected_at_utc: string;
          }>(
            "SELECT * FROM dose_corrections WHERE guardian_id = ? ORDER BY corrected_at_utc DESC LIMIT 20",
            [gProfile.id]
          )
        : Promise.resolve([]),
      dbQueryAll<{
        id: string;
        pool_id: string;
        guardian_id: string;
        sender_id: string;
        sender_name: string;
        sender_relationship: string;
        preset_key: string;
        message_en: string;
        message_bn: string;
        response_key: string | null;
        response_note: string | null;
        responded_at_utc: string | null;
        created_at_utc: string;
      }>(
        `SELECT n.*, p.display_name AS sender_name, p.relationship_label AS sender_relationship
         FROM caregiver_nudges n
         JOIN profiles p ON p.id = n.sender_id
         WHERE n.guardian_id = ?
         ORDER BY n.created_at_utc DESC LIMIT 10`,
        [gProfile.id]
      ),
      grant.shareEmergency
        ? dbQueryOne<{
            blood_group: string;
            allergies: unknown;
            conditions: unknown;
            home_address: string;
          }>("SELECT * FROM medical_safety_profiles WHERE guardian_id = ?", [
            gProfile.id,
          ])
        : Promise.resolve(null),
      grant.shareEmergency
        ? dbQueryAll<{
            id: string;
            name: string;
            relationship: string;
            phone: string;
            is_primary: number | boolean;
          }>(
            "SELECT * FROM emergency_contacts WHERE guardian_id = ? ORDER BY is_primary DESC",
            [gProfile.id]
          )
        : Promise.resolve([]),
      grant.shareMedicines
        ? dbQueryAll<{
            local_date: string;
            status: DoseStatus;
            confirmed_at_utc: string | null;
            label_snapshot: string;
            dosage_snapshot: string;
          }>(
            "SELECT local_date, status, confirmed_at_utc, label_snapshot, dosage_snapshot FROM dose_occurrences WHERE guardian_id = ? AND local_date >= ?",
            [gProfile.id, oldestDate]
          )
        : Promise.resolve([]),
      grant.shareMeals
        ? dbQueryAll<{
            id: string;
            guardian_id: string;
            local_date: string;
            meal_slot: MealSlot;
            adequacy: MealAdequacy;
            food_note: string;
            photo_url: string | null;
            logged_at_utc: string;
            updated_at: string;
          }>(
            "SELECT * FROM meal_logs WHERE guardian_id = ? AND local_date >= ? ORDER BY logged_at_utc DESC",
            [gProfile.id, oldestDate]
          )
        : Promise.resolve([]),
      grant.shareGames
        ? dbQueryAll<{
            id: string;
            guardian_id: string;
            game_kind: string;
            game_title: string;
            local_date: string;
            status: GameSession["status"];
            active_seconds: number;
            started_at_utc: string;
            last_activity_at_utc: string;
            ended_at_utc: string | null;
          }>(
            "SELECT * FROM game_sessions WHERE guardian_id = ? AND local_date >= ? ORDER BY last_activity_at_utc DESC",
            [gProfile.id, oldestDate]
          )
        : Promise.resolve([]),
      grant.shareCheckIns
        ? dbQueryAll<{
            id: string;
            guardian_id: string;
            local_date: string;
            kind: CheckInRecord["kind"];
            mood: string | null;
            symptom_code: string | null;
            note: string;
            is_urgent: number | boolean;
            created_at_utc: string;
          }>(
            "SELECT * FROM check_ins WHERE guardian_id = ? AND local_date >= ? ORDER BY created_at_utc DESC",
            [gProfile.id, oldestDate]
          )
        : Promise.resolve([]),
    ]);

    const corrections = grant.shareMedicines
      ? correctionsRaw.map((c) => ({
          id: c.id,
          occurrenceId: c.occurrence_id,
          guardianId: c.guardian_id,
          previousStatus: c.previous_status,
          newStatus: c.new_status,
          reason: c.reason,
          correctedAtUtc: c.corrected_at_utc,
        }))
      : null;

    const mealsToday = grant.shareMeals
      ? meals7d
          .filter((m) => m.local_date === localDate)
          .map((m) => ({
            id: m.id,
            guardianId: m.guardian_id,
            localDate: m.local_date,
            mealSlot: m.meal_slot,
            adequacy: m.adequacy,
            foodNote: m.food_note,
            photoUrl: m.photo_url,
            loggedAtUtc: m.logged_at_utc,
            updatedAtUtc: m.updated_at,
          }))
      : null;

    const gamesToday = grant.shareGames
      ? games7d
          .filter((g) => g.local_date === localDate)
          .slice(0, 10)
          .map((g) => ({
            id: g.id,
            guardianId: g.guardian_id,
            gameKind: g.game_kind,
            gameTitle: g.game_title,
            localDate: g.local_date,
            status: g.status,
            activeSeconds: Number(g.active_seconds),
            startedAtUtc: g.started_at_utc,
            lastActivityAtUtc: g.last_activity_at_utc,
            endedAtUtc: g.ended_at_utc,
            activelyPlaying: isGameActivelyPlaying({
              status: g.status,
              lastActivityAtUtc: g.last_activity_at_utc,
            }),
          }))
      : null;

    const checkInsToday = grant.shareCheckIns
      ? checkIns7d
          .filter((c) => c.local_date === localDate)
          .slice(0, 10)
          .map((c) => ({
            id: c.id,
            guardianId: c.guardian_id,
            localDate: c.local_date,
            kind: c.kind,
            mood: c.mood,
            symptomCode: c.symptom_code,
            note: c.note,
            isUrgent: Boolean(c.is_urgent),
            createdAtUtc: c.created_at_utc,
          }))
      : null;

    const nudges = nudgesRaw.map((n) => ({
      id: n.id,
      poolId: n.pool_id,
      guardianId: n.guardian_id,
      senderId: n.sender_id,
      senderName: n.sender_name,
      senderRelationship: n.sender_relationship,
      presetKey: n.preset_key,
      messageEn: n.message_en,
      messageBn: n.message_bn,
      responseKey: n.response_key,
      responseNote: n.response_note,
      respondedAtUtc: n.responded_at_utc,
      createdAtUtc: n.created_at_utc,
    }));

    const emergencyContacts = grant.shareEmergency
      ? emergencyContactsRaw.map((e) => ({
          id: e.id,
          name: e.name,
          relationship: e.relationship,
          phone: e.phone,
          isPrimary: Boolean(e.is_primary),
        }))
      : null;

    const sevenDaySummary = last7Dates.map((d) => {
      const dayDoses = doses7d.filter((x) => x.local_date === d);
      const dayMeals = meals7d.filter((x) => x.local_date === d);
      const dayGames = games7d.filter((x) => x.local_date === d);
      const dayChecks = checkIns7d.filter((x) => x.local_date === d);

      const mealStatusLabel: CaregiverParentSummary["sevenDaySummary"][number]["mealStatusLabel"] =
        !grant.shareMeals
          ? "not_shared"
          : dayMeals.length === 0
            ? "unlogged"
            : dayMeals.some((m) => m.adequacy === "full")
              ? "full"
              : dayMeals.some((m) => m.adequacy === "light")
                ? "light"
                : dayMeals.some((m) => m.adequacy === "skipped")
                  ? "skipped"
                  : "unsure";

      return {
        localDate: d,
        medsConfirmed: grant.shareMedicines
          ? dayDoses.filter((x) => x.status === "taken").length
          : null,
        medsScheduled: grant.shareMedicines ? dayDoses.length : null,
        mealsLogged: grant.shareMeals ? dayMeals.length : null,
        mealStatusLabel,
        checkInsCount: grant.shareCheckIns ? dayChecks.length : null,
        gameMinutes: grant.shareGames
          ? Math.round(
              dayGames.reduce((acc, g) => acc + Number(g.active_seconds), 0) /
                60
            )
          : null,
      };
    });

    // Build timeline events for selected guardian (or all approved guardians)
    if (!selectedGuardianId || selectedGuardianId === gProfile.id) {
      for (const d of doses7d) {
        if (d.status !== "scheduled" && d.confirmed_at_utc) {
          timeline.push({
            id: `tl-dose-${gProfile.id}-${d.local_date}-${d.confirmed_at_utc}`,
            guardianId: gProfile.id,
            guardianName: gProfile.display_name,
            localDate: d.local_date,
            timestampUtc: d.confirmed_at_utc,
            category: "medicines",
            titleEn:
              d.status === "taken"
                ? `${gProfile.display_name} confirmed ${d.label_snapshot}`
                : `${gProfile.display_name} skipped ${d.label_snapshot}`,
            titleBn:
              d.status === "taken"
                ? `${gProfile.display_name} ${d.label_snapshot} খেয়েছেন`
                : `${gProfile.display_name} ${d.label_snapshot} বাদ দিয়েছেন`,
            detailEn: d.dosage_snapshot,
            detailBn: d.dosage_snapshot,
            isUrgent: false,
          });
        }
      }
      for (const m of meals7d) {
        timeline.push({
          id: `tl-meal-${m.id}`,
          guardianId: gProfile.id,
          guardianName: gProfile.display_name,
          localDate: m.local_date,
          timestampUtc: m.logged_at_utc,
          category: "meals",
          titleEn: `${gProfile.display_name} logged a ${m.adequacy} ${m.meal_slot}`,
          titleBn: `${gProfile.display_name} ${m.meal_slot} (${m.adequacy}) নথিভুক্ত করেছেন`,
          detailEn: m.food_note || "Meal diary check-in",
          detailBn: m.food_note || "খাবারের খোঁজ",
          isUrgent: false,
        });
      }
      for (const g of games7d) {
        if (Number(g.active_seconds) > 0 || g.status === "completed") {
          const mins = Math.max(1, Math.round(Number(g.active_seconds) / 60));
          timeline.push({
            id: `tl-game-${g.id}`,
            guardianId: gProfile.id,
            guardianName: gProfile.display_name,
            localDate: g.local_date,
            timestampUtc: g.last_activity_at_utc,
            category: "games",
            titleEn: `${gProfile.display_name} played ${g.game_title} for ${mins} min`,
            titleBn: `${gProfile.display_name} ${mins} মিনিট ${g.game_title} খেলেছেন`,
            detailEn: `Session ${g.status}`,
            detailBn: `অবস্থা: ${g.status}`,
            isUrgent: false,
          });
        }
      }
      for (const c of checkIns7d) {
        timeline.push({
          id: `tl-ci-${c.id}`,
          guardianId: gProfile.id,
          guardianName: gProfile.display_name,
          localDate: c.local_date,
          timestampUtc: c.created_at_utc,
          category: "check_ins",
          titleEn:
            c.kind === "symptom"
              ? `${gProfile.display_name} reported ${c.symptom_code || "a symptom"}`
              : `${gProfile.display_name} checked in${c.mood ? ` (${c.mood})` : ""}`,
          titleBn:
            c.kind === "symptom"
              ? `${gProfile.display_name} অসুস্থতার কথা জানিয়েছেন`
              : `${gProfile.display_name} ভালো আছেন জানিয়েছেন`,
          detailEn: c.note || "Daily check-in",
          detailBn: c.note || "দৈনিক খোঁজ",
          isUrgent: Boolean(c.is_urgent),
        });
      }
    }

    // Determine last confirmed activity strictly from consented records
    const activityCandidates: { at: string; en: string; bn: string }[] = [];
    for (const d of dosesToday ?? []) {
      if (d.confirmedAtUtc) {
        activityCandidates.push({
          at: d.confirmedAtUtc,
          en:
            d.status === "taken"
              ? `Confirmed ${d.labelSnapshot}`
              : `Skipped ${d.labelSnapshot}`,
          bn:
            d.status === "taken"
              ? `${d.labelSnapshot} খেয়েছেন`
              : `${d.labelSnapshot} বাদ দিয়েছেন`,
        });
      }
    }
    for (const m of mealsToday ?? []) {
      activityCandidates.push({
        at: m.loggedAtUtc,
        en: `Logged ${m.adequacy} ${m.mealSlot}`,
        bn: `${m.mealSlot} নথিভুক্ত করেছেন`,
      });
    }
    for (const c of checkInsToday ?? []) {
      activityCandidates.push({
        at: c.createdAtUtc,
        en: c.kind === "symptom" ? "Reported symptom" : "Checked in: I'm okay",
        bn:
          c.kind === "symptom" ? "অস্বস্তি জানিয়েছেন" : "ভালো আছেন জানিয়েছেন",
      });
    }
    for (const g of gamesToday ?? []) {
      activityCandidates.push({
        at: g.lastActivityAtUtc,
        en: g.activelyPlaying
          ? `Playing ${g.gameTitle} now`
          : `Played ${g.gameTitle}`,
        bn: g.activelyPlaying
          ? `এখন ${g.gameTitle} খেলছেন`
          : `${g.gameTitle} খেলেছেন`,
      });
    }
    activityCandidates.sort((a, b) => b.at.localeCompare(a.at));
    const latestAct = activityCandidates[0] ?? null;

    parents.push({
      guardian: {
        id: gProfile.id,
        displayName: gProfile.display_name,
        fullName: gProfile.full_name,
        relationshipLabel: gProfile.relationship_label,
        phone: gProfile.phone,
        timezone: gTz,
        avatarColor: gProfile.avatar_color,
        localDate,
      },
      grant,
      lastConfirmedActivityAt: latestAct?.at ?? null,
      lastConfirmedActivityLabelEn:
        latestAct?.en ?? "No confirmed activity yet today",
      lastConfirmedActivityLabelBn:
        latestAct?.bn ?? "আজ এখনো কোনো নিশ্চিত তথ্য নেই",
      doses: dosesToday,
      corrections,
      meals: mealsToday,
      games: gamesToday,
      checkIns: checkInsToday,
      nudges,
      medicalSafety: medSafety
        ? {
            bloodGroup: medSafety.blood_group,
            allergies: parseJsonValue<string[]>(medSafety.allergies, []),
            conditions: parseJsonValue<string[]>(medSafety.conditions, []),
            homeAddress: medSafety.home_address,
          }
        : null,
      emergencyContacts,
      sevenDaySummary,
    });
  }

  timeline.sort((a, b) => b.timestampUtc.localeCompare(a.timestampUtc));

  // Always return active SOS incidents for ALL emergency-approved parents regardless of selectedGuardianId
  const [
    activeSosIncidents,
    recentSosIncidents,
    pendingInvitations,
    notifications,
    preferences,
  ] = await Promise.all([
    listActiveSosForCaregiver(caregiver.id),
    listRecentSosForCaregiver(caregiver.id),
    listPoolInvitations(caregiver.id),
    listNotificationsForUser(caregiver.id),
    getNotificationPreferences(caregiver.id),
  ]);

  return {
    profile: caregiver,
    pool,
    memberships,
    pendingInvitations,
    pendingGrants,
    availableParents,
    parents,
    activeSosIncidents,
    recentSosIncidents,
    timeline: timeline.slice(0, 80),
    notifications,
    preferences,
    serverTimestampUtc: now.toISOString(),
  };
}

export async function saveEmergencyContactForGuardian(
  guardian: AuthProfile,
  input: {
    name: string;
    relationship?: string;
    phone: string;
    isPrimary?: boolean;
  }
) {
  assertGuardian(guardian);
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  if (input.isPrimary) {
    await dbExecute(
      "UPDATE emergency_contacts SET is_primary = FALSE WHERE guardian_id = ?",
      [guardian.id]
    );
  }
  await dbExecute(
    `INSERT INTO emergency_contacts (id, guardian_id, name, relationship, phone, is_primary, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      guardian.id,
      input.name.trim(),
      (input.relationship ?? "").trim(),
      input.phone.trim(),
      Boolean(input.isPrimary),
      nowIso,
    ]
  );
  return {
    id,
    name: input.name.trim(),
    relationship: (input.relationship ?? "").trim(),
    phone: input.phone.trim(),
    isPrimary: Boolean(input.isPrimary),
  };
}

export async function deleteEmergencyContactForGuardian(
  guardian: AuthProfile,
  contactId: string
): Promise<void> {
  assertGuardian(guardian);
  await dbExecute(
    "DELETE FROM emergency_contacts WHERE id = ? AND guardian_id = ?",
    [contactId, guardian.id]
  );
}

export async function updateMedicalSafetyProfile(
  guardian: AuthProfile,
  patch: {
    bloodGroup?: string;
    allergies?: string[];
    conditions?: string[];
    homeAddress?: string;
  }
) {
  assertGuardian(guardian);
  const existing = await dbQueryOne<{
    blood_group: string;
    allergies: unknown;
    conditions: unknown;
    home_address: string;
  }>("SELECT * FROM medical_safety_profiles WHERE guardian_id = ?", [
    guardian.id,
  ]);
  const nowIso = new Date().toISOString();
  const nextBg =
    patch.bloodGroup !== undefined
      ? patch.bloodGroup.trim()
      : existing?.blood_group ?? "";
  const existingAllergies = parseJsonValue<string[]>(existing?.allergies, []);
  const existingConds = parseJsonValue<string[]>(existing?.conditions, []);
  const nextAllergiesArr =
    patch.allergies !== undefined ? patch.allergies : existingAllergies;
  const nextCondsArr =
    patch.conditions !== undefined ? patch.conditions : existingConds;
  const nextAddr =
    patch.homeAddress !== undefined
      ? patch.homeAddress.trim()
      : existing?.home_address ?? "";

  await dbExecute(
    `INSERT INTO medical_safety_profiles (guardian_id, blood_group, allergies, conditions, home_address, updated_at_utc)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (guardian_id) DO UPDATE SET
       blood_group = excluded.blood_group,
       allergies = excluded.allergies,
       conditions = excluded.conditions,
       home_address = excluded.home_address,
       updated_at_utc = excluded.updated_at_utc`,
    [
      guardian.id,
      nextBg,
      JSON.stringify(nextAllergiesArr),
      JSON.stringify(nextCondsArr),
      nextAddr,
      nowIso,
    ]
  );

  const caregivers = await getApprovedCaregiversForGuardian(
    guardian.id,
    "emergency"
  );
  await publishRealtimeEvent(
    [...caregivers, guardian.id],
    "medical_profile_updated",
    {
      guardianId: guardian.id,
    }
  );

  return {
    bloodGroup: nextBg,
    allergies: nextAllergiesArr,
    conditions: nextCondsArr,
    homeAddress: nextAddr,
  };
}

export async function importLegacyGuardianRecords(
  guardian: AuthProfile,
  payload: {
    medications?: {
      label: string;
      genericName?: string;
      dosage?: string;
      instructions?: string;
      reminderTime: string;
    }[];
    emergencyContact?: {
      name: string;
      relationship?: string;
      phone: string;
    } | null;
    homeAddress?: string;
    bloodGroup?: string;
  }
) {
  assertGuardian(guardian);
  let importedMeds = 0;
  const existingSchedules = await listMedicationSchedules(guardian.id);
  const existingNames = new Set(
    existingSchedules.map((m) => m.label.toLowerCase())
  );

  for (const med of payload.medications ?? []) {
    if (
      !med.label.trim() ||
      existingNames.has(med.label.trim().toLowerCase())
    ) {
      continue;
    }
    await createMedicationSchedule(guardian, med);
    existingNames.add(med.label.trim().toLowerCase());
    importedMeds++;
  }

  if (payload.emergencyContact?.name && payload.emergencyContact?.phone) {
    await saveEmergencyContactForGuardian(guardian, {
      ...payload.emergencyContact,
      isPrimary: true,
    });
  }

  if (payload.homeAddress || payload.bloodGroup) {
    await updateMedicalSafetyProfile(guardian, {
      homeAddress: payload.homeAddress,
      bloodGroup: payload.bloodGroup,
    });
  }

  return { importedMeds };
}

export type { SosIncident };
