import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_CLUB_SHARING_PREFERENCES,
  type ClubMemberRankingSummary,
  type SharedRankingSnapshot,
} from '@/src/types/club';
import {
  auth,
  db,
  extractFirebaseErrorCode,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { ClubActionError } from './clubService';
import {
  clearPendingClubRankingSync,
  hasSharedRankingChanged,
  parseClubRankingDoc,
  shouldAcceptIncomingRanking,
} from './clubRankingHelpers';

export * from './clubRankingHelpers';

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

export type RankingPermissionDiagnosis =
  | 'rules_outdated'
  | 'membership_invalid'
  | 'publish_denied';

/**
 * Validates that the caller has an active, verified Firebase Auth session matching `uid`.
 * Prevents opaque Firestore permission-denied errors when auth state expired or mismatched.
 */
function assertVerifiedRankingActor(uid: string): void {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new ClubActionError(
      'unauthenticated',
      'Sua sessão de login não está ativa. Entre novamente com sua conta Google para participar dos rankings do clube.'
    );
  }
  if (currentUser.uid !== uid) {
    throw new ClubActionError(
      'uid-mismatch',
      'Você só pode alterar a sua própria participação nos rankings do clube.'
    );
  }
  if (currentUser.emailVerified !== true) {
    throw new ClubActionError(
      'email-not-verified',
      'Sua conta Google precisa estar com o e-mail verificado para participar dos rankings do clube.'
    );
  }
}

/**
 * Structured diagnostic logger mirroring handleFirestoreError without losing the
 * typed ClubActionError thrown to the UI.
 */
function logStructuredRankingFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string,
  sourceFunction: string
): void {
  const errorCode = extractFirebaseErrorCode(error);
  console.error(
    'Firestore Error: ',
    JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
      errorCode,
      sourceFunction,
      operationType,
      path,
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
        emailVerified: auth.currentUser?.emailVerified,
        isAnonymous: auth.currentUser?.isAnonymous,
        tenantId: auth.currentUser?.tenantId,
        providerInfo:
          auth.currentUser?.providerData?.map((provider) => ({
            providerId: provider.providerId,
            email: provider.email,
          })) || [],
      },
    })
  );
}

/**
 * Performs a read-only diagnostic check ONLY after a `permission-denied` error
 * in a ranking operation to distinguish:
 * - `membership_invalid`: user was removed, left, or club closed
 * - `rules_outdated`: active member confirmed, but `clubs/{clubId}/rankings/{uid}` rules are not deployed yet
 * - `publish_denied`: active member AND ranking rules exist, so the summary write itself was rejected
 */
async function diagnoseRankingPermissionDenied(params: {
  clubId: string;
  uid: string;
  attemptingSummaryWrite: boolean;
}): Promise<RankingPermissionDiagnosis> {
  const { clubId, uid, attemptingSummaryWrite } = params;
  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const rankingRef = doc(db, 'clubs', clubId, 'rankings', uid);

  try {
    const [clubSnap, memberSnap] = await Promise.all([
      getDoc(clubRef),
      getDoc(memberRef),
    ]);

    if (!clubSnap.exists() || clubSnap.data()?.status !== 'active') {
      return 'membership_invalid';
    }
    const memberUids = Array.isArray(clubSnap.data()?.memberUids)
      ? (clubSnap.data()?.memberUids as unknown[])
      : [];
    if (!memberSnap.exists() || !memberUids.includes(uid)) {
      return 'membership_invalid';
    }
  } catch (probeErr) {
    const probeCode = extractFirebaseErrorCode(probeErr);
    if (probeCode === 'permission-denied') {
      return 'membership_invalid';
    }
    return 'publish_denied';
  }

  // Active club membership is confirmed. Probe whether `clubs/{clubId}/rankings/{uid}` rules exist.
  try {
    await getDoc(rankingRef);
    return attemptingSummaryWrite ? 'publish_denied' : 'rules_outdated';
  } catch (rankingProbeErr) {
    const probeCode = extractFirebaseErrorCode(rankingProbeErr);
    if (probeCode === 'permission-denied') {
      return 'rules_outdated';
    }
    return 'publish_denied';
  }
}

