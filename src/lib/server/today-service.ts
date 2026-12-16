import crypto from "node:crypto";
import type {
  AuthProfile,
  DailyMoodEntry,
  DailyMoodLevel,
  FamilyCircleMember,
  FamilyGardenState,
  FamilyMemory,
  FamilyMoment,
  FamilyMomentType,
  GardenEventKind,
  GardenRewardType,
  MemoryAudienceScope,
  MomentReactionKey,
  TodayHubPayload,
  UserRole,
  UserTodayPreferences,
} from "@/lib/domain/types";
import {
  getLastNDatesInTimezone,
  getLocalDateInTimezone,
  normalizeTimezone,
} from "@/lib/timezone";
import { AuthError } from "./auth";
import { getUserActivePool } from "./care-service";
import {
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  parseJsonValue,
  type DbClient,
} from "./db";
import { createAndDispatchNotification } from "./push";
import { publishRealtimeEvent } from "./realtime";

const ALLOWED_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const ALLOWED_AUDIO_RE = /^data:audio\/(webm|ogg|mp4|mpeg|wav|x-m4a)(;codecs=[^;]+)?;base64,[A-Za-z0-9+/=]+$/i;
const MAX_MEDIA_BASE64_CHARS = 2_100_000; // ~1.5 MB binary

export function validateImageDataUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_MEDIA_BASE64_CHARS) {
    throw new AuthError("Image file is too large (max 1.5 MB).", 413, "MEDIA_TOO_LARGE");
  }
  if (!ALLOWED_IMAGE_RE.test(trimmed)) {
    throw new AuthError("Only JPEG, PNG, or WebP images are supported.", 400, "INVALID_MEDIA_TYPE");
  }
  return trimmed;
}

export function validateAudioDataUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_MEDIA_BASE64_CHARS) {
    throw new AuthError("Voice recording is too large (max 1.5 MB).", 413, "MEDIA_TOO_LARGE");
  }
  if (!ALLOWED_AUDIO_RE.test(trimmed)) {
    throw new AuthError("Unsupported audio format.", 400, "INVALID_MEDIA_TYPE");
  }
  return trimmed;
}

const DEFAULT_PREFERENCES: UserTodayPreferences = {
  preferredCity: "",
  cityLat: null,
  cityLng: null,
  companionVoiceLang: "bn-BD",
  notifyMoments: true,
  notifyMemories: true,
  notifyGarden: true,
  notifyFun: false,
};

export async function getUserTodayPreferences(
  userId: string
): Promise<UserTodayPreferences> {
  const row = await dbQueryOne<{
    preferred_city: string;
    city_lat: number | null;
    city_lng: number | null;
    companion_voice_lang: "bn-BD" | "en-US";
    notify_moments: number | boolean;
    notify_memories: number | boolean;
    notify_garden: number | boolean;
    notify_fun: number | boolean;
  }>("SELECT * FROM user_today_preferences WHERE user_id = ?", [userId]);

  if (!row) return { ...DEFAULT_PREFERENCES };
  return {
    preferredCity: row.preferred_city ?? "",
    cityLat: row.city_lat === null ? null : Number(row.city_lat),
    cityLng: row.city_lng === null ? null : Number(row.city_lng),
    companionVoiceLang:
      row.companion_voice_lang === "en-US" ? "en-US" : "bn-BD",
    notifyMoments: Boolean(row.notify_moments),
    notifyMemories: Boolean(row.notify_memories),
    notifyGarden: Boolean(row.notify_garden),
    notifyFun: Boolean(row.notify_fun),
  };
}

