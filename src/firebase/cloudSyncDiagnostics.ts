import type { GameSaveData } from '@/src/types/game';
import { isMultiClubCreator } from '@/src/types/club';

export interface CloudDocRuleAuditInput {
  op: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {
    uid: string;
    emailVerified: boolean;
  } | null;
  userId: string;
  incoming?: Record<string, unknown>;
  existing?: Record<string, unknown>;
  incomingCreatedAtIsServerTime?: boolean;
  incomingUpdatedAtIsServerTime?: boolean;
  isPremium?: boolean;
}

export interface CloudDocRuleAuditResult {
  allowed: boolean;
  failedChecks: string[];
  matchedUpdateBranch?:
    | 'progression'
    | 'one_time_local_migration'
    | 'adventure_reset'
    | 'legacy_schema_upgrade'
    | null;
}

export interface CloudStructuralDocSummary {
  keys: string[];
  saveVersion: unknown;
  revision: unknown;
  migratedFromLocal: unknown;
  hasTimestampCreatedAt: boolean;
  hasValidPhotoUrl: boolean;
  uidMatchesOwner: boolean;
  steps: number;
  ledgerCount: number;
  opsCount: number;
  booksCount: number;
  bingoCellsCount: number;
  hasPendingOffer: boolean;
  payloadBytes?: number;
}

export interface CloudSyncDiagnosticReport {
  timestamp: string;
  projectId: string;
  databaseId: string;
  sourceFunction: string;
  operationType: string;
  firebaseCode: string;
  errorMessage: string;
  pathTemplate: string;
  branch: string;
  docExisted: boolean | null;
  authUidValid: boolean;
  authEmailVerified: boolean;
  existingSummary?: CloudStructuralDocSummary;
  incomingSummary?: CloudStructuralDocSummary;
  failedRuleChecks: string[];
  probableCauseHint?: string;
}

export const ALLOWED_USER_DOC_TOP_KEYS = [
  'uid',
  'displayName',
  'photoURL',
  'saveVersion',
  'revision',
  'migratedFromLocal',
  'saveData',
  'createdAt',
  'updatedAt',
] as const;

export const REQUIRED_USER_DOC_TOP_KEYS = [
  'uid',
  'displayName',
  'saveVersion',
  'revision',
  'migratedFromLocal',
  'saveData',
  'createdAt',
  'updatedAt',
] as const;

const REQUIRED_SAVE_DATA_KEYS = [
  'version',
  'onboarded',
  'profile',
  'board',
  'dailyProgress',
  'activeMission',
  'missionHistory',
  'books',
  'epicMissions',
  'bingo',
  'usedBingoEventKeys',
  'unlockedTrophies',
  'personalRewards',
  'journeyAchievements',
  'challengeTileDiscoveries',
  'pendingChallengeOffer',
  'adventureLog',
  'processedOperationIds',
  'rewardLedger',
] as const;

const REQUIRED_PROFILE_KEYS = [
  'id',
  'name',
  'readerTitle',
  'pawnId',
  'soundEnabled',
  'demoSpeedTimer',
  'dailyQuickMissionLimit',
  'createdAt',
  'updatedAt',
] as const;

const REQUIRED_BOARD_KEYS_V5 = [
  'currentTile',
  'previousTile',
  'totalSteps',
  'lapsCompleted',
  'claimedTileEventsThisLap',
  'pendingEvents',
] as const;

const REQUIRED_BOARD_KEYS_V6 = [
  ...REQUIRED_BOARD_KEYS_V5,
  'expeditionSteps',
  'routeVersion',
  'boardLength',
  'completedTerritoriesThisLap',
] as const;

const ALLOWED_BOARD_KEYS = [
  ...REQUIRED_BOARD_KEYS_V6,
  'legacyClassicLapsCompleted',
  'legacyClassicTileBeforeMigration',
  'migratedFromRouteVersion',
  'pendingEvent',
] as const;

const REQUIRED_BINGO_KEYS = [
  'id',
  'roundNumber',
  'startedAt',
  'cells',
  'completedLineIds',
  'fullCardRewardClaimed',
] as const;

