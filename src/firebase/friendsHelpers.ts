import { getTerritoryForTile } from '../config/boardConfig';
import type {
  BoardRouteVersion,
  Book,
  BookFormat,
  BookRating,
  BookStatus,
  JourneyPlayerMarker,
  PawnId,
} from '@/src/types/game';
import type {
  FriendBookReaction,
  FriendBookReactionSummary,
  FriendBookReactionType,
  FriendCodeLookup,
  FriendRelationStatus,
  FriendRequest,
  FriendRequestStatus,
  FriendSharedBook,
  FriendSharedProgress,
  Friendship,
  ReaderDirectoryEntry,
  SocialReaction,
  SocialReactionSourceContext,
  SocialReactionTargetType,
  SocialReactionType,
} from '@/src/types/friends';
import type { ClubSharedBook } from '@/src/types/club';
import {
  extractClubBookReactionsFromSharedDocs,
  isClubChallengeMetaSharedBookDoc,
} from './clubSharedBooksHelpers';

export const FRIEND_SEARCH_MIN_CHARS = 2;
export const FRIEND_SEARCH_MAX_RESULTS = 8;
export const FRIEND_SEARCH_RULE_MAX_LIMIT = 10;
export const FRIEND_CODE_PARAM = 'friendCode';

const VALID_PAWNS: ReadonlySet<PawnId> = new Set([
  'owl',
  'fox',
  'cat',
  'frog',
  'wolf',
  'turtle',
]);

const VALID_BOOK_FORMATS: ReadonlySet<BookFormat> = new Set([
  'book',
  'audiobook',
]);

const VALID_BOOK_STATUSES: ReadonlySet<BookStatus> = new Set([
  'reading',
  'want_to_read',
  'completed',
  'paused',
]);

const VALID_REQUEST_STATUSES: ReadonlySet<FriendRequestStatus> = new Set([
  'pending',
  'accepted',
  'rejected',
  'cancelled',
]);

const VALID_REACTION_TYPES: ReadonlySet<FriendBookReactionType> = new Set([
  'loved',
  'want_to_read',
]);

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const FRIEND_PAIR_ID_REGEX = /^[a-zA-Z0-9_-]+__[a-zA-Z0-9_-]+$/;
const FRIEND_CODE_REGEX = /^[A-Z0-9-]{6,16}$/;
const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function isValidFriendUid(uid: unknown): uid is string {
  return typeof uid === 'string' && SAFE_ID_REGEX.test(uid);
}

export function sanitizeFriendPawnId(raw: unknown): PawnId {
  return VALID_PAWNS.has(raw as PawnId) ? (raw as PawnId) : 'owl';
}

export function sanitizeFriendNickname(raw: unknown): string {
  if (typeof raw !== 'string') return 'Leitor';
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 40);
  return cleaned.length >= 1 ? cleaned : 'Leitor';
}

/**
 * Produces a lowercase ASCII `[a-z0-9 ]` token suitable for Firestore
 * single-field prefix queries (`searchKey >= 'pub:...'`).
 */
export function normalizeNicknameForSearch(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

/**
 * Builds the `readerDirectory.searchKey` value enforced by `firestore.rules`:
 * - When `discoverable === true`: `'pub:' + normalized` (1..40 lowercase alnum/space chars)
 * - When `discoverable === false`: `'hidden'` (excluded from all list queries)
 */
export function buildReaderSearchKey(
  nickname: string,
  discoverable: boolean
): string {
  if (!discoverable) return 'hidden';
  const normalized = normalizeNicknameForSearch(nickname);
  const safeToken = normalized.length >= 1 ? normalized : 'leitor';
  return `pub:${safeToken}`;
}

/**
 * Computes canonical deterministic pair ID for two distinct user UIDs.
 */
export function getFriendPairId(uid1: string, uid2: string): string {
  if (!isValidFriendUid(uid1) || !isValidFriendUid(uid2) || uid1 === uid2) {
    throw new Error('INVALID_FRIEND_PAIR');
  }
  return uid1 < uid2 ? `${uid1}__${uid2}` : `${uid2}__${uid1}`;
}

export function getCanonicalPairUids(
  uid1: string,
  uid2: string
): [string, string] {
  if (!isValidFriendUid(uid1) || !isValidFriendUid(uid2) || uid1 === uid2) {
    throw new Error('INVALID_FRIEND_PAIR');
  }
  return uid1 < uid2 ? [uid1, uid2] : [uid2, uid1];
}

export function isValidFriendPairId(pairId: unknown): pairId is string {
  return (
    typeof pairId === 'string' &&
    pairId.length >= 4 &&
    pairId.length <= 260 &&
    FRIEND_PAIR_ID_REGEX.test(pairId)
  );
}

/**
 * Normalizes a user-supplied friend code (trimmed, uppercase, only A-Z0-9-).
 */
export function normalizeFriendCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .slice(0, 16);
}

