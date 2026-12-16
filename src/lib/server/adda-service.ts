import crypto from "node:crypto";
import type {
  AddaFamilyMemberSummary,
  AddaHubPayload,
  AddaPreferences,
  AddaViewMode,
  BengaliFlowerVariety,
  CompanionCharacterId,
  CompanionMemoryCategory,
  CompanionMemoryRecord,
  CourtyardGameKey,
  CourtyardGameProgress,
  EnrichedFamilyPhoto,
  FamilyLetterRecord,
  FamilyLetterReply,
  FamilyMemoryAlbum,
  GardenContributionRecord,
  GardenPlantRecord,
  LeisurePlaybackRecord,
  LetterPaperStyle,
  LudoGameState,
  LudoRoomRecord,
  MemoryVoiceStoryRecord,
  SharedBengaliGardenPayload,
  VerandaAtmosphere,
} from "@/lib/domain/adda-types";
import type { AuthProfile } from "@/lib/domain/types";
import { getLocalDateInTimezone, normalizeTimezone } from "@/lib/timezone";
import { AuthError } from "./auth";
import { dbExecute, dbQueryAll, dbQueryOne } from "./db";
import {
  applyLudoMove,
  applyLudoRoll,
  createInitialLudoState,
  runComputerTurnsIfNeeded,
} from "./ludo-engine";
import { createAndDispatchNotification } from "./push";
import { publishRealtimeEvent } from "./realtime";

const ALLOWED_IMAGE_PREFIXES = [
  "data:image/jpeg;base64,",
  "data:image/jpg;base64,",
  "data:image/png;base64,",
  "data:image/webp;base64,",
];
const ALLOWED_AUDIO_PREFIXES = [
  "data:audio/webm",
  "data:audio/mp4",
  "data:audio/mpeg",
  "data:audio/ogg",
  "data:audio/wav",
];
const ALLOWED_VIDEO_PREFIXES = [
  "data:video/mp4",
  "data:video/webm",
  "data:video/quicktime",
];

function validateMediaDataUrl(
  raw: string | null | undefined,
  kind: "image" | "audio" | "video",
  maxBytes = 4_500_000
): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const prefixes =
    kind === "image"
      ? ALLOWED_IMAGE_PREFIXES
      : kind === "audio"
        ? ALLOWED_AUDIO_PREFIXES
        : ALLOWED_VIDEO_PREFIXES;

  if (!prefixes.some((p) => trimmed.toLowerCase().startsWith(p))) {
    throw new AuthError(`Unsupported ${kind} file format.`, 400);
  }
  if (trimmed.length > maxBytes) {
    throw new AuthError(
      `The ${kind} attachment is too large. Please pick a smaller file.`,
      413
    );
  }
  return trimmed;
}

function parseJsonArray<T = string>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObject<T>(raw: unknown): T | null {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as T;
  }
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  return null;
}

async function getActivePoolContext(userId: string): Promise<{
  poolId: string | null;
  poolName: string | null;
  members: AddaFamilyMemberSummary[];
}> {
  const mem = await dbQueryOne<{ pool_id: string; name: string }>(
    `SELECT fm.pool_id, fp.name
     FROM pool_memberships fm
     JOIN family_pools fp ON fp.id = fm.pool_id
     WHERE fm.user_id = ? AND fm.status = 'active'
     ORDER BY fm.joined_at ASC
     LIMIT 1`,
    [userId]
  );

  if (!mem) {
    return { poolId: null, poolName: null, members: [] };
  }

  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT p.id, p.display_name, p.full_name, p.relationship_label, p.role, p.phone, p.avatar_color
     FROM pool_memberships fm
     JOIN profiles p ON p.id = fm.user_id
     WHERE fm.pool_id = ? AND fm.status = 'active'
     ORDER BY p.role ASC, p.display_name ASC`,
    [mem.pool_id]
  );

  return {
    poolId: String(mem.pool_id),
    poolName: String(mem.name),
    members: rows.map((r) => ({
      id: String(r.id),
      displayName: String(r.display_name ?? ""),
      fullName: String(r.full_name ?? ""),
      relationshipLabel: String(r.relationship_label ?? ""),
      role: r.role as "guardian" | "caregiver",
      phone: String(r.phone ?? ""),
      avatarColor: String(r.avatar_color ?? "#FFF3E8"),
    })),
  };
}

// ============================================================================
// 1. Adda & Living Veranda Preferences (Strictly Private Per User)
// ============================================================================

export async function getAddaPreferences(
  userId: string
): Promise<AddaPreferences> {
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM adda_preferences WHERE user_id = ?",
    [userId]
  );
  if (!row) {
    return {
      userId,
      viewMode: "veranda",
      companionId: "tuni",
      preferredAddress: "",
      atmosphereOverride: "auto",
      ambientSoundEnabled: false,
      animationsEnabled: true,
      memoryConsentEnabled: false,
      updatedAtUtc: new Date().toISOString(),
    };
  }
  return {
    userId,
    viewMode: (row.view_mode as AddaViewMode) || "veranda",
    companionId: (row.companion_id as CompanionCharacterId) || "tuni",
    preferredAddress: String(row.preferred_address ?? ""),
    atmosphereOverride: (row.atmosphere_override as VerandaAtmosphere) || "auto",
    ambientSoundEnabled: Boolean(row.ambient_sound_enabled),
    animationsEnabled:
      row.animations_enabled === undefined
        ? true
        : Boolean(row.animations_enabled),
    memoryConsentEnabled: Boolean(row.memory_consent_enabled),
    updatedAtUtc: String(row.updated_at_utc ?? new Date().toISOString()),
  };
}

export async function updateAddaPreferences(
  user: AuthProfile,
  patch: Partial<{
    viewMode: AddaViewMode;
    companionId: CompanionCharacterId;
    preferredAddress: string;
    atmosphereOverride: VerandaAtmosphere;
    ambientSoundEnabled: boolean;
    animationsEnabled: boolean;
    memoryConsentEnabled: boolean;
  }>
): Promise<AddaPreferences> {
  const current = await getAddaPreferences(user.id);
  const next: AddaPreferences = {
    ...current,
    viewMode: patch.viewMode ?? current.viewMode,
    companionId: patch.companionId ?? current.companionId,
    preferredAddress:
      patch.preferredAddress !== undefined
        ? patch.preferredAddress.trim().slice(0, 60)
        : current.preferredAddress,
    atmosphereOverride: patch.atmosphereOverride ?? current.atmosphereOverride,
    ambientSoundEnabled:
      patch.ambientSoundEnabled ?? current.ambientSoundEnabled,
    animationsEnabled: patch.animationsEnabled ?? current.animationsEnabled,
    memoryConsentEnabled:
      patch.memoryConsentEnabled ?? current.memoryConsentEnabled,
    updatedAtUtc: new Date().toISOString(),
  };

  const exists = await dbQueryOne<{ user_id: string }>(
    "SELECT user_id FROM adda_preferences WHERE user_id = ?",
    [user.id]
  );
  if (exists) {
    await dbExecute(
      `UPDATE adda_preferences
       SET view_mode = ?, companion_id = ?, preferred_address = ?,
           atmosphere_override = ?, ambient_sound_enabled = ?,
           animations_enabled = ?, memory_consent_enabled = ?, updated_at_utc = ?
       WHERE user_id = ?`,
      [
        next.viewMode,
        next.companionId,
        next.preferredAddress,
        next.atmosphereOverride,
        next.ambientSoundEnabled,
        next.animationsEnabled,
        next.memoryConsentEnabled,
        next.updatedAtUtc,
        user.id,
      ]
    );
  } else {
    await dbExecute(
      `INSERT INTO adda_preferences (
        user_id, view_mode, companion_id, preferred_address, atmosphere_override,
        ambient_sound_enabled, animations_enabled, memory_consent_enabled, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        next.viewMode,
        next.companionId,
        next.preferredAddress,
        next.atmosphereOverride,
        next.ambientSoundEnabled,
        next.animationsEnabled,
        next.memoryConsentEnabled,
        next.updatedAtUtc,
      ]
    );
  }
  return next;
}

// ============================================================================
// 2. Consent-Based Private Companion Long-Term Memory
// ============================================================================

const SENSITIVE_NON_MEMORY_RE =
  /\b(?:password|pin|otp|bkash|nagad|bank|account\s*no|credit\s*card|nid|passport|blood\s*pressure|insulin|mg|tablet|dose)\b|পাসওয়ার্ড|পিন|বিকাশ|ব্যাংক|অ্যাকাউন্ট/i;

