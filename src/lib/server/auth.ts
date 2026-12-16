import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { AppLanguage, AuthProfile, UserRole } from "@/lib/domain/types";
import { isSupabaseServerConfigured, createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeTimezone } from "@/lib/timezone";
import { getDb, plainRow, runTransaction } from "./sqlite-db";

export const SESSION_COOKIE_NAME = "shongi_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class AuthError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 401, code = "AUTH_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function hashSecret(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("hex");
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export function generateInviteCode(): string {
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (i === 3) out += "-";
  }
  return out;
}

export function normalizeInviteCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function generateVerificationDigits(): string {
  const num = crypto.randomInt(100000, 999999);
  return String(num);
}

interface ProfileRow extends Record<string, unknown> {
  id: string;
  role: UserRole;
  relationship_label: string;
  display_name: string;
  full_name: string;
  email: string;
  verified_email_at: string | null;
  phone: string;
  verified_phone_at: string | null;
  language: AppLanguage;
  timezone: string;
  onboarding_completed: number | boolean;
  avatar_color: string;
  created_at: string;
}

export function mapProfileRow(row: ProfileRow): AuthProfile {
  return {
    id: row.id,
    role: row.role,
    relationshipLabel: row.relationship_label ?? "",
    displayName: row.display_name,
    fullName: row.full_name,
    email: row.email,
    emailVerified: Boolean(row.verified_email_at),
    phone: row.phone ?? "",
    phoneVerified: Boolean(row.verified_phone_at),
    language: row.language === "bn" ? "bn" : "en",
    timezone: normalizeTimezone(row.timezone),
    onboardingCompleted: Boolean(row.onboarding_completed),
    avatarColor: row.avatar_color || "#FCECE0",
    createdAt: row.created_at,
  };
}

