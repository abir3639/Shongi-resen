import crypto from "node:crypto";
import type {
  AuthProfile,
  CaregiverNudge,
  SosAcknowledgement,
  SosHeartRateSample,
  SosIncident,
  SosLocationSample,
} from "@/lib/domain/types";
import {
  DOSE_OVERDUE_GRACE_MS,
  getLocalDateInTimezone,
  isWithinQuietHours,
} from "@/lib/timezone";
import { AuthError, checkRateLimit } from "./auth";
import { createAndDispatchNotification } from "./push";
import { publishRealtimeEvent } from "./realtime";
import { getDb, plainRow, plainRows, runTransaction } from "./sqlite-db";

const LOCATION_TTL_MS = 24 * 60 * 60 * 1000;

export const NUDGE_PRESETS = {
  check_in: {
    en: "Thinking of you — please tap I'm okay when you have a moment.",
    bn: "আপনার কথা মনে পড়ছে — সময় হলে 'আমি ভালো আছি' বাটনে চাপ দেবেন।",
  },
  medicine_gentle: {
    en: "Gentle reminder to check today's medicine schedule when ready.",
    bn: "সময় হলে আজকের ওষুধের তালিকাটা একটু দেখে নেবেন।",
  },
  water_meal: {
    en: "Hope you've had a warm meal and a glass of water today.",
    bn: "আশা করি আজ ভালোমতো খাওয়া ও পানি পান হয়েছে।",
  },
  call_soon: {
    en: "I'd love to call and chat whenever you're free.",
    bn: "আপনার সুবিধামতো সময়ে কথা বলতে চাই।",
  },
} as const;

export type NudgePresetKey = keyof typeof NUDGE_PRESETS;

function getEmergencyRecipients(guardianId: string): string[] {
  const db = getDb();
  return plainRows<{ caregiver_id: string }>(
    db
      .prepare(
        `SELECT DISTINCT g.caregiver_id
         FROM guardian_sharing_grants g
         JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
         JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
         WHERE g.guardian_id = ? AND g.status = 'approved' AND g.share_emergency = 1`
      )
      .all(guardianId)
  ).map((r) => r.caregiver_id);
}

function hydrateSosIncident(row: {
  id: string;
  guardian_id: string;
  guardian_name?: string;
  guardian_relationship?: string;
  guardian_phone?: string;
  status: SosIncident["status"];
  is_test: number;
  triggered_at_utc: string;
  cancelled_at_utc: string | null;
  resolved_at_utc: string | null;
  resolved_by: string | null;
  saved_home_address_snapshot: string;
  blood_group_snapshot: string;
  allergies_snapshot: string;
  active_meds_snapshot: string;
  notified_recipient_count: number;
}): SosIncident {
  const db = getDb();
  const nowIso = new Date().toISOString();

  const locRow = plainRow<{
    id: string;
    incident_id: string;
    guardian_id: string;
    source: "live_gps" | "last_known";
    lat: number;
    lng: number;
    accuracy_meters: number | null;
    captured_at_utc: string;
    expires_at_utc: string;
  }>(
    db
      .prepare(
        `SELECT * FROM sos_location_samples
         WHERE incident_id = ? AND expires_at_utc > ?
         ORDER BY captured_at_utc DESC LIMIT 1`
      )
      .get(row.id, nowIso)
  );

  const hrRow = plainRow<{
    id: string;
    incident_id: string | null;
    guardian_id: string;
    bpm: number;
    source: "bluetooth_hr" | "manual";
    device_name: string;
    measured_at_utc: string;
  }>(
    db
      .prepare(
        `SELECT * FROM sos_heart_rate_samples
         WHERE (incident_id = ? OR guardian_id = ?)
         ORDER BY measured_at_utc DESC LIMIT 1`
      )
      .get(row.id, row.guardian_id)
  );

  const ackRows = plainRows<{
    id: string;
    incident_id: string;
    caregiver_id: string;
    caregiver_name: string;
    caregiver_relationship: string;
    status: SosAcknowledgement["status"];
    note: string;
    created_at_utc: string;
  }>(
    db
      .prepare(
        `SELECT a.*, p.display_name AS caregiver_name, p.relationship_label AS caregiver_relationship
         FROM sos_acknowledgements a
         JOIN profiles p ON p.id = a.caregiver_id
         WHERE a.incident_id = ?
         ORDER BY a.created_at_utc ASC`
      )
      .all(row.id)
  );

  return {
    id: row.id,
    guardianId: row.guardian_id,
    guardianName: row.guardian_name,
    guardianRelationship: row.guardian_relationship,
    guardianPhone: row.guardian_phone,
    status: row.status,
    isTest: Boolean(row.is_test),
    triggeredAtUtc: row.triggered_at_utc,
    cancelledAtUtc: row.cancelled_at_utc,
    resolvedAtUtc: row.resolved_at_utc,
    resolvedBy: row.resolved_by,
    savedHomeAddressSnapshot: row.saved_home_address_snapshot,
    bloodGroupSnapshot: row.blood_group_snapshot,
    allergiesSnapshot: JSON.parse(row.allergies_snapshot || "[]") as string[],
    activeMedsSnapshot: JSON.parse(row.active_meds_snapshot || "[]") as {
      label: string;
      genericName: string;
      dosage: string;
    }[],
    notifiedRecipientCount: row.notified_recipient_count,
    latestLocation: locRow
      ? {
          id: locRow.id,
          incidentId: locRow.incident_id,
          guardianId: locRow.guardian_id,
          source: locRow.source,
          lat: locRow.lat,
          lng: locRow.lng,
          accuracyMeters: locRow.accuracy_meters,
          capturedAtUtc: locRow.captured_at_utc,
          expiresAtUtc: locRow.expires_at_utc,
        }
      : null,
    latestHeartRate: hrRow
      ? {
          id: hrRow.id,
          incidentId: hrRow.incident_id,
          guardianId: hrRow.guardian_id,
          bpm: hrRow.bpm,
          source: hrRow.source,
          deviceName: hrRow.device_name,
          measuredAtUtc: hrRow.measured_at_utc,
        }
      : null,
    acknowledgements: ackRows.map((a) => ({
      id: a.id,
      incidentId: a.incident_id,
      caregiverId: a.caregiver_id,
      caregiverName: a.caregiver_name,
      caregiverRelationship: a.caregiver_relationship,
      status: a.status,
      note: a.note,
      createdAtUtc: a.created_at_utc,
    })),
  };
}

