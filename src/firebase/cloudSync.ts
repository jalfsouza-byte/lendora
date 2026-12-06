import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  CURRENT_SAVE_VERSION,
  completeOnboarding,
  createDefaultSaveData,
  mergeLocalAndCloudSaves,
  migrateSaveData,
} from '@/src/engine/gameEngine';
import {
  getLocalGuestClaimedMeta,
  getLocalSaveFingerprint,
  getMergedLocalFingerprintForUid,
  markLocalFingerprintMergedForUid,
  markLocalGuestClaimedByUid,
  savePreCloudMigrationBackup,
  savePreImportBackupPair,
} from '@/src/storage/persistence';
import type {
  CloudAuthUser,
  CloudLocalConflict,
  GameSaveData,
  PawnId,
} from '@/src/types/game';
import {
  auth,
  db,
  extractFirebaseErrorCode,
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  auditFirestoreUserDocRules,
  buildStructuralDocSummary,
  redactPotentialPii,
  type CloudSyncDiagnosticReport,
} from './cloudSyncDiagnostics';
import {
  buildUserCloudPayload,
  estimateCloudPayloadBytes,
  resolveOptionalPhotoUrl,
  resolveSafeDisplayName,
  sanitizeGameSaveForCloud,
} from './payloadSanitizer';
import {
  hasSubstantiveProgress,
  hasUnmergedSubstantiveProgress,
  prepareSaveForCloudImport,
} from './cloudImport';

export interface CloudAuthError extends Error {
  code?: string;
  canFallbackToRedirect?: boolean;
}

export function createCloudAuthError(
  message: string,
  code?: string,
  canFallbackToRedirect = false
): CloudAuthError {
  const err = new Error(message) as CloudAuthError;
  err.code = code;
  err.canFallbackToRedirect = canFallbackToRedirect;
  return err;
}

export function toCloudAuthUser(fbUser: User): CloudAuthUser {
  return {
    uid: fbUser.uid,
    displayName:
      (fbUser.displayName || fbUser.email?.split('@')[0] || 'Leitor Aventureiro')
        .trim()
        .slice(0, 80),
    email: fbUser.email,
    photoURL: fbUser.photoURL,
    emailVerified: Boolean(fbUser.emailVerified),
  };
}

export function subscribeToAuthChanges(
  callback: (user: CloudAuthUser | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, (fbUser) => {
    callback(fbUser ? toCloudAuthUser(fbUser) : null);
  });
}

export function mapAuthError(error: unknown): CloudAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/popup-closed-by-user') {
    return createCloudAuthError('Login cancelado antes da conclusão.', code);
  }
  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return createCloudAuthError(
      'O navegador bloqueou ou não suportou a janela de login do Google. Permita popups ou use a opção de login por redirecionamento.',
      code,
      true
    );
  }
  if (code === 'auth/unauthorized-domain') {
    return createCloudAuthError(
      'Este domínio ainda não está autorizado no Firebase Authentication para login com Google.',
      code
    );
  }
  if (code === 'auth/network-request-failed') {
    return createCloudAuthError(
      'Sem conexão com a internet para autenticar com o Google. Tente novamente quando estiver online.',
      code
    );
  }
  if (code === 'auth/too-many-requests') {
    return createCloudAuthError(
      'Muitas tentativas de login em sequência. Aguarde alguns instantes e tente novamente.',
      code
    );
  }
  if (code === 'auth/user-disabled') {
    return createCloudAuthError(
      'Esta conta está desativada no Firebase Authentication.',
      code
    );
  }

  return createCloudAuthError(
    error instanceof Error
      ? error.message
      : 'Não foi possível conectar com sua conta Google.',
    code || undefined
  );
}

export async function signInWithGooglePopup(): Promise<CloudAuthUser> {
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    if (!credential.user.emailVerified) {
      throw createCloudAuthError(
        'Sua conta Google precisa ter um e-mail verificado para sincronizar na nuvem.',
        'auth/email-not-verified'
      );
    }
    return toCloudAuthUser(credential.user);
  } catch (error: unknown) {
    throw mapAuthError(error);
  }
}

/**
 * Fallback flow for mobile browsers or strict popup blockers.
 * Note: requires the active domain to be authorized in Firebase Auth settings.
 */
export async function signInWithGoogleRedirect(): Promise<void> {
  try {
    await signInWithRedirect(auth, googleProvider);
  } catch (error: unknown) {
    throw mapAuthError(error);
  }
}

export async function completeGoogleRedirectIfPending(): Promise<{
  user: CloudAuthUser | null;
  error?: CloudAuthError;
}> {
  try {
    const result = await getRedirectResult(auth);
    if (!result?.user) {
      return { user: null };
    }
    if (!result.user.emailVerified) {
      return {
        user: null,
        error: createCloudAuthError(
          'Sua conta Google precisa ter um e-mail verificado para sincronizar na nuvem.',
          'auth/email-not-verified'
        ),
      };
    }
    return { user: toCloudAuthUser(result.user) };
  } catch (error: unknown) {
    return { user: null, error: mapAuthError(error) };
  }
}

export async function signOutFromGoogle(): Promise<void> {
  await signOut(auth);
}

const ALLOWED_USER_CLOUD_KEYS = new Set([
  'uid',
  'displayName',
  'photoURL',
  'saveVersion',
  'revision',
  'migratedFromLocal',
  'saveData',
  'createdAt',
  'updatedAt',
]);

function isFirestoreTimestampLike(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { toMillis?: unknown; seconds?: unknown };
  return (
    typeof candidate.toMillis === 'function' ||
    typeof candidate.seconds === 'number'
  );
}

