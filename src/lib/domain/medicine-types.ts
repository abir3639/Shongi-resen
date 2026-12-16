/**
 * Shongi 2 — Complete Medicine Management & Osudh Chokh Domain Types.
 * Strict separation between original prescription evidence, AI extraction drafts,
 * and explicitly confirmed medicine schedules.
 */

import type { DoseCorrection, DoseOccurrence, MedicationSchedule } from "./types";

export type ExtractionReviewState = "clearly_read" | "needs_review" | "unreadable";

export type PrescriptionReviewStatus =
  | "draft"
  | "needs_review"
  | "partially_confirmed"
  | "confirmed"
  | "archived";

export type PrescriptionMedicineStatus =
  | ExtractionReviewState
  | "confirmed"
  | "removed";

export type MedicineScheduleType =
  | "daily"
  | "weekdays"
  | "interval"
  | "as_needed"
  | "ongoing"
  | "phased";

export type MedicineDurationType =
  | "fixed"
  | "calendar_month"
  | "ongoing"
  | "as_needed"
  | "unknown";

export type MedicineCourseStatus =
  | "active"
  | "paused"
  | "completed"
  | "discontinued";

export type MedicineQuantityUnit =
  | "tablets"
  | "capsules"
  | "bottles"
  | "ml"
  | "sachets"
  | "puffs"
  | "drops"
  | "tubes"
  | "units";

