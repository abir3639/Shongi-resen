import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import type { AppLanguage, AuthProfile, UserRole } from "@/lib/domain/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase/env";
import {
  createSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import { normalizeTimezone } from "@/lib/timezone";
import {
  dbExecute,
  dbQueryOne,
  dbTransaction,
  isUsingPostgres,
} from "./db";

export interface MobileSessionPayload {
  provider: "local" | "supabase";
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string;
}

function createStatelessSupabaseAnonClient() {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey) {
    throw new AuthError("Supabase authentication is not configured.", 503);
  }
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function isMobileClientRequest(request: Request): boolean {
  return request.headers.get("x-shongi-client")?.trim().toLowerCase() === "mobile";
}

export async function readAuthorizationHeader(): Promise<{
  present: boolean;
  token: string | null;
}> {
  try {
    const hdrs = await headers();
    const raw = hdrs.get("authorization");
    if (raw === null) return { present: false, token: null };
    const match = raw.trim().match(/^Bearer\s+([A-Za-z0-9._~+/=-]{16,4096})$/i);
    if (!match) return { present: true, token: null };
    return { present: true, token: match[1] };
  } catch {
    // Called outside a Next.js request context (e.g. direct Vitest service tests)
    return { present: false, token: null };
  }
}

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

export async function checkRateLimit(
  rateKey: string,
  maxHits: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;

  return dbTransaction(async (tx) => {
    const row = await tx.queryOne<{
      rate_key: string;
      hits: number;
      window_start_utc: string;
    }>("SELECT * FROM rate_limits WHERE rate_key = ?", [rateKey]);

    if (!row) {
      await tx.execute(
        "INSERT INTO rate_limits (rate_key, hits, window_start_utc) VALUES (?, 1, ?)",
        [rateKey, new Date(now).toISOString()]
      );
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const startMs = Date.parse(row.window_start_utc);
    if (Number.isNaN(startMs) || now - startMs >= windowMs) {
      await tx.execute(
        "UPDATE rate_limits SET hits = 1, window_start_utc = ? WHERE rate_key = ?",
        [new Date(now).toISOString(), rateKey]
      );
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (row.hits >= maxHits) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((startMs + windowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSeconds };
    }

    await tx.execute(
      "UPDATE rate_limits SET hits = hits + 1 WHERE rate_key = ?",
      [rateKey]
    );
    return { allowed: true, retryAfterSeconds: 0 };
  });
}

async function createSessionInDb(
  userId: string
): Promise<{ rawToken: string; expiresAt: string }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashSecret(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  await dbExecute(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    [tokenHash, userId, expiresAt, now.toISOString()]
  );

  return { rawToken, expiresAt };
}

export async function setSessionCookie(rawToken: string, expiresAt: string) {
  if (!rawToken) return;
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure:
      process.env.NODE_ENV === "production" &&
      Boolean(
        process.env.VERCEL ||
          process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://")
      ),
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

export async function createAccountLocal(
  input: {
    email: string;
    password: string;
    role: UserRole;
    fullName: string;
    displayName?: string;
    relationshipLabel?: string;
    language?: AppLanguage;
    timezone?: string;
    phone?: string;
  },
  options?: { issueMobileSession?: boolean }
): Promise<{
  profile: AuthProfile;
  rawSessionToken: string;
  sessionExpiresAt: string;
  verificationCode: string;
  managedBySupabase?: boolean;
  mobileSession?: MobileSessionPayload;
}> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const displayName = (
    input.displayName?.trim() ||
    fullName.split(/\s+/)[0] ||
    "Friend"
  ).trim();
  const nowIso = new Date().toISOString();
  const avatarColor = AVATAR_TONES[crypto.randomInt(0, AVATAR_TONES.length)];
  const tz = normalizeTimezone(input.timezone);
  const lang: AppLanguage = input.language === "bn" ? "bn" : "en";

  // 1. Hosted Supabase Auth + Supabase Postgres path
  if (isSupabaseServerConfigured()) {
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM profiles WHERE lower(email) = ?",
      [email]
    );
    if (existing) {
      throw new AuthError(
        "An account with this email already exists. Please sign in.",
        409,
        "EMAIL_EXISTS"
      );
    }

    const admin = createSupabaseAdminClient();
    const { data: createdAuth, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        app_metadata: { role: input.role },
      });

    if (createErr || !createdAuth.user) {
      const msg = (createErr?.message || "").toLowerCase();
      if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
        throw new AuthError(
          "An account with this email already exists. Please sign in.",
          409,
          "EMAIL_EXISTS"
        );
      }
      throw new AuthError(
        createErr?.message || "Could not create account.",
        400,
        "SIGNUP_FAILED"
      );
    }

    const userId = createdAuth.user.id;
    let profile: AuthProfile;
    try {
      profile = await dbTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO profiles (
            id, role, relationship_label, display_name, full_name, email,
            verified_email_at, phone, verified_phone_at, language, timezone,
            onboarding_completed, avatar_color, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, FALSE, ?, ?, ?)`,
          [
            userId,
            input.role,
            (input.relationshipLabel ?? "").trim(),
            displayName,
            fullName,
            email,
            nowIso,
            (input.phone ?? "").trim(),
            lang,
            tz,
            avatarColor,
            nowIso,
            nowIso,
          ]
        );

        if (input.role === "guardian") {
          await tx.execute(
            `INSERT INTO medical_safety_profiles (guardian_id, blood_group, allergies, conditions, home_address, updated_at_utc)
             VALUES (?, '', '[]', '[]', '', ?)`,
            [userId, nowIso]
          );
        }

        const inserted = await tx.queryOne<ProfileRow>(
          "SELECT * FROM profiles WHERE id = ?",
          [userId]
        );
        if (!inserted) throw new Error("Failed to load created profile");
        return mapProfileRow(inserted);
      });
    } catch (dbErr) {
      // Clean up auth.users entry so failed profile creation never leaves orphans
      await admin.auth.admin.deleteUser(userId).catch(() => undefined);
      throw dbErr;
    }

    if (options?.issueMobileSession) {
      const stateless = createStatelessSupabaseAnonClient();
      const { data: signInData, error: signInErr } =
        await stateless.auth.signInWithPassword({
          email,
          password: input.password,
        });
      if (signInErr || !signInData.session) {
        throw new AuthError(
          signInErr?.message || "Account created, please sign in.",
          500,
          "SESSION_INIT_FAILED"
        );
      }
      const expIso = signInData.session.expires_at
        ? new Date(signInData.session.expires_at * 1000).toISOString()
        : new Date(Date.now() + 3600 * 1000).toISOString();
      return {
        profile,
        rawSessionToken: "",
        sessionExpiresAt: expIso,
        verificationCode: "",
        managedBySupabase: true,
        mobileSession: {
          provider: "supabase",
          accessToken: signInData.session.access_token,
          refreshToken: signInData.session.refresh_token,
          expiresAt: expIso,
        },
      };
    }

    // Establish real @supabase/ssr session cookies immediately for web
    const supabase = await createSupabaseServerClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password: input.password,
    });
    if (signInErr) {
      throw new AuthError(
        signInErr.message || "Account created, please sign in.",
        500,
        "SESSION_INIT_FAILED"
      );
    }

    return {
      profile,
      rawSessionToken: "",
      sessionExpiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      verificationCode: "",
      managedBySupabase: true,
    };
  }

  // 2. Local SQLite (or PGlite direct Postgres test) path
  const userId = crypto.randomUUID();
  const verificationCode = generateVerificationDigits();

  const profile = await dbTransaction(async (tx) => {
    const existing = await tx.queryOne<{ id: string }>(
      "SELECT id FROM profiles WHERE lower(email) = ?",
      [email]
    );
    if (existing) {
      throw new AuthError(
        "An account with this email already exists. Please sign in.",
        409,
        "EMAIL_EXISTS"
      );
    }

    if (tx.dialect === "postgres") {
      await tx.execute(
        `INSERT INTO profiles (
          id, role, relationship_label, display_name, full_name, email,
          verified_email_at, phone, verified_phone_at, language, timezone,
          onboarding_completed, avatar_color, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, FALSE, ?, ?, ?)`,
        [
          userId,
          input.role,
          (input.relationshipLabel ?? "").trim(),
          displayName,
          fullName,
          email,
          nowIso,
          (input.phone ?? "").trim(),
          lang,
          tz,
          avatarColor,
          nowIso,
          nowIso,
        ]
      );
    } else {
      const passwordHash = hashPassword(input.password);
      await tx.execute(
        `INSERT INTO profiles (
          id, role, relationship_label, display_name, full_name, email, password_hash,
          verified_email_at, phone, verified_phone_at, language, timezone,
          onboarding_completed, avatar_color, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, FALSE, ?, ?, ?)`,
        [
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
          nowIso,
        ]
      );
    }

    if (input.role === "guardian") {
      await tx.execute(
        `INSERT INTO medical_safety_profiles (guardian_id, blood_group, allergies, conditions, home_address, updated_at_utc)
         VALUES (?, '', '[]', '[]', '', ?)`,
        [userId, nowIso]
      );
    }

    if (tx.dialect === "sqlite") {
      const codeExpiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await tx.execute(
        `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, created_at)
         VALUES (?, ?, 'email_verify', ?, ?, ?)`,
        [
          crypto.randomUUID(),
          userId,
          hashSecret(verificationCode),
          codeExpiry,
          nowIso,
        ]
      );
    }

    const inserted = await tx.queryOne<ProfileRow>(
      "SELECT * FROM profiles WHERE id = ?",
      [userId]
    );
    if (!inserted) throw new Error("Failed to load created profile");
    return mapProfileRow(inserted);
  });

  if (isUsingPostgres()) {
    return {
      profile,
      rawSessionToken: "",
      sessionExpiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      verificationCode: "",
      managedBySupabase: true,
    };
  }

  const { rawToken, expiresAt } = await createSessionInDb(profile.id);
  return {
    profile,
    rawSessionToken: rawToken,
    sessionExpiresAt: expiresAt,
    verificationCode,
    ...(options?.issueMobileSession
      ? {
          mobileSession: {
            provider: "local" as const,
            accessToken: rawToken,
            refreshToken: null,
            expiresAt,
          },
        }
      : {}),
  };
}

export async function loginLocal(
  emailInput: string,
  password: string,
  options?: { issueMobileSession?: boolean }
): Promise<{
  profile: AuthProfile;
  rawSessionToken: string;
  sessionExpiresAt: string;
  managedBySupabase?: boolean;
  mobileSession?: MobileSessionPayload;
}> {
  const email = emailInput.trim().toLowerCase();
  const rl = await checkRateLimit(`login:${email}`, 15, 300);
  if (!rl.allowed) {
    throw new AuthError(
      `Too many sign-in attempts. Please wait ${rl.retryAfterSeconds}s.`,
      429,
      "RATE_LIMITED"
    );
  }

  if (isSupabaseServerConfigured()) {
    const supabase = options?.issueMobileSession
      ? createStatelessSupabaseAnonClient()
      : await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.user) {
      throw new AuthError(
        "Invalid email or password.",
        401,
        "INVALID_CREDENTIALS"
      );
    }
    let row = await dbQueryOne<ProfileRow>(
      "SELECT * FROM profiles WHERE id = ?",
      [data.user.id]
    );
    if (!row) {
      const existingByEmail = await dbQueryOne<ProfileRow>(
        "SELECT * FROM profiles WHERE lower(email) = ?",
        [email]
      );
      if (existingByEmail?.deleted_at) {
        await supabase.auth.signOut().catch(() => undefined);
        throw new AuthError(
          "Invalid email or password.",
          401,
          "INVALID_CREDENTIALS"
        );
      }
      if (!existingByEmail) {
        // Auto-provision public.profiles for a legitimately authenticated Supabase auth.users account
        // that predated profile table creation, preserving authoritative app_metadata role.
        const nowIso = new Date().toISOString();
        const metaRole =
          data.user.app_metadata?.role === "caregiver"
            ? "caregiver"
            : "guardian";
        const rawFullName =
          (typeof data.user.user_metadata?.full_name === "string" &&
            data.user.user_metadata.full_name.trim()) ||
          (typeof data.user.user_metadata?.name === "string" &&
            data.user.user_metadata.name.trim()) ||
          email.split("@")[0] ||
          "Friend";
        const displayName = rawFullName.split(/\s+/)[0] || rawFullName;
        const avatarColor = AVATAR_TONES[crypto.randomInt(0, AVATAR_TONES.length)];
        await dbTransaction(async (tx) => {
          await tx.execute(
            `INSERT INTO profiles (
              id, role, relationship_label, display_name, full_name, email,
              verified_email_at, phone, verified_phone_at, language, timezone,
              onboarding_completed, avatar_color, created_at, updated_at
            ) VALUES (?, ?, '', ?, ?, ?, ?, '', NULL, 'bn', 'Asia/Dhaka', FALSE, ?, ?, ?)
            ON CONFLICT (id) DO NOTHING`,
            [
              data.user.id,
              metaRole,
              displayName,
              rawFullName,
              email,
              nowIso,
              avatarColor,
              nowIso,
              nowIso,
            ]
          );
          if (metaRole === "guardian") {
            await tx.execute(
              `INSERT INTO medical_safety_profiles (guardian_id, blood_group, allergies, conditions, home_address, updated_at_utc)
               VALUES (?, '', '[]', '[]', '', ?)
               ON CONFLICT (guardian_id) DO NOTHING`,
              [data.user.id, nowIso]
            );
          }
        });
        row = await dbQueryOne<ProfileRow>(
          "SELECT * FROM profiles WHERE id = ?",
          [data.user.id]
        );
      }
    }
    if (!row) {
      throw new AuthError(
        "Profile not found for this account.",
        404,
        "PROFILE_NOT_FOUND"
      );
    }
    if (row.deleted_at) {
      await supabase.auth.signOut().catch(() => undefined);
      throw new AuthError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }
    const expIso = data.session?.expires_at
      ? new Date(data.session.expires_at * 1000).toISOString()
      : new Date(Date.now() + SESSION_TTL_MS).toISOString();
    return {
      profile: mapProfileRow(row),
      rawSessionToken: "",
      sessionExpiresAt: expIso,
      managedBySupabase: true,
      ...(options?.issueMobileSession && data.session
        ? {
            mobileSession: {
              provider: "supabase" as const,
              accessToken: data.session.access_token,
              refreshToken: data.session.refresh_token,
              expiresAt: expIso,
            },
          }
        : {}),
    };
  }

  const row = await dbQueryOne<ProfileRow & { password_hash: string }>(
    "SELECT * FROM profiles WHERE lower(email) = ?",
    [email]
  );
  if (
    !row ||
    row.deleted_at ||
    !row.password_hash ||
    !verifyPassword(password, row.password_hash)
  ) {
    throw new AuthError(
      "Invalid email or password.",
      401,
      "INVALID_CREDENTIALS"
    );
  }

  const { rawToken, expiresAt } = await createSessionInDb(row.id);
  return {
    profile: mapProfileRow(row),
    rawSessionToken: rawToken,
    sessionExpiresAt: expiresAt,
    ...(options?.issueMobileSession
      ? {
          mobileSession: {
            provider: "local" as const,
            accessToken: rawToken,
            refreshToken: null,
            expiresAt,
          },
        }
      : {}),
  };
}

export async function verifyEmailCodeLocal(
  userId: string,
  code: string
): Promise<AuthProfile> {
  const cleanCode = code.trim();
  const rl = await checkRateLimit(`verify:${userId}`, 10, 300);
  if (!rl.allowed) {
    throw new AuthError("Too many verification attempts.", 429, "RATE_LIMITED");
  }

  if (isSupabaseServerConfigured()) {
    const existing = await dbQueryOne<ProfileRow>(
      "SELECT * FROM profiles WHERE id = ?",
      [userId]
    );
    if (!existing) throw new AuthError("Profile not found", 404);
    if (existing.verified_email_at) return mapProfileRow(existing);
    const nowIso = new Date().toISOString();
    await dbExecute(
      "UPDATE profiles SET verified_email_at = ?, updated_at = ? WHERE id = ?",
      [nowIso, nowIso, userId]
    );
    const updated = await dbQueryOne<ProfileRow>(
      "SELECT * FROM profiles WHERE id = ?",
      [userId]
    );
    if (!updated) throw new AuthError("Profile not found", 404);
    return mapProfileRow(updated);
  }

  return dbTransaction(async (tx) => {
    const tokenRow = await tx.queryOne<{
      id: string;
      token_hash: string;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT * FROM auth_tokens
       WHERE user_id = ? AND purpose = 'email_verify' AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );

    if (!tokenRow) {
      throw new AuthError("No active verification code found.", 400, "NO_CODE");
    }
    if (Date.parse(tokenRow.expires_at) <= Date.now()) {
      throw new AuthError(
        "Verification code has expired.",
        400,
        "CODE_EXPIRED"
      );
    }
    if (tokenRow.token_hash !== hashSecret(cleanCode)) {
      throw new AuthError(
        "Verification code does not match.",
        400,
        "INVALID_CODE"
      );
    }

    const nowIso = new Date().toISOString();
    await tx.execute("UPDATE auth_tokens SET used_at = ? WHERE id = ?", [
      nowIso,
      tokenRow.id,
    ]);
    await tx.execute(
      "UPDATE profiles SET verified_email_at = ?, updated_at = ? WHERE id = ?",
      [nowIso, nowIso, userId]
    );

    const updated = await tx.queryOne<ProfileRow>(
      "SELECT * FROM profiles WHERE id = ?",
      [userId]
    );
    if (!updated) throw new AuthError("Profile not found", 404);
    return mapProfileRow(updated);
  });
}

export async function issueFreshVerificationCodeLocal(
  userId: string
): Promise<string> {
  if (isSupabaseServerConfigured()) {
    return "";
  }
  const code = generateVerificationDigits();
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await dbExecute(
    `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, created_at)
     VALUES (?, ?, 'email_verify', ?, ?, ?)`,
    [crypto.randomUUID(), userId, hashSecret(code), expiresAt, nowIso]
  );
  return code;
}

export async function requestPasswordResetLocal(
  emailInput: string
): Promise<{ resetToken: string | null }> {
  const email = emailInput.trim().toLowerCase();

  if (isSupabaseServerConfigured()) {
    const supabase = await createSupabaseServerClient();
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${appUrl.replace(/\/$/, "")}/auth/recover`,
    });
    return { resetToken: null };
  }

  const user = await dbQueryOne<{ id: string }>(
    "SELECT id FROM profiles WHERE lower(email) = ?",
    [email]
  );
  if (!user) return { resetToken: null };

  const rawToken = generateOpaqueToken(16);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  await dbExecute(
    `INSERT INTO auth_tokens (id, user_id, purpose, token_hash, expires_at, created_at)
     VALUES (?, ?, 'password_reset', ?, ?, ?)`,
    [crypto.randomUUID(), user.id, hashSecret(rawToken), expiresAt, nowIso]
  );

  return { resetToken: rawToken };
}

