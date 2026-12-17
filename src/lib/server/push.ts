import crypto from "node:crypto";
import webpush from "web-push";
import {
  NOTIFICATION_PRESET_MATRICES,
  type NotificationEventMatrix,
  type NotificationPreset,
} from "@/lib/domain/caregiver-types";
import type {
  AppNotification,
  AuthProfile,
  NotificationPreference,
  SharingCategory,
} from "@/lib/domain/types";
import { isWithinQuietHours, normalizeTimezone } from "@/lib/timezone";
import { dbExecute, dbQueryAll, dbQueryOne, parseJsonValue } from "./db";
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
    | "adda"
    | "appointments"
    | "refills"
    | "tasks"
    | "system_test";
  priority: "urgent" | "routine";
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  deepLink: string;
  dedupeKey?: string;
  groupKey?: string;
  expiresAtUtc?: string;
  nowOverride?: Date;
}

function resolveMatrixCategoryEnabled(
  category: CreateNotificationInput["category"],
  matrix: NotificationEventMatrix
): boolean {
  switch (category) {
    case "medicines":
      return matrix.medicines;
    case "meals":
      return matrix.meals;
    case "check_ins":
      return matrix.mood || matrix.inactivity_followup;
    case "appointments":
      return matrix.appointments;
    case "refills":
      return matrix.refills;
    case "moments":
    case "letters":
    case "nudges":
      return matrix.family_messages;
    case "memories":
      return matrix.photos;
    case "sos":
      return matrix.sos;
    default:
      return true;
  }
}

/**
 * Checks whether a Caregiver still has active consent + preference allows delivery,
 * inserts an inbox notification, and dispatches a lock-screen-safe Web Push if configured.
 *
 * Phase 8: notifications are side effects that run AFTER the primary write has
 * committed (task created, appointment saved, SOS raised). A failure here must
 * never turn a successful action into an HTTP 500 — that made clients retry and
 * create duplicates. Failures are logged and the caller continues.
 */