export async function updateUserTodayPreferences(
  userId: string,
  patch: Partial<UserTodayPreferences>
): Promise<UserTodayPreferences> {
  const current = await getUserTodayPreferences(userId);
  const next: UserTodayPreferences = {
    preferredCity:
      patch.preferredCity !== undefined
        ? patch.preferredCity.trim().slice(0, 80)
        : current.preferredCity,
    cityLat: patch.cityLat !== undefined ? patch.cityLat : current.cityLat,
    cityLng: patch.cityLng !== undefined ? patch.cityLng : current.cityLng,
    companionVoiceLang:
      patch.companionVoiceLang === "en-US" || patch.companionVoiceLang === "bn-BD"
        ? patch.companionVoiceLang
        : current.companionVoiceLang,
    notifyMoments:
      patch.notifyMoments !== undefined
        ? Boolean(patch.notifyMoments)
        : current.notifyMoments,
    notifyMemories:
      patch.notifyMemories !== undefined
        ? Boolean(patch.notifyMemories)
        : current.notifyMemories,
    notifyGarden:
      patch.notifyGarden !== undefined
        ? Boolean(patch.notifyGarden)
        : current.notifyGarden,
    notifyFun:
      patch.notifyFun !== undefined
        ? Boolean(patch.notifyFun)
        : current.notifyFun,
  };

  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO user_today_preferences (
      user_id, preferred_city, city_lat, city_lng, companion_voice_lang,
      notify_moments, notify_memories, notify_garden, notify_fun, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET
      preferred_city = excluded.preferred_city,
      city_lat = excluded.city_lat,
      city_lng = excluded.city_lng,
      companion_voice_lang = excluded.companion_voice_lang,
      notify_moments = excluded.notify_moments,
      notify_memories = excluded.notify_memories,
      notify_garden = excluded.notify_garden,
      notify_fun = excluded.notify_fun,
      updated_at_utc = excluded.updated_at_utc`,
    [
      userId,
      next.preferredCity,
      next.cityLat,
      next.cityLng,
      next.companionVoiceLang,
      next.notifyMoments,
      next.notifyMemories,
      next.notifyGarden,
      next.notifyFun,
      nowIso,
    ]
  );

  return next;
}

// ============================================================================
// Living Family Garden (Never decreases, never rewards medical tasks)
// ============================================================================

const STAGE_THRESHOLDS = [0, 3, 7, 13, 21] as const;

function computeGardenStage(points: number): {
  stage: 1 | 2 | 3 | 4 | 5;
  nextStagePoints: number;
} {
  if (points >= STAGE_THRESHOLDS[4]) return { stage: 5, nextStagePoints: 21 };
  if (points >= STAGE_THRESHOLDS[3]) return { stage: 4, nextStagePoints: 21 };
  if (points >= STAGE_THRESHOLDS[2]) return { stage: 3, nextStagePoints: 13 };
  if (points >= STAGE_THRESHOLDS[1]) return { stage: 2, nextStagePoints: 7 };
  return { stage: 1, nextStagePoints: 3 };
}

function computeUnlockedDecorations(counts: {
  leaves: number;
  flowers: number;
  butterflies: number;
  plants: number;
  hearts: number;
}): string[] {
  const decs: string[] = [];
  if (counts.leaves + counts.hearts >= 2) decs.push("wooden_bench");
  if (counts.flowers >= 1 || counts.leaves >= 4) decs.push("stepping_stones");
  if (counts.hearts >= 2) decs.push("warm_lantern");
  if (counts.butterflies >= 1 || counts.plants >= 2) decs.push("birdhouse");
  if (counts.leaves + counts.flowers + counts.butterflies + counts.plants + counts.hearts >= 12) {
    decs.push("jasmine_arch");
  }
  return decs;
}

async function resolveGardenIdentity(
  userId: string,
  tx?: DbClient
): Promise<{ gardenKey: string; poolId: string | null }> {
  const row = tx
    ? await tx.queryOne<{ pool_id: string }>(
        "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
        [userId]
      )
    : await dbQueryOne<{ pool_id: string }>(
        "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
        [userId]
      );
  if (row?.pool_id) {
    return { gardenKey: `pool:${row.pool_id}`, poolId: row.pool_id };
  }
  return { gardenKey: `solo:${userId}`, poolId: null };
}

export async function getGardenStateForUser(
  userId: string
): Promise<FamilyGardenState> {
  const { gardenKey, poolId } = await resolveGardenIdentity(userId);
  const nowIso = new Date().toISOString();

  let row = await dbQueryOne<{
    garden_key: string;
    pool_id: string | null;
    stage: number;
    leaves_count: number;
    flowers_count: number;
    butterflies_count: number;
    plants_count: number;
    hearts_count: number;
    decorations_json: unknown;
    updated_at_utc: string;
  }>("SELECT * FROM family_gardens WHERE garden_key = ?", [gardenKey]);

  if (!row) {
    await dbExecute(
      `INSERT INTO family_gardens (
        garden_key, pool_id, owner_id, stage, leaves_count, flowers_count,
        butterflies_count, plants_count, hearts_count, decorations_json, updated_at_utc
      ) VALUES (?, ?, ?, 1, 0, 0, 0, 0, 0, '[]', ?)
      ON CONFLICT (garden_key) DO NOTHING`,
      [gardenKey, poolId, poolId ? null : userId, nowIso]
    );
    row = await dbQueryOne("SELECT * FROM family_gardens WHERE garden_key = ?", [
      gardenKey,
    ]);
  }

  const eventsRows = await dbQueryAll<{
    id: string;
    garden_key: string;
    actor_id: string;
    actor_name: string;
    event_kind: GardenEventKind;
    reward_type: GardenRewardType;
    label_en: string;
    label_bn: string;
    created_at_utc: string;
  }>(
    `SELECT e.*, p.display_name AS actor_name
     FROM garden_events e
     JOIN profiles p ON p.id = e.actor_id
     WHERE e.garden_key = ?
     ORDER BY e.created_at_utc DESC
     LIMIT 16`,
    [gardenKey]
  );

  const leaves = Number(row?.leaves_count ?? 0);
  const flowers = Number(row?.flowers_count ?? 0);
  const butterflies = Number(row?.butterflies_count ?? 0);
  const plants = Number(row?.plants_count ?? 0);
  const hearts = Number(row?.hearts_count ?? 0);
  const totalPoints = leaves + flowers * 2 + butterflies * 2 + plants * 2 + hearts;
  const { stage, nextStagePoints } = computeGardenStage(totalPoints);

  return {
    gardenKey,
    poolId,
    stage: Math.max(stage, Number(row?.stage ?? 1)) as 1 | 2 | 3 | 4 | 5,
    leavesCount: leaves,
    flowersCount: flowers,
    butterfliesCount: butterflies,
    plantsCount: plants,
    heartsCount: hearts,
    decorations: parseJsonValue<string[]>(row?.decorations_json, []),
    totalGrowthPoints: totalPoints,
    nextStagePoints,
    updatedAtUtc: row?.updated_at_utc ?? nowIso,
    recentEvents: eventsRows.map((e) => ({
      id: e.id,
      gardenKey: e.garden_key,
      actorId: e.actor_id,
      actorName: e.actor_name,
      eventKind: e.event_kind,
      rewardType: e.reward_type,
      labelEn: e.label_en,
      labelBn: e.label_bn,
      createdAtUtc: e.created_at_utc,
    })),
  };
}

/**
 * Awards a non-medical garden growth event idempotently via dedupeKey.
 * Never removes progress and never accepts medication events.
 */
export async function recordGardenRewardEvent(
  actor: AuthProfile,
  input: {
    eventKind: GardenEventKind;
    dedupeKey: string;
    labelEn: string;
    labelBn: string;
  }
): Promise<{ rewarded: boolean; garden: FamilyGardenState }> {
  const rewardMap: Record<GardenEventKind, GardenRewardType> = {
    daily_checkin: "leaf",
    family_call: "flower",
    photo_shared: "butterfly",
    daily_puzzle: "plant",
    love_sent: "heart",
    milestone: "decoration",
  };
  const rewardType = rewardMap[input.eventKind];
  const nowIso = new Date().toISOString();

  const result = await dbTransaction(async (tx) => {
    const { gardenKey, poolId } = await resolveGardenIdentity(actor.id, tx);

    await tx.execute(
      `INSERT INTO family_gardens (
        garden_key, pool_id, owner_id, stage, leaves_count, flowers_count,
        butterflies_count, plants_count, hearts_count, decorations_json, updated_at_utc
      ) VALUES (?, ?, ?, 1, 0, 0, 0, 0, 0, '[]', ?)
      ON CONFLICT (garden_key) DO NOTHING`,
      [gardenKey, poolId, poolId ? null : actor.id, nowIso]
    );

    const scopedDedupe = `${gardenKey}:${input.dedupeKey}`;
    const existing = await tx.queryOne<{ id: string }>(
      "SELECT id FROM garden_events WHERE dedupe_key = ?",
      [scopedDedupe]
    );
    if (existing) {
      return { rewarded: false, poolId, gardenKey, stageUp: false, nextStage: 1 };
    }

    await tx.execute(
      `INSERT INTO garden_events (
        id, garden_key, pool_id, actor_id, event_kind, reward_type,
        label_en, label_bn, dedupe_key, created_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        gardenKey,
        poolId,
        actor.id,
        input.eventKind,
        rewardType,
        input.labelEn,
        input.labelBn,
        scopedDedupe,
        nowIso,
      ]
    );

    const gRow = await tx.queryOne<{
      stage: number;
      leaves_count: number;
      flowers_count: number;
      butterflies_count: number;
      plants_count: number;
      hearts_count: number;
    }>("SELECT * FROM family_gardens WHERE garden_key = ?", [gardenKey]);

    const leaves = Number(gRow?.leaves_count ?? 0) + (rewardType === "leaf" ? 1 : 0);
    const flowers = Number(gRow?.flowers_count ?? 0) + (rewardType === "flower" ? 1 : 0);
    const butterflies = Number(gRow?.butterflies_count ?? 0) + (rewardType === "butterfly" ? 1 : 0);
    const plants = Number(gRow?.plants_count ?? 0) + (rewardType === "plant" ? 1 : 0);
    const hearts = Number(gRow?.hearts_count ?? 0) + (rewardType === "heart" ? 1 : 0);

    const points = leaves + flowers * 2 + butterflies * 2 + plants * 2 + hearts;
    const prevStage = Number(gRow?.stage ?? 1);
    const { stage: computedStage } = computeGardenStage(points);
    const nextStage = Math.max(prevStage, computedStage);
    const decorations = computeUnlockedDecorations({
      leaves,
      flowers,
      butterflies,
      plants,
      hearts,
    });

    await tx.execute(
      `UPDATE family_gardens
       SET stage = ?, leaves_count = ?, flowers_count = ?, butterflies_count = ?,
           plants_count = ?, hearts_count = ?, decorations_json = ?, updated_at_utc = ?
       WHERE garden_key = ?`,
      [
        nextStage,
        leaves,
        flowers,
        butterflies,
        plants,
        hearts,
        JSON.stringify(decorations),
        nowIso,
        gardenKey,
      ]
    );

    return {
      rewarded: true,
      poolId,
      gardenKey,
      stageUp: nextStage > prevStage,
      nextStage,
    };
  });

  if (result.rewarded && result.poolId) {
    const members = await dbQueryAll<{ user_id: string }>(
      "SELECT user_id FROM pool_memberships WHERE pool_id = ? AND status = 'active'",
      [result.poolId]
    );
    const memberIds = members.map((m) => m.user_id);
    await publishRealtimeEvent(memberIds, "garden_updated", {
      gardenKey: result.gardenKey,
      eventKind: input.eventKind,
      stage: result.nextStage,
    });

    if (rewardType === "flower" || result.stageUp) {
      for (const uid of memberIds) {
        if (uid === actor.id) continue;
        const pref = await getUserTodayPreferences(uid);
        if (!pref.notifyGarden) continue;
        await createAndDispatchNotification({
          recipientId: uid,
          category: "garden",
          priority: "routine",
          titleEn: result.stageUp
            ? "Your family garden grew to a new stage"
            : "A new flower bloomed in your family garden",
          titleBn: result.stageUp
            ? "আপনাদের পারিবারিক বাগান নতুন ধাপে পৌঁছেছে"
            : "আপনাদের পারিবারিক বাগানে নতুন ফুল ফুটেছে",
          bodyEn: input.labelEn,
          bodyBn: input.labelBn,
          deepLink: "/parent",
          dedupeKey: `garden:${result.gardenKey}:${input.dedupeKey}:${uid}`,
        });
      }
    }
  }

  const garden = await getGardenStateForUser(actor.id);
  return { rewarded: result.rewarded, garden };
}

