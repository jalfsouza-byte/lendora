import type {
  ClubBookReaction,
  ClubBookReactionSummary,
  ClubBookReactionType,
  ClubCommonBook,
  ClubCommonBookInput,
  ClubCommonBookSuggestion,
  ClubCommonBookSuggestionInput,
  ClubSharedBook,
  ClubSharedBookProjection,
  ClubSharedBookStatusFilter,
} from '@/src/types/club';
import type {
  Book,
  BookFormat,
  BookRating,
  BookStatus,
  PawnId,
} from '@/src/types/game';
import {
  MAX_BOOK_AUTHOR_LENGTH,
  MAX_BOOK_GENRE_LENGTH,
  MAX_BOOK_TITLE_LENGTH,
  validateBookCoverUrl,
} from '@/src/engine/gameEngine';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_CLUB_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const VALID_PAWN_IDS: PawnId[] = ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'];
const VALID_STATUSES: BookStatus[] = [
  'reading',
  'want_to_read',
  'completed',
  'paused',
];

export const CLUB_COMMON_BOOK_OFFICIAL_DOC_PREFIX = 'cb_official__';
export const CLUB_COMMON_BOOK_OFFICIAL_SOURCE_PREFIX = 'cb_official_';
export const CLUB_COMMON_BOOK_SUGGESTION_DOC_PREFIX = 'cb_suggest__';
export const CLUB_COMMON_BOOK_SUGGESTION_SOURCE_PREFIX = 'cb_suggest_';
export const CLUB_BOOK_REACTION_DOC_PREFIX = 'cb_react__';
export const CLUB_BOOK_REACTION_SOURCE_PREFIX = 'cb_react_';
export const CLUB_COMMON_BOOK_MAX_SUGGESTIONS_PER_MEMBER = 2;

export function isClubBookReactionDoc(
  doc: Pick<ClubSharedBook, 'id' | 'sourceBookId'>
): boolean {
  const id = typeof doc.id === 'string' ? doc.id : '';
  const sourceId = typeof doc.sourceBookId === 'string' ? doc.sourceBookId : '';
  return (
    id.startsWith(CLUB_BOOK_REACTION_DOC_PREFIX) ||
    sourceId.startsWith(CLUB_BOOK_REACTION_SOURCE_PREFIX)
  );
}

export function isClubChallengeMetaSharedBookDoc(
  doc: Pick<ClubSharedBook, 'id' | 'sourceBookId'>
): boolean {
  const id = typeof doc.id === 'string' ? doc.id : '';
  const sourceId = typeof doc.sourceBookId === 'string' ? doc.sourceBookId : '';
  return (
    id.startsWith(CLUB_COMMON_BOOK_OFFICIAL_DOC_PREFIX) ||
    id.startsWith(CLUB_COMMON_BOOK_SUGGESTION_DOC_PREFIX) ||
    id.startsWith(CLUB_BOOK_REACTION_DOC_PREFIX) ||
    sourceId.startsWith(CLUB_COMMON_BOOK_OFFICIAL_SOURCE_PREFIX) ||
    sourceId.startsWith(CLUB_COMMON_BOOK_SUGGESTION_SOURCE_PREFIX) ||
    sourceId.startsWith(CLUB_BOOK_REACTION_SOURCE_PREFIX)
  );
}

export function isOfficialClubCommonBookDoc(
  doc: Pick<ClubSharedBook, 'id' | 'sourceBookId'>
): boolean {
  return (
    doc.id.startsWith(CLUB_COMMON_BOOK_OFFICIAL_DOC_PREFIX) &&
    doc.sourceBookId.startsWith(CLUB_COMMON_BOOK_OFFICIAL_SOURCE_PREFIX)
  );
}

export function isClubCommonBookSuggestionDoc(
  doc: Pick<ClubSharedBook, 'id' | 'sourceBookId'>
): boolean {
  return (
    doc.id.startsWith(CLUB_COMMON_BOOK_SUGGESTION_DOC_PREFIX) &&
    doc.sourceBookId.startsWith(CLUB_COMMON_BOOK_SUGGESTION_SOURCE_PREFIX)
  );
}