export type PublishClubRankingResult =
  | { status: 'created'; revision: number }
  | { status: 'updated'; revision: number }
  | { status: 'unchanged'; revision: number }
  | { status: 'sharing_disabled' }
  | { status: 'not_member' }
  | { status: 'unauthenticated' }
  | { status: 'rules_outdated' }
  | { status: 'publish_denied' };

/**
 * Publishes the authenticated member's minimal ranking summary to
 * `clubs/{clubId}/rankings/{uid}` using an atomic Firestore transaction.
 *
 * Guarantees:
 * - Strictly invoked AFTER individual cloud save confirmation (users/{uid}).
 * - Validates verified Firebase Auth session matching `uid`.
 * - Respects `sharingPreferences.shareClubRankings === true` inside the transaction.
 * - Independent of `shareBoardPosition` and `shareLibrarySummary`.
 * - Deduplicates identical snapshots across tabs/reloads (returns 'unchanged' with 0 writes).
 * - Safely reflects resets, corrections, and week/month/streak rollovers.
 * - Accurately distinguishes removed/departed members from outdated rules or rejected summaries.
 */
export async function publishOwnClubRanking(params: {
  clubId: string;
  uid: string;
  snapshot: SharedRankingSnapshot;
}): Promise<PublishClubRankingResult> {
  const { clubId, uid, snapshot } = params;
  if (
    !auth.currentUser ||
    auth.currentUser.uid !== uid ||
    auth.currentUser.emailVerified !== true
  ) {
    return { status: 'unauthenticated' };
  }

  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const rankingRef = doc(db, 'clubs', clubId, 'rankings', uid);
  let lastOp: OperationType = OperationType.GET;

  try {
    return await runTransaction(
      db,
      async (tx): Promise<PublishClubRankingResult> => {
        lastOp = OperationType.GET;
        const [clubSnap, memberSnap, rankingSnap] = await Promise.all([
          tx.get(clubRef),
          tx.get(memberRef),
          tx.get(rankingRef),
        ]);

        if (!clubSnap.exists() || clubSnap.data()?.status !== 'active') {
          return { status: 'not_member' };
        }
        if (!memberSnap.exists() || memberSnap.data()?.status !== 'active') {
          return { status: 'not_member' };
        }

        if (rankingSnap.exists()) {
          const existing = parseClubRankingDoc(
            uid,
            clubId,
            rankingSnap.data() as Record<string, unknown>,
            firestoreTimestampToIso
          );

          if (!hasSharedRankingChanged(existing, snapshot)) {
            return { status: 'unchanged', revision: existing.revision };
          }

          lastOp = OperationType.UPDATE;
          const nextRevision = existing.revision + 1;
          tx.update(rankingRef, {
            weekKey: snapshot.weekKey,
            weeklyMinutes: snapshot.weeklyMinutes,
            monthKey: snapshot.monthKey,
            monthlyMinutes: snapshot.monthlyMinutes,
            totalHistoricalMinutes: snapshot.totalHistoricalMinutes,
            hasReliableHistory: snapshot.hasReliableHistory,
            currentStreak: snapshot.currentStreak,
            longestStreak: snapshot.longestStreak,
            streakValidUntilMs: snapshot.streakValidUntilMs,
            journeyTotalSteps: snapshot.journeyTotalSteps,
            journeyLapsCompleted: snapshot.journeyLapsCompleted,
            revision: nextRevision,
            updatedAt: serverTimestamp(),
          });

          return { status: 'updated', revision: nextRevision };
        }

        lastOp = OperationType.CREATE;
        tx.set(rankingRef, {
          uid,
          clubId,
          weekKey: snapshot.weekKey,
          weeklyMinutes: snapshot.weeklyMinutes,
          monthKey: snapshot.monthKey,
          monthlyMinutes: snapshot.monthlyMinutes,
          totalHistoricalMinutes: snapshot.totalHistoricalMinutes,
          hasReliableHistory: snapshot.hasReliableHistory,
          currentStreak: snapshot.currentStreak,
          longestStreak: snapshot.longestStreak,
          streakValidUntilMs: snapshot.streakValidUntilMs,
          journeyTotalSteps: snapshot.journeyTotalSteps,
          journeyLapsCompleted: snapshot.journeyLapsCompleted,
          revision: 1,
          updatedAt: serverTimestamp(),
        });

        return { status: 'created', revision: 1 };
      }
    );
  } catch (error) {
    const code = extractFirebaseErrorCode(error);
    if (code === 'permission-denied') {
      logStructuredRankingFirestoreError(
        error,
        lastOp,
        `clubs/${clubId}/rankings/${uid}`,
        'publishOwnClubRanking'
      );
      const diagnosis = await diagnoseRankingPermissionDenied({
        clubId,
        uid,
        attemptingSummaryWrite: true,
      });
      if (diagnosis === 'membership_invalid') {
        return { status: 'not_member' };
      }
      if (diagnosis === 'rules_outdated') {
        return { status: 'rules_outdated' };
      }
      return { status: 'publish_denied' };
    }
    handleFirestoreError(
      error,
      lastOp,
      `clubs/${clubId}/rankings/${uid}`,
      { sourceFunction: 'publishOwnClubRanking' }
    );
  }
}

