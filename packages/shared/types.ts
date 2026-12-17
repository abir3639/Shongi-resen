/**
 * Shongi Platform-Neutral Domain & API Types.
 * Zero React / Next.js / Node dependencies — imported by both Web tests and `apps/mobile`.
 */

export type UserRole = "guardian" | "caregiver";
export type AppLanguage = "en" | "bn";

export type SharingCategory =
  | "medicines"
  | "meals"
  | "games"
  | "check_ins"
  | "emergency";

export type CaregiverRoleTemplate =
  | "primary_caregiver"
  | "co_caregiver"
  | "emergency_contact"
  | "local_helper"
  | "limited_family"
  | "professional_caregiver";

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
  sos: boolean;
}

export interface MobileSessionPayload {
  provider: "local" | "supabase";
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string;
}

export interface AuthProfile {
  id: string;
  role: UserRole;
  relationshipLabel: string;
  displayName: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  phoneVerified: boolean;
  language: AppLanguage;
  timezone: string;
  onboardingCompleted: boolean;
  avatarColor: string;
  createdAt: string;
}

export interface FamilyPool {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
}

export interface PoolMembership {
  id: string;
  poolId: string;
  userId: string;
  memberRole: UserRole;
  status: "active" | "left" | "removed";
  joinedAt: string;
  displayName?: string;
  fullName?: string;
  relationshipLabel?: string;
  timezone?: string;
  avatarColor?: string;
}

export type InvitationStatus =
  | "pending"
  | "awaiting_inviter_approval"
  | "accepted"
  | "declined"
  | "revoked"
  | "expired";

