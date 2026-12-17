import crypto from "node:crypto";
import type {
  SosCoordinationEvent,
  SosCoordinationEventType,
} from "@/lib/domain/caregiver-types";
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
import {
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  getDbClient,
  parseJsonValue,
  type DbClient,
} from "./db";
import { createAndDispatchNotification } from "./push";
import { publishRealtimeEvent } from "./realtime";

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

async function getEmergencyRecipients(
  guardianId: string,
  client?: DbClient
): Promise<string[]> {
  const db = client ?? (await getDbClient());
  const rows = await db.queryAll<{ caregiver_id: string }>(
    `SELECT DISTINCT g.caregiver_id
     FROM guardian_sharing_grants g
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.guardian_id = ? AND g.status = 'approved' AND g.share_emergency = TRUE`,
    [guardianId]
  );
  return rows.map((r) => r.caregiver_id);
}

interface SosIncidentRow extends Record<string, unknown> {
  id: string;
  guardian_id: string;
  guardian_name?: string;
  guardian_relationship?: string;
  guardian_phone?: string;
  status: SosIncident["status"];
  is_test: number | boolean;
  triggered_at_utc: string;
  cancelled_at_utc: string | null;
  resolved_at_utc: string | null;
  resolved_by: string | null;
  saved_home_address_snapshot: string;
  blood_group_snapshot: string;
  allergies_snapshot: unknown;
  active_meds_snapshot: unknown;
  notified_recipient_count: number;
  active_responder_id?: string | null;
}