export async function consumePasswordResetLocal(
  rawToken: string,
  newPassword: string
): Promise<void> {
  if (isSupabaseServerConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new AuthError(
        error.message || "Reset session is invalid or expired.",
        400,
        "INVALID_RESET"
      );
    }
    return;
  }

  const tokenHash = hashSecret(rawToken.trim());
  await dbTransaction(async (tx) => {
    const row = await tx.queryOne<{
      id: string;
      user_id: string;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT * FROM auth_tokens
       WHERE purpose = 'password_reset' AND token_hash = ? AND used_at IS NULL
       LIMIT 1`,
      [tokenHash]
    );

    if (!row || Date.parse(row.expires_at) <= Date.now()) {
      throw new AuthError(
        "Reset link is invalid or expired.",
        400,
        "INVALID_RESET"
      );
    }

    const nowIso = new Date().toISOString();
    const nextHash = hashPassword(newPassword);
    await tx.execute(
      "UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?",
      [nextHash, nowIso, row.user_id]
    );
    await tx.execute("UPDATE auth_tokens SET used_at = ? WHERE id = ?", [
      nowIso,
      row.id,
    ]);
    await tx.execute("DELETE FROM sessions WHERE user_id = ?", [row.user_id]);
  });
}

export async function updateProfileLocal(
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
): Promise<AuthProfile> {
  const existing = await dbQueryOne<ProfileRow>(
    "SELECT * FROM profiles WHERE id = ?",
    [userId]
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
  // Never forge verified_phone_at on phone edits — clear until authoritatively verified
  const nextPhoneVerifiedAt =
    patch.phone !== undefined && nextPhone !== existing.phone
      ? null
      : existing.verified_phone_at;
  const nextOnboarding =
    patch.onboardingCompleted !== undefined
      ? Boolean(patch.onboardingCompleted)
      : Boolean(existing.onboarding_completed);

  await dbExecute(
    `UPDATE profiles
     SET display_name = ?, full_name = ?, relationship_label = ?,
         language = ?, timezone = ?, phone = ?, verified_phone_at = ?,
         onboarding_completed = ?, updated_at = ?
     WHERE id = ?`,
    [
      nextDisplayName,
      nextFullName,
      nextRel,
      nextLang,
      nextTz,
      nextPhone,
      nextPhoneVerifiedAt,
      nextOnboarding,
      nowIso,
      userId,
    ]
  );

  const updated = await dbQueryOne<ProfileRow>(
    "SELECT * FROM profiles WHERE id = ?",
    [userId]
  );
  return mapProfileRow(updated!);
}

export async function getProfileByIdLocal(
  userId: string
): Promise<AuthProfile | null> {
  const row = await dbQueryOne<ProfileRow>(
    "SELECT * FROM profiles WHERE id = ?",
    [userId]
  );
  if (!row || row.deleted_at) return null;
  return mapProfileRow(row);
}

export async function getSessionFromToken(
  rawToken: string | undefined | null
): Promise<AuthProfile | null> {
  if (!rawToken) return null;
  if (isSupabaseServerConfigured()) return null;
  const tokenHash = hashSecret(rawToken);
  const row = await dbQueryOne<ProfileRow & { expires_at: string }>(
    `SELECT p.*, s.expires_at
     FROM sessions s
     JOIN profiles p ON p.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );
  if (!row) return null;
  if (row.deleted_at) {
    await dbExecute("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    return null;
  }
  if (Date.parse(row.expires_at) <= Date.now()) {
    await dbExecute("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
    return null;
  }
  return mapProfileRow(row);
}

export async function getServerSessionFromBearer(
  bearerToken: string
): Promise<AuthProfile | null> {
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = createStatelessSupabaseAnonClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser(bearerToken);
      if (error || !user) return null;
      const profile = await dbQueryOne<ProfileRow>(
        "SELECT * FROM profiles WHERE id = ?",
        [user.id]
      );
      if (!profile || profile.deleted_at) return null;
      return mapProfileRow(profile);
    } catch {
      return null;
    }
  }
  return getSessionFromToken(bearerToken);
}

export async function getServerSession(): Promise<AuthProfile | null> {
  // 1. Mobile / API Bearer token authentication (strict: malformed header rejects immediately without cookie fallback)
  const authHeader = await readAuthorizationHeader();
  if (authHeader.present) {
    if (!authHeader.token) return null;
    return getServerSessionFromBearer(authHeader.token);
  }

  // 2. Existing Web Cookie authentication (100% preserved)
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;

      // Always read authoritative role & profile from public.profiles via Postgres, never user_metadata
      const profile = await dbQueryOne<ProfileRow>(
        "SELECT * FROM profiles WHERE id = ?",
        [user.id]
      );
      if (!profile) return null;
      // Phase 8: deleted (tombstoned) accounts never get a session
      if (profile.deleted_at) return null;
      return mapProfileRow(profile);
    } catch {
      return null;
    }
  }

  if (isUsingPostgres()) return null;
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionFromToken(rawToken);
}