export interface PoolInvitation {
  id: string;
  poolId: string;
  poolName?: string;
  inviterId: string;
  inviterName?: string;
  intendedRole: UserRole;
  relationshipHint: string;
  inviteeNameHint: string;
  isBound: boolean;
  status: InvitationStatus;
  claimedBy?: string | null;
  claimedByName?: string | null;
  claimedByRelationship?: string | null;
  claimedAt?: string | null;
  acceptedBy?: string | null;
  acceptedAt?: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface InvitationPreview {
  id: string;
  poolName: string;
  inviterName: string;
  inviterRelationship: string;
  intendedRole: UserRole;
  relationshipHint: string;
  inviteeNameHint: string;
  isBound: boolean;
  status: InvitationStatus;
  expiresAt: string;
  expired: boolean;
}

export interface GuardianSharingGrant {
  id: string;
  poolId: string;
  guardianId: string;
  caregiverId: string;
  caregiverName?: string;
  caregiverRelationship?: string;
  caregiverTimezone?: string;
  guardianName?: string;
  guardianRelationship?: string;
  guardianTimezone?: string;
  status: "pending_approval" | "approved" | "revoked";
  shareMedicines: boolean;
  shareMeals: boolean;
  shareGames: boolean;
  shareCheckIns: boolean;
  shareEmergency: boolean;
  shareFinancial?: boolean;
  roleTemplate?: CaregiverRoleTemplate;
  approvedAt: string | null;
  revokedAt: string | null;
  updatedAt: string;
}

export interface MedicationSchedule {
  id: string;
  guardianId: string;
  label: string;
  genericName: string;
  dosage: string;
  instructions: string;
  reminderTime: string;
  stripImage: string;
  childVoiceScriptBn: string;
  recordedAudioUrl?: string | null;
  active: boolean;
  createdAt: string;
}

export type DoseStatus = "scheduled" | "taken" | "skipped";
export type DoseDerivedState =
  | "confirmed"
  | "skipped"
  | "snoozed"
  | "overdue"
  | "upcoming";

export interface DoseOccurrence {
  id: string;
  scheduleId: string | null;
  guardianId: string;
  localDate: string;
  scheduledTime: string;
  scheduledForUtc: string;
  labelSnapshot: string;
  genericNameSnapshot: string;
  dosageSnapshot: string;
  instructionsSnapshot: string;
  stripImageSnapshot: string;
  status: DoseStatus;
  derivedState?: DoseDerivedState;
  snoozedUntilUtc: string | null;
  confirmedAtUtc: string | null;
  confirmedSource: string | null;
  updatedAt: string;
}

export interface DoseCorrection {
  id: string;
  occurrenceId: string;
  guardianId: string;
  previousStatus: string;
  newStatus: string;
  reason: string;
  correctedAtUtc: string;
}

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";
export type MealAdequacy = "full" | "light" | "skipped" | "unsure";

export interface MealLog {
  id: string;
  guardianId: string;
  localDate: string;
  mealSlot: MealSlot;
  adequacy: MealAdequacy;
  foodNote: string;
  photoUrl?: string | null;
  loggedAtUtc: string;
  updatedAtUtc: string;
}

export type GameSessionStatus = "playing" | "paused" | "completed" | "abandoned";

export interface GameSession {
  id: string;
  guardianId: string;
  gameKind: string;
  gameTitle: string;
  localDate: string;
  status: GameSessionStatus;
  activeSeconds: number;
  startedAtUtc: string;
  lastActivityAtUtc: string;
  endedAtUtc: string | null;
  activelyPlaying?: boolean;
}

export interface CheckInRecord {
  id: string;
  guardianId: string;
  localDate: string;
  kind: "im_okay" | "mood" | "symptom";
  mood: string | null;
  symptomCode: string | null;
  note: string;
  isUrgent: boolean;
  createdAtUtc: string;
}

export interface CaregiverNudge {
  id: string;
  poolId: string;
  guardianId: string;
  senderId: string;
  senderName: string;
  senderRelationship: string;
  presetKey: string;
  messageEn: string;
  messageBn: string;
  responseKey: string | null;
  responseNote: string | null;
  respondedAtUtc: string | null;
  createdAtUtc: string;
}

export interface SosLocationSample {
  id: string;
  incidentId: string;
  guardianId: string;
  source: "live_gps" | "last_known";
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  capturedAtUtc: string;
  expiresAtUtc: string;
}

export interface SosHeartRateSample {
  id: string;
  incidentId: string | null;
  guardianId: string;
  bpm: number;
  source: "bluetooth_hr" | "manual";
  deviceName: string;
  measuredAtUtc: string;
}

export interface SosAcknowledgement {
  id: string;
  incidentId: string;
  caregiverId: string;
  caregiverName: string;
  caregiverRelationship: string;
  status: "responding" | "arrived" | "called";
  note: string;
  createdAtUtc: string;
}

export interface SosCoordinationEvent {
  id: string;
  incidentId: string;
  actorId: string;
  actorName: string;
  eventType: string;
  note: string;
  createdAtUtc: string;
}

export interface SosIncident {
  id: string;
  guardianId: string;
  guardianName?: string;
  guardianRelationship?: string;
  guardianPhone?: string;
  status: "active" | "cancelled" | "resolved";
  isTest: boolean;
  triggeredAtUtc: string;
  cancelledAtUtc: string | null;
  resolvedAtUtc: string | null;
  resolvedBy: string | null;
  savedHomeAddressSnapshot: string;
  bloodGroupSnapshot: string;
  allergiesSnapshot: string[];
  activeMedsSnapshot: { label: string; genericName: string; dosage: string }[];
  notifiedRecipientCount: number;
  latestLocation: SosLocationSample | null;
  latestHeartRate: SosHeartRateSample | null;
  acknowledgements: SosAcknowledgement[];
  activeResponderId?: string | null;
  activeResponderName?: string | null;
  coordinationEvents?: SosCoordinationEvent[];
}

export interface AppNotification {
  id: string;
  recipientId: string;
  guardianId: string | null;
  category:
    | SharingCategory
    | "invites"
    | "nudges"
    | "sos"
    | "moments"
    | "memories"
    | "garden"
    | "fun"
    | "letters"
    | "ludo"
    | "adda"
    | "appointments"
    | "refills"
    | "tasks"
    | "system_test";
  priority: "urgent" | "routine";
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  deepLink: string;
  readAtUtc: string | null;
  expiresAtUtc: string | null;
  deliveryStatus: "pending" | "delivered" | "failed" | "muted";
  createdAtUtc: string;
}

export interface NotificationPreference {
  caregiverId: string;
  guardianId: string;
  routineMode: "immediate" | "digest" | "muted";
  quietHoursEnabled: boolean;
  quietStartHhmm: string;
  quietEndHhmm: string;
  preset?: NotificationPreset;
  eventMatrix?: NotificationEventMatrix;
  emergencyBypassQuiet?: boolean;
  digestTimeHhmm?: string;
  travelTimezone?: string;
}

export interface GuardianTodayPayload {
  profile: AuthProfile;
  pool: FamilyPool | null;
  memberships: PoolMembership[];
  pendingInvitations: PoolInvitation[];
  grants: GuardianSharingGrant[];
  localDate: string;
  schedules: MedicationSchedule[];
  doses: DoseOccurrence[];
  corrections: DoseCorrection[];
  meals: MealLog[];
  games: GameSession[];
  checkIns: CheckInRecord[];
  nudges: CaregiverNudge[];
  activeSos: SosIncident | null;
  recentSos: SosIncident[];
  latestHeartRate: SosHeartRateSample | null;
  emergencyContacts: {
    id: string;
    name: string;
    relationship: string;
    phone: string;
    isPrimary: boolean;
  }[];
  medicalProfile: {
    bloodGroup: string;
    allergies: string[];
    conditions: string[];
    homeAddress: string;
  };
  sugarReadings: {
    id: string;
    mmol: number;
    timing: "Fasting" | "After Meal" | "Bedtime";
    recordedAtUtc: string;
  }[];
  bazarItems: {
    id: string;
    name: string;
    quantityLabel: string;
    category: string;
    guardWarning: Record<string, unknown> | null;
  }[];
  scheduledCalls: {
    id: string;
    contactName: string;
    relationship: string;
    callType: "video" | "phone" | "appointment";
    locationOrNote: string;
    scheduledAtUtc: string;
  }[];
  notifications: AppNotification[];
}

export interface CaregiverParentSummary {
  guardian: {
    id: string;
    displayName: string;
    fullName: string;
    relationshipLabel: string;
    phone: string;
    timezone: string;
    avatarColor: string;
    localDate: string;
  };
  grant: GuardianSharingGrant;
  lastConfirmedActivityAt: string | null;
  lastConfirmedActivityLabelEn: string;
  lastConfirmedActivityLabelBn: string;
  doses: DoseOccurrence[] | null;
  corrections: DoseCorrection[] | null;
  meals: MealLog[] | null;
  games: GameSession[] | null;
  checkIns: CheckInRecord[] | null;
  nudges: CaregiverNudge[];
  medicalSafety: {
    bloodGroup: string;
    allergies: string[];
    conditions: string[];
    homeAddress: string;
  } | null;
  emergencyContacts:
    | {
        id: string;
        name: string;
        relationship: string;
        phone: string;
        isPrimary: boolean;
      }[]
    | null;
  sevenDaySummary: {
    localDate: string;
    medsConfirmed: number | null;
    medsScheduled: number | null;
    mealsLogged: number | null;
    mealStatusLabel:
      | "full"
      | "light"
      | "skipped"
      | "unsure"
      | "unlogged"
      | "not_shared";
    checkInsCount: number | null;
    gameMinutes: number | null;
  }[];
}

export interface CaregiverTimelineEvent {
  id: string;
  guardianId: string;
  guardianName: string;
  localDate: string;
  timestampUtc: string;
  category: SharingCategory | "nudges";
  titleEn: string;
  titleBn: string;
  detailEn: string;
  detailBn: string;
  isUrgent: boolean;
}

export interface CaregiverOverviewPayload {
  profile: AuthProfile;
  pool: FamilyPool | null;
  memberships: PoolMembership[];
  pendingInvitations: PoolInvitation[];
  pendingGrants: GuardianSharingGrant[];
  availableParents: {
    id: string;
    displayName: string;
    fullName: string;
    relationshipLabel: string;
    timezone: string;
    avatarColor: string;
  }[];
  parents: CaregiverParentSummary[];
  activeSosIncidents: SosIncident[];
  recentSosIncidents: SosIncident[];
  timeline: CaregiverTimelineEvent[];
  notifications: AppNotification[];
  preferences: NotificationPreference[];
  serverTimestampUtc: string;
}

export type FamilyMomentType =
  | "love"
  | "hug"
  | "good_morning"
  | "good_night"
  | "voice"
  | "photo"
  | "note";

export type DailyMoodLevel = "great" | "good" | "okay" | "sad" | "unwell";
export type MemoryAudienceScope = "family" | "selected" | "private";

export interface FamilyMoment {
  id: string;
  poolId: string;
  senderId: string;
  senderName: string;
  senderRelationship: string;
  senderAvatarColor: string;
  recipientId: string;
  recipientName: string;
  recipientRelationship: string;
  momentType: FamilyMomentType;
  messageText: string;
  audioDataUrl: string | null;
  photoDataUrl: string | null;
  replyToMomentId: string | null;
  readAtUtc: string | null;
  createdAtUtc: string;
  reactions: {
    id: string;
    momentId: string;
    userId: string;
    userName: string;
    reactionKey: "heart" | "hug" | "smile" | "pray";
    createdAtUtc: string;
  }[];
}

export interface DailyMoodEntry {
  id: string;
  userId: string;
  userName?: string;
  localDate: string;
  moodLevel: DailyMoodLevel;
  note: string;
  audioDataUrl: string | null;
  isShared: boolean;
  sharedWithUserIds: string[];
  createdAtUtc: string;
}

export interface FamilyGardenState {
  gardenKey: string;
  poolId: string | null;
  stage: 1 | 2 | 3 | 4 | 5;
  leavesCount: number;
  flowersCount: number;
  butterfliesCount: number;
  plantsCount: number;
  heartsCount: number;
  decorations: string[];
  totalGrowthPoints: number;
  nextStagePoints: number;
  updatedAtUtc: string;
  recentEvents: {
    id: string;
    actorName: string;
    eventKind: string;
    rewardType: string;
    labelEn: string;
    labelBn: string;
    createdAtUtc: string;
  }[];
}

export interface FamilyMemory {
  id: string;
  poolId: string | null;
  uploaderId: string;
  uploaderName: string;
  uploaderRelationship: string;
  caption: string;
  voiceCaptionUrl: string | null;
  imageDataUrl: string;
  capturedDate: string;
  audienceScope: MemoryAudienceScope;
  audienceUserIds: string[];
  isFavorite: boolean;
  isOnThisDay: boolean;
  createdAtUtc: string;
}

export interface TodayHubPayload {
  poolId: string | null;
  poolName: string | null;
  moments: FamilyMoment[];
  unreadMomentsCount: number;
  familyCircle: {
    userId: string;
    displayName: string;
    fullName: string;
    relationshipLabel: string;
    role: UserRole;
    avatarColor: string;
    phone: string;
    timezone: string;
    unreadMomentsCount: number;
    lastMomentAtUtc: string | null;
  }[];
  garden: FamilyGardenState;
  moodToday: DailyMoodEntry | null;
  moodHistory7d: DailyMoodEntry[];
  sharedFamilyMoods: DailyMoodEntry[];
  memories: FamilyMemory[];
  dailyFunCompletedIds: string[];
  preferences: {
    preferredCity: string;
    cityLat: number | null;
    cityLng: number | null;
    companionVoiceLang: "bn-BD" | "en-US";
    notifyMoments: boolean;
    notifyMemories: boolean;
    notifyGarden: boolean;
    notifyFun: boolean;
  };
  aiConfigured: boolean;
}

export interface HealthVaultDocumentMeta {
  id: string;
  guardianId: string;
  uploadedBy: string;
  uploaderName?: string;
  title: string;
  category:
    | "prescription"
    | "test_report"
    | "hospital_document"
    | "vaccination"
    | "certificate"
    | "insurance"
    | "doctor_contact"
    | "emergency_info";
  documentDate: string | null;
  providerName: string;
  notes: string;
  tags: string[];
  mimeType: string;
  fileSizeBytes: number;
  hasFile: boolean;
  storageProvider: string;
  sharedWithCaregivers: boolean;
  createdAtUtc: string;
}
