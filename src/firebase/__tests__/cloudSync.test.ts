import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CURRENT_SAVE_VERSION,
  addBook,
  completeActiveMissionWithReceipt,
  completeBookWithDetails,
  completeOnboarding,
  createDefaultSaveData,
  hasUnmergedLocalProgress,
  markBingoCell,
  mergeLocalAndCloudSaves,
  migrateSaveData,
  pauseActiveMission,
  spinMissionRoulette,
  startFreeReadingSession,
  startOrResumeMission,
  updateBook,
} from '@/src/engine/gameEngine';
import {
  buildUserCloudPayload,
  estimateCloudPayloadBytes,
  resolveOptionalPhotoUrl,
  sanitizeGameSaveForCloud,
  stripUndefinedDeep,
} from '@/src/firebase/payloadSanitizer';
import {
  computeNextCloudRevision,
  decideBootstrapAction,
  getCloudSyncStateKey,
  mapAuthError,
  parseCloudRevision,
} from '@/src/firebase/cloudSync';
import { formatCloudErrorForUser } from '@/src/firebase/firebase';
import {
  evaluateCloudImportRelationship,
  hasSubstantiveProgress,
  hasUnmergedSubstantiveProgress,
  listAvailableLocalImportCandidates,
  parseAndValidateImportBackupJson,
  prepareSaveForCloudImport,
  summarizeSaveProgress,
} from '@/src/firebase/cloudImport';
import {
  getLocalGuestClaimedMeta,
  getLocalSaveFingerprint,
  getPreImportBackupPair,
  hasPendingCloudSyncFlag,
  hasPreCloudMigrationBackup,
  hasPreImportBackups,
  markLocalGuestClaimedByUid,
  saveGameData,
  savePreCloudMigrationBackup,
  savePreImportBackupPair,
  setPendingCloudSyncFlag,
} from '@/src/storage/persistence';
import type { CloudAuthUser, GameSaveData } from '@/src/types/game';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeAuthUser(uid: string, name: string): CloudAuthUser {
  return {
    uid,
    displayName: name,
    email: `${uid}@example.com`,
    photoURL: `https://lh3.googleusercontent.com/a/${uid}`,
    emailVerified: true,
  };
}

function buildProgressedSave(playerId: string, readerName: string): GameSaveData {
  let state = createDefaultSaveData(playerId);
  state = completeOnboarding(state, {
    name: readerName,
    readerTitle: 'Cartógrafo de Capítulos',
    pawnId: 'fox',
  });
  state = addBook(state, {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 656,
    status: 'reading',
    personalReward: 'Café especial',
  });

  const spun = spinMissionRoulette(state);
  const startedAt = Date.now() - 35 * 60 * 1000;
  state = startOrResumeMission(spun.nextState, state.books[0].id, startedAt);
  const completed = completeActiveMissionWithReceipt(state, {
    nowMs: Date.now(),
  });
  state = completed.nextState;

  const bookRes = completeBookWithDetails(state, state.books[0].id);
  state = bookRes.nextState;

  const eligibleCell = state.bingo.cells.find((c) => c.eligible && !c.marked);
  if (eligibleCell) {
    state = markBingoCell(state, eligibleCell.id, state.books[0].id).nextState;
  }

  return state;
}