export interface SourceBoundingBox {
  /** Normalized 0..1 coordinates relative to source page */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageQualityReport {
  resolutionOk: boolean;
  width: number;
  height: number;
  brightnessScore: number; // 0..255
  blurScore: number; // variance estimate
  glareRatio: number; // 0..1
  warnings: {
    code: "blur" | "low_light" | "glare" | "low_resolution" | "orientation" | "cropped";
    en: string;
    bn: string;
  }[];
  overall: "good" | "caution" | "poor";
}

export interface PrescriptionPageRecord {
  id: string;
  prescriptionId: string;
  pageNumber: number;
  mimeType: string;
  fileName: string;
  width: number | null;
  height: number | null;
  qualityReport: PageQualityReport | null;
  /** Authenticated API path — never a public URL */
  originalUrl: string;
  processedUrl: string | null;
  createdAt: string;
}

export interface PrescriptionMedicinePhase {
  phaseOrder: number;
  label: string;
  morningQuantity: number | null;
  afternoonQuantity: number | null;
  eveningQuantity: number | null;
  nightQuantity: number | null;
  durationValue: number | null;
  durationUnit: "days" | "weeks" | "months" | null;
  notes: string | null;
}

export interface PrescriptionMedicineRecord {
  id: string;
  prescriptionId: string;
  sortOrder: number;
  originalText: string;
  brandName: string | null;
  genericName: string | null;
  dosageForm: string | null;
  strengthValue: string | null;
  strengthUnit: string | null;
  prescribedQuantity: string | null;
  prescribedQuantityUnit: string | null;
  administrationRoute: string | null;
  frequencyRaw: string | null;
  morningQuantity: number | null;
  afternoonQuantity: number | null;
  eveningQuantity: number | null;
  nightQuantity: number | null;
  exactTimeInstructions: string | null;
  intervalInstructions: string | null;
  foodInstructions: string | null;
  durationValue: number | null;
  durationUnit: "days" | "weeks" | "months" | null;
  durationType: MedicineDurationType;
  proposedStartDate: string | null;
  proposedEndDate: string | null;
  asNeeded: boolean;
  specialInstructions: string | null;
  phases: PrescriptionMedicinePhase[];
  sourcePage: number;
  sourceBoundingBox: SourceBoundingBox | null;
  fieldEvidence: Record<string, string>;
  fieldReviewStatus: Record<string, ExtractionReviewState>;
  unresolvedFields: string[];
  reviewStatus: PrescriptionMedicineStatus;
  needsDoctorClarification: boolean;
  confirmedBy: string | null;
  confirmedAt: string | null;
  linkedScheduleIds: string[];
}

export interface PrescriptionInvestigationRecord {
  id: string;
  prescriptionId: string | null;
  patientId: string;
  name: string;
  notes: string;
  status: "proposed" | "confirmed" | "completed" | "dismissed";
  dueDate: string | null;
  attachmentName: string | null;
  hasAttachment: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpAppointmentRecord {
  id: string;
  prescriptionId: string | null;
  patientId: string;
  title: string;
  doctorName: string;
  hospitalName: string;
  relativeInstruction: string;
  scheduledDate: string | null;
  notes: string;
  status: "proposed" | "confirmed" | "completed" | "cancelled";
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionRecord {
  id: string;
  patientId: string;
  uploadedById: string;
  uploadedByName: string;
  prescriptionDate: string | null;
  doctorName: string | null;
  doctorRegistrationNumber: string | null;
  hospitalName: string | null;
  patientNameExtracted: string | null;
  patientMismatchWarning: boolean;
  documentLanguage: "en" | "bn" | "mixed" | "unknown";
  extractedText: string;
  generalInstructions: string[];
  unresolvedFields: string[];
  reviewStatus: PrescriptionReviewStatus;
  aiProvider: string;
  aiStatus: "extracted" | "unconfigured" | "provider_error" | "manual";
  sharedWithFamily: boolean;
  duplicateOfPrescriptionId: string | null;
  pages: PrescriptionPageRecord[];
  medicines: PrescriptionMedicineRecord[];
  investigations: PrescriptionInvestigationRecord[];
  followUps: FollowUpAppointmentRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface ExtendedMedicationSchedule extends MedicationSchedule {
  strengthValue: string | null;
  strengthUnit: string | null;
  dosageForm: string | null;
  foodInstruction: string | null;
  scheduleType: MedicineScheduleType;
  weekdays: number[] | null;
  intervalHours: number | null;
  startDate: string | null;
  endDate: string | null;
  durationValue: number | null;
  durationUnit: "days" | "weeks" | "months" | null;
  durationType: MedicineDurationType;
  prescriptionId: string | null;
  prescriptionMedicineId: string | null;
  doseQuantityNum: number | null;
  doseQuantityUnit: string | null;
  skipElapsedOnStart: boolean;
  courseStatus: MedicineCourseStatus;
  courseNotes: string;
}

export interface MedicineCourseTrackerSummary {
  courseKey: string;
  primaryScheduleId: string;
  scheduleIds: string[];
  medicineName: string;
  genericName: string;
  strengthLabel: string;
  dosageForm: string;
  foodInstruction: string;
  reminderTimes: string[];
  scheduleType: MedicineScheduleType;
  durationType: MedicineDurationType;
  durationValue: number | null;
  durationUnit: "days" | "weeks" | "months" | null;
  startDate: string | null;
  endDate: string | null;
  currentDay: number | null;
  totalDays: number | null;
  remainingDays: number | null;
  courseEnded: boolean;
  courseStatus: MedicineCourseStatus;
  scheduledDosesTotal: number | null;
  recordedDosesCount: number;
  unconfirmedPastDosesCount: number;
  skippedDosesCount: number;
  upcomingDosesCount: number | null;
  prescriptionId: string | null;
  recentCells: {
    localDate: string;
    scheduledTime: string;
    state: "recorded" | "upcoming" | "unconfirmed" | "skipped" | "future";
  }[];
}

export interface MedicineInventoryRecord {
  id: string;
  patientId: string;
  scheduleGroupKey: string;
  primaryScheduleId: string | null;
  medicineName: string;
  strengthLabel: string;
  dosageForm: string;
  availableQuantity: number | null;
  quantityUnit: MedicineQuantityUnit;
  packageSize: number | null;
  purchaseDate: string | null;
  expiryDate: string | null;
  batchNumber: string | null;
  lowStockThreshold: number;
  pharmacyName: string;
  pharmacyPhone: string;
  estimatedDaysRemaining: number | null;
  isLowStock: boolean;
  isExpiringSoon: boolean;
  updatedAt: string;
  recentTransactions: MedicineInventoryTransaction[];
}

export interface MedicineInventoryTransaction {
  id: string;
  inventoryId: string;
  deltaQuantity: number;
  unit: string;
  reason:
    | "initial"
    | "dose_taken"
    | "dose_undo"
    | "purchase"
    | "manual_correction"
    | "lost_damaged"
    | "removed";
  note: string;
  actorName: string;
  createdAt: string;
}

export interface MedicineRefillRequest {
  id: string;
  patientId: string;
  inventoryId: string | null;
  bazarItemId: string | null;
  medicineName: string;
  strengthLabel: string;
  dosageForm: string;
  requestedQuantity: number;
  quantityUnit: MedicineQuantityUnit;
  prescriptionId: string | null;
  assignedToId: string | null;
  assignedToName: string | null;
  status: "requested" | "purchased" | "confirmed_stocked" | "cancelled";
  purchasedByName: string | null;
  purchasedQuantity: number | null;
  purchasedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MedicineVoiceReminder {
  id: string;
  patientId: string;
  scheduleId: string | null;
  recordedById: string;
  recordedByName: string;
  medicineLabel: string;
  scriptBn: string;
  audioDataUrl: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MedicineNotificationSettings {
  discreetLockScreen: boolean;
  remindUpcoming: boolean;
  remindDue: boolean;
  remindFollowup: boolean;
  remindLowStock: boolean;
  remindCourseEnd: boolean;
  remindAppointments: boolean;
  remindFamilyVoice: boolean;
  quietStart: string;
  quietEnd: string;
  updatedAt: string;
}

export interface PackageScanFieldComparison {
  field:
    | "brandName"
    | "genericName"
    | "strength"
    | "dosageForm"
    | "manufacturer"
    | "batchNumber"
    | "expiryDate"
    | "packageQuantity";
  labelEn: string;
  labelBn: string;
  scannedValue: string | null;
  expectedValue: string | null;
  status: "matches" | "difference" | "unreadable" | "requires_review" | "info";
}

export interface PackageScanComparisonResult {
  aiConfigured: boolean;
  aiStatus: "extracted" | "unconfigured" | "provider_error";
  overallStatus:
    | "matches_visible"
    | "difference_detected"
    | "unable_to_verify"
    | "expiry_review_required";
  extracted: {
    brandName: string | null;
    genericName: string | null;
    strength: string | null;
    dosageForm: string | null;
    manufacturer: string | null;
    batchNumber: string | null;
    expiryDate: string | null;
    packageQuantity: string | null;
    productIdentifiers: string | null;
  };
  fields: PackageScanFieldComparison[];
  warningsEn: string[];
  warningsBn: string[];
  spokenSummaryBn: string;
  spokenSummaryEn: string;
  safetyNoticeEn: string;
  safetyNoticeBn: string;
}

export interface PrescriptionComparisonItem {
  key: string;
  medicineName: string;
  genericName: string | null;
  status:
    | "unchanged"
    | "review_difference"
    | "newly_listed"
    | "absent_from_current"
    | "possible_duplicate";
  previousSummary: string | null;
  currentSummary: string | null;
  previousEvidence: string | null;
  currentEvidence: string | null;
  differences: string[];
}

export interface PrescriptionComparisonResult {
  currentPrescriptionId: string;
  previousPrescriptionId: string;
  currentDate: string | null;
  previousDate: string | null;
  currentDoctor: string | null;
  previousDoctor: string | null;
  items: PrescriptionComparisonItem[];
  safetyNoticeEn: string;
  safetyNoticeBn: string;
}

export interface MedicineReferenceInfo {
  genericName: string;
  commonBangladeshBrands: string[];
  dosageForms: string[];
  generalUsesEn: string;
  generalUsesBn: string;
  storageGuidanceEn: string;
  storageGuidanceBn: string;
  commonSideEffectsEn: string[];
  commonSideEffectsBn: string[];
  warningsEn: string[];
  warningsBn: string[];
  pharmacistQuestionsEn: string[];
  pharmacistQuestionsBn: string[];
  sourceName: string;
  lastUpdated: string;
}

export interface MedicineHistoryPoint {
  localDate: string;
  scheduledPastOrDue: number;
  recorded: number;
  skipped: number;
  unconfirmed: number;
  upcomingFuture: number;
}

export interface MedicineHistoryReport {
  patientName: string;
  timezone: string;
  fromDate: string;
  toDate: string;
  totals: {
    scheduledPastOrDue: number;
    recorded: number;
    skipped: number;
    unconfirmed: number;
    snoozedCount: number;
    correctionsCount: number;
    upcomingFuture: number;
    recordedRatePercent: number | null;
  };
  dailySeries: MedicineHistoryPoint[];
  occurrences: DoseOccurrence[];
  corrections: DoseCorrection[];
  courses: MedicineCourseTrackerSummary[];
  generatedAtUtc: string;
}

export interface MedicinesHubPayload {
  patientId: string;
  patientName: string;
  viewerRole: "guardian" | "caregiver";
  canEditSchedules: boolean;
  canRecordDose: boolean;
  canManagePrescriptions: boolean;
  timezone: string;
  localDate: string;
  aiConfigured: boolean;
  aiProviderName: string;
  schedules: ExtendedMedicationSchedule[];
  todayDoses: DoseOccurrence[];
  courses: MedicineCourseTrackerSummary[];
  inventory: MedicineInventoryRecord[];
  refillRequests: MedicineRefillRequest[];
  prescriptions: PrescriptionRecord[];
  investigations: PrescriptionInvestigationRecord[];
  followUps: FollowUpAppointmentRecord[];
  voiceReminders: MedicineVoiceReminder[];
  notificationSettings: MedicineNotificationSettings;
  corrections: DoseCorrection[];
  lastSyncedAtUtc: string;
}
