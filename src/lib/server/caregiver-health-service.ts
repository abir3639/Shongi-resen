import crypto from "node:crypto";
import type { AuthProfile } from "@/lib/domain/types";
import { getLocalDateInTimezone, normalizeTimezone } from "@/lib/timezone";
import { AuthError, generateOpaqueToken, hashSecret } from "./auth";
import {
  assertSameCareCircle,
  createCareTask,
  performCareTaskAction,
} from "./caregiver-family-service";
import {
  dbExecute,
  dbQueryAll,
  dbQueryOne,
  dbTransaction,
  parseJsonValue,
} from "./db";
import type { DoctorVisitReportPayload } from "./doctor-visit-pdf";
import { createAndDispatchNotification } from "./push";
import {
  ALLOWED_VAULT_MIMES,
  VAULT_MAX_FILE_BYTES,
  VAULT_SIGNED_READ_TTL_SECONDS,
  VAULT_UPLOAD_INTENT_TTL_SECONDS,
  type VaultStorageProvider,
  buildVaultObjectPath,
  createLocalSignedReadUrl,
  decodeBase64DataUrl,
  getVaultStorageAdapter,
  normalizeVaultMime,
  validateVaultBinary,
} from "./vault-storage";

export type VaultDocumentCategory =
  | "prescription"
  | "test_report"
  | "hospital_document"
  | "vaccination"
  | "certificate"
  | "insurance"
  | "doctor_contact"
  | "emergency_info";

