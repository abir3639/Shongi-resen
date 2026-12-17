export type CaregiverRoleTemplate =
  | "primary_caregiver"
  | "co_caregiver"
  | "emergency_contact"
  | "local_helper"
  | "limited_family"
  | "professional_caregiver";

export interface CaregiverRoleTemplateMeta {
  id: CaregiverRoleTemplate;
  labelEn: string;
  labelBn: string;
  descEn: string;
  descBn: string;
  defaultCategories: {
    shareMedicines: boolean;
    shareMeals: boolean;
    shareGames: boolean;
    shareCheckIns: boolean;
    shareEmergency: boolean;
    shareFinancial: boolean;
  };
}

export const CAREGIVER_ROLE_TEMPLATES: CaregiverRoleTemplateMeta[] = [
  {
    id: "primary_caregiver",
    labelEn: "Primary caregiver",
    labelBn: "প্রধান যত্নকারী",
    descEn: "Coordinates medicines, meals, appointments, tasks and urgent SOS (requires parent approval).",
    descBn: "ওষুধ, খাবার, ডাক্তার অ্যাপয়েন্টমেন্ট, কাজ ও জরুরি SOS সমন্বয় করেন (অভিভাবকের অনুমোদন প্রয়োজন)।",
    defaultCategories: {
      shareMedicines: true,
      shareMeals: true,
      shareGames: true,
      shareCheckIns: true,
      shareEmergency: true,
      shareFinancial: true,
    },
  },
  {
    id: "co_caregiver",
    labelEn: "Co-caregiver",
    labelBn: "সহ-যত্নকারী",
    descEn: "Shares daily visibility, check-ins, tasks and backup emergency coverage.",
    descBn: "দৈনিক আপডেট, খোঁজখবর, দায়িত্ব ও জরুরি সহায়তা ভাগ করে নেন।",
    defaultCategories: {
      shareMedicines: true,
      shareMeals: true,
      shareGames: true,
      shareCheckIns: true,
      shareEmergency: true,
      shareFinancial: false,
    },
  },
  {
    id: "emergency_contact",
    labelEn: "Emergency contact",
    labelBn: "জরুরি যোগাযোগ",
    descEn: "Receives urgent SOS alerts and authorized emergency details only.",
    descBn: "শুধুমাত্র জরুরি SOS সতর্কতা ও অনুমোদিত জরুরি তথ্য পান।",
    defaultCategories: {
      shareMedicines: false,
      shareMeals: false,
      shareGames: false,
      shareCheckIns: false,
      shareEmergency: true,
      shareFinancial: false,
    },
  },
  {
    id: "local_helper",
    labelEn: "Local helper",
    labelBn: "স্থানীয় সহায়তাকারী",
    descEn: "Sees only assigned tasks and visits; never gets full history or private notes.",
    descBn: "শুধুমাত্র নির্ধারিত কাজ ও সাক্ষাতের তথ্য দেখেন; পূর্ণ ইতিহাস বা গোপন নোট দেখেন না।",
    defaultCategories: {
      shareMedicines: false,
      shareMeals: false,
      shareGames: false,
      shareCheckIns: false,
      shareEmergency: false,
      shareFinancial: false,
    },
  },
  {
    id: "limited_family",
    labelEn: "Limited family member",
    labelBn: "সীমিত পরিবারের সদস্য",
    descEn: "Sees shared family check-ins, memories and games without clinical records.",
    descBn: "চিকিৎসা রেকর্ড ছাড়াই অনুমোদিত খোঁজ, স্মৃতি ও খেলা দেখেন।",
    defaultCategories: {
      shareMedicines: false,
      shareMeals: false,
      shareGames: true,
      shareCheckIns: true,
      shareEmergency: false,
      shareFinancial: false,
    },
  },
  {
    id: "professional_caregiver",
    labelEn: "Professional caregiver",
    labelBn: "পেশাদার পরিচর্যাকারী",
    descEn: "Read-only schedule, meal and reading visibility as approved by the parent; no family finances.",
    descBn: "অভিভাবকের অনুমোদন সাপেক্ষে রুটিন, খাবার ও রিডিং দেখেন; পারিবারিক হিসাব দেখেন না।",
    defaultCategories: {
      shareMedicines: true,
      shareMeals: true,
      shareGames: false,
      shareCheckIns: true,
      shareEmergency: true,
      shareFinancial: false,
    },
  },
];

export type NotificationPreset = "essential" | "balanced" | "detailed" | "custom";

export interface NotificationEventMatrix {
  medicines: boolean;
  meals: boolean;
  readings: boolean;
  mood: boolean;
  appointments: boolean;
  refills: boolean;
  family_messages: boolean;
  photos: boolean;
  inactivity_followup: boolean;
  daily_digest: boolean;
  weekly_digest: boolean;
  sos: boolean; // always true unless explicitly changed with warning
}

export const NOTIFICATION_PRESET_MATRICES: Record<
  Exclude<NotificationPreset, "custom">,
  NotificationEventMatrix
> = {
  essential: {
    medicines: true,
    meals: false,
    readings: true,
    mood: false,
    appointments: true,
    refills: true,
    family_messages: false,
    photos: false,
    inactivity_followup: true,
    daily_digest: false,
    weekly_digest: false,
    sos: true,
  },
  balanced: {
    medicines: true,
    meals: true,
    readings: true,
    mood: false,
    appointments: true,
    refills: true,
    family_messages: true,
    photos: true,
    inactivity_followup: true,
    daily_digest: true,
    weekly_digest: false,
    sos: true,
  },
  detailed: {
    medicines: true,
    meals: true,
    readings: true,
    mood: true,
    appointments: true,
    refills: true,
    family_messages: true,
    photos: true,
    inactivity_followup: true,
    daily_digest: true,
    weekly_digest: true,
    sos: true,
  },
};