export function extractMemoryCandidateFromMessage(
  rawMessage: string,
  localDate: string
): {
  category: CompanionMemoryCategory;
  summaryText: string;
  followUpDate: string | null;
  requiresConfirmation: boolean;
} | null {
  const msg = rawMessage.trim().replace(/\s+/g, " ");
  if (msg.length < 8 || msg.length > 260) return null;
  // Never store medical, financial, or credential data as conversational memory
  if (SENSITIVE_NON_MEMORY_RE.test(msg)) return null;

  const lower = msg.toLowerCase();

  // Tomorrow / upcoming event follow-up detection
  const hasTomorrow =
    /কাল|আগামীকাল|tomorrow/i.test(msg) &&
    /পরীক্ষা|আসবে|বেড়াতে|জন্মদিন|অনুষ্ঠান|exam|visit|birthday|wedding|interview/i.test(
      msg
    );
  if (hasTomorrow) {
    const [y, m, d] = localDate.split("-").map(Number);
    const nextDay = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
    const isoNext = nextDay.toISOString().slice(0, 10);
    return {
      category: "upcoming_event",
      summaryText: msg.slice(0, 180),
      followUpDate: isoNext,
      requiresConfirmation: false,
    };
  }

  if (
    /আমার গ্রামের বাড়ি|ছোটবেলায়|my hometown|grew up in|born in/i.test(msg)
  ) {
    return {
      category: "hometown",
      summaryText: msg.slice(0, 180),
      followUpDate: null,
      requiresConfirmation: false,
    };
  }

  if (
    /আমার প্রিয়|ভালো লাগে|পছন্দ করি|favorite|i love eating|love flowers/i.test(
      lower
    )
  ) {
    return {
      category: "favorite",
      summaryText: msg.slice(0, 180),
      followUpDate: null,
      requiresConfirmation: false,
    };
  }

  if (/নাতনি|নাতি|ছেলে|মেয়ে|grandchild|daughter|son/i.test(msg) && msg.length >= 16) {
    return {
      category: "family",
      summaryText: msg.slice(0, 180),
      followUpDate: null,
      requiresConfirmation: true,
    };
  }

  return null;
}

export async function listCompanionMemories(
  userId: string
): Promise<CompanionMemoryRecord[]> {
  const nowIso = new Date().toISOString();
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT * FROM companion_memories
     WHERE user_id = ?
       AND (expires_at_utc IS NULL OR expires_at_utc > ?)
     ORDER BY created_at_utc DESC
     LIMIT 60`,
    [userId, nowIso]
  );

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    category: (r.category as CompanionMemoryCategory) || "topic",
    summaryText: String(r.summary_text),
    followUpDate: r.follow_up_date
      ? String(r.follow_up_date).slice(0, 10)
      : null,
    confirmedByUser: Boolean(r.confirmed_by_user),
    expiresAtUtc: (r.expires_at_utc as string | null) ?? null,
    createdAtUtc: String(r.created_at_utc),
    updatedAtUtc: String(r.updated_at_utc),
  }));
}

export async function saveCompanionMemory(
  user: AuthProfile,
  input: {
    category: CompanionMemoryCategory;
    summaryText: string;
    followUpDate?: string | null;
    confirmedByUser?: boolean;
    expiresInDays?: number | null;
    bypassConsentCheck?: boolean;
  }
): Promise<CompanionMemoryRecord | null> {
  const clean = input.summaryText.trim().slice(0, 220);
  if (clean.length < 3) {
    throw new AuthError("Please enter a short memory note.", 400);
  }
  if (SENSITIVE_NON_MEMORY_RE.test(clean)) {
    throw new AuthError(
      "Medical, financial, or password details are not stored as companion memories.",
      400
    );
  }

  if (!input.bypassConsentCheck) {
    const prefs = await getAddaPreferences(user.id);
    if (!prefs.memoryConsentEnabled) return null;
  }

  // Deduplicate exact or near-identical summary
  const existing = await dbQueryOne<Record<string, unknown>>(
    `SELECT * FROM companion_memories
     WHERE user_id = ? AND lower(summary_text) = lower(?)
     LIMIT 1`,
    [user.id, clean]
  );
  if (existing) {
    return {
      id: String(existing.id),
      userId: user.id,
      category: existing.category as CompanionMemoryCategory,
      summaryText: String(existing.summary_text),
      followUpDate: existing.follow_up_date
        ? String(existing.follow_up_date).slice(0, 10)
        : null,
      confirmedByUser: Boolean(existing.confirmed_by_user),
      expiresAtUtc: (existing.expires_at_utc as string | null) ?? null,
      createdAtUtc: String(existing.created_at_utc),
      updatedAtUtc: String(existing.updated_at_utc),
    };
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const expiresAtUtc =
    typeof input.expiresInDays === "number" && input.expiresInDays > 0
      ? new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString()
      : null;

  await dbExecute(
    `INSERT INTO companion_memories (
      id, user_id, category, summary_text, follow_up_date,
      confirmed_by_user, expires_at_utc, created_at_utc, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      user.id,
      input.category,
      clean,
      input.followUpDate ?? null,
      input.confirmedByUser !== false,
      expiresAtUtc,
      nowIso,
      nowIso,
    ]
  );

  return {
    id,
    userId: user.id,
    category: input.category,
    summaryText: clean,
    followUpDate: input.followUpDate ?? null,
    confirmedByUser: input.confirmedByUser !== false,
    expiresAtUtc,
    createdAtUtc: nowIso,
    updatedAtUtc: nowIso,
  };
}

export async function updateCompanionMemory(
  user: AuthProfile,
  memoryId: string,
  patch: {
    summaryText?: string;
    category?: CompanionMemoryCategory;
    followUpDate?: string | null;
    confirmedByUser?: boolean;
  }
): Promise<CompanionMemoryRecord> {
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM companion_memories WHERE id = ? AND user_id = ?",
    [memoryId, user.id]
  );
  if (!row) throw new AuthError("Memory not found.", 404);

  const nextSummary =
    patch.summaryText !== undefined
      ? patch.summaryText.trim().slice(0, 220)
      : String(row.summary_text);
  if (SENSITIVE_NON_MEMORY_RE.test(nextSummary)) {
    throw new AuthError(
      "Sensitive medical or financial information cannot be saved here.",
      400
    );
  }
  const nowIso = new Date().toISOString();
  const nextCategory =
    patch.category ?? (row.category as CompanionMemoryCategory);
  const nextFollowUp =
    patch.followUpDate !== undefined
      ? patch.followUpDate
      : row.follow_up_date
        ? String(row.follow_up_date).slice(0, 10)
        : null;
  const nextConfirmed =
    patch.confirmedByUser !== undefined
      ? patch.confirmedByUser
      : Boolean(row.confirmed_by_user);

  await dbExecute(
    `UPDATE companion_memories
     SET summary_text = ?, category = ?, follow_up_date = ?,
         confirmed_by_user = ?, updated_at_utc = ?
     WHERE id = ? AND user_id = ?`,
    [
      nextSummary,
      nextCategory,
      nextFollowUp,
      nextConfirmed,
      nowIso,
      memoryId,
      user.id,
    ]
  );

  return {
    id: memoryId,
    userId: user.id,
    category: nextCategory,
    summaryText: nextSummary,
    followUpDate: nextFollowUp,
    confirmedByUser: nextConfirmed,
    expiresAtUtc: (row.expires_at_utc as string | null) ?? null,
    createdAtUtc: String(row.created_at_utc),
    updatedAtUtc: nowIso,
  };
}

export async function deleteCompanionMemory(
  user: AuthProfile,
  memoryId: string
): Promise<void> {
  await dbExecute(
    "DELETE FROM companion_memories WHERE id = ? AND user_id = ?",
    [memoryId, user.id]
  );
}

export async function deleteAllCompanionMemories(
  user: AuthProfile
): Promise<void> {
  await dbExecute("DELETE FROM companion_memories WHERE user_id = ?", [user.id]);
}

// ============================================================================
// 3. Family Memory Lane (Albums, Photos & Parent Voice Stories)
// ============================================================================

