export type AddaViewMode = "veranda" | "simple";
export type AddaSectionId =
  | "veranda"
  | "adda"
  | "courtyard"
  | "leisure"
  | "memories"
  | "letters"
  | "garden"
  | "memory-settings";

export type CompanionCharacterId = "tuni" | "mini" | "mithu" | "niribili";
export type CompanionVisualState =
  | "idle"
  | "greeting"
  | "listening"
  | "thinking"
  | "speaking"
  | "happy"
  | "supportive"
  | "resting"
  | "sleeping"
  | "error";

export type VerandaAtmosphere =
  | "auto"
  | "morning"
  | "afternoon"
  | "evening"
  | "night"
  | "rainy";

export type ResolvedAtmosphere =
  | "morning"
  | "afternoon"
  | "evening"
  | "night"
  | "rainy";

export interface AddaPreferences {
  userId: string;
  viewMode: AddaViewMode;
  companionId: CompanionCharacterId;
  preferredAddress: string;
  atmosphereOverride: VerandaAtmosphere;
  ambientSoundEnabled: boolean;
  animationsEnabled: boolean;
  memoryConsentEnabled: boolean;
  updatedAtUtc: string;
}

export type CompanionMemoryCategory =
  | "hometown"
  | "favorite"
  | "family"
  | "hobby"
  | "upcoming_event"
  | "story"
  | "topic";