export function getSosIncidentById(incidentId: string): SosIncident | null {
  const db = getDb();
  const row = plainRow<
    Parameters<typeof hydrateSosIncident>[0]
  >(
    db
      .prepare(
        `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
         FROM sos_incidents s
         JOIN profiles p ON p.id = s.guardian_id
         WHERE s.id = ?`
      )
      .get(incidentId)
  );
  return row ? hydrateSosIncident(row) : null;
}

export function getActiveSosForGuardian(guardianId: string): SosIncident | null {
  const db = getDb();
  const row = plainRow<Parameters<typeof hydrateSosIncident>[0]>(
    db
      .prepare(
        `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
         FROM sos_incidents s
         JOIN profiles p ON p.id = s.guardian_id
         WHERE s.guardian_id = ? AND s.status = 'active'
         ORDER BY s.triggered_at_utc DESC LIMIT 1`
      )
      .get(guardianId)
  );
  return row ? hydrateSosIncident(row) : null;
}

export function listRecentSosForGuardian(guardianId: string): SosIncident[] {
  const db = getDb();
  const rows = plainRows<Parameters<typeof hydrateSosIncident>[0]>(
    db
      .prepare(
        `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
         FROM sos_incidents s
         JOIN profiles p ON p.id = s.guardian_id
         WHERE s.guardian_id = ?
         ORDER BY s.triggered_at_utc DESC LIMIT 10`
      )
      .all(guardianId)
  );
  return rows.map(hydrateSosIncident);
}

export function listActiveSosForCaregiver(caregiverId: string): SosIncident[] {
  const db = getDb();
  const rows = plainRows<Parameters<typeof hydrateSosIncident>[0]>(
    db
      .prepare(
        `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
         FROM sos_incidents s
         JOIN profiles p ON p.id = s.guardian_id
         JOIN guardian_sharing_grants g ON g.guardian_id = s.guardian_id AND g.caregiver_id = ?
         JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
         JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
         WHERE s.status = 'active' AND s.is_test = 0 AND g.status = 'approved' AND g.share_emergency = 1
         ORDER BY s.triggered_at_utc DESC`
      )
      .all(caregiverId)
  );
  return rows.map(hydrateSosIncident);
}