async function recordSosEvent(
  db: DbClient,
  input: {
    incidentId: string;
    actorId: string;
    eventType: SosCoordinationEventType;
    note?: string;
    targetUserId?: string | null;
    createdAtUtc?: string;
  }
): Promise<void> {
  await db.execute(
    `INSERT INTO sos_coordination_events (
      id, incident_id, actor_id, event_type, note, target_user_id, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      input.incidentId,
      input.actorId,
      input.eventType,
      (input.note ?? "").trim().slice(0, 280),
      input.targetUserId ?? null,
      input.createdAtUtc ?? new Date().toISOString(),
    ]
  );
}

async function hydrateSosIncident(
  row: SosIncidentRow,
  client?: DbClient
): Promise<SosIncident> {
  const db = client ?? (await getDbClient());
  const nowIso = new Date().toISOString();

  const locRow = await db.queryOne<{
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
    `SELECT * FROM sos_location_samples
     WHERE incident_id = ? AND expires_at_utc > ?
     ORDER BY captured_at_utc DESC LIMIT 1`,
    [row.id, nowIso]
  );

  const hrRow = await db.queryOne<{
    id: string;
    incident_id: string | null;
    guardian_id: string;
    bpm: number;
    source: "bluetooth_hr" | "manual";
    device_name: string;
    measured_at_utc: string;
  }>(
    `SELECT * FROM sos_heart_rate_samples
     WHERE (incident_id = ? OR guardian_id = ?)
     ORDER BY measured_at_utc DESC LIMIT 1`,
    [row.id, row.guardian_id]
  );

  const ackRows = await db.queryAll<{
    id: string;
    incident_id: string;
    caregiver_id: string;
    caregiver_name: string;
    caregiver_relationship: string;
    status: SosAcknowledgement["status"];
    note: string;
    created_at_utc: string;
  }>(
    `SELECT a.*, p.display_name AS caregiver_name, p.relationship_label AS caregiver_relationship
     FROM sos_acknowledgements a
     JOIN profiles p ON p.id = a.caregiver_id
     WHERE a.incident_id = ?
     ORDER BY a.created_at_utc ASC`,
    [row.id]
  );

  const coordRows = await db
    .queryAll<{
      id: string;
      incident_id: string;
      actor_id: string;
      actor_name: string;
      actor_relationship: string;
      event_type: SosCoordinationEventType;
      note: string;
      target_user_id: string | null;
      target_user_name: string | null;
      created_at_utc: string;
    }>(
      `SELECT e.*,
              a.full_name AS actor_name,
              a.relationship_label AS actor_relationship,
              t.full_name AS target_user_name
       FROM sos_coordination_events e
       JOIN profiles a ON a.id = e.actor_id
       LEFT JOIN profiles t ON t.id = e.target_user_id
       WHERE e.incident_id = ?
       ORDER BY e.created_at_utc ASC`,
      [row.id]
    )
    .catch(() => []);

  let activeResponderName: string | null = null;
  if (row.active_responder_id) {
    const resp = await db.queryOne<{ full_name: string }>(
      "SELECT full_name FROM profiles WHERE id = ?",
      [row.active_responder_id]
    );
    activeResponderName = resp?.full_name ?? null;
  }

  const coordinationEvents: SosCoordinationEvent[] = coordRows.map((c) => ({
    id: c.id,
    incidentId: c.incident_id,
    actorId: c.actor_id,
    actorName: c.actor_name,
    actorRelationship: c.actor_relationship,
    eventType: c.event_type,
    note: c.note,
    targetUserId: c.target_user_id,
    targetUserName: c.target_user_name,
    createdAtUtc: c.created_at_utc,
  }));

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
    allergiesSnapshot: parseJsonValue<string[]>(row.allergies_snapshot, []),
    activeMedsSnapshot: parseJsonValue<
      { label: string; genericName: string; dosage: string }[]
    >(row.active_meds_snapshot, []),
    notifiedRecipientCount: Number(row.notified_recipient_count),
    activeResponderId: row.active_responder_id ?? null,
    activeResponderName,
    coordinationEvents,
    latestLocation: locRow
      ? {
          id: locRow.id,
          incidentId: locRow.incident_id,
          guardianId: locRow.guardian_id,
          source: locRow.source,
          lat: Number(locRow.lat),
          lng: Number(locRow.lng),
          accuracyMeters:
            locRow.accuracy_meters === null
              ? null
              : Number(locRow.accuracy_meters),
          capturedAtUtc: locRow.captured_at_utc,
          expiresAtUtc: locRow.expires_at_utc,
        }
      : null,
    latestHeartRate: hrRow
      ? {
          id: hrRow.id,
          incidentId: hrRow.incident_id,
          guardianId: hrRow.guardian_id,
          bpm: Number(hrRow.bpm),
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

export async function getSosIncidentById(
  incidentId: string,
  client?: DbClient
): Promise<SosIncident | null> {
  const db = client ?? (await getDbClient());
  const row = await db.queryOne<SosIncidentRow>(
    `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
     FROM sos_incidents s
     JOIN profiles p ON p.id = s.guardian_id
     WHERE s.id = ?`,
    [incidentId]
  );
  return row ? hydrateSosIncident(row, db) : null;
}

export async function getActiveSosForGuardian(
  guardianId: string
): Promise<SosIncident | null> {
  const row = await dbQueryOne<SosIncidentRow>(
    `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
     FROM sos_incidents s
     JOIN profiles p ON p.id = s.guardian_id
     WHERE s.guardian_id = ? AND s.status = 'active'
     ORDER BY s.triggered_at_utc DESC LIMIT 1`,
    [guardianId]
  );
  return row ? hydrateSosIncident(row) : null;
}

export async function listRecentSosForGuardian(
  guardianId: string
): Promise<SosIncident[]> {
  const rows = await dbQueryAll<SosIncidentRow>(
    `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
     FROM sos_incidents s
     JOIN profiles p ON p.id = s.guardian_id
     WHERE s.guardian_id = ?
     ORDER BY s.triggered_at_utc DESC LIMIT 10`,
    [guardianId]
  );
  return Promise.all(rows.map((r) => hydrateSosIncident(r)));
}

export async function listActiveSosForCaregiver(
  caregiverId: string
): Promise<SosIncident[]> {
  const rows = await dbQueryAll<SosIncidentRow>(
    `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
     FROM sos_incidents s
     JOIN profiles p ON p.id = s.guardian_id
     JOIN guardian_sharing_grants g ON g.guardian_id = s.guardian_id AND g.caregiver_id = ?
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE s.status = 'active' AND s.is_test = FALSE AND g.status = 'approved' AND g.share_emergency = TRUE
     ORDER BY s.triggered_at_utc DESC`,
    [caregiverId]
  );
  return Promise.all(rows.map((r) => hydrateSosIncident(r)));
}

export async function listRecentSosForCaregiver(
  caregiverId: string
): Promise<SosIncident[]> {
  const rows = await dbQueryAll<SosIncidentRow>(
    `SELECT s.*, p.full_name AS guardian_name, p.relationship_label AS guardian_relationship, p.phone AS guardian_phone
     FROM sos_incidents s
     JOIN profiles p ON p.id = s.guardian_id
     JOIN guardian_sharing_grants g ON g.guardian_id = s.guardian_id AND g.caregiver_id = ?
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE s.is_test = FALSE AND g.status = 'approved' AND g.share_emergency = TRUE
     ORDER BY s.triggered_at_utc DESC LIMIT 10`,
    [caregiverId]
  );
  return Promise.all(rows.map((r) => hydrateSosIncident(r)));
}

export async function getLatestHeartRateForGuardian(
  guardianId: string
): Promise<SosHeartRateSample | null> {
  const row = await dbQueryOne<{
    id: string;
    incident_id: string | null;
    guardian_id: string;
    bpm: number;
    source: "bluetooth_hr" | "manual";
    device_name: string;
    measured_at_utc: string;
  }>(
    "SELECT * FROM sos_heart_rate_samples WHERE guardian_id = ? ORDER BY measured_at_utc DESC LIMIT 1",
    [guardianId]
  );
  if (!row) return null;
  return {
    id: row.id,
    incidentId: row.incident_id,
    guardianId: row.guardian_id,
    bpm: Number(row.bpm),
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

  const { incident, created, recipientIds } = await dbTransaction(
    async (tx) => {
      // Purge expired location samples
      await tx.execute(
        "DELETE FROM sos_location_samples WHERE expires_at_utc <= ?",
        [nowIso]
      );

      if (input.idempotencyKey) {
        const byKey = await tx.queryOne<{ id: string }>(
          "SELECT id FROM sos_incidents WHERE idempotency_key = ?",
          [input.idempotencyKey]
        );
        if (byKey) {
          const existing = await getSosIncidentById(byKey.id, tx);
          return {
            incident: existing!,
            created: false,
            recipientIds: [] as string[],
          };
        }
      }

      // Never create duplicate active incidents for the same Guardian!
      const existingActive = await tx.queryOne<{ id: string }>(
        "SELECT id FROM sos_incidents WHERE guardian_id = ? AND status = 'active' ORDER BY triggered_at_utc DESC LIMIT 1",
        [guardian.id]
      );
      if (existingActive) {
        const existing = await getSosIncidentById(existingActive.id, tx);
        return {
          incident: existing!,
          created: false,
          recipientIds: [] as string[],
        };
      }

      const recipients = input.isTest
        ? []
        : await getEmergencyRecipients(guardian.id, tx);

      const medSafety = await tx.queryOne<{
        blood_group: string;
        allergies: unknown;
        home_address: string;
      }>("SELECT * FROM medical_safety_profiles WHERE guardian_id = ?", [
        guardian.id,
      ]);

      const activeMedRows = await tx.queryAll<{
        label: string;
        generic_name: string;
        dosage: string;
      }>(
        "SELECT label, generic_name, dosage FROM medication_schedules WHERE guardian_id = ? AND active = TRUE",
        [guardian.id]
      );
      const activeMeds = activeMedRows.map((m) => ({
        label: m.label,
        genericName: m.generic_name,
        dosage: m.dosage,
      }));

      const allergiesJson =
        typeof medSafety?.allergies === "string"
          ? medSafety.allergies
          : JSON.stringify(medSafety?.allergies ?? []);

      const incidentId = crypto.randomUUID();
      await tx.execute(
        `INSERT INTO sos_incidents (
          id, guardian_id, status, is_test, triggered_at_utc, idempotency_key,
          saved_home_address_snapshot, blood_group_snapshot, allergies_snapshot,
          active_meds_snapshot, notified_recipient_count
        ) VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          incidentId,
          guardian.id,
          Boolean(input.isTest),
          nowIso,
          input.idempotencyKey ?? null,
          medSafety?.home_address ?? "",
          medSafety?.blood_group ?? "",
          allergiesJson,
          JSON.stringify(activeMeds),
          recipients.length,
        ]
      );

      await recordSosEvent(tx, {
        incidentId,
        actorId: guardian.id,
        eventType: "created",
        note: input.isTest ? "Test mode SOS created" : "Emergency SOS triggered",
        createdAtUtc: nowIso,
      });

      const createdIncident = await getSosIncidentById(incidentId, tx);
      return {
        incident: createdIncident!,
        created: true,
        recipientIds: recipients,
      };
    }
  );

  if (created && !input.isTest) {
    await publishRealtimeEvent([...recipientIds, guardian.id], "sos_triggered", {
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
        bodyEn:
          "SOS alert activated. Open Shongi immediately to view details and respond.",
        bodyBn:
          "জরুরি SOS পাঠানো হয়েছে। বিস্তারিত দেখতে ও সাড়া দিতে এখনই সঙ্গী খুলুন।",
        deepLink: `/caregiver?sos=${incident.id}`,
        dedupeKey: `sos:${incident.id}`,
      });
    }
  } else if (created && input.isTest) {
    await publishRealtimeEvent([guardian.id], "sos_triggered", {
      incidentId: incident.id,
      guardianId: guardian.id,
      isTest: true,
    });
  }

  return { incident, created };
}

