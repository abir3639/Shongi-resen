/**
 * Shongi 2 — Unified Server-Side Medicines, Osudh Chokh Vault, Course Tracker,
 * Smart Inventory, Bazar Refill, Family Voice Reminders & History Service.
 *
 * Strictly enforces:
 * - Patient ownership & approved guardian_sharing_grants (share_medicines = true)
 * - Private prescription document access (zero public URLs)
 * - Explicit human review before deterministic server schedule activation
 * - Transaction-safe inventory updates & Bazar refill coordination
 * - Audit trail for sensitive prescription, schedule & inventory changes
 */

import crypto from "node:crypto";
import type {
  ExtendedMedicationSchedule,
  FollowUpAppointmentRecord,
  MedicineCourseStatus,
  MedicineCourseTrackerSummary,
  MedicineDurationType,
  MedicineHistoryPoint,
  MedicineHistoryReport,
  MedicineInventoryRecord,
  MedicineInventoryTransaction,
  MedicineNotificationSettings,
  MedicineQuantityUnit,
  MedicineRefillRequest,
  MedicinesHubPayload,
  MedicineScheduleType,
  MedicineVoiceReminder,
  PageQualityReport,
  PrescriptionComparisonResult,
  PrescriptionInvestigationRecord,
  PrescriptionMedicineRecord,
  PrescriptionPageRecord,
  PrescriptionRecord,
  PrescriptionReviewStatus,
  SourceBoundingBox,
} from "@/lib/domain/medicine-types";
import type { AuthProfile, DoseCorrection, DoseOccurrence } from "@/lib/domain/types";
import {
  evaluateMedicineReviewSafety,
  parseBangladeshiPrescriptionText,
} from "@/lib/medicines/bd-rx-parser";
import { comparePrescriptions } from "@/lib/medicines/comparison";
import {
  addDaysToIsoDate,
  buildDeterministicSchedulePreview,
  diffDaysInclusive,
} from "@/lib/medicines/scheduler";
import {
  deriveDoseState,
  getLastNDatesInTimezone,
  getLocalDateInTimezone,
  normalizeTimezone,
} from "@/lib/timezone";
import {
  getPrescriptionAiProvider,
  type DocumentPageInput,
} from "./ai-prescription-provider";
import { AuthError } from "./auth";
import {
  ensureDoseOccurrencesForDate,
  getApprovedCaregiversForGuardian,
  listDoseOccurrencesForDate,
} from "./care-service";
import {
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  parseJsonValue,
} from "./db";
import { createAndDispatchNotification } from "./push";
import { publishRealtimeEvent } from "./realtime";

const ALLOWED_RX_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const ALLOWED_AUDIO_PREFIXES = [
  "data:audio/webm",
  "data:audio/mp4",
  "data:audio/ogg",
  "data:audio/mpeg",
  "data:audio/wav",
];

function validatePrescriptionDataUrl(
  dataUrl: string,
  declaredMime?: string
): { mimeType: string; base64Data: string; normalizedDataUrl: string } {
  const trimmed = dataUrl.trim();
  const match = trimmed.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new AuthError(
      "Unsupported file format. Please upload a JPG, PNG, WebP, or PDF prescription.",
      400
    );
  }
  const mime = (declaredMime || match[1]).toLowerCase();
  if (!ALLOWED_RX_MIMES.has(mime)) {
    throw new AuthError(
      "Unsupported file type. Supported formats: JPG, PNG, WebP, and PDF.",
      400
    );
  }
  const base64Data = match[2].replace(/\s+/g, "");
  const approxBytes = Math.ceil((base64Data.length * 3) / 4);
  if (approxBytes > 5_200_000) {
    throw new AuthError(
      "File is too large (maximum 5 MB per page). Please compress or retake the photo.",
      400
    );
  }
  const normalizedMime = mime === "image/jpg" ? "image/jpeg" : mime;
  return {
    mimeType: normalizedMime,
    base64Data,
    normalizedDataUrl: `data:${normalizedMime};base64,${base64Data}`,
  };
}

function validateVoiceDataUrl(dataUrl: string): string {
  const trimmed = dataUrl.trim();
  if (!ALLOWED_AUDIO_PREFIXES.some((p) => trimmed.startsWith(p))) {
    throw new AuthError("Unsupported audio format for voice reminder.", 400);
  }
  if (trimmed.length > 2_600_000) {
    throw new AuthError("Voice recording is too long (max ~2 MB).", 400);
  }
  return trimmed;
}