export async function createAndDispatchNotification(
  input: CreateNotificationInput
): Promise<AppNotification | null> {
  try {
    return await createAndDispatchNotificationUnsafe(input);
  } catch (err) {
    console.error(
      `[notifications] could not create/dispatch ${input.category} notification:`,
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

async function createAndDispatchNotificationUnsafe(
  input: CreateNotificationInput
): Promise<AppNotification | null> {
  const now = input.nowOverride ?? new Date();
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
    input.category !== "adda" &&
    input.category !== "system_test" &&
    input.category !== "tasks"
  ) {
    const grantCategory =
      input.category === "sos"
        ? "share_emergency"
        : input.category === "medicines" || input.category === "refills" || input.category === "appointments"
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

  // Check caregiver notification preferences, event matrix & quiet hours (caregiver TZ or travel TZ)
  let deliveryStatus: "pending" | "delivered" | "failed" | "muted" = "delivered";
  if (input.guardianId && input.guardianId !== input.recipientId) {
    const pref = await dbQueryOne<{
      routine_mode: "immediate" | "digest" | "muted";
      quiet_hours_enabled: number | boolean;
      quiet_start_hhmm: string;
      quiet_end_hhmm: string;
      preset: NotificationPreset | null;
      event_matrix_json: unknown;
      emergency_bypass_quiet: number | boolean | null;
      travel_timezone: string | null;
    }>(
      "SELECT * FROM notification_preferences WHERE caregiver_id = ? AND guardian_id = ?",
      [input.recipientId, input.guardianId]
    );

    const recipientProfile = await dbQueryOne<{ timezone: string }>(
      "SELECT timezone FROM profiles WHERE id = ?",
      [input.recipientId]
    );

    const effectiveTz = normalizeTimezone(
      (pref?.travel_timezone && pref.travel_timezone.trim()) ||
        recipientProfile?.timezone ||
        "Asia/Dhaka"
    );

    if (input.priority === "routine") {
      const matrix = parseJsonValue<NotificationEventMatrix>(
        pref?.event_matrix_json,
        NOTIFICATION_PRESET_MATRICES.balanced
      );

      if (
        pref?.routine_mode === "muted" ||
        (pref && !resolveMatrixCategoryEnabled(input.category, matrix))
      ) {
        deliveryStatus = "muted";
      } else if (
        pref?.quiet_hours_enabled &&
        isWithinQuietHours(
          now,
          effectiveTz,
          pref.quiet_start_hhmm,
          pref.quiet_end_hhmm
        )
      ) {
        deliveryStatus = "muted";
      }
    } else if (input.priority === "urgent") {
      // Explicit emergency setting separate from routine quiet hours — NEVER silently mute urgent SOS!
      const bypassQuiet =
        pref?.emergency_bypass_quiet === undefined ||
        pref?.emergency_bypass_quiet === null
          ? true
          : Boolean(pref.emergency_bypass_quiet);
      if (
        !bypassQuiet &&
        pref?.quiet_hours_enabled &&
        isWithinQuietHours(
          now,
          effectiveTz,
          pref.quiet_start_hhmm,
          pref.quiet_end_hhmm
        )
      ) {
        deliveryStatus = "muted";
      }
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

  // Dispatch native mobile Expo Push notifications (Android FCM / iOS APNs via Expo Push)
  // Strict lock-screen privacy: NEVER include medication names, sugar values, or Health Vault titles.
  if (deliveryStatus !== "muted") {
    await dispatchMobilePushForNotification(created).catch(() => undefined);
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
             (n.category IN ('medicines', 'appointments', 'refills') AND g.share_medicines = TRUE)
             OR (n.category = 'meals' AND g.share_meals = TRUE)
             OR (n.category = 'games' AND g.share_games = TRUE)
             OR (n.category = 'check_ins' AND g.share_check_ins = TRUE)
             OR (n.category = 'sos' AND g.share_emergency = TRUE)
             OR n.category IN ('nudges', 'tasks')
           )
         )
         OR n.category IN ('invites', 'moments', 'memories', 'garden', 'fun', 'letters', 'ludo', 'adda', 'system_test')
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

export async function cancelStaleNotificationsForTarget(input: {
  guardianId: string;
  dedupePrefix?: string;
  category?: string;
  recipientId?: string;
}): Promise<number> {
  const nowIso = new Date().toISOString();
  if (input.dedupePrefix) {
    const res = await dbExecute(
      `UPDATE notifications
       SET expires_at_utc = ?, read_at_utc = COALESCE(read_at_utc, ?)
       WHERE guardian_id = ? AND dedupe_key LIKE ? AND (expires_at_utc IS NULL OR expires_at_utc > ?)`,
      [nowIso, nowIso, input.guardianId, `${input.dedupePrefix}%`, nowIso]
    );
    return res.rowCount;
  }
  if (input.recipientId && input.category) {
    const res = await dbExecute(
      `UPDATE notifications
       SET expires_at_utc = ?, read_at_utc = COALESCE(read_at_utc, ?)
       WHERE guardian_id = ? AND recipient_id = ? AND category = ? AND (expires_at_utc IS NULL OR expires_at_utc > ?)`,
      [nowIso, nowIso, input.guardianId, input.recipientId, input.category, nowIso]
    );
    return res.rowCount;
  }
  if (input.recipientId) {
    const res = await dbExecute(
      `UPDATE notifications
       SET expires_at_utc = ?, read_at_utc = COALESCE(read_at_utc, ?)
       WHERE guardian_id = ? AND recipient_id = ? AND (expires_at_utc IS NULL OR expires_at_utc > ?)`,
      [nowIso, nowIso, input.guardianId, input.recipientId, nowIso]
    );
    return res.rowCount;
  }
  return 0;
}

export async function sendSafeSelfTestNotification(
  user: AuthProfile
): Promise<{ notification: AppNotification | null; pushConfigured: boolean }> {
  const pushConfigured = ensureVapid();
  const notif = await createAndDispatchNotification({
    recipientId: user.id,
    guardianId: null,
    category: "system_test",
    priority: "routine",
    titleEn: "[Self-Test] Shongi alerts are working",
    titleBn: "[পরীক্ষা] সঙ্গী বিজ্ঞপ্তি সঠিকভাবে কাজ করছে",
    bodyEn:
      "Only you received this safe test alert. No parent or family member was notified.",
    bodyBn:
      "শুধুমাত্র আপনি এই নিরাপদ পরীক্ষামূলক বিজ্ঞপ্তিটি পেয়েছেন। কোনো অভিভাবককে জানানো হয়নি।",
    deepLink: "/caregiver?tab=alerts",
  });
  return { notification: notif, pushConfigured };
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
    preset: NotificationPreset | null;
    event_matrix_json: unknown;
    emergency_bypass_quiet: number | boolean | null;
    digest_time_hhmm: string | null;
    travel_timezone: string | null;
  }>("SELECT * FROM notification_preferences WHERE caregiver_id = ?", [
    caregiverId,
  ]);
  return rows.map((r) => {
    const preset: NotificationPreset =
      r.preset &&
      ["essential", "balanced", "detailed", "custom"].includes(r.preset)
        ? r.preset
        : "balanced";
    const defaultMatrix =
      preset === "custom"
        ? NOTIFICATION_PRESET_MATRICES.balanced
        : NOTIFICATION_PRESET_MATRICES[preset];
    return {
      caregiverId: r.caregiver_id,
      guardianId: r.guardian_id,
      routineMode: r.routine_mode,
      quietHoursEnabled: Boolean(r.quiet_hours_enabled),
      quietStartHhmm: r.quiet_start_hhmm,
      quietEndHhmm: r.quiet_end_hhmm,
      preset,
      eventMatrix: parseJsonValue<NotificationEventMatrix>(
        r.event_matrix_json,
        defaultMatrix
      ),
      emergencyBypassQuiet:
        r.emergency_bypass_quiet === null ||
        r.emergency_bypass_quiet === undefined
          ? true
          : Boolean(r.emergency_bypass_quiet),
      digestTimeHhmm: r.digest_time_hhmm || "20:00",
      travelTimezone: r.travel_timezone || "",
    };
  });
}

export async function upsertNotificationPreference(
  caregiverId: string,
  input: {
    guardianId: string;
    routineMode: "immediate" | "digest" | "muted";
    quietHoursEnabled: boolean;
    quietStartHhmm: string;
    quietEndHhmm: string;
    preset?: NotificationPreset;
    eventMatrix?: NotificationEventMatrix;
    emergencyBypassQuiet?: boolean;
    digestTimeHhmm?: string;
    travelTimezone?: string;
  }
): Promise<NotificationPreference> {
  const nowIso = new Date().toISOString();
  const preset: NotificationPreset = input.preset ?? "balanced";
  const matrix: NotificationEventMatrix =
    input.eventMatrix ??
    (preset === "custom"
      ? NOTIFICATION_PRESET_MATRICES.balanced
      : NOTIFICATION_PRESET_MATRICES[preset]);
  const emergencyBypassQuiet =
    input.emergencyBypassQuiet === undefined
      ? true
      : Boolean(input.emergencyBypassQuiet);
  const digestTimeHhmm = input.digestTimeHhmm || "20:00";
  const travelTimezone = input.travelTimezone?.trim()
    ? normalizeTimezone(input.travelTimezone.trim())
    : "";

  await dbExecute(
    `INSERT INTO notification_preferences (
      id, caregiver_id, guardian_id, routine_mode, quiet_hours_enabled,
      quiet_start_hhmm, quiet_end_hhmm, preset, event_matrix_json,
      emergency_bypass_quiet, digest_time_hhmm, travel_timezone, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (caregiver_id, guardian_id) DO UPDATE SET
      routine_mode = excluded.routine_mode,
      quiet_hours_enabled = excluded.quiet_hours_enabled,
      quiet_start_hhmm = excluded.quiet_start_hhmm,
      quiet_end_hhmm = excluded.quiet_end_hhmm,
      preset = excluded.preset,
      event_matrix_json = excluded.event_matrix_json,
      emergency_bypass_quiet = excluded.emergency_bypass_quiet,
      digest_time_hhmm = excluded.digest_time_hhmm,
      travel_timezone = excluded.travel_timezone,
      updated_at_utc = excluded.updated_at_utc`,
    [
      crypto.randomUUID(),
      caregiverId,
      input.guardianId,
      input.routineMode,
      Boolean(input.quietHoursEnabled),
      input.quietStartHhmm,
      input.quietEndHhmm,
      preset,
      JSON.stringify(matrix),
      emergencyBypassQuiet,
      digestTimeHhmm,
      travelTimezone,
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
    preset,
    eventMatrix: matrix,
    emergencyBypassQuiet,
    digestTimeHhmm,
    travelTimezone,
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

export interface MobilePushDeviceRecord {
  id: string;
  userId: string;
  installationId: string;
  platform: "android" | "ios";
  expoPushToken: string;
  deviceName: string;
  appEnv: string;
  active: boolean;
  updatedAtUtc: string;
}

export async function registerMobilePushDevice(
  userId: string,
  input: {
    installationId: string;
    platform: "android" | "ios";
    expoPushToken: string;
    deviceName?: string;
    appEnv?: string;
  }
): Promise<MobilePushDeviceRecord> {
  const nowIso = new Date().toISOString();
  const installationId = input.installationId.trim();
  const expoPushToken = input.expoPushToken.trim();
  const deviceName = (input.deviceName ?? "").trim().slice(0, 120);
  const appEnv = (input.appEnv ?? "development").trim().slice(0, 40);

  // Critical account-switch privacy guard: deactivate this installation on any previous account on the same phone!
  await dbExecute(
    `UPDATE mobile_push_devices
     SET active = FALSE, updated_at_utc = ?
     WHERE installation_id = ? AND user_id <> ?`,
    [nowIso, installationId, userId]
  );

  const id = crypto.randomUUID();
  await dbExecute(
    `INSERT INTO mobile_push_devices (
      id, user_id, installation_id, platform, expo_push_token,
      device_name, app_env, active, created_at_utc, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?)
    ON CONFLICT (user_id, installation_id) DO UPDATE SET
      platform = excluded.platform,
      expo_push_token = excluded.expo_push_token,
      device_name = excluded.device_name,
      app_env = excluded.app_env,
      active = TRUE,
      updated_at_utc = excluded.updated_at_utc`,
    [
      id,
      userId,
      installationId,
      input.platform,
      expoPushToken,
      deviceName,
      appEnv,
      nowIso,
      nowIso,
    ]
  );

  return {
    id,
    userId,
    installationId,
    platform: input.platform,
    expoPushToken,
    deviceName,
    appEnv,
    active: true,
    updatedAtUtc: nowIso,
  };
}

export async function unregisterMobilePushDevice(
  userId: string,
  installationId: string
): Promise<void> {
  await dbExecute(
    "DELETE FROM mobile_push_devices WHERE user_id = ? AND installation_id = ?",
    [userId, installationId.trim()]
  );
}

export async function listMobilePushDevicesForUser(
  userId: string
): Promise<MobilePushDeviceRecord[]> {
  const rows = await dbQueryAll<{
    id: string;
    user_id: string;
    installation_id: string;
    platform: "android" | "ios";
    expo_push_token: string;
    device_name: string;
    app_env: string;
    active: number | boolean;
    updated_at_utc: string;
  }>(
    "SELECT * FROM mobile_push_devices WHERE user_id = ? AND active = TRUE ORDER BY updated_at_utc DESC",
    [userId]
  );
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    installationId: r.installation_id,
    platform: r.platform,
    expoPushToken: r.expo_push_token,
    deviceName: r.device_name,
    appEnv: r.app_env,
    active: Boolean(r.active),
    updatedAtUtc: r.updated_at_utc,
  }));
}

async function dispatchMobilePushForNotification(
  notif: AppNotification
): Promise<void> {
  if (process.env.SHONGI_DISABLE_EXTERNAL_PUSH === "true") return;
  const devices = await listMobilePushDevicesForUser(notif.recipientId);
  const validTokens = devices.filter(
    (d) =>
      d.expoPushToken.startsWith("ExponentPushToken[") ||
      d.expoPushToken.startsWith("ExpoPushToken[")
  );
  if (validTokens.length === 0) return;

  const recipient = await dbQueryOne<{ language: string }>(
    "SELECT language FROM profiles WHERE id = ?",
    [notif.recipientId]
  );
  const isBn = recipient?.language === "bn";
  const isUrgent = notif.priority === "urgent";

  // Lock-screen-safe copy: NEVER include medicine names, blood sugar values, or Vault document titles
  const title = isUrgent
    ? isBn
      ? "সঙ্গী জরুরি সতর্কতা"
      : "Shongi Family Urgent Alert"
    : isBn
      ? "সঙ্গী পারিবারিক আপডেট"
      : "Shongi Family Update";
  const body = isUrgent
    ? isBn
      ? "পরিবারের কারও জরুরি মনোযোগ প্রয়োজন। দেখতে সঙ্গী খুলুন।"
      : "Someone in your Family Pool needs urgent attention. Open Shongi to view."
    : isBn
      ? "একটি নতুন পারিবারিক আপডেট এসেছে। দেখতে সঙ্গী খুলুন।"
      : "A new family care update is waiting in Shongi.";

  const messages = validTokens.map((d) => ({
    to: d.expoPushToken,
    sound: "default",
    priority: isUrgent ? "high" : "default",
    channelId: isUrgent ? "shongi-sos-urgent" : "shongi-routine",
    title,
    body,
    data: {
      notificationId: notif.id,
      category: notif.category,
      guardianId: notif.guardianId,
      deepLink: notif.deepLink,
      priority: notif.priority,
    },
  }));

  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(messages),
  });
  if (!res.ok) return;

  const payload = (await res.json().catch(() => ({}))) as {
    data?: { status?: string; details?: { error?: string } }[];
  };
  const tickets = Array.isArray(payload.data) ? payload.data : [];
  for (let i = 0; i < tickets.length && i < validTokens.length; i++) {
    if (tickets[i]?.details?.error === "DeviceNotRegistered") {
      await dbExecute(
        "UPDATE mobile_push_devices SET active = FALSE, updated_at_utc = ? WHERE id = ?",
        [new Date().toISOString(), validTokens[i].id]
      );
    }
  }
}