const REQUIRED_OFFER_KEYS = [
  'discoveryId',
  'tileIndex',
  'lapNumber',
  'bingoBoardId',
  'bingoRoundNumber',
  'bingoCellId',
] as const;

export function isTimestampLike(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const v = value as {
    __isTimestamp?: unknown;
    toMillis?: unknown;
    seconds?: unknown;
    _methodName?: unknown;
  };
  return (
    v.__isTimestamp === true ||
    typeof v.toMillis === 'function' ||
    typeof v.seconds === 'number' ||
    v._methodName === 'serverTimestamp'
  );
}

function isPlainMap(value: unknown): value is Record<string, unknown> {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      !isTimestampLike(value)
  );
}

function hasAllKeys(
  obj: Record<string, unknown>,
  required: readonly string[]
): boolean {
  return required.every((k) => k in obj);
}

function hasOnlyKeys(
  obj: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  const allowedSet = new Set(allowed);
  return Object.keys(obj).every((k) => allowedSet.has(k));
}

function isValidId(id: unknown): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(id)
  );
}

function isValidOptionalPhotoUrlRule(data: Record<string, unknown>): boolean {
  if (!('photoURL' in data) || data.photoURL === null) return true;
  return (
    typeof data.photoURL === 'string' &&
    data.photoURL.length >= 8 &&
    data.photoURL.length <= 500 &&
    /^https:\/\/.*/.test(data.photoURL)
  );
}

function timestampsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ta = a as { seconds?: unknown; nanoseconds?: unknown; ms?: unknown };
  const tb = b as { seconds?: unknown; nanoseconds?: unknown; ms?: unknown };
  if (typeof ta.ms === 'number' && typeof tb.ms === 'number') {
    return ta.ms === tb.ms;
  }
  if (typeof ta.seconds === 'number' && typeof tb.seconds === 'number') {
    return ta.seconds === tb.seconds && ta.nanoseconds === tb.nanoseconds;
  }
  return false;
}

function getAffectedKeys(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown>
): string[] {
  const keys = new Set([...Object.keys(incoming), ...Object.keys(existing)]);
  const changed: string[] = [];
  for (const k of keys) {
    const inVal = incoming[k];
    const exVal = existing[k];
    if (isTimestampLike(inVal) || isTimestampLike(exVal)) {
      if (!timestampsEqual(inVal, exVal)) {
        changed.push(k);
      }
      continue;
    }
    if (JSON.stringify(inVal) !== JSON.stringify(exVal)) {
      changed.push(k);
    }
  }
  return changed;
}

/**
 * Exact structural mirror of /firestore.rules for /users/{userId}.
 * Used both in automated controlled tests and in non-PII error diagnostics.
 */