test('v6 payload sanitization preserves all 19 GameSaveData fields, v6 board metadata, and strips undefined deeply', () => {
  const user = makeAuthUser('uid_alice_01', 'Alice Leitora');
  const progressed = buildProgressedSave('local_reader', 'Alice');

  const payload = buildUserCloudPayload({
    user,
    saveData: progressed,
    migratedFromLocal: true,
    revision: 3,
  });

  assert.equal(payload.uid, user.uid);
  assert.equal(payload.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(payload.saveVersion, 6);
  assert.equal(payload.revision, 3);
  assert.equal(payload.migratedFromLocal, true);
  assert.equal(payload.saveData.version, 6);
  assert.equal(payload.saveData.board.routeVersion, 'expedition_160');
  assert.equal(payload.saveData.board.boardLength, 160);
  assert.equal(payload.saveData.profile.id, user.uid);
  assert.ok(Array.isArray(payload.saveData.journeyAchievements));
  assert.ok(Array.isArray(payload.saveData.challengeTileDiscoveries));
  assert.ok('pendingChallengeOffer' in payload.saveData);

  // Every journey achievement & challenge discovery is re-scoped to the owner UID
  for (const achievement of payload.saveData.journeyAchievements) {
    assert.equal(achievement.playerId, user.uid);
  }
  for (const discovery of payload.saveData.challengeTileDiscoveries) {
    assert.equal(discovery.playerId, user.uid);
  }

  // Deep undefined check
  const stripped = stripUndefinedDeep({ a: 1, b: undefined, c: [1, undefined, { d: undefined, e: 'ok' }] });
  assert.deepEqual(stripped, { a: 1, c: [1, { e: 'ok' }] });
});

test('photoURL validator rejects javascript:, http:, and malformed URLs while keeping HTTPS', () => {
  assert.equal(resolveOptionalPhotoUrl('javascript:alert(1)'), undefined);
  assert.equal(resolveOptionalPhotoUrl('http://insecure.example.com/a.png'), undefined);
  assert.equal(resolveOptionalPhotoUrl('https://'), undefined);
  assert.equal(
    resolveOptionalPhotoUrl('https://lh3.googleusercontent.com/a/avatar123'),
    'https://lh3.googleusercontent.com/a/avatar123'
  );
});

test('document payload size stays well below Firestore 1 MiB limit for typical and heavy v5 saves', () => {
  const user = makeAuthUser('uid_size_test', 'Leitor Intenso');
  let save = buildProgressedSave(user.uid, 'Leitor Intenso');
  for (let i = 0; i < 40; i += 1) {
    save = addBook(save, {
      title: `Crônicas da Biblioteca Vol. ${i + 1}`,
      author: 'Autor Fantástico',
      genre: 'Fantasia',
      totalPages: 320 + i,
      status: 'reading',
      personalReward: 'Lanche especial',
    });
  }
  const payload = buildUserCloudPayload({
    user,
    saveData: save,
    migratedFromLocal: false,
    revision: 12,
  });
  const bytes = estimateCloudPayloadBytes(payload);
  assert.ok(bytes > 2000, 'Payload should contain real serialized data');
  assert.ok(
    bytes < 250_000,
    `Expected save with 41 books to stay well under 250 KB, got ${bytes} bytes`
  );
});

test('decideBootstrapAction handles new account, import_offer, conflict, and Account A vs Account B isolation', () => {
  const alice = makeAuthUser('uid_alice', 'Alice');
  const bob = makeAuthUser('uid_bob', 'Bob');
  const localGuest = buildProgressedSave('local_reader', 'Convidado');
  const localFp = getLocalSaveFingerprint(localGuest);

  // 1. New account + empty local -> create_empty_cloud
  const d1 = decideBootstrapAction({
    user: alice,
    cloudDocExists: false,
    cloudSave: null,
    cloudMigratedFromLocal: false,
    cloudRevision: 0,
    localSave: createDefaultSaveData('local_reader'),
    alreadyHandledFingerprint: null,
    localClaimedByOtherUid: false,
  });
  assert.equal(d1.action, 'create_empty_cloud');

  // 2. New account + meaningful local progress -> prompt_user (import_offer)
  const d2 = decideBootstrapAction({
    user: alice,
    cloudDocExists: false,
    cloudSave: null,
    cloudMigratedFromLocal: false,
    cloudRevision: 0,
    localSave: localGuest,
    alreadyHandledFingerprint: null,
    localClaimedByOtherUid: false,
  });
  assert.equal(d2.action, 'prompt_user');
  if (d2.action === 'prompt_user') {
    assert.equal(d2.conflict.kind, 'import_offer');
    assert.equal(d2.conflict.cloudDocExists, false);
  }

  // 3. Existing cloud with progress + unmerged local progress -> prompt_user (conflict)
  const aliceCloud = buildProgressedSave(alice.uid, 'Alice Nuvem');
  const d3 = decideBootstrapAction({
    user: alice,
    cloudDocExists: true,
    cloudSave: aliceCloud,
    cloudMigratedFromLocal: true,
    cloudRevision: 5,
    localSave: localGuest,
    alreadyHandledFingerprint: null,
    localClaimedByOtherUid: false,
  });
  assert.equal(d3.action, 'prompt_user');
  if (d3.action === 'prompt_user') {
    assert.equal(d3.conflict.kind, 'conflict');
    assert.equal(d3.conflict.cloudRevision, 5);
  }

  // 4. Account B logs into same browser AFTER Account A claimed the guest snapshot -> Account B does NOT inherit Alice's guest progress
  const d4 = decideBootstrapAction({
    user: bob,
    cloudDocExists: false,
    cloudSave: null,
    cloudMigratedFromLocal: false,
    cloudRevision: 0,
    localSave: localGuest,
    alreadyHandledFingerprint: null,
    localClaimedByOtherUid: true,
  });
  assert.equal(d4.action, 'create_empty_cloud');

  // 5. Same user already handled this fingerprint -> use_cloud cleanly
  const d5 = decideBootstrapAction({
    user: alice,
    cloudDocExists: true,
    cloudSave: aliceCloud,
    cloudMigratedFromLocal: true,
    cloudRevision: 6,
    localSave: localGuest,
    alreadyHandledFingerprint: localFp,
    localClaimedByOtherUid: false,
  });
  assert.equal(d5.action, 'use_cloud');
});

test('mergeLocalAndCloudSaves is idempotent and never duplicates rewards, books, or steps', () => {
  const uid = 'uid_merge_test';
  const localSave = buildProgressedSave('local_reader', 'Leitor Local');
  const cloudSave = buildProgressedSave(uid, 'Leitor Nuvem');

  const mergedOnce = mergeLocalAndCloudSaves(cloudSave, localSave, uid);
  const mergedTwice = mergeLocalAndCloudSaves(mergedOnce, localSave, uid);

  assert.equal(mergedOnce.version, CURRENT_SAVE_VERSION);
  assert.equal(mergedOnce.profile.id, uid);
  assert.ok(mergedOnce.board.totalSteps >= cloudSave.board.totalSteps);
  assert.ok(mergedOnce.board.totalSteps >= localSave.board.totalSteps);
  assert.equal(mergedTwice.board.totalSteps, mergedOnce.board.totalSteps);
  assert.equal(mergedTwice.books.length, mergedOnce.books.length);
  assert.equal(mergedTwice.rewardLedger.length, mergedOnce.rewardLedger.length);
  assert.equal(
    mergedTwice.processedOperationIds.length,
    mergedOnce.processedOperationIds.length
  );
  assert.equal(
    mergedTwice.journeyAchievements.length,
    mergedOnce.journeyAchievements.length
  );

  // Canonical state key stability ensures redundant writes are skipped
  assert.equal(
    getCloudSyncStateKey(mergedOnce, uid),
    getCloudSyncStateKey(mergedOnce, uid)
  );
  const normalizedTwice: GameSaveData = {
    ...mergedTwice,
    profile: {
      ...mergedTwice.profile,
      updatedAt: mergedOnce.profile.updatedAt,
    },
  };
  assert.equal(
    getCloudSyncStateKey(mergedOnce, uid),
    getCloudSyncStateKey(normalizedTwice, uid)
  );
});

test('legacy v4 and v5 saves migrate cleanly to v6 and clamp 1..160 tiles properly', () => {
  const v6Base = buildProgressedSave('uid_legacy', 'Leitor v4');
  const legacyV4Payload = {
    ...v6Base,
    version: 4,
    journeyAchievements: undefined,
    challengeTileDiscoveries: undefined,
    pendingChallengeOffer: undefined,
  } as unknown as Partial<GameSaveData>;

  const migrated = migrateSaveData(legacyV4Payload, 'uid_legacy');
  assert.equal(migrated.version, 6);
  assert.equal(migrated.board.routeVersion, 'expedition_160');
  assert.equal(migrated.board.boardLength, 160);
  assert.ok(Array.isArray(migrated.journeyAchievements));
  assert.ok(Array.isArray(migrated.challengeTileDiscoveries));

  const sanitized = sanitizeGameSaveForCloud(migrated, 'uid_legacy');
  assert.equal(sanitized.version, 6);
  assert.equal(parseCloudRevision({}), 0);
  assert.equal(computeNextCloudRevision({}), 1);
  assert.equal(computeNextCloudRevision({ revision: 7 }), 8);

  // Verify tiles > 40 (e.g. 142) survive sanitization and out-of-range tiles clamp to 160
  const deepExpeditionSave: GameSaveData = {
    ...v6Base,
    board: {
      ...v6Base.board,
      currentTile: 142,
      previousTile: 138,
      expeditionSteps: 141,
      totalSteps: 141,
      completedTerritoriesThisLap: [1, 2, 3],
    },
  };
  const sanitizedDeep = sanitizeGameSaveForCloud(deepExpeditionSave, 'uid_legacy');
  assert.equal(sanitizedDeep.board.currentTile, 142);
  assert.equal(sanitizedDeep.board.previousTile, 138);
  assert.equal(sanitizedDeep.board.expeditionSteps, 141);
  assert.deepEqual(sanitizedDeep.board.completedTerritoriesThisLap, [1, 2, 3]);

  const outOfRange = sanitizeGameSaveForCloud(
    {
      ...deepExpeditionSave,
      board: { ...deepExpeditionSave.board, currentTile: 999 },
    },
    'uid_legacy'
  );
  assert.equal(outOfRange.board.currentTile, 160);
});

test('pre-cloud backup, guest claim isolation, and pending sync flag persist cleanly in localStorage', () => {
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });

  try {
    const localSave = buildProgressedSave('local_reader', 'Convidado');
    const fp = getLocalSaveFingerprint(localSave);

    assert.equal(hasPreCloudMigrationBackup('uid_a'), false);
    const createdFirst = savePreCloudMigrationBackup('uid_a', localSave);
    const createdSecond = savePreCloudMigrationBackup('uid_a', localSave);
    assert.equal(createdFirst, true);
    assert.equal(createdSecond, false, 'Must not overwrite original pre-cloud backup');
    assert.equal(hasPreCloudMigrationBackup('uid_a'), true);

    markLocalGuestClaimedByUid('uid_a', fp);
    const meta = getLocalGuestClaimedMeta();
    assert.equal(meta?.uid, 'uid_a');
    assert.equal(meta?.fingerprint, fp);

    assert.equal(hasPendingCloudSyncFlag('uid_a'), false);
    setPendingCloudSyncFlag('uid_a', true);
    assert.equal(hasPendingCloudSyncFlag('uid_a'), true);
    setPendingCloudSyncFlag('uid_a', false);
    assert.equal(hasPendingCloudSyncFlag('uid_a'), false);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('auth and Firestore errors translate into clear user-facing Portuguese messages', () => {
  const popupBlocked = mapAuthError({ code: 'auth/popup-blocked' });
  assert.equal(popupBlocked.canFallbackToRedirect, true);
  assert.match(popupBlocked.message, /redirecionamento/i);

  const cancelled = mapAuthError({ code: 'auth/popup-closed-by-user' });
  assert.equal(cancelled.canFallbackToRedirect, false);
  assert.match(cancelled.message, /cancelado/i);

  const offlineMsg = formatCloudErrorForUser(
    new Error(JSON.stringify({ error: 'Failed to get document because the client is offline.' }))
  );
  assert.match(offlineMsg, /Sem conexão/i);

  const permMsg = formatCloudErrorForUser(
    new Error('FirebaseError: Missing or insufficient permissions.')
  );
  assert.match(permMsg, /recarregar da nuvem/i);
});

function buildAcceptanceBrowserASave(playerId: string): GameSaveData {
  let state = createDefaultSaveData(playerId);
  state = completeOnboarding(state, {
    name: 'Leitor Original',
    readerTitle: 'Explorador de Crônicas',
    pawnId: 'fox',
  });
  state = addBook(state, {
    title: 'O Hobbit',
    author: 'J.R.R. Tolkien',
    genre: 'Fantasia',
    totalPages: 310,
    status: 'reading',
    personalReward: 'Chocolate quente',
  });
  state = addBook(state, {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    status: 'want_to_read',
    personalReward: 'Noite de filme',
  });
  state = addBook(state, {
    title: 'A Casa no Mar Cerúleo',
    author: 'TJ Klune',
    genre: 'Fantasia',
    totalPages: 400,
    status: 'want_to_read',
    personalReward: 'Bolo de cenoura',
  });

  const spun = spinMissionRoulette(state);
  const startedAt = Date.now() - 45 * 60 * 1000;
  state = startOrResumeMission(spun.nextState, state.books[0].id, startedAt);
  const completed = completeActiveMissionWithReceipt(state, {
    nowMs: Date.now(),
  });
  state = completed.nextState;

  // Normalize board to exact 10 steps while preserving authentic gameEngine trophies (first_steps + first_mission)
  return {
    ...state,
    board: {
      ...state.board,
      totalSteps: 10,
      currentTile: 11,
      lapsCompleted: 0,
    },
  };
}

test('empty onboarded cloud doc (revision=2, migratedFromLocal=false, 0 books, 0 steps) is detected as import_offer and cloud_effectively_empty', () => {
  const user = makeAuthUser('uid_real_case', 'Leitor Real');
  const emptyOnboardedCloud = completeOnboarding(createDefaultSaveData(user.uid), {
    name: 'Leitor Real',
    readerTitle: 'Viajante de Histórias',
    pawnId: 'owl',
  });
  const browserALocal = buildAcceptanceBrowserASave('local_reader');

  assert.equal(emptyOnboardedCloud.onboarded, true);
  assert.equal(emptyOnboardedCloud.books.length, 0);
  assert.equal(emptyOnboardedCloud.board.totalSteps, 0);
  assert.equal(hasSubstantiveProgress(emptyOnboardedCloud), false);
  assert.equal(hasSubstantiveProgress(browserALocal), true);

  assert.equal(
    evaluateCloudImportRelationship(emptyOnboardedCloud, browserALocal),
    'cloud_effectively_empty'
  );

  const decision = decideBootstrapAction({
    user,
    cloudDocExists: true,
    cloudSave: emptyOnboardedCloud,
    cloudMigratedFromLocal: false,
    cloudRevision: 2,
    localSave: browserALocal,
    alreadyHandledFingerprint: null,
    localClaimedByOtherUid: false,
  });

  assert.equal(decision.action, 'prompt_user');
  if (decision.action === 'prompt_user') {
    assert.equal(decision.conflict.kind, 'import_offer');
    assert.equal(decision.conflict.cloudDocExists, true);
    assert.equal(decision.conflict.cloudRevision, 2);
  }
});

test('multi-dimensional comparison detects books, missions, stamps, trophies, and rewards even when steps are equal or zero', () => {
  const uid = 'uid_multidim';
  const emptyOnboarded = completeOnboarding(createDefaultSaveData(uid), {
    name: 'Alice',
    readerTitle: 'Leitora',
    pawnId: 'cat',
  });

  // 0 steps, 1 book added -> substantive progress must be detected!
  const oneBookZeroSteps = addBook(emptyOnboarded, {
    title: 'Memórias Póstumas de Brás Cubas',
    author: 'Machado de Assis',
    genre: 'Clássico',
    totalPages: 288,
    status: 'want_to_read',
    personalReward: 'Café coado',
  });
  assert.equal(oneBookZeroSteps.board.totalSteps, 0);
  assert.equal(hasSubstantiveProgress(oneBookZeroSteps), true);
  assert.equal(hasUnmergedSubstantiveProgress(emptyOnboarded, oneBookZeroSteps), true);

  // Equal steps (10) on both sides, but candidate has an extra trophy -> conflict
  const baseA = buildAcceptanceBrowserASave(uid);
  const baseB: GameSaveData = {
    ...structuredClone(baseA),
    unlockedTrophies: [
      ...baseA.unlockedTrophies,
      { trophyId: 'book_collector', unlockedAt: new Date().toISOString() },
    ],
  };
  assert.equal(baseA.board.totalSteps, baseB.board.totalSteps);
  assert.equal(hasUnmergedSubstantiveProgress(baseA, baseB), true);
  assert.equal(evaluateCloudImportRelationship(baseA, baseB), 'conflict');
  assert.equal(evaluateCloudImportRelationship(baseB, baseA), 'already_synced');

  const summary = summarizeSaveProgress(baseA);
  assert.equal(summary.booksCount, 3);
  assert.equal(summary.totalSteps, 10);
  assert.equal(summary.completedMissionsCount, 1);
  assert.ok(summary.trophiesCount >= 1);
  assert.ok(summary.personalRewardsCount >= 3);
});

test('parseAndValidateImportBackupJson validates legitimate backups, migrates v4 to v5, re-binds UIDs, and rejects invalid JSON', () => {
  const targetUid = 'uid_import_target';

  assert.equal(parseAndValidateImportBackupJson('', targetUid).ok, false);
  assert.equal(parseAndValidateImportBackupJson('{bad json', targetUid).ok, false);
  assert.equal(parseAndValidateImportBackupJson('[]', targetUid).ok, false);
  assert.equal(parseAndValidateImportBackupJson('{"foo":"bar"}', targetUid).ok, false);
  assert.equal(
    parseAndValidateImportBackupJson(
      JSON.stringify({ profile: {}, board: {}, books: [] }),
      targetUid
    ).ok,
    false
  );

  // Future unsupported version
  const validSave = buildAcceptanceBrowserASave('local_reader');
  assert.equal(
    parseAndValidateImportBackupJson(
      JSON.stringify({ ...validSave, version: 99 }),
      targetUid
    ).ok,
    false
  );

  // Legacy v4 backup migrates cleanly to v6 and re-binds all playerId references
  const v4Backup = {
    ...validSave,
    version: 4,
    journeyAchievements: undefined,
    challengeTileDiscoveries: undefined,
    pendingChallengeOffer: undefined,
  };
  const parsed = parseAndValidateImportBackupJson(JSON.stringify(v4Backup), targetUid);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.sourceVersion, 4);
    assert.equal(parsed.saveData.version, 6);
    assert.equal(parsed.saveData.board.routeVersion, 'expedition_160');
    assert.equal(parsed.saveData.board.boardLength, 160);
    assert.equal(parsed.saveData.profile.id, targetUid);
    assert.equal(parsed.summary.booksCount, 3);
    assert.equal(parsed.summary.totalSteps, 10);
    assert.equal(parsed.summary.completedMissionsCount, 1);
    assert.ok(parsed.summary.trophiesCount >= 1);
    for (const ach of parsed.saveData.journeyAchievements) {
      assert.equal(ach.playerId, targetUid);
    }
  }

  // Legacy v5 backup (40-tile classic) also migrates cleanly to v6 without duplicating rewards
  const v5Backup = {
    ...validSave,
    version: 5,
    board: {
      currentTile: 11,
      previousTile: 10,
      totalSteps: 10,
      lapsCompleted: 0,
      claimedTileEventsThisLap: [1, 5],
      pendingEvents: [],
    },
  };
  const parsedV5 = parseAndValidateImportBackupJson(JSON.stringify(v5Backup), targetUid);
  assert.equal(parsedV5.ok, true);
  if (parsedV5.ok) {
    assert.equal(parsedV5.sourceVersion, 5);
    assert.equal(parsedV5.saveData.version, 6);
    assert.equal(parsedV5.saveData.board.currentTile, 11);
    assert.equal(parsedV5.saveData.board.totalSteps, 10);
    assert.equal(parsedV5.saveData.board.expeditionSteps, 10);
    assert.equal(parsedV5.saveData.board.migratedFromRouteVersion, 'classic_40');
  }
});

