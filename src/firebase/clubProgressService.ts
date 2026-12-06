import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_ROUTE_VERSION_EXPEDITION,
} from '@/src/config/boardConfig';
import {
  DEFAULT_CLUB_SHARING_PREFERENCES,
  type ClubMemberProgress,
  type SharedProgressSnapshot,
} from '@/src/types/club';
import {
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  clearPendingClubProgressSync,
  hasSharedProgressChanged,
  parseClubProgressDoc,
  shouldAcceptIncomingProgress,
} from './clubProgressHelpers';

export * from './clubProgressHelpers';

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

export type PublishClubProgressResult =
  | { status: 'created'; revision: number }
  | { status: 'updated'; revision: number }
  | { status: 'unchanged'; revision: number }
  | { status: 'sharing_disabled' }
  | { status: 'not_member' };

/**
 * Publishes the authenticated member's confirmed shared board position to
 * `clubs/{clubId}/progress/{uid}` using an atomic Firestore transaction.
 *
 * Guarantees:
 * - Strictly invoked AFTER individual cloud save confirmation (users/{uid}).
 * - Respects `sharingPreferences.shareBoardPosition === true` inside the transaction.
 * - Deduplicates identical snapshots across tabs/reloads (returns 'unchanged' with 0 writes).
 * - Preserves anti-downgrade (expedition_160 never downgrades to classic_40).
 * - Gracefully returns 'not_member' if the user left or was removed concurrently.
 */
export async function publishOwnClubProgress(params: {
  clubId: string;
  uid: string;
  snapshot: SharedProgressSnapshot;
}): Promise<PublishClubProgressResult> {
  const { clubId, uid, snapshot } = params;
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const progressRef = doc(db, 'clubs', clubId, 'progress', uid);

  try {
    return await runTransaction(db, async (tx): Promise<PublishClubProgressResult> => {
      const [clubSnap, memberSnap, progressSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(memberRef),
        tx.get(progressRef),
      ]);

      if (!clubSnap.exists() || clubSnap.data()?.status !== 'active') {
        return { status: 'not_member' };
      }
      if (!memberSnap.exists() || memberSnap.data()?.status !== 'active') {
        return { status: 'not_member' };
      }

      if (progressSnap.exists()) {
        const existing = parseClubProgressDoc(
          uid,
          clubId,
          progressSnap.data() as Record<string, unknown>,
          firestoreTimestampToIso
        );

        // Enforce anti-downgrade safeguard matching firestore.rules
        const effectiveRouteVersion =
          existing.routeVersion === BOARD_ROUTE_VERSION_EXPEDITION &&
          snapshot.routeVersion === BOARD_ROUTE_VERSION_CLASSIC
            ? BOARD_ROUTE_VERSION_EXPEDITION
            : snapshot.routeVersion;

        const normalizedSnapshot: SharedProgressSnapshot = {
          ...snapshot,
          routeVersion: effectiveRouteVersion,
        };

        if (!hasSharedProgressChanged(existing, normalizedSnapshot)) {
          return { status: 'unchanged', revision: existing.revision };
        }

        const nextRevision = existing.revision + 1;
        tx.update(progressRef, {
          pawnId: normalizedSnapshot.pawnId,
          currentTile: normalizedSnapshot.currentTile,
          lapsCompleted: normalizedSnapshot.lapsCompleted,
          totalSteps: normalizedSnapshot.totalSteps,
          routeVersion: normalizedSnapshot.routeVersion,
          revision: nextRevision,
          updatedAt: serverTimestamp(),
        });

        return { status: 'updated', revision: nextRevision };
      }

      tx.set(progressRef, {
        uid,
        clubId,
        pawnId: snapshot.pawnId,
        currentTile: snapshot.currentTile,
        lapsCompleted: snapshot.lapsCompleted,
        totalSteps: snapshot.totalSteps,
        routeVersion: snapshot.routeVersion,
        revision: 1,
        updatedAt: serverTimestamp(),
      });

      return { status: 'created', revision: 1 };
    });
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      // Member was removed, club dissolved, or sharing was disabled concurrently
      return { status: 'not_member' };
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `clubs/${clubId}/progress/${uid}`,
      { sourceFunction: 'publishOwnClubProgress' }
    );
  }
}