// ============================================================================
// Family Moments (Bidirectional Guardian <-> Caregiver Affection & Notes)
// ============================================================================

async function hydrateMoments(
  rows: Array<{
    id: string;
    pool_id: string;
    sender_id: string;
    sender_name: string;
    sender_relationship: string;
    sender_avatar_color: string;
    recipient_id: string;
    recipient_name: string;
    recipient_relationship: string;
    moment_type: FamilyMomentType;
    message_text: string;
    audio_data_url: string | null;
    photo_data_url: string | null;
    reply_to_moment_id: string | null;
    read_at_utc: string | null;
    created_at_utc: string;
  }>
): Promise<FamilyMoment[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => "?").join(",");
  const rxRows = await dbQueryAll<{
    id: string;
    moment_id: string;
    user_id: string;
    user_name: string;
    reaction_key: MomentReactionKey;
    created_at_utc: string;
  }>(
    `SELECT r.*, p.display_name AS user_name
     FROM moment_reactions r
     JOIN profiles p ON p.id = r.user_id
     WHERE r.moment_id IN (${placeholders})
     ORDER BY r.created_at_utc ASC`,
    ids
  );

  const rxByMoment = new Map<string, FamilyMoment["reactions"]>();
  for (const rx of rxRows) {
    const list = rxByMoment.get(rx.moment_id) ?? [];
    list.push({
      id: rx.id,
      momentId: rx.moment_id,
      userId: rx.user_id,
      userName: rx.user_name,
      reactionKey: rx.reaction_key,
      createdAtUtc: rx.created_at_utc,
    });
    rxByMoment.set(rx.moment_id, list);
  }

  return rows.map((r) => ({
    id: r.id,
    poolId: r.pool_id,
    senderId: r.sender_id,
    senderName: r.sender_name,
    senderRelationship: r.sender_relationship ?? "",
    senderAvatarColor: r.sender_avatar_color || "#FCECE0",
    recipientId: r.recipient_id,
    recipientName: r.recipient_name,
    recipientRelationship: r.recipient_relationship ?? "",
    momentType: r.moment_type,
    messageText: r.message_text ?? "",
    audioDataUrl: r.audio_data_url,
    photoDataUrl: r.photo_data_url,
    replyToMomentId: r.reply_to_moment_id,
    readAtUtc: r.read_at_utc,
    createdAtUtc: r.created_at_utc,
    reactions: rxByMoment.get(r.id) ?? [],
  }));
}

