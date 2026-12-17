import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";

const DB_NAME = "shongi_offline_v1.db";
const ENC_KEY_STORAGE = "shongi_cache_key_v1";

/**
 * Only low-risk, explicitly idempotent daily actions are allowed into the
 * offline queue. Emergency SOS, financial expenses, consent/sharing changes,
 * Health Vault uploads, and account deletion are NEVER silently queued.
 */
export type AllowedOfflineActionKind =
  | "dose_action"
  | "meal_log"
  | "sugar_reading"
  | "check_in"
  | "mood_log"
  | "thinking_of_you";

export interface OfflineQueueItem {
  id: string;
  accountId: string;
  kind: AllowedOfflineActionKind;
  endpoint: string;
  method: "POST";
  body: Record<string, unknown>;
  idempotencyKey: string;
  createdAtUtc: string;
  attempts: number;
  lastError: string;
}

const ALLOWED_KINDS = new Set<string>([
  "dose_action",
  "meal_log",
  "sugar_reading",
  "check_in",
  "mood_log",
  "thinking_of_you",
]);

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let cachedKeyHex: string | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS encrypted_cache (
          account_id TEXT NOT NULL,
          cache_key TEXT NOT NULL,
          payload TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (account_id, cache_key)
        );
        CREATE TABLE IF NOT EXISTS offline_queue (
          id TEXT PRIMARY KEY NOT NULL,
          account_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT NOT NULL DEFAULT ''
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

async function getEncryptionKeyHex(): Promise<string> {
  if (cachedKeyHex) return cachedKeyHex;
  let existing = await SecureStore.getItemAsync(ENC_KEY_STORAGE).catch(
    () => null
  );
  if (!existing || existing.length < 32) {
    const bytes = await Crypto.getRandomBytesAsync(32);
    existing = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    await SecureStore.setItemAsync(ENC_KEY_STORAGE, existing).catch(
      () => undefined
    );
  }
  cachedKeyHex = existing;
  return existing;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += chars[(triplet >> 18) & 63];
    out += chars[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(triplet >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? chars[triplet & 63] : "=";
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, "");
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = chars.indexOf(clean[i]);
    const c1 = chars.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === "=" ? -1 : chars.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === "=" ? -1 : chars.indexOf(clean[i + 3]);
    out.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out.push(((c2 & 3) << 6) | c3);
  }
  return new Uint8Array(out);
}

function utf8ToBytes(str: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) out[i] = encoded.charCodeAt(i);
  return out;
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder().decode(bytes);
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return decodeURIComponent(escape(bin));
}

async function deriveStreamMask(
  keyHex: string,
  salt: string,
  length: number
): Promise<Uint8Array> {
  const out = new Uint8Array(length);
  let offset = 0;
  let counter = 0;
  while (offset < length) {
    const digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${keyHex}:${salt}:${counter}`
    );
    for (let i = 0; i + 1 < digest.length && offset < length; i += 2) {
      out[offset++] = parseInt(digest.slice(i, i + 2), 16) || 0;
    }
    counter += 1;
  }
  return out;
}

async function sealJson(accountId: string, value: unknown): Promise<string> {
  const keyHex = await getEncryptionKeyHex();
  const salt = Crypto.randomUUID();
  const plainBytes = utf8ToBytes(JSON.stringify(value));
  const mask = await deriveStreamMask(keyHex, `${accountId}:${salt}`, plainBytes.length);
  const cipher = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i++) {
    cipher[i] = plainBytes[i] ^ mask[i];
  }
  const cipherB64 = bytesToBase64(cipher);
  const mac = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${keyHex}:mac:${accountId}:${salt}:${cipherB64}`
  );
  return JSON.stringify({ v: 1, s: salt, c: cipherB64, m: mac });
}