export async function recordMedicineAudit(input: {
  patientId: string;
  actorId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  summary: string;
}): Promise<void> {
  await dbExecute(
    `INSERT INTO medicine_audit_events (id, patient_id, actor_id, event_type, entity_type, entity_id, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      input.patientId,
      input.actorId,
      input.eventType,
      input.entityType,
      input.entityId,
      input.summary.slice(0, 320),
      new Date().toISOString(),
    ]
  );
}

/**
 * Resolves and strictly authorizes the target patient (Guardian) for a signed-in viewer.
 * - Guardians always operate on their own records.
 * - Caregivers MUST have an approved guardian_sharing_grant with share_medicines = true.
 */
export async function resolveAuthorizedMedicinePatient(
  viewer: AuthProfile,
  requestedPatientId?: string | null
): Promise<{
  patientId: string;
  patientName: string;
  patientFullName: string;
  patientTimezone: string;
  viewerRole: "guardian" | "caregiver";
  isSelf: boolean;
}> {
  if (viewer.role === "guardian") {
    if (requestedPatientId && requestedPatientId !== viewer.id) {
      throw new AuthError(
        "Guardians can only access their own medicine records.",
        403
      );
    }
    return {
      patientId: viewer.id,
      patientName: viewer.displayName,
      patientFullName: viewer.fullName || viewer.displayName,
      patientTimezone: normalizeTimezone(viewer.timezone),
      viewerRole: "guardian",
      isSelf: true,
    };
  }

  // Caregiver path: verify approved medicines grant
  if (!requestedPatientId) {
    const firstGrant = await dbQueryOne<{
      guardian_id: string;
      display_name: string;
      full_name: string;
      timezone: string;
    }>(
      `SELECT g.guardian_id, p.display_name, p.full_name, p.timezone
       FROM guardian_sharing_grants g
       JOIN profiles p ON p.id = g.guardian_id
       WHERE g.caregiver_id = ? AND g.status = 'approved' AND g.share_medicines = TRUE
       ORDER BY g.approved_at DESC
       LIMIT 1`,
      [viewer.id]
    );
    if (!firstGrant) {
      throw new AuthError(
        "No connected parent has shared medicine access with you yet.",
        403
      );
    }
    return {
      patientId: firstGrant.guardian_id,
      patientName: firstGrant.display_name,
      patientFullName: firstGrant.full_name || firstGrant.display_name,
      patientTimezone: normalizeTimezone(firstGrant.timezone),
      viewerRole: "caregiver",
      isSelf: false,
    };
  }

  const grant = await dbQueryOne<{
    guardian_id: string;
    display_name: string;
    full_name: string;
    timezone: string;
  }>(
    `SELECT g.guardian_id, p.display_name, p.full_name, p.timezone
     FROM guardian_sharing_grants g
     JOIN profiles p ON p.id = g.guardian_id
     WHERE g.guardian_id = ? AND g.caregiver_id = ?
       AND g.status = 'approved' AND g.share_medicines = TRUE
     LIMIT 1`,
    [requestedPatientId, viewer.id]
  );

  if (!grant) {
    throw new AuthError(
      "You do not have active permission to view or manage this parent's medicines.",
      403
    );
  }

  return {
    patientId: grant.guardian_id,
    patientName: grant.display_name,
    patientFullName: grant.full_name || grant.display_name,
    patientTimezone: normalizeTimezone(grant.timezone),
    viewerRole: "caregiver",
    isSelf: false,
  };
}

export async function listExtendedMedicationSchedules(
  patientId: string
): Promise<ExtendedMedicationSchedule[]> {
  const rows = await dbQueryAll<{
    id: string;
    guardian_id: string;
    label: string;
    generic_name: string;
    dosage: string;
    instructions: string;
    reminder_time: string;
    strip_image: string;
    child_voice_script_bn: string;
    recorded_audio_url: string | null;
    active: number | boolean;
    created_at: string;
    strength_value: string | null;
    strength_unit: string | null;
    dosage_form: string | null;
    food_instruction: string | null;
    schedule_type: string | null;
    weekdays_json: string | number[] | null;
    interval_hours: number | null;
    start_date: string | null;
    end_date: string | null;
    duration_value: number | null;
    duration_unit: string | null;
    duration_type: string | null;
    prescription_id: string | null;
    prescription_medicine_id: string | null;
    dose_quantity_num: number | null;
    dose_quantity_unit: string | null;
    skip_elapsed_on_start: number | boolean | null;
    course_status: string | null;
    course_notes: string | null;
  }>(
    `SELECT * FROM medication_schedules
     WHERE guardian_id = ? AND active = TRUE
     ORDER BY reminder_time ASC, created_at ASC`,
    [patientId]
  );

  return rows.map((r) => ({
    id: r.id,
    guardianId: r.guardian_id,
    label: r.label,
    genericName: r.generic_name,
    dosage: r.dosage,
    instructions: r.instructions,
    reminderTime: r.reminder_time,
    stripImage: r.strip_image,
    childVoiceScriptBn: r.child_voice_script_bn,
    recordedAudioUrl: r.recorded_audio_url,
    active: Boolean(r.active),
    createdAt: r.created_at,
    strengthValue: r.strength_value ?? null,
    strengthUnit: r.strength_unit ?? null,
    dosageForm: r.dosage_form ?? null,
    foodInstruction: r.food_instruction ?? null,
    scheduleType: (r.schedule_type as MedicineScheduleType) || "daily",
    weekdays: parseJsonValue<number[] | null>(r.weekdays_json, null),
    intervalHours: r.interval_hours ?? null,
    startDate: r.start_date ? String(r.start_date).slice(0, 10) : null,
    endDate: r.end_date ? String(r.end_date).slice(0, 10) : null,
    durationValue: r.duration_value ?? null,
    durationUnit: (r.duration_unit as "days" | "weeks" | "months" | null) ?? null,
    durationType: (r.duration_type as MedicineDurationType) || "ongoing",
    prescriptionId: r.prescription_id ?? null,
    prescriptionMedicineId: r.prescription_medicine_id ?? null,
    doseQuantityNum:
      r.dose_quantity_num !== null && r.dose_quantity_num !== undefined
        ? Number(r.dose_quantity_num)
        : null,
    doseQuantityUnit: r.dose_quantity_unit ?? null,
    skipElapsedOnStart: Boolean(r.skip_elapsed_on_start),
    courseStatus: (r.course_status as MedicineCourseStatus) || "active",
    courseNotes: r.course_notes ?? "",
  }));
}

export function computeScheduleGroupKey(sched: {
  prescriptionMedicineId?: string | null;
  label: string;
  strengthValue?: string | null;
  strengthUnit?: string | null;
}): string {
  if (sched.prescriptionMedicineId) return `rxm:${sched.prescriptionMedicineId}`;
  const cleanName = sched.label.toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]+/g, "-");
  const cleanStr = `${sched.strengthValue ?? ""}${sched.strengthUnit ?? ""}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
  return `med:${cleanName}:${cleanStr}`;
}

export async function buildMedicineCoursesSummary(
  patientId: string,
  schedules: ExtendedMedicationSchedule[],
  localDate: string
): Promise<MedicineCourseTrackerSummary[]> {
  if (schedules.length === 0) return [];

  const allOccs = await dbQueryAll<{
    id: string;
    schedule_id: string | null;
    local_date: string;
    scheduled_time: string;
    scheduled_for_utc: string;
    status: "scheduled" | "taken" | "skipped";
    snoozed_until_utc: string | null;
  }>(
    `SELECT id, schedule_id, local_date, scheduled_time, scheduled_for_utc, status, snoozed_until_utc
     FROM dose_occurrences
     WHERE guardian_id = ?
     ORDER BY local_date ASC, scheduled_time ASC`,
    [patientId]
  );

  const grouped = new Map<string, ExtendedMedicationSchedule[]>();
  for (const s of schedules) {
    const key = computeScheduleGroupKey(s);
    const list = grouped.get(key) ?? [];
    list.push(s);
    grouped.set(key, list);
  }

  const nowMs = Date.now();
  const summaries: MedicineCourseTrackerSummary[] = [];

  for (const [courseKey, group] of grouped.entries()) {
    const primary = group[0];
    const ids = new Set(group.map((g) => g.id));
    const reminderTimes = Array.from(new Set(group.map((g) => g.reminderTime))).sort();
    const occs = allOccs.filter((o) => o.schedule_id && ids.has(o.schedule_id));

    let recorded = 0;
    let skipped = 0;
    let unconfirmedPast = 0;
    const recentCells: MedicineCourseTrackerSummary["recentCells"] = [];

    for (const o of occs) {
      const occDate = String(o.local_date).slice(0, 10);
      const slotMs = Date.parse(o.scheduled_for_utc);
      if (o.status === "taken") {
        recorded++;
        recentCells.push({
          localDate: occDate,
          scheduledTime: o.scheduled_time,
          state: "recorded",
        });
      } else if (o.status === "skipped") {
        skipped++;
        recentCells.push({
          localDate: occDate,
          scheduledTime: o.scheduled_time,
          state: "skipped",
        });
      } else if (occDate < localDate || slotMs < nowMs - 30 * 60_000) {
        unconfirmedPast++;
        recentCells.push({
          localDate: occDate,
          scheduledTime: o.scheduled_time,
          state: "unconfirmed",
        });
      } else {
        recentCells.push({
          localDate: occDate,
          scheduledTime: o.scheduled_time,
          state: "upcoming",
        });
      }
    }

    const startDate = primary.startDate;
    const endDate = primary.endDate;
    let totalDays: number | null = null;
    let currentDay: number | null = null;
    let remainingDays: number | null = null;
    let courseEnded = false;
    let scheduledDosesTotal: number | null = null;
    let upcomingDosesCount: number | null = null;

    if (startDate && endDate && primary.durationType !== "ongoing" && primary.durationType !== "as_needed") {
      totalDays = Math.max(1, diffDaysInclusive(startDate, endDate));
      if (localDate < startDate) {
        currentDay = 0;
        remainingDays = totalDays;
      } else if (localDate > endDate) {
        currentDay = totalDays;
        remainingDays = 0;
        courseEnded = true;
      } else {
        currentDay = diffDaysInclusive(startDate, localDate);
        remainingDays = Math.max(0, totalDays - currentDay);
      }

      if (primary.scheduleType !== "as_needed") {
        const preview = buildDeterministicSchedulePreview({
          medicineName: primary.label,
          scheduleType: primary.scheduleType,
          startDate,
          durationType: primary.durationType,
          durationValue: primary.durationValue,
          durationUnit: primary.durationUnit,
          reminderTimes,
          weekdays: primary.weekdays,
          intervalHours: primary.intervalHours,
          timezone: "Asia/Dhaka",
          skipElapsedOnStart: primary.skipElapsedOnStart,
        });
        scheduledDosesTotal = preview.totalScheduledOccurrences;
        if (scheduledDosesTotal !== null) {
          upcomingDosesCount = Math.max(
            0,
            scheduledDosesTotal - recorded - skipped - unconfirmedPast
          );
          // Append future blister cells for visual course progress
          const neededFuture = Math.min(14, upcomingDosesCount);
          for (let i = 0; i < neededFuture; i++) {
            recentCells.push({
              localDate: addDaysToIsoDate(localDate, Math.floor(i / Math.max(1, reminderTimes.length)) + 1),
              scheduledTime: reminderTimes[i % Math.max(1, reminderTimes.length)] || "08:00",
              state: "future",
            });
          }
        }
      }
    }

    const strengthLabel = [primary.strengthValue, primary.strengthUnit]
      .filter(Boolean)
      .join(" ");

    summaries.push({
      courseKey,
      primaryScheduleId: primary.id,
      scheduleIds: group.map((g) => g.id),
      medicineName: primary.label,
      genericName: primary.genericName,
      strengthLabel,
      dosageForm: primary.dosageForm || "Tablet",
      foodInstruction: primary.foodInstruction || primary.instructions || "",
      reminderTimes,
      scheduleType: primary.scheduleType,
      durationType: primary.durationType,
      durationValue: primary.durationValue,
      durationUnit: primary.durationUnit,
      startDate,
      endDate,
      currentDay,
      totalDays,
      remainingDays,
      courseEnded,
      courseStatus: primary.courseStatus,
      scheduledDosesTotal,
      recordedDosesCount: recorded,
      unconfirmedPastDosesCount: unconfirmedPast,
      skippedDosesCount: skipped,
      upcomingDosesCount,
      prescriptionId: primary.prescriptionId,
      recentCells: recentCells.slice(-18),
    });
  }

  return summaries;
}

// ============================================================================
// Prescriptions Vault, Osudh Chokh Scanning & Review Workflow
// ============================================================================

async function hydratePrescriptionRow(
  rx: Record<string, unknown>
): Promise<PrescriptionRecord> {
  const rxId = String(rx.id);
  const [uploader, pageRows, medRows, invRows, fuRows] = await Promise.all([
    dbQueryOne<{ display_name: string }>(
      "SELECT display_name FROM profiles WHERE id = ?",
      [rx.uploaded_by_id]
    ),
    dbQueryAll<{
      id: string;
      prescription_id: string;
      page_number: number;
      mime_type: string;
      file_name: string;
      processed_data_url: string | null;
      width: number | null;
      height: number | null;
      quality_report_json: string | PageQualityReport | null;
      created_at: string;
    }>(
      `SELECT id, prescription_id, page_number, mime_type, file_name, processed_data_url, width, height, quality_report_json, created_at
       FROM prescription_pages WHERE prescription_id = ? ORDER BY page_number ASC`,
      [rxId]
    ),
    dbQueryAll<Record<string, unknown>>(
      `SELECT * FROM prescription_medicines WHERE prescription_id = ? ORDER BY sort_order ASC, created_at ASC`,
      [rxId]
    ),
    dbQueryAll<Record<string, unknown>>(
      `SELECT * FROM prescription_investigations WHERE prescription_id = ? ORDER BY created_at ASC`,
      [rxId]
    ),
    dbQueryAll<Record<string, unknown>>(
      `SELECT * FROM follow_up_appointments WHERE prescription_id = ? ORDER BY created_at ASC`,
      [rxId]
    ),
  ]);

  const pages: PrescriptionPageRecord[] = pageRows.map((p) => ({
    id: p.id,
    prescriptionId: p.prescription_id,
    pageNumber: Number(p.page_number),
    mimeType: p.mime_type,
    fileName: p.file_name,
    width: p.width,
    height: p.height,
    qualityReport: parseJsonValue<PageQualityReport | null>(
      p.quality_report_json,
      null
    ),
    originalUrl: `/api/medicines/prescriptions/${rxId}/page/${p.id}?variant=original`,
    processedUrl: p.processed_data_url
      ? `/api/medicines/prescriptions/${rxId}/page/${p.id}?variant=processed`
      : null,
    createdAt: p.created_at,
  }));

  const medicines: PrescriptionMedicineRecord[] = medRows.map((m) => ({
    id: String(m.id),
    prescriptionId: String(m.prescription_id),
    sortOrder: Number(m.sort_order ?? 0),
    originalText: String(m.original_text ?? ""),
    brandName: (m.brand_name as string | null) ?? null,
    genericName: (m.generic_name as string | null) ?? null,
    dosageForm: (m.dosage_form as string | null) ?? null,
    strengthValue: (m.strength_value as string | null) ?? null,
    strengthUnit: (m.strength_unit as string | null) ?? null,
    prescribedQuantity: (m.prescribed_quantity as string | null) ?? null,
    prescribedQuantityUnit: (m.prescribed_quantity_unit as string | null) ?? null,
    administrationRoute: (m.administration_route as string | null) ?? null,
    frequencyRaw: (m.frequency_raw as string | null) ?? null,
    morningQuantity:
      m.morning_quantity !== null && m.morning_quantity !== undefined
        ? Number(m.morning_quantity)
        : null,
    afternoonQuantity:
      m.afternoon_quantity !== null && m.afternoon_quantity !== undefined
        ? Number(m.afternoon_quantity)
        : null,
    eveningQuantity:
      m.evening_quantity !== null && m.evening_quantity !== undefined
        ? Number(m.evening_quantity)
        : null,
    nightQuantity:
      m.night_quantity !== null && m.night_quantity !== undefined
        ? Number(m.night_quantity)
        : null,
    exactTimeInstructions: (m.exact_time_instructions as string | null) ?? null,
    intervalInstructions: (m.interval_instructions as string | null) ?? null,
    foodInstructions: (m.food_instructions as string | null) ?? null,
    durationValue:
      m.duration_value !== null && m.duration_value !== undefined
        ? Number(m.duration_value)
        : null,
    durationUnit: (m.duration_unit as "days" | "weeks" | "months" | null) ?? null,
    durationType: (m.duration_type as MedicineDurationType) || "unknown",
    proposedStartDate: m.proposed_start_date
      ? String(m.proposed_start_date).slice(0, 10)
      : null,
    proposedEndDate: m.proposed_end_date
      ? String(m.proposed_end_date).slice(0, 10)
      : null,
    asNeeded: Boolean(m.as_needed),
    specialInstructions: (m.special_instructions as string | null) ?? null,
    phases: parseJsonValue(m.phases_json, []),
    sourcePage: Number(m.source_page ?? 1),
    sourceBoundingBox: parseJsonValue<SourceBoundingBox | null>(
      m.source_bbox_json,
      null
    ),
    fieldEvidence: parseJsonValue<Record<string, string>>(
      m.field_evidence_json,
      {}
    ),
    fieldReviewStatus: parseJsonValue(m.field_review_status_json, {}),
    unresolvedFields: parseJsonValue<string[]>(m.unresolved_fields_json, []),
    reviewStatus: (m.review_status as PrescriptionMedicineRecord["reviewStatus"]) || "needs_review",
    needsDoctorClarification: Boolean(m.needs_doctor_clarification),
    confirmedBy: (m.confirmed_by as string | null) ?? null,
    confirmedAt: (m.confirmed_at as string | null) ?? null,
    linkedScheduleIds: parseJsonValue<string[]>(m.linked_schedule_ids_json, []),
  }));

  const investigations: PrescriptionInvestigationRecord[] = invRows.map((i) => ({
    id: String(i.id),
    prescriptionId: (i.prescription_id as string | null) ?? null,
    patientId: String(i.patient_id),
    name: String(i.name),
    notes: String(i.notes ?? ""),
    status: (i.status as PrescriptionInvestigationRecord["status"]) || "proposed",
    dueDate: i.due_date ? String(i.due_date).slice(0, 10) : null,
    attachmentName: (i.attachment_name as string | null) ?? null,
    hasAttachment: Boolean(i.attachment_data_url),
    createdAt: String(i.created_at),
    updatedAt: String(i.updated_at),
  }));

  const followUps: FollowUpAppointmentRecord[] = fuRows.map((f) => ({
    id: String(f.id),
    prescriptionId: (f.prescription_id as string | null) ?? null,
    patientId: String(f.patient_id),
    title: String(f.title),
    doctorName: String(f.doctor_name ?? ""),
    hospitalName: String(f.hospital_name ?? ""),
    relativeInstruction: String(f.relative_instruction ?? ""),
    scheduledDate: f.scheduled_date ? String(f.scheduled_date).slice(0, 10) : null,
    notes: String(f.notes ?? ""),
    status: (f.status as FollowUpAppointmentRecord["status"]) || "proposed",
    createdAt: String(f.created_at),
    updatedAt: String(f.updated_at),
  }));

  return {
    id: rxId,
    patientId: String(rx.patient_id),
    uploadedById: String(rx.uploaded_by_id),
    uploadedByName: uploader?.display_name ?? "Family",
    prescriptionDate: rx.prescription_date
      ? String(rx.prescription_date).slice(0, 10)
      : null,
    doctorName: (rx.doctor_name as string | null) ?? null,
    doctorRegistrationNumber: (rx.doctor_reg_no as string | null) ?? null,
    hospitalName: (rx.hospital_name as string | null) ?? null,
    patientNameExtracted: (rx.patient_name_extracted as string | null) ?? null,
    patientMismatchWarning: Boolean(rx.patient_mismatch_warning),
    documentLanguage: (rx.document_language as PrescriptionRecord["documentLanguage"]) || "unknown",
    extractedText: String(rx.extracted_text ?? ""),
    generalInstructions: parseJsonValue<string[]>(rx.general_instructions_json, []),
    unresolvedFields: parseJsonValue<string[]>(rx.unresolved_fields_json, []),
    reviewStatus: (rx.review_status as PrescriptionReviewStatus) || "draft",
    aiProvider: String(rx.ai_provider ?? "none"),
    aiStatus: (rx.ai_status as PrescriptionRecord["aiStatus"]) || "manual",
    sharedWithFamily: Boolean(rx.shared_with_family),
    duplicateOfPrescriptionId: (rx.duplicate_of_prescription_id as string | null) ?? null,
    pages,
    medicines,
    investigations,
    followUps,
    createdAt: String(rx.created_at),
    updatedAt: String(rx.updated_at),
  };
}

export async function listPrescriptionsForAuthorizedViewer(
  viewer: AuthProfile,
  patientId?: string | null
): Promise<PrescriptionRecord[]> {
  const target = await resolveAuthorizedMedicinePatient(viewer, patientId);
  const rows = target.isSelf
    ? await dbQueryAll<Record<string, unknown>>(
        `SELECT * FROM prescriptions
         WHERE patient_id = ? AND review_status != 'archived'
         ORDER BY created_at DESC`,
        [target.patientId]
      )
    : await dbQueryAll<Record<string, unknown>>(
        `SELECT * FROM prescriptions
         WHERE patient_id = ? AND review_status != 'archived'
           AND (shared_with_family = TRUE OR uploaded_by_id = ?)
         ORDER BY created_at DESC`,
        [target.patientId, viewer.id]
      );

  return Promise.all(rows.map(hydratePrescriptionRow));
}

export async function getPrescriptionByIdForViewer(
  viewer: AuthProfile,
  prescriptionId: string
): Promise<PrescriptionRecord> {
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM prescriptions WHERE id = ?",
    [prescriptionId]
  );
  if (!row) throw new AuthError("Prescription not found.", 404);
  const target = await resolveAuthorizedMedicinePatient(
    viewer,
    String(row.patient_id)
  );
  if (
    !target.isSelf &&
    !Boolean(row.shared_with_family) &&
    String(row.uploaded_by_id) !== viewer.id
  ) {
    throw new AuthError("This prescription is kept private by the patient.", 403);
  }
  return hydratePrescriptionRow(row);
}