export async function listFamilyMomentsForUser(
  userId: string
): Promise<FamilyMoment[]> {
  const { pool } = await getUserActivePool(userId);
  if (!pool) return [];

  const rows = await dbQueryAll<{
    id: string;
    pool_id: string;
    sender_id: string;
    sender_name: string;
    sender_relationship: string;
    sender_avatar_color: string;
    recipient_id: string;
    recipient_name: string;
    recipient_relationship: string;
    moment_type: FamilyMomentType;
    message_text: string;
    audio_data_url: string | null;
    photo_data_url: string | null;
    reply_to_moment_id: string | null;
    read_at_utc: string | null;
    created_at_utc: string;
  }>(
    `SELECT m.*,
            s.display_name AS sender_name, s.relationship_label AS sender_relationship, s.avatar_color AS sender_avatar_color,
            rec.display_name AS recipient_name, rec.relationship_label AS recipient_relationship
     FROM family_moments m
     JOIN profiles s ON s.id = m.sender_id
     JOIN profiles rec ON rec.id = m.recipient_id
     WHERE m.pool_id = ?
       AND (m.sender_id = ? OR m.recipient_id = ?)
     ORDER BY m.created_at_utc DESC
     LIMIT 30`,
    [pool.id, userId, userId]
  );

  return hydrateMoments(rows);
}

const MOMENT_COPY: Record<
  FamilyMomentType,
  { en: string; bn: string }
> = {
  love: { en: "sent you a little love.", bn: "আপনাকে একটু ভালোবাসা পাঠিয়েছেন।" },
  hug: { en: "sent you a warm hug.", bn: "আপনাকে একটা উষ্ণ আলিঙ্গন পাঠিয়েছেন।" },
  good_morning: { en: "wished you a warm good morning.", bn: "আপনাকে শুভ সকাল জানিয়েছেন।" },
  good_night: { en: "wished you a peaceful good night.", bn: "আপনাকে শুভ রাত্রি জানিয়েছেন।" },
  voice: { en: "sent you a voice message.", bn: "আপনাকে একটি ভয়েস বার্তা পাঠিয়েছেন।" },
  photo: { en: "shared a family photo with you.", bn: "আপনার সাথে একটি ছবি শেয়ার করেছেন।" },
  note: { en: "sent you a personal note.", bn: "আপনাকে একটি নোট পাঠিয়েছেন।" },
};

