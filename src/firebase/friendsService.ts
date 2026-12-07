import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { BoardRouteVersion, Book, PawnId } from '@/src/types/game';
import type {
  FriendBookReaction,
  FriendBookReactionType,
  FriendCodeLookup,
  FriendRequest,
  FriendRequestStatus,
  FriendSharedBook,
  FriendSharedProgress,
  Friendship,
  ReaderDirectoryEntry,
  SocialReaction,
} from '@/src/types/friends';
import {
  auth,
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  buildDesiredFriendSharedBooks,
  buildFriendBookReactionDocId,
  buildFriendCodeLookupPayload,
  buildFriendSharedProgressPayload,
  buildReaderDirectoryPayload,
  buildSocialReactionDocId,
  buildSocialReactionPayload,
  computeFriendSharedBooksDiff,
  FRIEND_SEARCH_MAX_RESULTS,
  FRIEND_SEARCH_MIN_CHARS,
  FRIEND_SOCIAL_REACTIONS_FETCH_LIMIT,
  generateDeterministicFriendCode,
  getCanonicalPairUids,
  getFriendPairId,
  isValidFriendBookReactionType,
  isValidFriendCode,
  isValidFriendUid,
  isValidSocialReactionType,
  isValidSocialSourceContext,
  isValidSocialTargetType,
  normalizeFriendCode,
  normalizeNicknameForSearch,
  sanitizeFriendCoverUrl,
  sanitizeFriendNickname,
  sanitizeFriendPawnId,
  sanitizeSocialColorHex,
  sanitizeSocialTargetId,
  sanitizeSocialTargetTitle,
  SOCIAL_REACTIONS_MAX_LIMIT,
} from './friendsHelpers';

export * from './friendsHelpers';

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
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

function isVerifiedSignedInAs(uid: string): boolean {
  return (
    Boolean(auth.currentUser) &&
    auth.currentUser?.uid === uid &&
    auth.currentUser?.emailVerified === true
  );
}