export async function getPrivatePrescriptionPageData(
  viewer: AuthProfile,
  prescriptionId: string,
  pageId: string,
  variant: "original" | "processed" = "original"
): Promise<{ mimeType: string; buffer: Buffer; fileName: string }> {
  // Strictly enforce authorization before returning private image/PDF bytes
  await getPrescriptionByIdForViewer(viewer, prescriptionId);
  const page = await dbQueryOne<{
    mime_type: string;
    file_name: string;
    original_data_url: string;
    processed_data_url: string | null;
  }>(
    "SELECT mime_type, file_name, original_data_url, processed_data_url FROM prescription_pages WHERE id = ? AND prescription_id = ?",
    [pageId, prescriptionId]
  );
  if (!page) throw new AuthError("Prescription page not found.", 404);

  const rawDataUrl =
    variant === "processed" && page.processed_data_url
      ? page.processed_data_url
      : page.original_data_url;
  const match = rawDataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new AuthError("Corrupted prescription page.", 500);

  return {
    mimeType: match[1] || page.mime_type,
    buffer: Buffer.from(match[2], "base64"),
    fileName: page.file_name || "prescription",
  };
}

export async function scanAndCreatePrescriptionDraft(
  actor: AuthProfile,
  input: {
    patientId?: string | null;
    pages?: {
      dataUrl: string;
      processedDataUrl?: string | null;
      mimeType?: string;
      fileName?: string;
      width?: number | null;
      height?: number | null;
      qualityReport?: PageQualityReport | null;
    }[];
    manualRawText?: string;
    doctorName?: string | null;
    hospitalName?: string | null;
    prescriptionDate?: string | null;
    sharedWithFamily?: boolean;
    consentToAiProcessing?: boolean;
  }
): Promise<{
  prescription: PrescriptionRecord;
  aiMessageEn?: string;
  aiMessageBn?: string;
}> {
  const target = await resolveAuthorizedMedicinePatient(actor, input.patientId);
  const rawPages = input.pages ?? [];
  if (rawPages.length === 0 && !input.manualRawText?.trim()) {
    throw new AuthError(
      "Please capture/upload a prescription image/PDF or enter prescription text.",
      400
    );
  }
  if (rawPages.length > 6) {
    throw new AuthError("Maximum 6 pages per prescription upload.", 400);
  }

  // Validate every uploaded page strictly before touching AI or storage
  const validatedPages = rawPages.map((p, idx) => {
    const orig = validatePrescriptionDataUrl(p.dataUrl, p.mimeType);
    const proc = p.processedDataUrl
      ? validatePrescriptionDataUrl(p.processedDataUrl).normalizedDataUrl
      : null;
    return {
      pageNumber: idx + 1,
      mimeType: orig.mimeType,
      base64Data: orig.base64Data,
      originalDataUrl: orig.normalizedDataUrl,
      processedDataUrl: proc,
      fileName: (p.fileName || `page-${idx + 1}`).slice(0, 120),
      width: p.width ?? null,
      height: p.height ?? null,
      qualityReport: p.qualityReport ?? null,
    };
  });

  // Duplicate upload detection via SHA-256 content hash
  const hashInput =
    validatedPages.map((p) => p.base64Data.slice(0, 4096)).join("|") +
    "|" +
    (input.manualRawText?.trim() ?? "");
  const contentHash = crypto.createHash("sha256").update(hashInput).digest("hex");

  const existingDup = await dbQueryOne<{ id: string }>(
    `SELECT id FROM prescriptions
     WHERE patient_id = ? AND content_hash = ? AND review_status != 'archived'
     ORDER BY created_at DESC LIMIT 1`,
    [target.patientId, contentHash]
  );

  // Run extraction: AI multimodal for images/PDF (when consented) OR deterministic Bangladeshi text parser
  let aiProvider = "manual";
  let aiStatus: PrescriptionRecord["aiStatus"] = "manual";
  let aiMessageEn: string | undefined;
  let aiMessageBn: string | undefined;

  let doctorName = input.doctorName?.trim() || null;
  let doctorRegNo: string | null = null;
  let hospitalName = input.hospitalName?.trim() || null;
  let patientNameExtracted: string | null = null;
  let prescriptionDate = input.prescriptionDate?.trim() || null;
  let documentLanguage: PrescriptionRecord["documentLanguage"] = "unknown";
  let extractedText = input.manualRawText?.trim() || "";
  let generalInstructions: string[] = [];
  let unresolvedFields: string[] = [];
  let draftMedicines: Omit<
    PrescriptionMedicineRecord,
    "id" | "prescriptionId" | "confirmedBy" | "confirmedAt" | "linkedScheduleIds"
  >[] = [];
  let draftInvestigations: { name: string; notes: string }[] = [];
  let draftFollowUps: { title: string; relativeInstruction: string; notes: string }[] = [];

  if (validatedPages.length > 0 && input.consentToAiProcessing !== false) {
    const provider = getPrescriptionAiProvider();
    const docInputs: DocumentPageInput[] = validatedPages.map((p) => ({
      pageNumber: p.pageNumber,
      mimeType: p.mimeType,
      base64Data: p.base64Data,
    }));
    const outcome = await provider.extractPrescription(docInputs, {
      expectedPatientName: target.patientName,
    });
    aiProvider = outcome.aiProvider;
    aiStatus = outcome.aiStatus;
    aiMessageEn = outcome.errorMessageEn;
    aiMessageBn = outcome.errorMessageBn;
    doctorName = doctorName || outcome.doctorName;
    doctorRegNo = outcome.doctorRegistrationNumber;
    hospitalName = hospitalName || outcome.hospitalName;
    patientNameExtracted = outcome.patientNameExtracted;
    prescriptionDate = prescriptionDate || outcome.prescriptionDate;
    documentLanguage = outcome.documentLanguage;
    extractedText = outcome.extractedText || extractedText;
    draftMedicines = outcome.medicines;
    draftInvestigations = outcome.investigations;
    draftFollowUps = outcome.followUps;
    generalInstructions = outcome.generalInstructions;
    unresolvedFields = outcome.unresolvedFields;
  }

  // Deterministic local Bangladeshi parser whenever text is supplied manually (with or without attached vault images)
  if (input.manualRawText?.trim() && draftMedicines.length === 0) {
    const parsed = parseBangladeshiPrescriptionText(
      input.manualRawText,
      target.patientName
    );
    aiProvider =
      aiStatus === "unconfigured" || aiStatus === "provider_error"
        ? aiProvider
        : "bd-rx-deterministic-parser";
    if (aiStatus === "manual") {
      aiStatus = "manual";
    }
    doctorName = doctorName || parsed.doctorName;
    doctorRegNo = doctorRegNo || parsed.doctorRegistrationNumber;
    hospitalName = hospitalName || parsed.hospitalName;
    patientNameExtracted = patientNameExtracted || parsed.patientNameExtracted;
    prescriptionDate = prescriptionDate || parsed.prescriptionDate;
    documentLanguage =
      documentLanguage === "unknown" ? parsed.documentLanguage : documentLanguage;
    draftMedicines = parsed.medicines;
    draftInvestigations =
      draftInvestigations.length > 0 ? draftInvestigations : parsed.investigations;
    draftFollowUps =
      draftFollowUps.length > 0 ? draftFollowUps : parsed.followUps;
    generalInstructions =
      generalInstructions.length > 0
        ? generalInstructions
        : parsed.generalInstructions;
  }

  // Apply default 1-in-the-morning after-meal timing whenever an AI-extracted medicine did not clarify timing/food
  draftMedicines = draftMedicines.map((m) => {
    const hasTiming =
      m.asNeeded ||
      Boolean(m.intervalInstructions) ||
      [
        m.morningQuantity,
        m.afternoonQuantity,
        m.eveningQuantity,
        m.nightQuantity,
      ].some((v) => typeof v === "number" && v > 0);
    return {
      ...m,
      morningQuantity: hasTiming ? m.morningQuantity : 1,
      afternoonQuantity: hasTiming ? m.afternoonQuantity : 0,
      nightQuantity: hasTiming ? m.nightQuantity : 0,
      frequencyRaw: m.frequencyRaw || (hasTiming ? null : "1+0+0 (default)"),
      foodInstructions: m.foodInstructions?.trim() || "After meal (খাওয়ার পর)",
    };
  });

  const candidateNames = [target.patientFullName, target.patientName]
    .map((n) => n.trim().toLowerCase())
    .filter((n) => n.length >= 2);
  const extractedLower = (patientNameExtracted ?? "").trim().toLowerCase();
  const matchesAnyName = candidateNames.some((n) => {
    const firstToken = n.split(/\s+/)[0];
    return extractedLower.includes(firstToken);
  });
  const patientMismatch = Boolean(
    extractedLower.length > 0 && candidateNames.length > 0 && !matchesAnyName
  );
  if (patientMismatch && !unresolvedFields.includes("patient_name_mismatch")) {
    unresolvedFields.push("patient_name_mismatch");
  }

  const rxId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const reviewStatus: PrescriptionReviewStatus =
    draftMedicines.length > 0 ? "needs_review" : "draft";
  const sharedFlag =
    input.sharedWithFamily !== undefined
      ? Boolean(input.sharedWithFamily)
      : !target.isSelf;

  await dbTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO prescriptions (
        id, patient_id, uploaded_by_id, prescription_date, doctor_name, doctor_reg_no,
        hospital_name, patient_name_extracted, patient_mismatch_warning, document_language,
        extracted_text, general_instructions_json, unresolved_fields_json, review_status,
        ai_provider, ai_status, shared_with_family, content_hash, duplicate_of_prescription_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rxId,
        target.patientId,
        actor.id,
        prescriptionDate,
        doctorName,
        doctorRegNo,
        hospitalName,
        patientNameExtracted,
        patientMismatch,
        documentLanguage,
        extractedText,
        JSON.stringify(generalInstructions),
        JSON.stringify(unresolvedFields),
        reviewStatus,
        aiProvider,
        aiStatus,
        sharedFlag,
        contentHash,
        existingDup?.id ?? null,
        nowIso,
        nowIso,
      ]
    );

    for (const p of validatedPages) {
      await tx.execute(
        `INSERT INTO prescription_pages (
          id, prescription_id, page_number, mime_type, file_name,
          original_data_url, processed_data_url, width, height, quality_report_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          rxId,
          p.pageNumber,
          p.mimeType,
          p.fileName,
          p.originalDataUrl,
          p.processedDataUrl,
          p.width,
          p.height,
          p.qualityReport ? JSON.stringify(p.qualityReport) : null,
          nowIso,
        ]
      );
    }

    for (const m of draftMedicines) {
      await tx.execute(
        `INSERT INTO prescription_medicines (
          id, prescription_id, sort_order, original_text, brand_name, generic_name,
          dosage_form, strength_value, strength_unit, prescribed_quantity, prescribed_quantity_unit,
          administration_route, frequency_raw, morning_quantity, afternoon_quantity, evening_quantity,
          night_quantity, exact_time_instructions, interval_instructions, food_instructions,
          duration_value, duration_unit, duration_type, proposed_start_date, proposed_end_date,
          as_needed, special_instructions, phases_json, source_page, source_bbox_json,
          field_evidence_json, field_review_status_json, unresolved_fields_json,
          review_status, needs_doctor_clarification, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          rxId,
          m.sortOrder,
          m.originalText,
          m.brandName,
          m.genericName,
          m.dosageForm,
          m.strengthValue,
          m.strengthUnit,
          m.prescribedQuantity,
          m.prescribedQuantityUnit,
          m.administrationRoute,
          m.frequencyRaw,
          m.morningQuantity,
          m.afternoonQuantity,
          m.eveningQuantity,
          m.nightQuantity,
          m.exactTimeInstructions,
          m.intervalInstructions,
          m.foodInstructions,
          m.durationValue,
          m.durationUnit,
          m.durationType,
          m.proposedStartDate,
          m.proposedEndDate,
          m.asNeeded,
          m.specialInstructions,
          JSON.stringify(m.phases ?? []),
          m.sourcePage,
          m.sourceBoundingBox ? JSON.stringify(m.sourceBoundingBox) : null,
          JSON.stringify(m.fieldEvidence ?? {}),
          JSON.stringify(m.fieldReviewStatus ?? {}),
          JSON.stringify(m.unresolvedFields ?? []),
          m.reviewStatus,
          m.needsDoctorClarification,
          nowIso,
          nowIso,
        ]
      );
    }

    for (const inv of draftInvestigations) {
      await tx.execute(
        `INSERT INTO prescription_investigations (
          id, prescription_id, patient_id, name, notes, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'proposed', ?, ?)`,
        [
          crypto.randomUUID(),
          rxId,
          target.patientId,
          inv.name.slice(0, 180),
          inv.notes.slice(0, 300),
          nowIso,
          nowIso,
        ]
      );
    }

    for (const fu of draftFollowUps) {
      await tx.execute(
        `INSERT INTO follow_up_appointments (
          id, prescription_id, patient_id, title, doctor_name, hospital_name,
          relative_instruction, notes, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'proposed', ?, ?)`,
        [
          crypto.randomUUID(),
          rxId,
          target.patientId,
          fu.title.slice(0, 140),
          doctorName ?? "",
          hospitalName ?? "",
          fu.relativeInstruction.slice(0, 220),
          fu.notes.slice(0, 300),
          nowIso,
          nowIso,
        ]
      );
    }
  });

  await recordMedicineAudit({
    patientId: target.patientId,
    actorId: actor.id,
    eventType: "prescription_draft_created",
    entityType: "prescription",
    entityId: rxId,
    summary: `Uploaded prescription (${validatedPages.length} page(s), ${draftMedicines.length} extracted medicine draft(s), aiStatus=${aiStatus})`,
  });

  const prescription = await getPrescriptionByIdForViewer(actor, rxId);
  return { prescription, aiMessageEn, aiMessageBn };
}