export function listRecentSosForCaregiver(caregiverId: string): SosIncident[] {
  const db = getDb();
  const rows = plainRows<Parameters<typeof hydrateSosIncident>[0]>(
    db
      .prepare(
        `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
         FROM sos_incidents s
         JOIN profiles p ON p.id = s.guardian_id
         JOIN guardian_sharing_grants g ON g.guardian_id = s.guardian_id AND g.caregiver_id = ?
         JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
         JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
         WHERE s.is_test = 0 AND g.status = 'approved' AND g.share_emergency = 1
         ORDER BY s.triggered_at_utc DESC LIMIT 10`
      )
      .all(caregiverId)
  );
  return rows.map(hydrateSosIncident);
}

export function getLatestHeartRateForGuardian(
  guardianId: string
): SosHeartRateSample | null {
  const db = getDb();
  const row = plainRow<{
    id: string;
    incident_id: string | null;
    guardian_id: string;
    bpm: number;
    source: "bluetooth_hr" | "manual";
    device_name: string;
    measured_at_utc: string;
  }>(
    db
      .prepare(
        "SELECT * FROM sos_heart_rate_samples WHERE guardian_id = ? ORDER BY measured_at_utc DESC LIMIT 1"
      )
      .get(guardianId)
  );
  if (!row) return null;
  return {
    id: row.id,
    incidentId: row.incident_id,
    guardianId: row.guardian_id,
    bpm: row.bpm,
    source: row.source,
    deviceName: row.device_name,
    measuredAtUtc: row.measured_at_utc,
  };
}

export async function triggerSosIncident(
  guardian: AuthProfile,
  input: {
    idempotencyKey?: string;
    isTest?: boolean;
  }
): Promise<{ incident: SosIncident; created: boolean }> {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only Guardian accounts can trigger SOS.", 403);
  }

  const nowIso = new Date().toISOString();

  const { incident, created, recipientIds } = runTransaction((db) => {
    // Purge expired location samples
    db.prepare(
      "DELETE FROM sos_location_samples WHERE expires_at_utc <= ?"
    ).run(nowIso);

    if (input.idempotencyKey) {
      const byKey = plainRow<{ id: string }>(
        db
          .prepare("SELECT id FROM sos_incidents WHERE idempotency_key = ?")
          .get(input.idempotencyKey)
      );
      if (byKey) {
        return {
          incident: getSosIncidentById(byKey.id)!,
          created: false,
          recipientIds: [] as string[],
        };
      }
    }

    // Never create duplicate active incidents for the same Guardian!
    const existingActive = plainRow<{ id: string }>(
      db
        .prepare(
          "SELECT id FROM sos_incidents WHERE guardian_id = ? AND status = 'active' ORDER BY triggered_at_utc DESC LIMIT 1"
        )
        .get(guardian.id)
    );
    if (existingActive) {
      return {
        incident: getSosIncidentById(existingActive.id)!,
        created: false,
        recipientIds: [] as string[],
      };
    }

    const recipients = input.isTest ? [] : getEmergencyRecipients(guardian.id);

    const medSafety = plainRow<{
      blood_group: string;
      allergies: string;
      home_address: string;
    }>(
      db
        .prepare("SELECT * FROM medical_safety_profiles WHERE guardian_id = ?")
        .get(guardian.id)
    );

    const activeMeds = plainRows<{
      label: string;
      generic_name: string;
      dosage: string;
    }>(
      db
        .prepare(
          "SELECT label, generic_name, dosage FROM medication_schedules WHERE guardian_id = ? AND active = 1"
        )
        .all(guardian.id)
    ).map((m) => ({
      label: m.label,
      genericName: m.generic_name,
      dosage: m.dosage,
    }));

    const incidentId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO sos_incidents (
        id, guardian_id, status, is_test, triggered_at_utc, idempotency_key,
        saved_home_address_snapshot, blood_group_snapshot, allergies_snapshot,
        active_meds_snapshot, notified_recipient_count
      ) VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      incidentId,
      guardian.id,
      input.isTest ? 1 : 0,
      nowIso,
      input.idempotencyKey ?? null,
      medSafety?.home_address ?? "",
      medSafety?.blood_group ?? "",
      medSafety?.allergies ?? "[]",
      JSON.stringify(activeMeds),
      recipients.length
    );

    return {
      incident: getSosIncidentById(incidentId)!,
      created: true,
      recipientIds: recipients,
    };
  });

  if (created && !input.isTest) {
    publishRealtimeEvent([...recipientIds, guardian.id], "sos_triggered", {
      incidentId: incident.id,
      guardianId: guardian.id,
    });

    for (const cgId of recipientIds) {
      await createAndDispatchNotification({
        recipientId: cgId,
        guardianId: guardian.id,
        category: "sos",
        priority: "urgent",
        titleEn: `URGENT SOS: ${guardian.fullName}`,
        titleBn: `জরুরি SOS: ${guardian.fullName}`,
        bodyEn: "SOS alert activated. Open Shongi immediately to view details and respond.",
        bodyBn: "জরুরি SOS পাঠানো হয়েছে। বিস্তারিত দেখতে ও সাড়া দিতে এখনই সঙ্গী খুলুন।",
        deepLink: `/caregiver?sos=${incident.id}`,
        dedupeKey: `sos:${incident.id}`,
      });
    }
  } else if (created && input.isTest) {
    publishRealtimeEvent([guardian.id], "sos_triggered", {
      incidentId: incident.id,
      guardianId: guardian.id,
      isTest: true,
    });
  }

  return { incident, created };
}