export async function sendFamilyMoment(
  sender: AuthProfile,
  input: {
    recipientId: string;
    momentType: FamilyMomentType;
    messageText?: string;
    audioDataUrl?: string | null;
    photoDataUrl?: string | null;
    replyToMomentId?: string | null;
    idempotencyKey?: string;
  }
): Promise<{ moment: FamilyMoment; created: boolean; garden: FamilyGardenState }> {
  if (input.recipientId === sender.id) {
    throw new AuthError("Please choose a family member to send to.", 400);
  }

  const { pool, memberships } = await getUserActivePool(sender.id);
  if (!pool) {
    throw new AuthError(
      "Connect with a family member first to send moments.",
      400,
      "NO_POOL"
    );
  }
  const recipientMember = memberships.find((m) => m.userId === input.recipientId);
  if (!recipientMember) {
    throw new AuthError(
      "You can only send moments to active members of your Family Pool.",
      403,
      "FORBIDDEN_RECIPIENT"
    );
  }

  const safePhoto = validateImageDataUrl(input.photoDataUrl);
  const safeAudio = validateAudioDataUrl(input.audioDataUrl);
  const cleanMsg = (input.messageText ?? "").trim().slice(0, 400);

  if (input.momentType === "voice" && !safeAudio) {
    throw new AuthError("Please record a voice clip before sending.", 400);
  }
  if (input.momentType === "photo" && !safePhoto) {
    throw new AuthError("Please choose a photo before sending.", 400);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const localDate = getLocalDateInTimezone(now, sender.timezone);

  // Idempotency guard against accidental double-taps
  if (input.idempotencyKey) {
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM family_moments WHERE sender_id = ? AND idempotency_key = ?",
      [sender.id, input.idempotencyKey]
    );
    if (existing) {
      const moments = await listFamilyMomentsForUser(sender.id);
      const found = moments.find((m) => m.id === existing.id);
      const garden = await getGardenStateForUser(sender.id);
      if (found) return { moment: found, created: false, garden };
    }
  }

  const momentId = crypto.randomUUID();
  await dbExecute(
    `INSERT INTO family_moments (
      id, pool_id, sender_id, recipient_id, moment_type, message_text,
      audio_data_url, photo_data_url, reply_to_moment_id, read_at_utc,
      idempotency_key, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    [
      momentId,
      pool.id,
      sender.id,
      input.recipientId,
      input.momentType,
      cleanMsg,
      safeAudio,
      safePhoto,
      input.replyToMomentId ?? null,
      input.idempotencyKey ?? null,
      nowIso,
    ]
  );

  // Reward Living Family Garden (deduped cleanly per day so repeated taps never farm rewards)
  const gardenKind: GardenEventKind =
    input.momentType === "photo" ? "photo_shared" : "love_sent";
  const { garden } = await recordGardenRewardEvent(sender, {
    eventKind: gardenKind,
    dedupeKey: `${gardenKind}:${sender.id}:${localDate}`,
    labelEn:
      gardenKind === "photo_shared"
        ? `${sender.displayName} shared a family photo`
        : `${sender.displayName} sent love to ${recipientMember.displayName || "family"}`,
    labelBn:
      gardenKind === "photo_shared"
        ? `${sender.displayName} পরিবারের সাথে ছবি শেয়ার করেছেন`
        : `${sender.displayName} ${recipientMember.displayName || "পরিবারকে"} ভালোবাসা পাঠিয়েছেন`,
  });

  await publishRealtimeEvent([sender.id, input.recipientId], "moment_created", {
    momentId,
    senderId: sender.id,
    recipientId: input.recipientId,
    momentType: input.momentType,
  });

  const recPref = await getUserTodayPreferences(input.recipientId);
  if (recPref.notifyMoments) {
    const desc = MOMENT_COPY[input.momentType];
    const recipientRow = await dbQueryOne<{ role: UserRole }>(
      "SELECT role FROM profiles WHERE id = ?",
      [input.recipientId]
    );
    await createAndDispatchNotification({
      recipientId: input.recipientId,
      category: "moments",
      priority: "routine",
      titleEn: `${sender.displayName} ${desc.en}`,
      titleBn: `${sender.displayName} ${desc.bn}`,
      bodyEn: cleanMsg || "Open Shongi to see and reply.",
      bodyBn: cleanMsg || "দেখতে ও উত্তর দিতে সঙ্গী খুলুন।",
      deepLink: recipientRow?.role === "caregiver" ? "/caregiver" : "/parent",
      dedupeKey: `moment:${momentId}`,
    });
  }

  const all = await listFamilyMomentsForUser(sender.id);
  const createdMoment = all.find((m) => m.id === momentId)!;
  return { moment: createdMoment, created: true, garden };
}

export async function updateFamilyMoment(
  user: AuthProfile,
  momentId: string,
  input: { markRead?: boolean; reactionKey?: MomentReactionKey | null }
): Promise<FamilyMoment> {
  const row = await dbQueryOne<{
    id: string;
    pool_id: string;
    sender_id: string;
    recipient_id: string;
  }>("SELECT id, pool_id, sender_id, recipient_id FROM family_moments WHERE id = ?", [
    momentId,
  ]);
  if (!row || (row.sender_id !== user.id && row.recipient_id !== user.id)) {
    throw new AuthError("Moment not found.", 404);
  }

  const nowIso = new Date().toISOString();
  if (input.markRead && row.recipient_id === user.id) {
    await dbExecute(
      "UPDATE family_moments SET read_at_utc = COALESCE(read_at_utc, ?) WHERE id = ?",
      [nowIso, momentId]
    );
  }

  if (input.reactionKey !== undefined) {
    if (input.reactionKey === null) {
      await dbExecute(
        "DELETE FROM moment_reactions WHERE moment_id = ? AND user_id = ?",
        [momentId, user.id]
      );
    } else {
      await dbExecute(
        `INSERT INTO moment_reactions (id, moment_id, user_id, reaction_key, created_at_utc)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (moment_id, user_id) DO UPDATE SET
           reaction_key = excluded.reaction_key,
           created_at_utc = excluded.created_at_utc`,
        [crypto.randomUUID(), momentId, user.id, input.reactionKey, nowIso]
      );
    }
  }

  await publishRealtimeEvent([row.sender_id, row.recipient_id], "moment_updated", {
    momentId,
  });

  const all = await listFamilyMomentsForUser(user.id);
  return all.find((m) => m.id === momentId)!;
}

// ============================================================================
// Private-by-Default Daily Mood Check-Ins
// ============================================================================

export async function saveDailyMoodEntry(
  user: AuthProfile,
  input: {
    moodLevel: DailyMoodLevel;
    note?: string;
    audioDataUrl?: string | null;
    isShared?: boolean;
    sharedWithUserIds?: string[];
  }
): Promise<{ entry: DailyMoodEntry; garden: FamilyGardenState }> {
  const now = new Date();
  const nowIso = now.toISOString();
  const localDate = getLocalDateInTimezone(now, normalizeTimezone(user.timezone));
  const cleanNote = (input.note ?? "").trim().slice(0, 400);
  const safeAudio = validateAudioDataUrl(input.audioDataUrl);

  // Enforce private by default: only explicitly selected active pool members can receive shared mood
  let verifiedSharedIds: string[] = [];
  const wantsShare = Boolean(input.isShared) && Array.isArray(input.sharedWithUserIds) && input.sharedWithUserIds.length > 0;
  if (wantsShare) {
    const { memberships } = await getUserActivePool(user.id);
    const activeIds = new Set(
      memberships.map((m) => m.userId).filter((id) => id !== user.id)
    );
    verifiedSharedIds = Array.from(
      new Set(
        (input.sharedWithUserIds ?? []).filter((id) => activeIds.has(id))
      )
    );
  }

  const isShared = verifiedSharedIds.length > 0;
  const id = crypto.randomUUID();

  await dbExecute(
    `INSERT INTO mood_entries (
      id, user_id, local_date, mood_level, note, audio_data_url,
      is_shared, shared_with_user_ids, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      user.id,
      localDate,
      input.moodLevel,
      cleanNote,
      safeAudio,
      isShared,
      JSON.stringify(verifiedSharedIds),
      nowIso,
    ]
  );

  // Award 1 garden leaf per day for a genuine daily check-in
  const { garden } = await recordGardenRewardEvent(user, {
    eventKind: "daily_checkin",
    dedupeKey: `checkin:${user.id}:${localDate}`,
    labelEn: `${user.displayName} checked in today`,
    labelBn: `${user.displayName} আজকের খোঁজ জানিয়েছেন`,
  });

  if (isShared) {
    await publishRealtimeEvent([...verifiedSharedIds, user.id], "mood_shared", {
      userId: user.id,
      moodLevel: input.moodLevel,
    });
  }

  return {
    entry: {
      id,
      userId: user.id,
      userName: user.displayName,
      localDate,
      moodLevel: input.moodLevel,
      note: cleanNote,
      audioDataUrl: safeAudio,
      isShared,
      sharedWithUserIds: verifiedSharedIds,
      createdAtUtc: nowIso,
    },
    garden,
  };
}

// ============================================================================
// Today's Family Memories (Private & Audience-Scoped Photo Frame)
// ============================================================================

async function canViewMemory(
  userId: string,
  userPoolId: string | null,
  mem: {
    uploader_id: string;
    pool_id: string | null;
    audience_scope: MemoryAudienceScope;
    audience_user_ids: unknown;
  }
): Promise<boolean> {
  if (mem.uploader_id === userId) return true;
  if (!userPoolId || mem.pool_id !== userPoolId) return false;
  if (mem.audience_scope === "private") return false;
  if (mem.audience_scope === "family") return true;
  const audienceIds = parseJsonValue<string[]>(mem.audience_user_ids, []);
  return audienceIds.includes(userId);
}