export async function listAlbumsAndPhotosForUser(
  user: AuthProfile,
  poolId: string | null
): Promise<{ albums: FamilyMemoryAlbum[]; photos: EnrichedFamilyPhoto[] }> {
  const albums: FamilyMemoryAlbum[] = [];
  if (poolId) {
    const albumRows = await dbQueryAll<Record<string, unknown>>(
      `SELECT a.*, p.display_name AS creator_name,
              (SELECT COUNT(*) FROM family_memories m WHERE m.album_id = a.id) AS photo_count
       FROM family_memory_albums a
       JOIN profiles p ON p.id = a.creator_id
       WHERE a.pool_id = ?
       ORDER BY a.created_at_utc DESC`,
      [poolId]
    );
    for (const r of albumRows) {
      albums.push({
        id: String(r.id),
        poolId: String(r.pool_id),
        creatorId: String(r.creator_id),
        creatorName: String(r.creator_name ?? ""),
        title: String(r.title),
        description: String(r.description ?? ""),
        coverPhotoUrl: (r.cover_photo_url as string | null) ?? null,
        photoCount: Number(r.photo_count ?? 0),
        createdAtUtc: String(r.created_at_utc),
      });
    }
  }

  const photoRows = poolId
    ? await dbQueryAll<Record<string, unknown>>(
        `SELECT m.*, p.display_name AS uploader_name, p.relationship_label AS uploader_rel
         FROM family_memories m
         JOIN profiles p ON p.id = m.uploader_id
         WHERE m.uploader_id = ? OR m.pool_id = ?
         ORDER BY m.created_at_utc DESC
         LIMIT 50`,
        [user.id, poolId]
      )
    : await dbQueryAll<Record<string, unknown>>(
        `SELECT m.*, p.display_name AS uploader_name, p.relationship_label AS uploader_rel
         FROM family_memories m
         JOIN profiles p ON p.id = m.uploader_id
         WHERE m.uploader_id = ?
         ORDER BY m.created_at_utc DESC
         LIMIT 50`,
        [user.id]
      );

  const visiblePhotos = photoRows.filter((r) => {
    const uploaderId = String(r.uploader_id);
    if (uploaderId === user.id) return true;
    const scope = String(r.audience_scope ?? "family");
    if (scope === "private") return false;
    if (scope === "selected") {
      const ids = parseJsonArray<string>(r.audience_user_ids);
      return ids.includes(user.id);
    }
    return true;
  });

  const photoIds = visiblePhotos.map((r) => String(r.id));
  const storiesByPhoto = new Map<string, MemoryVoiceStoryRecord[]>();

  if (photoIds.length > 0) {
    const storyRows = poolId
      ? await dbQueryAll<Record<string, unknown>>(
          `SELECT s.*, p.display_name AS author_name
           FROM memory_voice_stories s
           JOIN profiles p ON p.id = s.author_id
           WHERE s.author_id = ? OR (s.pool_id = ? AND s.shared_with_family = TRUE)
           ORDER BY s.created_at_utc DESC`,
          [user.id, poolId]
        )
      : await dbQueryAll<Record<string, unknown>>(
          `SELECT s.*, p.display_name AS author_name
           FROM memory_voice_stories s
           JOIN profiles p ON p.id = s.author_id
           WHERE s.author_id = ?
           ORDER BY s.created_at_utc DESC`,
          [user.id]
        );

    for (const sr of storyRows) {
      const authorId = String(sr.author_id);
      const shared = Boolean(sr.shared_with_family);
      const recipients = parseJsonArray<string>(sr.recipient_ids_json);
      // Enforce strict privacy: non-authors ONLY see explicitly shared stories!
      if (authorId !== user.id) {
        if (!shared) continue;
        if (recipients.length > 0 && !recipients.includes(user.id)) continue;
      }
      const mId = String(sr.memory_id);
      const list = storiesByPhoto.get(mId) ?? [];
      list.push({
        id: String(sr.id),
        memoryId: mId,
        authorId,
        authorName: String(sr.author_name ?? ""),
        audioDataUrl: String(sr.audio_data_url),
        durationSeconds: Number(sr.duration_seconds ?? 0),
        transcriptNote: String(sr.transcript_note ?? ""),
        sharedWithFamily: shared,
        recipientIds: recipients,
        createdAtUtc: String(sr.created_at_utc),
      });
      storiesByPhoto.set(mId, list);
    }
  }

  const photos: EnrichedFamilyPhoto[] = visiblePhotos.map((r) => {
    const id = String(r.id);
    return {
      id,
      poolId: (r.pool_id as string | null) ?? null,
      albumId: (r.album_id as string | null) ?? null,
      uploaderId: String(r.uploader_id),
      uploaderName: String(r.uploader_name ?? ""),
      uploaderRelationship: String(r.uploader_rel ?? ""),
      caption: String(r.caption ?? ""),
      locationLabel: String(r.location_label ?? ""),
      peopleLabels: parseJsonArray<string>(r.people_labels_json),
      voiceCaptionUrl: (r.voice_caption_url as string | null) ?? null,
      imageDataUrl: String(r.image_data_url),
      capturedDate: String(r.captured_date).slice(0, 10),
      audienceScope:
        (r.audience_scope as "family" | "selected" | "private") || "family",
      audienceUserIds: parseJsonArray<string>(r.audience_user_ids),
      isFavorite: Boolean(r.is_favorite),
      createdAtUtc: String(r.created_at_utc),
      stories: storiesByPhoto.get(id) ?? [],
    };
  });

  return { albums, photos };
}

export async function createMemoryAlbum(
  user: AuthProfile,
  input: { title: string; description?: string }
): Promise<FamilyMemoryAlbum> {
  const { poolId } = await getActivePoolContext(user.id);
  if (!poolId) {
    throw new AuthError("Connect to a Family Pool to create shared albums.", 400);
  }
  const cleanTitle = input.title.trim().slice(0, 100);
  if (!cleanTitle) throw new AuthError("Album title is required.", 400);

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO family_memory_albums (id, pool_id, creator_id, title, description, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, poolId, user.id, cleanTitle, (input.description ?? "").trim().slice(0, 260), nowIso]
  );

  return {
    id,
    poolId,
    creatorId: user.id,
    creatorName: user.displayName,
    title: cleanTitle,
    description: (input.description ?? "").trim().slice(0, 260),
    coverPhotoUrl: null,
    photoCount: 0,
    createdAtUtc: nowIso,
  };
}

export async function uploadAlbumPhoto(
  user: AuthProfile,
  input: {
    imageDataUrl: string;
    caption?: string;
    capturedDate?: string;
    locationLabel?: string;
    peopleLabels?: string[];
    voiceCaptionUrl?: string | null;
    albumId?: string | null;
    audienceScope?: "family" | "selected" | "private";
    audienceUserIds?: string[];
  }
): Promise<EnrichedFamilyPhoto> {
  const img = validateMediaDataUrl(input.imageDataUrl, "image", 4_500_000);
  if (!img) throw new AuthError("A valid photograph is required.", 400);
  const voice = validateMediaDataUrl(input.voiceCaptionUrl, "audio", 2_500_000);

  const { poolId, members } = await getActivePoolContext(user.id);
  const scope = input.audienceScope ?? (poolId ? "family" : "private");
  const todayLocal = getLocalDateInTimezone(
    new Date(),
    normalizeTimezone(user.timezone)
  );
  const capturedDate = input.capturedDate?.trim() || todayLocal;
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  await dbExecute(
    `INSERT INTO family_memories (
      id, pool_id, album_id, uploader_id, caption, location_label, people_labels_json,
      voice_caption_url, image_data_url, captured_date, audience_scope,
      audience_user_ids, is_favorite, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?)`,
    [
      id,
      scope === "private" ? null : poolId,
      input.albumId ?? null,
      user.id,
      (input.caption ?? "").trim().slice(0, 320),
      (input.locationLabel ?? "").trim().slice(0, 120),
      JSON.stringify((input.peopleLabels ?? []).slice(0, 12)),
      voice,
      img,
      capturedDate,
      scope,
      JSON.stringify(input.audienceUserIds ?? []),
      nowIso,
    ]
  );

  if (input.albumId) {
    await dbExecute(
      `UPDATE family_memory_albums SET cover_photo_url = COALESCE(cover_photo_url, ?) WHERE id = ?`,
      [img, input.albumId]
    );
  }

  if (poolId && scope !== "private") {
    const recipients = members
      .filter((m) => m.id !== user.id)
      .filter(
        (m) =>
          scope === "family" || (input.audienceUserIds ?? []).includes(m.id)
      );
    for (const r of recipients) {
      await createAndDispatchNotification({
        recipientId: r.id,
        guardianId: r.role === "guardian" ? r.id : null,
        category: "memories",
        priority: "routine",
        titleEn: `${user.displayName} shared a family photo`,
        titleBn: `${user.displayName} একটি পারিবারিক ছবি পাঠিয়েছেন`,
        bodyEn:
          (input.caption ?? "").trim() ||
          "Open your Memory Album to view and record a story.",
        bodyBn:
          (input.caption ?? "").trim() ||
          "স্মৃতির অ্যালবামে ছবিটি দেখুন ও গল্প বলুন।",
        deepLink: r.role === "guardian" ? "/services?tab=memories" : "/caregiver",
      });
    }
    await publishRealtimeEvent(
      members.map((m) => m.id),
      "adda_updated",
      { kind: "memory_photo", photoId: id }
    );
  }

  return {
    id,
    poolId: scope === "private" ? null : poolId,
    albumId: input.albumId ?? null,
    uploaderId: user.id,
    uploaderName: user.displayName,
    uploaderRelationship: user.relationshipLabel,
    caption: (input.caption ?? "").trim().slice(0, 320),
    locationLabel: (input.locationLabel ?? "").trim().slice(0, 120),
    peopleLabels: (input.peopleLabels ?? []).slice(0, 12),
    voiceCaptionUrl: voice,
    imageDataUrl: img,
    capturedDate,
    audienceScope: scope,
    audienceUserIds: input.audienceUserIds ?? [],
    isFavorite: false,
    createdAtUtc: nowIso,
    stories: [],
  };
}