export function appendSosLocationSample(
  guardian: AuthProfile,
  incidentId: string,
  input: {
    source: "live_gps" | "last_known";
    lat: number;
    lng: number;
    accuracyMeters?: number | null;
    capturedAtUtc?: string;
  }
): SosLocationSample {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only Guardians can report SOS location.", 403);
  }
  const db = getDb();
  const inc = plainRow<{ id: string; guardian_id: string; status: string; is_test: number }>(
    db.prepare("SELECT * FROM sos_incidents WHERE id = ?").get(incidentId)
  );
  if (!inc || inc.guardian_id !== guardian.id) {
    throw new AuthError("SOS incident not found.", 404);
  }
  if (inc.status !== "active") {
    throw new AuthError("Cannot update location on a closed SOS incident.", 409);
  }

  const now = new Date();
  const captured = input.capturedAtUtc || now.toISOString();
  const expires = new Date(now.getTime() + LOCATION_TTL_MS).toISOString();
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO sos_location_samples (
      id, incident_id, guardian_id, source, lat, lng, accuracy_meters, captured_at_utc, expires_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    incidentId,
    guardian.id,
    input.source,
    input.lat,
    input.lng,
    input.accuracyMeters ?? null,
    captured,
    expires
  );

  if (!inc.is_test) {
    const recipients = getEmergencyRecipients(guardian.id);
    publishRealtimeEvent([...recipients, guardian.id], "sos_location_updated", {
      incidentId,
      guardianId: guardian.id,
      lat: input.lat,
      lng: input.lng,
      accuracyMeters: input.accuracyMeters ?? null,
      capturedAtUtc: captured,
      source: input.source,
    });
  }

  return {
    id,
    incidentId,
    guardianId: guardian.id,
    source: input.source,
    lat: input.lat,
    lng: input.lng,
    accuracyMeters: input.accuracyMeters ?? null,
    capturedAtUtc: captured,
    expiresAtUtc: expires,
  };
}