export interface ToggleBoardSharingResult {
  enabled: boolean;
  progressAction: 'created' | 'updated' | 'unchanged' | 'deleted' | 'none';
}

/**
 * Atomically updates `clubs/{clubId}/members/{uid}.sharingPreferences.shareBoardPosition`:
 * - When `enabled === false`: deletes `clubs/{clubId}/progress/{uid}` in the same transaction
 *   and clears any offline pending progress queue so the member's position disappears immediately.
 * - When `enabled === true`: publishes/updates `clubs/{clubId}/progress/{uid}` in the same
 *   transaction (if a confirmed snapshot is provided) so fellow club members see the pawn right away.
 */
export async function setOwnBoardPositionSharing(params: {
  clubId: string;
  uid: string;
  enabled: boolean;
  currentSnapshot?: SharedProgressSnapshot | null;
}): Promise<ToggleBoardSharingResult> {
  const { clubId, uid, enabled, currentSnapshot = null } = params;
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const progressRef = doc(db, 'clubs', clubId, 'progress', uid);

  try {
    const result = await runTransaction(
      db,
      async (tx): Promise<ToggleBoardSharingResult> => {
        const [clubSnap, memberSnap, progressSnap] = await Promise.all([
          tx.get(clubRef),
          tx.get(memberRef),
          tx.get(progressRef),
        ]);

        if (!clubSnap.exists() || clubSnap.data()?.status !== 'active') {
          throw new Error('Este clube não está mais ativo.');
        }
        if (!memberSnap.exists()) {
          throw new Error('Você não é mais participante ativo deste clube.');
        }

        const memberData = memberSnap.data() as Record<string, unknown>;
        const existingPrefs = (memberData.sharingPreferences ?? {}) as Record<
          string,
          unknown
        >;
        const nextPrefs = {
          shareBoardPosition: enabled,
          shareLibrarySummary:
            typeof existingPrefs.shareLibrarySummary === 'boolean'
              ? existingPrefs.shareLibrarySummary
              : DEFAULT_CLUB_SHARING_PREFERENCES.shareLibrarySummary,
          shareChronicleEvents:
            typeof existingPrefs.shareChronicleEvents === 'boolean'
              ? existingPrefs.shareChronicleEvents
              : DEFAULT_CLUB_SHARING_PREFERENCES.shareChronicleEvents,
          shareClubRankings:
            typeof existingPrefs.shareClubRankings === 'boolean'
              ? existingPrefs.shareClubRankings
              : DEFAULT_CLUB_SHARING_PREFERENCES.shareClubRankings,
        };

        tx.update(memberRef, {
          sharingPreferences: nextPrefs,
          updatedAt: serverTimestamp(),
        });

        if (!enabled) {
          if (progressSnap.exists()) {
            tx.delete(progressRef);
            return { enabled: false, progressAction: 'deleted' };
          }
          return { enabled: false, progressAction: 'none' };
        }

        if (!currentSnapshot) {
          return { enabled: true, progressAction: 'none' };
        }

        if (progressSnap.exists()) {
          const existing = parseClubProgressDoc(
            uid,
            clubId,
            progressSnap.data() as Record<string, unknown>,
            firestoreTimestampToIso
          );
          const effectiveRouteVersion =
            existing.routeVersion === BOARD_ROUTE_VERSION_EXPEDITION &&
            currentSnapshot.routeVersion === BOARD_ROUTE_VERSION_CLASSIC
              ? BOARD_ROUTE_VERSION_EXPEDITION
              : currentSnapshot.routeVersion;
          const normalizedSnapshot: SharedProgressSnapshot = {
            ...currentSnapshot,
            routeVersion: effectiveRouteVersion,
          };

          if (!hasSharedProgressChanged(existing, normalizedSnapshot)) {
            return { enabled: true, progressAction: 'unchanged' };
          }

          tx.update(progressRef, {
            pawnId: normalizedSnapshot.pawnId,
            currentTile: normalizedSnapshot.currentTile,
            lapsCompleted: normalizedSnapshot.lapsCompleted,
            totalSteps: normalizedSnapshot.totalSteps,
            routeVersion: normalizedSnapshot.routeVersion,
            revision: existing.revision + 1,
            updatedAt: serverTimestamp(),
          });
          return { enabled: true, progressAction: 'updated' };
        }

        tx.set(progressRef, {
          uid,
          clubId,
          pawnId: currentSnapshot.pawnId,
          currentTile: currentSnapshot.currentTile,
          lapsCompleted: currentSnapshot.lapsCompleted,
          totalSteps: currentSnapshot.totalSteps,
          routeVersion: currentSnapshot.routeVersion,
          revision: 1,
          updatedAt: serverTimestamp(),
        });
        return { enabled: true, progressAction: 'created' };
      }
    );

    if (!enabled) {
      clearPendingClubProgressSync(uid, clubId);
    }

    return result;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `clubs/${clubId}/members/${uid}`,
      { sourceFunction: 'setOwnBoardPositionSharing' }
    );
  }
}

