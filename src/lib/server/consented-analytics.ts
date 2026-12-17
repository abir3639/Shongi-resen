import crypto from "node:crypto";
import type { AuthProfile } from "@/lib/domain/types";
import { dbExecute, dbQueryAll, dbQueryOne, parseJsonValue } from "./db";

export const ALLOWED_ANALYTICS_EVENTS = [
  "invitation_accepted",
  "first_connection_completed",
  "first_shared_action",
  "task_accepted",
  "seven_day_return",
] as const;

export type AllowedAnalyticsEventName =
  (typeof ALLOWED_ANALYTICS_EVENTS)[number];

const ALLOWED_META_KEYS = new Set(["role", "lang", "surface", "preset"]);
const BLOCKED_VALUE_PATTERN =
  /(\+?\d[\d\s\-]{7,}|@|mmol|mg|tablet|password|note|prescription|insulin|metformin|sos)/i;

/**
 * Strips any key not on the strict allowlist and rejects strings resembling PII,
 * phone numbers, emails, document names, message text, or health values.
 */
export function sanitizeAnalyticsMetadata(
  raw?: Record<string, unknown>
): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  if (!raw) return out;
  for (const [key, val] of Object.entries(raw)) {
    if (!ALLOWED_META_KEYS.has(key)) continue;
    if (typeof val === "boolean") {
      out[key] = val;
    } else if (typeof val === "string") {
      const clean = val.trim().slice(0, 32);
      if (clean && !BLOCKED_VALUE_PATTERN.test(clean)) {
        out[key] = clean;
      }
    }
  }
  return out;
}

/**
 * Privacy-safe consented local analytics adapter.
 * - Drops silently unless profiles.analytics_consent === true!
 * - Strictly allowlists event names and non-PII metadata keys.
 * - NEVER logs health values, message contents, phone numbers, document names, or private notes.
 */
export async function recordConsentedAnalyticsEvent(
  user: AuthProfile,
  eventName: AllowedAnalyticsEventName,
  metadata?: Record<string, unknown>
): Promise<{ recorded: boolean; reason?: string }> {
  if (!ALLOWED_ANALYTICS_EVENTS.includes(eventName)) {
    return { recorded: false, reason: "unsupported_event" };
  }

  const consentRow = await dbQueryOne<{ analytics_consent: number | boolean }>(
    "SELECT analytics_consent FROM profiles WHERE id = ?",
    [user.id]
  );
  if (!consentRow || !Boolean(consentRow.analytics_consent)) {
    return { recorded: false, reason: "consent_not_granted" };
  }

  const safeMeta = sanitizeAnalyticsMetadata({
    role: user.role,
    lang: user.language,
    ...metadata,
  });

  await dbExecute(
    `INSERT INTO consented_analytics_events (id, user_id, event_name, metadata_json, created_at_utc)
     VALUES (?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      user.id,
      eventName,
      JSON.stringify(safeMeta),
      new Date().toISOString(),
    ]
  );

  return { recorded: true };
}

export async function listOwnConsentedAnalytics(userId: string): Promise<
  {
    id: string;
    eventName: string;
    metadata: Record<string, string | boolean>;
    createdAtUtc: string;
  }[]
> {
  const rows = await dbQueryAll<{
    id: string;
    event_name: string;
    metadata_json: unknown;
    created_at_utc: string;
  }>(
    "SELECT * FROM consented_analytics_events WHERE user_id = ? ORDER BY created_at_utc DESC LIMIT 50",
    [userId]
  );
  return rows.map((r) => ({
    id: r.id,
    eventName: r.event_name,
    metadata: parseJsonValue<Record<string, string | boolean>>(
      r.metadata_json,
      {}
    ),
    createdAtUtc: r.created_at_utc,
  }));
}