export function isValidFriendCode(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    code.length >= 6 &&
    code.length <= 16 &&
    FRIEND_CODE_REGEX.test(code)
  );
}

/**
 * Derives a deterministic, human-friendly Friend Code (`LD-XXXX-XXXX`, 12 chars)
 * from a verified Firebase UID without exposing the raw UID or email.
 */
export function generateDeterministicFriendCode(uid: string): string {
  const safeUid = isValidFriendUid(uid) ? uid : 'lendora-reader';
  // Two independent FNV-1a 32-bit hashes for 8 base-32 chars (40 bits entropy)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < safeUid.length; i += 1) {
    const ch = safeUid.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch ^ ((i + 1) * 31);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }

  let partA = '';
  let partB = '';
  let v1 = h1 >>> 0;
  let v2 = h2 >>> 0;
  const base = FRIEND_CODE_ALPHABET.length; // 32
  for (let i = 0; i < 4; i += 1) {
    partA += FRIEND_CODE_ALPHABET[v1 % base];
    v1 = ((Math.floor(v1 / base) ^ (h2 >>> (i * 5))) >>> 0);
    partB += FRIEND_CODE_ALPHABET[v2 % base];
    v2 = ((Math.floor(v2 / base) ^ (h1 >>> (i * 5))) >>> 0);
  }
  return `LD-${partA}-${partB}`;
}

/**
 * Detects whether a search input looks like a Friend Code (`LD-...` or direct code).
 */
export function looksLikeFriendCodeQuery(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed) return false;
  if (/^ld-[a-z0-9-]+$/i.test(trimmed)) {
    return isValidFriendCode(normalizeFriendCode(trimmed));
  }
  // Also recognize friend invite URLs pasted into the search box
  const extracted = extractFriendCodeFromInput(trimmed);
  return extracted !== null;
}

/**
 * Extracts a normalized friend code from either a raw code or a Lendora invite URL (`?friendCode=...`).
 */
export function extractFriendCodeFromInput(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes(`${FRIEND_CODE_PARAM}=`)) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://lendora.app/?${trimmed.replace(/^\?/, '')}`;
      const parsed = new URL(normalizedUrl);
      const param = parsed.searchParams.get(FRIEND_CODE_PARAM);
      if (param) {
        const code = normalizeFriendCode(param);
        return isValidFriendCode(code) ? code : null;
      }
    } catch {
      // Fallback to raw code check below
    }
  }

  const normalized = normalizeFriendCode(trimmed);
  if (/^LD-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalized)) {
    return normalized;
  }
  return null;
}

export function buildFriendInviteLink(
  friendCode: string,
  origin?: string
): string {
  const safeCode = normalizeFriendCode(friendCode);
  const base =
    origin && origin.trim()
      ? origin.replace(/\/+$/, '')
      : typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://lendora.app';
  return `${base}/?${FRIEND_CODE_PARAM}=${encodeURIComponent(safeCode)}`;
}

/**
 * Validates that a cover URL is a safe HTTPS URL (<= 500 chars) or null.
 * Never accepts `data:`, `javascript:`, or non-HTTPS protocols.
 */
export function sanitizeFriendCoverUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  if (!trimmed.startsWith('https://')) return null;
  return trimmed;
}