export async function listVisibleMemoriesForUser(
  user: AuthProfile
): Promise<FamilyMemory[]> {
  const { pool } = await getUserActivePool(user.id);
  const poolId = pool?.id ?? null;

  const rows = poolId
    ? await dbQueryAll<{
        id: string;
        pool_id: string | null;
        uploader_id: string;
        uploader_name: string;
        uploader_relationship: string;
        caption: string;
        voice_caption_url: string | null;
        image_data_url: string;
        captured_date: string;
        audience_scope: MemoryAudienceScope;
        audience_user_ids: unknown;
        is_favorite: number | boolean;
        created_at_utc: string;
      }>(
        `SELECT m.*, p.display_name AS uploader_name, p.relationship_label AS uploader_relationship
         FROM family_memories m
         JOIN profiles p ON p.id = m.uploader_id
         WHERE m.uploader_id = ? OR m.pool_id = ?
         ORDER BY m.created_at_utc DESC
         LIMIT 30`,
        [user.id, poolId]
      )
    : await dbQueryAll<{
        id: string;
        pool_id: string | null;
        uploader_id: string;
        uploader_name: string;
        uploader_relationship: string;
        caption: string;
        voice_caption_url: string | null;
        image_data_url: string;
        captured_date: string;
        audience_scope: MemoryAudienceScope;
        audience_user_ids: unknown;
        is_favorite: number | boolean;
        created_at_utc: string;
      }>(
        `SELECT m.*, p.display_name AS uploader_name, p.relationship_label AS uploader_relationship
         FROM family_memories m
         JOIN profiles p ON p.id = m.uploader_id
         WHERE m.uploader_id = ?
         ORDER BY m.created_at_utc DESC
         LIMIT 30`,
        [user.id]
      );

  const visibleRows = [];
  for (const r of rows) {
    if (await canViewMemory(user.id, poolId, r)) {
      visibleRows.push(r);
    }
  }
  if (!visibleRows.length) return [];

  const memIds = visibleRows.map((m) => m.id);
  const placeholders = memIds.map(() => "?").join(",");

  const [rxRows, commentRows] = await Promise.all([
    dbQueryAll<{
      memory_id: string;
      user_id: string;
      user_name: string;
      reaction_key: string;
    }>(
      `SELECT r.memory_id, r.user_id, p.display_name AS user_name, r.reaction_key
       FROM memory_reactions r
       JOIN profiles p ON p.id = r.user_id
       WHERE r.memory_id IN (${placeholders})`,
      memIds
    ),
    dbQueryAll<{
      id: string;
      memory_id: string;
      author_id: string;
      author_name: string;
      body: string;
      created_at_utc: string;
    }>(
      `SELECT c.*, p.display_name AS author_name
       FROM memory_comments c
       JOIN profiles p ON p.id = c.author_id
       WHERE c.memory_id IN (${placeholders})
       ORDER BY c.created_at_utc ASC`,
      memIds
    ),
  ]);

  const rxMap = new Map<string, FamilyMemory["reactions"]>();
  for (const r of rxRows) {
    const arr = rxMap.get(r.memory_id) ?? [];
    arr.push({
      userId: r.user_id,
      userName: r.user_name,
      reactionKey: r.reaction_key,
    });
    rxMap.set(r.memory_id, arr);
  }

  const cMap = new Map<string, FamilyMemory["comments"]>();
  for (const c of commentRows) {
    const arr = cMap.get(c.memory_id) ?? [];
    arr.push({
      id: c.id,
      memoryId: c.memory_id,
      authorId: c.author_id,
      authorName: c.author_name,
      body: c.body,
      createdAtUtc: c.created_at_utc,
    });
    cMap.set(c.memory_id, arr);
  }

  const todayLocal = getLocalDateInTimezone(new Date(), user.timezone);
  const todayYear = todayLocal.slice(0, 4);
  const todayMonthDay = todayLocal.slice(5, 10);

  return visibleRows.map((r) => {
    const capDate = String(r.captured_date || "").slice(0, 10);
    const isOnThisDay =
      capDate.length === 10 &&
      capDate.slice(5, 10) === todayMonthDay &&
      capDate.slice(0, 4) < todayYear;

    return {
      id: r.id,
      poolId: r.pool_id,
      uploaderId: r.uploader_id,
      uploaderName: r.uploader_name,
      uploaderRelationship: r.uploader_relationship ?? "",
      caption: r.caption ?? "",
      voiceCaptionUrl: r.voice_caption_url,
      imageDataUrl: r.image_data_url,
      capturedDate: capDate || todayLocal,
      audienceScope: r.audience_scope,
      audienceUserIds: parseJsonValue<string[]>(r.audience_user_ids, []),
      isFavorite: Boolean(r.is_favorite),
      isOnThisDay,
      createdAtUtc: r.created_at_utc,
      reactions: rxMap.get(r.id) ?? [],
      comments: cMap.get(r.id) ?? [],
    };
  });
}