export async function createMemoryVoiceStory(
  user: AuthProfile,
  input: {
    memoryId: string;
    audioDataUrl: string;
    durationSeconds?: number;
    transcriptNote?: string;
    sharedWithFamily?: boolean;
    recipientIds?: string[];
  }
): Promise<MemoryVoiceStoryRecord> {
  const audio = validateMediaDataUrl(input.audioDataUrl, "audio", 3_500_000);
  if (!audio) throw new AuthError("Valid voice audio recording is required.", 400);

  const { poolId, members } = await getActivePoolContext(user.id);
  const photo = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM family_memories WHERE id = ?",
    [input.memoryId]
  );
  if (!photo) throw new AuthError("Memory photo not found.", 404);
  if (
    String(photo.uploader_id) !== user.id &&
    (!poolId || String(photo.pool_id ?? "") !== poolId)
  ) {
    throw new AuthError("You do not have access to this photo.", 403);
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const shared = Boolean(input.sharedWithFamily && poolId);
  const recipientIds = (input.recipientIds ?? []).filter((rid) =>
    members.some((m) => m.id === rid && m.id !== user.id)
  );

  await dbExecute(
    `INSERT INTO memory_voice_stories (
      id, memory_id, pool_id, author_id, audio_data_url, duration_seconds,
      transcript_note, shared_with_family, recipient_ids_json, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.memoryId,
      poolId,
      user.id,
      audio,
      Math.max(0, Math.round(input.durationSeconds ?? 0)),
      (input.transcriptNote ?? "").trim().slice(0, 320),
      shared,
      JSON.stringify(recipientIds),
      nowIso,
    ]
  );

  // Notify family ONLY when the parent explicitly chooses to share!
  if (shared && poolId) {
    const targets = members
      .filter((m) => m.id !== user.id)
      .filter((m) => recipientIds.length === 0 || recipientIds.includes(m.id));
    for (const t of targets) {
      await createAndDispatchNotification({
        recipientId: t.id,
        guardianId: user.role === "guardian" ? user.id : null,
        category: "memories",
        priority: "routine",
        titleEn: `${user.displayName} shared a voice story`,
        titleBn: `${user.displayName} আজ একটা স্মৃতি শেয়ার করেছেন।`,
        bodyEn: "Tap to listen to their recorded memory.",
        bodyBn: "তাঁর নিজের কণ্ঠে বলা স্মৃতির গল্পটি শুনুন।",
        deepLink: t.role === "caregiver" ? "/caregiver" : "/services?tab=memories",
      });
    }
    await publishRealtimeEvent(
      members.map((m) => m.id),
      "adda_updated",
      { kind: "memory_story", storyId: id, memoryId: input.memoryId }
    );
  }

  return {
    id,
    memoryId: input.memoryId,
    authorId: user.id,
    authorName: user.displayName,
    audioDataUrl: audio,
    durationSeconds: Math.max(0, Math.round(input.durationSeconds ?? 0)),
    transcriptNote: (input.transcriptNote ?? "").trim().slice(0, 320),
    sharedWithFamily: shared,
    recipientIds,
    createdAtUtc: nowIso,
  };
}

export async function deleteMemoryVoiceStory(
  user: AuthProfile,
  storyId: string
): Promise<void> {
  const row = await dbQueryOne<{ author_id: string }>(
    "SELECT author_id FROM memory_voice_stories WHERE id = ?",
    [storyId]
  );
  if (!row) return;
  if (String(row.author_id) !== user.id) {
    throw new AuthError("Only the recording author can delete this story.", 403);
  }
  await dbExecute("DELETE FROM memory_voice_stories WHERE id = ?", [storyId]);
}

// ============================================================================
// 4. A Letter From Home (আজকের চিঠি) — Private Family Correspondence
// ============================================================================

export async function listFamilyLettersForUser(
  user: AuthProfile,
  poolId: string | null
): Promise<FamilyLetterRecord[]> {
  if (!poolId) return [];
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT l.*,
            ps.display_name AS sender_name, ps.relationship_label AS sender_rel,
            pr.display_name AS recipient_name
     FROM family_letters l
     JOIN profiles ps ON ps.id = l.sender_id
     JOIN profiles pr ON pr.id = l.recipient_id
     WHERE l.pool_id = ?
       AND (l.sender_id = ? OR (l.recipient_id = ? AND l.status != 'draft'))
     ORDER BY l.created_at_utc DESC
     LIMIT 50`,
    [poolId, user.id, user.id]
  );

  const repliesRows = await dbQueryAll<Record<string, unknown>>(
    `SELECT r.*, p.display_name AS author_name
     FROM family_letter_replies r
     JOIN profiles p ON p.id = r.author_id
     JOIN family_letters l ON l.id = r.letter_id
     WHERE l.pool_id = ? AND (l.sender_id = ? OR l.recipient_id = ?)
     ORDER BY r.created_at_utc ASC`,
    [poolId, user.id, user.id]
  );

  const repliesByLetter = new Map<string, FamilyLetterReply[]>();
  for (const r of repliesRows) {
    const lid = String(r.letter_id);
    const arr = repliesByLetter.get(lid) ?? [];
    arr.push({
      id: String(r.id),
      letterId: lid,
      authorId: String(r.author_id),
      authorName: String(r.author_name ?? ""),
      bodyText: String(r.body_text ?? ""),
      audioDataUrl: (r.audio_data_url as string | null) ?? null,
      createdAtUtc: String(r.created_at_utc),
    });
    repliesByLetter.set(lid, arr);
  }

  return rows.map((r) => {
    const id = String(r.id);
    return {
      id,
      poolId: String(r.pool_id),
      senderId: String(r.sender_id),
      senderName: String(r.sender_name ?? ""),
      senderRelationship: String(r.sender_rel ?? ""),
      recipientId: String(r.recipient_id),
      recipientName: String(r.recipient_name ?? ""),
      title: String(r.title ?? ""),
      bodyText: String(r.body_text ?? ""),
      paperStyle: (r.paper_style as LetterPaperStyle) || "ivory",
      audioDataUrl: (r.audio_data_url as string | null) ?? null,
      photoDataUrl: (r.photo_data_url as string | null) ?? null,
      videoDataUrl: (r.video_data_url as string | null) ?? null,
      drawingDataUrl: (r.drawing_data_url as string | null) ?? null,
      status: (r.status as FamilyLetterRecord["status"]) || "sent",
      isFavorite: Boolean(r.is_favorite),
      isArchived: Boolean(r.is_archived),
      readAtUtc: (r.read_at_utc as string | null) ?? null,
      createdAtUtc: String(r.created_at_utc),
      updatedAtUtc: String(r.updated_at_utc),
      replies: repliesByLetter.get(id) ?? [],
    };
  });
}

