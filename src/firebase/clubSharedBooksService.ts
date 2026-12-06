import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ClubBookReactionType,
  ClubCommonBookInput,
  ClubCommonBookSuggestionInput,
  ClubSharedBook,
} from '@/src/types/club';
import type { Book, PawnId } from '@/src/types/game';
import {
  auth,
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  buildClubBookReactionDocId,
  buildClubBookReactionProjection,
  buildCommonBookSuggestionProjection,
  buildDesiredSharedBookProjections,
  buildOfficialCommonBookProjection,
  CLUB_COMMON_BOOK_MAX_SUGGESTIONS_PER_MEMBER,
  computeSharedBooksSyncDiff,
  generateClubCommonBookCycleId,
  isClubChallengeMetaSharedBookDoc,
  isClubCommonBookSuggestionDoc,
  isOfficialClubCommonBookDoc,
  isValidClubBookReactionType,
  parseClubSharedBookDoc,
} from './clubSharedBooksHelpers';
import { buildSocialReactionPayload } from './friendsHelpers';

export * from './clubSharedBooksHelpers';

const MAX_BATCH_OPS = 400;

function firestoreTimestampToIso(value: unknown): string {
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

export type SyncClubSharedBooksResult =
  | {
      status: 'synced';
      created: number;
      updated: number;
      deleted: number;
    }
  | { status: 'unchanged' }
  | { status: 'unauthenticated' }
  | { status: 'permission_denied' };

/**
 * Synchronizes ONLY the authenticated owner's explicitly shared books (`sharedWithClub === true`)
 * to `clubs/{clubId}/sharedBooks/{bookId}` using an idempotent diff.
 *
 * Spark-plan & privacy guarantees:
 * - Zero writes when nothing changed.
 * - Never writes private books (`sharedWithClub !== true`) or private fields (`personalReward`, etc.).
 * - Unshared or deleted books are cleanly removed from `clubs/{clubId}/sharedBooks`.
 */
export async function syncOwnSharedBooksToClub(params: {
  clubId: string;
  ownerUid: string;
  ownerNickname: string;
  ownerPawnId: PawnId;
  books: Book[];
  existingClubBooks?: ClubSharedBook[] | null;
}): Promise<SyncClubSharedBooksResult> {
  const {
    clubId,
    ownerUid,
    ownerNickname,
    ownerPawnId,
    books,
    existingClubBooks,
  } = params;

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== ownerUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return { status: 'unauthenticated' };
  }

  const desiredProjections = buildDesiredSharedBookProjections({
    books,
    clubId,
    ownerUid,
    ownerNickname,
    ownerPawnId,
  });

  let currentOwnerDocs: ClubSharedBook[];
  if (Array.isArray(existingClubBooks)) {
    currentOwnerDocs = existingClubBooks.filter((b) => b.ownerUid === ownerUid);
  } else {
    try {
      const ownQuery = query(
        collection(db, 'clubs', clubId, 'sharedBooks'),
        where('ownerUid', '==', ownerUid)
      );
      const snap = await getDocs(ownQuery);
      currentOwnerDocs = snap.docs.map((d) =>
        parseClubSharedBookDoc(
          d.id,
          clubId,
          d.data() as Record<string, unknown>,
          firestoreTimestampToIso
        )
      );
    } catch (error) {
      const code = extractFirebaseErrorCode(error);
      if (code === 'permission-denied') {
        return { status: 'permission_denied' };
      }
      handleFirestoreError(
        error,
        OperationType.LIST,
        `clubs/${clubId}/sharedBooks`,
        { sourceFunction: 'syncOwnSharedBooksToClub' }
      );
    }
  }

  const diff = computeSharedBooksSyncDiff({
    desiredProjections,
    existingClubBooks: currentOwnerDocs,
    ownerUid,
  });

  if (!diff.hasChanges) {
    return { status: 'unchanged' };
  }

  type BatchOp =
    | { kind: 'create'; docId: string; payload: Record<string, unknown> }
    | { kind: 'update'; docId: string; payload: Record<string, unknown> }
    | { kind: 'delete'; docId: string };

  const ops: BatchOp[] = [
    ...diff.toCreate.map((proj) => ({
      kind: 'create' as const,
      docId: proj.id,
      payload: {
        ...proj,
        updatedAt: serverTimestamp(),
      },
    })),
    ...diff.toUpdate.map((proj) => ({
      kind: 'update' as const,
      docId: proj.id,
      payload: {
        ownerNickname: proj.ownerNickname,
        ownerPawnId: proj.ownerPawnId,
        title: proj.title,
        author: proj.author,
        genre: proj.genre,
        format: proj.format,
        status: proj.status,
        currentPage: proj.currentPage,
        totalPages: proj.totalPages,
        progressPercent: proj.progressPercent,
        rating: proj.rating,
        coverUrl: proj.coverUrl,
        updatedAt: serverTimestamp(),
      },
    })),
    ...diff.toDeleteIds.map((docId) => ({
      kind: 'delete' as const,
      docId,
    })),
  ];

  try {
    for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
      const slice = ops.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const op of slice) {
        const ref = doc(db, 'clubs', clubId, 'sharedBooks', op.docId);
        if (op.kind === 'create') {
          batch.set(ref, op.payload);
        } else if (op.kind === 'update') {
          batch.update(ref, op.payload);
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
    }

    return {
      status: 'synced',
      created: diff.toCreate.length,
      updated: diff.toUpdate.length,
      deleted: diff.toDeleteIds.length,
    };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return { status: 'permission_denied' };
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `clubs/${clubId}/sharedBooks`,
      { sourceFunction: 'syncOwnSharedBooksToClub' }
    );
  }
}