export async function createFamilyMemory(
  uploader: AuthProfile,
  input: {
    imageDataUrl: string;
    caption?: string;
    voiceCaptionUrl?: string | null;
    capturedDate?: string;
    audienceScope?: MemoryAudienceScope;
    audienceUserIds?: string[];
  }
): Promise<{ memory: FamilyMemory; garden: FamilyGardenState }> {
  const safeImage = validateImageDataUrl(input.imageDataUrl);
  if (!safeImage) {
    throw new AuthError("A valid JPEG, PNG, or WebP photo is required.", 400);
  }
  const safeVoice = validateAudioDataUrl(input.voiceCaptionUrl);
  const { pool, memberships } = await getUserActivePool(uploader.id);
  const activePoolIds = new Set(
    memberships.map((m) => m.userId).filter((id) => id !== uploader.id)
  );

  const requestedScope: MemoryAudienceScope =
    !pool
      ? "private"
      : input.audienceScope === "private" || input.audienceScope === "selected"
        ? input.audienceScope
        : "family";

  const verifiedAudienceIds =
    requestedScope === "selected"
      ? Array.from(
          new Set(
            (input.audienceUserIds ?? []).filter((id) => activePoolIds.has(id))
          )
        )
      : [];

  const now = new Date();
  const nowIso = now.toISOString();
  const localDate = getLocalDateInTimezone(now, uploader.timezone);
  const capturedDate =
    input.capturedDate && /^\d{4}-\d{2}-\d{2}$/.test(input.capturedDate)
      ? input.capturedDate
      : localDate;
  const cleanCaption = (input.caption ?? "").trim().slice(0, 300);
  const id = crypto.randomUUID();

  await dbExecute(
    `INSERT INTO family_memories (
      id, pool_id, uploader_id, caption, voice_caption_url, image_data_url,
      captured_date, audience_scope, audience_user_ids, is_favorite, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?)`,
    [
      id,
      pool?.id ?? null,
      uploader.id,
      cleanCaption,
      safeVoice,
      safeImage,
      capturedDate,
      requestedScope,
      JSON.stringify(verifiedAudienceIds),
      nowIso,
    ]
  );

  // Award 1 butterfly per day for sharing a family photo
  const { garden } = await recordGardenRewardEvent(uploader, {
    eventKind: "photo_shared",
    dedupeKey: `photo:${uploader.id}:${localDate}`,
    labelEn: `${uploader.displayName} added a family memory`,
    labelBn: `${uploader.displayName} নতুন পারিবারিক স্মৃতি যোগ করেছেন`,
  });

  // Notify only authorized audience members
  const recipients =
    requestedScope === "private"
      ? []
      : requestedScope === "selected"
        ? verifiedAudienceIds
        : Array.from(activePoolIds);

  if (recipients.length > 0) {
    await publishRealtimeEvent([...recipients, uploader.id], "memory_created", {
      memoryId: id,
    });
    for (const uid of recipients) {
      const pref = await getUserTodayPreferences(uid);
      if (!pref.notifyMemories) continue;
      const recRow = await dbQueryOne<{ role: UserRole }>(
        "SELECT role FROM profiles WHERE id = ?",
        [uid]
      );
      await createAndDispatchNotification({
        recipientId: uid,
        category: "memories",
        priority: "routine",
        titleEn: `New family memory from ${uploader.displayName}`,
        titleBn: `${uploader.displayName} নতুন পারিবারিক ছবি শেয়ার করেছেন`,
        bodyEn: cleanCaption || "Open Shongi to view the photo.",
        bodyBn: cleanCaption || "ছবিটি দেখতে সঙ্গী খুলুন।",
        deepLink: recRow?.role === "caregiver" ? "/caregiver" : "/parent",
        dedupeKey: `memory:${id}:${uid}`,
      });
    }
  }

  const all = await listVisibleMemoriesForUser(uploader);
  return { memory: all.find((m) => m.id === id)!, garden };
}

export async function updateFamilyMemory(
  user: AuthProfile,
  memoryId: string,
  input: {
    toggleReaction?: boolean;
    isFavorite?: boolean;
    commentBody?: string;
  }
): Promise<FamilyMemory> {
  const { pool } = await getUserActivePool(user.id);
  const mem = await dbQueryOne<{
    id: string;
    pool_id: string | null;
    uploader_id: string;
    audience_scope: MemoryAudienceScope;
    audience_user_ids: unknown;
  }>("SELECT * FROM family_memories WHERE id = ?", [memoryId]);

  if (!mem || !(await canViewMemory(user.id, pool?.id ?? null, mem))) {
    throw new AuthError("Memory not found.", 404);
  }

  const nowIso = new Date().toISOString();

  if (input.toggleReaction) {
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM memory_reactions WHERE memory_id = ? AND user_id = ?",
      [memoryId, user.id]
    );
    if (existing) {
      await dbExecute("DELETE FROM memory_reactions WHERE id = ?", [
        existing.id,
      ]);
    } else {
      await dbExecute(
        "INSERT INTO memory_reactions (id, memory_id, user_id, reaction_key, created_at_utc) VALUES (?, ?, ?, 'heart', ?)",
        [crypto.randomUUID(), memoryId, user.id, nowIso]
      );
    }
  }

  if (input.isFavorite !== undefined) {
    await dbExecute("UPDATE family_memories SET is_favorite = ? WHERE id = ?", [
      Boolean(input.isFavorite),
      memoryId,
    ]);
  }

  if (input.commentBody?.trim()) {
    await dbExecute(
      "INSERT INTO memory_comments (id, memory_id, author_id, body, created_at_utc) VALUES (?, ?, ?, ?, ?)",
      [
        crypto.randomUUID(),
        memoryId,
        user.id,
        input.commentBody.trim().slice(0, 300),
        nowIso,
      ]
    );
  }

  const all = await listVisibleMemoriesForUser(user);
  return all.find((m) => m.id === memoryId)!;
}

export async function deleteFamilyMemory(
  user: AuthProfile,
  memoryId: string
): Promise<void> {
  const res = await dbExecute(
    "DELETE FROM family_memories WHERE id = ? AND uploader_id = ?",
    [memoryId, user.id]
  );
  if (res.rowCount === 0) {
    throw new AuthError("Memory not found or forbidden.", 404);
  }
}

// ============================================================================
// Daily Fun Progress
// ============================================================================

export async function completeDailyFunActivity(
  user: AuthProfile,
  input: {
    activityId: string;
    activityKind: string;
    activityTitle?: string;
  }
): Promise<{
  completedIds: string[];
  garden: FamilyGardenState;
  rewardedPlant: boolean;
}> {
  const now = new Date();
  const nowIso = now.toISOString();
  const localDate = getLocalDateInTimezone(now, normalizeTimezone(user.timezone));

  await dbExecute(
    `INSERT INTO daily_fun_progress (
      id, user_id, local_date, activity_id, activity_kind, completed, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, TRUE, ?)
    ON CONFLICT (user_id, local_date, activity_id) DO NOTHING`,
    [
      crypto.randomUUID(),
      user.id,
      localDate,
      input.activityId.slice(0, 80),
      input.activityKind.slice(0, 40),
      nowIso,
    ]
  );

  // Award 1 decorative garden plant per day for completing a daily fun activity
  const { rewarded, garden } = await recordGardenRewardEvent(user, {
    eventKind: "daily_puzzle",
    dedupeKey: `puzzle:${user.id}:${localDate}`,
    labelEn: `${user.displayName} solved today's ${input.activityTitle || "daily puzzle"}`,
    labelBn: `${user.displayName} আজকের আনন্দের খেলা সম্পন্ন করেছেন`,
  });

  const rows = await dbQueryAll<{ activity_id: string }>(
    "SELECT activity_id FROM daily_fun_progress WHERE user_id = ? AND local_date = ?",
    [user.id, localDate]
  );

  return {
    completedIds: rows.map((r) => r.activity_id),
    garden,
    rewardedPlant: rewarded,
  };
}