export interface DoctorAppointmentRecord {
  id: string;
  poolId: string;
  guardianId: string;
  title: string;
  clinicianName: string;
  specialty: string;
  clinicName: string;
  clinicPhone: string;
  clinicAddress: string;
  scheduledAtUtc: string;
  timezone: string;
  notes: string;
  questions: string[];
  assignedToId: string | null;
  assignedToName: string | null;
  linkedTaskId: string | null;
  status: "scheduled" | "completed" | "cancelled";
  createdBy: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface HealthVaultDocumentRecord {
  id: string;
  poolId: string;
  guardianId: string;
  uploadedBy: string;
  title: string;
  category: VaultDocumentCategory;
  documentDate: string | null;
  providerName: string;
  notes: string;
  tags: string[];
  mimeType: string;
  fileDataUrl: string;
  /** True when a file is stored (private object storage or legacy inline). */
  hasFile?: boolean;
  storageProvider?: VaultStorageProvider;
  fileSizeBytes: number;
  ocrDraft: Record<string, unknown> | null;
  ocrSourceLabel: string;
  sharedWithCaregivers: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface DoctorVisitShareRecord {
  id: string;
  guardianId: string;
  recipientLabel: string;
  /** Display name of the family member who prepared the share (parent review). */
  createdByName?: string | null;
  includedSections: string[];
  dateFrom: string;
  dateTo: string;
  parentAuthorized: boolean;
  parentAuthorizedAt: string | null;
  expiresAtUtc: string;
  revokedAtUtc: string | null;
  createdAtUtc: string;
}

export interface CaregiverHealthGrant {
  poolId: string;
  guardianId: string;
  guardianName: string;
  guardianTimezone: string;
  shareMedicines: boolean;
  shareMeals: boolean;
  shareGames: boolean;
  shareCheckIns: boolean;
  shareEmergency: boolean;
  roleTemplate: string;
}

export interface HealthVaultUploadIntent {
  intentId: string;
  uploadUrl: string;
  method: "PUT";
  headers?: Record<string, string>;
  storageProvider: Exclude<VaultStorageProvider, "inline_legacy">;
  mimeType: string;
  maxFileBytes: number;
  expiresAtUtc: string;
}

export interface HealthVaultDocumentAccess {
  id: string;
  title: string;
  mimeType: string;
  signedUrl: string;
  expiresAtUtc: string;
  storageProvider: VaultStorageProvider;
  fileSizeBytes: number;
}

export async function getAuthorizedHealthGrant(
  user: AuthProfile,
  guardianId: string
): Promise<CaregiverHealthGrant> {
  const gProfile = await dbQueryOne<{
    id: string;
    display_name: string;
    timezone: string;
  }>("SELECT id, display_name, timezone FROM profiles WHERE id = ?", [
    guardianId,
  ]);
  if (!gProfile) throw new AuthError("Parent profile not found.", 404);

  if (user.id === guardianId && user.role === "guardian") {
    const pm = await dbQueryOne<{ pool_id: string }>(
      "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
      [user.id]
    );
    return {
      poolId: pm?.pool_id || "",
      guardianId,
      guardianName: gProfile.display_name,
      guardianTimezone: normalizeTimezone(gProfile.timezone),
      shareMedicines: true,
      shareMeals: true,
      shareGames: true,
      shareCheckIns: true,
      shareEmergency: true,
      roleTemplate: "guardian",
    };
  }

  const row = await dbQueryOne<{
    pool_id: string;
    share_medicines: number | boolean;
    share_meals: number | boolean;
    share_games: number | boolean;
    share_check_ins: number | boolean;
    share_emergency: number | boolean;
    role_template: string | null;
  }>(
    `SELECT g.pool_id, g.share_medicines, g.share_meals, g.share_games,
            g.share_check_ins, g.share_emergency, g.role_template
     FROM guardian_sharing_grants g
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved'
     LIMIT 1`,
    [guardianId, user.id]
  );

  if (!row) {
    throw new AuthError(
      "You do not have approved access to this parent's health records.",
      403,
      "GRANT_REQUIRED"
    );
  }

  return {
    poolId: row.pool_id,
    guardianId,
    guardianName: gProfile.display_name,
    guardianTimezone: normalizeTimezone(gProfile.timezone),
    shareMedicines: Boolean(row.share_medicines),
    shareMeals: Boolean(row.share_meals),
    shareGames: Boolean(row.share_games),
    shareCheckIns: Boolean(row.share_check_ins),
    shareEmergency: Boolean(row.share_emergency),
    roleTemplate: row.role_template || "co_caregiver",
  };
}

/**
 * Authorized sugar readings for ONE selected parent (requires share_medicines OR share_check_ins).
 * Never combines values across parents.
 */
export async function listAuthorizedSugarReadings(
  user: AuthProfile,
  guardianId: string
): Promise<
  {
    id: string;
    valueMmol: string;
    unit: string;
    context: string;
    localDate: string;
    recordedAtUtc: string;
    source: string;
  }[]
> {
  const grant = await getAuthorizedHealthGrant(user, guardianId);
  if (!grant.shareMedicines && !grant.shareCheckIns) {
    return [];
  }
  const rows = await dbQueryAll<{
    id: string;
    mmol: number;
    timing: string;
    recorded_at_utc: string;
  }>(
    `SELECT id, mmol, timing, recorded_at_utc
     FROM sugar_readings
     WHERE guardian_id = ?
     ORDER BY recorded_at_utc DESC
     LIMIT 60`,
    [guardianId]
  );
  return rows.map((r) => ({
    id: r.id,
    valueMmol: String(r.mmol),
    unit: "mmol/L",
    context: r.timing || "Random",
    localDate: getLocalDateInTimezone(
      new Date(r.recorded_at_utc),
      grant.guardianTimezone
    ),
    recordedAtUtc: r.recorded_at_utc,
    source: "Parent-reported",
  }));
}

// =============================================================================
// Synchronized Doctor Appointments
// =============================================================================

export async function listDoctorAppointments(
  user: AuthProfile,
  guardianId: string
): Promise<DoctorAppointmentRecord[]> {
  const grant = await getAuthorizedHealthGrant(user, guardianId);
  // Phase 8: local helpers only see tasks explicitly assigned to them
  if (!grant.shareMedicines || grant.roleTemplate === "local_helper") return [];

  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT a.*, p.display_name AS assigned_to_name
     FROM doctor_appointments a
     LEFT JOIN profiles p ON p.id = a.assigned_to_id
     WHERE a.guardian_id = ?
     ORDER BY a.scheduled_at_utc ASC`,
    [guardianId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    poolId: String(r.pool_id),
    guardianId: String(r.guardian_id),
    title: String(r.title),
    clinicianName: String(r.clinician_name ?? ""),
    specialty: String(r.specialty ?? ""),
    clinicName: String(r.clinic_name ?? ""),
    clinicPhone: String(r.clinic_phone ?? ""),
    clinicAddress: String(r.clinic_address ?? ""),
    scheduledAtUtc: String(r.scheduled_at_utc),
    timezone: normalizeTimezone(String(r.timezone ?? grant.guardianTimezone)),
    notes: String(r.notes ?? ""),
    questions: parseJsonValue<string[]>(r.questions_json, []),
    assignedToId: (r.assigned_to_id as string | null) ?? null,
    assignedToName: (r.assigned_to_name as string | null) ?? null,
    linkedTaskId: (r.linked_task_id as string | null) ?? null,
    status: String(r.status) as DoctorAppointmentRecord["status"],
    createdBy: String(r.created_by),
    createdAtUtc: String(r.created_at_utc),
    updatedAtUtc: String(r.updated_at_utc),
  }));
}

export async function createDoctorAppointment(
  user: AuthProfile,
  input: {
    guardianId: string;
    title: string;
    clinicianName?: string;
    specialty?: string;
    clinicName?: string;
    clinicPhone?: string;
    clinicAddress?: string;
    scheduledAtUtc: string;
    timezone?: string;
    notes?: string;
    questions?: string[];
    assignedToId?: string | null;
  }
): Promise<DoctorAppointmentRecord> {
  const grant = await getAuthorizedHealthGrant(user, input.guardianId);
  if (!grant.shareMedicines || grant.roleTemplate === "local_helper") {
    throw new AuthError(
      "Medicines/health sharing approval is required to manage doctor appointments.",
      403
    );
  }
  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new AuthError("Appointment title is required.", 400);
  if (Number.isNaN(Date.parse(input.scheduledAtUtc))) {
    throw new AuthError("Appointment time is not a valid date.", 400);
  }
  if (user.role === "caregiver") {
    await assertSameCareCircle(
      input.guardianId,
      grant.poolId,
      input.assignedToId ?? null,
      "person accompanying"
    );
  }

  const apptId = crypto.randomUUID();
  const tz = normalizeTimezone(input.timezone || grant.guardianTimezone);
  const nowIso = new Date().toISOString();

  // Create synchronized linked care_task if caregiver creates it
  let linkedTaskId: string | null = null;
  if (user.role === "caregiver") {
    const task = await createCareTask(user, {
      guardianId: input.guardianId,
      title: cleanTitle,
      instructions: [
        input.clinicianName?.trim() ? `Doctor: ${input.clinicianName.trim()}` : "",
        input.clinicName?.trim() ? `Clinic: ${input.clinicName.trim()}` : "",
        input.notes?.trim() || "",
      ]
        .filter(Boolean)
        .join(" · "),
      category: "appointment",
      ownerId: input.assignedToId ?? null,
      dueAtUtc: input.scheduledAtUtc,
      dueTimezone: tz,
      linkedAppointmentId: apptId,
    });
    linkedTaskId = task.id;
  }

  await dbExecute(
    `INSERT INTO doctor_appointments (
      id, pool_id, guardian_id, title, clinician_name, specialty,
      clinic_name, clinic_phone, clinic_address, scheduled_at_utc, timezone,
      notes, questions_json, assigned_to_id, linked_task_id, status,
      created_by, created_at_utc, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)`,
    [
      apptId,
      grant.poolId,
      input.guardianId,
      cleanTitle.slice(0, 140),
      (input.clinicianName ?? "").trim().slice(0, 100),
      (input.specialty ?? "").trim().slice(0, 80),
      (input.clinicName ?? "").trim().slice(0, 120),
      (input.clinicPhone ?? "").trim().slice(0, 40),
      (input.clinicAddress ?? "").trim().slice(0, 200),
      input.scheduledAtUtc,
      tz,
      (input.notes ?? "").trim().slice(0, 500),
      JSON.stringify((input.questions ?? []).map((q) => q.trim()).filter(Boolean)),
      input.assignedToId ?? null,
      linkedTaskId,
      user.id,
      nowIso,
      nowIso,
    ]
  );

  const list = await listDoctorAppointments(user, input.guardianId);
  const created = list.find((a) => a.id === apptId)!;

  // Phase 8: the parent is told about appointments family members add for them
  if (user.role === "caregiver") {
    const when = new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: tz,
    }).format(new Date(input.scheduledAtUtc));
    const whenBn = new Intl.DateTimeFormat("bn-BD", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: tz,
    }).format(new Date(input.scheduledAtUtc));
    await createAndDispatchNotification({
      recipientId: input.guardianId,
      guardianId: input.guardianId,
      category: "appointments",
      priority: "routine",
      titleEn: `${user.displayName} added a doctor appointment`,
      titleBn: `${user.displayName} একটি ডাক্তার অ্যাপয়েন্টমেন্ট যোগ করেছেন`,
      bodyEn: `${cleanTitle} · ${when}`,
      bodyBn: `${cleanTitle} · ${whenBn}`,
      deepLink: "/parent",
      dedupeKey: `appt-new:${apptId}`,
    });
  }
  return created;
}

export async function updateDoctorAppointment(
  user: AuthProfile,
  appointmentId: string,
  patch: {
    title?: string;
    clinicianName?: string;
    scheduledAtUtc?: string;
    notes?: string;
    questions?: string[];
    assignedToId?: string | null;
    status?: "scheduled" | "completed" | "cancelled";
  }
): Promise<DoctorAppointmentRecord> {
  const existing = await dbQueryOne<{
    id: string;
    guardian_id: string;
    title: string;
    clinician_name: string;
    scheduled_at_utc: string;
    timezone: string;
    notes: string;
    questions_json: unknown;
    assigned_to_id: string | null;
    linked_task_id: string | null;
    status: "scheduled" | "completed" | "cancelled";
  }>("SELECT * FROM doctor_appointments WHERE id = ?", [appointmentId]);
  if (!existing) throw new AuthError("Appointment not found.", 404);

  const grant = await getAuthorizedHealthGrant(user, existing.guardian_id);
  if (!grant.shareMedicines || grant.roleTemplate === "local_helper") {
    throw new AuthError("Not authorized to update appointments.", 403);
  }

  const nowIso = new Date().toISOString();
  const nextTitle = patch.title?.trim() || existing.title;
  const nextSched = patch.scheduledAtUtc || existing.scheduled_at_utc;
  const nextAssigned =
    patch.assignedToId !== undefined ? patch.assignedToId : existing.assigned_to_id;
  const nextStatus = patch.status ?? existing.status;

  await dbExecute(
    `UPDATE doctor_appointments
     SET title = ?, clinician_name = ?, scheduled_at_utc = ?, notes = ?,
         questions_json = ?, assigned_to_id = ?, status = ?, updated_at_utc = ?
     WHERE id = ?`,
    [
      nextTitle,
      patch.clinicianName !== undefined
        ? patch.clinicianName.trim()
        : existing.clinician_name,
      nextSched,
      patch.notes !== undefined ? patch.notes.trim() : existing.notes,
      patch.questions !== undefined
        ? JSON.stringify(patch.questions.map((q) => q.trim()).filter(Boolean))
        : typeof existing.questions_json === "string"
          ? existing.questions_json
          : JSON.stringify(existing.questions_json ?? []),
      nextAssigned,
      nextStatus,
      nowIso,
      appointmentId,
    ]
  );

  // Synchronize linked care_task automatically!
  if (existing.linked_task_id && user.role === "caregiver") {
    if (patch.status === "cancelled") {
      await performCareTaskAction(user, existing.linked_task_id, {
        action: "cancel",
        note: "Linked doctor appointment cancelled",
      }).catch(() => {});
    } else if (patch.status === "completed") {
      await performCareTaskAction(user, existing.linked_task_id, {
        action: "complete",
        note: "Linked doctor appointment completed",
      }).catch(() => {});
    } else if (patch.scheduledAtUtc) {
      await performCareTaskAction(user, existing.linked_task_id, {
        action: "reschedule",
        dueAtUtc: patch.scheduledAtUtc,
        dueTimezone: existing.timezone,
      }).catch(() => {});
    }
    if (
      patch.assignedToId !== undefined &&
      patch.status !== "cancelled" &&
      patch.status !== "completed"
    ) {
      await performCareTaskAction(user, existing.linked_task_id, {
        action: "assign",
        ownerId: patch.assignedToId,
      }).catch(() => {});
    }
  }

  const list = await listDoctorAppointments(user, existing.guardian_id);
  return list.find((a) => a.id === appointmentId)!;
}

// =============================================================================
// Private Health Vault (permission-scoped search, private upload, OCR draft)
// =============================================================================

export async function listHealthVaultDocuments(
  user: AuthProfile,
  guardianId: string,
  filter?: { category?: string; query?: string }
): Promise<HealthVaultDocumentRecord[]> {
  const grant = await getAuthorizedHealthGrant(user, guardianId);
  const isGuardian = user.id === guardianId && user.role === "guardian";

  // Restricted caregiver without share_medicines CANNOT list or search health vault!
  // Phase 8: local helpers never see the vault.
  if (!isGuardian && (!grant.shareMedicines || grant.roleTemplate === "local_helper")) {
    return [];
  }

  // P1-8: Select ONLY metadata columns so legacy inline base64 strings never cross the DB wire during listing
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT id, pool_id, guardian_id, uploaded_by, title, category, document_date,
            provider_name, notes, tags_json, mime_type, file_size_bytes,
            ocr_draft_json, ocr_source_label, shared_with_caregivers,
            storage_provider, storage_object_path,
            CASE WHEN file_data_url <> '' THEN 1 ELSE 0 END AS has_legacy_inline,
            created_at_utc, updated_at_utc
     FROM health_vault_documents
     WHERE guardian_id = ?
       ${isGuardian ? "" : "AND shared_with_caregivers = TRUE"}
       ${filter?.category && filter.category !== "all" ? "AND category = ?" : ""}
     ORDER BY COALESCE(document_date, created_at_utc) DESC`,
    filter?.category && filter.category !== "all"
      ? [guardianId, filter.category]
      : [guardianId]
  );

  const q = filter?.query?.trim().toLowerCase() ?? "";
  return rows
    .map((r) => ({
      id: String(r.id),
      poolId: String(r.pool_id),
      guardianId: String(r.guardian_id),
      uploadedBy: String(r.uploaded_by),
      title: String(r.title),
      category: String(r.category) as VaultDocumentCategory,
      documentDate: (r.document_date as string | null) ?? null,
      providerName: String(r.provider_name ?? ""),
      notes: String(r.notes ?? ""),
      tags: parseJsonValue<string[]>(r.tags_json, []),
      mimeType: String(r.mime_type ?? "application/octet-stream"),
      fileDataUrl: "",
      hasFile: Boolean(r.storage_object_path || Number(r.has_legacy_inline) === 1),
      storageProvider: (String(r.storage_provider || "inline_legacy") as VaultStorageProvider),
      fileSizeBytes: Number(r.file_size_bytes ?? 0),
      ocrDraft: parseJsonValue<Record<string, unknown> | null>(
        r.ocr_draft_json,
        null
      ),
      ocrSourceLabel: String(r.ocr_source_label ?? ""),
      sharedWithCaregivers: Boolean(r.shared_with_caregivers),
      createdAtUtc: String(r.created_at_utc),
      updatedAtUtc: String(r.updated_at_utc),
    }))
    .filter((doc) => {
      if (!q) return true;
      const haystack =
        `${doc.title} ${doc.providerName} ${doc.notes} ${doc.category} ${doc.tags.join(" ")}`.toLowerCase();
      return haystack.includes(q);
    });
}

/**
 * Authorizes a short-lived, single-use binary upload into the private Health
 * Vault bucket (Supabase Storage in hosted mode, private local disk in dev/test).
 */
export async function createHealthVaultUploadIntent(
  user: AuthProfile,
  input: {
    guardianId: string;
    mimeType: string;
    fileSizeBytes: number;
  }
): Promise<HealthVaultUploadIntent> {
  const grant = await getAuthorizedHealthGrant(user, input.guardianId);
  const isGuardian = user.id === input.guardianId && user.role === "guardian";
  if (!isGuardian && (!grant.shareMedicines || grant.roleTemplate === "local_helper")) {
    throw new AuthError("Health document upload permission required.", 403);
  }

  const mime = normalizeVaultMime(input.mimeType);
  if (!ALLOWED_VAULT_MIMES.has(mime)) {
    throw new AuthError(
      "Only JPG, PNG, WEBP, and PDF files are accepted in the Health Vault.",
      400,
      "INVALID_VAULT_FILE"
    );
  }
  if (!Number.isFinite(input.fileSizeBytes) || input.fileSizeBytes <= 0) {
    throw new AuthError("Uploaded file is empty.", 400, "EMPTY_VAULT_FILE");
  }
  if (input.fileSizeBytes > VAULT_MAX_FILE_BYTES) {
    throw new AuthError(
      "Document exceeds maximum upload size (10 MB).",
      413,
      "VAULT_FILE_TOO_LARGE"
    );
  }

  const adapter = getVaultStorageAdapter();
  const intentId = crypto.randomUUID();
  const objectPath = buildVaultObjectPath(input.guardianId, mime);
  const now = Date.now();
  const expiresAtMs = now + VAULT_UPLOAD_INTENT_TTL_SECONDS * 1000;
  const nowIso = new Date(now).toISOString();
  const expiresAtUtc = new Date(expiresAtMs).toISOString();

  await dbExecute(
    `INSERT INTO health_vault_upload_intents (
      id, guardian_id, uploaded_by, storage_provider, storage_bucket,
      storage_object_path, expected_mime_type, expected_size_bytes,
      status, expires_at_utc, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    [
      intentId,
      input.guardianId,
      user.id,
      adapter.provider,
      adapter.bucket,
      objectPath,
      mime,
      Math.round(input.fileSizeBytes),
      expiresAtUtc,
      nowIso,
    ]
  );

  const signed = await adapter.createSignedUploadUrl(
    objectPath,
    intentId,
    user.id,
    expiresAtMs
  );

  return {
    intentId,
    uploadUrl: signed.uploadUrl,
    method: signed.method,
    headers: signed.headers,
    storageProvider: adapter.provider,
    mimeType: mime,
    maxFileBytes: VAULT_MAX_FILE_BYTES,
    expiresAtUtc,
  };
}

export async function createHealthVaultDocument(
  user: AuthProfile,
  input: {
    guardianId: string;
    title: string;
    category: VaultDocumentCategory;
    documentDate?: string | null;
    providerName?: string;
    notes?: string;
    tags?: string[];
    mimeType?: string;
    fileDataUrl?: string;
    uploadIntentId?: string;
    ocrDraft?: Record<string, unknown> | null;
    ocrSourceLabel?: string;
    sharedWithCaregivers?: boolean;
  }
): Promise<HealthVaultDocumentRecord> {
  const grant = await getAuthorizedHealthGrant(user, input.guardianId);
  const isGuardian = user.id === input.guardianId && user.role === "guardian";
  if (!isGuardian && (!grant.shareMedicines || grant.roleTemplate === "local_helper")) {
    throw new AuthError("Health document upload permission required.", 403);
  }

  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new AuthError("Document title is required.", 400);

  const adapter = getVaultStorageAdapter();
  const nowIso = new Date().toISOString();

  let mimeType = (input.mimeType ?? "application/octet-stream").toLowerCase();
  let fileSizeBytes = 0;
  let storageProvider: VaultStorageProvider = "inline_legacy";
  let storageBucket = "";
  let storageObjectPath = "";
  let sha256Checksum = "";
  let verifiedAtUtc: string | null = null;

  if (input.uploadIntentId) {
    // New direct private storage commit path
    const intent = await dbQueryOne<{
      id: string;
      guardian_id: string;
      uploaded_by: string;
      storage_provider: Exclude<VaultStorageProvider, "inline_legacy">;
      storage_bucket: string;
      storage_object_path: string;
      expected_mime_type: string;
      status: string;
      expires_at_utc: string;
    }>("SELECT * FROM health_vault_upload_intents WHERE id = ?", [
      input.uploadIntentId,
    ]);

    if (
      !intent ||
      intent.uploaded_by !== user.id ||
      intent.guardian_id !== input.guardianId
    ) {
      throw new AuthError("Upload authorization not found.", 404, "UPLOAD_INTENT_NOT_FOUND");
    }
    if (intent.status === "committed") {
      throw new AuthError("Upload authorization was already used.", 409, "UPLOAD_ALREADY_COMMITTED");
    }
    if (Date.parse(intent.expires_at_utc) <= Date.now()) {
      throw new AuthError("Upload session expired. Please retry upload.", 410, "UPLOAD_INTENT_EXPIRED");
    }

    const uploadedBytes = await adapter.downloadObject(intent.storage_object_path);
    if (!uploadedBytes) {
      throw new AuthError(
        "File upload did not reach private storage. Please retry upload.",
        400,
        "UPLOAD_OBJECT_MISSING"
      );
    }

    try {
      const checked = validateVaultBinary(uploadedBytes, intent.expected_mime_type);
      mimeType = checked.mimeType;
      fileSizeBytes = checked.sizeBytes;
      sha256Checksum = checked.sha256;
      storageProvider = intent.storage_provider;
      storageBucket = intent.storage_bucket;
      storageObjectPath = intent.storage_object_path;
      verifiedAtUtc = nowIso;
    } catch (err) {
      // Remove invalid/corrupt object immediately so it cannot linger in private storage
      await adapter.deleteObject(intent.storage_object_path).catch(() => undefined);
      await dbExecute(
        "UPDATE health_vault_upload_intents SET status = 'cleaned' WHERE id = ?",
        [intent.id]
      );
      throw err;
    }

    await dbExecute(
      "UPDATE health_vault_upload_intents SET status = 'committed', sha256_checksum = ? WHERE id = ?",
      [sha256Checksum, intent.id]
    );
  } else if ((input.fileDataUrl ?? "").trim()) {
    // Backward-compatible base64 upload path -> automatically writes directly to private storage
    const decoded = decodeBase64DataUrl(input.fileDataUrl!.trim());
    const checked = validateVaultBinary(decoded.buffer, decoded.mimeType, 3_200_000);
    const objPath = buildVaultObjectPath(input.guardianId, checked.mimeType);
    await adapter.uploadObject(objPath, decoded.buffer, checked.mimeType);

    mimeType = checked.mimeType;
    fileSizeBytes = checked.sizeBytes;
    sha256Checksum = checked.sha256;
    storageProvider = adapter.provider;
    storageBucket = adapter.bucket;
    storageObjectPath = objPath;
    verifiedAtUtc = nowIso;
  }

  const id = crypto.randomUUID();
  await dbExecute(
    `INSERT INTO health_vault_documents (
      id, pool_id, guardian_id, uploaded_by, title, category, document_date,
      provider_name, notes, tags_json, mime_type, file_data_url, file_size_bytes,
      storage_provider, storage_bucket, storage_object_path, sha256_checksum,
      migrated_at_utc, verified_at_utc,
      ocr_draft_json, ocr_source_label, shared_with_caregivers, created_at_utc, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      grant.poolId,
      input.guardianId,
      user.id,
      cleanTitle.slice(0, 140),
      input.category,
      input.documentDate || null,
      (input.providerName ?? "").trim().slice(0, 120),
      (input.notes ?? "").trim().slice(0, 800),
      JSON.stringify((input.tags ?? []).map((t) => t.trim()).filter(Boolean)),
      mimeType,
      fileSizeBytes,
      storageProvider,
      storageBucket,
      storageObjectPath,
      sha256Checksum,
      storageObjectPath ? nowIso : null,
      verifiedAtUtc,
      input.ocrDraft ? JSON.stringify(input.ocrDraft) : null,
      (input.ocrSourceLabel ?? "").trim().slice(0, 120),
      input.sharedWithCaregivers === undefined ? true : Boolean(input.sharedWithCaregivers),
      nowIso,
      nowIso,
    ]
  );

  const docs = await listHealthVaultDocuments(user, input.guardianId);
  return docs.find((d) => d.id === id)!;
}

/**
 * Issues a short-lived signed read URL (90s TTL) for one vault attachment after
 * verifying live parent consent, medicines grant, non-local-helper role, and
 * per-document `shared_with_caregivers`. Works seamlessly for private object
 * storage AND backward-compatible legacy base64 rows.
 */
export async function getHealthVaultDocumentAccess(
  user: AuthProfile,
  documentId: string,
  options?: { download?: boolean; ttlSeconds?: number }
): Promise<HealthVaultDocumentAccess> {
  const row = await dbQueryOne<{
    id: string;
    title: string;
    guardian_id: string;
    mime_type: string;
    file_size_bytes: number;
    file_data_url: string | null;
    storage_provider: VaultStorageProvider | null;
    storage_object_path: string | null;
    shared_with_caregivers: number | boolean;
  }>(
    `SELECT id, title, guardian_id, mime_type, file_size_bytes, file_data_url,
            storage_provider, storage_object_path, shared_with_caregivers
     FROM health_vault_documents WHERE id = ?`,
    [documentId]
  );
  if (!row) throw new AuthError("Document not found.", 404);
  const grant = await getAuthorizedHealthGrant(user, row.guardian_id);
  const isGuardian = user.id === row.guardian_id && user.role === "guardian";
  if (
    !isGuardian &&
    (!grant.shareMedicines ||
      grant.roleTemplate === "local_helper" ||
      !row.shared_with_caregivers)
  ) {
    throw new AuthError("You do not have access to this document.", 403);
  }

  const ttl = options?.ttlSeconds ?? VAULT_SIGNED_READ_TTL_SECONDS;
  const provider: VaultStorageProvider = row.storage_object_path
    ? (row.storage_provider || "local_disk")
    : "inline_legacy";

  if (row.storage_object_path) {
    const adapter = getVaultStorageAdapter();
    const signed = await adapter.createSignedReadUrl(
      row.storage_object_path,
      row.id,
      user.id,
      ttl,
      Boolean(options?.download)
    );
    return {
      id: row.id,
      title: row.title,
      mimeType: row.mime_type || "application/octet-stream",
      signedUrl: signed.signedUrl,
      expiresAtUtc: signed.expiresAtUtc,
      storageProvider: provider,
      fileSizeBytes: Number(row.file_size_bytes ?? 0),
    };
  }

  if (row.file_data_url) {
    // Backward-compatible legacy base64 row served via short-lived signed blob URL
    const signed = createLocalSignedReadUrl({
      documentId: row.id,
      viewerUserId: user.id,
      ttlSeconds: ttl,
      download: Boolean(options?.download),
    });
    return {
      id: row.id,
      title: row.title,
      mimeType: row.mime_type || "application/octet-stream",
      signedUrl: signed.signedUrl,
      expiresAtUtc: signed.expiresAtUtc,
      storageProvider: "inline_legacy",
      fileSizeBytes: Number(row.file_size_bytes ?? 0),
    };
  }

  throw new AuthError("This document does not have an attached file.", 404, "NO_VAULT_FILE");
}

/**
 * Server-side binary read (used by `/api/caregiver/vault/blob` and backward-
 * compatible server tests). Re-verifies permissions on every call!
 */
export async function getHealthVaultDocumentBinary(
  user: AuthProfile,
  documentId: string
): Promise<{
  id: string;
  title: string;
  mimeType: string;
  buffer: Buffer;
  storageProvider: VaultStorageProvider;
}> {
  const row = await dbQueryOne<{
    id: string;
    title: string;
    guardian_id: string;
    mime_type: string;
    file_data_url: string | null;
    storage_provider: VaultStorageProvider | null;
    storage_object_path: string | null;
    shared_with_caregivers: number | boolean;
  }>(
    `SELECT id, title, guardian_id, mime_type, file_data_url,
            storage_provider, storage_object_path, shared_with_caregivers
     FROM health_vault_documents WHERE id = ?`,
    [documentId]
  );
  if (!row) throw new AuthError("Document not found.", 404);
  const grant = await getAuthorizedHealthGrant(user, row.guardian_id);
  const isGuardian = user.id === row.guardian_id && user.role === "guardian";
  if (
    !isGuardian &&
    (!grant.shareMedicines ||
      grant.roleTemplate === "local_helper" ||
      !row.shared_with_caregivers)
  ) {
    throw new AuthError("You do not have access to this document.", 403);
  }

  if (row.storage_object_path) {
    const adapter = getVaultStorageAdapter();
    const buf = await adapter.downloadObject(row.storage_object_path);
    if (buf) {
      return {
        id: row.id,
        title: row.title,
        mimeType: row.mime_type || "application/octet-stream",
        buffer: buf,
        storageProvider: row.storage_provider || adapter.provider,
      };
    }
  }

  if (row.file_data_url) {
    const { mimeType, buffer } = decodeBase64DataUrl(row.file_data_url);
    return {
      id: row.id,
      title: row.title,
      mimeType,
      buffer,
      storageProvider: "inline_legacy",
    };
  }

  throw new AuthError("Attachment file not found.", 404, "VAULT_FILE_MISSING");
}

/** Backward-compatible helper returning both signedUrl and reconstructed fileDataUrl. */
export async function getHealthVaultDocumentFile(
  user: AuthProfile,
  documentId: string
): Promise<{
  id: string;
  mimeType: string;
  signedUrl: string;
  expiresAtUtc: string;
  storageProvider: VaultStorageProvider;
  fileDataUrl: string;
}> {
  const access = await getHealthVaultDocumentAccess(user, documentId);
  const bin = await getHealthVaultDocumentBinary(user, documentId);
  return {
    id: access.id,
    mimeType: access.mimeType,
    signedUrl: access.signedUrl,
    expiresAtUtc: access.expiresAtUtc,
    storageProvider: access.storageProvider,
    fileDataUrl: `data:${bin.mimeType};base64,${bin.buffer.toString("base64")}`,
  };
}

/** Parent-only per-document visibility control (immediately blocks/restores caregiver access). */
export async function updateHealthVaultDocumentSharing(
  user: AuthProfile,
  documentId: string,
  sharedWithCaregivers: boolean
): Promise<HealthVaultDocumentRecord> {
  const row = await dbQueryOne<{ id: string; guardian_id: string }>(
    "SELECT id, guardian_id FROM health_vault_documents WHERE id = ?",
    [documentId]
  );
  if (!row) throw new AuthError("Document not found.", 404);
  if (user.role !== "guardian" || user.id !== row.guardian_id) {
    throw new AuthError(
      "Only the parent can change document sharing permissions.",
      403
    );
  }
  await dbExecute(
    "UPDATE health_vault_documents SET shared_with_caregivers = ?, updated_at_utc = ? WHERE id = ?",
    [Boolean(sharedWithCaregivers), new Date().toISOString(), documentId]
  );
  const docs = await listHealthVaultDocuments(user, row.guardian_id);
  return docs.find((d) => d.id === documentId)!;
}

export async function deleteHealthVaultDocument(
  user: AuthProfile,
  documentId: string
): Promise<void> {
  const row = await dbQueryOne<{
    id: string;
    guardian_id: string;
    uploaded_by: string;
    storage_object_path: string | null;
  }>(
    "SELECT id, guardian_id, uploaded_by, storage_object_path FROM health_vault_documents WHERE id = ?",
    [documentId]
  );
  if (!row) throw new AuthError("Document not found.", 404);
  if (user.id !== row.guardian_id && user.id !== row.uploaded_by) {
    throw new AuthError("Only the parent or uploader can delete this document.", 403);
  }
  // Phase 8: an uploader whose access was revoked can no longer delete parent records
  if (user.id !== row.guardian_id) {
    const grant = await getAuthorizedHealthGrant(user, row.guardian_id);
    if (!grant.shareMedicines || grant.roleTemplate === "local_helper") {
      throw new AuthError("Medicines sharing permission required to delete.", 403);
    }
  }
  await dbExecute("DELETE FROM health_vault_documents WHERE id = ?", [
    documentId,
  ]);
  if (row.storage_object_path) {
    // Delete underlying private storage object; transient errors are caught by orphan reconciliation
    await getVaultStorageAdapter()
      .deleteObject(row.storage_object_path)
      .catch(() => undefined);
  }
}

// =============================================================================
// Prepare for Doctor Visit Report + Expiring, Revocable Parent-Authorized Shares
// =============================================================================

export async function buildDoctorVisitReport(
  user: AuthProfile,
  input: {
    guardianId: string;
    dateFrom: string;
    dateTo: string;
    sections: string[];
    lang: "en" | "bn";
    clinicianNotes?: string;
    questions?: string[];
  }
): Promise<DoctorVisitReportPayload> {
  const grant = await getAuthorizedHealthGrant(user, input.guardianId);
  if (grant.roleTemplate === "local_helper") {
    throw new AuthError("Local helpers cannot prepare doctor-visit reports.", 403);
  }
  const selected = new Set(input.sections);
  const omitted: string[] = [];

  const report: DoctorVisitReportPayload = {
    guardianId: input.guardianId,
    guardianName: grant.guardianName,
    guardianTimezone: grant.guardianTimezone,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    generatedAtUtc: new Date().toISOString(),
    lang: input.lang,
    includedSections: [],
    omittedCategories: [],
    clinicianNotes: input.clinicianNotes,
    questions: input.questions,
  };

  if (selected.has("medicines")) {
    if (grant.shareMedicines) {
      const meds = await dbQueryAll<{
        label: string;
        generic_name: string;
        dosage: string;
        reminder_time: string;
        instructions: string;
      }>(
        "SELECT label, generic_name, dosage, reminder_time, instructions FROM medication_schedules WHERE guardian_id = ? AND active = TRUE ORDER BY reminder_time ASC",
        [input.guardianId]
      );
      report.medicines = meds.map((m) => ({
        label: m.label,
        genericName: m.generic_name,
        dosage: m.dosage,
        reminderTime: m.reminder_time,
        instructions: m.instructions,
        source: "Parent schedule",
      }));
      report.includedSections.push("medicines");
    } else {
      omitted.push("medicines (not shared)");
    }
  }

  if (selected.has("confirmations")) {
    if (grant.shareMedicines) {
      const doses = await dbQueryAll<{
        local_date: string;
        label_snapshot: string;
        status: string;
        scheduled_time: string;
        confirmed_at_utc: string | null;
      }>(
        `SELECT local_date, label_snapshot, status, scheduled_time, confirmed_at_utc
         FROM dose_occurrences
         WHERE guardian_id = ? AND local_date >= ? AND local_date <= ?
         ORDER BY local_date DESC, scheduled_time ASC
         LIMIT 120`,
        [input.guardianId, input.dateFrom, input.dateTo]
      );
      report.confirmations = doses.map((d) => ({
        localDate: d.local_date,
        label: d.label_snapshot,
        status: d.status,
        scheduledTime: d.scheduled_time,
        confirmedAtUtc: d.confirmed_at_utc,
        source: "Parent-reported confirmation",
      }));
      report.includedSections.push("confirmations");
    } else {
      omitted.push("confirmations (not shared)");
    }
  }

  if (selected.has("readings")) {
    if (grant.shareMedicines || grant.shareCheckIns) {
      const readings = await listAuthorizedSugarReadings(user, input.guardianId);
      report.readings = readings
        .filter(
          (r) => r.localDate >= input.dateFrom && r.localDate <= input.dateTo
        )
        .map((r) => ({
          localDate: r.localDate,
          value: r.valueMmol,
          unit: r.unit,
          context: r.context,
          recordedAtUtc: r.recordedAtUtc,
          source: r.source,
        }));
      report.includedSections.push("readings");
    } else {
      omitted.push("readings (not shared)");
    }
  }

  if (selected.has("allergies")) {
    if (grant.shareEmergency || grant.shareMedicines) {
      const safety = await dbQueryOne<{
        blood_group: string;
        allergies: unknown;
        conditions: unknown;
      }>("SELECT * FROM medical_safety_profiles WHERE guardian_id = ?", [
        input.guardianId,
      ]);
      report.allergies = {
        bloodGroup: safety?.blood_group || "",
        allergies: parseJsonValue<string[]>(safety?.allergies, []),
        conditions: parseJsonValue<string[]>(safety?.conditions, []),
        source: "Parent medical safety profile",
      };
      report.includedSections.push("allergies");
    } else {
      omitted.push("allergies (not shared)");
    }
  }

  if (selected.has("symptoms")) {
    if (grant.shareCheckIns) {
      const checks = await dbQueryAll<{
        local_date: string;
        mood: string | null;
        symptom_code: string | null;
        note: string;
      }>(
        `SELECT local_date, mood, symptom_code, note
         FROM check_ins
         WHERE guardian_id = ? AND local_date >= ? AND local_date <= ?
         ORDER BY created_at_utc DESC
         LIMIT 60`,
        [input.guardianId, input.dateFrom, input.dateTo]
      );
      report.symptoms = checks.map((c) => ({
        localDate: c.local_date,
        mood: c.mood || "",
        symptomCode: c.symptom_code || "",
        note: c.note || "",
        source: "Parent-reported check-in",
      }));
      report.includedSections.push("symptoms");
    } else {
      omitted.push("symptoms (not shared)");
    }
  }

  if (selected.has("prescriptions")) {
    if (grant.shareMedicines) {
      const docs = await listHealthVaultDocuments(user, input.guardianId);
      report.prescriptions = docs
        .filter((d) =>
          ["prescription", "test_report", "hospital_document"].includes(
            d.category
          )
        )
        .map((d) => ({
          title: d.title,
          date: d.documentDate || "",
          provider: d.providerName,
          notes: d.notes,
          source: "Clinician document in Health Vault",
        }));
      report.includedSections.push("prescriptions");
    } else {
      omitted.push("prescriptions (not shared)");
    }
  }

  report.omittedCategories = omitted;
  return report;
}

/**
 * Creates an expiring, revocable Doctor Visit Share.
 * Requires explicit parent authorization before external viewing is permitted!
 */
export async function createDoctorVisitShare(
  user: AuthProfile,
  input: {
    guardianId: string;
    recipientLabel: string;
    dateFrom: string;
    dateTo: string;
    sections: string[];
    lang: "en" | "bn";
    expiresInHours?: number;
    clinicianNotes?: string;
    questions?: string[];
  }
): Promise<{ share: DoctorVisitShareRecord; rawToken: string }> {
  const report = await buildDoctorVisitReport(user, input);
  const rawToken = generateOpaqueToken(24);
  const tokenHash = hashSecret(rawToken);
  const id = crypto.randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();
  const hours = Math.min(168, Math.max(1, input.expiresInHours ?? 48));
  const expiresAtUtc = new Date(now.getTime() + hours * 3600_000).toISOString();

  // If the parent themselves creates it, it is immediately parent-authorized; otherwise awaits parent authorization
  const isParent = user.id === input.guardianId && user.role === "guardian";

  await dbExecute(
    `INSERT INTO doctor_visit_shares (
      id, guardian_id, created_by, token_hash, recipient_label,
      included_sections_json, date_from, date_to, snapshot_json,
      parent_authorized_by, parent_authorized_at, expires_at_utc, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.guardianId,
      user.id,
      tokenHash,
      input.recipientLabel.trim().slice(0, 100),
      JSON.stringify(report.includedSections),
      input.dateFrom,
      input.dateTo,
      JSON.stringify(report),
      isParent ? user.id : null,
      isParent ? nowIso : null,
      expiresAtUtc,
      nowIso,
    ]
  );

  // Phase 8: the parent must approve before anyone can open the link, so tell them.
  if (!isParent) {
    await createAndDispatchNotification({
      recipientId: input.guardianId,
      guardianId: input.guardianId,
      category: "appointments",
      priority: "routine",
      titleEn: `${user.displayName} asks to share your doctor-visit summary`,
      titleBn: `${user.displayName} আপনার ডাক্তার দেখানোর সারসংক্ষেপ শেয়ার করতে অনুমতি চাইছেন`,
      bodyEn: `For ${input.recipientLabel.trim() || "a clinician"}. Open Family to approve or decline.`,
      bodyBn: `${input.recipientLabel.trim() || "ডাক্তারের"} জন্য। অনুমোদন বা বাতিল করতে পরিবার পেজ খুলুন।`,
      deepLink: "/connect",
      dedupeKey: `dv-share:${id}`,
    });
  }

  return {
    rawToken,
    share: {
      id,
      guardianId: input.guardianId,
      recipientLabel: input.recipientLabel.trim(),
      includedSections: report.includedSections,
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      parentAuthorized: isParent,
      parentAuthorizedAt: isParent ? nowIso : null,
      expiresAtUtc,
      revokedAtUtc: null,
      createdAtUtc: nowIso,
    },
  };
}

export async function authorizeDoctorVisitShare(
  guardian: AuthProfile,
  shareId: string
): Promise<void> {
  if (guardian.role !== "guardian") {
    throw new AuthError("Only the parent can authorize sharing their doctor visit report.", 403);
  }
  const nowIso = new Date().toISOString();
  const res = await dbExecute(
    `UPDATE doctor_visit_shares
     SET parent_authorized_by = ?, parent_authorized_at = ?
     WHERE id = ? AND guardian_id = ? AND revoked_at_utc IS NULL`,
    [guardian.id, nowIso, shareId, guardian.id]
  );
  if (res.rowCount === 0) throw new AuthError("Share link not found.", 404);
}

export async function revokeDoctorVisitShare(
  user: AuthProfile,
  shareId: string
): Promise<void> {
  const row = await dbQueryOne<{ guardian_id: string; created_by: string }>(
    "SELECT guardian_id, created_by FROM doctor_visit_shares WHERE id = ?",
    [shareId]
  );
  if (!row) throw new AuthError("Share link not found.", 404);
  if (user.id !== row.guardian_id && user.id !== row.created_by) {
    throw new AuthError("Forbidden", 403);
  }
  await dbExecute(
    "UPDATE doctor_visit_shares SET revoked_at_utc = ? WHERE id = ?",
    [new Date().toISOString(), shareId]
  );
}

/**
 * Access-time verification of a doctor visit share token:
 * Checks hash, parent authorization, revocation, AND expiry!
 */
export async function resolveDoctorVisitShareByToken(
  rawToken: string,
  now = new Date()
): Promise<DoctorVisitReportPayload> {
  const tokenHash = hashSecret(rawToken.trim());
  const row = await dbQueryOne<{
    guardian_id: string;
    parent_authorized_at: string | null;
    expires_at_utc: string;
    revoked_at_utc: string | null;
    snapshot_json: unknown;
  }>("SELECT * FROM doctor_visit_shares WHERE token_hash = ?", [tokenHash]);

  if (!row) throw new AuthError("Share link not found.", 404, "SHARE_NOT_FOUND");
  if (row.revoked_at_utc) {
    throw new AuthError("This doctor visit summary link has been revoked.", 410, "SHARE_REVOKED");
  }
  if (!row.parent_authorized_at) {
    throw new AuthError(
      "This summary is awaiting explicit parent authorization before it can be viewed.",
      403,
      "PARENT_AUTHORIZATION_REQUIRED"
    );
  }
  if (Date.parse(row.expires_at_utc) <= now.getTime()) {
    throw new AuthError("This share link has expired.", 410, "SHARE_EXPIRED");
  }
  return parseJsonValue<DoctorVisitReportPayload>(
    row.snapshot_json,
    {} as DoctorVisitReportPayload
  );
}

export async function listDoctorVisitShares(
  user: AuthProfile,
  guardianId: string
): Promise<DoctorVisitShareRecord[]> {
  const grant = await getAuthorizedHealthGrant(user, guardianId);
  if (grant.roleTemplate === "local_helper") return [];
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT s.id, s.guardian_id, s.recipient_label, s.included_sections_json,
            s.date_from, s.date_to, s.parent_authorized_at, s.expires_at_utc, s.revoked_at_utc, s.created_at_utc,
            p.display_name AS created_by_name
     FROM doctor_visit_shares s
     LEFT JOIN profiles p ON p.id = s.created_by
     WHERE s.guardian_id = ?
     ORDER BY s.created_at_utc DESC
     LIMIT 20`,
    [guardianId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    guardianId: String(r.guardian_id),
    recipientLabel: String(r.recipient_label ?? ""),
    createdByName: (r.created_by_name as string | null) ?? null,
    includedSections: parseJsonValue<string[]>(r.included_sections_json, []),
    dateFrom: String(r.date_from),
    dateTo: String(r.date_to),
    parentAuthorized: Boolean(r.parent_authorized_at),
    parentAuthorizedAt: (r.parent_authorized_at as string | null) ?? null,
    expiresAtUtc: String(r.expires_at_utc),
    revokedAtUtc: (r.revoked_at_utc as string | null) ?? null,
    createdAtUtc: String(r.created_at_utc),
  }));
}

