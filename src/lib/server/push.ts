import crypto from "node:crypto";
import webpush from "web-push";
import type {
  AppNotification,
  NotificationPreference,
  SharingCategory,
} from "@/lib/domain/types";
import { isWithinQuietHours } from "@/lib/timezone";
import { dbExecute, dbQueryAll, dbQueryOne } from "./db";
import { publishRealtimeEvent } from "./realtime";

let vapidConfigured = false;
function ensureVapid(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:care@shongi.example";
  if (!pub || !priv) return false;
  try {
    webpush.setVapidDetails(subject, pub, priv);
    vapidConfigured = true;
    return true;
  } catch {
    return false;
  }
}

interface CreateNotificationInput {
  recipientId: string;
  guardianId?: string | null;
  category:
    | SharingCategory
    | "invites"
    | "nudges"
    | "sos"
    | "moments"
    | "memories"
    | "garden"
    | "fun"
    | "letters"
    | "ludo"
    | "adda";
  priority: "urgent" | "routine";
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  deepLink: string;
  dedupeKey?: string;
  groupKey?: string;
  expiresAtUtc?: string;
}

/**
 * Checks whether a Caregiver still has active consent + preference allows delivery,
 * inserts an inbox notification, and dispatches a lock-screen-safe Web Push if configured.
 */
