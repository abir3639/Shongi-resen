import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getHealthVaultBucket,
  isSupabaseStorageConfigured,
} from "@/lib/supabase/env";
import { AuthError } from "./auth";
import { dbExecute, dbQueryAll, dbQueryOne } from "./db";

export type VaultStorageProvider =
  | "inline_legacy"
  | "supabase_storage"
  | "local_disk";

export const VAULT_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB direct object storage limit
export const VAULT_SIGNED_READ_TTL_SECONDS = 90; // Short-lived private read URL (90s)
export const VAULT_UPLOAD_INTENT_TTL_SECONDS = 600; // 10 min upload window

export const ALLOWED_VAULT_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function normalizeVaultMime(raw: string): string {
  const lower = (raw || "").trim().toLowerCase();
  if (lower === "image/jpg") return "image/jpeg";
  return lower;
}

/**
 * Validates file size, declared MIME type, AND binary magic header bytes so
 * renamed HTML/JS or corrupted payloads are rejected before storage.
 */
export function validateVaultBinary(
  buffer: Buffer,
  declaredMime: string,
  maxBytes = VAULT_MAX_FILE_BYTES
): { mimeType: string; sha256: string; sizeBytes: number } {
  const mime = normalizeVaultMime(declaredMime);
  if (!ALLOWED_VAULT_MIMES.has(mime)) {
    throw new AuthError(
      "Only JPG, PNG, WEBP, and PDF files are accepted in the Health Vault.",
      400,
      "INVALID_VAULT_FILE"
    );
  }
  if (buffer.length === 0) {
    throw new AuthError("Uploaded file is empty.", 400, "EMPTY_VAULT_FILE");
  }
  if (buffer.length > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new AuthError(
      `Document exceeds maximum upload size (${mb} MB).`,
      413,
      "VAULT_FILE_TOO_LARGE"
    );
  }

  // Magic-byte signature verification
  const isPdf =
    buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";

  const validSignature =
    (mime === "application/pdf" && isPdf) ||
    (mime === "image/png" && isPng) ||
    (mime === "image/jpeg" && isJpeg) ||
    (mime === "image/webp" && isWebp);

  if (!validSignature) {
    throw new AuthError(
      "File contents do not match the declared file type (JPG, PNG, WEBP, or PDF).",
      400,
      "INVALID_VAULT_SIGNATURE"
    );
  }

  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  return { mimeType: mime, sha256, sizeBytes: buffer.length };
}

export function decodeBase64DataUrl(dataUrl: string): {
  mimeType: string;
  buffer: Buffer;
} {
  const match = /^data:([a-z0-9.+\-\/]+);base64,([\s\S]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) {
    throw new AuthError(
      "Only JPG, PNG, WEBP, and PDF files are accepted in the Health Vault.",
      400,
      "INVALID_VAULT_FILE"
    );
  }
  const mimeType = normalizeVaultMime(match[1]);
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  return { mimeType, buffer };
}

export function buildVaultObjectPath(
  guardianId: string,
  mimeType: string
): string {
  const safeGuardian = guardianId.replace(/[^a-zA-Z0-9_-]/g, "");
  const ext = MIME_TO_EXT[normalizeVaultMime(mimeType)] || "bin";
  const rand = crypto.randomBytes(16).toString("hex");
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `${safeGuardian}/${stamp}/${rand}.${ext}`;
}

function getSigningSecret(): string {
  return (
    process.env.SHONGI_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "shongi-local-dev-vault-hmac-key"
  );
}

export function signVaultBlobParams(payload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
}