function needsCanonicalDocRewrite(
  rawCloud: Record<string, unknown>,
  uid: string
): boolean {
  if (
    !('revision' in rawCloud) ||
    typeof rawCloud.revision !== 'number' ||
    rawCloud.revision < 1
  ) {
    return true;
  }
  if (
    typeof rawCloud.saveVersion !== 'number' ||
    rawCloud.saveVersion < 5
  ) {
    return true;
  }
  if (rawCloud.uid !== uid) {
    return true;
  }
  if (typeof rawCloud.migratedFromLocal !== 'boolean') {
    return true;
  }
  if (!isFirestoreTimestampLike(rawCloud.createdAt)) {
    return true;
  }
  if ('photoURL' in rawCloud && rawCloud.photoURL !== null) {
    const valid = resolveOptionalPhotoUrl(
      typeof rawCloud.photoURL === 'string' ? rawCloud.photoURL : undefined
    );
    if (!valid) {
      return true;
    }
  }
  for (const key of Object.keys(rawCloud)) {
    if (!ALLOWED_USER_CLOUD_KEYS.has(key)) {
      return true;
    }
  }
  return false;
}

export function parseCloudRevision(rawDoc: { revision?: unknown } | undefined): number {
  const rev = Number(rawDoc?.revision);
  return Number.isInteger(rev) && rev >= 1 ? rev : 0;
}

export function computeNextCloudRevision(rawDoc: { revision?: unknown } | undefined): number {
  const current = parseCloudRevision(rawDoc);
  return current >= 1 ? current + 1 : 1;
}

function buildDiagnosticForError(params: {
  error: unknown;
  sourceFunction: string;
  operationType: OperationType;
  branch: string;
  uid: string;
  emailVerified: boolean;
  docExisted: boolean | null;
  existingDoc?: Record<string, unknown>;
  incomingDoc?: Record<string, unknown>;
  incomingCreatedAtIsServerTime?: boolean;
}): CloudSyncDiagnosticReport {
  const {
    error,
    sourceFunction,
    operationType,
    branch,
    uid,
    emailVerified,
    docExisted,
    existingDoc,
    incomingDoc,
    incomingCreatedAtIsServerTime = false,
  } = params;

  const auditOp: 'get' | 'create' | 'update' =
    operationType === OperationType.GET
      ? 'get'
      : operationType === OperationType.CREATE
      ? 'create'
      : 'update';

  const audit = auditFirestoreUserDocRules({
    op: auditOp,
    auth: auth.currentUser
      ? {
          uid: auth.currentUser.uid,
          emailVerified: Boolean(auth.currentUser.emailVerified),
        }
      : { uid, emailVerified },
    userId: uid,
    existing: existingDoc,
    incoming: incomingDoc,
    incomingCreatedAtIsServerTime,
    incomingUpdatedAtIsServerTime: true,
  });

  const payloadBytes = incomingDoc
    ? estimateCloudPayloadBytes(incomingDoc)
    : undefined;

  const firebaseCode = extractFirebaseErrorCode(error);
  const existingSummary = existingDoc
    ? buildStructuralDocSummary(existingDoc, uid)
    : undefined;
  const incomingSummary = incomingDoc
    ? buildStructuralDocSummary(incomingDoc, uid, payloadBytes)
    : undefined;

  const probableCauseHint =
    firebaseCode === 'permission-denied' &&
    audit.failedChecks.length === 0 &&
    existingSummary?.saveVersion === 5 &&
    incomingSummary?.saveVersion === 6
      ? 'Auditoria local v5/v6 aprovada sem violações. O banco Firestore nomeado provavelmente ainda está com regras v5 publicadas (rejeitando saveVersion=6).'
      : undefined;

  return {
    timestamp: new Date().toISOString(),
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIREBASE_DATABASE_ID,
    sourceFunction,
    operationType,
    firebaseCode,
    errorMessage: redactPotentialPii(
      error instanceof Error ? error.message : String(error)
    ),
    pathTemplate: 'users/{uid}',
    branch,
    docExisted,
    authUidValid: /^[a-zA-Z0-9_-]{1,128}$/.test(uid),
    authEmailVerified: Boolean(auth.currentUser?.emailVerified ?? emailVerified),
    ...(existingSummary ? { existingSummary } : {}),
    ...(incomingSummary ? { incomingSummary } : {}),
    failedRuleChecks: audit.failedChecks,
    ...(probableCauseHint ? { probableCauseHint } : {}),
  };
}

/**
 * Produces a deterministic canonical key for a sanitized save so redundant
 * Firestore writes are skipped cleanly.
 */
export function getCloudSyncStateKey(saveData: GameSaveData, uid: string): string {
  const sanitized = sanitizeGameSaveForCloud(saveData, uid);
  return JSON.stringify(sanitized);
}

export type BootstrapDecision =
  | {
      action: 'create_empty_cloud';
    }
  | {
      action: 'use_cloud';
      cloudSave: GameSaveData;
      cloudRevision: number;
      migratedFromLocal: boolean;
    }
  | {
      action: 'prompt_user';
      conflict: CloudLocalConflict;
    };

/**
 * Pure decision function for first-login / session-bootstrap migration logic.
 * Never overwrites valid local or remote progress silently.
 */