export function buildFriendBookReactionDocId(
  reactorUid: string,
  reactionType: FriendBookReactionType
): string {
  return `${reactorUid}__${reactionType}`;
}

/**
 * Builds the strict 8-key `/readerDirectory/{uid}` payload (zero PII).
 */
export function buildReaderDirectoryPayload(params: {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  friendCode: string;
  discoverable: boolean;
  shareBoardPosition: boolean;
}): Omit<ReaderDirectoryEntry, 'updatedAt'> {
  const nickname = sanitizeFriendNickname(params.nickname);
  const discoverable = Boolean(params.discoverable);
  return {
    uid: params.uid,
    nickname,
    searchKey: buildReaderSearchKey(nickname, discoverable),
    pawnId: sanitizeFriendPawnId(params.pawnId),
    friendCode: normalizeFriendCode(params.friendCode),
    discoverable,
    shareBoardPosition: Boolean(params.shareBoardPosition),
  };
}

/**
 * Builds the strict 5-key `/friendCodes/{code}` payload (zero PII).
 */
export function buildFriendCodeLookupPayload(params: {
  code: string;
  uid: string;
  nickname: string;
  pawnId: PawnId;
}): Omit<FriendCodeLookup, 'updatedAt'> {
  return {
    code: normalizeFriendCode(params.code),
    uid: params.uid,
    nickname: sanitizeFriendNickname(params.nickname),
    pawnId: sanitizeFriendPawnId(params.pawnId),
  };
}

/**
 * Builds the strict 9-key `/users/{uid}/friendProfile/progress` payload.
 */
export function buildFriendSharedProgressPayload(params: {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  shareBoardPosition: boolean;
  routeVersion?: BoardRouteVersion;
  currentTile: number;
  lapsCompleted: number;
  totalSteps: number;
}): Omit<FriendSharedProgress, 'updatedAt'> {
  const routeVersion: BoardRouteVersion =
    params.routeVersion === 'classic_40' ? 'classic_40' : 'expedition_160';
  const maxTile = routeVersion === 'classic_40' ? 40 : 160;
  const clampedTile = Math.max(
    1,
    Math.min(maxTile, Math.trunc(Number(params.currentTile) || 1))
  );
  const clampedLaps = Math.max(
    0,
    Math.min(500, Math.trunc(Number(params.lapsCompleted) || 0))
  );
  const clampedSteps = Math.max(
    0,
    Math.min(1_000_000, Math.trunc(Number(params.totalSteps) || 0))
  );

  return {
    uid: params.uid,
    nickname: sanitizeFriendNickname(params.nickname),
    pawnId: sanitizeFriendPawnId(params.pawnId),
    shareBoardPosition: Boolean(params.shareBoardPosition),
    routeVersion,
    currentTile: clampedTile,
    lapsCompleted: clampedLaps,
    totalSteps: clampedSteps,
  };
}

/**
 * Builds the opt-in `/users/{uid}/friendSharedBooks/{bookId}` projection list.
 * Strictly filters ONLY books where `book.sharedWithClub === true` and omits
 * private fields (`personalReward`, `epicMissionId`, etc.).
 */