export async function updatePrescriptionDraft(
  actor: AuthProfile,
  prescriptionId: string,
  patch: {
    doctorName?: string | null;
    hospitalName?: string | null;
    prescriptionDate?: string | null;
    sharedWithFamily?: boolean;
    reviewStatus?: PrescriptionReviewStatus;
    addMedicine?: {
      brandName: string;
      genericName?: string | null;
      dosageForm?: string | null;
      strengthValue?: string | null;
      strengthUnit?: string | null;
      morningQuantity?: number | null;
      afternoonQuantity?: number | null;
      eveningQuantity?: number | null;
      nightQuantity?: number | null;
      foodInstructions?: string | null;
      durationValue?: number | null;
      durationUnit?: "days" | "weeks" | "months" | null;
      durationType?: MedicineDurationType;
      asNeeded?: boolean;
      specialInstructions?: string | null;
    };
    updateMedicine?: {
      id: string;
      brandName?: string | null;
      genericName?: string | null;
      dosageForm?: string | null;
      strengthValue?: string | null;
      strengthUnit?: string | null;
      morningQuantity?: number | null;
      afternoonQuantity?: number | null;
      eveningQuantity?: number | null;
      nightQuantity?: number | null;
      intervalInstructions?: string | null;
      foodInstructions?: string | null;
      durationValue?: number | null;
      durationUnit?: "days" | "weeks" | "months" | null;
      durationType?: MedicineDurationType;
      asNeeded?: boolean;
      specialInstructions?: string | null;
      needsDoctorClarification?: boolean;
      remove?: boolean;
    };
  }
): Promise<PrescriptionRecord> {
  const existing = await getPrescriptionByIdForViewer(actor, prescriptionId);
  const nowIso = new Date().toISOString();

  await dbExecute(
    `UPDATE prescriptions
     SET doctor_name = ?, hospital_name = ?, prescription_date = ?,
         shared_with_family = ?, review_status = ?, updated_at = ?
     WHERE id = ?`,
    [
      patch.doctorName !== undefined ? patch.doctorName : existing.doctorName,
      patch.hospitalName !== undefined ? patch.hospitalName : existing.hospitalName,
      patch.prescriptionDate !== undefined
        ? patch.prescriptionDate
        : existing.prescriptionDate,
      patch.sharedWithFamily !== undefined
        ? Boolean(patch.sharedWithFamily)
        : existing.sharedWithFamily,
      patch.reviewStatus ?? existing.reviewStatus,
      nowIso,
      prescriptionId,
    ]
  );

  if (patch.addMedicine) {
    const m = patch.addMedicine;
    const freqStr = m.asNeeded
      ? "As needed"
      : `${m.morningQuantity ?? 0}+${m.afternoonQuantity ?? 0}+${m.nightQuantity ?? 0}`;
    const originalText = [
      m.dosageForm,
      m.brandName,
      m.strengthValue && m.strengthUnit ? `${m.strengthValue}${m.strengthUnit}` : null,
      freqStr,
      m.foodInstructions,
    ]
      .filter(Boolean)
      .join(" ");
    const safety = evaluateMedicineReviewSafety({
      originalText,
      brandName: m.brandName,
      genericName: m.genericName ?? null,
      dosageForm: m.dosageForm ?? "Tablet",
      strengthValue: m.strengthValue ?? null,
      strengthUnit: m.strengthUnit ?? null,
      morningQuantity: m.morningQuantity ?? null,
      afternoonQuantity: m.afternoonQuantity ?? null,
      eveningQuantity: m.eveningQuantity ?? null,
      nightQuantity: m.nightQuantity ?? null,
      foodInstructions: m.foodInstructions ?? null,
      durationValue: m.durationValue ?? null,
      durationUnit: m.durationUnit ?? null,
      durationType: m.durationType ?? "ongoing",
      asNeeded: Boolean(m.asNeeded),
    });

    await dbExecute(
      `INSERT INTO prescription_medicines (
        id, prescription_id, sort_order, original_text, brand_name, generic_name,
        dosage_form, strength_value, strength_unit, frequency_raw,
        morning_quantity, afternoon_quantity, evening_quantity, night_quantity,
        food_instructions, duration_value, duration_unit, duration_type,
        as_needed, special_instructions, field_review_status_json, unresolved_fields_json,
        review_status, needs_doctor_clarification, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?, ?)`,
      [
        crypto.randomUUID(),
        prescriptionId,
        existing.medicines.length,
        originalText,
        m.brandName.trim(),
        m.genericName?.trim() || null,
        m.dosageForm || "Tablet",
        m.strengthValue?.trim() || null,
        m.strengthUnit?.trim() || null,
        freqStr,
        m.morningQuantity ?? null,
        m.afternoonQuantity ?? null,
        m.eveningQuantity ?? null,
        m.nightQuantity ?? null,
        m.foodInstructions?.trim() || null,
        m.durationValue ?? null,
        m.durationUnit ?? null,
        m.durationType ?? "ongoing",
        Boolean(m.asNeeded),
        m.specialInstructions?.trim() || null,
        JSON.stringify(safety.fieldReviewStatus),
        JSON.stringify(safety.unresolvedFields),
        safety.reviewStatus,
        nowIso,
        nowIso,
      ]
    );
  }

  if (patch.updateMedicine) {
    const u = patch.updateMedicine;
    const currentMed = existing.medicines.find((m) => m.id === u.id);
    if (!currentMed) throw new AuthError("Medicine item not found in draft.", 404);

    if (u.remove) {
      await dbExecute(
        "UPDATE prescription_medicines SET review_status = 'removed', updated_at = ? WHERE id = ?",
        [nowIso, u.id]
      );
    } else {
      const merged = {
        ...currentMed,
        brandName: u.brandName !== undefined ? u.brandName : currentMed.brandName,
        genericName:
          u.genericName !== undefined ? u.genericName : currentMed.genericName,
        dosageForm:
          u.dosageForm !== undefined ? u.dosageForm : currentMed.dosageForm,
        strengthValue:
          u.strengthValue !== undefined ? u.strengthValue : currentMed.strengthValue,
        strengthUnit:
          u.strengthUnit !== undefined ? u.strengthUnit : currentMed.strengthUnit,
        morningQuantity:
          u.morningQuantity !== undefined
            ? u.morningQuantity
            : currentMed.morningQuantity,
        afternoonQuantity:
          u.afternoonQuantity !== undefined
            ? u.afternoonQuantity
            : currentMed.afternoonQuantity,
        eveningQuantity:
          u.eveningQuantity !== undefined
            ? u.eveningQuantity
            : currentMed.eveningQuantity,
        nightQuantity:
          u.nightQuantity !== undefined ? u.nightQuantity : currentMed.nightQuantity,
        intervalInstructions:
          u.intervalInstructions !== undefined
            ? u.intervalInstructions
            : currentMed.intervalInstructions,
        foodInstructions:
          u.foodInstructions !== undefined
            ? u.foodInstructions
            : currentMed.foodInstructions,
        durationValue:
          u.durationValue !== undefined ? u.durationValue : currentMed.durationValue,
        durationUnit:
          u.durationUnit !== undefined ? u.durationUnit : currentMed.durationUnit,
        durationType:
          u.durationType !== undefined ? u.durationType : currentMed.durationType,
        asNeeded: u.asNeeded !== undefined ? u.asNeeded : currentMed.asNeeded,
        specialInstructions:
          u.specialInstructions !== undefined
            ? u.specialInstructions
            : currentMed.specialInstructions,
        needsDoctorClarification:
          u.needsDoctorClarification !== undefined
            ? u.needsDoctorClarification
            : currentMed.needsDoctorClarification,
      };
      const safety = evaluateMedicineReviewSafety(merged);
      const nextStatus =
        currentMed.reviewStatus === "confirmed" ? "confirmed" : safety.reviewStatus;

      await dbExecute(
        `UPDATE prescription_medicines
         SET brand_name = ?, generic_name = ?, dosage_form = ?, strength_value = ?, strength_unit = ?,
             morning_quantity = ?, afternoon_quantity = ?, evening_quantity = ?, night_quantity = ?,
             interval_instructions = ?, food_instructions = ?, duration_value = ?, duration_unit = ?,
             duration_type = ?, as_needed = ?, special_instructions = ?,
             field_review_status_json = ?, unresolved_fields_json = ?,
             review_status = ?, needs_doctor_clarification = ?, updated_at = ?
         WHERE id = ?`,
        [
          merged.brandName,
          merged.genericName,
          merged.dosageForm,
          merged.strengthValue,
          merged.strengthUnit,
          merged.morningQuantity,
          merged.afternoonQuantity,
          merged.eveningQuantity,
          merged.nightQuantity,
          merged.intervalInstructions,
          merged.foodInstructions,
          merged.durationValue,
          merged.durationUnit,
          merged.durationType,
          merged.asNeeded,
          merged.specialInstructions,
          JSON.stringify(safety.fieldReviewStatus),
          JSON.stringify(safety.unresolvedFields),
          nextStatus,
          merged.needsDoctorClarification,
          nowIso,
          u.id,
        ]
      );
    }
  }

  return getPrescriptionByIdForViewer(actor, prescriptionId);
}

/**
 * Explicitly confirms selected resolved medicines from a prescription draft and
 * deterministically creates active medication_schedules on the server.
 * Unresolved medicines remain in draft safely without blocking confirmed ones.
 */