export function decideBootstrapAction(params: {
  user: CloudAuthUser;
  cloudDocExists: boolean;
  cloudSave: GameSaveData | null;
  cloudMigratedFromLocal: boolean;
  cloudRevision: number;
  localSave: GameSaveData | null;
  alreadyHandledFingerprint: string | null;
  localClaimedByOtherUid: boolean;
}): BootstrapDecision {
  const {
    user,
    cloudDocExists,
    cloudSave,
    cloudMigratedFromLocal,
    cloudRevision,
    localSave,
    alreadyHandledFingerprint,
    localClaimedByOtherUid,
  } = params;

  const normalizedLocal =
    localSave && hasSubstantiveProgress(localSave) ? localSave : null;
  const localFingerprint = normalizedLocal
    ? getLocalSaveFingerprint(normalizedLocal)
    : null;
  const localEligibleForOffer = Boolean(
    normalizedLocal &&
      localFingerprint &&
      !localClaimedByOtherUid &&
      alreadyHandledFingerprint !== localFingerprint
  );

  if (!cloudDocExists || !cloudSave) {
    if (localEligibleForOffer && normalizedLocal && localFingerprint) {
      return {
        action: 'prompt_user',
        conflict: {
          kind: 'import_offer',
          user,
          cloudSave: createDefaultSaveData(user.uid),
          localSave: normalizedLocal,
          localFingerprint,
          cloudMigratedFromLocal: false,
          cloudDocExists: false,
          cloudRevision: 0,
        },
      };
    }
    return { action: 'create_empty_cloud' };
  }

  const cloudHasProgress = hasSubstantiveProgress(cloudSave);

  if (
    localEligibleForOffer &&
    normalizedLocal &&
    localFingerprint &&
    hasUnmergedSubstantiveProgress(cloudSave, normalizedLocal)
  ) {
    return {
      action: 'prompt_user',
      conflict: {
        kind: !cloudHasProgress && !cloudMigratedFromLocal ? 'import_offer' : 'conflict',
        user,
        cloudSave,
        localSave: normalizedLocal,
        localFingerprint,
        cloudMigratedFromLocal,
        cloudDocExists: true,
        cloudRevision,
      },
    };
  }

  return {
    action: 'use_cloud',
    cloudSave,
    cloudRevision,
    migratedFromLocal: cloudMigratedFromLocal,
  };
}

export type BootstrapCloudResult =
  | {
      status: 'ready';
      saveData: GameSaveData;
      revision: number;
      migratedFromLocal: boolean;
      migratedNow: boolean;
    }
  | {
      status: 'conflict';
      conflict: CloudLocalConflict;
    };