export async function createOrSendFamilyLetter(
  user: AuthProfile,
  input: {
    recipientId: string;
    title?: string;
    bodyText?: string;
    paperStyle?: LetterPaperStyle;
    audioDataUrl?: string | null;
    photoDataUrl?: string | null;
    videoDataUrl?: string | null;
    drawingDataUrl?: string | null;
    asDraft?: boolean;
  }
): Promise<FamilyLetterRecord> {
  const { poolId, members } = await getActivePoolContext(user.id);
  if (!poolId) {
    throw new AuthError("Connect to your Family Pool before sending letters.", 400);
  }
  const recipient = members.find(
    (m) => m.id === input.recipientId && m.id !== user.id
  );
  if (!recipient) {
    throw new AuthError("Selected recipient is not in your Family Pool.", 403);
  }

  const audio = validateMediaDataUrl(input.audioDataUrl, "audio", 3_500_000);
  const photo = validateMediaDataUrl(input.photoDataUrl, "image", 4_500_000);
  const video = validateMediaDataUrl(input.videoDataUrl, "video", 5_500_000);
  const drawing = validateMediaDataUrl(input.drawingDataUrl, "image", 2_500_000);
  const body = (input.bodyText ?? "").trim().slice(0, 4000);
  const title = (input.title ?? "").trim().slice(0, 140);

  if (!body && !audio && !photo && !video && !drawing) {
    throw new AuthError(
      "Please write a note or attach a voice message, photo, or drawing.",
      400
    );
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const status: FamilyLetterRecord["status"] = input.asDraft ? "draft" : "sent";
  const paperStyle: LetterPaperStyle = input.paperStyle ?? "ivory";

  await dbExecute(
    `INSERT INTO family_letters (
      id, pool_id, sender_id, recipient_id, title, body_text, paper_style,
      audio_data_url, photo_data_url, video_data_url, drawing_data_url,
      status, is_favorite, is_archived, created_at_utc, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, FALSE, ?, ?)`,
    [
      id,
      poolId,
      user.id,
      recipient.id,
      title,
      body,
      paperStyle,
      audio,
      photo,
      video,
      drawing,
      status,
      nowIso,
      nowIso,
    ]
  );

  if (status === "sent") {
    await createAndDispatchNotification({
      recipientId: recipient.id,
      guardianId: recipient.role === "guardian" ? recipient.id : null,
      category: "letters",
      priority: "routine",
      titleEn: `A letter arrived from ${user.displayName}!`,
      titleBn: `আপনার জন্য ${user.displayName}-এর কাছ থেকে একটি চিঠি এসেছে!`,
      bodyEn: title || body.slice(0, 90) || "Open your letterbox on the veranda.",
      bodyBn: title || body.slice(0, 90) || "বারান্দার ডাকবাক্সে চিঠিটি পড়ুন।",
      deepLink:
        recipient.role === "guardian" ? "/services?tab=letters" : "/caregiver",
    });
    await publishRealtimeEvent([user.id, recipient.id], "adda_updated", {
      kind: "letter",
      letterId: id,
    });
  }

  return {
    id,
    poolId,
    senderId: user.id,
    senderName: user.displayName,
    senderRelationship: user.relationshipLabel,
    recipientId: recipient.id,
    recipientName: recipient.displayName,
    title,
    bodyText: body,
    paperStyle,
    audioDataUrl: audio,
    photoDataUrl: photo,
    videoDataUrl: video,
    drawingDataUrl: drawing,
    status,
    isFavorite: false,
    isArchived: false,
    readAtUtc: null,
    createdAtUtc: nowIso,
    updatedAtUtc: nowIso,
    replies: [],
  };
}

export async function updateFamilyLetter(
  user: AuthProfile,
  letterId: string,
  patch: {
    markRead?: boolean;
    isFavorite?: boolean;
    isArchived?: boolean;
    sendDraft?: boolean;
  }
): Promise<FamilyLetterRecord> {
  const { poolId } = await getActivePoolContext(user.id);
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM family_letters WHERE id = ?",
    [letterId]
  );
  if (!row) throw new AuthError("Letter not found.", 404);
  if (
    !poolId ||
    String(row.pool_id) !== poolId ||
    (String(row.sender_id) !== user.id && String(row.recipient_id) !== user.id)
  ) {
    throw new AuthError("You do not have access to this letter.", 403);
  }

  const nowIso = new Date().toISOString();
  let status = String(row.status);
  let readAt = (row.read_at_utc as string | null) ?? null;

  if (patch.markRead && String(row.recipient_id) === user.id && !readAt) {
    readAt = nowIso;
    status = "read";
  }
  if (patch.sendDraft && String(row.sender_id) === user.id && status === "draft") {
    status = "sent";
  }

  await dbExecute(
    `UPDATE family_letters
     SET status = ?, read_at_utc = ?,
         is_favorite = COALESCE(?, is_favorite),
         is_archived = COALESCE(?, is_archived),
         updated_at_utc = ?
     WHERE id = ?`,
    [
      status,
      readAt,
      patch.isFavorite !== undefined ? patch.isFavorite : null,
      patch.isArchived !== undefined ? patch.isArchived : null,
      nowIso,
      letterId,
    ]
  );

  const all = await listFamilyLettersForUser(user, poolId);
  return all.find((l) => l.id === letterId)!;
}

export async function replyToFamilyLetter(
  user: AuthProfile,
  letterId: string,
  input: { bodyText?: string; audioDataUrl?: string | null }
): Promise<FamilyLetterReply> {
  const { poolId } = await getActivePoolContext(user.id);
  const letter = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM family_letters WHERE id = ?",
    [letterId]
  );
  if (!letter) throw new AuthError("Letter not found.", 404);
  if (
    !poolId ||
    String(letter.pool_id) !== poolId ||
    (String(letter.sender_id) !== user.id &&
      String(letter.recipient_id) !== user.id)
  ) {
    throw new AuthError("You cannot reply to this letter.", 403);
  }

  const audio = validateMediaDataUrl(input.audioDataUrl, "audio", 3_500_000);
  const body = (input.bodyText ?? "").trim().slice(0, 1500);
  if (!body && !audio) {
    throw new AuthError("Write a reply or record a voice reply first.", 400);
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO family_letter_replies (id, letter_id, author_id, body_text, audio_data_url, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, letterId, user.id, body, audio, nowIso]
  );

  const otherUserId =
    String(letter.sender_id) === user.id
      ? String(letter.recipient_id)
      : String(letter.sender_id);

  await createAndDispatchNotification({
    recipientId: otherUserId,
    category: "letters",
    priority: "routine",
    titleEn: `${user.displayName} replied to your letter`,
    titleBn: `${user.displayName} আপনার চিঠির উত্তর দিয়েছেন`,
    bodyEn: body || "Tap to hear their voice reply.",
    bodyBn: body || "তাঁর কণ্ঠের উত্তর শুনুন।",
    deepLink: "/caregiver",
  });
  await publishRealtimeEvent([user.id, otherUserId], "adda_updated", {
    kind: "letter_reply",
    letterId,
  });

  return {
    id,
    letterId,
    authorId: user.id,
    authorName: user.displayName,
    bodyText: body,
    audioDataUrl: audio,
    createdAtUtc: nowIso,
  };
}

// ============================================================================
// 5. Shared Bengali Family Garden (আমাদের বাগান)
// ============================================================================

async function ensureGardenRow(
  userId: string,
  poolId: string | null
): Promise<{
  gardenKey: string;
  stage: number;
  butterfliesCount: number;
  decorations: string[];
}> {
  const gardenKey = poolId ? `pool:${poolId}` : `user:${userId}`;
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM family_gardens WHERE garden_key = ?",
    [gardenKey]
  );
  if (!row) {
    const nowIso = new Date().toISOString();
    await dbExecute(
      `INSERT INTO family_gardens (
        garden_key, pool_id, owner_id, stage, leaves_count, flowers_count,
        butterflies_count, plants_count, hearts_count, decorations_json, updated_at_utc
      ) VALUES (?, ?, ?, 1, 0, 0, 0, 0, 0, '[]', ?)`,
      [gardenKey, poolId, poolId ? null : userId, nowIso]
    );
    return { gardenKey, stage: 1, butterfliesCount: 0, decorations: [] };
  }
  return {
    gardenKey,
    stage: Number(row.stage ?? 1),
    butterfliesCount: Number(row.butterflies_count ?? 0),
    decorations: parseJsonArray<string>(row.decorations_json),
  };
}

export async function getSharedBengaliGarden(
  user: AuthProfile,
  poolId: string | null
): Promise<SharedBengaliGardenPayload> {
  const base = await ensureGardenRow(user.id, poolId);

  const plantRows = await dbQueryAll<Record<string, unknown>>(
    `SELECT gp.*,
            pp.display_name AS planted_by_name,
            pw.display_name AS watered_by_name
     FROM garden_plants gp
     JOIN profiles pp ON pp.id = gp.planted_by_id
     LEFT JOIN profiles pw ON pw.id = gp.last_watered_by_id
     WHERE gp.garden_key = ?
     ORDER BY gp.created_at_utc ASC`,
    [base.gardenKey]
  );

  const contribRows = await dbQueryAll<Record<string, unknown>>(
    `SELECT gc.*, p.display_name AS actor_name, p.relationship_label AS actor_rel
     FROM garden_contributions gc
     JOIN profiles p ON p.id = gc.actor_id
     WHERE gc.garden_key = ?
     ORDER BY gc.created_at_utc DESC
     LIMIT 25`,
    [base.gardenKey]
  );

  const plants: GardenPlantRecord[] = plantRows.map((r) => ({
    id: String(r.id),
    gardenKey: base.gardenKey,
    poolId: (r.pool_id as string | null) ?? null,
    plantedById: String(r.planted_by_id),
    plantedByName: String(r.planted_by_name ?? ""),
    variety: r.variety as BengaliFlowerVariety,
    plotX: Number(r.plot_x ?? 50),
    plotY: Number(r.plot_y ?? 55),
    growthStage: Math.max(1, Math.min(5, Number(r.growth_stage ?? 1))) as
      | 1
      | 2
      | 3
      | 4
      | 5,
    waterCount: Number(r.water_count ?? 0),
    lastWateredById: (r.last_watered_by_id as string | null) ?? null,
    lastWateredByName: (r.watered_by_name as string | null) ?? null,
    lastWateredAtUtc: (r.last_watered_at_utc as string | null) ?? null,
    voiceNoteUrl: (r.voice_note_url as string | null) ?? null,
    noteText: String(r.note_text ?? ""),
    createdAtUtc: String(r.created_at_utc),
  }));

  const contributions: GardenContributionRecord[] = contribRows.map((r) => ({
    id: String(r.id),
    gardenKey: base.gardenKey,
    actorId: String(r.actor_id),
    actorName: String(r.actor_name ?? ""),
    actorRelationship: String(r.actor_rel ?? ""),
    actionKind: r.action_kind as GardenContributionRecord["actionKind"],
    plantId: (r.plant_id as string | null) ?? null,
    variety: (r.variety as BengaliFlowerVariety | null) ?? null,
    messageText: String(r.message_text ?? ""),
    voiceNoteUrl: (r.voice_note_url as string | null) ?? null,
    createdAtUtc: String(r.created_at_utc),
  }));

  return {
    gardenKey: base.gardenKey,
    poolId,
    stage: base.stage,
    butterfliesCount: base.butterfliesCount,
    decorations: base.decorations,
    plants,
    contributions,
  };
}