export async function createAndDispatchNotification(
  input: CreateNotificationInput
): Promise<AppNotification | null> {
  const now = new Date();
  const nowIso = now.toISOString();

  // Re-verify caregiver access right before emitting any guardian-scoped health notification
  if (
    input.guardianId &&
    input.guardianId !== input.recipientId &&
    input.category !== "invites" &&
    input.category !== "moments" &&
    input.category !== "memories" &&
    input.category !== "garden" &&
    input.category !== "fun" &&
    input.category !== "letters" &&
    input.category !== "ludo" &&
    input.category !== "adda"
  ) {
    const grantCategory =
      input.category === "sos"
        ? "share_emergency"
        : input.category === "medicines"
          ? "share_medicines"
          : input.category === "meals"
            ? "share_meals"
            : input.category === "games"
              ? "share_games"
              : input.category === "check_ins"
                ? "share_check_ins"
                : null;

    const grant = await dbQueryOne<{
      status: string;
      share_medicines: number | boolean;
      share_meals: number | boolean;
      share_games: number | boolean;
      share_check_ins: number | boolean;
      share_emergency: number | boolean;
    }>(
      `SELECT g.*
       FROM guardian_sharing_grants g
       JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
       JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
       WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved'
       LIMIT 1`,
      [input.guardianId, input.recipientId]
    );

    if (!grant) return null;
    if (grantCategory && !grant[grantCategory]) return null;
  }

  // Check caregiver notification preferences & quiet hours for routine alerts
  let deliveryStatus: "pending" | "delivered" | "failed" | "muted" = "delivered";
  if (
    input.guardianId &&
    input.guardianId !== input.recipientId &&
    input.priority === "routine"
  ) {
    const pref = await dbQueryOne<{
      routine_mode: "immediate" | "digest" | "muted";
      quiet_hours_enabled: number | boolean;
      quiet_start_hhmm: string;
      quiet_end_hhmm: string;
    }>(
      "SELECT * FROM notification_preferences WHERE caregiver_id = ? AND guardian_id = ?",
      [input.recipientId, input.guardianId]
    );

    const recipientProfile = await dbQueryOne<{ timezone: string }>(
      "SELECT timezone FROM profiles WHERE id = ?",
      [input.recipientId]
    );

    if (pref?.routine_mode === "muted") {
      deliveryStatus = "muted";
    } else if (
      pref?.quiet_hours_enabled &&
      isWithinQuietHours(
        now,
        recipientProfile?.timezone || "Asia/Dhaka",
        pref.quiet_start_hhmm,
        pref.quiet_end_hhmm
      )
    ) {
      deliveryStatus = "muted";
    }
  }

  const id = crypto.randomUUID();
  const expiresAt =
    input.expiresAtUtc ??
    new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  // Deduplicate if dedupeKey is provided
  if (input.dedupeKey) {
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM notifications WHERE recipient_id = ? AND dedupe_key = ?",
      [input.recipientId, input.dedupeKey]
    );
    if (existing) return null;
  }

  await dbExecute(
    `INSERT INTO notifications (
      id, recipient_id, guardian_id, category, priority,
      title_en, title_bn, body_en, body_bn, deep_link,
      dedupe_key, group_key, read_at_utc, expires_at_utc,
      delivery_status, retry_count, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?)`,
    [
      id,
      input.recipientId,
      input.guardianId ?? null,
      input.category,
      input.priority,
      input.titleEn,
      input.titleBn,
      input.bodyEn,
      input.bodyBn,
      input.deepLink,
      input.dedupeKey ?? null,
      input.groupKey ?? null,
      expiresAt,
      deliveryStatus,
      nowIso,
    ]
  );

  const created: AppNotification = {
    id,
    recipientId: input.recipientId,
    guardianId: input.guardianId ?? null,
    category: input.category,
    priority: input.priority,
    titleEn: input.titleEn,
    titleBn: input.titleBn,
    bodyEn: input.bodyEn,
    bodyBn: input.bodyBn,
    deepLink: input.deepLink,
    readAtUtc: null,
    expiresAtUtc: expiresAt,
    deliveryStatus,
    createdAtUtc: nowIso,
  };

  await publishRealtimeEvent([input.recipientId], "notification_created", {
    notificationId: id,
    category: input.category,
    priority: input.priority,
    guardianId: input.guardianId ?? null,
  });

  // Dispatch Web Push only when not muted and VAPID keys are configured.
  // Lock-screen privacy: NEVER include medicine names, symptoms, or GPS coordinates in push payload!
  if (deliveryStatus !== "muted" && ensureVapid()) {
    const subs = await dbQueryAll<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>("SELECT * FROM push_subscriptions WHERE user_id = ?", [
      input.recipientId,
    ]);

    if (subs.length > 0) {
      const genericPayload = JSON.stringify({
        title:
          input.priority === "urgent"
            ? "Shongi Family Urgent Alert"
            : "Shongi Family Update",
        body:
          input.priority === "urgent"
            ? "Someone in your Family Pool needs attention. Open Shongi to view."
            : "A new family care update is waiting in Shongi.",
        url: input.deepLink,
        tag: input.groupKey || input.category,
      });

      for (const sub of subs) {
        let sent = false;
        for (let attempt = 0; attempt < 2 && !sent; attempt++) {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              genericPayload,
              { TTL: input.priority === "urgent" ? 300 : 3600 }
            );
            sent = true;
          } catch (err: unknown) {
            const statusCode =
              typeof err === "object" && err && "statusCode" in err
                ? Number((err as { statusCode?: number }).statusCode)
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              await dbExecute("DELETE FROM push_subscriptions WHERE id = ?", [
                sub.id,
              ]);
              break;
            }
            await dbExecute(
              "UPDATE notifications SET retry_count = retry_count + 1 WHERE id = ?",
              [id]
            );
          }
        }
      }
    }
  }

  return created;
}