// =============================================================================
// Inventory Ledger Reconciliation + Shopping List & Refill Task Generation
// =============================================================================

export interface InventoryReconciliationResult {
  scheduleId: string;
  medicineLabel: string;
  unit: string;
  verifiedPhysicalCount: number;
  estimatedRemaining: number | null;
  estimateUnavailableReason: string | null;
  refillThreshold: number;
  needsRefill: boolean;
  refillTaskId: string | null;
}

/**
 * Reconciles physical medicine stock against the existing medication_inventory table
 * with unit-mismatch protection and optional refill care_task generation.
 */
export async function reconcileMedicineInventory(
  user: AuthProfile,
  input: {
    guardianId: string;
    scheduleId: string;
    physicalCount: number;
    unit: string;
    refillThreshold?: number;
    createRefillTask?: boolean;
  }
): Promise<InventoryReconciliationResult> {
  const grant = await getAuthorizedHealthGrant(user, input.guardianId);
  if (!grant.shareMedicines || grant.roleTemplate === "local_helper") {
    throw new AuthError("Medicines sharing permission required.", 403);
  }
  if (input.physicalCount < 0 || !Number.isFinite(input.physicalCount)) {
    throw new AuthError("Physical count must be a non-negative number.", 400);
  }

  const sched = await dbQueryOne<{
    id: string;
    label: string;
    dosage: string;
  }>(
    "SELECT id, label, dosage FROM medication_schedules WHERE id = ? AND guardian_id = ?",
    [input.scheduleId, input.guardianId]
  );
  if (!sched) throw new AuthError("Medicine schedule not found.", 404);

  const unitClean = input.unit.trim().toLowerCase() || "tablets";
  const dosageLower = (sched.dosage || "").toLowerCase();
  const isAmbiguousUnit =
    (unitClean === "ml" || unitClean === "bottle") &&
    !dosageLower.includes("ml") &&
    !dosageLower.includes("syrup") &&
    !dosageLower.includes("drop");

  const threshold = Math.max(1, input.refillThreshold ?? 7);
  const nowIso = new Date().toISOString();
  const groupKey = sched.label.trim().toLowerCase().replace(/\s+/g, "_");

  await dbTransaction(async (tx) => {
    const existing = await tx.queryOne<{
      id: string;
      available_quantity: number | null;
    }>(
      `SELECT id, available_quantity FROM medicine_inventory
       WHERE patient_id = ? AND (primary_schedule_id = ? OR schedule_group_key = ?)
       LIMIT 1`,
      [input.guardianId, input.scheduleId, groupKey]
    );

    let inventoryId: string;
    const prevQty = Number(existing?.available_quantity ?? 0);
    const delta = input.physicalCount - prevQty;

    if (existing) {
      inventoryId = existing.id;
      await tx.execute(
        `UPDATE medicine_inventory
         SET available_quantity = ?, quantity_unit = ?, low_stock_threshold = ?,
             primary_schedule_id = COALESCE(primary_schedule_id, ?),
             updated_at = ?
         WHERE id = ?`,
        [
          input.physicalCount,
          unitClean,
          threshold,
          input.scheduleId,
          nowIso,
          existing.id,
        ]
      );
    } else {
      inventoryId = crypto.randomUUID();
      await tx.execute(
        `INSERT INTO medicine_inventory (
          id, patient_id, schedule_group_key, primary_schedule_id,
          medicine_name, strength_label, dosage_form, available_quantity,
          quantity_unit, low_stock_threshold, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'Tablet', ?, ?, ?, ?)`,
        [
          inventoryId,
          input.guardianId,
          groupKey,
          input.scheduleId,
          sched.label,
          sched.dosage || "",
          input.physicalCount,
          unitClean,
          threshold,
          nowIso,
        ]
      );
    }

    await tx.execute(
      `INSERT INTO medicine_inventory_transactions (
        id, inventory_id, patient_id, delta_quantity, unit, reason, note, actor_id, created_at
      ) VALUES (?, ?, ?, ?, ?, 'manual_correction', ?, ?, ?)`,
      [
        crypto.randomUUID(),
        inventoryId,
        input.guardianId,
        delta,
        unitClean,
        `Verified physical count: ${input.physicalCount} ${unitClean}`,
        user.id,
        nowIso,
      ]
    );
  });

  const needsRefill = !isAmbiguousUnit && input.physicalCount <= threshold;
  let refillTaskId: string | null = null;
  if (input.createRefillTask && user.role === "caregiver") {
    const task = await createCareTask(user, {
      guardianId: input.guardianId,
      title: `Refill ${sched.label} (${input.physicalCount} ${unitClean} left)`,
      instructions: `Verified physical stock for ${grant.guardianName}: ${input.physicalCount} ${unitClean}. Threshold: ${threshold}.`,
      category: "medicine_refill",
      dueTimezone: grant.guardianTimezone,
    });
    refillTaskId = task.id;
  }

  return {
    scheduleId: sched.id,
    medicineLabel: sched.label,
    unit: unitClean,
    verifiedPhysicalCount: input.physicalCount,
    estimatedRemaining: isAmbiguousUnit ? null : input.physicalCount,
    estimateUnavailableReason: isAmbiguousUnit
      ? `Estimate unavailable — stock unit (${unitClean}) does not match dosage (${sched.dosage || "unspecified"}).`
      : null,
    refillThreshold: threshold,
    needsRefill,
    refillTaskId,
  };
}