export interface ClubProgressSnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

/**
 * Subscribes to individual `clubs/{clubId}/progress/{memberUid}` documents ONLY for
 * active club members who opted into `sharingPreferences.shareBoardPosition === true`
 * (max 6 documents).
 *
 * Security & cost guarantees:
 * - Never executes a collection-level `list` query (strictly forbidden in firestore.rules).
 * - Zero listeners and zero reads for members who keep their position private.
 * - Filters out stale out-of-order revisions per member.
 * - Handles per-member concurrent opt-out (`permission-denied`) gracefully without
 *   interrupting the remaining club members' live streams.
 * - Releases every underlying `onSnapshot` listener immediately on cleanup.
 */
export function subscribeToSharedClubProgress(params: {
  clubId: string;
  memberUids: string[];
  onData: (
    progressByUid: Record<string, ClubMemberProgress>,
    meta: ClubProgressSnapshotMeta
  ) => void;
  onError: (err: unknown) => void;
}): Unsubscribe {
  const { clubId, memberUids, onData, onError } = params;
  const uniqueUids = Array.from(new Set(memberUids.filter(Boolean))).slice(0, 6);

  if (uniqueUids.length === 0) {
    onData({}, { fromCache: false, hasPendingWrites: false });
    return () => {};
  }

  let disposed = false;
  const progressByUid: Record<string, ClubMemberProgress> = {};
  const metaByUid: Record<string, ClubProgressSnapshotMeta> = {};

  const emitSnapshot = () => {
    if (disposed) return;
    const metas = Object.values(metaByUid);
    const fromCache =
      metas.length > 0 && metas.every((m) => m.fromCache);
    const hasPendingWrites = metas.some((m) => m.hasPendingWrites);
    onData({ ...progressByUid }, { fromCache, hasPendingWrites });
  };

  const unsubs: Unsubscribe[] = uniqueUids.map((memberUid) => {
    const ref = doc(db, 'clubs', clubId, 'progress', memberUid);
    return onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        if (disposed) return;
        metaByUid[memberUid] = {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        };

        if (!snap.exists()) {
          if (memberUid in progressByUid) {
            delete progressByUid[memberUid];
          }
          emitSnapshot();
          return;
        }

        const parsed = parseClubProgressDoc(
          memberUid,
          clubId,
          snap.data() as Record<string, unknown>,
          firestoreTimestampToIso
        );

        if (shouldAcceptIncomingProgress(progressByUid[memberUid], parsed)) {
          progressByUid[memberUid] = parsed;
        }
        emitSnapshot();
      },
      (err) => {
        if (disposed) return;
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          // Concurrent opt-out or removal of this single member: clear their marker quietly
          if (memberUid in progressByUid) {
            delete progressByUid[memberUid];
          }
          delete metaByUid[memberUid];
          emitSnapshot();
          return;
        }
        onError(err);
      }
    );
  });

  return () => {
    disposed = true;
    for (const unsub of unsubs) {
      unsub();
    }
  };
}