/**
 * Deletes all `clubs/{clubId}/sharedBooks` projections belonging to `ownerUid`.
 * Used idempotently when a member leaves voluntarily or is removed by the founder.
 */
export async function deleteAllOwnerSharedBooksInClub(params: {
  clubId: string;
  ownerUid: string;
}): Promise<number> {
  const { clubId, ownerUid } = params;
  const q = query(
    collection(db, 'clubs', clubId, 'sharedBooks'),
    where('ownerUid', '==', ownerUid)
  );
  const snap = await getDocs(q);
  if (snap.empty) return 0;

  for (let i = 0; i < snap.docs.length; i += MAX_BATCH_OPS) {
    const slice = snap.docs.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const d of slice) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
  return snap.docs.length;
}

/**
 * Deletes all `clubs/{clubId}/sharedBooks` projections in a club before dissolution (founder only).
 */
export async function deleteAllClubSharedBooksAsFounder(params: {
  clubId: string;
}): Promise<number> {
  const { clubId } = params;
  const snap = await getDocs(collection(db, 'clubs', clubId, 'sharedBooks'));
  if (snap.empty) return 0;

  for (let i = 0; i < snap.docs.length; i += MAX_BATCH_OPS) {
    const slice = snap.docs.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const d of slice) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
  return snap.docs.length;
}

export interface ClubSharedBooksSnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

/**
 * Subscribes in real time to `clubs/{clubId}/sharedBooks` for an active club member.
 * Strictly released on unmount, sign-out, or leaving the club.
 */