export function recordHeartRateSample(
  guardian: AuthProfile,
  input: {
    incidentId?: string | null;
    bpm: number;
    source: "bluetooth_hr" | "manual";
    deviceName?: string;
    measuredAtUtc?: string;
  }
): SosHeartRateSample {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only Guardians can log heart rate.", 403);
  }
  const db = getDb();
  const id = crypto.randomUUID();
  const measured = input.measuredAtUtc || new Date().toISOString();
  const bpm = Math.max(25, Math.min(250, Math.round(input.bpm)));

  if (input.incidentId) {
    const inc = plainRow<{ guardian_id: string; is_test: number }>(
      db
        .prepare("SELECT guardian_id, is_test FROM sos_incidents WHERE id = ?")
        .get(input.incidentId)
    );
    if (!inc || inc.guardian_id !== guardian.id) {
      throw new AuthError("SOS incident not found.", 404);
    }
    db.prepare(
      `INSERT INTO sos_heart_rate_samples (
        id, incident_id, guardian_id, bpm, source, device_name, measured_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.incidentId,
      guardian.id,
      bpm,
      input.source,
      (input.deviceName ?? "").trim(),
      measured
    );
    if (!inc.is_test) {
      const recipients = getEmergencyRecipients(guardian.id);
      publishRealtimeEvent([...recipients, guardian.id], "sos_hr_updated", {
        incidentId: input.incidentId,
        guardianId: guardian.id,
        bpm,
        source: input.source,
        measuredAtUtc: measured,
      });
    }
  } else {
    db.prepare(
      `INSERT INTO sos_heart_rate_samples (
        id, incident_id, guardian_id, bpm, source, device_name, measured_at_utc
      ) VALUES (?, NULL, ?, ?, ?, ?, ?)`
    ).run(
      id,
      guardian.id,
      bpm,
      input.source,
      (input.deviceName ?? "").trim(),
      measured
    );
  }

  return {
    id,
    incidentId: input.incidentId ?? null,
    guardianId: guardian.id,
    bpm,
    source: input.source,
    deviceName: (input.deviceName ?? "").trim(),
    measuredAtUtc: measured,
  };
}

export async function acknowledgeSosIncident(
  caregiver: AuthProfile,
  incidentId: string,
  input: { status?: "responding" | "arrived" | "called"; note?: string }
): Promise<SosIncident> {
  if (caregiver.role !== "caregiver") {
    throw new AuthError("Only Caregivers can acknowledge SOS alerts.", 403);
  }
  const db = getDb();
  const inc = plainRow<{ id: string; guardian_id: string; status: string; is_test: number }>(
    db.prepare("SELECT * FROM sos_incidents WHERE id = ?").get(incidentId)
  );
  if (!inc) throw new AuthError("SOS incident not found.", 404);
  if (inc.status !== "active") {
    throw new AuthError("SOS incident is no longer active.", 409);
  }

  const hasGrant = db
    .prepare(
      `SELECT 1 FROM guardian_sharing_grants g
       JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
       JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
       WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved' AND g.share_emergency = 1`
    )
    .get(inc.guardian_id, caregiver.id);
  if (!hasGrant) {
    throw new AuthError("Emergency consent is not active for this Guardian.", 403);
  }

  const nowIso = new Date().toISOString();
  const ackStatus = input.status ?? "responding";
  db.prepare(
    `INSERT INTO sos_acknowledgements (id, incident_id, caregiver_id, status, note, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (incident_id, caregiver_id) DO UPDATE SET
       status = excluded.status, note = excluded.note`
  ).run(
    crypto.randomUUID(),
    incidentId,
    caregiver.id,
    ackStatus,
    (input.note ?? "").trim(),
    nowIso
  );

  // Acknowledgement alone MUST NOT close the incident!
  const recipients = getEmergencyRecipients(inc.guardian_id);
  publishRealtimeEvent(
    [...recipients, inc.guardian_id],
    "sos_acknowledged",
    {
      incidentId,
      guardianId: inc.guardian_id,
      caregiverId: caregiver.id,
      caregiverName: caregiver.displayName,
      status: ackStatus,
    }
  );

  await createAndDispatchNotification({
    recipientId: inc.guardian_id,
    category: "sos",
    priority: "urgent",
    titleEn: `${caregiver.displayName} is responding`,
    titleBn: `${caregiver.displayName} সাড়া দিয়েছেন`,
    bodyEn: `${caregiver.fullName} saw your SOS alert and is responding.`,
    bodyBn: `${caregiver.fullName} আপনার জরুরি বার্তা দেখেছেন এবং সাড়া দিচ্ছেন।`,
    deepLink: "/parent",
    dedupeKey: `sos-ack:${incidentId}:${caregiver.id}`,
  });

  return getSosIncidentById(incidentId)!;
}

