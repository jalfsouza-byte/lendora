import type {
  BoardRouteVersion,
  BookFormat,
  BookRating,
  BookStatus,
  PawnId,
} from './game';

export type FriendRequestStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'cancelled';

export type FriendBookReactionType = 'loved' | 'want_to_read';

export type FriendRelationStatus =
  | 'self'
  | 'friends'
  | 'outgoing_pending'
  | 'incoming_pending'
  | 'none';

/**
 * Minimal zero-PII directory entry stored at `/readerDirectory/{uid}`.
 * Never stores email, phone, or private GameSaveData.
 */
export interface ReaderDirectoryEntry {
  uid: string;
  nickname: string;
  searchKey: string;
  pawnId: PawnId;
  friendCode: string;
  discoverable: boolean;
  shareBoardPosition: boolean;
  updatedAt: string;
}

/**
 * Direct lookup record stored at `/friendCodes/{code}`.
 */
export interface FriendCodeLookup {
  code: string;
  uid: string;
  nickname: string;
  pawnId: PawnId;
  updatedAt: string;
}

/**
 * Consent-gated friend invitation stored at `/friendRequests/{pairId}`.
 */
export interface FriendRequest {
  id: string;
  pairUids: [string, string];
  senderUid: string;
  recipientUid: string;
  senderNickname: string;
  senderPawnId: PawnId;
  recipientNickname: string;
  recipientPawnId: PawnId;
  status: FriendRequestStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * Mutual friendship stored at `/friendships/{pairId}`.
 */
export interface Friendship {
  id: string;
  pairUids: [string, string];
  uidA: string;
  uidB: string;
  nicknameA: string;
  pawnIdA: PawnId;
  nicknameB: string;
  pawnIdB: PawnId;
  createdAt: string;
}

/**
 * Resolved view model for a connected friend relative to the current user.
 */
export interface FriendSummaryItem {
  pairId: string;
  friendUid: string;
  nickname: string;
  pawnId: PawnId;
  connectedAt: string;
  sharedProgress: FriendSharedProgress | null;
}

/**
 * Friend-scoped opt-in shared journey position stored at `/users/{uid}/friendProfile/progress`.
 */
export interface FriendSharedProgress {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  shareBoardPosition: boolean;
  routeVersion: BoardRouteVersion;
  currentTile: number;
  lapsCompleted: number;
  totalSteps: number;
  updatedAt: string;
}

/**
 * Friend-scoped opt-in shared book stored at `/users/{uid}/friendSharedBooks/{bookId}`.
 * Projects ONLY books explicitly marked `sharedWithClub === true` and omits private fields.
 */
export interface FriendSharedBook {
  id: string;
  sourceBookId: string;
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
  updatedAt: string;
}

/**
 * Lightweight reaction stored at `/users/{ownerUid}/friendSharedBooks/{bookId}/reactions/{reactionId}`.
 */
export interface FriendBookReaction {
  id: string;
  bookId: string;
  bookOwnerUid: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  reactionType: FriendBookReactionType;
  createdAt: string;
}

export interface FriendBookReactionSummary {
  lovedCount: number;
  wantToReadCount: number;
  reactedLovedByMe: boolean;
  reactedWantToReadByMe: boolean;
}

export type SocialReactionTargetType =
  | 'friend_book'
  | 'club_book'
  | 'feed_activity';

export type SocialReactionType = 'like' | 'loved' | 'want_to_read';

export type SocialReactionSourceContext = 'friends' | 'club';

/**
 * Recipient-indexed social reaction persisted at `/users/{targetUid}/socialReactions/{reactionId}`.
 * Enables real-time delivery to the book/activity owner across Friends Feed, Club, and Library.
 */
export interface SocialReaction {
  id: string;
  targetUid: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  reactorColorHex: string | null;
  targetType: SocialReactionTargetType;
  targetId: string;
  targetTitle: string;
  reactionType: SocialReactionType;
  sourceContext: SocialReactionSourceContext;
  clubId: string | null;
  createdAt: string;
}

export interface FriendSearchResult {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  relationStatus: FriendRelationStatus;
  matchedBy: 'search' | 'friend_code';
}

export interface FriendPrivacySettings {
  discoverable: boolean;
  shareBoardPosition: boolean;
}

export const DEFAULT_FRIEND_PRIVACY_SETTINGS: FriendPrivacySettings = {
  discoverable: true,
  shareBoardPosition: true,
};