async function ensurePrivateAccountDoc(user: CloudAuthUser): Promise<void> {
  if (!user.email || user.email.length < 3 || user.email.length > 160) {
    return;
  }
  const privateDocRef = doc(db, 'users', user.uid, 'private', 'account');
  try {
    await runTransaction(db, async (tx) => {
      const privateSnap = await tx.get(privateDocRef);
      if (!privateSnap.exists()) {
        tx.set(privateDocRef, {
          uid: user.uid,
          email: user.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (privateSnap.data()?.email !== user.email) {
        tx.update(privateDocRef, {
          email: user.email,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    // Non-blocking: private account email metadata must never block game save sync
    console.warn(
      'Private account metadata sync skipped:',
      error instanceof Error ? error.message : String(error)
    );
  }
}

/**
 * Inspects cloud state safely on login.
 * - Creates a pre-cloud local backup before offering any migration/merge.
 * - Never performs localStorage side effects inside Firestore transaction callbacks.
 * - Never overwrites valid local or remote progress silently.
 */
/**
 * Builds the initial `GameSaveData` v6 for a Google account without a prior cloud save.
 * When `autoOnboard` is true (default for "Entrar com Google"), completes onboarding
 * automatically using `user.displayName || 'Explorador'` and the default v6 mascot/title
 * so the reader enters the board directly without an intermediate setup screen.
 */
export function buildInitialGoogleAccountSave(
  user: Pick<CloudAuthUser, 'uid' | 'displayName'>,
  options?: { autoOnboard?: boolean }
): GameSaveData {
  const autoOnboard = options?.autoOnboard ?? true;
  const defaultSave = createDefaultSaveData(user.uid);
  const resolvedName =
    (user.displayName || '').trim().slice(0, 80) || 'Explorador';
  const baseSave: GameSaveData = {
    ...defaultSave,
    profile: {
      ...defaultSave.profile,
      id: user.uid,
      name: resolvedName,
    },
  };
  if (!autoOnboard) {
    return baseSave;
  }
  return completeOnboarding(baseSave, {
    name: resolvedName,
    readerTitle: baseSave.profile.readerTitle,
    pawnId: baseSave.profile.pawnId,
  });
}

/**
 * Ensures an existing Google cloud save with `onboarded: false` is auto-completed
 * using `user.displayName || 'Explorador'` and default profile fields so "Entrar com Google"
 * never stops at the intermediate Explorer Setup screen.
 */
export function ensureAutoOnboardedGoogleSave(
  saveData: GameSaveData,
  user: Pick<CloudAuthUser, 'uid' | 'displayName'>,
  fallbackPawnId?: PawnId
): { saveData: GameSaveData; didAutoOnboard: boolean } {
  if (saveData.onboarded) {
    return { saveData, didAutoOnboard: false };
  }
  const existingName = saveData.profile.name?.trim();
  const resolvedName =
    existingName && existingName !== 'Leitor Aventureiro'
      ? existingName.slice(0, 80)
      : (user.displayName || '').trim().slice(0, 80) || 'Explorador';
  return {
    saveData: completeOnboarding(saveData, {
      name: resolvedName,
      readerTitle: saveData.profile.readerTitle || 'Viajante de Histórias',
      pawnId: fallbackPawnId ?? saveData.profile.pawnId ?? 'owl',
    }),
    didAutoOnboard: true,
  };
}

export async function bootstrapUserCloudSession(
  user: CloudAuthUser,
  localSave: GameSaveData | null,
  options?: { autoOnboard?: boolean }
): Promise<BootstrapCloudResult> {
  const autoOnboard = options?.autoOnboard ?? true;
  const userPath = `users/${user.uid}`;
  const userDocRef = doc(db, 'users', user.uid);

  const alreadyHandledFingerprint = getMergedLocalFingerprintForUid(user.uid);
  const claimedMeta = getLocalGuestClaimedMeta();
  const currentLocalFingerprint = localSave
    ? getLocalSaveFingerprint(localSave)
    : null;
  const localClaimedByOtherUid = Boolean(
    claimedMeta &&
      currentLocalFingerprint &&
      claimedMeta.fingerprint === currentLocalFingerprint &&
      claimedMeta.uid !== user.uid
  );

  // Create an untouched local backup before any cloud inspection/migration can occur
  if (localSave && hasSubstantiveProgress(localSave) && !localClaimedByOtherUid) {
    savePreCloudMigrationBackup(user.uid, localSave);
  }

  let currentOp: OperationType = OperationType.GET;
  let currentBranch = 'read';
  let docExisted: boolean | null = null;
  let capturedExisting: Record<string, unknown> | undefined;
  let capturedIncoming: Record<string, unknown> | undefined;
  let createdAtIsServerTime = false;

  try {
    // Step 1: Read-only server fetch avoids unnecessary write-transaction locks on existing accounts
    const initialSnap = await getDocFromServer(userDocRef);
    docExisted = initialSnap.exists();
    const initialRaw = initialSnap.exists()
      ? (initialSnap.data() as Record<string, unknown> & {
          saveData?: Partial<GameSaveData>;
          migratedFromLocal?: boolean;
          revision?: number;
        })
      : undefined;
    capturedExisting = initialRaw;

    const initialCloudSave = initialRaw
      ? migrateSaveData(initialRaw.saveData || {}, user.uid)
      : null;
    const initialDecision = decideBootstrapAction({
      user,
      cloudDocExists: initialSnap.exists(),
      cloudSave: initialCloudSave,
      cloudMigratedFromLocal: Boolean(initialRaw?.migratedFromLocal),
      cloudRevision: parseCloudRevision(initialRaw),
      localSave,
      alreadyHandledFingerprint,
      localClaimedByOtherUid,
    });

    if (initialDecision.action === 'prompt_user') {
      return {
        status: 'conflict' as const,
        conflict: initialDecision.conflict,
      };
    }

    if (initialDecision.action === 'use_cloud') {
      void ensurePrivateAccountDoc(user);
      return {
        status: 'ready' as const,
        saveData: initialDecision.cloudSave,
        revision: initialDecision.cloudRevision,
        migratedFromLocal: initialDecision.migratedFromLocal,
        migratedNow: false,
      };
    }

    // Step 2: Atomic transaction ONLY when creating a brand-new empty cloud save
    currentOp = OperationType.CREATE;
    currentBranch = 'create';
    const result = await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userDocRef);
      docExisted = userSnap.exists();

      const rawCloud = userSnap.exists()
        ? (userSnap.data() as Record<string, unknown> & {
            saveData?: Partial<GameSaveData>;
            migratedFromLocal?: boolean;
            revision?: number;
          })
        : undefined;
      capturedExisting = rawCloud;

      const cloudSave = rawCloud
        ? migrateSaveData(rawCloud.saveData || {}, user.uid)
        : null;
      const cloudRevision = parseCloudRevision(rawCloud);
      const cloudMigrated = Boolean(rawCloud?.migratedFromLocal);

      const decision = decideBootstrapAction({
        user,
        cloudDocExists: userSnap.exists(),
        cloudSave,
        cloudMigratedFromLocal: cloudMigrated,
        cloudRevision,
        localSave,
        alreadyHandledFingerprint,
        localClaimedByOtherUid,
      });

      if (decision.action === 'prompt_user') {
        return {
          status: 'conflict' as const,
          conflict: decision.conflict,
        };
      }

      if (decision.action === 'create_empty_cloud') {
        const initialSave = buildInitialGoogleAccountSave(user, {
          autoOnboard,
        });
        const payload = buildUserCloudPayload({
          user,
          saveData: initialSave,
          migratedFromLocal: false,
          revision: 1,
        });
        const docToWrite = {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        capturedIncoming = docToWrite as unknown as Record<string, unknown>;
        createdAtIsServerTime = true;

        tx.set(userDocRef, docToWrite);

        return {
          status: 'ready' as const,
          saveData: payload.saveData,
          revision: 1,
          migratedFromLocal: false,
          migratedNow: false,
        };
      }

      return {
        status: 'ready' as const,
        saveData: decision.cloudSave,
        revision: decision.cloudRevision,
        migratedFromLocal: decision.migratedFromLocal,
        migratedNow: false,
      };
    });

    if (result.status === 'ready') {
      void ensurePrivateAccountDoc(user);
    }

    return result;
  } catch (error) {
    const diagnostic = buildDiagnosticForError({
      error,
      sourceFunction: 'bootstrapUserCloudSession',
      operationType: currentOp,
      branch: currentBranch,
      uid: user.uid,
      emailVerified: user.emailVerified,
      docExisted,
      existingDoc: capturedExisting,
      incomingDoc: capturedIncoming,
      incomingCreatedAtIsServerTime: createdAtIsServerTime,
    });
    console.warn('Cloud sync diagnostic:', JSON.stringify(diagnostic));
    handleFirestoreError(error, currentOp, userPath, {
      sourceFunction: 'bootstrapUserCloudSession',
      diagnostic,
    });
  }
}

export type ExplicitCloudImportResult =
  | {
      status: 'imported';
      saveData: GameSaveData;
      revision: number;
      migratedFromLocal: boolean;
      mode: 'full_import_into_empty_cloud' | 'merged_with_cloud';
      serverVerified: boolean;
    }
  | {
      status: 'concurrent_conflict';
      remoteSave: GameSaveData;
      remoteRevision: number;
      remoteMigratedFromLocal: boolean;
    }
  | {
      status: 'conflict_requires_confirmation';
      remoteSave: GameSaveData;
      remoteRevision: number;
      remoteMigratedFromLocal: boolean;
    };

/**
 * Explicit, transactional, server-verified import of a local save or validated
 * JSON backup into the authenticated user's Firestore document.
 *
 * Guarantees:
 * - Saves non-destructive local AND remote backups BEFORE writing to Firestore.
 * - Preserves complete imported progress when the remote cloud doc is empty
 *   (even if remote has `onboarded: true` and `revision >= 2`).
 * - Requires explicit conflict-merge consent when remote also has substantive progress.
 * - Guards against concurrent edits via `expectedRevision`.
 * - Confirms persistence by reading back the document from Firestore server
 *   (`getDocFromServer`) before reporting success.
 */
export async function importSaveIntoCloudAccount(params: {
  user: CloudAuthUser;
  candidateSave: GameSaveData;
  expectedRevision?: number;
  allowConflictMerge: boolean;
  markLocalFingerprint?: string | null;
}): Promise<ExplicitCloudImportResult> {
  const {
    user,
    candidateSave,
    expectedRevision = 0,
    allowConflictMerge,
    markLocalFingerprint = null,
  } = params;
  const userPath = `users/${user.uid}`;
  const userDocRef = doc(db, 'users', user.uid);
  const sanitizedCandidate = sanitizeGameSaveForCloud(candidateSave, user.uid);

  let writeOpType: OperationType = OperationType.GET;
  let currentBranch = 'import_preflight';
  let docExisted: boolean | null = null;
  let capturedExisting: Record<string, unknown> | undefined;
  let capturedIncoming: Record<string, unknown> | undefined;
  let createdAtIsServerTime = false;

  try {
    // Step 1: Read latest server snapshot outside transaction so backups are saved safely before writing
    const preSnap = await getDocFromServer(userDocRef);
    const preRaw = preSnap.exists()
      ? (preSnap.data() as Record<string, unknown> & {
          saveData?: Partial<GameSaveData>;
        })
      : undefined;
    const preRemoteSave = preRaw?.saveData
      ? migrateSaveData(preRaw.saveData, user.uid)
      : null;

    savePreImportBackupPair(user.uid, sanitizedCandidate, preRemoteSave);

    // Step 2: Atomic revision-checked transaction
    writeOpType = OperationType.UPDATE;
    currentBranch = 'import_transaction';
    const txOutcome = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userDocRef);
      docExisted = snap.exists();

      if (!snap.exists()) {
        writeOpType = OperationType.CREATE;
        currentBranch = 'import_create';
        const prepared = prepareSaveForCloudImport({
          cloudSave: null,
          candidateSave: sanitizedCandidate,
          targetUid: user.uid,
          fallbackDisplayName: user.displayName,
        });
        const payload = buildUserCloudPayload({
          user,
          saveData: prepared.saveData,
          migratedFromLocal: true,
          revision: 1,
        });
        const docToWrite = {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        capturedExisting = undefined;
        capturedIncoming = docToWrite as unknown as Record<string, unknown>;
        createdAtIsServerTime = true;
        tx.set(userDocRef, docToWrite);
        return {
          status: 'committed' as const,
          saveData: payload.saveData,
          revision: 1,
          migratedFromLocal: true,
          mode: prepared.mode,
        };
      }

      writeOpType = OperationType.UPDATE;
      const rawCloud = snap.data() as Record<string, unknown> & {
        saveData?: Partial<GameSaveData>;
        migratedFromLocal?: boolean;
        revision?: number;
        saveVersion?: number;
        createdAt?: unknown;
      };
      capturedExisting = rawCloud;

      const serverRevision = parseCloudRevision(rawCloud);
      const serverMigrated = Boolean(rawCloud.migratedFromLocal);
      const latestCloud = migrateSaveData(rawCloud.saveData || {}, user.uid);
      const remoteHasProgress = hasSubstantiveProgress(latestCloud);

      if (expectedRevision > 0 && serverRevision > expectedRevision) {
        return {
          status: 'concurrent_conflict' as const,
          remoteSave: latestCloud,
          remoteRevision: serverRevision,
          remoteMigratedFromLocal: serverMigrated,
        };
      }

      if (remoteHasProgress && !allowConflictMerge) {
        return {
          status: 'conflict_requires_confirmation' as const,
          remoteSave: latestCloud,
          remoteRevision: serverRevision,
          remoteMigratedFromLocal: serverMigrated,
        };
      }

      const prepared = prepareSaveForCloudImport({
        cloudSave: latestCloud,
        candidateSave: sanitizedCandidate,
        targetUid: user.uid,
        fallbackDisplayName: user.displayName,
      });

      const nextRevision = computeNextCloudRevision(rawCloud);
      const isLegacyDoc = needsCanonicalDocRewrite(rawCloud, user.uid);
      currentBranch = isLegacyDoc
        ? 'import_legacy_set'
        : rawCloud.saveVersion === 5
        ? 'import_v5_to_v6_update'
        : 'import_update';
      const targetMigratedFromLocal = true;

      const payload = buildUserCloudPayload({
        user,
        saveData: prepared.saveData,
        migratedFromLocal: targetMigratedFromLocal,
        revision: nextRevision,
      });

      if (isLegacyDoc) {
        const hasValidCreatedAt = isFirestoreTimestampLike(rawCloud.createdAt);
        createdAtIsServerTime = !hasValidCreatedAt;
        const docToWrite = {
          ...payload,
          createdAt: hasValidCreatedAt ? rawCloud.createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        capturedIncoming = docToWrite as unknown as Record<string, unknown>;
        tx.set(userDocRef, docToWrite);
      } else {
        createdAtIsServerTime = false;
        const updateFields: Record<string, unknown> = {
          displayName: payload.displayName,
          ...(payload.photoURL ? { photoURL: payload.photoURL } : {}),
          saveVersion: payload.saveVersion,
          revision: nextRevision,
          saveData: payload.saveData,
          updatedAt: serverTimestamp(),
        };
        if (!serverMigrated) {
          updateFields.migratedFromLocal = true;
        }
        capturedIncoming = {
          ...rawCloud,
          ...updateFields,
        };
        tx.update(userDocRef, updateFields);
      }

      return {
        status: 'committed' as const,
        saveData: payload.saveData,
        revision: nextRevision,
        migratedFromLocal: targetMigratedFromLocal,
        mode: prepared.mode,
      };
    });

    if (txOutcome.status !== 'committed') {
      return txOutcome;
    }

    // Step 3: Post-commit server read confirmation before declaring "Sincronizado"
    writeOpType = OperationType.GET;
    currentBranch = 'import_verify_server_read';
    const verifiedSnap = await getDocFromServer(userDocRef);
    if (!verifiedSnap.exists()) {
      throw new Error(
        'A gravação foi enviada, mas o documento não pôde ser confirmado no servidor.'
      );
    }
    const verifiedRaw = verifiedSnap.data() as {
      saveData?: Partial<GameSaveData>;
      revision?: number;
      migratedFromLocal?: boolean;
    };
    const verifiedRevision = parseCloudRevision(verifiedRaw);
    if (verifiedRevision < txOutcome.revision) {
      throw new Error(
        'A revisão confirmada no servidor está desatualizada. Tente sincronizar novamente.'
      );
    }
    const verifiedSave = verifiedRaw.saveData
      ? migrateSaveData(verifiedRaw.saveData, user.uid)
      : txOutcome.saveData;
    const verifiedMigrated = Boolean(
      verifiedRaw.migratedFromLocal ?? txOutcome.migratedFromLocal
    );

    // Step 4: Local markers updated strictly AFTER server read verification
    if (markLocalFingerprint) {
      markLocalFingerprintMergedForUid(user.uid, markLocalFingerprint);
      markLocalGuestClaimedByUid(user.uid, markLocalFingerprint);
    }
    void ensurePrivateAccountDoc(user);

    return {
      status: 'imported',
      saveData: verifiedSave,
      revision: verifiedRevision,
      migratedFromLocal: verifiedMigrated,
      mode: txOutcome.mode,
      serverVerified: true,
    };
  } catch (error) {
    const diagnostic = buildDiagnosticForError({
      error,
      sourceFunction: 'importSaveIntoCloudAccount',
      operationType: writeOpType,
      branch: currentBranch,
      uid: user.uid,
      emailVerified: user.emailVerified,
      docExisted,
      existingDoc: capturedExisting,
      incomingDoc: capturedIncoming,
      incomingCreatedAtIsServerTime: createdAtIsServerTime,
    });
    console.warn('Cloud sync diagnostic:', JSON.stringify(diagnostic));
    handleFirestoreError(error, writeOpType, userPath, {
      sourceFunction: 'importSaveIntoCloudAccount',
      diagnostic,
    });
  }
}

/**
 * Confirms importing or merging local progress into the user's cloud document.
 * Marks local migration metadata ONLY AFTER the Firestore transaction commits
 * and is verified via server read.
 */
export async function mergeLocalSaveIntoCloud(
  user: CloudAuthUser,
  localSave: GameSaveData
): Promise<{
  saveData: GameSaveData;
  revision: number;
  migratedFromLocal: boolean;
}> {
  const localFingerprint = getLocalSaveFingerprint(localSave);
  const res = await importSaveIntoCloudAccount({
    user,
    candidateSave: localSave,
    allowConflictMerge: true,
    markLocalFingerprint: localFingerprint,
  });

  if (res.status !== 'imported') {
    throw new Error(
      'Outro dispositivo alterou a nuvem durante a importação. Revise o progresso e tente novamente.'
    );
  }

  return {
    saveData: res.saveData,
    revision: res.revision,
    migratedFromLocal: res.migratedFromLocal,
  };
}

/**
 * Confirms keeping the cloud state (or creating a fresh empty cloud save when none exists)
 * without overwriting the local backup. Marks local fingerprint handled ONLY AFTER confirmation.
 */
export async function confirmUseCloudOnly(
  conflict: CloudLocalConflict
): Promise<{ saveData: GameSaveData; revision: number }> {
  const { user } = conflict;
  const userPath = `users/${user.uid}`;
  const userDocRef = doc(db, 'users', user.uid);

  let writeOpType: OperationType = OperationType.GET;
  let currentBranch = 'use_cloud_read';
  let docExisted: boolean | null = null;
  let capturedExisting: Record<string, unknown> | undefined;
  let capturedIncoming: Record<string, unknown> | undefined;
  let createdAtIsServerTime = false;

  try {
    const committed = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userDocRef);
      docExisted = snap.exists();
      if (!snap.exists()) {
        writeOpType = OperationType.CREATE;
        currentBranch = 'use_cloud_create_empty';
        const initialSave = buildInitialGoogleAccountSave(user, {
          autoOnboard: true,
        });
        const payload = buildUserCloudPayload({
          user,
          saveData: initialSave,
          migratedFromLocal: false,
          revision: 1,
        });
        const docToWrite = {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        capturedExisting = undefined;
        capturedIncoming = docToWrite as unknown as Record<string, unknown>;
        createdAtIsServerTime = true;
        tx.set(userDocRef, docToWrite);
        return { saveData: payload.saveData, revision: 1 };
      }

      const rawCloud = snap.data() as Record<string, unknown> & {
        saveData?: Partial<GameSaveData>;
        revision?: number;
      };
      capturedExisting = rawCloud;
      return {
        saveData: migrateSaveData(rawCloud.saveData || {}, user.uid),
        revision: parseCloudRevision(rawCloud),
      };
    });

    markLocalFingerprintMergedForUid(user.uid, conflict.localFingerprint);
    void ensurePrivateAccountDoc(user);
    return committed;
  } catch (error) {
    const diagnostic = buildDiagnosticForError({
      error,
      sourceFunction: 'confirmUseCloudOnly',
      operationType: writeOpType,
      branch: currentBranch,
      uid: user.uid,
      emailVerified: user.emailVerified,
      docExisted,
      existingDoc: capturedExisting,
      incomingDoc: capturedIncoming,
      incomingCreatedAtIsServerTime: createdAtIsServerTime,
    });
    console.warn('Cloud sync diagnostic:', JSON.stringify(diagnostic));
    handleFirestoreError(error, writeOpType, userPath, {
      sourceFunction: 'confirmUseCloudOnly',
      diagnostic,
    });
  }
}

export type CloudSyncWriteResult =
  | {
      status: 'synced';
      saveData: GameSaveData;
      revision: number;
    }
  | {
      status: 'merged_remote';
      saveData: GameSaveData;
      revision: number;
    }
  | {
      status: 'remote_conflict';
      remoteSave: GameSaveData;
      remoteRevision: number;
    };

/**
 * Revision-guarded transactional cloud write.
 * - Prevents stale tabs/devices from silently clobbering newer remote progress.
 * - Automatically reconciles concurrent progression edits via idempotent merge.
 * - Aborts an explicit reset if a newer remote revision exists.
 */
export async function syncSaveToCloud(
  user: CloudAuthUser,
  saveData: GameSaveData,
  options?: { isReset?: boolean; expectedRevision?: number }
): Promise<CloudSyncWriteResult> {
  const userPath = `users/${user.uid}`;
  const userDocRef = doc(db, 'users', user.uid);
  const sanitizedSave = sanitizeGameSaveForCloud(saveData, user.uid);
  const expectedRevision = options?.expectedRevision ?? 0;

  let writeOpType: OperationType = OperationType.UPDATE;
  let currentBranch = options?.isReset ? 'reset_update' : 'update';
  let docExisted: boolean | null = null;
  let capturedExisting: Record<string, unknown> | undefined;
  let capturedIncoming: Record<string, unknown> | undefined;
  let createdAtIsServerTime = false;

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(userDocRef);
      docExisted = snap.exists();

      if (!snap.exists()) {
        writeOpType = OperationType.CREATE;
        currentBranch = 'create';
        const payload = buildUserCloudPayload({
          user,
          saveData: sanitizedSave,
          migratedFromLocal: false,
          revision: 1,
        });
        const docToWrite = {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        capturedExisting = undefined;
        capturedIncoming = docToWrite as unknown as Record<string, unknown>;
        createdAtIsServerTime = true;
        tx.set(userDocRef, docToWrite);
        return {
          status: 'synced' as const,
          saveData: payload.saveData,
          revision: 1,
        };
      }

      writeOpType = OperationType.UPDATE;
      const rawCloud = snap.data() as Record<string, unknown> & {
        saveData?: Partial<GameSaveData>;
        migratedFromLocal?: boolean;
        revision?: number;
        saveVersion?: number;
        createdAt?: unknown;
      };
      capturedExisting = rawCloud;
      const serverRevision = parseCloudRevision(rawCloud);
      const nextRevision = computeNextCloudRevision(rawCloud);
      const latestRemote = migrateSaveData(rawCloud.saveData || {}, user.uid);
      const hasConcurrentRemoteWrite =
        expectedRevision > 0 && serverRevision > expectedRevision;
      const isLegacyDoc = needsCanonicalDocRewrite(rawCloud, user.uid);

      if (options?.isReset) {
        if (hasConcurrentRemoteWrite) {
          return {
            status: 'remote_conflict' as const,
            remoteSave: latestRemote,
            remoteRevision: serverRevision,
          };
        }
        currentBranch = isLegacyDoc ? 'reset_legacy_set' : 'reset_update';
        if (isLegacyDoc) {
          const hasValidCreatedAt = isFirestoreTimestampLike(rawCloud.createdAt);
          createdAtIsServerTime = !hasValidCreatedAt;
          const payload = buildUserCloudPayload({
            user,
            saveData: sanitizedSave,
            migratedFromLocal: Boolean(rawCloud.migratedFromLocal),
            revision: nextRevision,
          });
          const docToWrite = {
            ...payload,
            createdAt: hasValidCreatedAt ? rawCloud.createdAt : serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          capturedIncoming = docToWrite as unknown as Record<string, unknown>;
          tx.set(userDocRef, docToWrite);
        } else {
          createdAtIsServerTime = false;
          const photoURL = resolveOptionalPhotoUrl(user.photoURL);
          const updateFields = {
            displayName: resolveSafeDisplayName(user, sanitizedSave),
            ...(photoURL ? { photoURL } : {}),
            saveData: sanitizedSave,
            saveVersion: CURRENT_SAVE_VERSION,
            revision: nextRevision,
            updatedAt: serverTimestamp(),
          };
          capturedIncoming = {
            ...rawCloud,
            ...updateFields,
          };
          tx.update(userDocRef, updateFields);
        }
        return {
          status: 'synced' as const,
          saveData: sanitizedSave,
          revision: nextRevision,
        };
      }

      const remoteAheadOfIncoming =
        latestRemote.board.totalSteps > sanitizedSave.board.totalSteps ||
        latestRemote.rewardLedger.length > sanitizedSave.rewardLedger.length ||
        latestRemote.processedOperationIds.length >
          sanitizedSave.processedOperationIds.length;
      const shouldMergeWithRemote =
        hasConcurrentRemoteWrite || remoteAheadOfIncoming;

      const finalSave = shouldMergeWithRemote
        ? sanitizeGameSaveForCloud(
            mergeLocalAndCloudSaves(latestRemote, sanitizedSave, user.uid),
            user.uid
          )
        : sanitizedSave;

      currentBranch = isLegacyDoc
        ? 'legacy_set'
        : rawCloud.saveVersion === 5
        ? 'v5_to_v6_update'
        : 'update';

      if (isLegacyDoc) {
        const hasValidCreatedAt = isFirestoreTimestampLike(rawCloud.createdAt);
        createdAtIsServerTime = !hasValidCreatedAt;
        const payload = buildUserCloudPayload({
          user,
          saveData: finalSave,
          migratedFromLocal: Boolean(rawCloud.migratedFromLocal),
          revision: nextRevision,
        });
        const docToWrite = {
          ...payload,
          createdAt: hasValidCreatedAt ? rawCloud.createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        capturedIncoming = docToWrite as unknown as Record<string, unknown>;
        tx.set(userDocRef, docToWrite);
      } else {
        createdAtIsServerTime = false;
        const photoURL = resolveOptionalPhotoUrl(user.photoURL);
        const updateFields = {
          displayName: resolveSafeDisplayName(user, finalSave),
          ...(photoURL ? { photoURL } : {}),
          saveVersion: CURRENT_SAVE_VERSION,
          revision: nextRevision,
          saveData: finalSave,
          updatedAt: serverTimestamp(),
        };
        capturedIncoming = {
          ...rawCloud,
          ...updateFields,
        };
        tx.update(userDocRef, updateFields);
      }

      return {
        status: shouldMergeWithRemote
          ? ('merged_remote' as const)
          : ('synced' as const),
        saveData: finalSave,
        revision: nextRevision,
      };
    });
  } catch (error) {
    const diagnostic = buildDiagnosticForError({
      error,
      sourceFunction: 'syncSaveToCloud',
      operationType: writeOpType,
      branch: currentBranch,
      uid: user.uid,
      emailVerified: user.emailVerified,
      docExisted,
      existingDoc: capturedExisting,
      incomingDoc: capturedIncoming,
      incomingCreatedAtIsServerTime: createdAtIsServerTime,
    });
    console.warn('Cloud sync diagnostic:', JSON.stringify(diagnostic));
    handleFirestoreError(error, writeOpType, userPath, {
      sourceFunction: 'syncSaveToCloud',
      diagnostic,
    });
  }
}

/**
 * Fetches the latest confirmed cloud document directly from Firestore server
 * for explicit recovery after offline errors or manual refresh.
 */
export async function fetchLatestUserCloudSave(
  uid: string
): Promise<{
  saveData: GameSaveData;
  revision: number;
  migratedFromLocal: boolean;
} | null> {
  const userPath = `users/${uid}`;
  const userDocRef = doc(db, 'users', uid);
  try {
    const snap = await getDocFromServer(userDocRef);
    if (!snap.exists()) return null;
    const raw = snap.data() as {
      saveData?: Partial<GameSaveData>;
      revision?: number;
      migratedFromLocal?: boolean;
    };
    if (!raw?.saveData) return null;
    return {
      saveData: migrateSaveData(raw.saveData, uid),
      revision: parseCloudRevision(raw),
      migratedFromLocal: Boolean(raw.migratedFromLocal),
    };
  } catch (error) {
    const diagnostic = buildDiagnosticForError({
      error,
      sourceFunction: 'fetchLatestUserCloudSave',
      operationType: OperationType.GET,
      branch: 'manual_reload_get',
      uid,
      emailVerified: Boolean(auth.currentUser?.emailVerified),
      docExisted: null,
    });
    console.warn('Cloud sync diagnostic:', JSON.stringify(diagnostic));
    handleFirestoreError(error, OperationType.GET, userPath, {
      sourceFunction: 'fetchLatestUserCloudSave',
      diagnostic,
    });
  }
}

export function subscribeToUserCloudSave(
  uid: string,
  onRemoteSave: (payload: { saveData: GameSaveData; revision: number }) => void,
  onSyncError: (error: Error) => void
): Unsubscribe {
  const userPath = `users/${uid}`;
  const userDocRef = doc(db, 'users', uid);

  return onSnapshot(
    userDocRef,
    (snapshot) => {
      if (!snapshot.exists() || snapshot.metadata.hasPendingWrites) {
        return;
      }
      const data = snapshot.data() as {
        saveData?: Partial<GameSaveData>;
        revision?: number;
      };
      if (!data?.saveData) return;
      onRemoteSave({
        saveData: migrateSaveData(data.saveData, uid),
        revision: parseCloudRevision(data),
      });
    },
    (error) => {
      const diagnostic = buildDiagnosticForError({
        error,
        sourceFunction: 'subscribeToUserCloudSave',
        operationType: OperationType.GET,
        branch: 'realtime_snapshot',
        uid,
        emailVerified: Boolean(auth.currentUser?.emailVerified),
        docExisted: null,
      });
      console.warn('Cloud sync diagnostic:', JSON.stringify(diagnostic));
      try {
        handleFirestoreError(error, OperationType.GET, userPath, {
          sourceFunction: 'subscribeToUserCloudSave',
          diagnostic,
        });
      } catch (wrappedError) {
        onSyncError(
          wrappedError instanceof Error
            ? wrappedError
            : new Error(String(wrappedError))
        );
      }
    }
  );
}