function parseReaderDirectoryDoc(
  uid: string,
  data: Record<string, unknown>
): ReaderDirectoryEntry {
  return {
    uid,
    nickname: sanitizeFriendNickname(data.nickname),
    searchKey: typeof data.searchKey === 'string' ? data.searchKey : 'hidden',
    pawnId: sanitizeFriendPawnId(data.pawnId),
    friendCode: normalizeFriendCode(
      data.friendCode ?? generateDeterministicFriendCode(uid)
    ),
    discoverable: Boolean(data.discoverable),
    shareBoardPosition:
      data.shareBoardPosition === undefined
        ? true
        : Boolean(data.shareBoardPosition),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function parseFriendRequestDoc(
  id: string,
  data: Record<string, unknown>
): FriendRequest | null {
  const senderUid = typeof data.senderUid === 'string' ? data.senderUid : '';
  const recipientUid =
    typeof data.recipientUid === 'string' ? data.recipientUid : '';
  if (!isValidFriendUid(senderUid) || !isValidFriendUid(recipientUid)) {
    return null;
  }
  const status = data.status as FriendRequestStatus;
  if (
    status !== 'pending' &&
    status !== 'accepted' &&
    status !== 'rejected' &&
    status !== 'cancelled'
  ) {
    return null;
  }
  const pairUids = getCanonicalPairUids(senderUid, recipientUid);
  return {
    id,
    pairUids,
    senderUid,
    recipientUid,
    senderNickname: sanitizeFriendNickname(data.senderNickname),
    senderPawnId: sanitizeFriendPawnId(data.senderPawnId),
    recipientNickname: sanitizeFriendNickname(data.recipientNickname),
    recipientPawnId: sanitizeFriendPawnId(data.recipientPawnId),
    status,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function parseFriendshipDoc(
  id: string,
  data: Record<string, unknown>
): Friendship | null {
  const uidA = typeof data.uidA === 'string' ? data.uidA : '';
  const uidB = typeof data.uidB === 'string' ? data.uidB : '';
  if (!isValidFriendUid(uidA) || !isValidFriendUid(uidB) || !(uidA < uidB)) {
    return null;
  }
  return {
    id,
    pairUids: [uidA, uidB],
    uidA,
    uidB,
    nicknameA: sanitizeFriendNickname(data.nicknameA),
    pawnIdA: sanitizeFriendPawnId(data.pawnIdA),
    nicknameB: sanitizeFriendNickname(data.nicknameB),
    pawnIdB: sanitizeFriendPawnId(data.pawnIdB),
    createdAt: timestampToIso(data.createdAt),
  };
}

function parseFriendSharedProgressDoc(
  uid: string,
  data: Record<string, unknown>
): FriendSharedProgress {
  const routeVersion: BoardRouteVersion =
    data.routeVersion === 'classic_40' ? 'classic_40' : 'expedition_160';
  const maxTile = routeVersion === 'classic_40' ? 40 : 160;
  return {
    uid,
    nickname: sanitizeFriendNickname(data.nickname),
    pawnId: sanitizeFriendPawnId(data.pawnId),
    shareBoardPosition: Boolean(data.shareBoardPosition),
    routeVersion,
    currentTile: Math.max(
      1,
      Math.min(maxTile, Math.trunc(Number(data.currentTile) || 1))
    ),
    lapsCompleted: Math.max(0, Math.trunc(Number(data.lapsCompleted) || 0)),
    totalSteps: Math.max(0, Math.trunc(Number(data.totalSteps) || 0)),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function parseFriendSharedBookDoc(
  id: string,
  ownerUid: string,
  data: Record<string, unknown>
): FriendSharedBook {
  const totalPages = Math.max(1, Math.trunc(Number(data.totalPages) || 1));
  const currentPage = Math.max(
    0,
    Math.min(totalPages, Math.trunc(Number(data.currentPage) || 0))
  );
  const progressPercent = Math.max(
    0,
    Math.min(
      100,
      Math.trunc(
        Number(data.progressPercent) ||
          Math.round((currentPage / totalPages) * 100)
      )
    )
  );
  const rawRating = data.rating;
  const rating =
    typeof rawRating === 'number' &&
    Number.isInteger(rawRating) &&
    rawRating >= 1 &&
    rawRating <= 5
      ? (rawRating as 1 | 2 | 3 | 4 | 5)
      : null;

  return {
    id,
    sourceBookId:
      typeof data.sourceBookId === 'string' && data.sourceBookId
        ? data.sourceBookId
        : id,
    ownerUid,
    ownerNickname: sanitizeFriendNickname(data.ownerNickname),
    ownerPawnId: sanitizeFriendPawnId(data.ownerPawnId),
    title: typeof data.title === 'string' ? data.title : 'Livro sem título',
    author: typeof data.author === 'string' ? data.author : 'Autor desconhecido',
    genre: typeof data.genre === 'string' ? data.genre : 'Geral',
    format: data.format === 'audiobook' ? 'audiobook' : 'book',
    status:
      data.status === 'want_to_read' ||
      data.status === 'completed' ||
      data.status === 'paused'
        ? data.status
        : 'reading',
    currentPage,
    totalPages,
    progressPercent,
    rating,
    coverUrl: sanitizeFriendCoverUrl(data.coverUrl),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function parseFriendBookReactionDoc(
  id: string,
  bookOwnerUid: string,
  bookId: string,
  data: Record<string, unknown>
): FriendBookReaction | null {
  const reactorUid =
    typeof data.reactorUid === 'string' ? data.reactorUid : '';
  if (!isValidFriendUid(reactorUid)) return null;
  if (!isValidFriendBookReactionType(data.reactionType)) return null;
  return {
    id,
    bookId,
    bookOwnerUid,
    reactorUid,
    reactorNickname: sanitizeFriendNickname(data.reactorNickname),
    reactorPawnId: sanitizeFriendPawnId(data.reactorPawnId),
    reactionType: data.reactionType,
    createdAt: timestampToIso(data.createdAt),
  };
}

/**
 * Reads the authenticated user's own `/readerDirectory/{uid}` record (1 getDoc).
 */
export async function fetchOwnReaderDirectory(
  uid: string
): Promise<ReaderDirectoryEntry | null> {
  if (!isVerifiedSignedInAs(uid)) return null;
  const path = `readerDirectory/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'readerDirectory', uid));
    if (!snap.exists()) return null;
    return parseReaderDirectoryDoc(uid, snap.data() as Record<string, unknown>);
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Ensures `/readerDirectory/{uid}` and `/friendCodes/{code}` are created/synced
 * with zero PII and minimal writes (skips writing when unchanged).
 */
export async function syncOwnReaderDirectory(params: {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  discoverable: boolean;
  shareBoardPosition: boolean;
  existingEntry?: ReaderDirectoryEntry | null;
}): Promise<ReaderDirectoryEntry | null> {
  if (!isVerifiedSignedInAs(params.uid)) return null;

  const friendCode =
    params.existingEntry?.friendCode &&
    isValidFriendCode(params.existingEntry.friendCode)
      ? params.existingEntry.friendCode
      : generateDeterministicFriendCode(params.uid);

  const desiredDir = buildReaderDirectoryPayload({
    uid: params.uid,
    nickname: params.nickname,
    pawnId: params.pawnId,
    friendCode,
    discoverable: params.discoverable,
    shareBoardPosition: params.shareBoardPosition,
  });

  const unchanged =
    params.existingEntry &&
    params.existingEntry.nickname === desiredDir.nickname &&
    params.existingEntry.searchKey === desiredDir.searchKey &&
    params.existingEntry.pawnId === desiredDir.pawnId &&
    params.existingEntry.friendCode === desiredDir.friendCode &&
    params.existingEntry.discoverable === desiredDir.discoverable &&
    params.existingEntry.shareBoardPosition === desiredDir.shareBoardPosition;

  if (unchanged && params.existingEntry) {
    return params.existingEntry;
  }

  const dirPath = `readerDirectory/${params.uid}`;
  try {
    const dirRef = doc(db, 'readerDirectory', params.uid);
    const codeRef = doc(db, 'friendCodes', desiredDir.friendCode);
    const desiredCode = buildFriendCodeLookupPayload({
      code: desiredDir.friendCode,
      uid: params.uid,
      nickname: desiredDir.nickname,
      pawnId: desiredDir.pawnId,
    });

    const batch = writeBatch(db);
    batch.set(dirRef, {
      ...desiredDir,
      updatedAt: serverTimestamp(),
    });
    batch.set(codeRef, {
      ...desiredCode,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      ...desiredDir,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') return null;
    handleFirestoreError(error, OperationType.WRITE, dirPath);
  }
}

/**
 * Spark-plan-economical search by nickname prefix (`searchKey` single-field index).
 * - Requires at least 2 normalized characters.
 * - Executes ONLY when invoked explicitly by the user (never on page mount).
 * - Hard-capped at `limit(8)` and excludes non-discoverable accounts & self.
 * - Never reads or returns emails or private `saveData`.
 */
export async function searchReadersByNickname(params: {
  queryText: string;
  currentUid: string;
}): Promise<Pick<ReaderDirectoryEntry, 'uid' | 'nickname' | 'pawnId'>[]> {
  if (!isVerifiedSignedInAs(params.currentUid)) return [];
  const normalized = normalizeNicknameForSearch(params.queryText);
  if (normalized.length < FRIEND_SEARCH_MIN_CHARS) {
    return [];
  }

  const startKey = `pub:${normalized}`;
  const endKey = `pub:${normalized}\uf8ff`;
  const q = query(
    collection(db, 'readerDirectory'),
    where('searchKey', '>=', startKey),
    where('searchKey', '<=', endKey),
    limit(FRIEND_SEARCH_MAX_RESULTS)
  );

  try {
    const snap = await getDocs(q);
    const results: Pick<ReaderDirectoryEntry, 'uid' | 'nickname' | 'pawnId'>[] = [];
    snap.forEach((docSnap) => {
      if (docSnap.id === params.currentUid) return;
      const data = docSnap.data() as Record<string, unknown>;
      if (data.discoverable !== true) return;
      results.push({
        uid: docSnap.id,
        nickname: sanitizeFriendNickname(data.nickname),
        pawnId: sanitizeFriendPawnId(data.pawnId),
      });
    });
    return results;
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') return [];
    handleFirestoreError(error, OperationType.LIST, 'readerDirectory');
  }
}

/**
 * Direct single-document lookup by Friend Code (1 `getDoc` read, list denied in rules).
 */
export async function lookupReaderByFriendCode(
  rawCode: string
): Promise<FriendCodeLookup | null> {
  if (!auth.currentUser || auth.currentUser.emailVerified !== true) return null;
  const code = normalizeFriendCode(rawCode);
  if (!isValidFriendCode(code)) return null;

  const path = `friendCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'friendCodes', code));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const uid = typeof data.uid === 'string' ? data.uid : '';
    if (!isValidFriendUid(uid)) return null;
    return {
      code,
      uid,
      nickname: sanitizeFriendNickname(data.nickname),
      pawnId: sanitizeFriendPawnId(data.pawnId),
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    const codeErr = extractFirebaseErrorCode(error);
    if (codeErr === 'permission-denied') return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Sends a friend request to `targetUid`.
 * Handles both initial creation and clean re-sending after rejection/cancellation/unfriending.
 */
export async function sendFriendRequest(params: {
  senderUid: string;
  senderNickname: string;
  senderPawnId: PawnId;
  recipientUid: string;
  recipientNickname: string;
  recipientPawnId: PawnId;
}): Promise<
  | { status: 'sent' }
  | { status: 'already_friends' }
  | { status: 'already_pending' }
  | { status: 'self_blocked' }
  | { status: 'unauthenticated' }
> {
  if (!isVerifiedSignedInAs(params.senderUid)) {
    return { status: 'unauthenticated' };
  }
  if (params.senderUid === params.recipientUid) {
    return { status: 'self_blocked' };
  }

  const pairId = getFriendPairId(params.senderUid, params.recipientUid);
  const pairUids = getCanonicalPairUids(params.senderUid, params.recipientUid);
  const reqRef = doc(db, 'friendRequests', pairId);
  const friendshipRef = doc(db, 'friendships', pairId);

  try {
    const [friendshipSnap, existingReqSnap] = await Promise.all([
      getDoc(friendshipRef),
      getDoc(reqRef),
    ]);

    if (friendshipSnap.exists()) {
      return { status: 'already_friends' };
    }

    const senderNickname = sanitizeFriendNickname(params.senderNickname);
    const senderPawnId = sanitizeFriendPawnId(params.senderPawnId);
    const recipientNickname = sanitizeFriendNickname(params.recipientNickname);
    const recipientPawnId = sanitizeFriendPawnId(params.recipientPawnId);

    if (existingReqSnap.exists()) {
      const existingData = existingReqSnap.data() as Record<string, unknown>;
      if (existingData.status === 'pending') {
        return { status: 'already_pending' };
      }

      // Action 4 in firestore.rules: Re-send fresh pending request
      await updateDoc(reqRef, {
        senderUid: params.senderUid,
        recipientUid: params.recipientUid,
        senderNickname,
        senderPawnId,
        recipientNickname,
        recipientPawnId,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
      return { status: 'sent' };
    }

    await setDoc(reqRef, {
      id: pairId,
      pairUids,
      senderUid: params.senderUid,
      recipientUid: params.recipientUid,
      senderNickname,
      senderPawnId,
      recipientNickname,
      recipientPawnId,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { status: 'sent' };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `friendRequests/${pairId}`);
  }
}

/**
 * Atomically accepts an incoming friend request:
 * updates `/friendRequests/{pairId}.status = 'accepted'` and creates `/friendships/{pairId}`.
 */
export async function acceptFriendRequest(params: {
  request: FriendRequest;
  currentUid: string;
  currentNickname: string;
  currentPawnId: PawnId;
}): Promise<void> {
  const { request, currentUid } = params;
  if (!isVerifiedSignedInAs(currentUid)) return;
  if (request.recipientUid !== currentUid || request.status !== 'pending') {
    throw new Error('ONLY_RECIPIENT_CAN_ACCEPT_PENDING_REQUEST');
  }

  const pairId = request.id;
  const [uidA, uidB] = getCanonicalPairUids(
    request.senderUid,
    request.recipientUid
  );
  const myNickname = sanitizeFriendNickname(params.currentNickname);
  const myPawnId = sanitizeFriendPawnId(params.currentPawnId);

  const isCurrentA = uidA === currentUid;
  const nicknameA = isCurrentA ? myNickname : request.senderNickname;
  const pawnIdA = isCurrentA ? myPawnId : request.senderPawnId;
  const nicknameB = isCurrentA ? request.senderNickname : myNickname;
  const pawnIdB = isCurrentA ? request.senderPawnId : myPawnId;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'friendRequests', pairId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'friendships', pairId), {
      id: pairId,
      pairUids: [uidA, uidB],
      uidA,
      uidB,
      nicknameA,
      pawnIdA,
      nicknameB,
      pawnIdB,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `friendships/${pairId}`);
  }
}

export async function rejectFriendRequest(params: {
  pairId: string;
  currentUid: string;
}): Promise<void> {
  if (!isVerifiedSignedInAs(params.currentUid)) return;
  try {
    await updateDoc(doc(db, 'friendRequests', params.pairId), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `friendRequests/${params.pairId}`
    );
  }
}

export async function cancelFriendRequest(params: {
  pairId: string;
  currentUid: string;
}): Promise<void> {
  if (!isVerifiedSignedInAs(params.currentUid)) return;
  try {
    await updateDoc(doc(db, 'friendRequests', params.pairId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `friendRequests/${params.pairId}`
    );
  }
}

/**
 * Removes an active friendship immediately revoking friend-scoped read access in rules.
 */
export async function removeFriendship(params: {
  pairId: string;
  currentUid: string;
}): Promise<void> {
  if (!isVerifiedSignedInAs(params.currentUid)) return;
  try {
    await deleteDoc(doc(db, 'friendships', params.pairId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `friendships/${params.pairId}`
    );
  }
}

/**
 * Subscribes to the signed-in user's own friend requests (`array-contains`, single-field index).
 */
export function subscribeOwnFriendRequests(
  uid: string,
  onUpdate: (requests: FriendRequest[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  if (!isVerifiedSignedInAs(uid)) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'friendRequests'),
    where('pairUids', 'array-contains', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FriendRequest[] = [];
      snapshot.forEach((docSnap) => {
        const parsed = parseFriendRequestDoc(
          docSnap.id,
          docSnap.data() as Record<string, unknown>
        );
        if (parsed) items.push(parsed);
      });
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onUpdate(items);
    },
    (error) => {
      onError?.(error);
    }
  );
}

/**
 * Subscribes to the signed-in user's active friendships (`array-contains`, single-field index).
 */
export function subscribeOwnFriendships(
  uid: string,
  onUpdate: (friendships: Friendship[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  if (!isVerifiedSignedInAs(uid)) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'friendships'),
    where('pairUids', 'array-contains', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Friendship[] = [];
      snapshot.forEach((docSnap) => {
        const parsed = parseFriendshipDoc(
          docSnap.id,
          docSnap.data() as Record<string, unknown>
        );
        if (parsed) items.push(parsed);
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onUpdate(items);
    },
    (error) => {
      onError?.(error);
    }
  );
}

/**
 * Syncs the signed-in user's opt-in shared journey position to `/users/{uid}/friendProfile/progress`.
 * When `shareBoardPosition === false`, deletes the doc so no friend can read stale position data.
 */
export async function syncOwnFriendSharedProgress(params: {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  shareBoardPosition: boolean;
  routeVersion?: BoardRouteVersion;
  currentTile: number;
  lapsCompleted: number;
  totalSteps: number;
}): Promise<void> {
  if (!isVerifiedSignedInAs(params.uid)) return;
  const progressRef = doc(db, 'users', params.uid, 'friendProfile', 'progress');

  try {
    if (!params.shareBoardPosition) {
      await deleteDoc(progressRef).catch(() => {});
      return;
    }

    const payload = buildFriendSharedProgressPayload(params);
    await setDoc(progressRef, {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') return;
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${params.uid}/friendProfile/progress`
    );
  }
}

/**
 * Fetches opt-in shared journey positions for a list of accepted friends (1 getDoc per friend, Spark-safe).
 * Gracefully ignores missing or private progress docs.
 */
export async function fetchFriendsSharedProgress(
  friendUids: string[]
): Promise<Record<string, FriendSharedProgress>> {
  if (!auth.currentUser || auth.currentUser.emailVerified !== true) return {};
  const uniqueUids = Array.from(new Set(friendUids)).filter(isValidFriendUid);
  if (uniqueUids.length === 0) return {};

  const entries = await Promise.all(
    uniqueUids.map(async (friendUid) => {
      try {
        const snap = await getDoc(
          doc(db, 'users', friendUid, 'friendProfile', 'progress')
        );
        if (!snap.exists()) return null;
        const parsed = parseFriendSharedProgressDoc(
          friendUid,
          snap.data() as Record<string, unknown>
        );
        return parsed.shareBoardPosition ? ([friendUid, parsed] as const) : null;
      } catch {
        // Expected when a friend disabled shareBoardPosition or unfriended concurrently
        return null;
      }
    })
  );

  const map: Record<string, FriendSharedProgress> = {};
  for (const item of entries) {
    if (item) {
      map[item[0]] = item[1];
    }
  }
  return map;
}

/**
 * Synchronizes ONLY the owner's opt-in shared books (`book.sharedWithClub === true`)
 * to `/users/{uid}/friendSharedBooks/{bookId}` via an idempotent diff (zero writes when unchanged).
 */
export async function syncOwnFriendSharedBooks(params: {
  ownerUid: string;
  ownerNickname: string;
  ownerPawnId: PawnId;
  books: Book[];
}): Promise<{ status: 'synced' | 'unchanged' | 'unauthenticated' }> {
  if (!isVerifiedSignedInAs(params.ownerUid)) {
    return { status: 'unauthenticated' };
  }

  const desired = buildDesiredFriendSharedBooks(params);
  const colRef = collection(db, 'users', params.ownerUid, 'friendSharedBooks');

  try {
    const existingSnap = await getDocs(colRef);
    const existing: FriendSharedBook[] = [];
    existingSnap.forEach((docSnap) => {
      existing.push(
        parseFriendSharedBookDoc(
          docSnap.id,
          params.ownerUid,
          docSnap.data() as Record<string, unknown>
        )
      );
    });

    const diff = computeFriendSharedBooksDiff(desired, existing);
    if (
      diff.toCreate.length === 0 &&
      diff.toUpdate.length === 0 &&
      diff.toDeleteIds.length === 0
    ) {
      return { status: 'unchanged' };
    }

    const batch = writeBatch(db);
    for (const item of diff.toCreate) {
      batch.set(doc(colRef, item.id), {
        ...item,
        updatedAt: serverTimestamp(),
      });
    }
    for (const item of diff.toUpdate) {
      batch.set(doc(colRef, item.id), {
        ...item,
        updatedAt: serverTimestamp(),
      });
    }
    for (const deleteId of diff.toDeleteIds) {
      batch.delete(doc(colRef, deleteId));
    }
    await batch.commit();
    return { status: 'synced' };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') return { status: 'unchanged' };
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${params.ownerUid}/friendSharedBooks`
    );
  }
}

/**
 * On-demand fetch of an accepted friend's opt-in shared books and lightweight reactions.
 * Called ONLY when the user explicitly opens a friend's shelf modal (Spark-plan friendly).
 */
export async function fetchFriendSharedShelf(friendUid: string): Promise<{
  books: FriendSharedBook[];
  reactionsByBookId: Record<string, FriendBookReaction[]>;
}> {
  if (!auth.currentUser || auth.currentUser.emailVerified !== true) {
    return { books: [], reactionsByBookId: {} };
  }
  if (!isValidFriendUid(friendUid)) {
    return { books: [], reactionsByBookId: {} };
  }

  const booksCol = collection(db, 'users', friendUid, 'friendSharedBooks');
  try {
    const booksSnap = await getDocs(booksCol);
    const books: FriendSharedBook[] = [];
    booksSnap.forEach((docSnap) => {
      books.push(
        parseFriendSharedBookDoc(
          docSnap.id,
          friendUid,
          docSnap.data() as Record<string, unknown>
        )
      );
    });

    books.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const reactionsByBookId: Record<string, FriendBookReaction[]> = {};
    await Promise.all(
      books.map(async (book) => {
        try {
          const reactionsSnap = await getDocs(
            collection(
              db,
              'users',
              friendUid,
              'friendSharedBooks',
              book.id,
              'reactions'
            )
          );
          const list: FriendBookReaction[] = [];
          reactionsSnap.forEach((rSnap) => {
            const parsed = parseFriendBookReactionDoc(
              rSnap.id,
              friendUid,
              book.id,
              rSnap.data() as Record<string, unknown>
            );
            if (parsed) list.push(parsed);
          });
          reactionsByBookId[book.id] = list;
        } catch {
          reactionsByBookId[book.id] = [];
        }
      })
    );

    return { books, reactionsByBookId };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return { books: [], reactionsByBookId: {} };
    }
    handleFirestoreError(
      error,
      OperationType.LIST,
      `users/${friendUid}/friendSharedBooks`
    );
  }
}

function parseSocialReactionDoc(
  docId: string,
  targetUid: string,
  data: Record<string, unknown>
): SocialReaction | null {
  const reactorUid = typeof data.reactorUid === 'string' ? data.reactorUid : '';
  if (!isValidFriendUid(reactorUid) || reactorUid === targetUid) return null;
  if (
    !isValidSocialTargetType(data.targetType) ||
    !isValidSocialReactionType(data.reactionType) ||
    !isValidSocialSourceContext(data.sourceContext)
  ) {
    return null;
  }
  const targetId =
    typeof data.targetId === 'string' ? sanitizeSocialTargetId(data.targetId) : '';
  if (!targetId) return null;
  return {
    id: docId,
    targetUid,
    reactorUid,
    reactorNickname: sanitizeFriendNickname(String(data.reactorNickname ?? '')),
    reactorPawnId: sanitizeFriendPawnId(data.reactorPawnId),
    reactorColorHex: sanitizeSocialColorHex(data.reactorColorHex),
    targetType: data.targetType,
    targetId,
    targetTitle: sanitizeSocialTargetTitle(String(data.targetTitle ?? '')),
    reactionType: data.reactionType,
    sourceContext: data.sourceContext,
    clubId:
      data.sourceContext === 'club' && typeof data.clubId === 'string'
        ? data.clubId
        : null,
    createdAt: timestampToIso(data.createdAt),
  };
}

/**
 * Toggles a lightweight `'loved'` ("Amei") or `'want_to_read'` ("Quero!") reaction
 * on an accepted friend's shared book, atomically mirroring to `/users/{bookOwnerUid}/socialReactions`
 * so the book owner sees the reaction immediately in their Library and Feed.
 */
export async function toggleFriendBookReaction(params: {
  bookOwnerUid: string;
  bookId: string;
  bookTitle?: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  reactorColorHex?: string | null;
  reactionType: FriendBookReactionType;
  currentlyActive: boolean;
}): Promise<void> {
  if (!isVerifiedSignedInAs(params.reactorUid)) return;
  if (params.bookOwnerUid === params.reactorUid) return;
  if (!isValidFriendBookReactionType(params.reactionType)) return;

  const reactionId = buildFriendBookReactionDocId(
    params.reactorUid,
    params.reactionType
  );
  const reactionRef = doc(
    db,
    'users',
    params.bookOwnerUid,
    'friendSharedBooks',
    params.bookId,
    'reactions',
    reactionId
  );

  const socialPayload = buildSocialReactionPayload({
    targetUid: params.bookOwnerUid,
    reactorUid: params.reactorUid,
    reactorNickname: params.reactorNickname,
    reactorPawnId: params.reactorPawnId,
    reactorColorHex: params.reactorColorHex ?? null,
    targetType: 'friend_book',
    targetId: params.bookId,
    targetTitle: params.bookTitle || 'Livro compartilhado',
    reactionType: params.reactionType,
    sourceContext: 'friends',
    clubId: null,
  });
  const socialRef = doc(
    db,
    'users',
    params.bookOwnerUid,
    'socialReactions',
    socialPayload.id
  );

  try {
    if (params.currentlyActive) {
      const batch = writeBatch(db);
      batch.delete(reactionRef);
      batch.delete(socialRef);
      await batch.commit();
      return;
    }

    const batch = writeBatch(db);
    batch.set(reactionRef, {
      id: reactionId,
      bookId: params.bookId,
      bookOwnerUid: params.bookOwnerUid,
      reactorUid: params.reactorUid,
      reactorNickname: sanitizeFriendNickname(params.reactorNickname),
      reactorPawnId: sanitizeFriendPawnId(params.reactorPawnId),
      reactionType: params.reactionType,
      createdAt: serverTimestamp(),
    });
    batch.set(socialRef, {
      ...socialPayload,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${params.bookOwnerUid}/friendSharedBooks/${params.bookId}/reactions/${reactionId}`
    );
  }
}

/**
 * Persists or removes a Friends Feed activity like (`targetType: 'feed_activity'`)
 * directly in the recipient's `/users/{targetUid}/socialReactions/{reactionId}`.
 */
export async function toggleSocialFeedReaction(params: {
  targetUid: string;
  eventId: string;
  eventTitle: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  reactorColorHex?: string | null;
  currentlyActive: boolean;
}): Promise<{ active: boolean; reaction: SocialReaction | null }> {
  if (!isVerifiedSignedInAs(params.reactorUid)) {
    return { active: params.currentlyActive, reaction: null };
  }
  if (!isValidFriendUid(params.targetUid) || params.targetUid === params.reactorUid) {
    return { active: false, reaction: null };
  }

  const payload = buildSocialReactionPayload({
    targetUid: params.targetUid,
    reactorUid: params.reactorUid,
    reactorNickname: params.reactorNickname,
    reactorPawnId: params.reactorPawnId,
    reactorColorHex: params.reactorColorHex ?? null,
    targetType: 'feed_activity',
    targetId: params.eventId,
    targetTitle: params.eventTitle,
    reactionType: 'like',
    sourceContext: 'friends',
    clubId: null,
  });

  const socialRef = doc(
    db,
    'users',
    params.targetUid,
    'socialReactions',
    payload.id
  );

  try {
    if (params.currentlyActive) {
      await deleteDoc(socialRef);
      return { active: false, reaction: null };
    }

    await setDoc(socialRef, {
      ...payload,
      createdAt: serverTimestamp(),
    });

    return {
      active: true,
      reaction: {
        ...payload,
        createdAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return { active: params.currentlyActive, reaction: null };
    }
    handleFirestoreError(
      error,
      params.currentlyActive ? OperationType.DELETE : OperationType.WRITE,
      `users/${params.targetUid}/socialReactions/${payload.id}`
    );
  }
}

/**
 * Single Spark-safe real-time listener for all social reactions received by the signed-in user
 * (Friends Feed likes, friend shelf book reactions, and club book reactions).
 */
export function subscribeOwnSocialReactions(
  uid: string,
  onUpdate: (reactions: SocialReaction[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  if (!isVerifiedSignedInAs(uid)) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, 'users', uid, 'socialReactions'),
    orderBy('createdAt', 'desc'),
    limit(SOCIAL_REACTIONS_MAX_LIMIT)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SocialReaction[] = [];
      snapshot.forEach((docSnap) => {
        const parsed = parseSocialReactionDoc(
          docSnap.id,
          uid,
          docSnap.data() as Record<string, unknown>
        );
        if (parsed) items.push(parsed);
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onUpdate(items);
    },
    (error) => {
      onError?.(error);
    }
  );
}

/**
 * On-demand bounded fetch of recent social reactions on accepted friends' activities
 * so the Friends Feed displays persisted likes and who else reacted.
 */
export async function fetchFriendsSocialReactions(
  friendUids: string[]
): Promise<SocialReaction[]> {
  if (!auth.currentUser || auth.currentUser.emailVerified !== true) return [];
  const uniqueUids = Array.from(new Set(friendUids))
    .filter(isValidFriendUid)
    .slice(0, 20);
  if (uniqueUids.length === 0) return [];

  const lists = await Promise.all(
    uniqueUids.map(async (friendUid) => {
      try {
        const q = query(
          collection(db, 'users', friendUid, 'socialReactions'),
          orderBy('createdAt', 'desc'),
          limit(FRIEND_SOCIAL_REACTIONS_FETCH_LIMIT)
        );
        const snap = await getDocs(q);
        const parsedList: SocialReaction[] = [];
        snap.forEach((docSnap) => {
          const parsed = parseSocialReactionDoc(
            docSnap.id,
            friendUid,
            docSnap.data() as Record<string, unknown>
          );
          if (parsed) parsedList.push(parsed);
        });
        return parsedList;
      } catch {
        return [];
      }
    })
  );

  return lists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export { buildSocialReactionDocId };

export interface PersistedSocialReactionsState {
  seenMs: number;
  dismissedIds: string[];
}

export async function fetchOwnSocialReactionsState(
  uid: string
): Promise<PersistedSocialReactionsState | null> {
  if (!isVerifiedSignedInAs(uid)) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'socialReactionsState'));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const seenNum = typeof raw.seenMs === 'number' && Number.isFinite(raw.seenMs) && raw.seenMs > 0 ? raw.seenMs : 0;
    const dismissed = Array.isArray(raw.dismissedIds)
      ? raw.dismissedIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(-120)
      : [];
    return { seenMs: seenNum, dismissedIds: dismissed };
  } catch {
    return null;
  }
}

export async function saveOwnSocialReactionsState(
  uid: string,
  state: PersistedSocialReactionsState
): Promise<void> {
  if (!isVerifiedSignedInAs(uid)) return;
  try {
    const safeSeen = Number.isFinite(state.seenMs) && state.seenMs > 0 ? Math.floor(state.seenMs) : 0;
    const safeDismissed = Array.isArray(state.dismissedIds)
      ? state.dismissedIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(-120)
      : [];
    await setDoc(
      doc(db, 'users', uid, 'private', 'socialReactionsState'),
      {
        uid,
        seenMs: safeSeen,
        dismissedIds: safeDismissed,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Ignore cloud persistence errors so local UI remains responsive
  }
}