export async function performSharedGardenAction(
  user: AuthProfile,
  input: {
    actionKind: "plant" | "water" | "send_flower" | "send_butterfly" | "decorate";
    variety?: BengaliFlowerVariety;
    plantId?: string;
    plotX?: number;
    plotY?: number;
    decoration?: string;
    messageText?: string;
    voiceNoteUrl?: string | null;
    idempotencyKey?: string;
  }
): Promise<SharedBengaliGardenPayload> {
  const { poolId, members } = await getActivePoolContext(user.id);
  const base = await ensureGardenRow(user.id, poolId);
  const voice = validateMediaDataUrl(input.voiceNoteUrl, "audio", 2_500_000);
  const msg = (input.messageText ?? "").trim().slice(0, 260);
  const nowIso = new Date().toISOString();

  // Idempotent duplicate guard
  if (input.idempotencyKey) {
    const dup = await dbQueryOne<{ id: string }>(
      "SELECT id FROM garden_contributions WHERE actor_id = ? AND idempotency_key = ?",
      [user.id, input.idempotencyKey]
    );
    if (dup) {
      return getSharedBengaliGarden(user, poolId);
    }
  }

  let affectedPlantId: string | null = input.plantId ?? null;
  let variety: BengaliFlowerVariety | null = input.variety ?? null;

  if (input.actionKind === "plant" || input.actionKind === "send_flower") {
    const chosenVariety: BengaliFlowerVariety = input.variety ?? "shiuli";
    variety = chosenVariety;
    const existingCountRow = await dbQueryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM garden_plants WHERE garden_key = ?",
      [base.gardenKey]
    );
    const idx = Number(existingCountRow?.cnt ?? 0);
    // Pleasant deterministic courtyard spacing when plotX/plotY not explicitly picked
    const defaultSlots = [
      [18, 62],
      [34, 68],
      [52, 60],
      [68, 66],
      [82, 58],
      [26, 48],
      [44, 46],
      [62, 48],
      [76, 44],
      [15, 76],
      [50, 78],
      [84, 74],
    ];
    const [dx, dy] = defaultSlots[idx % defaultSlots.length];
    const plotX = Math.max(8, Math.min(92, Math.round(input.plotX ?? dx)));
    const plotY = Math.max(20, Math.min(86, Math.round(input.plotY ?? dy)));
    const plantId = crypto.randomUUID();
    affectedPlantId = plantId;

    await dbExecute(
      `INSERT INTO garden_plants (
        id, garden_key, pool_id, planted_by_id, variety, plot_x, plot_y,
        growth_stage, water_count, voice_note_url, note_text, created_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [
        plantId,
        base.gardenKey,
        poolId,
        user.id,
        chosenVariety,
        plotX,
        plotY,
        input.actionKind === "send_flower" ? 3 : 1,
        voice,
        msg,
        nowIso,
      ]
    );

    await dbExecute(
      `UPDATE family_gardens
       SET plants_count = plants_count + 1,
           flowers_count = flowers_count + 1,
           stage = CASE WHEN plants_count + 1 >= 6 THEN 5 WHEN plants_count + 1 >= 4 THEN 4 WHEN plants_count + 1 >= 2 THEN 3 ELSE CASE WHEN stage < 2 THEN 2 ELSE stage END END,
           updated_at_utc = ?
       WHERE garden_key = ?`,
      [nowIso, base.gardenKey]
    );
  } else if (input.actionKind === "water") {
    const plant = input.plantId
      ? await dbQueryOne<Record<string, unknown>>(
          "SELECT * FROM garden_plants WHERE id = ? AND garden_key = ?",
          [input.plantId, base.gardenKey]
        )
      : await dbQueryOne<Record<string, unknown>>(
          "SELECT * FROM garden_plants WHERE garden_key = ? ORDER BY growth_stage ASC, created_at_utc DESC LIMIT 1",
          [base.gardenKey]
        );
    if (!plant) {
      throw new AuthError("Plant a flower first before watering.", 400);
    }
    affectedPlantId = String(plant.id);
    variety = plant.variety as BengaliFlowerVariety;
    const nextWater = Number(plant.water_count ?? 0) + 1;
    const nextStage = Math.min(5, Math.max(Number(plant.growth_stage ?? 1) + 1, 2));

    await dbExecute(
      `UPDATE garden_plants
       SET water_count = ?, growth_stage = ?,
           last_watered_by_id = ?, last_watered_at_utc = ?,
           voice_note_url = COALESCE(?, voice_note_url),
           note_text = CASE WHEN ? != '' THEN ? ELSE note_text END
       WHERE id = ?`,
      [nextWater, nextStage, user.id, nowIso, voice, msg, msg, affectedPlantId]
    );

    await dbExecute(
      `UPDATE family_gardens
       SET leaves_count = leaves_count + 1,
           flowers_count = CASE WHEN ? = 5 THEN flowers_count + 1 ELSE flowers_count END,
           updated_at_utc = ?
       WHERE garden_key = ?`,
      [nextStage, nowIso, base.gardenKey]
    );
  } else if (input.actionKind === "send_butterfly") {
    await dbExecute(
      `UPDATE family_gardens
       SET butterflies_count = butterflies_count + 1, updated_at_utc = ?
       WHERE garden_key = ?`,
      [nowIso, base.gardenKey]
    );
  } else if (input.actionKind === "decorate" && input.decoration) {
    const nextDecos = Array.from(
      new Set([...base.decorations, input.decoration.trim().slice(0, 40)])
    ).slice(0, 12);
    await dbExecute(
      `UPDATE family_gardens SET decorations_json = ?, updated_at_utc = ? WHERE garden_key = ?`,
      [JSON.stringify(nextDecos), nowIso, base.gardenKey]
    );
  }

  await dbExecute(
    `INSERT INTO garden_contributions (
      id, garden_key, pool_id, actor_id, action_kind, plant_id, variety,
      message_text, voice_note_url, idempotency_key, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      base.gardenKey,
      poolId,
      user.id,
      input.actionKind,
      affectedPlantId,
      variety,
      msg,
      voice,
      input.idempotencyKey ?? null,
      nowIso,
    ]
  );

  if (poolId) {
    const others = members.filter((m) => m.id !== user.id);
    for (const o of others) {
      const actionBn =
        input.actionKind === "water"
          ? `${user.displayName} আপনার বাগানে পানি দিয়েছেন।`
          : input.actionKind === "send_butterfly"
            ? `${user.displayName} বাগানে একটি প্রজাপতি পাঠিয়েছেন।`
            : `${user.displayName} বাগানে নতুন ফুল লাগিয়েছেন।`;
      const actionEn =
        input.actionKind === "water"
          ? `${user.displayName} watered a plant in your family garden.`
          : input.actionKind === "send_butterfly"
            ? `${user.displayName} sent a butterfly to your family garden.`
            : `${user.displayName} planted a flower in your family garden.`;

      await createAndDispatchNotification({
        recipientId: o.id,
        guardianId: o.role === "guardian" ? o.id : null,
        category: "garden",
        priority: "routine",
        titleEn: actionEn,
        titleBn: actionBn,
        bodyEn: msg || "Visit your shared garden to see it grow.",
        bodyBn: msg || "আমাদের বাগানে এসে দেখে নিন।",
        deepLink: o.role === "guardian" ? "/services?tab=garden" : "/caregiver",
      });
    }
    await publishRealtimeEvent(
      members.map((m) => m.id),
      "adda_updated",
      { kind: "garden", gardenKey: base.gardenKey }
    );
  }

  return getSharedBengaliGarden(user, poolId);
}

// ============================================================================
// 6. Courtyard Games Progress & Authoritative Family Ludo
// ============================================================================