export function auditFirestoreUserDocRules(
  input: CloudDocRuleAuditInput
): CloudDocRuleAuditResult {
  const {
    op,
    auth,
    userId,
    incoming,
    existing,
    incomingCreatedAtIsServerTime = false,
    incomingUpdatedAtIsServerTime = true,
    isPremium = false,
  } = input;

  const failedChecks: string[] = [];

  if (op === 'list') {
    return { allowed: false, failedChecks: ['allow_list_denied'] };
  }
  if (op === 'delete') {
    return { allowed: false, failedChecks: ['allow_delete_denied'] };
  }

  if (!auth) {
    failedChecks.push('isSignedIn');
  } else if (auth.emailVerified !== true) {
    failedChecks.push('isVerifiedUser');
  }
  if (!isValidId(userId)) {
    failedChecks.push('isValidId(userId)');
  }
  if (auth && auth.uid !== userId) {
    failedChecks.push('isOwner:uid_mismatch');
  }

  if (op === 'get') {
    return { allowed: failedChecks.length === 0, failedChecks };
  }

  if (!incoming) {
    failedChecks.push('incoming_missing');
    return { allowed: false, failedChecks };
  }

  // Validate isValidUserCloudDoc(incoming, userId)
  if (!hasAllKeys(incoming, REQUIRED_USER_DOC_TOP_KEYS)) {
    const missing = REQUIRED_USER_DOC_TOP_KEYS.filter((k) => !(k in incoming));
    failedChecks.push(`top_keys_missing:${missing.join(',')}`);
  }
  if (!hasOnlyKeys(incoming, ALLOWED_USER_DOC_TOP_KEYS)) {
    const allowedSet = new Set<string>(ALLOWED_USER_DOC_TOP_KEYS);
    const extra = Object.keys(incoming).filter((k) => !allowedSet.has(k));
    failedChecks.push(`top_keys_extra:${extra.join(',')}`);
  }
  if (
    typeof incoming.uid !== 'string' ||
    incoming.uid !== userId ||
    (auth && incoming.uid !== auth.uid)
  ) {
    failedChecks.push('doc_uid_mismatch');
  }
  if (
    typeof incoming.displayName !== 'string' ||
    incoming.displayName.length < 1 ||
    incoming.displayName.length > 80
  ) {
    failedChecks.push('doc_displayName_invalid');
  }
  if (!isValidOptionalPhotoUrlRule(incoming)) {
    failedChecks.push('doc_photoURL_invalid');
  }
  const incomingVersion = incoming.saveVersion;
  if (incomingVersion !== 5 && incomingVersion !== 6) {
    failedChecks.push(`doc_saveVersion_invalid:${String(incoming.saveVersion)}`);
  }
  if (
    typeof incoming.revision !== 'number' ||
    incoming.revision < 1 ||
    incoming.revision > 10_000_000
  ) {
    failedChecks.push(`doc_revision_invalid:${String(incoming.revision)}`);
  }
  if (typeof incoming.migratedFromLocal !== 'boolean') {
    failedChecks.push('doc_migratedFromLocal_not_bool');
  }
  if (!isTimestampLike(incoming.createdAt)) {
    failedChecks.push('doc_createdAt_not_timestamp');
  }
  if (!isTimestampLike(incoming.updatedAt)) {
    failedChecks.push('doc_updatedAt_not_timestamp');
  }

  // Validate isValidGameSaveData(incoming.saveData, userId)
  const save = incoming.saveData;
  if (!isPlainMap(save)) {
    failedChecks.push('saveData_not_map');
  } else {
    if (!hasAllKeys(save, REQUIRED_SAVE_DATA_KEYS)) {
      const missing = REQUIRED_SAVE_DATA_KEYS.filter((k) => !(k in save));
      failedChecks.push(`saveData_keys_missing:${missing.join(',')}`);
    }
    if (!hasOnlyKeys(save, REQUIRED_SAVE_DATA_KEYS)) {
      const allowedSet = new Set<string>(REQUIRED_SAVE_DATA_KEYS);
      const extra = Object.keys(save).filter((k) => !allowedSet.has(k));
      failedChecks.push(`saveData_keys_extra:${extra.join(',')}`);
    }
    if (
      typeof save.version !== 'number' ||
      (save.version !== 5 && save.version !== 6) ||
      save.version !== incoming.saveVersion
    ) {
      failedChecks.push(`saveData_version_invalid:${String(save.version)}`);
    }
    if (typeof save.onboarded !== 'boolean') {
      failedChecks.push('saveData_onboarded_not_bool');
    }

    // Profile
    const prof = save.profile;
    if (!isPlainMap(prof)) {
      failedChecks.push('profile_not_map');
    } else {
      if (!hasAllKeys(prof, REQUIRED_PROFILE_KEYS) || !hasOnlyKeys(prof, REQUIRED_PROFILE_KEYS)) {
        failedChecks.push('profile_keys_mismatch');
      }
      if (typeof prof.id !== 'string' || prof.id !== userId) {
        failedChecks.push('profile_id_mismatch');
      }
      if (typeof prof.name !== 'string' || prof.name.length > 80) {
        failedChecks.push('profile_name_invalid');
      }
      if (typeof prof.readerTitle !== 'string' || prof.readerTitle.length > 80) {
        failedChecks.push('profile_readerTitle_invalid');
      }
      const pawnIdStr = String(prof.pawnId);
      const isFreePawn = ['owl', 'fox', 'cat', 'frog'].includes(pawnIdStr);
      const isPremiumPawn = ['wolf', 'turtle'].includes(pawnIdStr);
      const userHasPremium = isPremium || isMultiClubCreator(userId);
      if (!isFreePawn && !(isPremiumPawn && userHasPremium)) {
        failedChecks.push('profile_pawnId_invalid');
      }
      if (typeof prof.soundEnabled !== 'boolean' || typeof prof.demoSpeedTimer !== 'boolean') {
        failedChecks.push('profile_flags_invalid');
      }
      if (
        typeof prof.dailyQuickMissionLimit !== 'number' ||
        prof.dailyQuickMissionLimit < 1 ||
        prof.dailyQuickMissionLimit > 10
      ) {
        failedChecks.push('profile_dailyLimit_invalid');
      }
      if (
        typeof prof.createdAt !== 'string' ||
        prof.createdAt.length > 64 ||
        typeof prof.updatedAt !== 'string' ||
        prof.updatedAt.length > 64
      ) {
        failedChecks.push('profile_timestamps_invalid');
      }
    }

    // Board (v5: 1..40, v6: 1..160 + expedition_160 metadata)
    const maxTile = save.version === 6 ? 160 : 40;
    const requiredBoardKeys =
      save.version === 6 ? REQUIRED_BOARD_KEYS_V6 : REQUIRED_BOARD_KEYS_V5;
    const board = save.board;
    if (!isPlainMap(board)) {
      failedChecks.push('board_not_map');
    } else {
      if (!hasAllKeys(board, requiredBoardKeys) || !hasOnlyKeys(board, ALLOWED_BOARD_KEYS)) {
        failedChecks.push('board_keys_mismatch');
      }
      if (
        typeof board.currentTile !== 'number' ||
        board.currentTile < 1 ||
        board.currentTile > maxTile
      ) {
        failedChecks.push('board_currentTile_invalid');
      }
      if (
        typeof board.previousTile !== 'number' ||
        board.previousTile < 1 ||
        board.previousTile > maxTile
      ) {
        failedChecks.push('board_previousTile_invalid');
      }
      if (
        typeof board.totalSteps !== 'number' ||
        board.totalSteps < 0 ||
        board.totalSteps > 100_000
      ) {
        failedChecks.push('board_totalSteps_invalid');
      }
      if (
        typeof board.lapsCompleted !== 'number' ||
        board.lapsCompleted < 0 ||
        board.lapsCompleted > 2500
      ) {
        failedChecks.push('board_lapsCompleted_invalid');
      }
      if (save.version === 6) {
        if (board.routeVersion !== 'expedition_160') {
          failedChecks.push('board_routeVersion_invalid');
        }
        if (board.boardLength !== 160) {
          failedChecks.push('board_boardLength_invalid');
        }
        if (
          typeof board.expeditionSteps !== 'number' ||
          board.expeditionSteps < 0 ||
          board.expeditionSteps > 160
        ) {
          failedChecks.push('board_expeditionSteps_invalid');
        }
        if (
          !Array.isArray(board.completedTerritoriesThisLap) ||
          board.completedTerritoriesThisLap.length > 4
        ) {
          failedChecks.push('board_completedTerritories_invalid');
        }
      }
      if (
        !Array.isArray(board.claimedTileEventsThisLap) ||
        board.claimedTileEventsThisLap.length > maxTile ||
        (board.claimedTileEventsThisLap.length > 0 &&
          typeof board.claimedTileEventsThisLap[0] !== 'number')
      ) {
        failedChecks.push('board_claimedTileEvents_invalid');
      }
      if (
        !Array.isArray(board.pendingEvents) ||
        board.pendingEvents.length > 20 ||
        (board.pendingEvents.length > 0 && !isPlainMap(board.pendingEvents[0]))
      ) {
        failedChecks.push('board_pendingEvents_invalid');
      }
    }

    // DailyProgress
    const dp = save.dailyProgress;
    if (!isPlainMap(dp)) {
      failedChecks.push('dailyProgress_not_map');
    } else {
      if (
        !hasAllKeys(dp, ['dateKey', 'rewardedQuickMissionsCount']) ||
        !hasOnlyKeys(dp, ['dateKey', 'rewardedQuickMissionsCount'])
      ) {
        failedChecks.push('dailyProgress_keys_mismatch');
      }
      if (typeof dp.dateKey !== 'string' || dp.dateKey.length > 32) {
        failedChecks.push('dailyProgress_dateKey_invalid');
      }
      if (
        typeof dp.rewardedQuickMissionsCount !== 'number' ||
        dp.rewardedQuickMissionsCount < 0 ||
        dp.rewardedQuickMissionsCount > 50
      ) {
        failedChecks.push('dailyProgress_count_invalid');
      }
    }

    if (save.activeMission !== null && !isPlainMap(save.activeMission)) {
      failedChecks.push('activeMission_invalid');
    }

    // Lists
    const checkMapList = (name: string, val: unknown, max: number) => {
      if (!Array.isArray(val) || val.length > max || (val.length > 0 && !isPlainMap(val[0]))) {
        failedChecks.push(`${name}_invalid`);
      }
    };
    const checkStringList = (name: string, val: unknown, max: number) => {
      if (
        !Array.isArray(val) ||
        val.length > max ||
        (val.length > 0 && typeof val[0] !== 'string')
      ) {
        failedChecks.push(`${name}_invalid`);
      }
    };

    checkMapList('missionHistory', save.missionHistory, 60);
    checkMapList('books', save.books, 300);
    checkMapList('epicMissions', save.epicMissions, 150);
    checkStringList('usedBingoEventKeys', save.usedBingoEventKeys, 500);
    checkMapList('unlockedTrophies', save.unlockedTrophies, 30);
    checkMapList('personalRewards', save.personalRewards, 300);
    checkMapList('adventureLog', save.adventureLog, 80);
    checkStringList('processedOperationIds', save.processedOperationIds, 5000);
    checkMapList('rewardLedger', save.rewardLedger, 250);

    // Bingo
    const bingo = save.bingo;
    if (!isPlainMap(bingo)) {
      failedChecks.push('bingo_not_map');
    } else {
      if (!hasAllKeys(bingo, REQUIRED_BINGO_KEYS) || !hasOnlyKeys(bingo, REQUIRED_BINGO_KEYS)) {
        failedChecks.push('bingo_keys_mismatch');
      }
      if (typeof bingo.id !== 'string' || bingo.id.length < 1 || bingo.id.length > 128) {
        failedChecks.push('bingo_id_invalid');
      }
      if (
        typeof bingo.roundNumber !== 'number' ||
        bingo.roundNumber < 1 ||
        bingo.roundNumber > 10000
      ) {
        failedChecks.push('bingo_roundNumber_invalid');
      }
      if (typeof bingo.startedAt !== 'string' || bingo.startedAt.length > 64) {
        failedChecks.push('bingo_startedAt_invalid');
      }
      if (!Array.isArray(bingo.cells) || bingo.cells.length !== 16 || !isPlainMap(bingo.cells[0])) {
        failedChecks.push('bingo_cells_invalid');
      }
      checkStringList('bingo_completedLineIds', bingo.completedLineIds, 10);
      if (typeof bingo.fullCardRewardClaimed !== 'boolean') {
        failedChecks.push('bingo_fullCardRewardClaimed_invalid');
      }
    }

    // Journey Achievements & Challenge Discoveries
    const achievements = save.journeyAchievements;
    if (
      !Array.isArray(achievements) ||
      achievements.length > 600 ||
      (achievements.length > 0 &&
        (!isPlainMap(achievements[0]) || achievements[0].playerId !== userId))
    ) {
      failedChecks.push('journeyAchievements_invalid_or_playerId_mismatch');
    }

    const discoveries = save.challengeTileDiscoveries;
    if (
      !Array.isArray(discoveries) ||
      discoveries.length > 300 ||
      (discoveries.length > 0 &&
        (!isPlainMap(discoveries[0]) || discoveries[0].playerId !== userId))
    ) {
      failedChecks.push('challengeTileDiscoveries_invalid_or_playerId_mismatch');
    }

    // PendingChallengeOffer
    const offer = save.pendingChallengeOffer;
    if (offer !== null) {
      if (!isPlainMap(offer)) {
        failedChecks.push('pendingChallengeOffer_not_map');
      } else {
        if (!hasAllKeys(offer, REQUIRED_OFFER_KEYS) || !hasOnlyKeys(offer, REQUIRED_OFFER_KEYS)) {
          failedChecks.push('pendingChallengeOffer_keys_mismatch');
        }
        if (
          typeof offer.discoveryId !== 'string' ||
          offer.discoveryId.length < 1 ||
          offer.discoveryId.length > 128 ||
          typeof offer.tileIndex !== 'number' ||
          offer.tileIndex < 1 ||
          offer.tileIndex > maxTile ||
          typeof offer.lapNumber !== 'number' ||
          offer.lapNumber < 1 ||
          offer.lapNumber > 2501 ||
          typeof offer.bingoBoardId !== 'string' ||
          offer.bingoBoardId.length < 1 ||
          offer.bingoBoardId.length > 128 ||
          typeof offer.bingoRoundNumber !== 'number' ||
          offer.bingoRoundNumber < 1 ||
          offer.bingoRoundNumber > 10000 ||
          typeof offer.bingoCellId !== 'string' ||
          offer.bingoCellId.length < 1 ||
          offer.bingoCellId.length > 128
        ) {
          failedChecks.push('pendingChallengeOffer_fields_invalid');
        }
      }
    }
  }

  if (op === 'create') {
    if (incoming.revision !== 1) failedChecks.push('create_revision_must_be_1');
    if (!incomingCreatedAtIsServerTime) failedChecks.push('create_createdAt_must_be_request_time');
    if (!incomingUpdatedAtIsServerTime) failedChecks.push('create_updatedAt_must_be_request_time');
    return { allowed: failedChecks.length === 0, failedChecks };
  }

  // Update checks
  if (!existing) {
    failedChecks.push('update_existing_missing');
    return { allowed: false, failedChecks };
  }

  const existingUidValid =
    'uid' in existing && typeof existing.uid === 'string' && existing.uid.length > 0;
  if (existingUidValid && incoming.uid !== existing.uid) {
    failedChecks.push('update_uid_immutable');
  }

  const existingCreatedAtValid = 'createdAt' in existing && isTimestampLike(existing.createdAt);
  if (existingCreatedAtValid && !timestampsEqual(incoming.createdAt, existing.createdAt)) {
    failedChecks.push('update_createdAt_immutable');
  }
  if (!existingCreatedAtValid && !incomingCreatedAtIsServerTime) {
    failedChecks.push('update_repair_createdAt_must_be_request_time');
  }
  if (!incomingUpdatedAtIsServerTime) {
    failedChecks.push('update_updatedAt_must_be_request_time');
  }

  const validRevisionAdvance =
    ((!('revision' in existing) ||
      typeof existing.revision !== 'number' ||
      existing.revision < 1) &&
      incoming.revision === 1) ||
    ('revision' in existing &&
      typeof existing.revision === 'number' &&
      existing.revision >= 1 &&
      incoming.revision === existing.revision + 1);

  if (!validRevisionAdvance) {
    failedChecks.push(
      `update_revision_advance_invalid:${String(existing.revision)}->${String(incoming.revision)}`
    );
  }

  const changedKeys = getAffectedKeys(incoming, existing);
  const inSave = (isPlainMap(incoming.saveData) ? incoming.saveData : {}) as Record<
    string,
    unknown
  >;
  const exSave = (isPlainMap(existing.saveData) ? existing.saveData : {}) as Record<
    string,
    unknown
  >;
  const inBoard = (isPlainMap(inSave.board) ? inSave.board : {}) as Record<string, unknown>;
  const exBoard = (isPlainMap(exSave.board) ? exSave.board : {}) as Record<string, unknown>;

  const existingSteps = typeof exBoard.totalSteps === 'number' ? exBoard.totalSteps : 0;
  const incomingSteps = typeof inBoard.totalSteps === 'number' ? inBoard.totalSteps : 0;
  const existingLedgerSize = Array.isArray(exSave.rewardLedger) ? exSave.rewardLedger.length : 0;
  const incomingLedgerSize = Array.isArray(inSave.rewardLedger) ? inSave.rewardLedger.length : 0;
  const existingOpsSize = Array.isArray(exSave.processedOperationIds)
    ? exSave.processedOperationIds.length
    : 0;
  const incomingOpsSize = Array.isArray(inSave.processedOperationIds)
    ? inSave.processedOperationIds.length
    : 0;
  const existingBooksSize = Array.isArray(exSave.books) ? exSave.books.length : 0;
  const incomingBooksSize = Array.isArray(inSave.books) ? inSave.books.length : 0;
  const existingHistorySize = Array.isArray(exSave.missionHistory)
    ? exSave.missionHistory.length
    : 0;
  const incomingHistorySize = Array.isArray(inSave.missionHistory)
    ? inSave.missionHistory.length
    : 0;
  const existingTrophiesSize = Array.isArray(exSave.unlockedTrophies)
    ? exSave.unlockedTrophies.length
    : 0;
  const incomingTrophiesSize = Array.isArray(inSave.unlockedTrophies)
    ? inSave.unlockedTrophies.length
    : 0;

  const stepDelta = incomingSteps - existingSteps;
  const activityGrew =
    incomingLedgerSize > existingLedgerSize ||
    incomingOpsSize > existingOpsSize ||
    incomingLedgerSize >= 200 ||
    incomingOpsSize >= 5000 ||
    incomingBooksSize > existingBooksSize ||
    incomingHistorySize > existingHistorySize ||
    incomingTrophiesSize > existingTrophiesSize;

  const progressionAllowedKeys = new Set([
    'displayName',
    'photoURL',
    'saveData',
    'updatedAt',
    'saveVersion',
    'revision',
  ]);
  const isProgression =
    changedKeys.every((k) => progressionAllowedKeys.has(k)) &&
    'migratedFromLocal' in existing &&
    incoming.migratedFromLocal === existing.migratedFromLocal &&
    validRevisionAdvance &&
    stepDelta >= 0 &&
    stepDelta <= 2000 &&
    (stepDelta === 0 || activityGrew) &&
    (incomingLedgerSize >= existingLedgerSize || incomingLedgerSize >= 200) &&
    (incomingOpsSize >= existingOpsSize || incomingOpsSize >= 5000);

  const migrationAllowedKeys = new Set([
    'displayName',
    'photoURL',
    'saveData',
    'updatedAt',
    'migratedFromLocal',
    'saveVersion',
    'revision',
  ]);
  const isOneTimeMigration =
    (!('migratedFromLocal' in existing) || existing.migratedFromLocal === false) &&
    incoming.migratedFromLocal === true &&
    changedKeys.every((k) => migrationAllowedKeys.has(k)) &&
    validRevisionAdvance &&
    incomingSteps >= existingSteps &&
    incomingSteps <= 100_000 &&
    (incomingOpsSize >= existingOpsSize || incomingOpsSize >= 5000);

  const resetAllowedKeys = new Set([
    'displayName',
    'photoURL',
    'saveData',
    'saveVersion',
    'revision',
    'updatedAt',
  ]);
  const isReset =
    changedKeys.every((k) => resetAllowedKeys.has(k)) &&
    'migratedFromLocal' in existing &&
    incoming.migratedFromLocal === existing.migratedFromLocal &&
    validRevisionAdvance &&
    incomingSteps === 0 &&
    inBoard.lapsCompleted === 0 &&
    inBoard.currentTile === 1 &&
    incomingLedgerSize === 0 &&
    incomingOpsSize === 0;

  // Anti-downgrade guard: never allow a v5 client to overwrite a v6 document
  const existingSaveVer =
    typeof existing.saveVersion === 'number' ? existing.saveVersion : 0;
  if (
    typeof incoming.saveVersion === 'number' &&
    existingSaveVer >= 5 &&
    incoming.saveVersion < existingSaveVer
  ) {
    failedChecks.push(
      `update_version_downgrade_blocked:${existingSaveVer}->${incoming.saveVersion}`
    );
  }

  const isLegacyOrMalformed =
    !('revision' in existing) ||
    typeof existing.revision !== 'number' ||
    existing.revision < 1 ||
    !('saveVersion' in existing) ||
    typeof existing.saveVersion !== 'number' ||
    existing.saveVersion < 5 ||
    !('uid' in existing) ||
    typeof existing.uid !== 'string' ||
    existing.uid !== userId ||
    !('migratedFromLocal' in existing) ||
    typeof existing.migratedFromLocal !== 'boolean' ||
    !('createdAt' in existing) ||
    !isTimestampLike(existing.createdAt) ||
    !hasOnlyKeys(existing, ALLOWED_USER_DOC_TOP_KEYS) ||
    !isValidOptionalPhotoUrlRule(existing);

  const isLegacyUpgrade =
    isLegacyOrMalformed &&
    validRevisionAdvance &&
    (incoming.saveVersion === 5 || incoming.saveVersion === 6) &&
    incoming.saveVersion >= existingSaveVer &&
    (!('migratedFromLocal' in existing) ||
      typeof existing.migratedFromLocal !== 'boolean' ||
      existing.migratedFromLocal === false ||
      incoming.migratedFromLocal === true) &&
    incomingSteps <= 100_000 &&
    (existingSaveVer < 5 || incomingSteps >= existingSteps);

  const matchedUpdateBranch = isProgression
    ? 'progression'
    : isOneTimeMigration
    ? 'one_time_local_migration'
    : isReset
    ? 'adventure_reset'
    : isLegacyUpgrade
    ? 'legacy_schema_upgrade'
    : null;

  if (!matchedUpdateBranch) {
    failedChecks.push(
      `no_update_branch_matched(changedKeys=${changedKeys.join(',')};stepDelta=${stepDelta};ledger=${existingLedgerSize}->${incomingLedgerSize};ops=${existingOpsSize}->${incomingOpsSize};migrated=${String(existing.migratedFromLocal)}->${String(incoming.migratedFromLocal)};legacy=${String(isLegacyOrMalformed)})`
    );
  }

  return {
    allowed: failedChecks.length === 0,
    failedChecks,
    matchedUpdateBranch,
  };
}