export function checkRateLimit(
  rateKey: string,
  maxHits: number,
  windowSeconds: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  return runTransaction((db) => {
    const row = plainRow<{
      rate_key: string;
      hits: number;
      window_start_utc: string;
    }>(db.prepare("SELECT * FROM rate_limits WHERE rate_key = ?").get(rateKey));

    if (!row) {
      db.prepare(
        "INSERT INTO rate_limits (rate_key, hits, window_start_utc) VALUES (?, 1, ?)"
      ).run(rateKey, new Date(now).toISOString());
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const startMs = Date.parse(row.window_start_utc);
    if (Number.isNaN(startMs) || now - startMs >= windowMs) {
      db.prepare(
        "UPDATE rate_limits SET hits = 1, window_start_utc = ? WHERE rate_key = ?"
      ).run(new Date(now).toISOString(), rateKey);
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (row.hits >= maxHits) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((startMs + windowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSeconds };
    }

    db.prepare(
      "UPDATE rate_limits SET hits = hits + 1 WHERE rate_key = ?"
    ).run(rateKey);
    return { allowed: true, retryAfterSeconds: 0 };
  });
}

function createSessionInDb(userId: string): { rawToken: string; expiresAt: string } {
  const db = getDb();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashSecret(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(tokenHash, userId, expiresAt, now.toISOString());

  return { rawToken, expiresAt };
}

export async function setSessionCookie(rawToken: string, expiresAt: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"),
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

const AVATAR_TONES = ["#FCECE0", "#DCEFE3", "#E4ECE8", "#F3E5D8", "#E3ECF2"];

export function createAccountLocal(input: {
  email: string;
  password: string;
  role: UserRole;
  fullName: string;
  displayName?: string;
  relationshipLabel?: string;
  language?: AppLanguage;
  timezone?: string;
  phone?: string;
}): {
  profile: AuthProfile;
  rawSessionToken: string;
  sessionExpiresAt: string;
  verificationCode: string;
} {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const displayName = (input.displayName?.trim() || fullName.split(/\s+/)[0] || "Friend").trim();
  const nowIso = new Date().toISOString();
  const userId = crypto.randomUUID();
  const verificationCode = generateVerificationDigits();

  const profile = runTransaction((db) => {
    const existing = db
      .prepare("SELECT id FROM profiles WHERE lower(email) = ?")
      .get(email);
    if (existing) {
      throw new AuthError(
        "An account with this email already exists. Please sign in.",
        409,
        "EMAIL_EXISTS"
      );
    }

    const avatarColor = AVATAR_TONES[crypto.randomInt(0, AVATAR_TONES.length)];
    const tz = normalizeTimezone(input.timezone);
    const lang: AppLanguage = input.language === "bn" ? "bn" : "en";
    const passwordHash = hashPassword(input.password);

    db.prepare(
      `INSERT INTO profiles (
        id, role, relationship_label, display_name, full_name, email, password_hash,
        verified_email_at, phone, verified_phone_at, language, timezone,
        onboarding_completed, avatar_color, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, 0, ?, ?, ?)`
    ).run(
      userId,
      input.role,
      (input.relationshipLabel ?? "").trim(),
      displayName,
      fullName,
      email,
      passwordHash,
      (input.phone ?? "").trim(),
      lang,
      tz,
      avatarColor,
      nowIso,
      nowIso
    );

    if (input.role === "guardian") {
      db.prepare(
        `INSERT INTO medical_safety_profiles (guardian_id, blood_group, allergies, conditions, home_address, updated_at_utc)
         VALUES (?, '', '[]', '[]', '', ?)`
      ).run(userId, nowIso);
    }

    const codeExpiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, created_at)
       VALUES (?, ?, 'email_verify', ?, ?, ?)`
    ).run(crypto.randomUUID(), userId, hashSecret(verificationCode), codeExpiry, nowIso);

    const inserted = plainRow<ProfileRow>(
      db.prepare("SELECT * FROM profiles WHERE id = ?").get(userId)
    );
    if (!inserted) throw new Error("Failed to load created profile");
    return mapProfileRow(inserted);
  });

  const { rawToken, expiresAt } = createSessionInDb(profile.id);
  return {
    profile,
    rawSessionToken: rawToken,
    sessionExpiresAt: expiresAt,
    verificationCode,
  };
}

export function loginLocal(emailInput: string, password: string): {
  profile: AuthProfile;
  rawSessionToken: string;
  sessionExpiresAt: string;
} {
  const email = emailInput.trim().toLowerCase();
  const rl = checkRateLimit(`login:${email}`, 15, 300);
  if (!rl.allowed) {
    throw new AuthError(
      `Too many sign-in attempts. Please wait ${rl.retryAfterSeconds}s.`,
      429,
      "RATE_LIMITED"
    );
  }

  const db = getDb();
  const row = plainRow<ProfileRow & { password_hash: string }>(
    db.prepare("SELECT * FROM profiles WHERE lower(email) = ?").get(email)
  );
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new AuthError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
  }

  const { rawToken, expiresAt } = createSessionInDb(row.id);
  return {
    profile: mapProfileRow(row),
    rawSessionToken: rawToken,
    sessionExpiresAt: expiresAt,
  };
}

export function verifyEmailCodeLocal(userId: string, code: string): AuthProfile {
  const cleanCode = code.trim();
  const rl = checkRateLimit(`verify:${userId}`, 10, 300);
  if (!rl.allowed) {
    throw new AuthError("Too many verification attempts.", 429, "RATE_LIMITED");
  }

  return runTransaction((db) => {
    const tokenRow = plainRow<{
      id: string;
      token_hash: string;
      expires_at: string;
      used_at: string | null;
    }>(
      db
        .prepare(
          `SELECT * FROM auth_tokens
           WHERE user_id = ? AND purpose = 'email_verify' AND used_at IS NULL
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(userId)
    );

    if (!tokenRow) {
      throw new AuthError("No active verification code found.", 400, "NO_CODE");
    }
    if (Date.parse(tokenRow.expires_at) <= Date.now()) {
      throw new AuthError("Verification code has expired.", 400, "CODE_EXPIRED");
    }
    if (tokenRow.token_hash !== hashSecret(cleanCode)) {
      throw new AuthError("Verification code does not match.", 400, "INVALID_CODE");
    }

    const nowIso = new Date().toISOString();
    db.prepare("UPDATE auth_tokens SET used_at = ? WHERE id = ?").run(
      nowIso,
      tokenRow.id
    );
    db.prepare(
      "UPDATE profiles SET verified_email_at = ?, updated_at = ? WHERE id = ?"
    ).run(nowIso, nowIso, userId);

    const updated = plainRow<ProfileRow>(
      db.prepare("SELECT * FROM profiles WHERE id = ?").get(userId)
    );
    if (!updated) throw new AuthError("Profile not found", 404);
    return mapProfileRow(updated);
  });
}

export function issueFreshVerificationCodeLocal(userId: string): string {
  const code = generateVerificationDigits();
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const db = getDb();
  db.prepare(
    `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, created_at)
     VALUES (?, ?, 'email_verify', ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, hashSecret(code), expiresAt, nowIso);
  return code;
}

export function requestPasswordResetLocal(emailInput: string): { resetToken: string | null } {
  const email = emailInput.trim().toLowerCase();
  const db = getDb();
  const user = plainRow<{ id: string }>(
    db.prepare("SELECT id FROM profiles WHERE lower(email) = ?").get(email)
  );
  if (!user) return { resetToken: null };

  const rawToken = generateOpaqueToken(16);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, created_at)
     VALUES (?, ?, 'password_reset', ?, ?, ?)`
  ).run(crypto.randomUUID(), user.id, hashSecret(rawToken), expiresAt, nowIso);

  return { resetToken: rawToken };
}

export function consumePasswordResetLocal(rawToken: string, newPassword: string): void {
  const tokenHash = hashSecret(rawToken.trim());
  runTransaction((db) => {
    const row = plainRow<{
      id: string;
      user_id: string;
      expires_at: string;
      used_at: string | null;
    }>(
      db
        .prepare(
          `SELECT * FROM auth_tokens
           WHERE purpose = 'password_reset' AND token_hash = ? AND used_at IS NULL
           LIMIT 1`
        )
        .get(tokenHash)
    );

    if (!row || Date.parse(row.expires_at) <= Date.now()) {
      throw new AuthError("Reset link is invalid or expired.", 400, "INVALID_RESET");
    }

    const nowIso = new Date().toISOString();
    const nextHash = hashPassword(newPassword);
    db.prepare(
      "UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?"
    ).run(nextHash, nowIso, row.user_id);
    db.prepare("UPDATE auth_tokens SET used_at = ? WHERE id = ?").run(nowIso, row.id);
    // Invalidate existing sessions on password reset
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
  });
}

export function updateProfileLocal(
  userId: string,
  patch: {
    displayName?: string;
    fullName?: string;
    relationshipLabel?: string;
    language?: AppLanguage;
    timezone?: string;
    phone?: string;
    onboardingCompleted?: boolean;
  }
): AuthProfile {
  const db = getDb();
  const existing = plainRow<ProfileRow>(
    db.prepare("SELECT * FROM profiles WHERE id = ?").get(userId)
  );
  if (!existing) throw new AuthError("Profile not found", 404);

  const nowIso = new Date().toISOString();
  const nextFullName = patch.fullName?.trim() || existing.full_name;
  const nextDisplayName = patch.displayName?.trim() || existing.display_name;
  const nextRel =
    patch.relationshipLabel !== undefined
      ? patch.relationshipLabel.trim()
      : existing.relationship_label;
  const nextLang: AppLanguage =
    patch.language === "bn" || patch.language === "en"
      ? patch.language
      : existing.language;
  const nextTz =
    patch.timezone !== undefined
      ? normalizeTimezone(patch.timezone)
      : existing.timezone;
  const nextPhone =
    patch.phone !== undefined ? patch.phone.trim() : existing.phone;
  const nextPhoneVerifiedAt =
    patch.phone !== undefined && nextPhone && nextPhone !== existing.phone
      ? nowIso
      : existing.verified_phone_at;
  const nextOnboarding =
    patch.onboardingCompleted !== undefined
      ? patch.onboardingCompleted
        ? 1
        : 0
      : existing.onboarding_completed
        ? 1
        : 0;

  db.prepare(
    `UPDATE profiles
     SET display_name = ?, full_name = ?, relationship_label = ?,
         language = ?, timezone = ?, phone = ?, verified_phone_at = ?,
         onboarding_completed = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextDisplayName,
    nextFullName,
    nextRel,
    nextLang,
    nextTz,
    nextPhone,
    nextPhoneVerifiedAt,
    nextOnboarding,
    nowIso,
    userId
  );

  const updated = plainRow<ProfileRow>(
    db.prepare("SELECT * FROM profiles WHERE id = ?").get(userId)
  );
  return mapProfileRow(updated!);
}

export function getProfileByIdLocal(userId: string): AuthProfile | null {
  const db = getDb();
  const row = plainRow<ProfileRow>(
    db.prepare("SELECT * FROM profiles WHERE id = ?").get(userId)
  );
  return row ? mapProfileRow(row) : null;
}

export async function getSessionFromToken(
  rawToken: string | undefined | null
): Promise<AuthProfile | null> {
  if (!rawToken) return null;
  const tokenHash = hashSecret(rawToken);
  const db = getDb();
  const row = plainRow<ProfileRow & { expires_at: string }>(
    db
      .prepare(
        `SELECT p.*, s.expires_at
         FROM sessions s
         JOIN profiles p ON p.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash)
  );
  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }
  return mapProfileRow(row);
}

export async function getServerSession(): Promise<AuthProfile | null> {
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;

      // Always read authoritative role & profile from public.profiles, never user_metadata
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      if (!profile) return null;
      return mapProfileRow(profile as ProfileRow);
    } catch {
      return null;
    }
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(rawToken);
}

export async function requireServerSession(): Promise<AuthProfile> {
  const session = await getServerSession();
  if (!session) {
    throw new AuthError("Authentication required.", 401, "UNAUTHORIZED");
  }
  return session;
}

export async function logoutCurrentSession(): Promise<void> {
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
  }
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    const db = getDb();
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(
      hashSecret(rawToken)
    );
  }
  await clearSessionCookie();
}