export async function confirmPrescriptionSelection(
  actor: AuthProfile,
  prescriptionId: string,
  input: {
    confirmItems: {
      medicineId: string;
      startDate: string; // YYYY-MM-DD
      reminderTimes: string[]; // HH:mm explicitly confirmed by user
      scheduleType?: MedicineScheduleType;
      weekdays?: number[] | null;
      intervalHours?: number | null;
      skipElapsedOnStart?: boolean;
      overridePatientMismatchConfirmed?: boolean;
      initialInventoryQuantity?: number | null;
      inventoryUnit?: MedicineQuantityUnit;
    }[];
    confirmInvestigationIds?: string[];
    confirmFollowUps?: { id: string; scheduledDate?: string | null }[];
  }
): Promise<{
  prescription: PrescriptionRecord;
  createdScheduleIds: string[];
}> {
  const rx = await getPrescriptionByIdForViewer(actor, prescriptionId);
  const target = await resolveAuthorizedMedicinePatient(actor, rx.patientId);
  const nowIso = new Date().toISOString();
  const createdScheduleIds: string[] = [];

  const todayLocal = getLocalDateInTimezone(new Date(), target.patientTimezone);

  for (const item of input.confirmItems) {
    const med = rx.medicines.find((m) => m.id === item.medicineId);
    if (!med || med.reviewStatus === "removed") {
      throw new AuthError("Selected medicine item was not found in draft.", 404);
    }

    const effectiveName =
      med.brandName?.trim() || med.genericName?.trim() || "Medicine";

    const scheduleType: MedicineScheduleType = med.asNeeded
      ? "as_needed"
      : item.scheduleType ||
        (med.intervalInstructions ? "interval" : "daily");

    // Default to 1 in the morning (08:00) if no reminder time was clarified
    const effectiveReminderTimes =
      scheduleType === "as_needed"
        ? []
        : item.reminderTimes.length > 0
          ? item.reminderTimes
          : ["08:00"];

    // Default unknown duration smoothly to ongoing so missing duration never blocks scheduling
    const effectiveDurationType: MedicineDurationType =
      med.durationType === "unknown"
        ? scheduleType === "as_needed"
          ? "as_needed"
          : "ongoing"
        : med.durationType;

    const effectiveStartDate = item.startDate?.trim() || todayLocal;

    const preview = buildDeterministicSchedulePreview({
      medicineName: effectiveName,
      scheduleType,
      startDate: effectiveStartDate,
      durationType: effectiveDurationType,
      durationValue: med.durationValue,
      durationUnit: med.durationUnit,
      reminderTimes: effectiveReminderTimes,
      weekdays: item.weekdays ?? null,
      intervalHours: item.intervalHours ?? null,
      timezone: target.patientTimezone,
      skipElapsedOnStart: Boolean(item.skipElapsedOnStart),
    });

    const label = [
      effectiveName,
      med.strengthValue && med.strengthUnit
        ? `${med.strengthValue}${med.strengthUnit}`
        : null,
    ]
      .filter(Boolean)
      .join(" ");

    const qtyNum =
      med.morningQuantity ??
      med.afternoonQuantity ??
      med.eveningQuantity ??
      med.nightQuantity ??
      (med.prescribedQuantity ? Number(med.prescribedQuantity) : 1);
    const qtyUnit =
      med.prescribedQuantityUnit ||
      (med.dosageForm === "Capsule" ? "capsule" : "tablet");
    const dosageText = `${Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1} ${qtyUnit}`;
    const effectiveFood =
      med.foodInstructions?.trim() || "After meal (খাওয়ার পর)";
    const instructions = [effectiveFood, med.specialInstructions]
      .filter(Boolean)
      .join(" · ");

    const timesToCreate =
      scheduleType === "as_needed"
        ? ["08:00"]
        : preview.reminderTimes.length > 0
          ? preview.reminderTimes
          : ["08:00"];
    const medScheduleIds: string[] = [];

    for (const time of timesToCreate) {
      const schedId = crypto.randomUUID();
      await dbExecute(
        `INSERT INTO medication_schedules (
          id, guardian_id, label, generic_name, dosage, instructions, reminder_time,
          strip_image, child_voice_script_bn, active, created_at,
          strength_value, strength_unit, dosage_form, food_instruction,
          schedule_type, weekdays_json, interval_hours, start_date, end_date,
          duration_value, duration_unit, duration_type, prescription_id,
          prescription_medicine_id, dose_quantity_num, dose_quantity_unit,
          skip_elapsed_on_start, course_status, course_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '/images/med-strip-bp.jpg', ?, TRUE, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
        [
          schedId,
          target.patientId,
          label,
          med.genericName || med.brandName || label,
          dosageText,
          instructions,
          time,
          `${target.patientName}, এখন ${label} খাওয়ার সময় হয়েছে।`,
          nowIso,
          med.strengthValue,
          med.strengthUnit,
          med.dosageForm || "Tablet",
          effectiveFood,
          scheduleType,
          item.weekdays ? JSON.stringify(item.weekdays) : null,
          item.intervalHours ?? null,
          preview.startDate,
          preview.endDate,
          med.durationValue,
          med.durationUnit,
          effectiveDurationType,
          prescriptionId,
          med.id,
          Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 1,
          qtyUnit,
          Boolean(item.skipElapsedOnStart),
          med.specialInstructions ?? "",
        ]
      );
      medScheduleIds.push(schedId);
      createdScheduleIds.push(schedId);
    }

    await dbExecute(
      `UPDATE prescription_medicines
       SET review_status = 'confirmed',
           proposed_start_date = ?,
           proposed_end_date = ?,
           confirmed_by = ?,
           confirmed_at = ?,
           linked_schedule_ids_json = ?,
           updated_at = ?
       WHERE id = ?`,
      [
        preview.startDate,
        preview.endDate,
        actor.id,
        nowIso,
        JSON.stringify(medScheduleIds),
        nowIso,
        med.id,
      ]
    );

    // Optionally initialize smart inventory if user entered available stock
    if (
      typeof item.initialInventoryQuantity === "number" &&
      item.initialInventoryQuantity >= 0
    ) {
      await upsertMedicineInventory(actor, {
        patientId: target.patientId,
        primaryScheduleId: medScheduleIds[0],
        scheduleGroupKey: `rxm:${med.id}`,
        medicineName: label,
        strengthLabel: [med.strengthValue, med.strengthUnit].filter(Boolean).join(" "),
        dosageForm: med.dosageForm || "Tablet",
        availableQuantity: item.initialInventoryQuantity,
        quantityUnit: item.inventoryUnit || "tablets",
        lowStockThreshold: 5,
      });
    }
  }

  // Confirm selected investigations & follow-up appointments
  for (const invId of input.confirmInvestigationIds ?? []) {
    await dbExecute(
      "UPDATE prescription_investigations SET status = 'confirmed', updated_at = ? WHERE id = ? AND patient_id = ?",
      [nowIso, invId, target.patientId]
    );
  }
  for (const fu of input.confirmFollowUps ?? []) {
    await dbExecute(
      "UPDATE follow_up_appointments SET status = 'confirmed', scheduled_date = COALESCE(?, scheduled_date), updated_at = ? WHERE id = ? AND patient_id = ?",
      [fu.scheduledDate ?? null, nowIso, fu.id, target.patientId]
    );
  }

  // Recompute overall prescription review status
  const updatedMeds = await dbQueryAll<{ review_status: string }>(
    "SELECT review_status FROM prescription_medicines WHERE prescription_id = ? AND review_status != 'removed'",
    [prescriptionId]
  );
  const confirmedCount = updatedMeds.filter(
    (m) => m.review_status === "confirmed"
  ).length;
  const overallStatus: PrescriptionReviewStatus =
    updatedMeds.length > 0 && confirmedCount === updatedMeds.length
      ? "confirmed"
      : confirmedCount > 0
        ? "partially_confirmed"
        : rx.reviewStatus;

  await dbExecute(
    "UPDATE prescriptions SET review_status = ?, updated_at = ? WHERE id = ?",
    [overallStatus, nowIso, prescriptionId]
  );

  // Immediately generate today's eligible occurrences (respecting startDate & skipElapsedOnStart)
  await ensureDoseOccurrencesForDate(
    target.patientId,
    target.patientTimezone,
    todayLocal
  );

  await recordMedicineAudit({
    patientId: target.patientId,
    actorId: actor.id,
    eventType: "prescription_confirmed",
    entityType: "prescription",
    entityId: prescriptionId,
    summary: `Confirmed ${input.confirmItems.length} medicine(s) and created ${createdScheduleIds.length} schedule slot(s)`,
  });

  // Notify approved caregivers (and patient if caregiver confirmed on their behalf)
  const caregivers = await getApprovedCaregiversForGuardian(
    target.patientId,
    "medicines"
  );
  const recipients = Array.from(
    new Set([target.patientId, ...caregivers].filter((id) => id !== actor.id))
  );
  for (const rId of recipients) {
    const notifSettings = await getMedicineNotificationSettings(rId);
    await createAndDispatchNotification({
      recipientId: rId,
      guardianId: target.patientId,
      category: "medicines",
      priority: "routine",
      titleEn: notifSettings.discreetLockScreen
        ? "Shongi Care Update"
        : `Prescription updated for ${target.patientName}`,
      titleBn: notifSettings.discreetLockScreen
        ? "সঙ্গী আপডেট"
        : `${target.patientName}-এর প্রেসক্রিপশন হালনাগাদ হয়েছে`,
      bodyEn: notifSettings.discreetLockScreen
        ? "Open Shongi to view your confirmed schedule."
        : `${actor.displayName} confirmed ${input.confirmItems.length} medicine schedule(s).`,
      bodyBn: notifSettings.discreetLockScreen
        ? "নিশ্চিত ওষুধের সময়সূচী দেখতে সঙ্গী খুলুন।"
        : `${actor.displayName} ${input.confirmItems.length}টি ওষুধের সময়সূচী নিশ্চিত করেছেন।`,
      deepLink: rId === target.patientId ? "/parent/medicines" : "/caregiver",
    });
  }
  await publishRealtimeEvent([target.patientId, ...caregivers], "medication_updated", {
    patientId: target.patientId,
    prescriptionId,
  });

  const prescription = await getPrescriptionByIdForViewer(actor, prescriptionId);
  return { prescription, createdScheduleIds };
}

export async function deletePrescriptionForViewer(
  actor: AuthProfile,
  prescriptionId: string
): Promise<void> {
  const rx = await getPrescriptionByIdForViewer(actor, prescriptionId);
  if (rx.patientId !== actor.id && rx.uploadedById !== actor.id) {
    throw new AuthError("Only the patient or uploader can delete this prescription.", 403);
  }
  await dbExecute("DELETE FROM prescriptions WHERE id = ?", [prescriptionId]);
  await recordMedicineAudit({
    patientId: rx.patientId,
    actorId: actor.id,
    eventType: "prescription_deleted",
    entityType: "prescription",
    entityId: prescriptionId,
    summary: `Deleted prescription (${rx.doctorName || "Untitled"})`,
  });
}

export async function comparePrescriptionWithPrevious(
  viewer: AuthProfile,
  prescriptionId: string,
  previousPrescriptionId?: string | null
): Promise<PrescriptionComparisonResult> {
  const current = await getPrescriptionByIdForViewer(viewer, prescriptionId);
  let previous: PrescriptionRecord | null = null;

  if (previousPrescriptionId) {
    previous = await getPrescriptionByIdForViewer(viewer, previousPrescriptionId);
  } else {
    const prevRow = await dbQueryOne<Record<string, unknown>>(
      `SELECT * FROM prescriptions
       WHERE patient_id = ? AND id != ? AND review_status != 'archived'
       ORDER BY created_at DESC LIMIT 1`,
      [current.patientId, current.id]
    );
    if (prevRow) previous = await hydratePrescriptionRow(prevRow);
  }

  if (!previous) {
    throw new AuthError(
      "No earlier prescription found for comparison yet.",
      404
    );
  }

  return comparePrescriptions(current, previous);
}

// ============================================================================
// Smart Medicine Inventory & Automatic Dose Stock Hook
// ============================================================================

export async function listMedicineInventory(
  patientId: string,
  schedules: ExtendedMedicationSchedule[]
): Promise<MedicineInventoryRecord[]> {
  const rows = await dbQueryAll<Record<string, unknown>>(
    "SELECT * FROM medicine_inventory WHERE patient_id = ? ORDER BY updated_at DESC",
    [patientId]
  );

  // Compute daily consumption per schedule group ONLY when units are clear
  const dailyDoseByGroup = new Map<string, { dailyQty: number; unit: string }>();
  for (const s of schedules) {
    if (s.scheduleType === "as_needed" || s.courseStatus !== "active") continue;
    const key = computeScheduleGroupKey(s);
    const qty = s.doseQuantityNum && s.doseQuantityNum > 0 ? s.doseQuantityNum : 1;
    const unit = (s.doseQuantityUnit || "tablet").toLowerCase();
    const cur = dailyDoseByGroup.get(key) ?? { dailyQty: 0, unit };
    cur.dailyQty += qty;
    dailyDoseByGroup.set(key, cur);
  }

  const nowMs = Date.now();
  const out: MedicineInventoryRecord[] = [];

  for (const r of rows) {
    const id = String(r.id);
    const txRows = await dbQueryAll<Record<string, unknown>>(
      `SELECT t.*, p.display_name AS actor_name
       FROM medicine_inventory_transactions t
       LEFT JOIN profiles p ON p.id = t.actor_id
       WHERE t.inventory_id = ?
       ORDER BY t.created_at DESC LIMIT 12`,
      [id]
    );
    const recentTransactions: MedicineInventoryTransaction[] = txRows.map((t) => ({
      id: String(t.id),
      inventoryId: id,
      deltaQuantity: Number(t.delta_quantity),
      unit: String(t.unit),
      reason: t.reason as MedicineInventoryTransaction["reason"],
      note: String(t.note ?? ""),
      actorName: String(t.actor_name ?? "Family"),
      createdAt: String(t.created_at),
    }));

    const available =
      r.available_quantity !== null && r.available_quantity !== undefined
        ? Number(r.available_quantity)
        : null;
    const unit = (String(r.quantity_unit || "tablets") as MedicineQuantityUnit);
    const threshold = Number(r.low_stock_threshold ?? 5);
    const groupKey = String(r.schedule_group_key);

    // Estimate days remaining ONLY when unit matches daily dose unit reliably
    let estimatedDaysRemaining: number | null = null;
    const usage = dailyDoseByGroup.get(groupKey);
    if (available !== null && usage && usage.dailyQty > 0) {
      const invNorm = unit.replace(/s$/, "");
      const useNorm = usage.unit.replace(/s$/, "");
      if (invNorm === useNorm) {
        estimatedDaysRemaining = Math.floor(available / usage.dailyQty);
      }
    }

    const expiryDate = r.expiry_date ? String(r.expiry_date).slice(0, 10) : null;
    const isExpiringSoon = Boolean(
      expiryDate && Date.parse(`${expiryDate}T23:59:59Z`) - nowMs <= 45 * 86_400_000
    );

    out.push({
      id,
      patientId: String(r.patient_id),
      scheduleGroupKey: groupKey,
      primaryScheduleId: (r.primary_schedule_id as string | null) ?? null,
      medicineName: String(r.medicine_name),
      strengthLabel: String(r.strength_label ?? ""),
      dosageForm: String(r.dosage_form ?? "Tablet"),
      availableQuantity: available,
      quantityUnit: unit,
      packageSize:
        r.package_size !== null && r.package_size !== undefined
          ? Number(r.package_size)
          : null,
      purchaseDate: r.purchase_date ? String(r.purchase_date).slice(0, 10) : null,
      expiryDate,
      batchNumber: (r.batch_number as string | null) ?? null,
      lowStockThreshold: threshold,
      pharmacyName: String(r.pharmacy_name ?? ""),
      pharmacyPhone: String(r.pharmacy_phone ?? ""),
      estimatedDaysRemaining,
      isLowStock: available !== null && available <= threshold,
      isExpiringSoon,
      updatedAt: String(r.updated_at),
      recentTransactions,
    });
  }

  return out;
}

export async function upsertMedicineInventory(
  actor: AuthProfile,
  input: {
    patientId?: string | null;
    primaryScheduleId?: string | null;
    scheduleGroupKey?: string;
    medicineName: string;
    strengthLabel?: string;
    dosageForm?: string;
    availableQuantity: number | null;
    quantityUnit: MedicineQuantityUnit;
    packageSize?: number | null;
    purchaseDate?: string | null;
    expiryDate?: string | null;
    batchNumber?: string | null;
    lowStockThreshold?: number;
    pharmacyName?: string;
    pharmacyPhone?: string;
    reason?: MedicineInventoryTransaction["reason"];
    note?: string;
  }
): Promise<MedicineInventoryRecord> {
  const target = await resolveAuthorizedMedicinePatient(actor, input.patientId);
  const nowIso = new Date().toISOString();
  const groupKey =
    input.scheduleGroupKey ||
    computeScheduleGroupKey({
      label: input.medicineName,
      strengthValue: input.strengthLabel,
    });

  const invId = await dbTransaction(async (tx) => {
    const existing = await tx.queryOne<{
      id: string;
      available_quantity: number | null;
    }>(
      "SELECT id, available_quantity FROM medicine_inventory WHERE patient_id = ? AND schedule_group_key = ?",
      [target.patientId, groupKey]
    );

    if (existing) {
      const prevQty =
        existing.available_quantity !== null &&
        existing.available_quantity !== undefined
          ? Number(existing.available_quantity)
          : 0;
      const nextQty = input.availableQuantity;
      const delta = nextQty !== null ? Number((nextQty - prevQty).toFixed(2)) : 0;

      await tx.execute(
        `UPDATE medicine_inventory
         SET medicine_name = ?, strength_label = ?, dosage_form = ?,
             available_quantity = ?, quantity_unit = ?, package_size = ?,
             purchase_date = ?, expiry_date = ?, batch_number = ?,
             low_stock_threshold = ?, pharmacy_name = ?, pharmacy_phone = ?,
             primary_schedule_id = COALESCE(?, primary_schedule_id), updated_at = ?
         WHERE id = ?`,
        [
          input.medicineName.trim(),
          (input.strengthLabel ?? "").trim(),
          input.dosageForm || "Tablet",
          nextQty,
          input.quantityUnit,
          input.packageSize ?? null,
          input.purchaseDate ?? null,
          input.expiryDate ?? null,
          input.batchNumber ?? null,
          Math.max(0, input.lowStockThreshold ?? 5),
          (input.pharmacyName ?? "").trim(),
          (input.pharmacyPhone ?? "").trim(),
          input.primaryScheduleId ?? null,
          nowIso,
          existing.id,
        ]
      );

      if (delta !== 0) {
        await tx.execute(
          `INSERT INTO medicine_inventory_transactions (
            id, inventory_id, patient_id, delta_quantity, unit, reason, note, actor_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            existing.id,
            target.patientId,
            delta,
            input.quantityUnit,
            input.reason || "manual_correction",
            (input.note ?? "").trim(),
            actor.id,
            nowIso,
          ]
        );
      }
      return existing.id;
    }

    const newId = crypto.randomUUID();
    await tx.execute(
      `INSERT INTO medicine_inventory (
        id, patient_id, schedule_group_key, primary_schedule_id, medicine_name,
        strength_label, dosage_form, available_quantity, quantity_unit, package_size,
        purchase_date, expiry_date, batch_number, low_stock_threshold,
        pharmacy_name, pharmacy_phone, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId,
        target.patientId,
        groupKey,
        input.primaryScheduleId ?? null,
        input.medicineName.trim(),
        (input.strengthLabel ?? "").trim(),
        input.dosageForm || "Tablet",
        input.availableQuantity,
        input.quantityUnit,
        input.packageSize ?? null,
        input.purchaseDate ?? null,
        input.expiryDate ?? null,
        input.batchNumber ?? null,
        Math.max(0, input.lowStockThreshold ?? 5),
        (input.pharmacyName ?? "").trim(),
        (input.pharmacyPhone ?? "").trim(),
        nowIso,
      ]
    );

    if (input.availableQuantity !== null) {
      await tx.execute(
        `INSERT INTO medicine_inventory_transactions (
          id, inventory_id, patient_id, delta_quantity, unit, reason, note, actor_id, created_at
        ) VALUES (?, ?, ?, ?, ?, 'initial', ?, ?, ?)`,
        [
          crypto.randomUUID(),
          newId,
          target.patientId,
          input.availableQuantity,
          input.quantityUnit,
          (input.note ?? "Initial stock recorded").trim(),
          actor.id,
          nowIso,
        ]
      );
    }

    return newId;
  });

  const schedules = await listExtendedMedicationSchedules(target.patientId);
  const all = await listMedicineInventory(target.patientId, schedules);
  const saved = all.find((i) => i.id === invId)!;

  if (saved.isLowStock) {
    const caregivers = await getApprovedCaregiversForGuardian(
      target.patientId,
      "medicines"
    );
    for (const rId of [target.patientId, ...caregivers]) {
      const settings = await getMedicineNotificationSettings(rId);
      if (!settings.remindLowStock) continue;
      await createAndDispatchNotification({
        recipientId: rId,
        guardianId: target.patientId,
        category: "medicines",
        priority: "routine",
        titleEn: settings.discreetLockScreen
          ? "Medicine stock reminder"
          : `Running low: ${saved.medicineName}`,
        titleBn: settings.discreetLockScreen
          ? "ওষুধের মজুদ সতর্কতা"
          : `ওষুধ কমে আসছে: ${saved.medicineName}`,
        bodyEn: settings.discreetLockScreen
          ? "Open Shongi Medicines to review your inventory."
          : `${saved.availableQuantity} ${saved.quantityUnit} remaining for ${target.patientName}.`,
        bodyBn: settings.discreetLockScreen
          ? "ওষুধের মজুদ দেখতে সঙ্গী খুলুন।"
          : `${target.patientName}-এর ${saved.medicineName} আর ${saved.availableQuantity}টি বাকি আছে।`,
        deepLink: rId === target.patientId ? "/parent/medicines" : "/caregiver",
      });
    }
  }

  return saved;
}

/**
 * Safely adjusts inventory when a dose is confirmed taken or undone.
 * Only adjusts when tracked quantity is non-null AND units match reliably.
 */
export async function syncInventoryForDoseAction(opts: {
  guardianId: string;
  actorId: string;
  occurrenceId: string;
  scheduleId: string | null;
  action: "take" | "undo";
}): Promise<void> {
  if (!opts.scheduleId) return;
  const sched = await dbQueryOne<{
    id: string;
    label: string;
    strength_value: string | null;
    strength_unit: string | null;
    prescription_medicine_id: string | null;
    dose_quantity_num: number | null;
    dose_quantity_unit: string | null;
  }>(
    `SELECT id, label, strength_value, strength_unit, prescription_medicine_id, dose_quantity_num, dose_quantity_unit
     FROM medication_schedules WHERE id = ?`,
    [opts.scheduleId]
  );
  if (!sched) return;

  const groupKey = computeScheduleGroupKey({
    prescriptionMedicineId: sched.prescription_medicine_id,
    label: sched.label,
    strengthValue: sched.strength_value,
    strengthUnit: sched.strength_unit,
  });

  const inv = await dbQueryOne<{
    id: string;
    available_quantity: number | null;
    quantity_unit: string;
    low_stock_threshold: number;
    medicine_name: string;
  }>(
    `SELECT id, available_quantity, quantity_unit, low_stock_threshold, medicine_name
     FROM medicine_inventory
     WHERE patient_id = ? AND (schedule_group_key = ? OR primary_schedule_id = ?)
     LIMIT 1`,
    [opts.guardianId, groupKey, opts.scheduleId]
  );
  if (!inv || inv.available_quantity === null || inv.available_quantity === undefined) {
    return;
  }

  const doseQty =
    sched.dose_quantity_num && sched.dose_quantity_num > 0
      ? Number(sched.dose_quantity_num)
      : 1;
  const doseUnitNorm = (sched.dose_quantity_unit || "tablet")
    .toLowerCase()
    .replace(/s$/, "");
  const invUnitNorm = inv.quantity_unit.toLowerCase().replace(/s$/, "");

  // Strict unit consistency guard — never subtract tablets from bottles or mL!
  if (doseUnitNorm !== invUnitNorm) return;

  const delta = opts.action === "take" ? -doseQty : doseQty;
  const nextQty = Math.max(0, Number((Number(inv.available_quantity) + delta).toFixed(2)));
  const nowIso = new Date().toISOString();

  await dbTransaction(async (tx) => {
    await tx.execute(
      "UPDATE medicine_inventory SET available_quantity = ?, updated_at = ? WHERE id = ?",
      [nextQty, nowIso, inv.id]
    );
    await tx.execute(
      `INSERT INTO medicine_inventory_transactions (
        id, inventory_id, patient_id, delta_quantity, unit, reason, note, actor_id, related_occurrence_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        inv.id,
        opts.guardianId,
        delta,
        inv.quantity_unit,
        opts.action === "take" ? "dose_taken" : "dose_undo",
        opts.action === "take"
          ? "Automatic stock update after confirmed dose"
          : "Stock restored after dose undo",
        opts.actorId,
        opts.occurrenceId,
        nowIso,
      ]
    );
  });
}

