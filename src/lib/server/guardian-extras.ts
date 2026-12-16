import crypto from "node:crypto";
import type { AuthProfile } from "@/lib/domain/types";
import { assertGuardian } from "./care-service";
import {
  dbExecute,
  dbTransaction,
  ensureUuid,
  parseJsonValue,
} from "./db";

export async function addSugarReadingForGuardian(
  guardian: AuthProfile,
  mmol: number,
  timing: "Fasting" | "After Meal" | "Bedtime"
) {
  assertGuardian(guardian);
  const id = crypto.randomUUID();
  const clean = Math.max(1.5, Math.min(35, Number(mmol.toFixed(1))));
  const nowIso = new Date().toISOString();
  await dbExecute(
    "INSERT INTO sugar_readings (id, guardian_id, mmol, timing, recorded_at_utc) VALUES (?, ?, ?, ?, ?)",
    [id, guardian.id, clean, timing, nowIso]
  );
  return { id, mmol: clean, timing, recordedAtUtc: nowIso };
}

export async function deleteSugarReadingForGuardian(
  guardian: AuthProfile,
  readingId: string
) {
  assertGuardian(guardian);
  await dbExecute(
    "DELETE FROM sugar_readings WHERE id = ? AND guardian_id = ?",
    [readingId, guardian.id]
  );
}

export async function addScheduledCallForGuardian(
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
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO scheduled_calls (id, guardian_id, contact_name, relationship, call_type, location_or_note, scheduled_at_utc, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      guardian.id,
      input.contactName.trim(),
      (input.relationship ?? "").trim(),
      input.callType,
      (input.locationOrNote ?? "").trim(),
      input.scheduledAtUtc,
      nowIso,
    ]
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

export async function deleteScheduledCallForGuardian(
  guardian: AuthProfile,
  callId: string
) {
  assertGuardian(guardian);
  await dbExecute(
    "DELETE FROM scheduled_calls WHERE id = ? AND guardian_id = ?",
    [callId, guardian.id]
  );
}

export async function replaceBazarItemsForGuardian(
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
  const nowIso = new Date().toISOString();
  return dbTransaction(async (tx) => {
    await tx.execute("DELETE FROM bazar_items WHERE guardian_id = ?", [
      guardian.id,
    ]);
    for (const item of items.slice(0, 60)) {
      await tx.execute(
        `INSERT INTO bazar_items (id, guardian_id, name, quantity_label, category, guard_warning_json, created_at_utc)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          ensureUuid(item.id),
          guardian.id,
          item.name.trim(),
          item.quantityLabel.trim(),
          item.category || "groceries",
          item.guardWarning ? JSON.stringify(item.guardWarning) : null,
          nowIso,
        ]
      );
    }
    const rows = await tx.queryAll<{
      id: string;
      name: string;
      quantity_label: string;
      category: string;
      guard_warning_json: unknown;
    }>(
      "SELECT * FROM bazar_items WHERE guardian_id = ? ORDER BY created_at_utc DESC",
      [guardian.id]
    );
    return rows.map((b) => ({
      id: b.id,
      name: b.name,
      quantityLabel: b.quantity_label,
      category: b.category,
      guardWarning: parseJsonValue<Record<string, unknown> | null>(
        b.guard_warning_json,
        null
      ),
    }));
  });
}