export function subscribeToClubSharedBooks(params: {
  clubId: string;
  onData: (books: ClubSharedBook[], meta: ClubSharedBooksSnapshotMeta) => void;
  onError: (err: unknown) => void;
}): Unsubscribe {
  const { clubId, onData, onError } = params;
  const colRef = collection(db, 'clubs', clubId, 'sharedBooks');

  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snap) => {
      const list = snap.docs
        .map((d) =>
          parseClubSharedBookDoc(
            d.id,
            clubId,
            d.data() as Record<string, unknown>,
            firestoreTimestampToIso
          )
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

      onData(list, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (err) => {
      onError(err);
    }
  );
}

export type ClubCommonBookActionResult =
  | { status: 'saved'; cycleId?: string; docId?: string }
  | { status: 'forbidden'; message: string }
  | { status: 'limit_reached'; message: string }
  | { status: 'unauthenticated'; message: string }
  | { status: 'invalid'; message: string };

/**
 * Founder-only action: defines or updates the single active "Livro em Comum" for the club.
 * Enforces strictly 1 active official Livro em Comum per club (replaces any stale official doc).
 * Never touches members' private `users/{uid}.saveData` or forces personal book sharing.
 */
export async function setClubCommonBookAsFounder(params: {
  clubId: string;
  founderUid: string;
  actorUid: string;
  actorNickname: string;
  actorPawnId: PawnId;
  input: ClubCommonBookInput;
  existingClubDocs: ClubSharedBook[];
  preserveCycleId?: string | null;
  promoteSuggestionDocId?: string | null;
}): Promise<ClubCommonBookActionResult> {
  const {
    clubId,
    founderUid,
    actorUid,
    actorNickname,
    actorPawnId,
    input,
    existingClubDocs,
    preserveCycleId,
    promoteSuggestionDocId,
  } = params;

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== actorUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return {
      status: 'unauthenticated',
      message: 'Entre com sua conta verificada para gerenciar o Livro em Comum.',
    };
  }

  if (!founderUid || actorUid !== founderUid) {
    return {
      status: 'forbidden',
      message: 'Apenas o fundador do clube pode definir ou alterar o Livro em Comum oficial.',
    };
  }

  const trimmedTitle = input.title.trim();
  const trimmedAuthor = input.author.trim();
  if (!trimmedTitle || !trimmedAuthor) {
    return {
      status: 'invalid',
      message: 'Informe título e autor para definir o Livro em Comum.',
    };
  }

  const existingOfficialDocs = existingClubDocs.filter((d) =>
    isOfficialClubCommonBookDoc(d)
  );
  const existingSameOwnerDoc = existingOfficialDocs.find(
    (d) => d.ownerUid === actorUid
  );
  const cycleId =
    preserveCycleId &&
    existingSameOwnerDoc &&
    existingSameOwnerDoc.sourceBookId === `cb_official_${preserveCycleId}`
      ? preserveCycleId
      : generateClubCommonBookCycleId();

  const projection = buildOfficialCommonBookProjection({
    clubId,
    founderUid: actorUid,
    founderNickname: actorNickname,
    founderPawnId: actorPawnId,
    cycleId,
    input,
  });

  try {
    const canUpdateInPlace =
      Boolean(preserveCycleId) &&
      existingSameOwnerDoc &&
      existingSameOwnerDoc.id === projection.id &&
      existingSameOwnerDoc.sourceBookId === projection.sourceBookId &&
      existingOfficialDocs.length === 1 &&
      !promoteSuggestionDocId;

    if (canUpdateInPlace) {
      await updateDoc(doc(db, 'clubs', clubId, 'sharedBooks', projection.id), {
        ownerNickname: projection.ownerNickname,
        ownerPawnId: projection.ownerPawnId,
        title: projection.title,
        author: projection.author,
        genre: projection.genre,
        format: projection.format,
        status: projection.status,
        currentPage: projection.currentPage,
        totalPages: projection.totalPages,
        progressPercent: projection.progressPercent,
        rating: projection.rating,
        coverUrl: projection.coverUrl,
        updatedAt: serverTimestamp(),
      });
      return { status: 'saved', cycleId, docId: projection.id };
    }

    // Atomic replacement: clean up any previous official doc(s) (and promoted suggestion if any)
    // and write the single official Livro em Comum doc.
    const batch = writeBatch(db);
    for (const oldDoc of existingOfficialDocs) {
      if (oldDoc.id !== projection.id) {
        batch.delete(doc(db, 'clubs', clubId, 'sharedBooks', oldDoc.id));
      }
    }
    if (promoteSuggestionDocId) {
      batch.delete(
        doc(db, 'clubs', clubId, 'sharedBooks', promoteSuggestionDocId)
      );
    }

    if (existingSameOwnerDoc && existingSameOwnerDoc.id === projection.id) {
      // sourceBookId is immutable on update in firestore.rules, so delete first then set in separate step
      await deleteDoc(doc(db, 'clubs', clubId, 'sharedBooks', projection.id));
    }

    batch.set(doc(db, 'clubs', clubId, 'sharedBooks', projection.id), {
      ...projection,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return { status: 'saved', cycleId, docId: projection.id };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return {
        status: 'forbidden',
        message: 'Sem permissão para salvar o Livro em Comum agora.',
      };
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `clubs/${clubId}/sharedBooks/${projection.id}`,
      { sourceFunction: 'setClubCommonBookAsFounder' }
    );
  }
}

/**
 * Founder-only action: ends/clears the active official "Livro em Comum".
 */
export async function clearClubCommonBookAsFounder(params: {
  clubId: string;
  founderUid: string;
  actorUid: string;
  existingClubDocs: ClubSharedBook[];
}): Promise<ClubCommonBookActionResult> {
  const { clubId, founderUid, actorUid, existingClubDocs } = params;

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== actorUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return {
      status: 'unauthenticated',
      message: 'Entre com sua conta verificada para encerrar o Livro em Comum.',
    };
  }

  if (!founderUid || actorUid !== founderUid) {
    return {
      status: 'forbidden',
      message: 'Apenas o fundador do clube pode encerrar o Livro em Comum oficial.',
    };
  }

  const officialDocs = existingClubDocs.filter((d) =>
    isOfficialClubCommonBookDoc(d)
  );
  if (officialDocs.length === 0) {
    return { status: 'saved' };
  }

  try {
    const batch = writeBatch(db);
    for (const d of officialDocs) {
      batch.delete(doc(db, 'clubs', clubId, 'sharedBooks', d.id));
    }
    await batch.commit();
    return { status: 'saved' };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return {
        status: 'forbidden',
        message: 'Sem permissão para encerrar o Livro em Comum.',
      };
    }
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `clubs/${clubId}/sharedBooks`,
      { sourceFunction: 'clearClubCommonBookAsFounder' }
    );
  }
}

