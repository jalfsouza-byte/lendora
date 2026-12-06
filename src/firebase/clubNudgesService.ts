import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { ClubNudge } from '@/src/types/club';
import type { PawnId } from '@/src/types/game';
import {
  auth,
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  buildClubNudgeDocId,
  buildNudgeDismissKey,
  canSendClubNudgeNow,
  isValidDateKey,
  parseClubNudgeDoc,
  sanitizeNudgeNickname,
  sanitizeNudgePawnId,
  saveLocalDismissedNudgeKeys,
} from './clubNudgesHelpers';
import {
  loadTodayNudgedUids,
  saveTodayNudgedUid,
} from '@/src/components/club/clubChallengeHelpers';

export * from './clubNudgesHelpers';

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

function firestoreTimestampToMs(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export type SendClubNudgeResult =
  | { status: 'sent'; nudgeId: string }
  | { status: 'already_sent_today' }
  | { status: 'invalid_target' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'permission_denied' };

/**
 * Sends a lightweight, structured in-app encouragement signal ("Dar toque")
 * to a fellow club member at `clubs/{clubId}/nudges/{senderUid}__{recipientUid}`.
 *
 * Anti-spam & Spark-plan guarantees:
 * - Client daily cache short-circuits redundant repeat taps with 0 Firestore reads/writes.
 * - Transaction reads the single deterministic pair doc and skips writes if already sent today
 *   or within the 4-hour anti-spam cooldown.
 * - Enforced identically on the server by `firestore.rules`.
 */
export async function sendClubNudge(params: {
  clubId: string;
  senderUid: string;
  senderNickname: string;
  senderPawnId: PawnId;
  recipientUid: string;
  dateKey: string;
  nowMs?: number;
}): Promise<SendClubNudgeResult> {
  const {
    clubId,
    senderUid,
    senderNickname,
    senderPawnId,
    recipientUid,
    dateKey,
    nowMs = Date.now(),
  } = params;

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== senderUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return { status: 'unauthenticated' };
  }

  if (!clubId || !recipientUid || recipientUid === senderUid || !isValidDateKey(dateKey)) {
    return { status: 'invalid_target' };
  }

  // Client-side fast guard: avoid any Firestore reads/writes if already nudged today
  const localTodayMap = loadTodayNudgedUids(clubId, dateKey);
  if (localTodayMap[recipientUid]) {
    return { status: 'already_sent_today' };
  }

  const nudgeId = buildClubNudgeDocId(senderUid, recipientUid);
  const nudgeRef = doc(db, 'clubs', clubId, 'nudges', nudgeId);
  const safeNickname = sanitizeNudgeNickname(senderNickname);
  const safePawn = sanitizeNudgePawnId(senderPawnId);

  let lastOp: OperationType = OperationType.GET;

  try {
    const result = await runTransaction(
      db,
      async (tx): Promise<SendClubNudgeResult> => {
        lastOp = OperationType.GET;
        const snap = await tx.get(nudgeRef);

        if (snap.exists()) {
          const existing = parseClubNudgeDoc(
            nudgeId,
            clubId,
            snap.data() as Record<string, unknown>,
            firestoreTimestampToIso,
            firestoreTimestampToMs
          );

          if (
            existing &&
            !canSendClubNudgeNow({
              existingNudge: existing,
              todayKey: dateKey,
              nowMs,
            })
          ) {
            return { status: 'already_sent_today' };
          }

          lastOp = OperationType.UPDATE;
          tx.update(nudgeRef, {
            senderNickname: safeNickname,
            senderPawnId: safePawn,
            dateKey,
            sentAt: serverTimestamp(),
            dismissedDateKey: null,
          });
          return { status: 'sent', nudgeId };
        }

        lastOp = OperationType.CREATE;
        tx.set(nudgeRef, {
          id: nudgeId,
          clubId,
          senderUid,
          recipientUid,
          senderNickname: safeNickname,
          senderPawnId: safePawn,
          dateKey,
          sentAt: serverTimestamp(),
          dismissedDateKey: null,
        });
        return { status: 'sent', nudgeId };
      }
    );

    if (result.status === 'sent' || result.status === 'already_sent_today') {
      saveTodayNudgedUid(
        clubId,
        dateKey,
        recipientUid,
        new Date(nowMs).toISOString()
      );
    }

    return result;
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      return { status: 'permission_denied' };
    }
    if (code === 'unavailable') {
      return { status: 'unavailable' };
    }
    handleFirestoreError(error, lastOp, `clubs/${clubId}/nudges/${nudgeId}`, {
      sourceFunction: 'sendClubNudge',
    });
  }
}

/**
 * Acknowledges/dismisses one or more incoming nudges for the recipient.
 * Persists immediately to localStorage (instant UI, works offline) and updates
 * only unread Firestore docs (0 redundant writes).
 */