export async function cancelSosIncident(
  guardian: AuthProfile,
  incidentId: string
): Promise<SosIncident> {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only the Guardian can cancel an accidental SOS.", 403);
  }
  const db = getDb();
  const inc = plainRow<{ id: string; guardian_id: string; status: string; is_test: number }>(
    db.prepare("SELECT * FROM sos_incidents WHERE id = ?").get(incidentId)
  );
  if (!inc || inc.guardian_id !== guardian.id) {
    throw new AuthError("SOS incident not found.", 404);
  }
  if (inc.status === "cancelled") return getSosIncidentById(incidentId)!;
  if (inc.status === "resolved") {
    throw new AuthError("Incident has already been resolved.", 409);
  }

  const nowIso = new Date().toISOString();
  db.prepare(
    "UPDATE sos_incidents SET status = 'cancelled', cancelled_at_utc = ? WHERE id = ?"
  ).run(nowIso, incidentId);
  // Immediately purge temporary live GPS coordinates on cancellation
  db.prepare("DELETE FROM sos_location_samples WHERE incident_id = ?").run(
    incidentId
  );

  if (!inc.is_test) {
    const recipients = getEmergencyRecipients(guardian.id);
    publishRealtimeEvent([...recipients, guardian.id], "sos_cancelled", {
      incidentId,
      guardianId: guardian.id,
    });
    for (const cgId of recipients) {
      await createAndDispatchNotification({
        recipientId: cgId,
        guardianId: guardian.id,
        category: "sos",
        priority: "routine",
        titleEn: `SOS cancelled by ${guardian.displayName}`,
        titleBn: `${guardian.displayName} SOS বাতিল করেছেন`,
        bodyEn: "Marked as an accidental alert — no help needed.",
        bodyBn: "ভুলবশত চালু হয়েছিল বলে বাতিল করা হয়েছে।",
        deepLink: "/caregiver",
        dedupeKey: `sos-cancel:${incidentId}`,
      });
    }
  } else {
    publishRealtimeEvent([guardian.id], "sos_cancelled", {
      incidentId,
      guardianId: guardian.id,
      isTest: true,
    });
  }

  return getSosIncidentById(incidentId)!;
}

export async function resolveSosIncident(
  actor: AuthProfile,
  incidentId: string
): Promise<SosIncident> {
  const db = getDb();
  const inc = plainRow<{ id: string; guardian_id: string; status: string; is_test: number }>(
    db.prepare("SELECT * FROM sos_incidents WHERE id = ?").get(incidentId)
  );
  if (!inc) throw new AuthError("SOS incident not found.", 404);

  if (actor.role === "guardian") {
    if (inc.guardian_id !== actor.id) throw new AuthError("Forbidden", 403);
  } else {
    const hasGrant = db
      .prepare(
        `SELECT 1 FROM guardian_sharing_grants g
         JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
         JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
         WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved' AND g.share_emergency = 1`
      )
      .get(inc.guardian_id, actor.id);
    if (!hasGrant) throw new AuthError("Emergency consent required.", 403);
  }

  if (inc.status !== "active") return getSosIncidentById(incidentId)!;

  const nowIso = new Date().toISOString();
  db.prepare(
    "UPDATE sos_incidents SET status = 'resolved', resolved_at_utc = ?, resolved_by = ? WHERE id = ?"
  ).run(nowIso, actor.id, incidentId);
  // Stop & expire precise location retention once resolved
  db.prepare("DELETE FROM sos_location_samples WHERE incident_id = ?").run(
    incidentId
  );

  if (!inc.is_test) {
    const recipients = getEmergencyRecipients(inc.guardian_id);
    publishRealtimeEvent([...recipients, inc.guardian_id], "sos_resolved", {
      incidentId,
      guardianId: inc.guardian_id,
      resolvedBy: actor.id,
    });
  } else {
    publishRealtimeEvent([inc.guardian_id], "sos_resolved", {
      incidentId,
      guardianId: inc.guardian_id,
      isTest: true,
    });
  }

  return getSosIncidentById(incidentId)!;
}

