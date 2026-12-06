import type {
  BoardRouteVersion,
  BookFormat,
  BookRating,
  BookStatus,
  PawnId,
} from '@/src/types/game';

export const CLUB_MAX_MEMBERS = 6;
export const CLUB_DEFAULT_INVITE_TTL_DAYS = 7;

/**
 * Authorized creator UID allowed to create and participate in multiple active
 * clubs simultaneously (up to MULTI_CLUB_CREATOR_MAX_CLUBS).
 * Regular users remain strictly limited to 1 active club at a time.
 */
export const MULTI_CLUB_CREATOR_UID = 'u17y90ET7lgZKI9FK4Lkh7tGAIx1';
export const MULTI_CLUB_CREATOR_MAX_CLUBS = 10;

export function isMultiClubCreator(uid: string | null | undefined): boolean {
  return typeof uid === 'string' && uid === MULTI_CLUB_CREATOR_UID;
}

export type ClubVisibility = 'public' | 'invite_only';
export const DEFAULT_CLUB_VISIBILITY: ClubVisibility = 'public';

export type ClubEmblemId =
  | 'owl_crest'
  | 'compass_rose'
  | 'lantern_keep'
  | 'book_tree'
  | 'dragon_quill'
  | 'star_tower';

export type ClubRole = 'founder' | 'member';
export type ClubStatus = 'active' | 'closed';
export type ClubJoinRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled';
export type ClubInviteStatus = 'active' | 'revoked';
export type UserClubMembershipStatus = 'none' | 'pending' | 'active';
export type ClubProgressSyncStatus =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'syncing'
  | 'reconnecting'
  | 'error';

export type ClubRankingCategory = 'reading_time' | 'streaks' | 'journey';
export type ClubReadingTimePeriod = 'week' | 'month' | 'all_time';
export type ClubRankingSyncStatus =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'syncing'
  | 'reconnecting'
  | 'error';

export type ClubSharedBooksSyncStatus =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'syncing'
  | 'reconnecting'
  | 'error';

export type ClubSharedBookStatusFilter = 'all' | BookStatus;

/**
 * Opt-in visibility preferences stored on the minimal shared member profile.
 * All flags default to false so no private reading data is shared automatically.
 */
export interface ClubSharingPreferences {
  shareBoardPosition: boolean;
  shareLibrarySummary: boolean;
  shareChronicleEvents: boolean;
  shareClubRankings: boolean;
}

export const DEFAULT_CLUB_SHARING_PREFERENCES: ClubSharingPreferences = {
  shareBoardPosition: false,
  shareLibrarySummary: false,
  shareChronicleEvents: false,
  shareClubRankings: false,
};

/**
 * Default sharing preferences applied when creating a club, joining a public
 * club, or being approved into a club. Board position and club rankings start
 * active (and can be disabled anytime), while library book sharing remains
 * strictly opt-in per book (`sharedWithClub: false`).
 */
export const DEFAULT_CLUB_JOIN_SHARING_PREFERENCES: ClubSharingPreferences = {
  shareBoardPosition: true,
  shareLibrarySummary: false,
  shareChronicleEvents: false,
  shareClubRankings: true,
};

/**
 * Minimal shared ranking summary snapshot published by each participating member
 * to clubs/{clubId}/rankings/{uid}.
 *
 * Privacy guarantee:
 * - Never includes GameSaveData, detailed session logs, book titles, emails,
 *   personal rewards, or exact board tile (currentTile remains independent of rankings).
 */
export interface SharedRankingSnapshot {
  /** ISO-8601 week key (YYYY-Www) in the member's IANA time zone */
  weekKey: string;
  /** Effective reading minutes summed from valid deduplicated sessions in weekKey */
  weeklyMinutes: number;
  /** Calendar month key (YYYY-MM) in the member's IANA time zone */
  monthKey: string;
  /** Effective reading minutes summed from valid deduplicated sessions in monthKey */
  monthlyMinutes: number;
  /** Accumulated historical effective reading minutes from valid deduplicated sessions */
  totalHistoricalMinutes: number;
  /** True when the player has at least one valid, non-demo completed session */
  hasReliableHistory: boolean;
  /** Current consecutive days with >= 10 effective minutes (from readingStreak engine) */
  currentStreak: number;
  /** Longest personal consecutive reading streak days */
  longestStreak: number;
  /** UTC epoch ms until which currentStreak stays active without a new completed day (0 if inactive) */
  streakValidUntilMs: number;
  /** Official Journey progression metric: board.totalSteps across all laps */
  journeyTotalSteps: number;
  /** Completed full laps on the Journey (board.lapsCompleted) */
  journeyLapsCompleted: number;
}