/**
 * Member action: submits a book title suggestion for the club without altering
 * the founder's official "Livro em Comum". Capped per member for Spark-plan discipline.
 */
export async function addClubCommonBookSuggestion(params: {
  clubId: string;
  memberUid: string;
  memberNickname: string;
  memberPawnId: PawnId;
  input: ClubCommonBookSuggestionInput;
  existingClubDocs: ClubSharedBook[];
}): Promise<ClubCommonBookActionResult> {
  const {
    clubId,
    memberUid,
    memberNickname,
    memberPawnId,
    input,
    existingClubDocs,
  } = params;

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== memberUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return {
      status: 'unauthenticated',
      message: 'Entre com sua conta verificada para sugerir um título.',
    };
  }

  if (!input.title.trim()) {
    return {
      status: 'invalid',
      message: 'Informe o título do livro que você quer sugerir.',
    };
  }

  const ownSuggestionsCount = existingClubDocs.filter(
    (d) => isClubCommonBookSuggestionDoc(d) && d.ownerUid === memberUid
  ).length;
  if (ownSuggestionsCount >= CLUB_COMMON_BOOK_MAX_SUGGESTIONS_PER_MEMBER) {
    return {
      status: 'limit_reached',
      message: `Você já tem ${CLUB_COMMON_BOOK_MAX_SUGGESTIONS_PER_MEMBER} sugestões ativas. Remova uma para sugerir outro título.`,
    };
  }

  const suggestionId = `${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const projection = buildCommonBookSuggestionProjection({
    clubId,
    memberUid,
    memberNickname,
    memberPawnId,
    suggestionId,
    input,
  });

  try {
    await setDoc(doc(db, 'clubs', clubId, 'sharedBooks', projection.id), {
      ...projection,
      updatedAt: serverTimestamp(),
    });
    return { status: 'saved', docId: projection.id };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return {
        status: 'forbidden',
        message: 'Sem permissão para enviar sugestão neste clube.',
      };
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `clubs/${clubId}/sharedBooks/${projection.id}`,
      { sourceFunction: 'addClubCommonBookSuggestion' }
    );
  }
}

/**
 * Deletes a member's own suggestion, or any suggestion when invoked by the club founder.
 */
export async function deleteClubCommonBookSuggestion(params: {
  clubId: string;
  suggestionDocId: string;
  suggestionOwnerUid: string;
  founderUid: string;
  actorUid: string;
}): Promise<ClubCommonBookActionResult> {
  const { clubId, suggestionDocId, suggestionOwnerUid, founderUid, actorUid } =
    params;

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== actorUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return {
      status: 'unauthenticated',
      message: 'Entre com sua conta verificada para remover a sugestão.',
    };
  }

  if (actorUid !== suggestionOwnerUid && actorUid !== founderUid) {
    return {
      status: 'forbidden',
      message: 'Você só pode remover suas próprias sugestões.',
    };
  }

  try {
    await deleteDoc(doc(db, 'clubs', clubId, 'sharedBooks', suggestionDocId));
    return { status: 'saved', docId: suggestionDocId };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return {
        status: 'forbidden',
        message: 'Sem permissão para remover esta sugestão.',
      };
    }
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `clubs/${clubId}/sharedBooks/${suggestionDocId}`,
      { sourceFunction: 'deleteClubCommonBookSuggestion' }
    );
  }
}

export interface ClubBookReactionActionResult {
  status:
    | 'added'
    | 'removed'
    | 'unauthenticated'
    | 'forbidden'
    | 'invalid';
  docId?: string;
  message?: string;
}

/**
 * Idempotently adds or removes a lightweight reaction ("Amei" or "Quero!") on
 * a fellow club member's shared book using 1 Firestore write (`setDoc` or
 * `deleteDoc`) against the existing `clubs/{clubId}/sharedBooks` collection.
 *
 * Security & Spark efficiency:
 * - Zero extra Firestore reads or listeners (reuses active sharedBooks stream).
 * - Preserves `firestore.rules` untouched (`ownerUid == request.auth.uid`, 17 keys).
 * - Blocks self-reactions and reactions on challenge metadata docs.
 */
export async function toggleClubBookReaction(params: {
  clubId: string;
  reactorUid: string;
  reactorNickname: string;
  reactorPawnId: PawnId;
  reactorColorHex?: string | null;
  targetBook: ClubSharedBook;
  reactionType: ClubBookReactionType;
  currentlyActive: boolean;
}): Promise<ClubBookReactionActionResult> {
  const {
    clubId,
    reactorUid,
    reactorNickname,
    reactorPawnId,
    reactorColorHex,
    targetBook,
    reactionType,
    currentlyActive,
  } = params;

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== reactorUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return {
      status: 'unauthenticated',
      message: 'Entre com sua conta verificada para reagir aos livros do clube.',
    };
  }

  if (
    !isValidClubBookReactionType(reactionType) ||
    !targetBook ||
    isClubChallengeMetaSharedBookDoc(targetBook) ||
    targetBook.clubId !== clubId
  ) {
    return {
      status: 'invalid',
      message: 'Este livro não aceita reações no momento.',
    };
  }

  if (targetBook.ownerUid === reactorUid) {
    return {
      status: 'forbidden',
      message: 'Você pode reagir apenas aos livros compartilhados por outros membros.',
    };
  }

  const docId = buildClubBookReactionDocId({
    reactorUid,
    targetBookId: targetBook.id,
    reactionType,
  });
  const docRef = doc(db, 'clubs', clubId, 'sharedBooks', docId);

  const socialPayload = buildSocialReactionPayload({
    targetUid: targetBook.ownerUid,
    reactorUid,
    reactorNickname,
    reactorPawnId,
    reactorColorHex: reactorColorHex ?? null,
    targetType: 'club_book',
    targetId: targetBook.sourceBookId,
    targetTitle: targetBook.title,
    reactionType: reactionType === 'love' ? 'loved' : 'want_to_read',
    sourceContext: 'club',
    clubId,
  });
  const socialRef = doc(
    db,
    'users',
    targetBook.ownerUid,
    'socialReactions',
    socialPayload.id
  );

  try {
    if (currentlyActive) {
      await deleteDoc(docRef);
      await deleteDoc(socialRef).catch(() => {});
      return { status: 'removed', docId };
    }

    const projection = buildClubBookReactionProjection({
      clubId,
      reactorUid,
      reactorNickname,
      reactorPawnId,
      targetBookId: targetBook.id,
      targetOwnerUid: targetBook.ownerUid,
      reactionType,
    });
    await setDoc(docRef, {
      ...projection,
      updatedAt: serverTimestamp(),
    });
    await setDoc(socialRef, {
      ...socialPayload,
      createdAt: serverTimestamp(),
    }).catch(() => {});
    return { status: 'added', docId };
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return {
        status: 'forbidden',
        message: 'Sem permissão para reagir neste clube.',
      };
    }
    handleFirestoreError(
      error,
      currentlyActive ? OperationType.DELETE : OperationType.WRITE,
      `clubs/${clubId}/sharedBooks/${docId}`,
      { sourceFunction: 'toggleClubBookReaction' }
    );
  }
}