// ============================================================================
// Bazar Medicine Refill Integration
// ============================================================================

export async function listMedicineRefills(
  patientId: string
): Promise<MedicineRefillRequest[]> {
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT r.*, a.display_name AS assigned_name, b.display_name AS purchased_name
     FROM medicine_refill_requests r
     LEFT JOIN profiles a ON a.id = r.assigned_to_id
     LEFT JOIN profiles b ON b.id = r.purchased_by_id
     WHERE r.patient_id = ?
     ORDER BY r.created_at DESC LIMIT 30`,
    [patientId]
  );

  return rows.map((r) => ({
    id: String(r.id),
    patientId: String(r.patient_id),
    inventoryId: (r.inventory_id as string | null) ?? null,
    bazarItemId: (r.bazar_item_id as string | null) ?? null,
    medicineName: String(r.medicine_name),
    strengthLabel: String(r.strength_label ?? ""),
    dosageForm: String(r.dosage_form ?? "Tablet"),
    requestedQuantity: Number(r.requested_quantity ?? 1),
    quantityUnit: (String(r.quantity_unit || "tablets") as MedicineQuantityUnit),
    prescriptionId: (r.prescription_id as string | null) ?? null,
    assignedToId: (r.assigned_to_id as string | null) ?? null,
    assignedToName: (r.assigned_name as string | null) ?? null,
    status: (r.status as MedicineRefillRequest["status"]) || "requested",
    purchasedByName: (r.purchased_name as string | null) ?? null,
    purchasedQuantity:
      r.purchased_quantity !== null && r.purchased_quantity !== undefined
        ? Number(r.purchased_quantity)
        : null,
    purchasedAt: (r.purchased_at as string | null) ?? null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export async function createMedicineRefillRequest(
  actor: AuthProfile,
  input: {
    patientId?: string | null;
    inventoryId?: string | null;
    medicineName: string;
    strengthLabel?: string;
    dosageForm?: string;
    requestedQuantity: number;
    quantityUnit: MedicineQuantityUnit;
    prescriptionId?: string | null;
    assignedToId?: string | null;
    notifyFamily?: boolean;
  }
): Promise<MedicineRefillRequest> {
  const target = await resolveAuthorizedMedicinePatient(actor, input.patientId);
  const cleanName = input.medicineName.trim();
  const cleanStrength = (input.strengthLabel ?? "").trim();

  // Prevent duplicate active refill requests for the same medicine
  const existingOpen = await dbQueryOne<{ id: string }>(
    `SELECT id FROM medicine_refill_requests
     WHERE patient_id = ? AND lower(medicine_name) = lower(?) AND status IN ('requested', 'purchased')
     LIMIT 1`,
    [target.patientId, cleanName]
  );
  if (existingOpen) {
    throw new AuthError(
      `An open Bazar refill request for ${cleanName} already exists.`,
      409
    );
  }

  const refillId = crypto.randomUUID();
  const bazarItemId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const qtyLabel = `${Math.max(1, Math.round(input.requestedQuantity))} ${input.quantityUnit}`;
  const bazarName = [cleanName, cleanStrength, input.dosageForm]
    .filter(Boolean)
    .join(" · ");

  await dbTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO bazar_items (id, guardian_id, name, quantity_label, category, guard_warning_json, created_at_utc)
       VALUES (?, ?, ?, ?, 'Medicine', NULL, ?)`,
      [bazarItemId, target.patientId, bazarName, qtyLabel, nowIso]
    );

    await tx.execute(
      `INSERT INTO medicine_refill_requests (
        id, patient_id, inventory_id, bazar_item_id, medicine_name, strength_label,
        dosage_form, requested_quantity, quantity_unit, prescription_id,
        assigned_to_id, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)`,
      [
        refillId,
        target.patientId,
        input.inventoryId ?? null,
        bazarItemId,
        cleanName,
        cleanStrength,
        input.dosageForm || "Tablet",
        Math.max(1, Math.round(input.requestedQuantity)),
        input.quantityUnit,
        input.prescriptionId ?? null,
        input.assignedToId ?? null,
        nowIso,
        nowIso,
      ]
    );
  });

  if (input.notifyFamily !== false) {
    const caregivers = await getApprovedCaregiversForGuardian(
      target.patientId,
      "medicines"
    );
    const recipients = input.assignedToId
      ? [input.assignedToId]
      : caregivers.filter((id) => id !== actor.id);
    for (const rId of recipients) {
      await createAndDispatchNotification({
        recipientId: rId,
        guardianId: target.patientId,
        category: "medicines",
        priority: "routine",
        titleEn: `Medicine refill added to Bazar`,
        titleBn: `বাজারের তালিকায় ওষুধ যোগ হয়েছে`,
        bodyEn: `${target.patientName} needs ${bazarName} (${qtyLabel}).`,
        bodyBn: `${target.patientName}-এর জন্য ${bazarName} (${qtyLabel}) প্রয়োজন।`,
        deepLink: "/caregiver",
      });
    }
    await publishRealtimeEvent([target.patientId, ...caregivers], "medication_updated", {
      patientId: target.patientId,
      refillId,
    });
  }

  const all = await listMedicineRefills(target.patientId);
  return all.find((r) => r.id === refillId)!;
}