export async function sendCaregiverNudge(
  caregiver: AuthProfile,
  input: { guardianId: string; presetKey: NudgePresetKey }
): Promise<{ nudge: CaregiverNudge; deferredForQuietHours: boolean }> {
  if (caregiver.role !== "caregiver") {
    throw new AuthError("Only Caregivers can send gentle nudges.", 403);
  }
  const db = getDb();

  const grant = plainRow<{ pool_id: string }>(
    db
      .prepare(
        `SELECT g.pool_id
         FROM guardian_sharing_grants g
         JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
         JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
         WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved'`
      )
      .get(input.guardianId, caregiver.id)
  );
  if (!grant) {
    throw new AuthError("Guardian approval required before sending reminders.", 403);
  }

  // Rate limit nudges per caregiver->guardian pair (max 3 per hour)
  const rl = checkRateLimit(
    `nudge:${caregiver.id}:${input.guardianId}`,
    3,
    3600
  );
  if (!rl.allowed) {
    throw new AuthError(
      `A gentle reminder was sent recently. You can send another in ${Math.ceil(rl.retryAfterSeconds / 60)} min.`,
      429,
      "NUDGE_RATE_LIMITED"
    );
  }

  const guardianProfile = plainRow<{ timezone: string }>(
    db.prepare("SELECT timezone FROM profiles WHERE id = ?").get(input.guardianId)
  );
  const quietNow = isWithinQuietHours(
    new Date(),
    guardianProfile?.timezone || "Asia/Dhaka",
    "22:00",
    "07:00"
  );

  const preset = NUDGE_PRESETS[input.presetKey];
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO caregiver_nudges (
      id, pool_id, guardian_id, sender_id, preset_key, message_en, message_bn, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    grant.pool_id,
    input.guardianId,
    caregiver.id,
    input.presetKey,
    preset.en,
    preset.bn,
    nowIso
  );

  const nudge: CaregiverNudge = {
    id,
    poolId: grant.pool_id,
    guardianId: input.guardianId,
    senderId: caregiver.id,
    senderName: caregiver.displayName,
    senderRelationship: caregiver.relationshipLabel,
    presetKey: input.presetKey,
    messageEn: preset.en,
    messageBn: preset.bn,
    responseKey: null,
    responseNote: null,
    respondedAtUtc: null,
    createdAtUtc: nowIso,
  };

  // Notify siblings & Guardian immediately in-app; quiet hours only suppress push chime
  const siblingIds = plainRows<{ caregiver_id: string }>(
    db
      .prepare(
        "SELECT caregiver_id FROM guardian_sharing_grants WHERE guardian_id = ? AND status = 'approved'"
      )
      .all(input.guardianId)
  ).map((r) => r.caregiver_id);

  publishRealtimeEvent([...siblingIds, input.guardianId], "nudge_sent", {
    guardianId: input.guardianId,
    nudgeId: id,
    senderName: caregiver.displayName,
  });

  if (!quietNow) {
    await createAndDispatchNotification({
      recipientId: input.guardianId,
      category: "nudges",
      priority: "routine",
      titleEn: `Message from ${caregiver.displayName}`,
      titleBn: `${caregiver.displayName}-এর বার্তা`,
      bodyEn: preset.en,
      bodyBn: preset.bn,
      deepLink: "/parent",
    });
  }

  return { nudge, deferredForQuietHours: quietNow };
}

export async function respondToNudge(
  guardian: AuthProfile,
  nudgeId: string,
  input: { responseKey: "okay" | "took_it" | "call_later"; note?: string }
): Promise<CaregiverNudge> {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only the Guardian can respond to a reminder.", 403);
  }
  const db = getDb();
  const row = plainRow<{
    id: string;
    pool_id: string;
    guardian_id: string;
    sender_id: string;
    preset_key: string;
    message_en: string;
    message_bn: string;
    created_at_utc: string;
  }>(
    db
      .prepare("SELECT * FROM caregiver_nudges WHERE id = ? AND guardian_id = ?")
      .get(nudgeId, guardian.id)
  );
  if (!row) throw new AuthError("Reminder not found.", 404);

  const nowIso = new Date().toISOString();
  const note = (input.note ?? "").trim();
  db.prepare(
    "UPDATE caregiver_nudges SET response_key = ?, response_note = ?, responded_at_utc = ? WHERE id = ?"
  ).run(input.responseKey, note, nowIso, nudgeId);

  const sender = plainRow<{ display_name: string; relationship_label: string }>(
    db
      .prepare("SELECT display_name, relationship_label FROM profiles WHERE id = ?")
      .get(row.sender_id)
  );

  const siblingIds = plainRows<{ caregiver_id: string }>(
    db
      .prepare(
        "SELECT caregiver_id FROM guardian_sharing_grants WHERE guardian_id = ? AND status = 'approved'"
      )
      .all(guardian.id)
  ).map((r) => r.caregiver_id);

  publishRealtimeEvent([...siblingIds, guardian.id], "nudge_responded", {
    guardianId: guardian.id,
    nudgeId,
    responseKey: input.responseKey,
  });

  const labelEn =
    input.responseKey === "took_it"
      ? "replied: Took medicine"
      : input.responseKey === "call_later"
        ? "replied: Will call soon"
        : "replied: I'm okay";
  const labelBn =
    input.responseKey === "took_it"
      ? "উত্তর দিয়েছেন: ওষুধ খেয়েছি"
      : input.responseKey === "call_later"
        ? "উত্তর দিয়েছেন: একটু পরে কথা বলব"
        : "উত্তর দিয়েছেন: আমি ভালো আছি";

  await createAndDispatchNotification({
    recipientId: row.sender_id,
    guardianId: guardian.id,
    category: "nudges",
    priority: "routine",
    titleEn: `${guardian.displayName} ${labelEn}`,
    titleBn: `${guardian.displayName} ${labelBn}`,
    bodyEn: note || "Response recorded.",
    bodyBn: note || "উত্তর সংরক্ষিত হয়েছে।",
    deepLink: `/caregiver?parent=${guardian.id}`,
    dedupeKey: `nudge-resp:${nudgeId}`,
  });

  return {
    id: row.id,
    poolId: row.pool_id,
    guardianId: row.guardian_id,
    senderId: row.sender_id,
    senderName: sender?.display_name ?? "Family",
    senderRelationship: sender?.relationship_label ?? "",
    presetKey: row.preset_key,
    messageEn: row.message_en,
    messageBn: row.message_bn,
    responseKey: input.responseKey,
    responseNote: note || null,
    respondedAtUtc: nowIso,
    createdAtUtc: row.created_at_utc,
  };
}