export function buildDesiredFriendSharedBooks(params: {
  books: Book[];
  ownerUid: string;
  ownerNickname: string;
  ownerPawnId: PawnId;
}): Omit<FriendSharedBook, 'updatedAt'>[] {
  const ownerNickname = sanitizeFriendNickname(params.ownerNickname);
  const ownerPawnId = sanitizeFriendPawnId(params.ownerPawnId);
  const result: Omit<FriendSharedBook, 'updatedAt'>[] = [];

  for (const book of params.books) {
    if (book.sharedWithClub !== true) continue;
    if (!isValidFriendUid(book.id)) continue;

    const totalPages = Math.max(
      1,
      Math.min(10000, Math.trunc(Number(book.totalPages) || 1))
    );
    const currentPage = Math.max(
      0,
      Math.min(totalPages, Math.trunc(Number(book.currentPage) || 0))
    );
    const progressPercent = Math.max(
      0,
      Math.min(100, Math.round((currentPage / totalPages) * 100))
    );
    const format: BookFormat = VALID_BOOK_FORMATS.has(book.format as BookFormat)
      ? (book.format as BookFormat)
      : 'book';
    const status: BookStatus = VALID_BOOK_STATUSES.has(book.status)
      ? book.status
      : 'reading';
    const rawRating = book.rating;
    const rating: BookRating | null =
      typeof rawRating === 'number' &&
      Number.isInteger(rawRating) &&
      rawRating >= 1 &&
      rawRating <= 5
        ? (rawRating as BookRating)
        : null;

    const title = (book.title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    const author = (book.author || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    const genre = (book.genre || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!title || !author || !genre) continue;

    result.push({
      id: book.id,
      sourceBookId: book.id,
      ownerUid: params.ownerUid,
      ownerNickname,
      ownerPawnId,
      title,
      author,
      genre,
      format,
      status,
      currentPage,
      totalPages,
      progressPercent,
      rating,
      coverUrl: sanitizeFriendCoverUrl(book.coverUrl),
    });
  }

  return result;
}

export interface FriendSharedBooksDiff {
  toCreate: Omit<FriendSharedBook, 'updatedAt'>[];
  toUpdate: Omit<FriendSharedBook, 'updatedAt'>[];
  toDeleteIds: string[];
}

function areFriendSharedBooksEqual(
  desired: Omit<FriendSharedBook, 'updatedAt'>,
  existing: FriendSharedBook
): boolean {
  return (
    desired.sourceBookId === existing.sourceBookId &&
    desired.ownerUid === existing.ownerUid &&
    desired.ownerNickname === existing.ownerNickname &&
    desired.ownerPawnId === existing.ownerPawnId &&
    desired.title === existing.title &&
    desired.author === existing.author &&
    desired.genre === existing.genre &&
    desired.format === existing.format &&
    desired.status === existing.status &&
    desired.currentPage === existing.currentPage &&
    desired.totalPages === existing.totalPages &&
    desired.progressPercent === existing.progressPercent &&
    desired.rating === existing.rating &&
    desired.coverUrl === existing.coverUrl
  );
}

/**
 * Computes an idempotent diff between desired friend-shared books and currently stored docs
 * so unchanged books generate ZERO Firestore writes (Spark plan friendly).
 */
export function computeFriendSharedBooksDiff(
  desired: Omit<FriendSharedBook, 'updatedAt'>[],
  existing: FriendSharedBook[]
): FriendSharedBooksDiff {
  const existingMap = new Map<string, FriendSharedBook>();
  for (const doc of existing) {
    existingMap.set(doc.id, doc);
  }

  const desiredIds = new Set<string>();
  const toCreate: Omit<FriendSharedBook, 'updatedAt'>[] = [];
  const toUpdate: Omit<FriendSharedBook, 'updatedAt'>[] = [];

  for (const item of desired) {
    desiredIds.add(item.id);
    const current = existingMap.get(item.id);
    if (!current) {
      toCreate.push(item);
    } else if (!areFriendSharedBooksEqual(item, current)) {
      toUpdate.push(item);
    }
  }

  const toDeleteIds: string[] = [];
  for (const doc of existing) {
    if (!desiredIds.has(doc.id)) {
      toDeleteIds.push(doc.id);
    }
  }

  return { toCreate, toUpdate, toDeleteIds };
}

/**
 * Resolves the relationship status between `currentUid` and `targetUid`
 * from active friendships and friend requests.
 */
export function resolveFriendRelationStatus(params: {
  currentUid: string;
  targetUid: string;
  friendships: Friendship[];
  requests: FriendRequest[];
}): FriendRelationStatus {
  const { currentUid, targetUid, friendships, requests } = params;
  if (currentUid === targetUid) return 'self';

  const pairId = getFriendPairId(currentUid, targetUid);
  if (friendships.some((item) => item.id === pairId)) {
    return 'friends';
  }

  const pendingReq = requests.find(
    (req) => req.id === pairId && req.status === 'pending'
  );
  if (pendingReq) {
    return pendingReq.senderUid === currentUid
      ? 'outgoing_pending'
      : 'incoming_pending';
  }

  return 'none';
}

/**
 * Extracts the counterpart friend info from a `Friendship` document.
 */
export function getCounterpartFromFriendship(
  friendship: Friendship,
  currentUid: string
): { friendUid: string; nickname: string; pawnId: PawnId } {
  if (friendship.uidA === currentUid) {
    return {
      friendUid: friendship.uidB,
      nickname: friendship.nicknameB,
      pawnId: friendship.pawnIdB,
    };
  }
  return {
    friendUid: friendship.uidA,
    nickname: friendship.nicknameA,
    pawnId: friendship.pawnIdA,
  };
}

/**
 * Summarizes reactions for a single friend-shared book.
 */
export function summarizeFriendBookReactions(
  reactions: FriendBookReaction[],
  currentUid: string | null
): FriendBookReactionSummary {
  let lovedCount = 0;
  let wantToReadCount = 0;
  let reactedLovedByMe = false;
  let reactedWantToReadByMe = false;

  for (const item of reactions) {
    if (item.reactionType === 'loved') {
      lovedCount += 1;
      if (currentUid && item.reactorUid === currentUid) {
        reactedLovedByMe = true;
      }
    } else if (item.reactionType === 'want_to_read') {
      wantToReadCount += 1;
      if (currentUid && item.reactorUid === currentUid) {
        reactedWantToReadByMe = true;
      }
    }
  }

  return {
    lovedCount,
    wantToReadCount,
    reactedLovedByMe,
    reactedWantToReadByMe,
  };
}

/**
 * Converts a friend's opt-in `FriendSharedProgress` into a `JourneyPlayerMarker`
 * so the friend's pawn can be rendered on the 160-tile Journey map even outside any club.
 */
export function friendProgressToJourneyMarker(
  progress: FriendSharedProgress
): JourneyPlayerMarker | null {
  if (!progress.shareBoardPosition) return null;
  const territory = getTerritoryForTile(progress.currentTile);
  return {
    id: progress.uid,
    name: progress.nickname,
    pawnId: progress.pawnId,
    tileIndex: progress.currentTile,
    isCurrentUser: false,
    lapsCompleted: progress.lapsCompleted,
    totalSteps: progress.totalSteps,
    routeVersion: progress.routeVersion,
    territoryName: territory.name,
    updatedAt: progress.updatedAt,
    hasPublishedProgress: true,
  };
}

/**
 * Strict rule-mirror validators for unit tests & defensive pre-write validation.
 */
export function isValidFriendRequestPayload(
  data: Record<string, unknown>,
  pairId: string
): boolean {
  const keys = Object.keys(data);
  if (keys.length !== 11) return false;
  const senderUid = data.senderUid;
  const recipientUid = data.recipientUid;
  if (!isValidFriendUid(senderUid) || !isValidFriendUid(recipientUid)) {
    return false;
  }
  if (senderUid === recipientUid) return false;
  if (data.id !== pairId || pairId !== getFriendPairId(senderUid, recipientUid)) {
    return false;
  }
  if (!Array.isArray(data.pairUids) || data.pairUids.length !== 2) return false;
  const [u0, u1] = data.pairUids;
  if (typeof u0 !== 'string' || typeof u1 !== 'string' || !(u0 < u1)) {
    return false;
  }
  if (!data.pairUids.includes(senderUid) || !data.pairUids.includes(recipientUid)) {
    return false;
  }
  if (!VALID_REQUEST_STATUSES.has(data.status as FriendRequestStatus)) {
    return false;
  }
  return (
    typeof data.senderNickname === 'string' &&
    data.senderNickname.length >= 1 &&
    data.senderNickname.length <= 40 &&
    VALID_PAWNS.has(data.senderPawnId as PawnId) &&
    typeof data.recipientNickname === 'string' &&
    data.recipientNickname.length >= 1 &&
    data.recipientNickname.length <= 40 &&
    VALID_PAWNS.has(data.recipientPawnId as PawnId)
  );
}

export function isValidFriendBookReactionType(
  raw: unknown
): raw is FriendBookReactionType {
  return VALID_REACTION_TYPES.has(raw as FriendBookReactionType);
}

export const SOCIAL_REACTIONS_MAX_LIMIT = 80;
export const FRIEND_SOCIAL_REACTIONS_FETCH_LIMIT = 30;

const VALID_SOCIAL_TARGET_TYPES: ReadonlySet<SocialReactionTargetType> = new Set([
  'friend_book',
  'club_book',
  'feed_activity',
]);

const VALID_SOCIAL_REACTION_TYPES: ReadonlySet<SocialReactionType> = new Set([
  'like',
  'loved',
  'want_to_read',
]);

const VALID_SOCIAL_SOURCE_CONTEXTS: ReadonlySet<SocialReactionSourceContext> =
  new Set(['friends', 'club']);

const TARGET_TYPE_SHORT_CODE: Record<SocialReactionTargetType, string> = {
  friend_book: 'fb',
  club_book: 'cb',
  feed_activity: 'fa',
};

const REACTION_TYPE_SHORT_CODE: Record<SocialReactionType, string> = {
  like: 'lk',
  loved: 'lv',
  want_to_read: 'wt',
};

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function isValidSocialTargetType(
  raw: unknown
): raw is SocialReactionTargetType {
  return VALID_SOCIAL_TARGET_TYPES.has(raw as SocialReactionTargetType);
}

export function isValidSocialReactionType(
  raw: unknown
): raw is SocialReactionType {
  return VALID_SOCIAL_REACTION_TYPES.has(raw as SocialReactionType);
}

export function isValidSocialSourceContext(
  raw: unknown
): raw is SocialReactionSourceContext {
  return VALID_SOCIAL_SOURCE_CONTEXTS.has(raw as SocialReactionSourceContext);
}

export function sanitizeSocialColorHex(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : null;
}

export function sanitizeSocialTargetId(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_:-]/g, '_')
    .slice(0, 128);
  return cleaned || 'item';
}

