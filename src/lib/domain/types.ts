export type UserRole = "guardian" | "caregiver";
export type AppLanguage = "en" | "bn";

export type SharingCategory =
  | "medicines"
  | "meals"
  | "games"
  | "check_ins"
  | "emergency";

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
  reminderTime: string; // HH:mm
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
}

export interface AppNotification {
  id: string;
  recipientId: string;
  guardianId: string | null;
  category: SharingCategory | "invites" | "nudges" | "sos";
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
  emergencyContacts: {
    id: string;
    name: string;
    relationship: string;
    phone: string;
    isPrimary: boolean;
  }[] | null;
  sevenDaySummary: {
    localDate: string;
    medsConfirmed: number | null;
    medsScheduled: number | null;
    mealsLogged: number | null;
    mealStatusLabel: "full" | "light" | "skipped" | "unsure" | "unlogged" | "not_shared";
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