export async function dismissClubNudges(params: {
  clubId: string;
  recipientUid: string;
  nudges: ClubNudge[];
}): Promise<Set<string>> {
  const { clubId, recipientUid, nudges } = params;
  const keys = nudges.map((n) => buildNudgeDismissKey(n.id, n.dateKey));
  const updatedLocalKeys = saveLocalDismissedNudgeKeys(
    clubId,
    recipientUid,
    keys
  );

  if (
    !auth.currentUser ||
    auth.currentUser.uid !== recipientUid ||
    auth.currentUser.emailVerified !== true
  ) {
    return updatedLocalKeys;
  }

  const unreadOnServer = nudges.filter(
    (n) => n.recipientUid === recipientUid && n.dismissedDateKey !== n.dateKey
  );
  if (unreadOnServer.length === 0) {
    return updatedLocalKeys;
  }

  await Promise.allSettled(
    unreadOnServer.slice(0, 6).map((nudge) =>
      updateDoc(doc(db, 'clubs', clubId, 'nudges', nudge.id), {
        dismissedDateKey: nudge.dateKey,
      })
    )
  );

  return updatedLocalKeys;
}

/**
 * Subscribes to the authenticated member's incoming (addressed to them) and
 * outgoing (sent by them) club nudges using two tiny query-enforced listeners
 * (max 6 docs each — Spark-plan safe, zero collection scans).
 */
export function subscribeToClubNudges(params: {
  clubId: string;
  currentUserUid: string;
  onIncoming: (nudges: ClubNudge[]) => void;
  onOutgoing: (nudges: ClubNudge[]) => void;
  onError?: (error: unknown) => void;
}): Unsubscribe {
  const { clubId, currentUserUid, onIncoming, onOutgoing, onError } = params;
  if (!clubId || !currentUserUid) {
    onIncoming([]);
    onOutgoing([]);
    return () => {};
  }

  let disposed = false;
  const nudgesCol = collection(db, 'clubs', clubId, 'nudges');

  const incomingQuery = query(
    nudgesCol,
    where('recipientUid', '==', currentUserUid),
    limit(6)
  );
  const outgoingQuery = query(
    nudgesCol,
    where('senderUid', '==', currentUserUid),
    limit(6)
  );

  const unsubIncoming = onSnapshot(
    incomingQuery,
    (snap) => {
      if (disposed) return;
      const parsed: ClubNudge[] = [];
      for (const d of snap.docs) {
        const item = parseClubNudgeDoc(
          d.id,
          clubId,
          d.data() as Record<string, unknown>,
          firestoreTimestampToIso,
          firestoreTimestampToMs
        );
        if (item) parsed.push(item);
      }
      onIncoming(parsed);
    },
    (error) => {
      if (disposed) return;
      const code = extractFirebaseErrorCode(error);
      if (code === 'permission-denied') {
        onIncoming([]);
        return;
      }
      onError?.(error);
    }
  );

  const unsubOutgoing = onSnapshot(
    outgoingQuery,
    (snap) => {
      if (disposed) return;
      const parsed: ClubNudge[] = [];
      for (const d of snap.docs) {
        const item = parseClubNudgeDoc(
          d.id,
          clubId,
          d.data() as Record<string, unknown>,
          firestoreTimestampToIso,
          firestoreTimestampToMs
        );
        if (item) parsed.push(item);
      }
      onOutgoing(parsed);
    },
    (error) => {
      if (disposed) return;
      const code = extractFirebaseErrorCode(error);
      if (code === 'permission-denied') {
        onOutgoing([]);
        return;
      }
      onError?.(error);
    }
  );

  return () => {
    disposed = true;
    unsubIncoming();
    unsubOutgoing();
  };
}

/**
 * Optional best-effort cleanup of a member's own sent/received nudges when leaving a club.
 * Strictly non-blocking so voluntary leave always succeeds.
 */
export async function deleteOwnClubNudgesInClub(params: {
  clubId: string;
  uid: string;
}): Promise<void> {
  const { clubId, uid } = params;
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;

  try {
    const nudgesCol = collection(db, 'clubs', clubId, 'nudges');
    const [sentSnap, recvSnap] = await Promise.all([
      getDocs(query(nudgesCol, where('senderUid', '==', uid), limit(6))),
      getDocs(query(nudgesCol, where('recipientUid', '==', uid), limit(6))),
    ]);

    const refsToDelete = new Map<string, ReturnType<typeof doc>>();
    for (const d of [...sentSnap.docs, ...recvSnap.docs]) {
      refsToDelete.set(d.id, d.ref);
    }
    if (refsToDelete.size === 0) return;

    const batch = writeBatch(db);
    for (const ref of refsToDelete.values()) {
      batch.delete(ref);
    }
    await batch.commit();
  } catch {
    // Non-blocking best-effort cleanup
  }
}