export function sanitizeSocialTargetTitle(raw: string, fallback = 'Atividade'): string {
  const cleaned = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}

/**
 * Deterministic, collision-safe, rules-compliant doc ID for `/users/{targetUid}/socialReactions/{id}`.
 * Strictly matches `^${reactorUid}__[a-zA-Z0-9_-]+$` and stays well under 128 chars.
 */
export function buildSocialReactionDocId(params: {
  reactorUid: string;
  targetType: SocialReactionTargetType;
  targetId: string;
  reactionType: SocialReactionType;
}): string {
  const targetId = sanitizeSocialTargetId(params.targetId);
  const hash = fnv1aHex(`${params.targetType}:${targetId}`);
  const tail = targetId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(-18);
  const tCode = TARGET_TYPE_SHORT_CODE[params.targetType] ?? 'fa';
  const rCode = REACTION_TYPE_SHORT_CODE[params.reactionType] ?? 'lk';
  const raw = `${params.reactorUid}__${tCode}_${hash}_${tail}_${rCode}`;
  return raw.slice(0, 128);
}

/**
 * Builds the strict 12-key non-timestamp payload (+ createdAt = 13 keys) for `/users/{targetUid}/socialReactions/{id}`.
 */
export function buildSocialReactionPayload(params: {
  targetUid: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  reactorColorHex?: string | null;
  targetType: SocialReactionTargetType;
  targetId: string;
  targetTitle: string;
  reactionType: SocialReactionType;
  sourceContext: SocialReactionSourceContext;
  clubId?: string | null;
}): Omit<SocialReaction, 'createdAt'> {
  const safeTargetId = sanitizeSocialTargetId(params.targetId);
  const id = buildSocialReactionDocId({
    reactorUid: params.reactorUid,
    targetType: params.targetType,
    targetId: safeTargetId,
    reactionType: params.reactionType,
  });
  const sourceContext: SocialReactionSourceContext =
    params.sourceContext === 'club' ? 'club' : 'friends';
  const clubId =
    sourceContext === 'club' && typeof params.clubId === 'string' && params.clubId.trim().length >= 8
      ? params.clubId.trim().slice(0, 64)
      : null;

  return {
    id,
    targetUid: params.targetUid,
    reactorUid: params.reactorUid,
    reactorNickname: sanitizeFriendNickname(params.reactorNickname),
    reactorPawnId: sanitizeFriendPawnId(params.reactorPawnId),
    reactorColorHex: sanitizeSocialColorHex(params.reactorColorHex),
    targetType: params.targetType,
    targetId: safeTargetId,
    targetTitle: sanitizeSocialTargetTitle(
      params.targetTitle,
      params.targetType === 'feed_activity' ? 'Atividade na trilha' : 'Livro compartilhado'
    ),
    reactionType: params.reactionType,
    sourceContext,
    clubId,
  };
}