test('prepareSaveForCloudImport preserves full adventure into empty onboarded cloud and never duplicates rewards on reload', () => {
  const uid = 'uid_full_import';
  const emptyOnboardedCloud = completeOnboarding(createDefaultSaveData(uid), {
    name: 'Conta Vazia',
    readerTitle: 'Viajante',
    pawnId: 'owl',
  });
  const browserA = buildAcceptanceBrowserASave('local_reader');
  const expectedBingoId = browserA.bingo.id;

  const firstImport = prepareSaveForCloudImport({
    cloudSave: emptyOnboardedCloud,
    candidateSave: browserA,
    targetUid: uid,
    fallbackDisplayName: 'Leitor Google',
  });

  assert.equal(firstImport.mode, 'full_import_into_empty_cloud');
  assert.equal(firstImport.saveData.profile.id, uid);
  assert.equal(firstImport.saveData.profile.pawnId, 'fox');
  assert.equal(firstImport.saveData.bingo.id, expectedBingoId);
  assert.equal(firstImport.saveData.books.length, 3);
  assert.equal(firstImport.saveData.board.totalSteps, 10);
  assert.equal(
    firstImport.saveData.missionHistory.filter((m) => m.status === 'completed').length,
    1
  );
  assert.ok(firstImport.saveData.unlockedTrophies.length >= 1);

  // Re-running import / merge on reload is strictly idempotent with zero duplicates
  const secondPass = prepareSaveForCloudImport({
    cloudSave: firstImport.saveData,
    candidateSave: browserA,
    targetUid: uid,
    fallbackDisplayName: 'Leitor Google',
  });

  assert.equal(secondPass.mode, 'merged_with_cloud');
  assert.equal(secondPass.saveData.books.length, 3);
  assert.equal(secondPass.saveData.board.totalSteps, 10);
  assert.equal(
    secondPass.saveData.rewardLedger.length,
    firstImport.saveData.rewardLedger.length
  );
  assert.equal(
    secondPass.saveData.processedOperationIds.length,
    firstImport.saveData.processedOperationIds.length
  );
  assert.equal(
    secondPass.saveData.unlockedTrophies.length,
    firstImport.saveData.unlockedTrophies.length
  );
});