export function buildStructuralDocSummary(
  rawDoc: Record<string, unknown>,
  uid: string,
  payloadBytes?: number
): CloudStructuralDocSummary {
  const save = (isPlainMap(rawDoc.saveData) ? rawDoc.saveData : {}) as Partial<GameSaveData> &
    Record<string, unknown>;
  const board = (isPlainMap(save.board) ? save.board : {}) as Record<string, unknown>;
  const bingo = (isPlainMap(save.bingo) ? save.bingo : {}) as Record<string, unknown>;

  return {
    keys: Object.keys(rawDoc).sort(),
    saveVersion: rawDoc.saveVersion ?? null,
    revision: rawDoc.revision ?? null,
    migratedFromLocal: rawDoc.migratedFromLocal ?? null,
    hasTimestampCreatedAt: isTimestampLike(rawDoc.createdAt),
    hasValidPhotoUrl: isValidOptionalPhotoUrlRule(rawDoc),
    uidMatchesOwner: rawDoc.uid === uid,
    steps: typeof board.totalSteps === 'number' ? board.totalSteps : 0,
    ledgerCount: Array.isArray(save.rewardLedger) ? save.rewardLedger.length : 0,
    opsCount: Array.isArray(save.processedOperationIds)
      ? save.processedOperationIds.length
      : 0,
    booksCount: Array.isArray(save.books) ? save.books.length : 0,
    bingoCellsCount: Array.isArray(bingo.cells) ? bingo.cells.length : 0,
    hasPendingOffer: Boolean(save.pendingChallengeOffer),
    ...(payloadBytes !== undefined ? { payloadBytes } : {}),
  };
}

export function redactPotentialPii(message: string): string {
  return message
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .slice(0, 260);
}