// ============================================================================
// Unified Today Hub Loader (Works for Guardian & Caregiver)
// ============================================================================

export async function getTodayHubPayload(
  user: AuthProfile
): Promise<TodayHubPayload> {
  const tz = normalizeTimezone(user.timezone);
  const now = new Date();
  const localDate = getLocalDateInTimezone(now, tz);
  const last7Dates = getLastNDatesInTimezone(7, tz, now);
  const oldestDate = last7Dates[last7Dates.length - 1];

  const [
    { pool, memberships },
    moments,
    garden,
    memories,
    preferences,
    ownMoodRows,
    funRows,
  ] = await Promise.all([
    getUserActivePool(user.id),
    listFamilyMomentsForUser(user.id),
    getGardenStateForUser(user.id),
    listVisibleMemoriesForUser(user),
    getUserTodayPreferences(user.id),
    dbQueryAll<{
      id: string;
      user_id: string;
      local_date: string;
      mood_level: DailyMoodLevel;
      note: string;
      audio_data_url: string | null;
      is_shared: number | boolean;
      shared_with_user_ids: unknown;
      created_at_utc: string;
    }>(
      `SELECT * FROM mood_entries
       WHERE user_id = ? AND local_date >= ?
       ORDER BY created_at_utc DESC
       LIMIT 14`,
      [user.id, oldestDate]
    ),
    dbQueryAll<{ activity_id: string }>(
      "SELECT activity_id FROM daily_fun_progress WHERE user_id = ? AND local_date = ?",
      [user.id, localDate]
    ),
  ]);

  // Build real Family Circle from active pool members (excluding self)
  const otherMembers = memberships.filter((m) => m.userId !== user.id);
  const phoneMap = new Map<string, string>();
  if (otherMembers.length > 0) {
    const ids = otherMembers.map((m) => m.userId);
    const ph = ids.map(() => "?").join(",");
    const pRows = await dbQueryAll<{ id: string; phone: string }>(
      `SELECT id, phone FROM profiles WHERE id IN (${ph})`,
      ids
    );
    for (const r of pRows) phoneMap.set(r.id, r.phone ?? "");
  }

  const familyCircle: FamilyCircleMember[] = otherMembers.map((m) => {
    const unreadFrom = moments.filter(
      (mo) => mo.senderId === m.userId && mo.recipientId === user.id && !mo.readAtUtc
    );
    const latestBetween = moments.find(
      (mo) => mo.senderId === m.userId || mo.recipientId === m.userId
    );
    return {
      userId: m.userId,
      displayName: m.displayName || m.fullName || "Family",
      fullName: m.fullName || m.displayName || "Family",
      relationshipLabel: m.relationshipLabel || "",
      role: m.memberRole,
      avatarColor: m.avatarColor || "#FCECE0",
      phone: phoneMap.get(m.userId) ?? "",
      timezone: m.timezone || "Asia/Dhaka",
      unreadMomentsCount: unreadFrom.length,
      lastMomentAtUtc: latestBetween?.createdAtUtc ?? null,
    };
  });

  // Load explicitly shared family moods (only where this user is explicitly in shared_with_user_ids!)
  const sharedFamilyMoods: DailyMoodEntry[] = [];
  if (otherMembers.length > 0) {
    const otherIds = otherMembers.map((m) => m.userId);
    const ph = otherIds.map(() => "?").join(",");
    const candidateMoods = await dbQueryAll<{
      id: string;
      user_id: string;
      user_name: string;
      local_date: string;
      mood_level: DailyMoodLevel;
      note: string;
      audio_data_url: string | null;
      is_shared: number | boolean;
      shared_with_user_ids: unknown;
      created_at_utc: string;
    }>(
      `SELECT m.*, p.display_name AS user_name
       FROM mood_entries m
       JOIN profiles p ON p.id = m.user_id
       WHERE m.user_id IN (${ph})
         AND m.is_shared = TRUE
         AND m.local_date >= ?
       ORDER BY m.created_at_utc DESC
       LIMIT 14`,
      [...otherIds, oldestDate]
    );

    for (const m of candidateMoods) {
      const sharedWith = parseJsonValue<string[]>(m.shared_with_user_ids, []);
      if (sharedWith.includes(user.id)) {
        sharedFamilyMoods.push({
          id: m.id,
          userId: m.user_id,
          userName: m.user_name,
          localDate: m.local_date,
          moodLevel: m.mood_level,
          note: m.note ?? "",
          audioDataUrl: m.audio_data_url,
          isShared: true,
          sharedWithUserIds: sharedWith,
          createdAtUtc: m.created_at_utc,
        });
      }
    }
  }

  const moodHistory7d: DailyMoodEntry[] = ownMoodRows.map((m) => ({
    id: m.id,
    userId: m.user_id,
    userName: user.displayName,
    localDate: m.local_date,
    moodLevel: m.mood_level,
    note: m.note ?? "",
    audioDataUrl: m.audio_data_url,
    isShared: Boolean(m.is_shared),
    sharedWithUserIds: parseJsonValue<string[]>(m.shared_with_user_ids, []),
    createdAtUtc: m.created_at_utc,
  }));

  const moodToday =
    moodHistory7d.find((m) => m.localDate === localDate) ?? null;

  const unreadMomentsCount = moments.filter(
    (m) => m.recipientId === user.id && !m.readAtUtc
  ).length;

  return {
    poolId: pool?.id ?? null,
    poolName: pool?.name ?? null,
    moments,
    unreadMomentsCount,
    familyCircle,
    garden,
    moodToday,
    moodHistory7d,
    sharedFamilyMoods,
    memories,
    dailyFunCompletedIds: funRows.map((r) => r.activity_id),
    preferences,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}