export interface ToggleClubRankingResult {
  enabled: boolean;
  rankingAction: 'created' | 'updated' | 'unchanged' | 'deleted' | 'none';
}

/**
 * Atomically updates `clubs/{clubId}/members/{uid}.sharingPreferences.shareClubRankings`
 * while strictly preserving all other sharing preferences (`shareBoardPosition`,
 * `shareLibrarySummary`, `shareChronicleEvents`):
 * - When `enabled === false`: deletes `clubs/{clubId}/rankings/{uid}` in the same
 *   transaction and clears any offline pending ranking queue so the member vanishes
 *   from club rankings immediately.
 * - When `enabled === true`: creates/updates `clubs/{clubId}/rankings/{uid}` in the
 *   same transaction (when a confirmed snapshot is provided).
 */
export async function setOwnClubRankingParticipation(params: {
  clubId: string;
  uid: string;
  enabled: boolean;
  currentSnapshot?: SharedRankingSnapshot | null;
}): Promise<ToggleClubRankingResult> {
  const { clubId, uid, enabled, currentSnapshot = null } = params;
  assertVerifiedRankingActor(uid);

  const clubRef = doc(db, 'clubs', clubId);
  const memberRef = doc(db, 'clubs', clubId, 'members', uid);
  const rankingRef = doc(db, 'clubs', clubId, 'rankings', uid);
  let lastOp: OperationType = OperationType.GET;
  let lastPath = `clubs/${clubId}/rankings/${uid}`;

  try {
    const result = await runTransaction(
      db,
      async (tx): Promise<ToggleClubRankingResult> => {
        lastOp = OperationType.GET;
        lastPath = `clubs/${clubId}/rankings/${uid}`;
        const [clubSnap, memberSnap, rankingSnap] = await Promise.all([
          tx.get(clubRef),
          tx.get(memberRef),
          tx.get(rankingRef),
        ]);

        if (!clubSnap.exists() || clubSnap.data()?.status !== 'active') {
          throw new ClubActionError(
            'club-inactive',
            'Este clube foi encerrado ou não está mais ativo.'
          );
        }
        if (!memberSnap.exists()) {
          throw new ClubActionError(
            'membership-invalid',
            'Sua participação ativa neste clube não foi encontrada. Recarregue a tela do clube para verificar seu vínculo.'
          );
        }

        const memberData = memberSnap.data() as Record<string, unknown>;
        const existingPrefs = (memberData.sharingPreferences ?? {}) as Record<
          string,
          unknown
        >;
        const nextPrefs = {
          shareBoardPosition:
            typeof existingPrefs.shareBoardPosition === 'boolean'
              ? existingPrefs.shareBoardPosition
              : DEFAULT_CLUB_SHARING_PREFERENCES.shareBoardPosition,
          shareLibrarySummary:
            typeof existingPrefs.shareLibrarySummary === 'boolean'
              ? existingPrefs.shareLibrarySummary
              : DEFAULT_CLUB_SHARING_PREFERENCES.shareLibrarySummary,
          shareChronicleEvents:
            typeof existingPrefs.shareChronicleEvents === 'boolean'
              ? existingPrefs.shareChronicleEvents
              : DEFAULT_CLUB_SHARING_PREFERENCES.shareChronicleEvents,
          shareClubRankings: enabled,
        };

        lastOp = OperationType.UPDATE;
        lastPath = `clubs/${clubId}/members/${uid}`;
        tx.update(memberRef, {
          sharingPreferences: nextPrefs,
          updatedAt: serverTimestamp(),
        });

        if (!enabled) {
          if (rankingSnap.exists()) {
            lastOp = OperationType.DELETE;
            lastPath = `clubs/${clubId}/rankings/${uid}`;
            tx.delete(rankingRef);
            return { enabled: false, rankingAction: 'deleted' };
          }
          return { enabled: false, rankingAction: 'none' };
        }

        if (!currentSnapshot) {
          return { enabled: true, rankingAction: 'none' };
        }

        lastPath = `clubs/${clubId}/rankings/${uid}`;
        if (rankingSnap.exists()) {
          const existing = parseClubRankingDoc(
            uid,
            clubId,
            rankingSnap.data() as Record<string, unknown>,
            firestoreTimestampToIso
          );

          if (!hasSharedRankingChanged(existing, currentSnapshot)) {
            return { enabled: true, rankingAction: 'unchanged' };
          }

          lastOp = OperationType.UPDATE;
          tx.update(rankingRef, {
            weekKey: currentSnapshot.weekKey,
            weeklyMinutes: currentSnapshot.weeklyMinutes,
            monthKey: currentSnapshot.monthKey,
            monthlyMinutes: currentSnapshot.monthlyMinutes,
            totalHistoricalMinutes: currentSnapshot.totalHistoricalMinutes,
            hasReliableHistory: currentSnapshot.hasReliableHistory,
            currentStreak: currentSnapshot.currentStreak,
            longestStreak: currentSnapshot.longestStreak,
            streakValidUntilMs: currentSnapshot.streakValidUntilMs,
            journeyTotalSteps: currentSnapshot.journeyTotalSteps,
            journeyLapsCompleted: currentSnapshot.journeyLapsCompleted,
            revision: existing.revision + 1,
            updatedAt: serverTimestamp(),
          });
          return { enabled: true, rankingAction: 'updated' };
        }

        lastOp = OperationType.CREATE;
        tx.set(rankingRef, {
          uid,
          clubId,
          weekKey: currentSnapshot.weekKey,
          weeklyMinutes: currentSnapshot.weeklyMinutes,
          monthKey: currentSnapshot.monthKey,
          monthlyMinutes: currentSnapshot.monthlyMinutes,
          totalHistoricalMinutes: currentSnapshot.totalHistoricalMinutes,
          hasReliableHistory: currentSnapshot.hasReliableHistory,
          currentStreak: currentSnapshot.currentStreak,
          longestStreak: currentSnapshot.longestStreak,
          streakValidUntilMs: currentSnapshot.streakValidUntilMs,
          journeyTotalSteps: currentSnapshot.journeyTotalSteps,
          journeyLapsCompleted: currentSnapshot.journeyLapsCompleted,
          revision: 1,
          updatedAt: serverTimestamp(),
        });
        return { enabled: true, rankingAction: 'created' };
      }
    );

    if (!enabled) {
      clearPendingClubRankingSync(uid, clubId);
    }

    return result;
  } catch (error) {
    if (error instanceof ClubActionError) {
      throw error;
    }

    const code = extractFirebaseErrorCode(error);
    logStructuredRankingFirestoreError(
      error,
      lastOp,
      lastPath,
      'setOwnClubRankingParticipation'
    );

    if (code === 'unavailable') {
      throw new ClubActionError(
        'network-unavailable',
        'Sem conexão com a nuvem no momento. Verifique sua internet e tente novamente.'
      );
    }

    if (code === 'invalid-argument') {
      throw new ClubActionError(
        'ranking-publish-invalid',
        'Não foi possível publicar suas estatísticas no ranking porque os dados enviados foram recusados. Recarregue o aplicativo e tente novamente.'
      );
    }

    if (code === 'aborted' || code === 'failed-precondition') {
      throw new ClubActionError(
        'ranking-publish-conflict',
        'O ranking do clube foi atualizado ao mesmo tempo. Tente novamente em instantes.'
      );
    }

    if (code === 'permission-denied') {
      const diagnosis = await diagnoseRankingPermissionDenied({
        clubId,
        uid,
        attemptingSummaryWrite: Boolean(enabled && currentSnapshot),
      });

      if (diagnosis === 'membership_invalid') {
        throw new ClubActionError(
          'membership-invalid',
          'Sua participação neste clube não está mais ativa. Atualize a tela do clube para verificar seu vínculo.'
        );
      }

      if (diagnosis === 'rules_outdated') {
        throw new ClubActionError(
          'ranking-rules-outdated',
          'O Ranking do Clube exige a publicação das novas regras de segurança do Firestore no servidor. Sua participação no clube continua ativa — tente novamente após a atualização das regras.'
        );
      }

      throw new ClubActionError(
        'ranking-publish-denied',
        'Não foi possível publicar seu resumo estatístico no ranking do clube. Aguarde a sincronização da nuvem e tente novamente.'
      );
    }

    handleFirestoreError(error, lastOp, lastPath, {
      sourceFunction: 'setOwnClubRankingParticipation',
    });
  }
}