export interface CompanionMemoryRecord {
  id: string;
  userId: string;
  category: CompanionMemoryCategory;
  summaryText: string;
  followUpDate: string | null;
  confirmedByUser: boolean;
  expiresAtUtc: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface FamilyMemoryAlbum {
  id: string;
  poolId: string;
  creatorId: string;
  creatorName: string;
  title: string;
  description: string;
  coverPhotoUrl: string | null;
  photoCount: number;
  createdAtUtc: string;
}

export interface MemoryVoiceStoryRecord {
  id: string;
  memoryId: string;
  authorId: string;
  authorName: string;
  audioDataUrl: string;
  durationSeconds: number;
  transcriptNote: string;
  sharedWithFamily: boolean;
  recipientIds: string[];
  createdAtUtc: string;
}

export interface EnrichedFamilyPhoto {
  id: string;
  poolId: string | null;
  albumId: string | null;
  uploaderId: string;
  uploaderName: string;
  uploaderRelationship: string;
  caption: string;
  locationLabel: string;
  peopleLabels: string[];
  voiceCaptionUrl: string | null;
  imageDataUrl: string;
  capturedDate: string;
  audienceScope: "family" | "selected" | "private";
  audienceUserIds: string[];
  isFavorite: boolean;
  createdAtUtc: string;
  stories: MemoryVoiceStoryRecord[];
}

export type LetterPaperStyle = "ivory" | "floral" | "vintage" | "sage";
export type LetterDeliveryStatus = "draft" | "sent" | "delivered" | "read";

export interface FamilyLetterReply {
  id: string;
  letterId: string;
  authorId: string;
  authorName: string;
  bodyText: string;
  audioDataUrl: string | null;
  createdAtUtc: string;
}

export interface FamilyLetterRecord {
  id: string;
  poolId: string;
  senderId: string;
  senderName: string;
  senderRelationship: string;
  recipientId: string;
  recipientName: string;
  title: string;
  bodyText: string;
  paperStyle: LetterPaperStyle;
  audioDataUrl: string | null;
  photoDataUrl: string | null;
  videoDataUrl: string | null;
  drawingDataUrl: string | null;
  status: LetterDeliveryStatus;
  isFavorite: boolean;
  isArchived: boolean;
  readAtUtc: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
  replies: FamilyLetterReply[];
}

export type BengaliFlowerVariety =
  | "golap"
  | "joba"
  | "shiuli"
  | "beli"
  | "ganda"
  | "rojonigondha"
  | "surjomukhi"
  | "oporajita";

export interface GardenPlantRecord {
  id: string;
  gardenKey: string;
  poolId: string | null;
  plantedById: string;
  plantedByName: string;
  variety: BengaliFlowerVariety;
  plotX: number; // 10..90 %
  plotY: number; // 20..82 %
  growthStage: 1 | 2 | 3 | 4 | 5; // Seed, Sprout, Young, Bud, Bloom
  waterCount: number;
  lastWateredById: string | null;
  lastWateredByName: string | null;
  lastWateredAtUtc: string | null;
  voiceNoteUrl: string | null;
  noteText: string;
  createdAtUtc: string;
}

export interface GardenContributionRecord {
  id: string;
  gardenKey: string;
  actorId: string;
  actorName: string;
  actorRelationship: string;
  actionKind: "plant" | "water" | "send_flower" | "send_butterfly" | "decorate";
  plantId: string | null;
  variety: BengaliFlowerVariety | null;
  messageText: string;
  voiceNoteUrl: string | null;
  createdAtUtc: string;
}

export interface SharedBengaliGardenPayload {
  gardenKey: string;
  poolId: string | null;
  stage: number;
  butterfliesCount: number;
  decorations: string[];
  plants: GardenPlantRecord[];
  contributions: GardenContributionRecord[];
}

export type CourtyardGameKey =
  | "aam_kurano"
  | "hate_bajare"
  | "purono_sur"
  | "probader_ashor"
  | "amader_gram"
  | "ghuri_utshob"
  | "rannaghor"
  | "chobir_mela"
  | "ludo"
  | "fuler_bagan";

export interface CourtyardGameProgress {
  gameKey: CourtyardGameKey;
  sessionsPlayed: number;
  bestScore: number;
  difficulty: "easy" | "medium" | "relaxed";
  lastPlayedAtUtc: string | null;
}

export interface LudoTokenState {
  id: number; // 0..3
  /** -1 = home yard, 0..51 = outer track step relative to seat start, 52..56 = home column, 57 = finished */
  progress: number;
}

export interface LudoSeatState {
  seat: 0 | 1;
  userId: string | null; // null for local guest or computer
  name: string;
  isComputer: boolean;
  color: "forest" | "terracotta";
  tokens: LudoTokenState[];
}

export interface LudoGameState {
  seats: [LudoSeatState, LudoSeatState];
  currentTurnSeat: 0 | 1;
  diceValue: number | null;
  awaitingMove: boolean;
  consecutiveSixes: number;
  winnerSeat: 0 | 1 | null;
  turnNumber: number;
  lastEventEn: string;
  lastEventBn: string;
}

export interface LudoRoomRecord {
  id: string;
  poolId: string | null;
  hostId: string;
  hostName: string;
  guestId: string | null;
  guestName: string | null;
  mode: "family" | "local" | "computer";
  status: "waiting" | "active" | "completed";
  inviteCode: string;
  state: LudoGameState;
  updatedAtUtc: string;
}

export interface LeisurePlaybackRecord {
  itemId: string;
  isFavorite: boolean;
  lastPositionSec: number;
  playCount: number;
  lastPlayedAtUtc: string | null;
}

export interface AddaFamilyMemberSummary {
  id: string;
  displayName: string;
  fullName: string;
  relationshipLabel: string;
  role: "guardian" | "caregiver";
  phone: string;
  avatarColor: string;
}

export interface AddaHubPayload {
  viewerId: string;
  viewerName: string;
  viewerRole: "guardian" | "caregiver";
  timezone: string;
  localDate: string;
  poolId: string | null;
  poolName: string | null;
  preferences: AddaPreferences;
  memories: CompanionMemoryRecord[];
  upcomingFollowUpMemory: CompanionMemoryRecord | null;
  albums: FamilyMemoryAlbum[];
  photos: EnrichedFamilyPhoto[];
  letters: FamilyLetterRecord[];
  unreadLettersCount: number;
  garden: SharedBengaliGardenPayload;
  gameProgress: CourtyardGameProgress[];
  activeLudoRooms: LudoRoomRecord[];
  leisureState: LeisurePlaybackRecord[];
  familyMembers: AddaFamilyMemberSummary[];
}