export async function updateMedicineRefillRequest(
  actor: AuthProfile,
  refillId: string,
  input: {
    action: "mark_purchased" | "confirm_stocked" | "cancel";
    actualPurchasedQuantity?: number;
  }
): Promise<MedicineRefillRequest> {
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM medicine_refill_requests WHERE id = ?",
    [refillId]
  );
  if (!row) throw new AuthError("Refill request not found.", 404);
  const target = await resolveAuthorizedMedicinePatient(actor, String(row.patient_id));
  const nowIso = new Date().toISOString();

  if (input.action === "cancel") {
    await dbExecute(
      "UPDATE medicine_refill_requests SET status = 'cancelled', updated_at = ? WHERE id = ?",
      [nowIso, refillId]
    );
    if (row.bazar_item_id) {
      await dbExecute("DELETE FROM bazar_items WHERE id = ?", [row.bazar_item_id]);
    }
  } else if (input.action === "mark_purchased") {
    const qty = Math.max(
      1,
      Math.round(input.actualPurchasedQuantity ?? Number(row.requested_quantity ?? 1))
    );
    await dbExecute(
      `UPDATE medicine_refill_requests
       SET status = 'purchased', purchased_by_id = ?, purchased_quantity = ?, purchased_at = ?, updated_at = ?
       WHERE id = ?`,
      [actor.id, qty, nowIso, nowIso, refillId]
    );
  } else if (input.action === "confirm_stocked") {
    // Require explicit confirmation of actual quantity before updating inventory
    const qty = Math.max(
      1,
      Math.round(
        input.actualPurchasedQuantity ??
          Number(row.purchased_quantity ?? row.requested_quantity ?? 1)
      )
    );
    await dbExecute(
      `UPDATE medicine_refill_requests
       SET status = 'confirmed_stocked', purchased_quantity = ?, updated_at = ?
       WHERE id = ?`,
      [qty, nowIso, refillId]
    );
    if (row.bazar_item_id) {
      await dbExecute("DELETE FROM bazar_items WHERE id = ?", [row.bazar_item_id]);
    }

    // Update or create inventory cleanly with a purchase transaction
    const existingInv = row.inventory_id
      ? await dbQueryOne<{ available_quantity: number | null; schedule_group_key: string }>(
          "SELECT available_quantity, schedule_group_key FROM medicine_inventory WHERE id = ?",
          [row.inventory_id]
        )
      : null;

    const currentAvail =
      existingInv && existingInv.available_quantity !== null
        ? Number(existingInv.available_quantity)
        : 0;

    await upsertMedicineInventory(actor, {
      patientId: target.patientId,
      scheduleGroupKey: existingInv?.schedule_group_key,
      medicineName: String(row.medicine_name),
      strengthLabel: String(row.strength_label ?? ""),
      dosageForm: String(row.dosage_form ?? "Tablet"),
      availableQuantity: currentAvail + qty,
      quantityUnit: (String(row.quantity_unit || "tablets") as MedicineQuantityUnit),
      purchaseDate: nowIso.slice(0, 10),
      reason: "purchase",
      note: `Confirmed Bazar purchase (+${qty} ${String(row.quantity_unit || "tablets")})`,
    });
  }

  const all = await listMedicineRefills(target.patientId);
  return all.find((r) => r.id === refillId)!;
}

// ============================================================================
// Personalized Family Voice Reminders (Guardian & Caregiver)
// ============================================================================

export async function listMedicineVoiceReminders(
  patientId: string
): Promise<MedicineVoiceReminder[]> {
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT v.*, p.display_name AS recorder_name
     FROM medicine_voice_reminders v
     LEFT JOIN profiles p ON p.id = v.recorded_by_id
     WHERE v.patient_id = ?
     ORDER BY v.created_at DESC`,
    [patientId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    patientId: String(r.patient_id),
    scheduleId: (r.schedule_id as string | null) ?? null,
    recordedById: String(r.recorded_by_id),
    recordedByName: String(r.recorder_name ?? "Family"),
    medicineLabel: String(r.medicine_label ?? ""),
    scriptBn: String(r.script_bn ?? ""),
    audioDataUrl: String(r.audio_data_url),
    enabled: Boolean(r.enabled),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export async function createMedicineVoiceReminder(
  actor: AuthProfile,
  input: {
    patientId?: string | null;
    scheduleId?: string | null;
    medicineLabel?: string;
    scriptBn?: string;
    audioDataUrl: string;
  }
): Promise<MedicineVoiceReminder> {
  const target = await resolveAuthorizedMedicinePatient(actor, input.patientId);
  const safeAudio = validateVoiceDataUrl(input.audioDataUrl);
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  let label = (input.medicineLabel ?? "").trim();
  if (input.scheduleId) {
    const sched = await dbQueryOne<{ label: string }>(
      "SELECT label FROM medication_schedules WHERE id = ? AND guardian_id = ?",
      [input.scheduleId, target.patientId]
    );
    if (sched) {
      label = label || sched.label;
      await dbExecute(
        "UPDATE medication_schedules SET recorded_audio_url = ?, child_voice_script_bn = COALESCE(NULLIF(?, ''), child_voice_script_bn) WHERE id = ?",
        [safeAudio, (input.scriptBn ?? "").trim(), input.scheduleId]
      );
    }
  }

  await dbExecute(
    `INSERT INTO medicine_voice_reminders (
      id, patient_id, schedule_id, recorded_by_id, medicine_label, script_bn, audio_data_url, enabled, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?)`,
    [
      id,
      target.patientId,
      input.scheduleId ?? null,
      actor.id,
      label || "Medicine Reminder",
      (input.scriptBn ?? "").trim(),
      safeAudio,
      nowIso,
      nowIso,
    ]
  );

  // Notify parent when a family member records a warm voice reminder
  if (actor.id !== target.patientId) {
    await createAndDispatchNotification({
      recipientId: target.patientId,
      guardianId: target.patientId,
      category: "medicines",
      priority: "routine",
      titleEn: `New voice reminder from ${actor.displayName}`,
      titleBn: `${actor.displayName} আপনার জন্য ওষুধের ভয়েস রিমাইন্ডার পাঠিয়েছেন`,
      bodyEn: `Tap to listen to ${actor.displayName}'s reminder for ${label || "your medicine"}.`,
      bodyBn: `${label || "আপনার ওষুধের"} জন্য ${actor.displayName}-এর কণ্ঠে রিমাইন্ডার শুনুন।`,
      deepLink: "/parent/medicines",
    });
    await publishRealtimeEvent([target.patientId, actor.id], "medication_updated", {
      patientId: target.patientId,
      voiceReminderId: id,
    });
  }

  const all = await listMedicineVoiceReminders(target.patientId);
  return all.find((v) => v.id === id)!;
}

export async function updateOrDeleteMedicineVoiceReminder(
  actor: AuthProfile,
  reminderId: string,
  input: { enabled?: boolean; remove?: boolean }
): Promise<void> {
  const row = await dbQueryOne<{
    patient_id: string;
    schedule_id: string | null;
    recorded_by_id: string;
  }>(
    "SELECT patient_id, schedule_id, recorded_by_id FROM medicine_voice_reminders WHERE id = ?",
    [reminderId]
  );
  if (!row) throw new AuthError("Voice reminder not found.", 404);
  await resolveAuthorizedMedicinePatient(actor, row.patient_id);

  if (input.remove) {
    await dbExecute("DELETE FROM medicine_voice_reminders WHERE id = ?", [reminderId]);
    if (row.schedule_id) {
      await dbExecute(
        "UPDATE medication_schedules SET recorded_audio_url = NULL WHERE id = ?",
        [row.schedule_id]
      );
    }
  } else if (input.enabled !== undefined) {
    await dbExecute(
      "UPDATE medicine_voice_reminders SET enabled = ?, updated_at = ? WHERE id = ?",
      [Boolean(input.enabled), new Date().toISOString(), reminderId]
    );
  }
}

// ============================================================================
// Investigations & Follow-Up Appointments
// ============================================================================

export async function listInvestigationsAndFollowUps(patientId: string): Promise<{
  investigations: PrescriptionInvestigationRecord[];
  followUps: FollowUpAppointmentRecord[];
}> {
  const [invRows, fuRows] = await Promise.all([
    dbQueryAll<Record<string, unknown>>(
      "SELECT * FROM prescription_investigations WHERE patient_id = ? AND status != 'dismissed' ORDER BY created_at DESC",
      [patientId]
    ),
    dbQueryAll<Record<string, unknown>>(
      "SELECT * FROM follow_up_appointments WHERE patient_id = ? AND status != 'cancelled' ORDER BY scheduled_date ASC, created_at DESC",
      [patientId]
    ),
  ]);

  return {
    investigations: invRows.map((i) => ({
      id: String(i.id),
      prescriptionId: (i.prescription_id as string | null) ?? null,
      patientId: String(i.patient_id),
      name: String(i.name),
      notes: String(i.notes ?? ""),
      status: (i.status as PrescriptionInvestigationRecord["status"]) || "proposed",
      dueDate: i.due_date ? String(i.due_date).slice(0, 10) : null,
      attachmentName: (i.attachment_name as string | null) ?? null,
      hasAttachment: Boolean(i.attachment_data_url),
      createdAt: String(i.created_at),
      updatedAt: String(i.updated_at),
    })),
    followUps: fuRows.map((f) => ({
      id: String(f.id),
      prescriptionId: (f.prescription_id as string | null) ?? null,
      patientId: String(f.patient_id),
      title: String(f.title),
      doctorName: String(f.doctor_name ?? ""),
      hospitalName: String(f.hospital_name ?? ""),
      relativeInstruction: String(f.relative_instruction ?? ""),
      scheduledDate: f.scheduled_date ? String(f.scheduled_date).slice(0, 10) : null,
      notes: String(f.notes ?? ""),
      status: (f.status as FollowUpAppointmentRecord["status"]) || "proposed",
      createdAt: String(f.created_at),
      updatedAt: String(f.updated_at),
    })),
  };
}

