import crypto from "node:crypto";
import type { AuthProfile } from "@/lib/domain/types";
import { assertGuardian } from "./care-service";
import { getDb, plainRows } from "./sqlite-db";

export function addSugarReadingForGuardian(
  guardian: AuthProfile,
  mmol: number,
  timing: "Fasting" | "After Meal" | "Bedtime"
) {
  assertGuardian(guardian);
  const db = getDb();
  const id = crypto.randomUUID();
  const clean = Math.max(1.5, Math.min(35, Number(mmol.toFixed(1))));
  const nowIso = new Date().toISOString();
  db.prepare(
    "INSERT INTO sugar_readings (id, guardian_id, mmol, timing, recorded_at_utc) VALUES (?, ?, ?, ?, ?)"
  ).run(id, guardian.id, clean, timing, nowIso);
  return { id, mmol: clean, timing, recordedAtUtc: nowIso };
}

export function deleteSugarReadingForGuardian(
  guardian: AuthProfile,
  readingId: string
) {
  assertGuardian(guardian);
  getDb()
    .prepare("DELETE FROM sugar_readings WHERE id = ? AND guardian_id = ?")
    .run(readingId, guardian.id);
}

export function addScheduledCallForGuardian(
  guardian: AuthProfile,
  input: {
    contactName: string;
    relationship?: string;
    callType: "video" | "phone" | "appointment";
    locationOrNote?: string;
    scheduledAtUtc: string;
  }
) {
  assertGuardian(guardian);
  const db = getDb();
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO scheduled_calls (id, guardian_id, contact_name, relationship, call_type, location_or_note, scheduled_at_utc, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    guardian.id,
    input.contactName.trim(),
    (input.relationship ?? "").trim(),
    input.callType,
    (input.locationOrNote ?? "").trim(),
    input.scheduledAtUtc,
    nowIso
  );
  return {
    id,
    contactName: input.contactName.trim(),
    relationship: (input.relationship ?? "").trim(),
    callType: input.callType,
    locationOrNote: (input.locationOrNote ?? "").trim(),
    scheduledAtUtc: input.scheduledAtUtc,
  };
}

export function deleteScheduledCallForGuardian(
  guardian: AuthProfile,
  callId: string
) {
  assertGuardian(guardian);
  getDb()
    .prepare("DELETE FROM scheduled_calls WHERE id = ? AND guardian_id = ?")
    .run(callId, guardian.id);
}

export function replaceBazarItemsForGuardian(
  guardian: AuthProfile,
  items: {
    id?: string;
    name: string;
    quantityLabel: string;
    category: string;
    guardWarning?: Record<string, unknown> | null;
  }[]
) {
  assertGuardian(guardian);
  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare("DELETE FROM bazar_items WHERE guardian_id = ?").run(guardian.id);
  const stmt = db.prepare(
    `INSERT INTO bazar_items (id, guardian_id, name, quantity_label, category, guard_warning_json, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const item of items.slice(0, 60)) {
    stmt.run(
      item.id || crypto.randomUUID(),
      guardian.id,
      item.name.trim(),
      item.quantityLabel.trim(),
      item.category || "groceries",
      item.guardWarning ? JSON.stringify(item.guardWarning) : null,
      nowIso
    );
  }
  return plainRows<{
    id: string;
    name: string;
    quantity_label: string;
    category: string;
    guard_warning_json: string | null;
  }>(
    db
      .prepare("SELECT * FROM bazar_items WHERE guardian_id = ? ORDER BY created_at_utc DESC")
      .all(guardian.id)
  ).map((b) => ({
    id: b.id,
    name: b.name,
    quantityLabel: b.quantity_label,
    category: b.category,
    guardWarning: b.guard_warning_json
      ? (JSON.parse(b.guard_warning_json) as Record<string, unknown>)
      : null,
  }));
}