export async function listNotificationsForUser(
  userId: string
): Promise<AppNotification[]> {
  const nowIso = new Date().toISOString();
  const rows = await dbQueryAll<{
    id: string;
    recipient_id: string;
    guardian_id: string | null;
    category: AppNotification["category"];
    priority: "urgent" | "routine";
    title_en: string;
    title_bn: string;
    body_en: string;
    body_bn: string;
    deep_link: string;
    read_at_utc: string | null;
    expires_at_utc: string | null;
    delivery_status: AppNotification["deliveryStatus"];
    created_at_utc: string;
  }>(
    `SELECT n.* FROM notifications n
     LEFT JOIN guardian_sharing_grants g
       ON g.guardian_id = n.guardian_id
       AND g.caregiver_id = n.recipient_id
     WHERE n.recipient_id = ?
       AND (n.expires_at_utc IS NULL OR n.expires_at_utc > ?)
       AND (
         n.guardian_id IS NULL
         OR n.guardian_id = n.recipient_id
         OR (
           g.status = 'approved'
           AND (
             (n.category = 'medicines' AND g.share_medicines = TRUE)
             OR (n.category = 'meals' AND g.share_meals = TRUE)
             OR (n.category = 'games' AND g.share_games = TRUE)
             OR (n.category = 'check_ins' AND g.share_check_ins = TRUE)
             OR (n.category IN ('sos', 'nudges') AND g.share_emergency = TRUE)
             OR n.category = 'nudges'
           )
         )
         OR n.category IN ('invites', 'moments', 'memories', 'garden', 'fun')
       )
     ORDER BY n.created_at_utc DESC
     LIMIT 50`,
    [userId, nowIso]
  );

  return rows.map((r) => ({
    id: r.id,
    recipientId: r.recipient_id,
    guardianId: r.guardian_id,
    category: r.category,
    priority: r.priority,
    titleEn: r.title_en,
    titleBn: r.title_bn,
    bodyEn: r.body_en,
    bodyBn: r.body_bn,
    deepLink: r.deep_link,
    readAtUtc: r.read_at_utc,
    expiresAtUtc: r.expires_at_utc,
    deliveryStatus: r.delivery_status,
    createdAtUtc: r.created_at_utc,
  }));
}

export async function markNotificationRead(
  userId: string,
  notificationId: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  await dbExecute(
    "UPDATE notifications SET read_at_utc = ? WHERE id = ? AND recipient_id = ?",
    [nowIso, notificationId, userId]
  );
}

export async function getNotificationPreferences(
  caregiverId: string
): Promise<NotificationPreference[]> {
  const rows = await dbQueryAll<{
    caregiver_id: string;
    guardian_id: string;
    routine_mode: "immediate" | "digest" | "muted";
    quiet_hours_enabled: number | boolean;
    quiet_start_hhmm: string;
    quiet_end_hhmm: string;
  }>("SELECT * FROM notification_preferences WHERE caregiver_id = ?", [
    caregiverId,
  ]);
  return rows.map((r) => ({
    caregiverId: r.caregiver_id,
    guardianId: r.guardian_id,
    routineMode: r.routine_mode,
    quietHoursEnabled: Boolean(r.quiet_hours_enabled),
    quietStartHhmm: r.quiet_start_hhmm,
    quietEndHhmm: r.quiet_end_hhmm,
  }));
}

export async function upsertNotificationPreference(
  caregiverId: string,
  input: {
    guardianId: string;
    routineMode: "immediate" | "digest" | "muted";
    quietHoursEnabled: boolean;
    quietStartHhmm: string;
    quietEndHhmm: string;
  }
): Promise<NotificationPreference> {
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO notification_preferences (
      id, caregiver_id, guardian_id, routine_mode, quiet_hours_enabled,
      quiet_start_hhmm, quiet_end_hhmm, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (caregiver_id, guardian_id) DO UPDATE SET
      routine_mode = excluded.routine_mode,
      quiet_hours_enabled = excluded.quiet_hours_enabled,
      quiet_start_hhmm = excluded.quiet_start_hhmm,
      quiet_end_hhmm = excluded.quiet_end_hhmm,
      updated_at_utc = excluded.updated_at_utc`,
    [
      crypto.randomUUID(),
      caregiverId,
      input.guardianId,
      input.routineMode,
      Boolean(input.quietHoursEnabled),
      input.quietStartHhmm,
      input.quietEndHhmm,
      nowIso,
    ]
  );

  return {
    caregiverId,
    guardianId: input.guardianId,
    routineMode: input.routineMode,
    quietHoursEnabled: input.quietHoursEnabled,
    quietStartHhmm: input.quietStartHhmm,
    quietEndHhmm: input.quietEndHhmm,
  };
}

export async function savePushSubscription(
  userId: string,
  sub: { endpoint: string; p256dh: string; auth: string; userAgent?: string }
): Promise<void> {
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent`,
    [
      crypto.randomUUID(),
      userId,
      sub.endpoint,
      sub.p256dh,
      sub.auth,
      sub.userAgent ?? "",
      nowIso,
    ]
  );
}