test('savePreImportBackupPair preserves both local and remote snapshots and listAvailableLocalImportCandidates finds local saves', () => {
  const prevStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });

  try {
    const uid = 'uid_backup_pair';
    const browserALocal = buildAcceptanceBrowserASave('local_reader');
    const emptyCloud = completeOnboarding(createDefaultSaveData(uid), {
      name: 'Conta Google',
      readerTitle: 'Viajante',
      pawnId: 'owl',
    });

    // Save Browser A local state in the guest localStorage slot
    saveGameData(browserALocal);

    const candidates = listAvailableLocalImportCandidates(uid);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].summary.booksCount, 3);
    assert.equal(candidates[0].summary.totalSteps, 10);
    assert.equal(candidates[0].summary.completedMissionsCount, 1);
    assert.ok(candidates[0].summary.trophiesCount >= 1);

    assert.equal(hasPreImportBackups(uid), false);
    const saved = savePreImportBackupPair(uid, browserALocal, emptyCloud);
    assert.equal(saved.localSaved, true);
    assert.equal(saved.remoteSaved, true);
    assert.equal(hasPreImportBackups(uid), true);

    const pair = getPreImportBackupPair(uid);
    assert.ok(pair.local);
    assert.ok(pair.remote);
    const parsedLocal = JSON.parse(pair.local.json) as GameSaveData;
    const parsedRemote = JSON.parse(pair.remote.json) as GameSaveData;
    assert.equal(parsedLocal.books.length, 3);
    assert.equal(parsedLocal.board.totalSteps, 10);
    assert.equal(parsedRemote.books.length, 0);
    assert.equal(parsedRemote.board.totalSteps, 0);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      value: prevStorage,
      configurable: true,
      writable: true,
    });
  }
});