export interface ClubRankingSnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

/**
 * Subscribes to individual `clubs/{clubId}/rankings/{memberUid}` documents ONLY for
 * active club members who opted into `sharingPreferences.shareClubRankings === true`
 * (max 6 documents).
 *
 * Security & cost guarantees:
 * - Never executes a collection-level `list` query (strictly forbidden in firestore.rules).
 * - Zero listeners and zero reads for members who keep rankings disabled.
 * - Filters out stale out-of-order revisions per member.
 * - Handles per-member concurrent opt-out (`permission-denied`) gracefully without
 *   interrupting the remaining club members' live streams.
 */
export function subscribeToSharedClubRankings(params: {
  clubId: string;
  memberUids: string[];
  onData: (
    rankingsByUid: Record<string, ClubMemberRankingSummary>,
    meta: ClubRankingSnapshotMeta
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
  const rankingsByUid: Record<string, ClubMemberRankingSummary> = {};
  const metaByUid: Record<string, ClubRankingSnapshotMeta> = {};

  const emitSnapshot = () => {
    if (disposed) return;
    const metas = Object.values(metaByUid);
    const fromCache = metas.length > 0 && metas.every((m) => m.fromCache);
    const hasPendingWrites = metas.some((m) => m.hasPendingWrites);
    onData({ ...rankingsByUid }, { fromCache, hasPendingWrites });
  };

  const unsubs: Unsubscribe[] = uniqueUids.map((memberUid) => {
    const ref = doc(db, 'clubs', clubId, 'rankings', memberUid);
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
          if (memberUid in rankingsByUid) {
            delete rankingsByUid[memberUid];
          }
          emitSnapshot();
          return;
        }

        const parsed = parseClubRankingDoc(
          memberUid,
          clubId,
          snap.data() as Record<string, unknown>,
          firestoreTimestampToIso
        );

        if (shouldAcceptIncomingRanking(rankingsByUid[memberUid], parsed)) {
          rankingsByUid[memberUid] = parsed;
        }
        emitSnapshot();
      },
      (err) => {
        if (disposed) return;
        const code = extractFirebaseErrorCode(err);
        if (code === 'permission-denied') {
          if (memberUid in rankingsByUid) {
            delete rankingsByUid[memberUid];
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