export function verifyVaultBlobSignature(
  payload: string,
  signature: string
): boolean {
  if (!signature) return false;
  const expected = signVaultBlobParams(payload);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createLocalSignedReadUrl(input: {
  documentId: string;
  viewerUserId: string;
  ttlSeconds?: number;
  download?: boolean;
}): { signedUrl: string; expiresAtUtc: string } {
  const ttl = Math.max(15, Math.min(300, input.ttlSeconds ?? VAULT_SIGNED_READ_TTL_SECONDS));
  const expMs = Date.now() + ttl * 1000;
  const payload = `read:${input.documentId}:${input.viewerUserId}:${expMs}`;
  const sig = signVaultBlobParams(payload);
  const qs = new URLSearchParams({
    id: input.documentId,
    uid: input.viewerUserId,
    exp: String(expMs),
    sig,
  });
  if (input.download) qs.set("download", "1");
  return {
    signedUrl: `/api/caregiver/vault/blob?${qs.toString()}`,
    expiresAtUtc: new Date(expMs).toISOString(),
  };
}

export function createLocalSignedUploadUrl(input: {
  intentId: string;
  uploaderUserId: string;
  expiresAtMs: number;
}): string {
  const payload = `upload:${input.intentId}:${input.uploaderUserId}:${input.expiresAtMs}`;
  const sig = signVaultBlobParams(payload);
  const qs = new URLSearchParams({
    intentId: input.intentId,
    uid: input.uploaderUserId,
    exp: String(input.expiresAtMs),
    sig,
  });
  return `/api/caregiver/vault/blob?${qs.toString()}`;
}

export interface VaultStorageObjectInfo {
  path: string;
  sizeBytes: number;
  updatedAtMs: number;
}

export interface VaultStorageAdapter {
  readonly provider: Exclude<VaultStorageProvider, "inline_legacy">;
  readonly bucket: string;
  uploadObject(
    objectPath: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<void>;
  downloadObject(objectPath: string): Promise<Buffer | null>;
  deleteObject(objectPath: string): Promise<void>;
  createSignedUploadUrl(
    objectPath: string,
    intentId: string,
    uploaderUserId: string,
    expiresAtMs: number
  ): Promise<{ uploadUrl: string; method: "PUT"; headers?: Record<string, string> }>;
  createSignedReadUrl(
    objectPath: string,
    documentId: string,
    viewerUserId: string,
    ttlSeconds?: number,
    download?: boolean
  ): Promise<{ signedUrl: string; expiresAtUtc: string }>;
  listObjects(prefix?: string): Promise<VaultStorageObjectInfo[]>;
}

function getLocalVaultRoot(): string {
  const override = process.env.SHONGI_VAULT_LOCAL_DIR?.trim();
  if (override) return path.resolve(override);
  return path.resolve(process.cwd(), ".shongi-local", "vault-storage");
}

function resolveSafeLocalPath(bucket: string, objectPath: string): string {
  const root = path.resolve(getLocalVaultRoot(), bucket.replace(/[^a-zA-Z0-9_-]/g, ""));
  const cleaned = objectPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..")) {
    throw new AuthError("Invalid storage object path.", 400);
  }
  const target = path.resolve(root, cleaned);
  if (!target.startsWith(root + path.sep)) {
    throw new AuthError("Storage path traversal blocked.", 400);
  }
  return target;
}

function createLocalDiskAdapter(bucket: string): VaultStorageAdapter {
  return {
    provider: "local_disk",
    bucket,
    async uploadObject(objectPath, buffer) {
      const target = resolveSafeLocalPath(bucket, objectPath);
      fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(target), {
        recursive: true,
      });
      fs.writeFileSync(/*turbopackIgnore: true*/ target, buffer);
    },
    async downloadObject(objectPath) {
      const target = resolveSafeLocalPath(bucket, objectPath);
      if (!fs.existsSync(/*turbopackIgnore: true*/ target)) return null;
      return fs.readFileSync(/*turbopackIgnore: true*/ target);
    },
    async deleteObject(objectPath) {
      const target = resolveSafeLocalPath(bucket, objectPath);
      try {
        if (fs.existsSync(/*turbopackIgnore: true*/ target)) {
          fs.unlinkSync(/*turbopackIgnore: true*/ target);
        }
      } catch {
        // ignore missing file
      }
    },
    async createSignedUploadUrl(_objectPath, intentId, uploaderUserId, expiresAtMs) {
      return {
        uploadUrl: createLocalSignedUploadUrl({
          intentId,
          uploaderUserId,
          expiresAtMs,
        }),
        method: "PUT",
      };
    },
    async createSignedReadUrl(
      _objectPath,
      documentId,
      viewerUserId,
      ttlSeconds,
      download
    ) {
      return createLocalSignedReadUrl({
        documentId,
        viewerUserId,
        ttlSeconds,
        download,
      });
    },
    async listObjects(prefix = "") {
      const root = path.resolve(
        getLocalVaultRoot(),
        bucket.replace(/[^a-zA-Z0-9_-]/g, "")
      );
      if (!fs.existsSync(/*turbopackIgnore: true*/ root)) return [];
      const results: VaultStorageObjectInfo[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(/*turbopackIgnore: true*/ dir, {
          withFileTypes: true,
        })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (entry.isFile()) {
            const rel = path.relative(root, full).replace(/\\/g, "/");
            if (!prefix || rel.startsWith(prefix)) {
              const st = fs.statSync(/*turbopackIgnore: true*/ full);
              results.push({
                path: rel,
                sizeBytes: st.size,
                updatedAtMs: st.mtimeMs,
              });
            }
          }
        }
      };
      walk(root);
      return results;
    },
  };
}