export async function refreshMobileSession(input: {
  refreshToken?: string | null;
  bearerToken?: string | null;
}): Promise<{ profile: AuthProfile; mobileSession: MobileSessionPayload }> {
  if (isSupabaseServerConfigured()) {
    const rt = input.refreshToken?.trim();
    if (!rt) {
      throw new AuthError("Refresh token is required.", 401, "INVALID_REFRESH");
    }
    const supabase = createStatelessSupabaseAnonClient();
    const { data, error } = await supabase.auth.refreshSession({
      refresh_token: rt,
    });
    if (error || !data.user || !data.session) {
      throw new AuthError(
        "Session expired. Please sign in again.",
        401,
        "SESSION_EXPIRED"
      );
    }
    const row = await dbQueryOne<ProfileRow>(
      "SELECT * FROM profiles WHERE id = ?",
      [data.user.id]
    );
    if (!row || row.deleted_at) {
      throw new AuthError("Account is no longer active.", 401, "ACCOUNT_INACTIVE");
    }
    const expIso = data.session.expires_at
      ? new Date(data.session.expires_at * 1000).toISOString()
      : new Date(Date.now() + 3600 * 1000).toISOString();
    return {
      profile: mapProfileRow(row),
      mobileSession: {
        provider: "supabase",
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: expIso,
      },
    };
  }

  const rawBearer = input.bearerToken?.trim();
  if (!rawBearer) {
    throw new AuthError("Authorization token is required.", 401, "UNAUTHORIZED");
  }
  const existingProfile = await getSessionFromToken(rawBearer);
  if (!existingProfile) {
    throw new AuthError(
      "Session expired. Please sign in again.",
      401,
      "SESSION_EXPIRED"
    );
  }
  // Atomically rotate local session token so old token cannot be replayed
  const oldHash = hashSecret(rawBearer);
  const newToken = generateOpaqueToken(32);
  const newHash = hashSecret(newToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  await dbTransaction(async (tx) => {
    await tx.execute("DELETE FROM sessions WHERE token_hash = ?", [oldHash]);
    await tx.execute(
      "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
      [newHash, existingProfile.id, expiresAt, now.toISOString()]
    );
  });
  return {
    profile: existingProfile,
    mobileSession: {
      provider: "local",
      accessToken: newToken,
      refreshToken: null,
      expiresAt,
    },
  };
}

export async function requireServerSession(): Promise<AuthProfile> {
  const session = await getServerSession();
  if (!session) {
    throw new AuthError("Authentication required.", 401, "UNAUTHORIZED");
  }
  return session;
}

export async function logoutCurrentSession(options?: {
  installationId?: string | null;
}): Promise<void> {
  const authHeader = await readAuthorizationHeader();
  const currentSession = await getServerSession().catch(() => null);

  if (currentSession && options?.installationId?.trim()) {
    await dbExecute(
      "DELETE FROM mobile_push_devices WHERE user_id = ? AND installation_id = ?",
      [currentSession.id, options.installationId.trim()]
    ).catch(() => undefined);
  }

  if (authHeader.present) {
    if (authHeader.token) {
      if (isSupabaseServerConfigured()) {
        try {
          const admin = createSupabaseAdminClient();
          await admin.auth.admin.signOut(authHeader.token, "local");
        } catch {
          // ignore if token already expired
        }
      } else {
        await dbExecute("DELETE FROM sessions WHERE token_hash = ?", [
          hashSecret(authHeader.token),
        ]);
      }
    }
    return;
  }

  if (isSupabaseServerConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
    await clearSessionCookie();
    return;
  }
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    await dbExecute("DELETE FROM sessions WHERE token_hash = ?", [
      hashSecret(rawToken),
    ]);
  }
  await clearSessionCookie();
}