/**
 * Rule-mirror validator for `/users/{userId}/socialReactions/{reactionId}`.
 */
export function isValidSocialReactionPayload(
  data: Record<string, unknown>,
  targetUid: string,
  reactionId: string
): boolean {
  const keys = Object.keys(data);
  if (keys.length !== 13) return false;
  if (data.id !== reactionId || data.targetUid !== targetUid) return false;
  if (!isValidFriendUid(data.reactorUid) || data.reactorUid === targetUid) {
    return false;
  }
  const reactorUid = data.reactorUid as string;
  if (!new RegExp(`^${reactorUid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}__[a-zA-Z0-9_-]+$`).test(reactionId)) {
    return false;
  }
  if (reactionId.length > 128) return false;
  if (
    typeof data.reactorNickname !== 'string' ||
    data.reactorNickname.length < 1 ||
    data.reactorNickname.length > 40
  ) {
    return false;
  }
  if (!VALID_PAWNS.has(data.reactorPawnId as PawnId)) return false;
  if (
    data.reactorColorHex !== null &&
    (typeof data.reactorColorHex !== 'string' ||
      !/^#[0-9a-fA-F]{6}$/.test(data.reactorColorHex))
  ) {
    return false;
  }
  if (!isValidSocialTargetType(data.targetType)) return false;
  if (
    typeof data.targetId !== 'string' ||
    data.targetId.length < 1 ||
    data.targetId.length > 128 ||
    !/^[a-zA-Z0-9_:-]+$/.test(data.targetId)
  ) {
    return false;
  }
  if (
    typeof data.targetTitle !== 'string' ||
    data.targetTitle.length < 1 ||
    data.targetTitle.length > 140
  ) {
    return false;
  }
  if (!isValidSocialReactionType(data.reactionType)) return false;
  if (!isValidSocialSourceContext(data.sourceContext)) return false;
  if (data.sourceContext === 'friends' && data.clubId !== null) return false;
  if (
    data.sourceContext === 'club' &&
    (typeof data.clubId !== 'string' ||
      data.clubId.length < 8 ||
      data.clubId.length > 64 ||
      !/^[a-zA-Z0-9_-]+$/.test(data.clubId))
  ) {
    return false;
  }
  return Boolean(data.createdAt);
}

/**
 * Merges persisted recipient `SocialReaction` records for books (`friend_book` / `club_book`)
 * with live active club reactions from `clubSharedBooks` (for legacy/immediate coverage),
 * keyed by the owner's local `book.id` (`sourceBookId`).
 */
export function groupReceivedBookReactionsByBookId(params: {
  socialReactions: SocialReaction[];
  clubSharedBooks?: ClubSharedBook[];
  activeClubMemberUids?: Iterable<string>;
  ownerUid?: string | null;
}): Record<string, SocialReaction[]> {
  const byBookId: Record<string, SocialReaction[]> = {};
  const seenKeys = new Set<string>();

  const pushReaction = (bookId: string, item: SocialReaction) => {
    if (!bookId) return;
    const dedupeKey = `${bookId}::${item.reactorUid}::${item.reactionType}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    const list = byBookId[bookId] ?? (byBookId[bookId] = []);
    list.push(item);
  };

  for (const r of params.socialReactions) {
    if (r.targetType !== 'friend_book' && r.targetType !== 'club_book') continue;
    pushReaction(r.targetId, r);
  }

  // Fallback merge from live clubSharedBooks stream (covers pre-existing club reactions too)
  if (params.ownerUid && params.clubSharedBooks && params.clubSharedBooks.length > 0) {
    const bookBySharedId = new Map<string, ClubSharedBook>();
    for (const doc of params.clubSharedBooks) {
      if (isClubChallengeMetaSharedBookDoc(doc)) continue;
      if (doc.ownerUid === params.ownerUid) {
        bookBySharedId.set(doc.id, doc);
      }
    }

    const clubReactions = extractClubBookReactionsFromSharedDocs({
      sharedBooks: params.clubSharedBooks,
      activeMemberUids: params.activeClubMemberUids,
    });
    for (const cr of clubReactions) {
      if (cr.targetOwnerUid !== params.ownerUid) continue;
      const targetBook = bookBySharedId.get(cr.targetBookId);
      if (!targetBook) continue;
      const reactionType: SocialReactionType =
        cr.reactionType === 'love' ? 'loved' : 'want_to_read';
      pushReaction(targetBook.sourceBookId, {
        id: buildSocialReactionDocId({
          reactorUid: cr.reactorUid,
          targetType: 'club_book',
          targetId: targetBook.sourceBookId,
          reactionType,
        }),
        targetUid: params.ownerUid,
        reactorUid: cr.reactorUid,
        reactorNickname: cr.reactorNickname,
        reactorPawnId: cr.reactorPawnId,
        reactorColorHex: null,
        targetType: 'club_book',
        targetId: targetBook.sourceBookId,
        targetTitle: targetBook.title,
        reactionType,
        sourceContext: 'club',
        clubId: cr.clubId,
        createdAt: cr.updatedAt,
      });
    }
  }

  for (const list of Object.values(byBookId)) {
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return byBookId;
}

/**
 * Computes the timestamp threshold when marking all currently loaded reactions as seen.
 * Takes the maximum of `nowMs` and every valid reaction `createdAt` so minor clock skew
 * between Firestore server timestamps and the client clock never leaves items stuck unread.
 */
export function computeMarkAllReactionsSeenMs(
  reactions: SocialReaction[],
  nowMs: number = Date.now()
): number {
  let threshold = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  for (const r of reactions) {
    const ms = Date.parse(r.createdAt);
    if (Number.isFinite(ms) && ms > threshold) {
      threshold = ms;
    }
  }
  return threshold;
}

/**
 * Filters received social reactions to only those that have NOT been marked as seen
 * (neither older/equal to `lastSeenMs` nor individually dismissed in `dismissedIds`).
 * Keeps the underlying `ownSocialReactions` collection intact for feed cards & books.
 */
export function filterUnreadSocialReactions(
  reactions: SocialReaction[],
  lastSeenMs: number,
  dismissedIds?: ReadonlySet<string> | readonly string[]
): SocialReaction[] {
  if (!reactions.length) return [];
  const dismissedSet =
    dismissedIds instanceof Set
      ? dismissedIds
      : Array.isArray(dismissedIds) && dismissedIds.length > 0
        ? new Set(dismissedIds)
        : null;
  const safeLastSeenMs =
    Number.isFinite(lastSeenMs) && lastSeenMs > 0 ? lastSeenMs : 0;

  const unread: SocialReaction[] = [];
  for (const r of reactions) {
    if (dismissedSet && dismissedSet.has(r.id)) continue;
    const ms = Date.parse(r.createdAt);
    if (Number.isFinite(ms)) {
      if (ms > safeLastSeenMs) {
        unread.push(r);
      }
    } else if (safeLastSeenMs === 0) {
      unread.push(r);
    }
  }
  return unread;
}

export function countUnreadSocialReactions(
  reactions: SocialReaction[],
  lastSeenMs: number,
  dismissedIds?: ReadonlySet<string> | readonly string[]
): number {
  return filterUnreadSocialReactions(reactions, lastSeenMs, dismissedIds).length;
}