function createSupabaseStorageAdapter(bucket: string): VaultStorageAdapter {
  return {
    provider: "supabase_storage",
    bucket,
    async uploadObject(objectPath, buffer, mimeType) {
      const admin = createSupabaseAdminClient();
      const { error } = await admin.storage
        .from(bucket)
        .upload(objectPath, buffer, {
          contentType: mimeType,
          upsert: true,
        });
      if (error) {
        throw new AuthError(
          `Private storage upload failed: ${error.message}`,
          502,
          "VAULT_STORAGE_ERROR"
        );
      }
    },
    async downloadObject(objectPath) {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.storage
        .from(bucket)
        .download(objectPath);
      if (error || !data) return null;
      return Buffer.from(await data.arrayBuffer());
    },
    async deleteObject(objectPath) {
      const admin = createSupabaseAdminClient();
      await admin.storage.from(bucket).remove([objectPath]);
    },
    async createSignedUploadUrl(objectPath) {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.storage
        .from(bucket)
        .createSignedUploadUrl(objectPath);
      if (error || !data?.signedUrl) {
        throw new AuthError(
          `Could not authorize private storage upload: ${error?.message || "missing signed URL"}`,
          502,
          "VAULT_STORAGE_ERROR"
        );
      }
      return {
        uploadUrl: data.signedUrl,
        method: "PUT",
      };
    },
    async createSignedReadUrl(
      objectPath,
      _documentId,
      _viewerUserId,
      ttlSeconds = VAULT_SIGNED_READ_TTL_SECONDS,
      download = false
    ) {
      const ttl = Math.max(15, Math.min(300, ttlSeconds));
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.storage
        .from(bucket)
        .createSignedUrl(objectPath, ttl, download ? { download: true } : undefined);
      if (error || !data?.signedUrl) {
        throw new AuthError(
          `Could not create short-lived signed URL: ${error?.message || "storage error"}`,
          502,
          "VAULT_STORAGE_ERROR"
        );
      }
      return {
        signedUrl: data.signedUrl,
        expiresAtUtc: new Date(Date.now() + ttl * 1000).toISOString(),
      };
    },
    async listObjects(prefix = "") {
      const admin = createSupabaseAdminClient();
      const collected: VaultStorageObjectInfo[] = [];
      const walk = async (folder: string) => {
        let offset = 0;
        while (true) {
          const { data, error } = await admin.storage
            .from(bucket)
            .list(folder, { limit: 100, offset });
          if (error || !data || data.length === 0) break;
          for (const item of data) {
            const fullPath = folder ? `${folder}/${item.name}` : item.name;
            if (!item.id) {
              await walk(fullPath);
            } else {
              const metaSize =
                typeof item.metadata?.size === "number" ? item.metadata.size : 0;
              const updatedAtMs = item.updated_at
                ? Date.parse(item.updated_at)
                : Date.now();
              collected.push({
                path: fullPath,
                sizeBytes: metaSize,
                updatedAtMs: Number.isNaN(updatedAtMs) ? Date.now() : updatedAtMs,
              });
            }
          }
          if (data.length < 100) break;
          offset += 100;
        }
      };
      await walk(prefix.replace(/^\/+|\/+$/g, ""));
      return collected;
    },
  };
}