export async function recordCourtyardGameProgress(
  user: AuthProfile,
  input: {
    gameKey: CourtyardGameKey;
    score?: number;
    difficulty?: "easy" | "medium" | "relaxed";
    activeSeconds?: number;
    completed?: boolean;
  }
): Promise<CourtyardGameProgress> {
  const nowIso = new Date().toISOString();
  const score = Math.max(0, Math.round(input.score ?? 0));
  const diff = input.difficulty ?? "relaxed";

  const existing = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM courtyard_game_progress WHERE user_id = ? AND game_key = ?",
    [user.id, input.gameKey]
  );

  let sessionsPlayed = 1;
  let bestScore = score;

  if (existing) {
    sessionsPlayed = Number(existing.sessions_played ?? 0) + 1;
    bestScore = Math.max(Number(existing.best_score ?? 0), score);
    await dbExecute(
      `UPDATE courtyard_game_progress
       SET sessions_played = ?, best_score = ?, difficulty = ?, last_played_at_utc = ?
       WHERE id = ?`,
      [sessionsPlayed, bestScore, diff, nowIso, existing.id]
    );
  } else {
    await dbExecute(
      `INSERT INTO courtyard_game_progress (
        id, user_id, game_key, sessions_played, best_score, difficulty, state_json, last_played_at_utc
      ) VALUES (?, ?, ?, 1, ?, ?, '{}', ?)`,
      [crypto.randomUUID(), user.id, input.gameKey, bestScore, diff, nowIso]
    );
  }

  // Mirror gentle activity into existing game_sessions for Guardian/Caregiver consistency
  if (user.role === "guardian") {
    const localDate = getLocalDateInTimezone(
      new Date(),
      normalizeTimezone(user.timezone)
    );
    await dbExecute(
      `INSERT INTO game_sessions (
        id, guardian_id, local_date, game_kind, game_title, status,
        started_at_utc, last_activity_at_utc, ended_at_utc, active_seconds
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        user.id,
        localDate,
        input.gameKey,
        input.gameKey,
        input.completed ? "completed" : "paused",
        nowIso,
        nowIso,
        input.completed ? nowIso : null,
        Math.max(15, Math.round(input.activeSeconds ?? 60)),
      ]
    );
  }

  return {
    gameKey: input.gameKey,
    sessionsPlayed,
    bestScore,
    difficulty: diff,
    lastPlayedAtUtc: nowIso,
  };
}

function hydrateLudoRoom(row: Record<string, unknown>): LudoRoomRecord {
  const parsedState = parseJsonObject<LudoGameState>(row.state_json);
  return {
    id: String(row.id),
    poolId: (row.pool_id as string | null) ?? null,
    hostId: String(row.host_id),
    hostName: String(row.host_name ?? parsedState?.seats?.[0]?.name ?? "Host"),
    guestId: (row.guest_id as string | null) ?? null,
    guestName:
      (row.guest_name as string | null) ??
      parsedState?.seats?.[1]?.name ??
      null,
    mode: (row.mode as "family" | "local" | "computer") || "computer",
    status: (row.status as "waiting" | "active" | "completed") || "active",
    inviteCode: String(row.invite_code ?? ""),
    state: parsedState!,
    updatedAtUtc: String(row.updated_at_utc),
  };
}

export async function listLudoRoomsForUser(
  user: AuthProfile,
  poolId: string | null
): Promise<LudoRoomRecord[]> {
  const rows = poolId
    ? await dbQueryAll<Record<string, unknown>>(
        `SELECT r.*, ph.display_name AS host_name, pg.display_name AS guest_name
         FROM ludo_rooms r
         JOIN profiles ph ON ph.id = r.host_id
         LEFT JOIN profiles pg ON pg.id = r.guest_id
         WHERE r.host_id = ? OR r.guest_id = ? OR (r.mode = 'family' AND r.pool_id = ?)
         ORDER BY r.updated_at_utc DESC
         LIMIT 12`,
        [user.id, user.id, poolId]
      )
    : await dbQueryAll<Record<string, unknown>>(
        `SELECT r.*, ph.display_name AS host_name, pg.display_name AS guest_name
         FROM ludo_rooms r
         JOIN profiles ph ON ph.id = r.host_id
         LEFT JOIN profiles pg ON pg.id = r.guest_id
         WHERE r.host_id = ? OR r.guest_id = ?
         ORDER BY r.updated_at_utc DESC
         LIMIT 12`,
        [user.id, user.id]
      );
  return rows.map(hydrateLudoRoom);
}

export async function createLudoRoom(
  user: AuthProfile,
  input: {
    mode: "family" | "local" | "computer";
    invitedUserId?: string | null;
    localGuestName?: string;
  }
): Promise<LudoRoomRecord> {
  const { poolId, members } = await getActivePoolContext(user.id);
  let guestId: string | null = null;
  let guestName =
    input.mode === "computer"
      ? "টুনি (সঙ্গী)"
      : input.localGuestName?.trim() || "পাশের বন্ধু";

  if (input.mode === "family") {
    if (!poolId) {
      throw new AuthError(
        "Connect to a Family Pool to play remote Family Ludo.",
        400
      );
    }
    if (input.invitedUserId) {
      const target = members.find(
        (m) => m.id === input.invitedUserId && m.id !== user.id
      );
      if (!target) {
        throw new AuthError("Invited player is not in your Family Pool.", 403);
      }
      guestId = target.id;
      guestName = target.displayName;
    } else {
      guestName = "পরিবারের সদস্য";
    }
  }

  const id = crypto.randomUUID();
  const inviteCode = crypto.randomBytes(3).toString("hex").toUpperCase();
  const nowIso = new Date().toISOString();
  const status: LudoRoomRecord["status"] =
    input.mode === "family" && !guestId ? "waiting" : "active";

  const initialState = createInitialLudoState({
    hostId: user.id,
    hostName: user.displayName,
    guestId,
    guestName,
    isComputerGuest: input.mode === "computer",
  });

  await dbExecute(
    `INSERT INTO ludo_rooms (
      id, pool_id, host_id, guest_id, mode, status, invite_code, state_json, updated_at_utc, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.mode === "family" ? poolId : null,
      user.id,
      guestId,
      input.mode,
      status,
      inviteCode,
      JSON.stringify(initialState),
      nowIso,
      nowIso,
    ]
  );

  if (input.mode === "family" && poolId) {
    const targets = guestId
      ? members.filter((m) => m.id === guestId)
      : members.filter((m) => m.id !== user.id);
    for (const t of targets) {
      await createAndDispatchNotification({
        recipientId: t.id,
        guardianId: t.role === "guardian" ? t.id : null,
        category: "ludo",
        priority: "routine",
        titleEn: `${user.displayName} invited you to play Family Ludo!`,
        titleBn: `${user.displayName} আপনাকে লুডু খেলার আমন্ত্রণ জানিয়েছেন!`,
        bodyEn: `Room code: ${inviteCode}`,
        bodyBn: `রুম কোড: ${inviteCode}`,
        deepLink:
          t.role === "guardian" ? "/services?tab=courtyard" : "/caregiver",
      });
    }
    await publishRealtimeEvent(
      members.map((m) => m.id),
      "ludo_updated",
      { roomId: id }
    );
  }

  const rooms = await listLudoRoomsForUser(user, poolId);
  return rooms.find((r) => r.id === id)!;
}