test('Leitura Livre: persistência multi-dispositivo, sanitização e descarte de sessão ativa obsoleta após conclusão em outro dispositivo', () => {
  const uid = 'uid_free_sync_1';
  const t0 = 1_760_500_000_000;
  const base = completeOnboarding(createDefaultSaveData(uid), {
    name: 'Marina',
    readerTitle: 'Exploradora',
    pawnId: 'owl',
  });

  // Dispositivo A inicia Leitura Livre e pausa após 30 min
  const started = startFreeReadingSession(base, { nowMs: t0 });
  assert.ok(started.mission);
  const pausedOnDeviceB = pauseActiveMission(started.nextState, t0 + 30 * 60_000);

  // Dispositivo A retoma e conclui em 70 min (+5 casas)
  const resumedOnDeviceA = startOrResumeMission(
    pausedOnDeviceB,
    undefined,
    t0 + 40 * 60_000
  );
  const completedOnDeviceA = completeActiveMissionWithReceipt(resumedOnDeviceA, {
    nowMs: t0 + 80 * 60_000, // 30m + 40m = 70m -> +5 casas
  }).nextState;
  assert.equal(completedOnDeviceA.board.totalSteps, 6); // +5 da Leitura Livre + 1 bônus da Casa 6
  assert.equal(completedOnDeviceA.activeMission, null);
  const missionLedger = completedOnDeviceA.rewardLedger.filter((r) => r.source === 'mission');
  assert.equal(missionLedger.length, 1);
  assert.equal(missionLedger[0].stepsAwarded, 5);

  // Mesclar estado da nuvem (concluído em A) com cache atrasado de B (ainda pausado com o mesmo mission.id)
  const merged = mergeLocalAndCloudSaves(completedOnDeviceA, pausedOnDeviceB, uid);
  assert.equal(
    merged.activeMission,
    null,
    'Sessão já concluída em outro dispositivo não pode ressuscitar como activeMission'
  );
  assert.equal(merged.board.totalSteps, 6);
  assert.equal(merged.rewardLedger.length, completedOnDeviceA.rewardLedger.length);

  // Sanitizador preserva sessionIntegrity, achievedMilestoneMinutes e milestonesReached dentro de limites seguros
  const sanitized = sanitizeGameSaveForCloud(completedOnDeviceA, uid);
  const histEntry = sanitized.missionHistory[0];
  assert.equal(histEntry.mode, 'free_reading');
  assert.equal(histEntry.achievedMilestoneMinutes, 70);
  assert.deepEqual(histEntry.milestonesReached, [10, 25, 40, 55, 70]);
  assert.equal(histEntry.sessionIntegrity?.pauseCount, 1);
  assert.equal(histEntry.sessionIntegrity?.segments.length, 2);

  // Também garante que payload em andamento (ativo) sanitiza sem campos undefined
  const payload = buildUserCloudPayload({
    user: { uid, displayName: 'Marina', photoURL: null },
    saveData: pausedOnDeviceB,
    revision: 2,
    migratedFromLocal: false,
  });
  assert.equal(payload.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(payload.saveData.activeMission?.mode, 'free_reading');
  assert.ok(estimateCloudPayloadBytes(payload) < 50_000);
});

test('Estante Virtual: recuperação multi-dispositivo, sanitização de capas/avaliações, importação de backup legado e mesclagem segura', () => {
  const uid = 'uid_shelf_sync';
  let deviceA = completeOnboarding(createDefaultSaveData(uid), {
    name: 'Clara',
    readerTitle: 'Bibliotecária',
    pawnId: 'cat',
  });
  deviceA = addBook(deviceA, {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    status: 'reading',
    personalReward: 'Café coado',
    coverUrl: 'https://covers.openlibrary.org/b/id/8225261-L.jpg',
    rating: 5,
  });
  const bookId = deviceA.books[0].id;

  // Dispositivo B possui uma cópia anterior do mesmo livro sem capa nem avaliação (como um cliente legado)
  const deviceB = structuredClone(deviceA);
  delete deviceB.books[0].coverUrl;
  delete deviceB.books[0].rating;
  delete deviceB.books[0].updatedAt;

  // Mesclar nuvem (deviceA atualizado) com local legado (deviceB) preserva capa e avaliação sem regressão
  const mergedFromCloud = mergeLocalAndCloudSaves(deviceA, deviceB, uid);
  assert.equal(mergedFromCloud.books.length, 1);
  assert.equal(
    mergedFromCloud.books[0].coverUrl,
    'https://covers.openlibrary.org/b/id/8225261-L.jpg'
  );
  assert.equal(mergedFromCloud.books[0].rating, 5);

  // Edição mais recente no Dispositivo B (removendo capa e alterando nota para 3) vence quando updatedAt é mais novo
  const editedB = updateBook(structuredClone(deviceA), bookId, {
    title: 'Duna — Edição Especial',
    coverUrl: null,
    rating: 3,
  });
  editedB.books[0].updatedAt = new Date(Date.now() + 60_000).toISOString();
  const mergedNewerEdit = mergeLocalAndCloudSaves(deviceA, editedB, uid);
  assert.equal(mergedNewerEdit.books[0].title, 'Duna — Edição Especial');
  assert.equal(mergedNewerEdit.books[0].coverUrl, null);
  assert.equal(mergedNewerEdit.books[0].rating, 3);

  // Sanitizador bloqueia capas data:/http:/longas e notas fora do intervalo 1..5
  const tampered = structuredClone(deviceA);
  tampered.books[0].coverUrl = 'data:image/png;base64,AAAA';
  (tampered.books[0] as unknown as { rating: unknown }).rating = 9;
  const sanitized = sanitizeGameSaveForCloud(tampered, uid);
  assert.equal(sanitized.books[0].coverUrl, null);
  assert.equal(sanitized.books[0].rating, null);

  // Backup legado JSON sem rating/coverUrl importa limpo e mantém integridade
  const legacyBackup = structuredClone(deviceA);
  delete legacyBackup.books[0].rating;
  delete legacyBackup.books[0].coverUrl;
  delete legacyBackup.books[0].updatedAt;
  const parsed = parseAndValidateImportBackupJson(JSON.stringify(legacyBackup), uid);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.saveData.books[0].id, bookId);
    assert.equal(parsed.saveData.books[0].rating, null);
    assert.equal(parsed.saveData.books[0].coverUrl, null);
  }
});