const globalStorage = globalThis as unknown as {
  __shongiTestVaultAdapter?: VaultStorageAdapter | null;
};

export function setTestVaultStorageAdapter(
  adapter: VaultStorageAdapter | null
): void {
  globalStorage.__shongiTestVaultAdapter = adapter;
}

export function getVaultStorageAdapter(): VaultStorageAdapter {
  if (globalStorage.__shongiTestVaultAdapter) {
    return globalStorage.__shongiTestVaultAdapter;
  }
  const bucket = getHealthVaultBucket();
  if (isSupabaseStorageConfigured()) {
    return createSupabaseStorageAdapter(bucket);
  }
  return createLocalDiskAdapter(bucket);
}

// =============================================================================
// Safe 3-Stage Resumable Legacy Base64 -> Private Storage Migration & Cleanup
// =============================================================================

export interface VaultMigrationBatchResult {
  scanned: number;
  migrated: number;
  skipped: number;
  failed: { id: string; reason: string }[];
  dryRun: boolean;
}

/**
 * Stage 1 (Resumable): Copies legacy inline base64 `file_data_url` rows into
 * private object storage and stores `sha256_checksum` + `migrated_at_utc`.
 * NEVER deletes `file_data_url` — legacy inline data stays intact until Stage 2
 * cryptographic verification succeeds!
 */