export interface ClubMemberRankingSummary extends SharedRankingSnapshot {
  uid: string;
  clubId: string;
  revision: number;
  updatedAt: string;
}

export interface ClubRankingRow {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  role: ClubRole;
  isCurrentUser: boolean;
  rank: number;
  isTied: boolean;
  primaryValue: number;
  formattedPrimaryValue: string;
  secondaryLabel: string;
  hasPublishedRanking: boolean;
  updatedAt: string | null;
}

export interface AdventureClub {
  id: string;
  name: string;
  description: string;
  emblemId: ClubEmblemId;
  founderUid: string;
  status: ClubStatus;
  /** 'public' clubs appear in open club search and allow direct joining; 'invite_only' clubs require an invite link + founder approval. */
  visibility: ClubVisibility;
  memberCount: number;
  memberUids: string[];
  maxMembers: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Minimal shared member profile visible to fellow club members.
 * Never includes emails, private book titles, mission history, or personal rewards.
 */
export interface ClubMember {
  uid: string;
  clubId: string;
  nickname: string;
  pawnId: PawnId;
  role: ClubRole;
  status: 'active';
  sharingPreferences: ClubSharingPreferences;
  joinedAt: string;
  updatedAt: string;
}

/**
 * Minimal shared board position snapshot published by each member to clubs/{clubId}/progress/{uid}.
 * Never includes GameSaveData, books, ratings, mission history, or personal rewards.
 */
export interface SharedProgressSnapshot {
  pawnId: PawnId;
  currentTile: number;
  lapsCompleted: number;
  totalSteps: number;
  routeVersion: BoardRouteVersion;
}

export interface ClubMemberProgress extends SharedProgressSnapshot {
  uid: string;
  clubId: string;
  revision: number;
  updatedAt: string;
}

/**
 * Opt-in lean per-book projection stored at `clubs/{clubId}/sharedBooks/{bookId}` (Etapa S1).
 *
 * Privacy guarantee:
 * - Strictly isolated from `users/{uid}.saveData`.
 * - Never includes `personalReward`, `epicMissionId`, `missionHistory`, `rewardLedger`,
 *   private notes, email, or any book where `sharedWithClub !== true`.
 */
export interface ClubSharedBookProjection {
  id: string;
  sourceBookId: string;
  clubId: string;
  ownerUid: string;
  ownerNickname: string;
  ownerPawnId: PawnId;
  title: string;
  author: string;
  genre: string;
  format: BookFormat;
  status: BookStatus;
  currentPage: number;
  totalPages: number;
  progressPercent: number;
  rating: BookRating | null;
  coverUrl: string | null;
}

export interface ClubSharedBook extends ClubSharedBookProjection {
  updatedAt: string;
}

/**
 * Official active "Livro em Comum" chosen exclusively by the club founder.
 * Stored as a single namespaced document inside `clubs/{clubId}/sharedBooks`
 * to stay 100% compatible with existing `firestore.rules` and Spark plan quotas
 * (zero extra listeners or collections).
 */
export interface ClubCommonBook {
  docId: string;
  cycleId: string;
  clubId: string;
  title: string;
  author: string;
  genre: string;
  format: BookFormat;
  targetPages: number;
  coverUrl: string | null;
  setByUid: string;
  setByNickname: string;
  setByPawnId: PawnId;
  updatedAt: string;
}

export interface ClubCommonBookInput {
  title: string;
  author: string;
  genre?: string;
  format?: BookFormat;
  targetPages: number;
  coverUrl?: string | null;
}

/**
 * Title suggestion submitted by any active club member for future "Livro em Comum" cycles.
 * Suggestions never alter the founder's official selection.
 */
export interface ClubCommonBookSuggestion {
  docId: string;
  suggestionId: string;
  clubId: string;
  title: string;
  author: string;
  targetPages: number;
  coverUrl: string | null;
  suggestedByUid: string;
  suggestedByNickname: string;
  suggestedByPawnId: PawnId;
  updatedAt: string;
}

export interface ClubCommonBookSuggestionInput {
  title: string;
  author: string;
  targetPages?: number;
  coverUrl?: string | null;
}

/**
 * Lightweight, structured in-app encouragement signal ("Dar toque") stored at
 * `clubs/{clubId}/nudges/{senderUid}__{recipientUid}`.
 *
 * Security & Spark-plan guarantees:
 * - Fixed max cardinality per club (<= 30 docs for 6 members; zero unbounded growth).
 * - Zero free-text chat, zero PII, zero artificial game steps or rewards.
 * - Strictly rate-limited to max 1 nudge per sender->recipient pair per calendar day.
 */
export interface ClubNudge {
  id: string;
  clubId: string;
  senderUid: string;
  recipientUid: string;
  senderNickname: string;
  senderPawnId: PawnId;
  dateKey: string;
  sentAt: string;
  sentAtMs: number;
  dismissedDateKey: string | null;
}

export interface ClubJoinRequest {
  uid: string;
  clubId: string;
  inviteToken: string;
  nickname: string;
  pawnId: PawnId;
  status: ClubJoinRequestStatus;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
  decidedByUid: string | null;
}

export interface ClubInvite {
  token: string;
  clubId: string;
  clubName: string;
  clubEmblemId: ClubEmblemId;
  createdByUid: string;
  founderNickname: string;
  status: ClubInviteStatus;
  expiresAt: string;
  expiresAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserClubMembership {
  uid: string;
  status: UserClubMembershipStatus;
  /** Currently selected / active club ID (single club for regular users; selected view for multi-club creator). */
  activeClubId: string | null;
  /** All active club IDs the player belongs to (max 1 for regular users, up to MULTI_CLUB_CREATOR_MAX_CLUBS for the authorized creator). */
  activeClubIds?: string[];
  role: ClubRole | null;
  pendingClubId: string | null;
  pendingClubName: string | null;
  pendingInviteToken: string | null;
  updatedAt: string;
}

export interface ClubEmblemOption {
  id: ClubEmblemId;
  name: string;
  subtitle: string;
  bgHex: string;
  accentHex: string;
}

export const CLUB_EMBLEM_OPTIONS: ClubEmblemOption[] = [
  {
    id: 'owl_crest',
    name: 'Brasão da Coruja',
    subtitle: 'Sabedoria e páginas noturnas',
    bgHex: '#1f56d6',
    accentHex: '#f8d35c',
  },
  {
    id: 'compass_rose',
    name: 'Rosa dos Ventos',
    subtitle: 'Exploradores de novos mundos',
    bgHex: '#187a4e',
    accentHex: '#f8d35c',
  },
  {
    id: 'lantern_keep',
    name: 'Torre da Lanterna',
    subtitle: 'Leituras à luz de velas',
    bgHex: '#d63628',
    accentHex: '#fde68a',
  },
  {
    id: 'book_tree',
    name: 'Árvore dos Livros',
    subtitle: 'Histórias que florescem juntas',
    bgHex: '#2f6f4e',
    accentHex: '#f6c453',
  },
  {
    id: 'dragon_quill',
    name: 'Pena do Dragão',
    subtitle: 'Crônicas épicas e fantasia',
    bgHex: '#7c2d12',
    accentHex: '#f8d35c',
  },
  {
    id: 'star_tower',
    name: 'Observatório Estelar',
    subtitle: 'Viagens além das estrelas',
    bgHex: '#312e81',
    accentHex: '#fcd34d',
  },
];

export type ClubBookReactionType = 'love' | 'want';

export interface ClubBookReaction {
  docId: string;
  clubId: string;
  targetBookId: string;
  targetOwnerUid: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  reactionType: ClubBookReactionType;
  updatedAt: string;
}

export interface ClubBookReactionSummary {
  loveCount: number;
  wantCount: number;
  totalCount: number;
  currentUserLoved: boolean;
  currentUserWanted: boolean;
  loveReactors: Array<{ uid: string; nickname: string; pawnId?: PawnId }>;
  wantReactors: Array<{ uid: string; nickname: string; pawnId?: PawnId }>;
}

export const CLUB_EMBLEM_IDS: ClubEmblemId[] = CLUB_EMBLEM_OPTIONS.map(
  (o) => o.id
);