async function openJson<T>(accountId: string, sealed: string): Promise<T | null> {
  try {
    const parsed = JSON.parse(sealed) as {
      v?: number;
      s?: string;
      c?: string;
      m?: string;
    };
    if (parsed.v !== 1 || !parsed.s || !parsed.c || !parsed.m) return null;
    const keyHex = await getEncryptionKeyHex();
    const expectedMac = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${keyHex}:mac:${accountId}:${parsed.s}:${parsed.c}`
    );
    if (expectedMac !== parsed.m) return null;
    const cipher = base64ToBytes(parsed.c);
    const mask = await deriveStreamMask(
      keyHex,
      `${accountId}:${parsed.s}`,
      cipher.length
    );
    const plain = new Uint8Array(cipher.length);
    for (let i = 0; i < cipher.length; i++) {
      plain[i] = cipher[i] ^ mask[i];
    }
    return JSON.parse(bytesToUtf8(plain)) as T;
  } catch {
    return null;
  }
}

export async function writeAccountCache<T>(
  accountId: string,
  cacheKey: string,
  data: T
): Promise<void> {
  if (!accountId) return;
  const db = await getDb();
  const sealed = await sealJson(accountId, data);
  await db.runAsync(
    `INSERT OR REPLACE INTO encrypted_cache (account_id, cache_key, payload, updated_at)
     VALUES (?, ?, ?, ?)`,
    [accountId, cacheKey, sealed, new Date().toISOString()]
  );
}

export async function readAccountCache<T>(
  accountId: string,
  cacheKey: string
): Promise<{ data: T; updatedAt: string } | null> {
  if (!accountId) return null;
  const db = await getDb();
  const row = await db.getFirstAsync<{
    payload: string;
    updated_at: string;
  }>(
    `SELECT payload, updated_at FROM encrypted_cache
     WHERE account_id = ? AND cache_key = ?`,
    [accountId, cacheKey]
  );
  if (!row) return null;
  const data = await openJson<T>(accountId, row.payload);
  if (!data) return null;
  return { data, updatedAt: row.updated_at };
}

export async function enqueueOfflineAction(input: {
  accountId: string;
  kind: AllowedOfflineActionKind;
  endpoint: string;
  body: Record<string, unknown>;
  idempotencyKey?: string;
}): Promise<OfflineQueueItem> {
  if (!ALLOWED_KINDS.has(input.kind)) {
    throw new Error(
      `Action kind "${input.kind}" is not permitted in the offline queue.`
    );
  }
  const db = await getDb();
  const idempotencyKey = input.idempotencyKey || Crypto.randomUUID();
  const item: OfflineQueueItem = {
    id: idempotencyKey,
    accountId: input.accountId,
    kind: input.kind,
    endpoint: input.endpoint,
    method: "POST",
    body: { ...input.body, idempotencyKey },
    idempotencyKey,
    createdAtUtc: new Date().toISOString(),
    attempts: 0,
    lastError: "",
  };
  const sealed = await sealJson(input.accountId, item);
  await db.runAsync(
    `INSERT OR REPLACE INTO offline_queue (id, account_id, kind, payload, created_at, attempts, last_error)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.accountId,
      item.kind,
      sealed,
      item.createdAtUtc,
      item.attempts,
      item.lastError,
    ]
  );
  return item;
}

export async function listOfflineQueue(
  accountId: string
): Promise<OfflineQueueItem[]> {
  if (!accountId) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{
    payload: string;
    attempts: number;
    last_error: string;
  }>(
    `SELECT payload, attempts, last_error FROM offline_queue
     WHERE account_id = ?
     ORDER BY created_at ASC`,
    [accountId]
  );
  const out: OfflineQueueItem[] = [];
  for (const row of rows) {
    const item = await openJson<OfflineQueueItem>(accountId, row.payload);
    if (item) {
      out.push({
        ...item,
        attempts: row.attempts,
        lastError: row.last_error,
      });
    }
  }
  return out;
}

export async function removeOfflineQueueItem(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM offline_queue WHERE id = ?`, [id]);
}

export async function recordOfflineQueueAttempt(
  id: string,
  attempts: number,
  lastError: string
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE offline_queue SET attempts = ?, last_error = ? WHERE id = ?`,
    [attempts, lastError.slice(0, 240), id]
  );
}

export function getPrivateAccountFileDir(accountId: string): string {
  const base = FileSystem.cacheDirectory || FileSystem.documentDirectory || "";
  return `${base}shongi-private/${accountId.replace(/[^a-zA-Z0-9_-]/g, "_")}/`;
}

/**
 * Completely clears an account's encrypted cache, queued mutations, and
 * any downloaded Health Vault / Doctor-Visit PDF files on sign-out or switch.
 */
export async function wipeAccountLocalState(accountId: string): Promise<void> {
  if (!accountId) return;
  try {
    const db = await getDb();
    await db.runAsync(`DELETE FROM encrypted_cache WHERE account_id = ?`, [
      accountId,
    ]);
    await db.runAsync(`DELETE FROM offline_queue WHERE account_id = ?`, [
      accountId,
    ]);
  } catch {
    // ignore sqlite cleanup errors on tear-down
  }
  try {
    const dir = getPrivateAccountFileDir(accountId);
    await FileSystem.deleteAsync(dir, { idempotent: true });
  } catch {
    // ignore file cleanup errors
  }
}

export async function wipeAllLocalState(): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(`DELETE FROM encrypted_cache`);
    await db.runAsync(`DELETE FROM offline_queue`);
  } catch {
    // ignore
  }
  try {
    const base = FileSystem.cacheDirectory || FileSystem.documentDirectory || "";
    if (base) {
      await FileSystem.deleteAsync(`${base}shongi-private/`, {
        idempotent: true,
      });
    }
  } catch {
    // ignore
  }
}