export async function migrateLegacyVaultDocuments(options?: {
  batchSize?: number;
  dryRun?: boolean;
}): Promise<VaultMigrationBatchResult> {
  const batchSize = Math.max(1, Math.min(200, options?.batchSize ?? 25));
  const dryRun = Boolean(options?.dryRun);
  const adapter = getVaultStorageAdapter();

  const rows = await dbQueryAll<{
    id: string;
    guardian_id: string;
    mime_type: string;
    file_data_url: string;
    storage_object_path: string | null;
  }>(
    `SELECT id, guardian_id, mime_type, file_data_url, storage_object_path
     FROM health_vault_documents
     WHERE file_data_url <> ''
       AND (migrated_at_utc IS NULL OR storage_provider = 'inline_legacy' OR storage_object_path = '')
     ORDER BY created_at_utc ASC
     LIMIT ?`,
    [batchSize]
  );

  let migrated = 0;
  const skipped = 0;
  const failed: { id: string; reason: string }[] = [];

  for (const row of rows) {
    try {
      const { mimeType, buffer } = decodeBase64DataUrl(row.file_data_url);
      const validated = validateVaultBinary(buffer, mimeType);
      const objectPath =
        row.storage_object_path && row.storage_object_path.trim().length > 0
          ? row.storage_object_path.trim()
          : buildVaultObjectPath(row.guardian_id, validated.mimeType);

      if (!dryRun) {
        await adapter.uploadObject(objectPath, buffer, validated.mimeType);
        const nowIso = new Date().toISOString();
        await dbExecute(
          `UPDATE health_vault_documents
           SET storage_provider = ?,
               storage_bucket = ?,
               storage_object_path = ?,
               mime_type = ?,
               file_size_bytes = ?,
               sha256_checksum = ?,
               migrated_at_utc = ?,
               verified_at_utc = NULL,
               updated_at_utc = ?
           WHERE id = ?`,
          [
            adapter.provider,
            adapter.bucket,
            objectPath,
            validated.mimeType,
            validated.sizeBytes,
            validated.sha256,
            nowIso,
            nowIso,
            row.id,
          ]
        );
      }
      migrated += 1;
    } catch (err) {
      failed.push({
        id: row.id,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    scanned: rows.length,
    migrated,
    skipped,
    failed,
    dryRun,
  };
}

export interface VaultVerificationResult {
  scanned: number;
  verified: number;
  mismatches: { id: string; reason: string }[];
}

/**
 * Stage 2 (Integrity Gate): Reads back every migrated object from private
 * storage, recomputes SHA-256 and byte length, verifies 100% match against both
 * `sha256_checksum` and the still-preserved `file_data_url`, and stamps
 * `verified_at_utc` ONLY upon cryptographic match.
 */
export async function verifyMigratedVaultDocuments(options?: {
  batchSize?: number;
}): Promise<VaultVerificationResult> {
  const batchSize = Math.max(1, Math.min(200, options?.batchSize ?? 50));
  const adapter = getVaultStorageAdapter();

  const rows = await dbQueryAll<{
    id: string;
    storage_object_path: string;
    sha256_checksum: string;
    file_size_bytes: number;
    file_data_url: string;
  }>(
    `SELECT id, storage_object_path, sha256_checksum, file_size_bytes, file_data_url
     FROM health_vault_documents
     WHERE migrated_at_utc IS NOT NULL
       AND verified_at_utc IS NULL
       AND storage_object_path <> ''
     ORDER BY migrated_at_utc ASC
     LIMIT ?`,
    [batchSize]
  );

  let verified = 0;
  const mismatches: { id: string; reason: string }[] = [];

  for (const row of rows) {
    const stored = await adapter.downloadObject(row.storage_object_path);
    if (!stored) {
      mismatches.push({ id: row.id, reason: "Object missing from private storage." });
      continue;
    }
    const storedHash = crypto.createHash("sha256").update(stored).digest("hex");
    if (row.sha256_checksum && storedHash !== row.sha256_checksum) {
      mismatches.push({
        id: row.id,
        reason: `SHA-256 mismatch (expected ${row.sha256_checksum}, got ${storedHash}).`,
      });
      continue;
    }
    if (Number(row.file_size_bytes) > 0 && stored.length !== Number(row.file_size_bytes)) {
      mismatches.push({
        id: row.id,
        reason: `Byte size mismatch (expected ${row.file_size_bytes}, got ${stored.length}).`,
      });
      continue;
    }
    if (row.file_data_url) {
      const { buffer: legacyBuf } = decodeBase64DataUrl(row.file_data_url);
      if (!legacyBuf.equals(stored)) {
        mismatches.push({
          id: row.id,
          reason: "Stored object bytes do not match legacy inline attachment.",
        });
        continue;
      }
    }

    const nowIso = new Date().toISOString();
    await dbExecute(
      `UPDATE health_vault_documents
       SET verified_at_utc = ?, sha256_checksum = ?, updated_at_utc = ?
       WHERE id = ?`,
      [nowIso, storedHash, nowIso, row.id]
    );
    verified += 1;
  }

  return { scanned: rows.length, verified, mismatches };
}

/**
 * Stage 3 (Explicit Opt-In Purge): Clears `file_data_url` ONLY on rows that
 * have passed Stage 2 verification (`verified_at_utc IS NOT NULL`). Never
 * deletes unverified legacy attachments!
 */
export async function purgeVerifiedLegacyInlineData(options?: {
  batchSize?: number;
  dryRun?: boolean;
}): Promise<{ eligible: number; purged: number; dryRun: boolean }> {
  const batchSize = Math.max(1, Math.min(200, options?.batchSize ?? 50));
  const dryRun = Boolean(options?.dryRun);

  const rows = await dbQueryAll<{ id: string }>(
    `SELECT id FROM health_vault_documents
     WHERE file_data_url <> ''
       AND verified_at_utc IS NOT NULL
       AND storage_object_path <> ''
       AND storage_provider <> 'inline_legacy'
     LIMIT ?`,
    [batchSize]
  );

  if (dryRun || rows.length === 0) {
    return { eligible: rows.length, purged: 0, dryRun };
  }

  const nowIso = new Date().toISOString();
  let purged = 0;
  for (const row of rows) {
    const res = await dbExecute(
      `UPDATE health_vault_documents
       SET file_data_url = '', legacy_inline_cleared_at_utc = ?, updated_at_utc = ?
       WHERE id = ? AND verified_at_utc IS NOT NULL AND storage_object_path <> ''`,
      [nowIso, nowIso, row.id]
    );
    if (res.rowCount > 0) purged += 1;
  }
  return { eligible: rows.length, purged, dryRun };
}

export interface VaultReconciliationResult {
  expiredIntentsMarked: number;
  totalStorageObjects: number;
  referencedObjects: number;
  orphansDetected: string[];
  orphansDeleted: string[];
  dryRun: boolean;
}

/**
 * Storage Cleanup & Reconciliation: expires stale upload intents and detects
 * (or removes when dryRun=false) orphaned objects in private storage not
 * referenced by any document or active upload intent.
 */
export async function reconcileVaultStorageOrphans(options?: {
  graceWindowMinutes?: number;
  dryRun?: boolean;
  now?: Date;
}): Promise<VaultReconciliationResult> {
  const graceMs = Math.max(0, options?.graceWindowMinutes ?? 60) * 60_000;
  const dryRun = options?.dryRun ?? true;
  const now = options?.now ?? new Date();
  const nowIso = now.toISOString();
  const adapter = getVaultStorageAdapter();

  let expiredIntentsMarked = 0;
  if (!dryRun) {
    const exp = await dbExecute(
      `UPDATE health_vault_upload_intents
       SET status = 'expired'
       WHERE status IN ('pending', 'uploaded') AND expires_at_utc <= ?`,
      [nowIso]
    );
    expiredIntentsMarked = exp.rowCount;
  }

  const [docRows, activeIntentRows, objects] = await Promise.all([
    dbQueryAll<{ storage_object_path: string }>(
      "SELECT storage_object_path FROM health_vault_documents WHERE storage_object_path <> ''"
    ),
    dbQueryAll<{ storage_object_path: string }>(
      "SELECT storage_object_path FROM health_vault_upload_intents WHERE status IN ('pending', 'uploaded') AND expires_at_utc > ?",
      [nowIso]
    ),
    adapter.listObjects(),
  ]);

  const referenced = new Set<string>([
    ...docRows.map((r) => r.storage_object_path),
    ...activeIntentRows.map((r) => r.storage_object_path),
  ]);

  const orphansDetected: string[] = [];
  const orphansDeleted: string[] = [];

  for (const obj of objects) {
    if (referenced.has(obj.path)) continue;
    const ageMs = now.getTime() - obj.updatedAtMs;
    if (ageMs < graceMs) continue;
    orphansDetected.push(obj.path);
    if (!dryRun) {
      await adapter.deleteObject(obj.path);
      await dbExecute(
        "UPDATE health_vault_upload_intents SET status = 'cleaned' WHERE storage_object_path = ?",
        [obj.path]
      );
      orphansDeleted.push(obj.path);
    }
  }

  return {
    expiredIntentsMarked,
    totalStorageObjects: objects.length,
    referencedObjects: referenced.size,
    orphansDetected,
    orphansDeleted,
    dryRun,
  };
}

/**
 * Helper to fetch summary migration status for operator verification.
 */
export async function getVaultMigrationStatus(): Promise<{
  totalDocuments: number;
  inlineLegacyRemaining: number;
  migratedUnverified: number;
  verifiedWithLegacyStillRetained: number;
  fullyMigratedAndPurged: number;
}> {
  const row = await dbQueryOne<{
    total_docs: number;
    legacy_remaining: number;
    migrated_unverified: number;
    verified_retained: number;
    fully_purged: number;
  }>(
    `SELECT
       COUNT(*) AS total_docs,
       SUM(CASE WHEN file_data_url <> '' AND (migrated_at_utc IS NULL OR storage_provider = 'inline_legacy') THEN 1 ELSE 0 END) AS legacy_remaining,
       SUM(CASE WHEN migrated_at_utc IS NOT NULL AND verified_at_utc IS NULL THEN 1 ELSE 0 END) AS migrated_unverified,
       SUM(CASE WHEN verified_at_utc IS NOT NULL AND file_data_url <> '' THEN 1 ELSE 0 END) AS verified_retained,
       SUM(CASE WHEN storage_provider <> 'inline_legacy' AND storage_object_path <> '' AND file_data_url = '' THEN 1 ELSE 0 END) AS fully_purged
     FROM health_vault_documents`
  );
  return {
    totalDocuments: Number(row?.total_docs ?? 0),
    inlineLegacyRemaining: Number(row?.legacy_remaining ?? 0),
    migratedUnverified: Number(row?.migrated_unverified ?? 0),
    verifiedWithLegacyStillRetained: Number(row?.verified_retained ?? 0),
    fullyMigratedAndPurged: Number(row?.fully_purged ?? 0),
  };
}