export async function joinLudoRoom(
  user: AuthProfile,
  roomIdOrCode: string
): Promise<LudoRoomRecord> {
  const clean = roomIdOrCode.trim();
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);
  const row = await dbQueryOne<Record<string, unknown>>(
    isUuid
      ? `SELECT r.*, ph.display_name AS host_name, pg.display_name AS guest_name
         FROM ludo_rooms r
         JOIN profiles ph ON ph.id = r.host_id
         LEFT JOIN profiles pg ON pg.id = r.guest_id
         WHERE r.id = ?
         LIMIT 1`
      : `SELECT r.*, ph.display_name AS host_name, pg.display_name AS guest_name
         FROM ludo_rooms r
         JOIN profiles ph ON ph.id = r.host_id
         LEFT JOIN profiles pg ON pg.id = r.guest_id
         WHERE upper(r.invite_code) = upper(?)
         LIMIT 1`,
    [clean]
  );
  if (!row) throw new AuthError("Ludo room not found.", 404);

  const { poolId } = await getActivePoolContext(user.id);
  // Strictly enforce family pool authorization!
  if (
    String(row.host_id) !== user.id &&
    String(row.guest_id ?? "") !== user.id
  ) {
    if (
      String(row.mode) !== "family" ||
      !row.pool_id ||
      String(row.pool_id) !== String(poolId ?? "")
    ) {
      throw new AuthError(
        "You are not authorized to join this private family Ludo room.",
        403
      );
    }
    if (row.guest_id && String(row.guest_id) !== user.id) {
      throw new AuthError("This Ludo room already has two players.", 409);
    }

    const state = parseJsonObject<LudoGameState>(row.state_json)!;
    state.seats[1] = {
      ...state.seats[1],
      userId: user.id,
      name: user.displayName,
      isComputer: false,
    };
    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE ludo_rooms
       SET guest_id = ?, status = 'active', state_json = ?, updated_at_utc = ?
       WHERE id = ?`,
      [user.id, JSON.stringify(state), nowIso, row.id]
    );
    await publishRealtimeEvent([String(row.host_id), user.id], "ludo_updated", {
      roomId: String(row.id),
    });
  }

  const refreshed = await dbQueryOne<Record<string, unknown>>(
    `SELECT r.*, ph.display_name AS host_name, pg.display_name AS guest_name
     FROM ludo_rooms r
     JOIN profiles ph ON ph.id = r.host_id
     LEFT JOIN profiles pg ON pg.id = r.guest_id
     WHERE r.id = ?`,
    [row.id]
  );
  return hydrateLudoRoom(refreshed!);
}

export async function submitLudoAction(
  user: AuthProfile,
  roomId: string,
  input: {
    action: "roll" | "move";
    tokenId?: number;
    forcedDice?: number; // only honored in test/dev
    idempotencyKey?: string;
  }
): Promise<LudoRoomRecord> {
  const row = await dbQueryOne<Record<string, unknown>>(
    `SELECT r.*, ph.display_name AS host_name, pg.display_name AS guest_name
     FROM ludo_rooms r
     JOIN profiles ph ON ph.id = r.host_id
     LEFT JOIN profiles pg ON pg.id = r.guest_id
     WHERE r.id = ?`,
    [roomId]
  );
  if (!row) throw new AuthError("Ludo room not found.", 404);

  const isHost = String(row.host_id) === user.id;
  const isGuest = String(row.guest_id ?? "") === user.id;
  if (!isHost && !isGuest) {
    throw new AuthError("Only participants can play in this Ludo room.", 403);
  }

  if (input.idempotencyKey) {
    const dup = await dbQueryOne<{ id: string }>(
      "SELECT id FROM ludo_moves WHERE room_id = ? AND idempotency_key = ?",
      [roomId, input.idempotencyKey]
    );
    if (dup) {
      return hydrateLudoRoom(row);
    }
  }

  let state = parseJsonObject<LudoGameState>(row.state_json)!;
  const mode = String(row.mode);

  // Enforce authoritative turn ownership in remote family mode
  if (mode === "family") {
    const expectedUserId = state.seats[state.currentTurnSeat].userId;
    if (!expectedUserId) {
      throw new AuthError("Waiting for family member to join the room.", 409);
    }
    if (expectedUserId !== user.id) {
      throw new AuthError("It is currently the other player's turn.", 409);
    }
  }

  const allowForcedDice =
    process.env.NODE_ENV === "test" ||
    process.env.SHONGI_EXPOSE_DEV_CODES === "true";

  if (input.action === "roll") {
    state = applyLudoRoll(
      state,
      allowForcedDice ? input.forcedDice : undefined
    );
  } else {
    if (typeof input.tokenId !== "number") {
      throw new AuthError("Choose a piece to move.", 400);
    }
    const moved = applyLudoMove(state, input.tokenId);
    if (moved.error) {
      throw new AuthError(moved.error, 409);
    }
    state = moved.nextState;
  }

  if (mode === "computer") {
    state = runComputerTurnsIfNeeded(state);
  }

  const nextStatus = state.winnerSeat !== null ? "completed" : "active";
  const nowIso = new Date().toISOString();

  await dbExecute(
    `UPDATE ludo_rooms SET status = ?, state_json = ?, updated_at_utc = ? WHERE id = ?`,
    [nextStatus, JSON.stringify(state), nowIso, roomId]
  );

  await dbExecute(
    `INSERT INTO ludo_moves (id, room_id, actor_id, turn_number, action_type, payload_json, idempotency_key, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      roomId,
      user.id,
      state.turnNumber,
      input.action,
      JSON.stringify({ tokenId: input.tokenId ?? null, dice: state.diceValue }),
      input.idempotencyKey ?? null,
      nowIso,
    ]
  );

  const notifyIds = [String(row.host_id), row.guest_id ? String(row.guest_id) : null].filter(
    (x): x is string => Boolean(x)
  );
  await publishRealtimeEvent(notifyIds, "ludo_updated", { roomId });

  return {
    ...hydrateLudoRoom(row),
    status: nextStatus,
    state,
    updatedAtUtc: nowIso,
  };
}

// ============================================================================
// 7. Leisure Radio Playback & Favorites
// ============================================================================

export async function updateLeisurePlayback(
  user: AuthProfile,
  input: {
    itemId: string;
    isFavorite?: boolean;
    lastPositionSec?: number;
    incrementPlay?: boolean;
  }
): Promise<LeisurePlaybackRecord> {
  const existing = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM leisure_playback_state WHERE user_id = ? AND item_id = ?",
    [user.id, input.itemId]
  );
  const nowIso = new Date().toISOString();
  const nextFav =
    input.isFavorite !== undefined
      ? input.isFavorite
      : Boolean(existing?.is_favorite);
  const nextPos =
    input.lastPositionSec !== undefined
      ? Math.max(0, Math.round(input.lastPositionSec))
      : Number(existing?.last_position_sec ?? 0);
  const nextPlays =
    Number(existing?.play_count ?? 0) + (input.incrementPlay ? 1 : 0);
  const nextPlayedAt = input.incrementPlay
    ? nowIso
    : (existing?.last_played_at_utc as string | null) ?? null;

  if (existing) {
    await dbExecute(
      `UPDATE leisure_playback_state
       SET is_favorite = ?, last_position_sec = ?, play_count = ?, last_played_at_utc = ?
       WHERE user_id = ? AND item_id = ?`,
      [nextFav, nextPos, nextPlays, nextPlayedAt, user.id, input.itemId]
    );
  } else {
    await dbExecute(
      `INSERT INTO leisure_playback_state (
        user_id, item_id, is_favorite, last_position_sec, play_count, last_played_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, input.itemId, nextFav, nextPos, nextPlays, nextPlayedAt]
    );
  }

  return {
    itemId: input.itemId,
    isFavorite: nextFav,
    lastPositionSec: nextPos,
    playCount: nextPlays,
    lastPlayedAtUtc: nextPlayedAt,
  };
}

// ============================================================================
// 8. Unified Adda Hub Hydration
// ============================================================================

export async function getAddaHubPayload(
  user: AuthProfile
): Promise<AddaHubPayload> {
  const tz = normalizeTimezone(user.timezone);
  const localDate = getLocalDateInTimezone(new Date(), tz);
  const poolCtx = await getActivePoolContext(user.id);

  const [
    preferences,
    memories,
    { albums, photos },
    letters,
    garden,
    progRows,
    activeLudoRooms,
    leisureRows,
  ] = await Promise.all([
    getAddaPreferences(user.id),
    listCompanionMemories(user.id),
    listAlbumsAndPhotosForUser(user, poolCtx.poolId),
    listFamilyLettersForUser(user, poolCtx.poolId),
    getSharedBengaliGarden(user, poolCtx.poolId),
    dbQueryAll<Record<string, unknown>>(
      "SELECT * FROM courtyard_game_progress WHERE user_id = ?",
      [user.id]
    ),
    listLudoRoomsForUser(user, poolCtx.poolId),
    dbQueryAll<Record<string, unknown>>(
      "SELECT * FROM leisure_playback_state WHERE user_id = ? ORDER BY last_played_at_utc DESC",
      [user.id]
    ),
  ]);

  const upcomingFollowUpMemory =
    memories.find(
      (m) =>
        m.confirmedByUser &&
        m.followUpDate &&
        m.followUpDate <= localDate
    ) ??
    memories.find((m) => m.confirmedByUser && m.followUpDate) ??
    null;

  const unreadLettersCount = letters.filter(
    (l) =>
      l.recipientId === user.id &&
      !l.isArchived &&
      l.status !== "read" &&
      l.status !== "draft"
  ).length;

  return {
    viewerId: user.id,
    viewerName: user.displayName,
    viewerRole: user.role,
    timezone: tz,
    localDate,
    poolId: poolCtx.poolId,
    poolName: poolCtx.poolName,
    preferences,
    memories,
    upcomingFollowUpMemory,
    albums,
    photos,
    letters,
    unreadLettersCount,
    garden,
    gameProgress: progRows.map((r) => ({
      gameKey: r.game_key as CourtyardGameKey,
      sessionsPlayed: Number(r.sessions_played ?? 0),
      bestScore: Number(r.best_score ?? 0),
      difficulty:
        (r.difficulty as "easy" | "medium" | "relaxed") || "relaxed",
      lastPlayedAtUtc: (r.last_played_at_utc as string | null) ?? null,
    })),
    activeLudoRooms,
    leisureState: leisureRows.map((r) => ({
      itemId: String(r.item_id),
      isFavorite: Boolean(r.is_favorite),
      lastPositionSec: Number(r.last_position_sec ?? 0),
      playCount: Number(r.play_count ?? 0),
      lastPlayedAtUtc: (r.last_played_at_utc as string | null) ?? null,
    })),
    familyMembers: poolCtx.members,
  };
}