test('Recuperação de alterações locais pendentes: edição apenas de autor/título/capa/estrelas é detectada por hasUnmergedLocalProgress e preservada na reconciliação pós-erro', () => {
  const uid = 'uid_pending_book_edit';
  let cloudV5Like = completeOnboarding(createDefaultSaveData(uid), {
    name: 'Leitora',
    readerTitle: 'Viajante',
    pawnId: 'owl',
  });
  cloudV5Like = addBook(cloudV5Like, {
    title: 'O Nome do Vento',
    author: 'Patrik Rothfus',
    genre: 'Fantasia',
    totalPages: 656,
    status: 'reading',
    personalReward: 'Café especial',
  });
  // Simula livro v5 remoto sem updatedAt, coverUrl ou rating
  const bookId = cloudV5Like.books[0].id;
  cloudV5Like.books[0].createdAt = '2026-10-01T10:00:00.000Z';
  cloudV5Like.books[0].startedAt = '2026-10-01T10:05:00.000Z';
  delete cloudV5Like.books[0].updatedAt;
  delete cloudV5Like.books[0].coverUrl;
  delete cloudV5Like.books[0].rating;
  cloudV5Like.board.totalSteps = 13;

  // Sem edições locais, não há progresso não mesclado
  assert.equal(hasUnmergedLocalProgress(cloudV5Like, structuredClone(cloudV5Like)), false);

  // Jogador edita APENAS o autor localmente (e falha com permission-denied -> pendingCloudSync = true)
  const localEditedAuthor = updateBook(structuredClone(cloudV5Like), bookId, {
    author: 'Patrick Rothfuss',
  });
  localEditedAuthor.books[0].updatedAt = new Date(Date.now() + 10_000).toISOString();

  assert.equal(
    hasUnmergedLocalProgress(cloudV5Like, localEditedAuthor),
    true,
    'Edição local apenas de autor deve ser detectada para não ser descartada ao recarregar'
  );
  assert.equal(
    hasUnmergedSubstantiveProgress(cloudV5Like, localEditedAuthor),
    true,
    'cloudImport também deve reconhecer edição local de metadados do livro'
  );

  // Reconciliação preserva o autor corrigido e todos os 13 passos
  const reconciledAuthor = mergeLocalAndCloudSaves(cloudV5Like, localEditedAuthor, uid);
  assert.equal(reconciledAuthor.books[0].author, 'Patrick Rothfuss');
  assert.equal(reconciledAuthor.board.totalSteps, 13);

  // Edição de avaliação (1..5 e null) e capa HTTPS também são detectadas
  const localEditedRating = updateBook(structuredClone(cloudV5Like), bookId, {
    rating: 5,
    coverUrl: 'https://covers.openlibrary.org/b/id/8235116-L.jpg',
  });
  localEditedRating.books[0].updatedAt = new Date(Date.now() + 20_000).toISOString();
  assert.equal(hasUnmergedLocalProgress(cloudV5Like, localEditedRating), true);

  const reconciledRating = mergeLocalAndCloudSaves(cloudV5Like, localEditedRating, uid);
  assert.equal(reconciledRating.books[0].rating, 5);
  assert.equal(
    reconciledRating.books[0].coverUrl,
    'https://covers.openlibrary.org/b/id/8235116-L.jpg'
  );

  // Cópia local MAIS ANTIGA que a nuvem NÃO dispara falso positivo
  const staleLocal = structuredClone(reconciledRating);
  staleLocal.books[0].author = 'Nome Antigo';
  staleLocal.books[0].updatedAt = '2026-10-02T10:00:00.000Z';
  assert.equal(hasUnmergedLocalProgress(reconciledRating, staleLocal), false);
});