export interface CaregiverAvailability {
  userId: string;
  workStartHhmm: string;
  workEndHhmm: string;
  sleepStartHhmm: string;
  sleepEndHhmm: string;
  weekendDays: number[]; // 0=Sun..6=Sat
  callWindowStartHhmm: string;
  callWindowEndHhmm: string;
  shareCallHours: boolean;
  temporaryAbsenceEnabled: boolean;
  absenceStartUtc: string | null;
  absenceEndUtc: string | null;
  absenceNote: string;
  backupContactUserId: string | null;
  backupContactName: string;
  backupContactPhone: string;
  updatedAtUtc: string;
}

export interface ParentLinkDetail {
  grantId: string;
  poolId: string;
  poolName: string;
  guardianId: string;
  guardianName: string;
  guardianFullName: string;
  guardianPhone: string;
  guardianTimezone: string;
  guardianAvatarColor: string;
  relationshipToParent: string;
  parentFacingNickname: string;
  roleTemplate: CaregiverRoleTemplate;
  status: "pending_approval" | "approved" | "revoked";
  connectedSinceUtc: string | null;
  shareMedicines: boolean;
  shareMeals: boolean;
  shareGames: boolean;
  shareCheckIns: boolean;
  shareEmergency: boolean;
  shareFinancial: boolean;
}

export interface ExtendedCaregiverProfile {
  id: string;
  role: "caregiver" | "guardian";
  displayName: string;
  fullName: string;
  relationshipLabel: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  phoneVerified: boolean;
  language: "en" | "bn";
  timezone: string;
  avatarColor: string;
  avatarUrl: string;
  city: string;
  country: string;
  lowDataMode: boolean;
  autoDownloadMedia: boolean;
  bengaliCalendarOptIn: boolean;
  ramadanRoutineOptIn: boolean;
  analyticsConsent: boolean;
  aiProcessingConsent: boolean;
  createdAt: string;
}

export interface CaregiverProfileBundle {
  profile: ExtendedCaregiverProfile;
  availability: CaregiverAvailability;
  parentLinks: ParentLinkDetail[];
  coCaregivers: {
    userId: string;
    displayName: string;
    fullName: string;
    phone: string;
    timezone: string;
    poolId: string;
    poolName: string;
  }[];
  activeSessionsCount: number;
  openTasksCount: number;
  pendingCoverageCount: number;
  pendingInvitationsCount: number;
}

export type SosCoordinationEventType =
  | "created"
  | "acknowledged"
  | "responder_accepted"
  | "contact_attempt"
  | "confirmed_contact"
  | "local_help_requested"
  | "handover_requested"
  | "handover_accepted"
  | "resolved"
  | "cancelled";

export interface SosCoordinationEvent {
  id: string;
  incidentId: string;
  actorId: string;
  actorName: string;
  actorRelationship: string;
  eventType: SosCoordinationEventType;
  note: string;
  targetUserId: string | null;
  targetUserName: string | null;
  createdAtUtc: string;
}

export type CareTaskStatus =
  | "open"
  | "assigned"
  | "accepted"
  | "declined"
  | "completed"
  | "cancelled";

export type CareTaskCategory =
  | "appointment"
  | "medicine_refill"
  | "grocery"
  | "call"
  | "visit"
  | "home_help"
  | "general";

export interface CareTaskRecord {
  id: string;
  poolId: string;
  guardianId: string;
  guardianName: string;
  title: string;
  instructions: string;
  category: CareTaskCategory;
  ownerId: string | null;
  ownerName: string | null;
  backupId: string | null;
  backupName: string | null;
  createdBy: string;
  createdByName: string;
  dueAtUtc: string | null;
  dueLocalDate: string | null;
  timezone: string;
  recurrenceRule: "none" | "daily" | "weekly" | "monthly";
  status: CareTaskStatus;
  linkedAppointmentId: string | null;
  version: number;
  createdAtUtc: string;
  updatedAtUtc: string;
  events: {
    id: string;
    actorId: string;
    actorName: string;
    action: string;
    note: string;
    createdAtUtc: string;
  }[];
}

export interface CaregiverCoverageRecord {
  id: string;
  poolId: string;
  guardianId: string;
  guardianName: string;
  requesterId: string;
  requesterName: string;
  assigneeId: string | null;
  assigneeName: string | null;
  startAtUtc: string;
  endAtUtc: string;
  note: string;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
  respondedAtUtc: string | null;
  createdAtUtc: string;
}

export interface FamilyCoordinationNoteRecord {
  id: string;
  poolId: string;
  guardianId: string;
  authorId: string;
  authorName: string;
  recipientIds: string[];
  recipientNames: string[];
  bodyText: string;
  createdAtUtc: string;
}

export interface GoodTimeToCallResult {
  available: boolean;
  caregiverTimezone: string;
  parentTimezone: string;
  overlapCaregiverLabel: string | null;
  overlapParentLabel: string | null;
  reasonEn: string;
  reasonBn: string;
}

export interface AccountDeletionPreview {
  linkedParentsCount: number;
  openOwnedTasksCount: number;
  activeCoverageCount: number;
  expenseEntriesCount: number;
  impactSummaryEn: string[];
  impactSummaryBn: string[];
}