export async function saveInvestigationOrFollowUp(
  actor: AuthProfile,
  input:
    | {
        kind: "investigation";
        id?: string;
        patientId?: string | null;
        prescriptionId?: string | null;
        name?: string;
        notes?: string;
        dueDate?: string | null;
        status?: PrescriptionInvestigationRecord["status"];
      }
    | {
        kind: "followup";
        id?: string;
        patientId?: string | null;
        prescriptionId?: string | null;
        title?: string;
        doctorName?: string;
        hospitalName?: string;
        relativeInstruction?: string;
        scheduledDate?: string | null;
        notes?: string;
        status?: FollowUpAppointmentRecord["status"];
      }
): Promise<void> {
  const target = await resolveAuthorizedMedicinePatient(actor, input.patientId);
  const nowIso = new Date().toISOString();

  if (input.kind === "investigation") {
    if (input.id) {
      await dbExecute(
        `UPDATE prescription_investigations
         SET name = COALESCE(?, name), notes = COALESCE(?, notes),
             due_date = COALESCE(?, due_date), status = COALESCE(?, status), updated_at = ?
         WHERE id = ? AND patient_id = ?`,
        [
          input.name ?? null,
          input.notes ?? null,
          input.dueDate ?? null,
          input.status ?? null,
          nowIso,
          input.id,
          target.patientId,
        ]
      );
    } else {
      await dbExecute(
        `INSERT INTO prescription_investigations (
          id, prescription_id, patient_id, name, notes, status, due_date, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          input.prescriptionId ?? null,
          target.patientId,
          (input.name ?? "Medical Investigation").trim(),
          (input.notes ?? "").trim(),
          input.status ?? "confirmed",
          input.dueDate ?? null,
          nowIso,
          nowIso,
        ]
      );
    }
    return;
  }

  if (input.id) {
    await dbExecute(
      `UPDATE follow_up_appointments
       SET title = COALESCE(?, title), doctor_name = COALESCE(?, doctor_name),
           hospital_name = COALESCE(?, hospital_name), scheduled_date = COALESCE(?, scheduled_date),
           notes = COALESCE(?, notes), status = COALESCE(?, status), updated_at = ?
       WHERE id = ? AND patient_id = ?`,
      [
        input.title ?? null,
        input.doctorName ?? null,
        input.hospitalName ?? null,
        input.scheduledDate ?? null,
        input.notes ?? null,
        input.status ?? null,
        nowIso,
        input.id,
        target.patientId,
      ]
    );
  } else {
    await dbExecute(
      `INSERT INTO follow_up_appointments (
        id, prescription_id, patient_id, title, doctor_name, hospital_name,
        relative_instruction, scheduled_date, notes, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        input.prescriptionId ?? null,
        target.patientId,
        (input.title ?? "Doctor Follow-up").trim(),
        (input.doctorName ?? "").trim(),
        (input.hospitalName ?? "").trim(),
        (input.relativeInstruction ?? "").trim(),
        input.scheduledDate ?? null,
        (input.notes ?? "").trim(),
        input.status ?? "confirmed",
        nowIso,
        nowIso,
      ]
    );
  }
}

// ============================================================================
// Notification Preferences & History Reports
// ============================================================================

export async function getMedicineNotificationSettings(
  userId: string
): Promise<MedicineNotificationSettings> {
  const row = await dbQueryOne<Record<string, unknown>>(
    "SELECT * FROM medicine_notification_settings WHERE user_id = ?",
    [userId]
  );
  if (!row) {
    return {
      discreetLockScreen: false,
      remindUpcoming: true,
      remindDue: true,
      remindFollowup: true,
      remindLowStock: true,
      remindCourseEnd: true,
      remindAppointments: true,
      remindFamilyVoice: true,
      quietStart: "22:30",
      quietEnd: "07:00",
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    discreetLockScreen: Boolean(row.discreet_lock_screen),
    remindUpcoming: Boolean(row.remind_upcoming),
    remindDue: Boolean(row.remind_due),
    remindFollowup: Boolean(row.remind_followup),
    remindLowStock: Boolean(row.remind_low_stock),
    remindCourseEnd: Boolean(row.remind_course_end),
    remindAppointments: Boolean(row.remind_appointments),
    remindFamilyVoice: Boolean(row.remind_family_voice),
    quietStart: String(row.quiet_start ?? "22:30"),
    quietEnd: String(row.quiet_end ?? "07:00"),
    updatedAt: String(row.updated_at),
  };
}

export async function updateMedicineNotificationSettings(
  userId: string,
  patch: Partial<MedicineNotificationSettings>
): Promise<MedicineNotificationSettings> {
  const cur = await getMedicineNotificationSettings(userId);
  const next: MedicineNotificationSettings = {
    discreetLockScreen: patch.discreetLockScreen ?? cur.discreetLockScreen,
    remindUpcoming: patch.remindUpcoming ?? cur.remindUpcoming,
    remindDue: patch.remindDue ?? cur.remindDue,
    remindFollowup: patch.remindFollowup ?? cur.remindFollowup,
    remindLowStock: patch.remindLowStock ?? cur.remindLowStock,
    remindCourseEnd: patch.remindCourseEnd ?? cur.remindCourseEnd,
    remindAppointments: patch.remindAppointments ?? cur.remindAppointments,
    remindFamilyVoice: patch.remindFamilyVoice ?? cur.remindFamilyVoice,
    quietStart: patch.quietStart ?? cur.quietStart,
    quietEnd: patch.quietEnd ?? cur.quietEnd,
    updatedAt: new Date().toISOString(),
  };

  await dbExecute(
    `INSERT INTO medicine_notification_settings (
      user_id, discreet_lock_screen, remind_upcoming, remind_due, remind_followup,
      remind_low_stock, remind_course_end, remind_appointments, remind_family_voice,
      quiet_start, quiet_end, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET
      discreet_lock_screen = EXCLUDED.discreet_lock_screen,
      remind_upcoming = EXCLUDED.remind_upcoming,
      remind_due = EXCLUDED.remind_due,
      remind_followup = EXCLUDED.remind_followup,
      remind_low_stock = EXCLUDED.remind_low_stock,
      remind_course_end = EXCLUDED.remind_course_end,
      remind_appointments = EXCLUDED.remind_appointments,
      remind_family_voice = EXCLUDED.remind_family_voice,
      quiet_start = EXCLUDED.quiet_start,
      quiet_end = EXCLUDED.quiet_end,
      updated_at = EXCLUDED.updated_at`,
    [
      userId,
      next.discreetLockScreen,
      next.remindUpcoming,
      next.remindDue,
      next.remindFollowup,
      next.remindLowStock,
      next.remindCourseEnd,
      next.remindAppointments,
      next.remindFamilyVoice,
      next.quietStart,
      next.quietEnd,
      next.updatedAt,
    ]
  );

  return next;
}

export async function getMedicineHistoryReport(
  viewer: AuthProfile,
  opts: {
    patientId?: string | null;
    range?: "today" | "7d" | "30d" | "custom";
    fromDate?: string | null;
    toDate?: string | null;
    scheduleId?: string | null;
  }
): Promise<MedicineHistoryReport> {
  const target = await resolveAuthorizedMedicinePatient(viewer, opts.patientId);
  const now = new Date();
  const todayLocal = getLocalDateInTimezone(now, target.patientTimezone);

  let fromDate = todayLocal;
  let toDate = todayLocal;
  if (opts.range === "7d") {
    const dates = getLastNDatesInTimezone(7, target.patientTimezone, now);
    fromDate = dates[dates.length - 1];
  } else if (opts.range === "30d") {
    const dates = getLastNDatesInTimezone(30, target.patientTimezone, now);
    fromDate = dates[dates.length - 1];
  } else if (opts.range === "custom" && opts.fromDate && opts.toDate) {
    fromDate = opts.fromDate;
    toDate = opts.toDate;
  }

  const occRows = await dbQueryAll<Record<string, unknown>>(
    opts.scheduleId
      ? `SELECT * FROM dose_occurrences
         WHERE guardian_id = ? AND local_date >= ? AND local_date <= ? AND schedule_id = ?
         ORDER BY local_date DESC, scheduled_time ASC`
      : `SELECT * FROM dose_occurrences
         WHERE guardian_id = ? AND local_date >= ? AND local_date <= ?
         ORDER BY local_date DESC, scheduled_time ASC`,
    opts.scheduleId
      ? [target.patientId, fromDate, toDate, opts.scheduleId]
      : [target.patientId, fromDate, toDate]
  );

  const occurrences: DoseOccurrence[] = occRows.map((r) => {
    const occ: DoseOccurrence = {
      id: String(r.id),
      scheduleId: (r.schedule_id as string | null) ?? null,
      guardianId: String(r.guardian_id),
      localDate: String(r.local_date).slice(0, 10),
      scheduledTime: String(r.scheduled_time),
      scheduledForUtc: String(r.scheduled_for_utc),
      labelSnapshot: String(r.label_snapshot),
      genericNameSnapshot: String(r.generic_name_snapshot ?? ""),
      dosageSnapshot: String(r.dosage_snapshot),
      instructionsSnapshot: String(r.instructions_snapshot ?? ""),
      stripImageSnapshot: String(r.strip_image_snapshot ?? ""),
      status: r.status as DoseOccurrence["status"],
      snoozedUntilUtc: (r.snoozed_until_utc as string | null) ?? null,
      confirmedAtUtc: (r.confirmed_at_utc as string | null) ?? null,
      confirmedSource: (r.confirmed_source as string | null) ?? null,
      updatedAt: String(r.updated_at),
    };
    occ.derivedState = deriveDoseState(occ, now.getTime());
    return occ;
  });

  const corrRows = await dbQueryAll<Record<string, unknown>>(
    `SELECT * FROM dose_corrections WHERE guardian_id = ? ORDER BY corrected_at_utc DESC LIMIT 40`,
    [target.patientId]
  );
  const corrections: DoseCorrection[] = corrRows.map((c) => ({
    id: String(c.id),
    occurrenceId: String(c.occurrence_id),
    guardianId: String(c.guardian_id),
    previousStatus: c.previous_status as DoseCorrection["previousStatus"],
    newStatus: c.new_status as DoseCorrection["newStatus"],
    reason: String(c.reason ?? ""),
    correctedAtUtc: String(c.corrected_at_utc),
  }));

  const byDate = new Map<string, MedicineHistoryPoint>();
  const nowMs = now.getTime();
  let scheduledPastOrDue = 0;
  let recorded = 0;
  let skipped = 0;
  let unconfirmed = 0;
  let snoozedCount = 0;
  let upcomingFuture = 0;

  for (const o of occurrences) {
    const point = byDate.get(o.localDate) ?? {
      localDate: o.localDate,
      scheduledPastOrDue: 0,
      recorded: 0,
      skipped: 0,
      unconfirmed: 0,
      upcomingFuture: 0,
    };

    const isFuture =
      o.status === "scheduled" &&
      Date.parse(o.scheduledForUtc) > nowMs + 15 * 60_000;

    if (o.snoozedUntilUtc) snoozedCount++;

    if (isFuture) {
      upcomingFuture++;
      point.upcomingFuture++;
    } else {
      // Strictly exclude future scheduled doses from denominator!
      scheduledPastOrDue++;
      point.scheduledPastOrDue++;
      if (o.status === "taken") {
        recorded++;
        point.recorded++;
      } else if (o.status === "skipped") {
        skipped++;
        point.skipped++;
      } else {
        unconfirmed++;
        point.unconfirmed++;
      }
    }

    byDate.set(o.localDate, point);
  }

  const dailySeries = Array.from(byDate.values()).sort((a, b) =>
    a.localDate.localeCompare(b.localDate)
  );

  const schedules = await listExtendedMedicationSchedules(target.patientId);
  const courses = await buildMedicineCoursesSummary(
    target.patientId,
    schedules,
    todayLocal
  );

  return {
    patientName: target.patientName,
    timezone: target.patientTimezone,
    fromDate,
    toDate,
    totals: {
      scheduledPastOrDue,
      recorded,
      skipped,
      unconfirmed,
      snoozedCount,
      correctionsCount: corrections.length,
      upcomingFuture,
      recordedRatePercent:
        scheduledPastOrDue > 0
          ? Math.round((recorded / scheduledPastOrDue) * 100)
          : null,
    },
    dailySeries,
    occurrences,
    corrections,
    courses,
    generatedAtUtc: now.toISOString(),
  };
}

// ============================================================================
// Unified Medicines Hub Payload
// ============================================================================

export async function getMedicinesHubPayload(
  viewer: AuthProfile,
  requestedPatientId?: string | null
): Promise<MedicinesHubPayload> {
  const target = await resolveAuthorizedMedicinePatient(
    viewer,
    requestedPatientId
  );
  const now = new Date();
  const localDate = getLocalDateInTimezone(now, target.patientTimezone);

  await ensureDoseOccurrencesForDate(
    target.patientId,
    target.patientTimezone,
    localDate
  );

  const [
    schedules,
    todayDoses,
    prescriptions,
    refillRequests,
    voiceReminders,
    { investigations, followUps },
    notificationSettings,
    corrRows,
  ] = await Promise.all([
    listExtendedMedicationSchedules(target.patientId),
    listDoseOccurrencesForDate(target.patientId, localDate),
    listPrescriptionsForAuthorizedViewer(viewer, target.patientId),
    listMedicineRefills(target.patientId),
    listMedicineVoiceReminders(target.patientId),
    listInvestigationsAndFollowUps(target.patientId),
    getMedicineNotificationSettings(viewer.id),
    dbQueryAll<Record<string, unknown>>(
      "SELECT * FROM dose_corrections WHERE guardian_id = ? ORDER BY corrected_at_utc DESC LIMIT 20",
      [target.patientId]
    ),
  ]);

  const [courses, inventory] = await Promise.all([
    buildMedicineCoursesSummary(target.patientId, schedules, localDate),
    listMedicineInventory(target.patientId, schedules),
  ]);

  const corrections: DoseCorrection[] = corrRows.map((c) => ({
    id: String(c.id),
    occurrenceId: String(c.occurrence_id),
    guardianId: String(c.guardian_id),
    previousStatus: c.previous_status as DoseCorrection["previousStatus"],
    newStatus: c.new_status as DoseCorrection["newStatus"],
    reason: String(c.reason ?? ""),
    correctedAtUtc: String(c.corrected_at_utc),
  }));

  const aiProvider = getPrescriptionAiProvider();

  return {
    patientId: target.patientId,
    patientName: target.patientName,
    viewerRole: target.viewerRole,
    canEditSchedules: true,
    canRecordDose: target.isSelf, // Caregivers NEVER mark a parent's medicine as taken!
    canManagePrescriptions: true,
    timezone: target.patientTimezone,
    localDate,
    aiConfigured: aiProvider.isConfigured(),
    aiProviderName: aiProvider.name,
    schedules,
    todayDoses,
    courses,
    inventory,
    refillRequests,
    prescriptions,
    investigations,
    followUps,
    voiceReminders,
    notificationSettings,
    corrections,
    lastSyncedAtUtc: now.toISOString(),
  };
}