export async function appendSosLocationSample(
  guardian: AuthProfile,
  incidentId: string,
  input: {
    source: "live_gps" | "last_known";
    lat: number;
    lng: number;
    accuracyMeters?: number | null;
    capturedAtUtc?: string;
  }
): Promise<SosLocationSample> {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only Guardians can report SOS location.", 403);
  }
  const inc = await dbQueryOne<{
    id: string;
    guardian_id: string;
    status: string;
    is_test: number | boolean;
  }>("SELECT * FROM sos_incidents WHERE id = ?", [incidentId]);
  if (!inc || inc.guardian_id !== guardian.id) {
    throw new AuthError("SOS incident not found.", 404);
  }
  if (inc.status !== "active") {
    throw new AuthError(
      "Cannot update location on a closed SOS incident.",
      409
    );
  }

  const now = new Date();
  const captured = input.capturedAtUtc || now.toISOString();
  const expires = new Date(now.getTime() + LOCATION_TTL_MS).toISOString();
  const id = crypto.randomUUID();

  await dbExecute(
    `INSERT INTO sos_location_samples (
      id, incident_id, guardian_id, source, lat, lng, accuracy_meters, captured_at_utc, expires_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      incidentId,
      guardian.id,
      input.source,
      input.lat,
      input.lng,
      input.accuracyMeters ?? null,
      captured,
      expires,
    ]
  );

  if (!inc.is_test) {
    const recipients = await getEmergencyRecipients(guardian.id);
    await publishRealtimeEvent(
      [...recipients, guardian.id],
      "sos_location_updated",
      {
        incidentId,
        guardianId: guardian.id,
        lat: input.lat,
        lng: input.lng,
        accuracyMeters: input.accuracyMeters ?? null,
        capturedAtUtc: captured,
        source: input.source,
      }
    );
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

export async function recordHeartRateSample(
  guardian: AuthProfile,
  input: {
    incidentId?: string | null;
    bpm: number;
    source: "bluetooth_hr" | "manual";
    deviceName?: string;
    measuredAtUtc?: string;
  }
): Promise<SosHeartRateSample> {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only Guardians can log heart rate.", 403);
  }
  const id = crypto.randomUUID();
  const measured = input.measuredAtUtc || new Date().toISOString();
  const bpm = Math.max(25, Math.min(250, Math.round(input.bpm)));

  if (input.incidentId) {
    const inc = await dbQueryOne<{
      guardian_id: string;
      is_test: number | boolean;
    }>("SELECT guardian_id, is_test FROM sos_incidents WHERE id = ?", [
      input.incidentId,
    ]);
    if (!inc || inc.guardian_id !== guardian.id) {
      throw new AuthError("SOS incident not found.", 404);
    }
    await dbExecute(
      `INSERT INTO sos_heart_rate_samples (
        id, incident_id, guardian_id, bpm, source, device_name, measured_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.incidentId,
        guardian.id,
        bpm,
        input.source,
        (input.deviceName ?? "").trim(),
        measured,
      ]
    );
    if (!inc.is_test) {
      const recipients = await getEmergencyRecipients(guardian.id);
      await publishRealtimeEvent(
        [...recipients, guardian.id],
        "sos_hr_updated",
        {
          incidentId: input.incidentId,
          guardianId: guardian.id,
          bpm,
          source: input.source,
          measuredAtUtc: measured,
        }
      );
    }
  } else {
    await dbExecute(
      `INSERT INTO sos_heart_rate_samples (
        id, incident_id, guardian_id, bpm, source, device_name, measured_at_utc
      ) VALUES (?, NULL, ?, ?, ?, ?, ?)`,
      [
        id,
        guardian.id,
        bpm,
        input.source,
        (input.deviceName ?? "").trim(),
        measured,
      ]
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
  const inc = await dbQueryOne<{
    id: string;
    guardian_id: string;
    status: string;
    is_test: number | boolean;
  }>("SELECT * FROM sos_incidents WHERE id = ?", [incidentId]);
  if (!inc) throw new AuthError("SOS incident not found.", 404);
  if (inc.status !== "active") {
    throw new AuthError("SOS incident is no longer active.", 409);
  }

  const hasGrant = await dbQueryOne<Record<string, unknown>>(
    `SELECT 1 AS ok FROM guardian_sharing_grants g
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved' AND g.share_emergency = TRUE`,
    [inc.guardian_id, caregiver.id]
  );
  if (!hasGrant) {
    throw new AuthError(
      "Emergency consent is not active for this Guardian.",
      403
    );
  }

  const nowIso = new Date().toISOString();
  const ackStatus = input.status ?? "responding";
  await dbExecute(
    `INSERT INTO sos_acknowledgements (id, incident_id, caregiver_id, status, note, created_at_utc)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (incident_id, caregiver_id) DO UPDATE SET
       status = excluded.status, note = excluded.note`,
    [
      crypto.randomUUID(),
      incidentId,
      caregiver.id,
      ackStatus,
      (input.note ?? "").trim(),
      nowIso,
    ]
  );

  // Record coordination event alongside acknowledgement (real identity always preserved)
  const db = await getDbClient();
  await recordSosEvent(db, {
    incidentId,
    actorId: caregiver.id,
    eventType: "acknowledged",
    note: input.note || ackStatus,
    createdAtUtc: nowIso,
  });

  // Acknowledgement alone MUST NOT close the incident!
  const recipients = await getEmergencyRecipients(inc.guardian_id);
  await publishRealtimeEvent(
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

  return (await getSosIncidentById(incidentId))!;
}

export async function cancelSosIncident(
  guardian: AuthProfile,
  incidentId: string
): Promise<SosIncident> {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only the Guardian can cancel an accidental SOS.", 403);
  }
  const inc = await dbQueryOne<{
    id: string;
    guardian_id: string;
    status: string;
    is_test: number | boolean;
  }>("SELECT * FROM sos_incidents WHERE id = ?", [incidentId]);
  if (!inc || inc.guardian_id !== guardian.id) {
    throw new AuthError("SOS incident not found.", 404);
  }
  if (inc.status === "cancelled") return (await getSosIncidentById(incidentId))!;
  if (inc.status === "resolved") {
    throw new AuthError("Incident has already been resolved.", 409);
  }

  const nowIso = new Date().toISOString();
  await dbExecute(
    "UPDATE sos_incidents SET status = 'cancelled', cancelled_at_utc = ? WHERE id = ?",
    [nowIso, incidentId]
  );
  await recordSosEvent(await getDbClient(), {
    incidentId,
    actorId: guardian.id,
    eventType: "cancelled",
    note: "Cancelled by parent",
    createdAtUtc: nowIso,
  });
  // Immediately purge temporary live GPS coordinates on cancellation
  await dbExecute("DELETE FROM sos_location_samples WHERE incident_id = ?", [
    incidentId,
  ]);

  if (!inc.is_test) {
    const recipients = await getEmergencyRecipients(guardian.id);
    await publishRealtimeEvent(
      [...recipients, guardian.id],
      "sos_cancelled",
      {
        incidentId,
        guardianId: guardian.id,
      }
    );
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
    await publishRealtimeEvent([guardian.id], "sos_cancelled", {
      incidentId,
      guardianId: guardian.id,
      isTest: true,
    });
  }

  return (await getSosIncidentById(incidentId))!;
}

export async function resolveSosIncident(
  actor: AuthProfile,
  incidentId: string
): Promise<SosIncident> {
  const inc = await dbQueryOne<{
    id: string;
    guardian_id: string;
    status: string;
    is_test: number | boolean;
  }>("SELECT * FROM sos_incidents WHERE id = ?", [incidentId]);
  if (!inc) throw new AuthError("SOS incident not found.", 404);

  if (actor.role === "guardian") {
    if (inc.guardian_id !== actor.id) throw new AuthError("Forbidden", 403);
  } else {
    const hasGrant = await dbQueryOne<Record<string, unknown>>(
      `SELECT 1 AS ok FROM guardian_sharing_grants g
       JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
       JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
       WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved' AND g.share_emergency = TRUE`,
      [inc.guardian_id, actor.id]
    );
    if (!hasGrant) throw new AuthError("Emergency consent required.", 403);
  }

  if (inc.status !== "active") return (await getSosIncidentById(incidentId))!;

  const nowIso = new Date().toISOString();
  await dbExecute(
    "UPDATE sos_incidents SET status = 'resolved', resolved_at_utc = ?, resolved_by = ? WHERE id = ?",
    [nowIso, actor.id, incidentId]
  );
  await recordSosEvent(await getDbClient(), {
    incidentId,
    actorId: actor.id,
    eventType: "resolved",
    note: "Marked resolved",
    createdAtUtc: nowIso,
  });
  // Stop & expire precise location retention once resolved
  await dbExecute("DELETE FROM sos_location_samples WHERE incident_id = ?", [
    incidentId,
  ]);

  if (!inc.is_test) {
    const recipients = await getEmergencyRecipients(inc.guardian_id);
    await publishRealtimeEvent(
      [...recipients, inc.guardian_id],
      "sos_resolved",
      {
        incidentId,
        guardianId: inc.guardian_id,
        resolvedBy: actor.id,
      }
    );
  } else {
    await publishRealtimeEvent([inc.guardian_id], "sos_resolved", {
      incidentId,
      guardianId: inc.guardian_id,
      isTest: true,
    });
  }

  return (await getSosIncidentById(incidentId))!;
}

/**
 * Atomic multi-sibling SOS coordination:
 * - responder_accepted: compare-and-set active_responder_id so competing siblings cannot overwrite each other!
 * - contact_attempt / confirmed_contact / local_help_requested: timestamped audit events
 * - handover_requested / handover_accepted: explicit responder transfer with full event history
 */
export async function coordinateSosIncident(
  caregiver: AuthProfile,
  incidentId: string,
  input: {
    action:
      | "responder_accepted"
      | "contact_attempt"
      | "confirmed_contact"
      | "local_help_requested"
      | "handover_requested"
      | "handover_accepted";
    note?: string;
    targetUserId?: string | null;
  }
): Promise<SosIncident> {
  if (caregiver.role !== "caregiver") {
    throw new AuthError("Only approved Caregivers can coordinate SOS responses.", 403);
  }

  const nowIso = new Date().toISOString();

  const guardianId = await dbTransaction(async (tx) => {
    const inc = await tx.queryOne<{
      id: string;
      guardian_id: string;
      status: string;
      is_test: number | boolean;
      active_responder_id: string | null;
    }>("SELECT * FROM sos_incidents WHERE id = ?", [incidentId]);

    if (!inc || inc.is_test) {
      throw new AuthError("SOS incident not found.", 404);
    }
    if (inc.status !== "active") {
      throw new AuthError("This SOS incident is no longer active.", 409);
    }

    const hasGrant = await tx.queryOne<Record<string, unknown>>(
      `SELECT 1 AS ok FROM guardian_sharing_grants g
       JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
       JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
       WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved' AND g.share_emergency = TRUE`,
      [inc.guardian_id, caregiver.id]
    );
    if (!hasGrant) {
      throw new AuthError("Emergency sharing consent required.", 403);
    }

    if (input.action === "responder_accepted") {
      // Atomic compare-and-set: only claim if currently unassigned or already owned by self
      if (inc.active_responder_id && inc.active_responder_id !== caregiver.id) {
        const currentOwner = await tx.queryOne<{ full_name: string }>(
          "SELECT full_name FROM profiles WHERE id = ?",
          [inc.active_responder_id]
        );
        throw new AuthError(
          `${currentOwner?.full_name || "Another family member"} is already leading this SOS response. Use Handover if taking over.`,
          409,
          "RESPONDER_ALREADY_ASSIGNED"
        );
      }

      const upd = await tx.execute(
        `UPDATE sos_incidents
         SET active_responder_id = ?
         WHERE id = ? AND status = 'active'
           AND (active_responder_id IS NULL OR active_responder_id = ?)`,
        [caregiver.id, incidentId, caregiver.id]
      );
      if (upd.rowCount === 0) {
        throw new AuthError(
          "Another responder accepted this SOS just moments ago.",
          409,
          "RESPONDER_ALREADY_ASSIGNED"
        );
      }

      await tx.execute(
        `INSERT INTO sos_acknowledgements (id, incident_id, caregiver_id, status, note, created_at_utc)
         VALUES (?, ?, ?, 'responding', ?, ?)
         ON CONFLICT (incident_id, caregiver_id) DO UPDATE SET
           status = 'responding', note = excluded.note`,
        [
          crypto.randomUUID(),
          incidentId,
          caregiver.id,
          (input.note ?? "Leading response").trim(),
          nowIso,
        ]
      );
    } else if (input.action === "handover_accepted") {
      await tx.execute(
        "UPDATE sos_incidents SET active_responder_id = ? WHERE id = ? AND status = 'active'",
        [caregiver.id, incidentId]
      );
      await tx.execute(
        `INSERT INTO sos_acknowledgements (id, incident_id, caregiver_id, status, note, created_at_utc)
         VALUES (?, ?, ?, 'responding', ?, ?)
         ON CONFLICT (incident_id, caregiver_id) DO UPDATE SET
           status = 'responding', note = excluded.note`,
        [
          crypto.randomUUID(),
          incidentId,
          caregiver.id,
          (input.note ?? "Took over response").trim(),
          nowIso,
        ]
      );
    }

    await recordSosEvent(tx, {
      incidentId,
      actorId: caregiver.id,
      eventType: input.action,
      note: input.note,
      targetUserId: input.targetUserId ?? null,
      createdAtUtc: nowIso,
    });

    return inc.guardian_id;
  });

  const recipients = await getEmergencyRecipients(guardianId);
  await publishRealtimeEvent([...recipients, guardianId], "sos_coordinated", {
    incidentId,
    guardianId,
    actorId: caregiver.id,
    actorName: caregiver.fullName,
    action: input.action,
  });

  return (await getSosIncidentById(incidentId))!;
}

export async function sendCaregiverNudge(
  caregiver: AuthProfile,
  input: { guardianId: string; presetKey: NudgePresetKey }
): Promise<{ nudge: CaregiverNudge; deferredForQuietHours: boolean }> {
  if (caregiver.role !== "caregiver") {
    throw new AuthError("Only Caregivers can send gentle nudges.", 403);
  }

  const grant = await dbQueryOne<{
    pool_id: string;
    parent_facing_nickname: string | null;
  }>(
    `SELECT g.pool_id, g.parent_facing_nickname
     FROM guardian_sharing_grants g
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved'`,
    [input.guardianId, caregiver.id]
  );
  if (!grant) {
    throw new AuthError(
      "Guardian approval required before sending reminders.",
      403
    );
  }
  const parentFacingName =
    (grant.parent_facing_nickname ?? "").trim() || caregiver.displayName;

  // Rate limit nudges per caregiver->guardian pair (max 3 per hour)
  const rl = await checkRateLimit(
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

  const guardianProfile = await dbQueryOne<{ timezone: string }>(
    "SELECT timezone FROM profiles WHERE id = ?",
    [input.guardianId]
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

  await dbExecute(
    `INSERT INTO caregiver_nudges (
      id, pool_id, guardian_id, sender_id, preset_key, message_en, message_bn, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      grant.pool_id,
      input.guardianId,
      caregiver.id,
      input.presetKey,
      preset.en,
      preset.bn,
      nowIso,
    ]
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
  const siblingRows = await dbQueryAll<{ caregiver_id: string }>(
    "SELECT caregiver_id FROM guardian_sharing_grants WHERE guardian_id = ? AND status = 'approved'",
    [input.guardianId]
  );
  const siblingIds = siblingRows.map((r) => r.caregiver_id);

  await publishRealtimeEvent([...siblingIds, input.guardianId], "nudge_sent", {
    guardianId: input.guardianId,
    nudgeId: id,
    senderName: caregiver.displayName,
  });

  if (!quietNow) {
    await createAndDispatchNotification({
      recipientId: input.guardianId,
      category: "nudges",
      priority: "routine",
      titleEn: `${parentFacingName} sent you a message`,
      titleBn: `${parentFacingName} আপনাকে একটি বার্তা পাঠিয়েছেন`,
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
  const row = await dbQueryOne<{
    id: string;
    pool_id: string;
    guardian_id: string;
    sender_id: string;
    preset_key: string;
    message_en: string;
    message_bn: string;
    created_at_utc: string;
  }>("SELECT * FROM caregiver_nudges WHERE id = ? AND guardian_id = ?", [
    nudgeId,
    guardian.id,
  ]);
  if (!row) throw new AuthError("Reminder not found.", 404);

  const nowIso = new Date().toISOString();
  const note = (input.note ?? "").trim();
  await dbExecute(
    "UPDATE caregiver_nudges SET response_key = ?, response_note = ?, responded_at_utc = ? WHERE id = ?",
    [input.responseKey, note, nowIso, nudgeId]
  );

  const sender = await dbQueryOne<{
    display_name: string;
    relationship_label: string;
  }>("SELECT display_name, relationship_label FROM profiles WHERE id = ?", [
    row.sender_id,
  ]);

  const siblingRows = await dbQueryAll<{ caregiver_id: string }>(
    "SELECT caregiver_id FROM guardian_sharing_grants WHERE guardian_id = ? AND status = 'approved'",
    [guardian.id]
  );
  const siblingIds = siblingRows.map((r) => r.caregiver_id);

  await publishRealtimeEvent([...siblingIds, guardian.id], "nudge_responded", {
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
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  // 1. Purge expired SOS GPS samples
  const purged = await dbExecute(
    "DELETE FROM sos_location_samples WHERE expires_at_utc <= ?",
    [nowIso]
  );

  // 2. Scan guardians and check unconfirmed doses past grace window
  const guardians = await dbQueryAll<{
    id: string;
    display_name: string;
    timezone: string;
  }>("SELECT id, display_name, timezone FROM profiles WHERE role = 'guardian'");

  let createdCount = 0;
  for (const g of guardians) {
    const localDate = getLocalDateInTimezone(now, g.timezone);
    const dueRows = await dbQueryAll<{
      id: string;
      label_snapshot: string;
      scheduled_time: string;
      scheduled_for_utc: string;
      snoozed_until_utc: string | null;
    }>(
      `SELECT id, label_snapshot, scheduled_time, scheduled_for_utc, snoozed_until_utc
       FROM dose_occurrences
       WHERE guardian_id = ? AND local_date = ? AND status = 'scheduled'`,
      [g.id, localDate]
    );

    const caregiverRows = await dbQueryAll<{ caregiver_id: string }>(
      `SELECT g.caregiver_id
       FROM guardian_sharing_grants g
       JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
       JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
       WHERE g.guardian_id = ? AND g.status = 'approved' AND g.share_medicines = TRUE`,
      [g.id]
    );
    const caregivers = caregiverRows.map((r) => r.caregiver_id);

    if (!caregivers.length) continue;

    for (const occ of dueRows) {
      const schedMs = Date.parse(occ.scheduled_for_utc);
      const snoozeMs = occ.snoozed_until_utc
        ? Date.parse(occ.snoozed_until_utc)
        : 0;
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
    expiredLocationsPurged: purged.rowCount,
  };
}