export const CLUB_SHARED_BOOK_ALLOWED_KEYS = [
  'id',
  'sourceBookId',
  'clubId',
  'ownerUid',
  'ownerNickname',
  'ownerPawnId',
  'title',
  'author',
  'genre',
  'format',
  'status',
  'currentPage',
  'totalPages',
  'progressPercent',
  'rating',
  'coverUrl',
  'updatedAt',
] as const;

export const CLUB_SHARED_BOOK_MUTABLE_KEYS = [
  'ownerNickname',
  'ownerPawnId',
  'title',
  'author',
  'genre',
  'format',
  'status',
  'currentPage',
  'totalPages',
  'progressPercent',
  'rating',
  'coverUrl',
  'updatedAt',
] as const;

function sanitizeIdSegment(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function defaultTimestampToIso(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

/**
 * Deterministic, collision-safe Firestore document ID for `clubs/{clubId}/sharedBooks/{bookId}`.
 * Prefixing with `ownerUid` guarantees two members importing or sharing identical book IDs
 * never overwrite each other's shared book projection.
 */
export function buildSharedBookDocId(ownerUid: string, sourceBookId: string): string {
  const safeOwner = sanitizeIdSegment(ownerUid, 'user', 60);
  const safeBook = sanitizeIdSegment(sourceBookId, 'book', 64);
  return `${safeOwner}__${safeBook}`.slice(0, 128);
}

/**
 * Computes a lean, privacy-safe projection for a single opted-in book.
 * Explicitly excludes private fields (`personalReward`, `epicMissionId`,
 * `completionRewardClaimed`, `epicRewardClaimed`, `maxPageReached`, etc.).
 */
export function buildSharedBookProjection(params: {
  book: Book;
  clubId: string;
  ownerUid: string;
  ownerNickname: string;
  ownerPawnId: PawnId;
}): ClubSharedBookProjection {
  const { book, clubId, ownerUid, ownerNickname, ownerPawnId } = params;
  const sourceBookId = sanitizeIdSegment(book.id, 'book_1', 128);
  const id = buildSharedBookDocId(ownerUid, sourceBookId);
  const safePawn: PawnId = VALID_PAWN_IDS.includes(ownerPawnId)
    ? ownerPawnId
    : 'owl';
  const safeNickname = (ownerNickname.trim() || 'Leitor').slice(0, 40);
  const safeTitle = (book.title.trim() || 'Livro sem título').slice(
    0,
    MAX_BOOK_TITLE_LENGTH
  );
  const safeAuthor = (book.author.trim() || 'Autor desconhecido').slice(
    0,
    MAX_BOOK_AUTHOR_LENGTH
  );
  const safeGenre = (book.genre.trim() || 'Literatura').slice(
    0,
    MAX_BOOK_GENRE_LENGTH
  );
  const safeFormat: BookFormat =
    book.format === 'audiobook' ? 'audiobook' : 'book';
  const safeStatus: BookStatus = VALID_STATUSES.includes(book.status)
    ? book.status
    : 'reading';
  const safeTotalPages = clampInt(book.totalPages, 1, 10_000, 150);
  const safeCurrentPage =
    safeStatus === 'completed'
      ? safeTotalPages
      : clampInt(book.currentPage, 0, safeTotalPages, 0);
  const progressPercent =
    safeStatus === 'completed'
      ? 100
      : clampInt(
          Math.round((safeCurrentPage / safeTotalPages) * 100),
          0,
          100,
          0
        );
  const safeRating: BookRating | null =
    typeof book.rating === 'number' &&
    Number.isInteger(book.rating) &&
    book.rating >= 1 &&
    book.rating <= 5
      ? (book.rating as BookRating)
      : null;
  const coverCheck = validateBookCoverUrl(book.coverUrl);
  const safeCoverUrl = coverCheck.valid ? coverCheck.normalized : null;

  return {
    id,
    sourceBookId,
    clubId,
    ownerUid,
    ownerNickname: safeNickname,
    ownerPawnId: safePawn,
    title: safeTitle,
    author: safeAuthor,
    genre: safeGenre,
    format: safeFormat,
    status: safeStatus,
    currentPage: safeCurrentPage,
    totalPages: safeTotalPages,
    progressPercent,
    rating: safeRating,
    coverUrl: safeCoverUrl,
  };
}

/**
 * Builds desired projections ONLY for books where `sharedWithClub === true`.
 */
export function buildDesiredSharedBookProjections(params: {
  books: Book[];
  clubId: string;
  ownerUid: string;
  ownerNickname: string;
  ownerPawnId: PawnId;
}): ClubSharedBookProjection[] {
  const { books, clubId, ownerUid, ownerNickname, ownerPawnId } = params;
  const seen = new Set<string>();
  const projections: ClubSharedBookProjection[] = [];

  for (const book of books) {
    if (book.sharedWithClub !== true) continue;
    const projection = buildSharedBookProjection({
      book,
      clubId,
      ownerUid,
      ownerNickname,
      ownerPawnId,
    });
    if (seen.has(projection.id)) continue;
    seen.add(projection.id);
    projections.push(projection);
  }

  return projections;
}

/**
 * Stable comparison fingerprint across all mutable/immutable projection fields
 * (excluding `updatedAt`) to prevent redundant Firestore writes on Spark plan.
 */
export function getSharedBookFingerprint(
  item: Pick<
    ClubSharedBookProjection,
    | 'id'
    | 'sourceBookId'
    | 'clubId'
    | 'ownerUid'
    | 'ownerNickname'
    | 'ownerPawnId'
    | 'title'
    | 'author'
    | 'genre'
    | 'format'
    | 'status'
    | 'currentPage'
    | 'totalPages'
    | 'progressPercent'
    | 'rating'
    | 'coverUrl'
  >
): string {
  return JSON.stringify([
    item.id,
    item.sourceBookId,
    item.clubId,
    item.ownerUid,
    item.ownerNickname,
    item.ownerPawnId,
    item.title,
    item.author,
    item.genre,
    item.format,
    item.status,
    item.currentPage,
    item.totalPages,
    item.progressPercent,
    item.rating ?? null,
    item.coverUrl ?? null,
  ]);
}

export interface SharedBooksSyncDiff {
  toCreate: ClubSharedBookProjection[];
  toUpdate: ClubSharedBookProjection[];
  toDeleteIds: string[];
  hasChanges: boolean;
}

/**
 * Computes the minimal idempotent diff between desired opted-in books and
 * currently projected documents belonging to `ownerUid` in the club.
 */
export function computeSharedBooksSyncDiff(params: {
  desiredProjections: ClubSharedBookProjection[];
  existingClubBooks: ClubSharedBook[];
  ownerUid: string;
}): SharedBooksSyncDiff {
  const { desiredProjections, existingClubBooks, ownerUid } = params;
  const existingById = new Map<string, ClubSharedBook>();
  for (const doc of existingClubBooks) {
    if (isClubChallengeMetaSharedBookDoc(doc)) continue;
    if (doc.ownerUid === ownerUid) {
      existingById.set(doc.id, doc);
    }
  }

  const desiredIds = new Set<string>();
  const toCreate: ClubSharedBookProjection[] = [];
  const toUpdate: ClubSharedBookProjection[] = [];

  for (const desired of desiredProjections) {
    desiredIds.add(desired.id);
    const existing = existingById.get(desired.id);
    if (!existing) {
      toCreate.push(desired);
    } else if (
      getSharedBookFingerprint(existing) !== getSharedBookFingerprint(desired)
    ) {
      toUpdate.push(desired);
    }
  }

  const toDeleteIds: string[] = [];
  for (const existingId of existingById.keys()) {
    if (!desiredIds.has(existingId)) {
      toDeleteIds.push(existingId);
    }
  }

  return {
    toCreate,
    toUpdate,
    toDeleteIds,
    hasChanges:
      toCreate.length > 0 || toUpdate.length > 0 || toDeleteIds.length > 0,
  };
}

export function parseClubSharedBookDoc(
  docId: string,
  clubId: string,
  data: Record<string, unknown>,
  timestampToIso: (value: unknown) => string = defaultTimestampToIso
): ClubSharedBook {
  const totalPages = clampInt(data.totalPages, 1, 10_000, 150);
  const status: BookStatus = VALID_STATUSES.includes(data.status as BookStatus)
    ? (data.status as BookStatus)
    : 'reading';
  const currentPage = clampInt(data.currentPage, 0, totalPages, 0);
  const progressPercent = clampInt(
    data.progressPercent,
    0,
    100,
    status === 'completed'
      ? 100
      : Math.round((currentPage / totalPages) * 100)
  );
  const rawRating = data.rating;
  const rating: BookRating | null =
    typeof rawRating === 'number' &&
    Number.isInteger(rawRating) &&
    rawRating >= 1 &&
    rawRating <= 5
      ? (rawRating as BookRating)
      : null;
  const coverCheck = validateBookCoverUrl(
    typeof data.coverUrl === 'string' ? data.coverUrl : null
  );
  const pawn: PawnId = VALID_PAWN_IDS.includes(data.ownerPawnId as PawnId)
    ? (data.ownerPawnId as PawnId)
    : 'owl';

  return {
    id: typeof data.id === 'string' && data.id ? data.id : docId,
    sourceBookId:
      typeof data.sourceBookId === 'string' && data.sourceBookId
        ? data.sourceBookId
        : docId,
    clubId: typeof data.clubId === 'string' && data.clubId ? data.clubId : clubId,
    ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
    ownerNickname:
      typeof data.ownerNickname === 'string' && data.ownerNickname.trim()
        ? data.ownerNickname.trim().slice(0, 40)
        : 'Leitor',
    ownerPawnId: pawn,
    title:
      typeof data.title === 'string' && data.title.trim()
        ? data.title.trim().slice(0, MAX_BOOK_TITLE_LENGTH)
        : 'Livro sem título',
    author:
      typeof data.author === 'string' && data.author.trim()
        ? data.author.trim().slice(0, MAX_BOOK_AUTHOR_LENGTH)
        : 'Autor desconhecido',
    genre:
      typeof data.genre === 'string' && data.genre.trim()
        ? data.genre.trim().slice(0, MAX_BOOK_GENRE_LENGTH)
        : 'Literatura',
    format: data.format === 'audiobook' ? 'audiobook' : 'book',
    status,
    currentPage,
    totalPages,
    progressPercent,
    rating,
    coverUrl: coverCheck.valid ? coverCheck.normalized : null,
    updatedAt: timestampToIso(data.updatedAt),
  };
}

/**
 * Filters club shared books strictly to active club members (defense-in-depth),
 * applies owner, status, genre, and text search filters, and sorts newest first.
 */
export function filterAndSortClubSharedBooks(
  books: ClubSharedBook[],
  options: {
    activeMemberUids?: Iterable<string>;
    ownerUidFilter?: string;
    statusFilter?: ClubSharedBookStatusFilter;
    genreFilter?: string;
    searchQuery?: string;
  } = {}
): ClubSharedBook[] {
  const {
    activeMemberUids,
    ownerUidFilter = 'all',
    statusFilter = 'all',
    genreFilter = 'all',
    searchQuery = '',
  } = options;

  const activeSet = activeMemberUids ? new Set(activeMemberUids) : null;
  const normalizedQuery = searchQuery
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  return books
    .filter((book) => {
      if (isClubChallengeMetaSharedBookDoc(book)) {
        return false;
      }
      if (activeSet && !activeSet.has(book.ownerUid)) {
        return false;
      }
      if (ownerUidFilter !== 'all' && book.ownerUid !== ownerUidFilter) {
        return false;
      }
      if (statusFilter !== 'all' && book.status !== statusFilter) {
        return false;
      }
      if (
        genreFilter !== 'all' &&
        book.genre.toLowerCase() !== genreFilter.toLowerCase()
      ) {
        return false;
      }
      if (normalizedQuery) {
        const haystack = `${book.title} ${book.author} ${book.genre} ${book.ownerNickname}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const timeCmp = b.updatedAt.localeCompare(a.updatedAt);
      if (timeCmp !== 0) return timeCmp;
      return a.title.localeCompare(b.title, 'pt-BR');
    });
}

/**
 * Pure TypeScript mirror of `isValidClubSharedBookDoc` from `firestore.rules`
 * for unit testing schema invariants alongside the emulator suite.
 */
export function isValidClubSharedBookPayload(
  data: Record<string, unknown>,
  clubId: string,
  bookId: string
): boolean {
  if (!VALID_CLUB_ID_REGEX.test(clubId) || !VALID_ID_REGEX.test(bookId)) {
    return false;
  }
  const keys = Object.keys(data);
  if (keys.length !== CLUB_SHARED_BOOK_ALLOWED_KEYS.length) return false;
  for (const requiredKey of CLUB_SHARED_BOOK_ALLOWED_KEYS) {
    if (!(requiredKey in data)) return false;
  }
  if (data.id !== bookId) return false;
  if (typeof data.sourceBookId !== 'string' || !VALID_ID_REGEX.test(data.sourceBookId)) {
    return false;
  }
  if (data.clubId !== clubId) return false;
  if (typeof data.ownerUid !== 'string' || !VALID_ID_REGEX.test(data.ownerUid)) {
    return false;
  }
  if (
    typeof data.ownerNickname !== 'string' ||
    data.ownerNickname.length < 1 ||
    data.ownerNickname.length > 40
  ) {
    return false;
  }
  if (!VALID_PAWN_IDS.includes(data.ownerPawnId as PawnId)) return false;
  if (
    typeof data.title !== 'string' ||
    data.title.length < 1 ||
    data.title.length > 140
  ) {
    return false;
  }
  if (
    typeof data.author !== 'string' ||
    data.author.length < 1 ||
    data.author.length > 100
  ) {
    return false;
  }
  if (
    typeof data.genre !== 'string' ||
    data.genre.length < 1 ||
    data.genre.length > 60
  ) {
    return false;
  }
  if (data.format !== 'book' && data.format !== 'audiobook') return false;
  if (!VALID_STATUSES.includes(data.status as BookStatus)) return false;
  if (
    typeof data.totalPages !== 'number' ||
    !Number.isInteger(data.totalPages) ||
    data.totalPages < 1 ||
    data.totalPages > 10_000
  ) {
    return false;
  }
  if (
    typeof data.currentPage !== 'number' ||
    !Number.isInteger(data.currentPage) ||
    data.currentPage < 0 ||
    data.currentPage > data.totalPages
  ) {
    return false;
  }
  if (
    typeof data.progressPercent !== 'number' ||
    !Number.isInteger(data.progressPercent) ||
    data.progressPercent < 0 ||
    data.progressPercent > 100
  ) {
    return false;
  }
  if (
    data.rating !== null &&
    (typeof data.rating !== 'number' ||
      !Number.isInteger(data.rating) ||
      data.rating < 1 ||
      data.rating > 5)
  ) {
    return false;
  }
  if (
    data.coverUrl !== null &&
    (typeof data.coverUrl !== 'string' ||
      data.coverUrl.length < 8 ||
      data.coverUrl.length > 500 ||
      !data.coverUrl.startsWith('https://'))
  ) {
    return false;
  }
  if (!data.updatedAt) return false;
  return true;
}

export function buildOfficialCommonBookDocId(founderUid: string): string {
  const safeFounder = sanitizeIdSegment(founderUid, 'founder', 80);
  return `${CLUB_COMMON_BOOK_OFFICIAL_DOC_PREFIX}${safeFounder}`.slice(0, 128);
}

export function generateClubCommonBookCycleId(nowMs: number = Date.now()): string {
  const datePart = new Date(nowMs)
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '');
  const randPart = Math.random().toString(36).slice(2, 8) || 'cycle1';
  return `${datePart}_${randPart}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
}

export function buildOfficialCommonBookProjection(params: {
  clubId: string;
  founderUid: string;
  founderNickname: string;
  founderPawnId: PawnId;
  cycleId: string;
  input: ClubCommonBookInput;
}): ClubSharedBookProjection {
  const safeCycle = sanitizeIdSegment(params.cycleId, 'cycle1', 44);
  const docId = buildOfficialCommonBookDocId(params.founderUid);
  const sourceBookId = `${CLUB_COMMON_BOOK_OFFICIAL_SOURCE_PREFIX}${safeCycle}`.slice(
    0,
    128
  );
  const safePawn: PawnId = VALID_PAWN_IDS.includes(params.founderPawnId)
    ? params.founderPawnId
    : 'owl';
  const safeNickname = (params.founderNickname.trim() || 'Fundador').slice(0, 40);
  const safeTitle = (params.input.title.trim() || 'Livro em Comum').slice(
    0,
    MAX_BOOK_TITLE_LENGTH
  );
  const safeAuthor = (params.input.author.trim() || 'Autor desconhecido').slice(
    0,
    MAX_BOOK_AUTHOR_LENGTH
  );
  const safeGenre = (
    params.input.genre?.trim() || 'Livro em Comum'
  ).slice(0, MAX_BOOK_GENRE_LENGTH);
  const safeFormat: BookFormat =
    params.input.format === 'audiobook' ? 'audiobook' : 'book';
  const safeTargetPages = clampInt(params.input.targetPages, 1, 10_000, 250);
  const coverCheck = validateBookCoverUrl(params.input.coverUrl ?? null);
  const safeCoverUrl = coverCheck.valid ? coverCheck.normalized : null;

  return {
    id: docId,
    sourceBookId,
    clubId: params.clubId,
    ownerUid: params.founderUid,
    ownerNickname: safeNickname,
    ownerPawnId: safePawn,
    title: safeTitle,
    author: safeAuthor,
    genre: safeGenre,
    format: safeFormat,
    status: 'reading',
    currentPage: 0,
    totalPages: safeTargetPages,
    progressPercent: 0,
    rating: null,
    coverUrl: safeCoverUrl,
  };
}

export function buildCommonBookSuggestionProjection(params: {
  clubId: string;
  memberUid: string;
  memberNickname: string;
  memberPawnId: PawnId;
  suggestionId: string;
  input: ClubCommonBookSuggestionInput;
}): ClubSharedBookProjection {
  const safeMember = sanitizeIdSegment(params.memberUid, 'member', 56);
  const safeSuggestion = sanitizeIdSegment(params.suggestionId, 'sug1', 32);
  const docId =
    `${CLUB_COMMON_BOOK_SUGGESTION_DOC_PREFIX}${safeMember}__${safeSuggestion}`.slice(
      0,
      128
    );
  const sourceBookId =
    `${CLUB_COMMON_BOOK_SUGGESTION_SOURCE_PREFIX}${safeSuggestion}`.slice(
      0,
      128
    );
  const safePawn: PawnId = VALID_PAWN_IDS.includes(params.memberPawnId)
    ? params.memberPawnId
    : 'owl';
  const safeNickname = (params.memberNickname.trim() || 'Leitor').slice(0, 40);
  const safeTitle = (params.input.title.trim() || 'Sugestão de Livro').slice(
    0,
    MAX_BOOK_TITLE_LENGTH
  );
  const safeAuthor = (params.input.author.trim() || 'Autor desconhecido').slice(
    0,
    MAX_BOOK_AUTHOR_LENGTH
  );
  const safeTargetPages = clampInt(params.input.targetPages ?? 250, 1, 10_000, 250);
  const coverCheck = validateBookCoverUrl(params.input.coverUrl ?? null);
  const safeCoverUrl = coverCheck.valid ? coverCheck.normalized : null;

  return {
    id: docId,
    sourceBookId,
    clubId: params.clubId,
    ownerUid: params.memberUid,
    ownerNickname: safeNickname,
    ownerPawnId: safePawn,
    title: safeTitle,
    author: safeAuthor,
    genre: 'Sugestão',
    format: 'book',
    status: 'want_to_read',
    currentPage: 0,
    totalPages: safeTargetPages,
    progressPercent: 0,
    rating: null,
    coverUrl: safeCoverUrl,
  };
}

/**
 * Extracts the single official active "Livro em Comum" strictly authored by `founderUid`.
 * Non-founder spoofs are ignored even if present in the collection.
 */
export function extractClubCommonBookFromSharedDocs(params: {
  sharedBooks: ClubSharedBook[];
  founderUid: string;
}): ClubCommonBook | null {
  const { sharedBooks, founderUid } = params;
  if (!founderUid) return null;

  const candidates = sharedBooks
    .filter(
      (doc) =>
        isOfficialClubCommonBookDoc(doc) && doc.ownerUid === founderUid
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const official = candidates[0];
  if (!official) return null;

  const cycleId = official.sourceBookId.slice(
    CLUB_COMMON_BOOK_OFFICIAL_SOURCE_PREFIX.length
  );
  if (!cycleId) return null;

  return {
    docId: official.id,
    cycleId,
    clubId: official.clubId,
    title: official.title,
    author: official.author,
    genre: official.genre,
    format: official.format,
    targetPages: official.totalPages,
    coverUrl: official.coverUrl,
    setByUid: official.ownerUid,
    setByNickname: official.ownerNickname,
    setByPawnId: official.ownerPawnId,
    updatedAt: official.updatedAt,
  };
}

/**
 * Extracts member suggestions from the club's sharedBooks stream,
 * strictly filtered to active club members and newest first.
 */
export function extractClubCommonBookSuggestionsFromSharedDocs(params: {
  sharedBooks: ClubSharedBook[];
  activeMemberUids?: Iterable<string>;
}): ClubCommonBookSuggestion[] {
  const activeSet = params.activeMemberUids
    ? new Set(params.activeMemberUids)
    : null;

  return params.sharedBooks
    .filter((doc) => {
      if (!isClubCommonBookSuggestionDoc(doc)) return false;
      if (activeSet && !activeSet.has(doc.ownerUid)) return false;
      return true;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((doc) => ({
      docId: doc.id,
      suggestionId: doc.sourceBookId.slice(
        CLUB_COMMON_BOOK_SUGGESTION_SOURCE_PREFIX.length
      ),
      clubId: doc.clubId,
      title: doc.title,
      author: doc.author,
      targetPages: doc.totalPages,
      coverUrl: doc.coverUrl,
      suggestedByUid: doc.ownerUid,
      suggestedByNickname: doc.ownerNickname,
      suggestedByPawnId: doc.ownerPawnId,
      updatedAt: doc.updatedAt,
    }));
}

// ============================================================================
// Lightweight Shared-Book Reactions ("Amei" / "Quero!") & Per-Member Shelf
// Stored as namespaced docs (`cb_react__*`) in `clubs/{clubId}/sharedBooks`
// using the exact 17-key `isValidClubSharedBookDoc` blueprint (zero rules
// changes, zero extra listeners, 1 write per idempotent toggle).
// ============================================================================

function hashStringFnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function isValidClubBookReactionType(
  value: unknown
): value is ClubBookReactionType {
  return value === 'love' || value === 'want';
}

export function buildClubBookReactionDocId(params: {
  reactorUid: string;
  targetBookId: string;
  reactionType: ClubBookReactionType;
}): string {
  const safeReactor = params.reactorUid
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 36);
  const targetHash = hashStringFnv1a(params.targetBookId);
  const targetTail = params.targetBookId
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(-24);
  const rawId = `${CLUB_BOOK_REACTION_DOC_PREFIX}${safeReactor}__${params.reactionType}__${targetHash}_${targetTail}`;
  return rawId.slice(0, 128);
}

export function buildClubBookReactionProjection(params: {
  clubId: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  targetBookId: string;
  targetOwnerUid: string;
  reactionType: ClubBookReactionType;
}): ClubSharedBookProjection {
  const docId = buildClubBookReactionDocId({
    reactorUid: params.reactorUid,
    targetBookId: params.targetBookId,
    reactionType: params.reactionType,
  });
  const safeNickname =
    String(params.reactorNickname ?? '').trim().slice(0, 40) || 'Leitor';
  const safePawnId: PawnId = VALID_PAWN_IDS.includes(params.reactorPawnId)
    ? params.reactorPawnId
    : 'owl';

  return {
    id: docId,
    sourceBookId: `${CLUB_BOOK_REACTION_SOURCE_PREFIX}${params.reactionType}`,
    clubId: params.clubId,
    ownerUid: params.reactorUid,
    ownerNickname: safeNickname,
    ownerPawnId: safePawnId,
    title: params.targetBookId.trim().slice(0, MAX_BOOK_TITLE_LENGTH) || 'book',
    author:
      params.targetOwnerUid.trim().slice(0, MAX_BOOK_AUTHOR_LENGTH) || 'member',
    genre: params.reactionType,
    format: 'book',
    status: 'want_to_read',
    currentPage: 0,
    totalPages: 1,
    progressPercent: 0,
    rating: null,
    coverUrl: null,
  };
}

/**
 * Extracts lightweight book reactions from the already-subscribed club
 * sharedBooks stream. Ignores inactive members, self-reactions, and reactions
 * pointing to removed/non-existent books.
 */
export function extractClubBookReactionsFromSharedDocs(params: {
  sharedBooks: ClubSharedBook[];
  activeMemberUids?: Iterable<string>;
}): ClubBookReaction[] {
  const activeSet = params.activeMemberUids
    ? new Set(params.activeMemberUids)
    : null;

  const validBookOwnerById = new Map<string, string>();
  for (const doc of params.sharedBooks) {
    if (isClubChallengeMetaSharedBookDoc(doc)) continue;
    if (activeSet && !activeSet.has(doc.ownerUid)) continue;
    validBookOwnerById.set(doc.id, doc.ownerUid);
  }

  const seenKeys = new Set<string>();
  const reactions: ClubBookReaction[] = [];

  for (const doc of params.sharedBooks) {
    if (!isClubBookReactionDoc(doc)) continue;
    if (activeSet && !activeSet.has(doc.ownerUid)) continue;

    const rawType = doc.sourceBookId.startsWith(CLUB_BOOK_REACTION_SOURCE_PREFIX)
      ? doc.sourceBookId.slice(CLUB_BOOK_REACTION_SOURCE_PREFIX.length)
      : doc.genre;
    if (!isValidClubBookReactionType(rawType)) continue;

    const targetBookId = doc.title.trim();
    const targetOwnerUid = validBookOwnerById.get(targetBookId);
    if (!targetOwnerUid) continue;
    // Never count self-reactions on one's own book
    if (doc.ownerUid === targetOwnerUid) continue;

    const dedupeKey = `${doc.ownerUid}:${targetBookId}:${rawType}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    reactions.push({
      docId: doc.id,
      clubId: doc.clubId,
      targetBookId,
      targetOwnerUid,
      reactorUid: doc.ownerUid,
      reactorNickname: doc.ownerNickname,
      reactorPawnId: doc.ownerPawnId,
      reactionType: rawType,
      updatedAt: doc.updatedAt,
    });
  }

  return reactions;
}

/**
 * Summarizes reactions per shared book ID for O(1) lookup in book cards and
 * member shelf modals.
 */
export function summarizeClubBookReactionsByBookId(params: {
  sharedBooks: ClubSharedBook[];
  activeMemberUids?: Iterable<string>;
  currentUserUid?: string | null;
}): Record<string, ClubBookReactionSummary> {
  const reactions = extractClubBookReactionsFromSharedDocs({
    sharedBooks: params.sharedBooks,
    activeMemberUids: params.activeMemberUids,
  });

  const summaryByBookId: Record<string, ClubBookReactionSummary> = {};

  for (const r of reactions) {
    const entry =
      summaryByBookId[r.targetBookId] ??
      (summaryByBookId[r.targetBookId] = {
        loveCount: 0,
        wantCount: 0,
        totalCount: 0,
        currentUserLoved: false,
        currentUserWanted: false,
        loveReactors: [],
        wantReactors: [],
      });

    if (r.reactionType === 'love') {
      entry.loveCount += 1;
      entry.loveReactors.push({
        uid: r.reactorUid,
        nickname: r.reactorNickname,
        pawnId: r.reactorPawnId,
      });
      if (params.currentUserUid && r.reactorUid === params.currentUserUid) {
        entry.currentUserLoved = true;
      }
    } else if (r.reactionType === 'want') {
      entry.wantCount += 1;
      entry.wantReactors.push({
        uid: r.reactorUid,
        nickname: r.reactorNickname,
        pawnId: r.reactorPawnId,
      });
      if (params.currentUserUid && r.reactorUid === params.currentUserUid) {
        entry.currentUserWanted = true;
      }
    }
    entry.totalCount = entry.loveCount + entry.wantCount;
  }

  return summaryByBookId;
}

/**
 * Returns only real opt-in shared books belonging to a specific club member,
 * excluding challenge/reaction metadata docs.
 */
export function getMemberSharedBooks(
  sharedBooks: ClubSharedBook[],
  memberUid: string
): ClubSharedBook[] {
  if (!memberUid) return [];
  const statusOrder: Record<BookStatus, number> = {
    reading: 0,
    want_to_read: 1,
    paused: 2,
    completed: 3,
  };
  return sharedBooks
    .filter(
      (book) =>
        !isClubChallengeMetaSharedBookDoc(book) && book.ownerUid === memberUid
    )
    .sort((a, b) => {
      const sDiff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
      if (sDiff !== 0) return sDiff;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