/**
 * Durable server-side overdue dose check & expired SOS location purge.
 * Triggered by cron worker /api/cron/check-overdue.
 */
export async function runOverdueDoseCheck(now = new Date()): Promise<{
  overdueNotificationsCreated: number;
  expiredLocationsPurged: number;
}> {
  const db = getDb();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  // 1. Purge expired SOS GPS samples
  const purged = db
    .prepare("DELETE FROM sos_location_samples WHERE expires_at_utc <= ?")
    .run(nowIso);

  // 2. Scan guardians and check unconfirmed doses past grace window
  const guardians = plainRows<{ id: string; display_name: string; timezone: string }>(
    db.prepare("SELECT id, display_name, timezone FROM profiles WHERE role = 'guardian'").all()
  );

  let createdCount = 0;
  for (const g of guardians) {
    const localDate = getLocalDateInTimezone(now, g.timezone);
    const dueRows = plainRows<{
      id: string;
      label_snapshot: string;
      scheduled_time: string;
      scheduled_for_utc: string;
      snoozed_until_utc: string | null;
    }>(
      db
        .prepare(
          `SELECT id, label_snapshot, scheduled_time, scheduled_for_utc, snoozed_until_utc
           FROM dose_occurrences
           WHERE guardian_id = ? AND local_date = ? AND status = 'scheduled'`
        )
        .all(g.id, localDate)
    );

    const caregivers = plainRows<{ caregiver_id: string }>(
      db
        .prepare(
          `SELECT g.caregiver_id
           FROM guardian_sharing_grants g
           JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
           JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
           WHERE g.guardian_id = ? AND g.status = 'approved' AND g.share_medicines = 1`
        )
        .all(g.id)
    ).map((r) => r.caregiver_id);

    if (!caregivers.length) continue;

    for (const occ of dueRows) {
      const schedMs = Date.parse(occ.scheduled_for_utc);
      const snoozeMs = occ.snoozed_until_utc ? Date.parse(occ.snoozed_until_utc) : 0;
      if (Number.isNaN(schedMs)) continue;
      if (snoozeMs > nowMs) continue;
      if (nowMs <= schedMs + DOSE_OVERDUE_GRACE_MS) continue;

      for (const cgId of caregivers) {
        const notif = await createAndDispatchNotification({
          recipientId: cgId,
          guardianId: g.id,
          category: "medicines",
          priority: "routine",
          titleEn: `${g.display_name}: ${occ.label_snapshot} unconfirmed`,
          titleBn: `${g.display_name}: ${occ.label_snapshot} এখনো নিশ্চিত হয়নি`,
          bodyEn: `Scheduled for ${occ.scheduled_time} — no confirmation yet.`,
          bodyBn: `নির্ধারিত সময় ${occ.scheduled_time} — এখনো নিশ্চিত করা হয়নি।`,
          deepLink: `/caregiver?parent=${g.id}`,
          dedupeKey: `overdue:${occ.id}:${localDate}`,
          groupKey: `meds-overdue:${g.id}:${localDate}`,
        });
        if (notif) createdCount++;
      }
    }
  }

  return {
    overdueNotificationsCreated: createdCount,
    expiredLocationsPurged: Number(purged.changes ?? 0),
  };
}
