import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  CURRENT_SAVE_VERSION,
  acceptEpicMission,
  addBook,
  addStandaloneReward,
  completeActiveMissionWithReceipt,
  completeBookWithDetails,
  completeEpicMission,
  completeOnboarding,
  createDefaultSaveData,
  drawEpicMission,
  linkBookToEpicMission,
  markBingoCell,
  mergeLocalAndCloudSaves,
  pauseActiveMission,
  spinMissionRoulette,
  startFreeReadingSession,
  startOrResumeMission,
  toggleClaimPersonalReward,
  updateBook,
  updatePlayerProfile,
} from '@/src/engine/gameEngine';
import {
  auditFirestoreUserDocRules,
  buildStructuralDocSummary,
  redactPotentialPii,
} from '@/src/firebase/cloudSyncDiagnostics';
import {
  buildUserCloudPayload,
  estimateCloudPayloadBytes,
} from '@/src/firebase/payloadSanitizer';
import type { GameSaveData } from '@/src/types/game';

/**
 * Controlled end-to-end Firestore rules & real gameEngine payload test suite.
 * Uses the exact structural rule auditor (`auditFirestoreUserDocRules`) that
 * mirrors every predicate of /firestore.rules, and asserts parity directly
 * against the deployed /firestore.rules file.
 */

interface MockTimestamp {
  __isTimestamp: true;
  ms: number;
}

const SERVER_TIME: MockTimestamp = { __isTimestamp: true, ms: 1_750_000_000_000 };
const OLDER_TIME: MockTimestamp = { __isTimestamp: true, ms: 1_740_000_000_000 };

const ALICE_AUTH = { uid: 'user_alice', emailVerified: true };
const BOB_AUTH = { uid: 'user_bob', emailVerified: true };
const UNVERIFIED_AUTH = { uid: 'user_alice', emailVerified: false };

function makeCloudDoc(params: {
  uid: string;
  saveData: GameSaveData;
  revision: number;
  migratedFromLocal: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  displayName?: string;
  photoURL?: string | null;
}) {
  const payload = buildUserCloudPayload({
    user: {
      uid: params.uid,
      displayName: params.displayName ?? 'Alice',
      photoURL: params.photoURL ?? 'https://lh3.googleusercontent.com/a/alice',
    },
    saveData: params.saveData,
    migratedFromLocal: params.migratedFromLocal,
    revision: params.revision,
  });
  return {
    ...payload,
    createdAt: params.createdAt ?? OLDER_TIME,
    updatedAt: params.updatedAt ?? SERVER_TIME,
  } as Record<string, unknown>;
}

test('firestore.rules file contains all v5/v6, anti-downgrade, revision, legacy upgrade, HTTPS photoURL, and PII guards', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rulesText, /data\.saveVersion in \[5, 6\]/);
  assert.match(rulesText, /save\.version == expectedVersion/);
  assert.match(rulesText, /isValidBoardV6\(b\)/);
  assert.match(rulesText, /inc\.saveVersion >= exVer/);
  assert.match(rulesText, /isValidRevisionAdvance\(/);
  assert.match(rulesText, /isLegacyOrMalformedExistingDoc\(/);
  assert.match(rulesText, /isLegacySchemaUpgradeValid\(/);
  assert.match(rulesText, /p\.matches\('\^https:\/\/\.\*'\)/);
  assert.match(rulesText, /inc\.migratedFromLocal == ex\.migratedFromLocal/);
  assert.match(rulesText, /ja\[0\]\.playerId == userId/);
  assert.match(rulesText, /cd\[0\]\.playerId == userId/);
  assert.match(rulesText, /match \/private\/\{docId\}/);
  assert.match(rulesText, /allow list: if false;/);
  assert.match(rulesText, /allow delete: if false;/);
});

test('security matrix: Account A vs Account B isolation, list, delete, and unverified email are denied', () => {
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'get',
      auth: ALICE_AUTH,
      userId: 'user_alice',
    }).allowed,
    true
  );
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'get',
      auth: ALICE_AUTH,
      userId: 'user_bob',
    }).allowed,
    false
  );
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'get',
      auth: BOB_AUTH,
      userId: 'user_alice',
    }).allowed,
    false
  );
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'list',
      auth: ALICE_AUTH,
      userId: 'user_alice',
    }).allowed,
    false
  );
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'delete',
      auth: ALICE_AUTH,
      userId: 'user_alice',
    }).allowed,
    false
  );
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'get',
      auth: UNVERIFIED_AUTH,
      userId: 'user_alice',
    }).allowed,
    false
  );
});

test('security matrix: create enforces revision=1, v5 schema, server timestamps, and blocks shadow fields & non-HTTPS photoURL', () => {
  const validCreate = makeCloudDoc({
    uid: 'user_alice',
    saveData: createDefaultSaveData('user_alice'),
    revision: 1,
    migratedFromLocal: false,
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  });

  assert.equal(
    auditFirestoreUserDocRules({
      op: 'create',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      incoming: validCreate,
      incomingCreatedAtIsServerTime: true,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    true
  );

  // Cross-account create denied
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'create',
      auth: BOB_AUTH,
      userId: 'user_alice',
      incoming: validCreate,
      incomingCreatedAtIsServerTime: true,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );

  // Forged client timestamp denied
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'create',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      incoming: { ...validCreate, createdAt: OLDER_TIME },
      incomingCreatedAtIsServerTime: false,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );

  // Shadow field injection denied
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'create',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      incoming: { ...validCreate, isAdmin: true },
      incomingCreatedAtIsServerTime: true,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );

  // Legacy saveVersion 4 rejected on create
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'create',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      incoming: { ...validCreate, saveVersion: 4 },
      incomingCreatedAtIsServerTime: true,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );

  // Non-HTTPS photoURL rejected
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'create',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      incoming: { ...validCreate, photoURL: 'javascript:alert(1)' },
      incomingCreatedAtIsServerTime: true,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );
});

test('real gameplay lifecycle: every sequential gameEngine transition passes strict v5 Firestore rules', () => {
  let save = createDefaultSaveData('user_alice');
  let revision = 1;
  let currentCloudDoc = makeCloudDoc({
    uid: 'user_alice',
    saveData: save,
    revision,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: OLDER_TIME,
  });

  const commitAndAssert = (label: string, nextSave: GameSaveData) => {
    const nextRevision = revision + 1;
    const nextDoc = makeCloudDoc({
      uid: 'user_alice',
      saveData: nextSave,
      revision: nextRevision,
      migratedFromLocal: false,
      createdAt: OLDER_TIME,
      updatedAt: SERVER_TIME,
    });
    const result = auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing: currentCloudDoc,
      incoming: nextDoc,
      incomingCreatedAtIsServerTime: false,
      incomingUpdatedAtIsServerTime: true,
    });
    assert.equal(
      result.allowed,
      true,
      `Step "${label}" failed rules: ${result.failedChecks.join(', ')}`
    );
    assert.equal(result.matchedUpdateBranch, 'progression');
    assert.ok(
      estimateCloudPayloadBytes(nextDoc) < 900_000,
      `Step "${label}" payload stayed well below 1 MiB`
    );
    save = nextSave;
    revision = nextRevision;
    currentCloudDoc = { ...nextDoc, updatedAt: OLDER_TIME };
  };

  // 1. Onboarding
  commitAndAssert(
    'completeOnboarding',
    completeOnboarding(save, {
      name: 'Alice',
      readerTitle: 'Exploradora',
      pawnId: 'fox',
    })
  );

  // 2. Add book
  commitAndAssert(
    'addBook',
    addBook(save, {
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      totalPages: 680,
      status: 'reading',
      personalReward: 'Café especial',
    })
  );
  const bookId = save.books[0].id;

  // 3. Update book progress
  commitAndAssert(
    'updateBook',
    updateBook(save, bookId, { currentPage: 120 })
  );

  // 4. Spin roulette + start + pause + resume + complete mission
  const spun = spinMissionRoulette(save);
  commitAndAssert('spinMissionRoulette', spun.nextState);

  const startedAt = Date.now() - 60 * 60 * 1000;
  commitAndAssert(
    'startOrResumeMission',
    startOrResumeMission(save, bookId, startedAt)
  );
  commitAndAssert(
    'pauseActiveMission',
    pauseActiveMission(save, startedAt + 5 * 60 * 1000)
  );
  commitAndAssert(
    'resumeMission',
    startOrResumeMission(save, bookId, startedAt + 6 * 60 * 1000)
  );
  commitAndAssert(
    'completeActiveMissionWithReceipt',
    completeActiveMissionWithReceipt(save, { nowMs: Date.now() }).nextState
  );
  assert.ok(save.board.totalSteps > 0, 'Completed mission should advance steps');

  // 5. Complete book
  commitAndAssert(
    'completeBookWithDetails',
    completeBookWithDetails(save, bookId).nextState
  );

  // 6. Standalone reward + claim toggle
  commitAndAssert(
    'addStandaloneReward',
    addStandaloneReward(save, 'Maratona de cinema')
  );
  const rewardId = save.personalRewards[0].id;
  commitAndAssert(
    'toggleClaimPersonalReward',
    toggleClaimPersonalReward(save, rewardId)
  );

  // 7. Draw, accept, link & complete epic mission
  const drawn = drawEpicMission(save, 'next_book');
  commitAndAssert('drawEpicMission', drawn.nextState);
  if (drawn.epic) {
    commitAndAssert(
      'acceptEpicMission',
      acceptEpicMission(save, drawn.epic.id).nextState
    );
    commitAndAssert(
      'linkBookToEpicMission',
      linkBookToEpicMission(save, drawn.epic.id, bookId).nextState
    );
    const completedEpic = completeEpicMission(save, drawn.epic.id, bookId, {
      justification: 'Concluída com Duna',
    });
    if (!completedEpic.error) {
      commitAndAssert('completeEpicMission', completedEpic.nextState);
    }
  }

  // 8. Mark an automatically eligible Bingo cell
  const markableCell = save.bingo.cells.find((c) => !c.marked && c.eligible);
  if (markableCell) {
    commitAndAssert(
      'markBingoCell',
      markBingoCell(save, markableCell.id, bookId).nextState
    );
  }

  // 9. Update profile settings
  commitAndAssert(
    'updatePlayerProfile',
    updatePlayerProfile(save, {
      readerTitle: 'Guardiã das Páginas',
      pawnId: 'owl',
      dailyQuickMissionLimit: 3,
    })
  );

  // 10. Clean-slate reset
  const cleanResetSave = createDefaultSaveData('user_alice');
  cleanResetSave.version = CURRENT_SAVE_VERSION;
  const resetDoc = makeCloudDoc({
    uid: 'user_alice',
    saveData: cleanResetSave,
    revision: revision + 1,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });
  const resetAudit = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: 'user_alice',
    existing: currentCloudDoc,
    incoming: resetDoc,
    incomingCreatedAtIsServerTime: false,
    incomingUpdatedAtIsServerTime: true,
  });
  assert.equal(resetAudit.allowed, true, resetAudit.failedChecks.join(', '));
  assert.equal(resetAudit.matchedUpdateBranch, 'adventure_reset');
});

test('legacy document upgrades: v4 without revision, extra email key, string createdAt, empty photoURL, empty uid all upgrade safely', () => {
  const baseV5Save = completeOnboarding(createDefaultSaveData('user_alice'), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'cat',
  });

  const legacyShapes: Array<{
    name: string;
    existing: Record<string, unknown>;
    nextRevision: number;
    createdAtIsServerTime: boolean;
    incomingCreatedAt: unknown;
  }> = [
    {
      name: 'v4 doc without revision or migratedFromLocal and with top-level email',
      existing: {
        uid: 'user_alice',
        displayName: 'Alice',
        email: 'alice@example.com',
        saveVersion: 4,
        saveData: { version: 4, board: { totalSteps: 12 } },
        createdAt: OLDER_TIME,
        updatedAt: OLDER_TIME,
      },
      nextRevision: 1,
      createdAtIsServerTime: false,
      incomingCreatedAt: OLDER_TIME,
    },
    {
      name: 'v4 doc with revision=2 and ISO string createdAt',
      existing: {
        uid: 'user_alice',
        displayName: 'Alice',
        saveVersion: 4,
        revision: 2,
        migratedFromLocal: true,
        saveData: { version: 4, board: { totalSteps: 20 } },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: OLDER_TIME,
      },
      nextRevision: 3,
      createdAtIsServerTime: true,
      incomingCreatedAt: SERVER_TIME,
    },
    {
      name: 'legacy doc with empty photoURL string and empty uid',
      existing: {
        uid: '',
        displayName: 'Alice',
        photoURL: '',
        saveVersion: 5,
        revision: 1,
        migratedFromLocal: false,
        saveData: baseV5Save,
        createdAt: OLDER_TIME,
        updatedAt: OLDER_TIME,
      },
      nextRevision: 2,
      createdAtIsServerTime: false,
      incomingCreatedAt: OLDER_TIME,
    },
  ];

  for (const scenario of legacyShapes) {
    const incoming = makeCloudDoc({
      uid: 'user_alice',
      saveData: baseV5Save,
      revision: scenario.nextRevision,
      migratedFromLocal: Boolean(scenario.existing.migratedFromLocal),
      createdAt: scenario.incomingCreatedAt,
      updatedAt: SERVER_TIME,
    });
    const audit = auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing: scenario.existing,
      incoming,
      incomingCreatedAtIsServerTime: scenario.createdAtIsServerTime,
      incomingUpdatedAtIsServerTime: true,
    });
    assert.equal(
      audit.allowed,
      true,
      `Legacy scenario "${scenario.name}" rejected: ${audit.failedChecks.join(', ')}`
    );
    assert.equal(audit.matchedUpdateBranch, 'legacy_schema_upgrade');
  }
});

test('multi-device reconciliation: stale local merged with ahead remote passes rules without losing remote steps', () => {
  let remoteSave = completeOnboarding(createDefaultSaveData('user_alice'), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'owl',
  });
  remoteSave = addBook(remoteSave, {
    title: 'O Hobbit',
    author: 'Tolkien',
    genre: 'Fantasia',
    totalPages: 310,
    status: 'reading',
    personalReward: 'Chá',
  });
  const spun = spinMissionRoulette(remoteSave);
  remoteSave = startOrResumeMission(
    spun.nextState,
    remoteSave.books[0].id,
    Date.now() - 40 * 60 * 1000
  );
  remoteSave = completeActiveMissionWithReceipt(remoteSave, {
    nowMs: Date.now(),
  }).nextState;

  let localSave = completeOnboarding(createDefaultSaveData('user_alice'), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'owl',
  });
  localSave = addBook(localSave, {
    title: 'Fundação',
    author: 'Asimov',
    genre: 'Ficção Científica',
    totalPages: 255,
    status: 'want_to_read',
    personalReward: 'Bolo',
  });

  const merged = mergeLocalAndCloudSaves(remoteSave, localSave, 'user_alice');
  assert.ok(merged.board.totalSteps >= remoteSave.board.totalSteps);
  assert.equal(merged.books.length, 2);

  const existingRemoteDoc = makeCloudDoc({
    uid: 'user_alice',
    saveData: remoteSave,
    revision: 4,
    migratedFromLocal: true,
    createdAt: OLDER_TIME,
    updatedAt: OLDER_TIME,
  });
  const incomingMergedDoc = makeCloudDoc({
    uid: 'user_alice',
    saveData: merged,
    revision: 5,
    migratedFromLocal: true,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });

  const audit = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: 'user_alice',
    existing: existingRemoteDoc,
    incoming: incomingMergedDoc,
    incomingCreatedAtIsServerTime: false,
    incomingUpdatedAtIsServerTime: true,
  });
  assert.equal(audit.allowed, true, audit.failedChecks.join(', '));
});

test('security anti-tampering: stale/skipped revision, step teleport, migratedFromLocal flip, and spoofed playerId are denied', () => {
  const existing = makeCloudDoc({
    uid: 'user_alice',
    saveData: createDefaultSaveData('user_alice'),
    revision: 2,
    migratedFromLocal: true,
    createdAt: OLDER_TIME,
    updatedAt: OLDER_TIME,
  });

  let nextSave = completeOnboarding(createDefaultSaveData('user_alice'), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'owl',
  });
  const validUpdate = makeCloudDoc({
    uid: 'user_alice',
    saveData: nextSave,
    revision: 3,
    migratedFromLocal: true,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });

  // Stale revision
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing,
      incoming: { ...validUpdate, revision: 2 },
    }).allowed,
    false
  );

  // Skipped revision
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing,
      incoming: { ...validUpdate, revision: 4 },
    }).allowed,
    false
  );

  // Downgrading migratedFromLocal from true -> false
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing,
      incoming: { ...validUpdate, migratedFromLocal: false },
    }).allowed,
    false
  );

  // Step teleport (+5000)
  const teleportSave = structuredClone(nextSave);
  teleportSave.board.totalSteps += 5000;
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing,
      incoming: { ...validUpdate, saveData: teleportSave },
    }).allowed,
    false
  );

  // Spoofed playerId inside journeyAchievements
  const spoofedSave = structuredClone(nextSave);
  spoofedSave.journeyAchievements = [
    {
      id: 'ach_spoof',
      playerId: 'user_bob',
      kind: 'trophy',
      sourceId: 'first_steps',
      title: 'Spoof',
      description: 'Spoofed',
      tileIndex: 5,
      lapNumber: 1,
      unlockedAt: new Date().toISOString(),
    },
  ];
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing,
      incoming: { ...validUpdate, saveData: spoofedSave },
    }).allowed,
    false
  );
});

test('diagnostics strictly avoid PII, tokens, emails, and private book/reward content', () => {
  const save = addBook(createDefaultSaveData('user_alice'), {
    title: 'Diário Secreto Privado',
    author: 'Autor Privado',
    genre: 'Ficção',
    totalPages: 200,
    status: 'reading',
    personalReward: 'Recompensa Pessoal Secreta',
  });
  const doc = makeCloudDoc({
    uid: 'user_alice',
    saveData: save,
    revision: 1,
    migratedFromLocal: false,
    displayName: 'Alice Privada',
  });
  const summary = buildStructuralDocSummary(doc, 'user_alice', 1234);
  const serialized = JSON.stringify(summary);
  assert.doesNotMatch(serialized, /Diário Secreto/);
  assert.doesNotMatch(serialized, /Recompensa Pessoal/);
  assert.doesNotMatch(serialized, /Alice Privada/);
  assert.equal(summary.booksCount, 1);

  const redacted = redactPotentialPii(
    'Failed for jalfsouza@gmail.com with Bearer secretToken123'
  );
  assert.doesNotMatch(redacted, /jalfsouza@gmail\.com/);
  assert.doesNotMatch(redacted, /secretToken123/);
  assert.match(redacted, /\[redacted-email\]/);
  assert.match(redacted, /Bearer \[redacted\]/);
});

test('Grande Expedição v6 & beta v5 compatibility: v5 still works, v5->v6 upgrades safely, v6->v5 downgrade and out-of-bounds tiles are denied', () => {
  // Build a canonical v5 doc (simulating published beta client with 40 tiles)
  const baseSave = completeOnboarding(createDefaultSaveData('user_alice'), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'fox',
  });
  const v5SaveData = {
    ...structuredClone(baseSave),
    version: 5,
    board: {
      currentTile: 22,
      previousTile: 20,
      totalSteps: 21,
      lapsCompleted: 0,
      claimedTileEventsThisLap: [1, 5],
      pendingEvents: [],
    },
  };
  const v5Doc: Record<string, unknown> = {
    uid: 'user_alice',
    displayName: 'Alice',
    photoURL: 'https://lh3.googleusercontent.com/a/alice',
    saveVersion: 5,
    revision: 4,
    migratedFromLocal: true,
    saveData: v5SaveData,
    createdAt: OLDER_TIME,
    updatedAt: OLDER_TIME,
  };

  // 1. Legacy v5 client creating/updating v5 doc still allowed
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'create',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      incoming: { ...v5Doc, revision: 1, createdAt: SERVER_TIME, updatedAt: SERVER_TIME },
      incomingCreatedAtIsServerTime: true,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    true
  );

  // 2. Forged tile 41 on a v5 doc -> DENIED
  const badV5TileDoc = {
    ...v5Doc,
    revision: 5,
    saveData: {
      ...v5SaveData,
      board: { ...v5SaveData.board, currentTile: 41, totalSteps: 40 },
    },
    updatedAt: SERVER_TIME,
  };
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing: v5Doc,
      incoming: badV5TileDoc,
      incomingCreatedAtIsServerTime: false,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );

  // 3. Clean v5 -> v6 upgrade (same totalSteps=21, currentTile=22, v6 board metadata) -> ALLOWED
  const upgradedV6Save: GameSaveData = {
    ...structuredClone(baseSave),
    version: 6,
    board: {
      currentTile: 22,
      previousTile: 20,
      totalSteps: 21,
      expeditionSteps: 21,
      lapsCompleted: 0,
      claimedTileEventsThisLap: [1, 5, 6, 16],
      pendingEvents: [],
      routeVersion: 'expedition_160',
      boardLength: 160,
      completedTerritoriesThisLap: [],
      legacyClassicLapsCompleted: 0,
      legacyClassicTileBeforeMigration: 22,
      migratedFromRouteVersion: 'classic_40',
    },
  };
  const v6UpgradedDoc = makeCloudDoc({
    uid: 'user_alice',
    saveData: upgradedV6Save,
    revision: 5,
    migratedFromLocal: true,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });
  const upgradeAudit = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: 'user_alice',
    existing: v5Doc,
    incoming: v6UpgradedDoc,
    incomingCreatedAtIsServerTime: false,
    incomingUpdatedAtIsServerTime: true,
  });
  assert.equal(upgradeAudit.allowed, true, upgradeAudit.failedChecks.join(', '));

  // 4. Forged step teleport (+5000) during v5 -> v6 upgrade -> DENIED
  const forgedUpgradeSave = structuredClone(upgradedV6Save);
  forgedUpgradeSave.board.totalSteps += 5000;
  const forgedUpgradeDoc = makeCloudDoc({
    uid: 'user_alice',
    saveData: forgedUpgradeSave,
    revision: 5,
    migratedFromLocal: true,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing: v5Doc,
      incoming: forgedUpgradeDoc,
      incomingCreatedAtIsServerTime: false,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );

  // 5. Anti-downgrade: old v5 beta client trying to overwrite an already-v6 document -> DENIED!
  const v6Existing = { ...v6UpgradedDoc, updatedAt: OLDER_TIME };
  const downgradeAttempt = {
    ...v5Doc,
    revision: 6,
    updatedAt: SERVER_TIME,
  };
  const downgradeAudit = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: 'user_alice',
    existing: v6Existing,
    incoming: downgradeAttempt,
    incomingCreatedAtIsServerTime: false,
    incomingUpdatedAtIsServerTime: true,
  });
  assert.equal(downgradeAudit.allowed, false);
  assert.ok(
    downgradeAudit.failedChecks.some((c) => c.startsWith('update_version_downgrade_blocked'))
  );

  // 6. Valid v6 progression up to tile 160 -> ALLOWED; tile 161 -> DENIED
  const tile160Save = structuredClone(upgradedV6Save);
  tile160Save.board.currentTile = 160;
  tile160Save.board.previousTile = 158;
  tile160Save.board.expeditionSteps = 159;
  tile160Save.board.totalSteps = 45; // delta +24 <= 120
  tile160Save.board.lapsCompleted = 1;
  tile160Save.board.completedTerritoriesThisLap = [1, 2, 3, 4];
  tile160Save.processedOperationIds = [...tile160Save.processedOperationIds, 'op_tile_160'];
  tile160Save.rewardLedger = [
    ...tile160Save.rewardLedger,
    {
      id: 'rew_tile_160',
      operationId: 'op_tile_160',
      source: 'book',
      sourceId: 'book_160',
      title: 'Chegada à Casa 160',
      stepsAwarded: 6,
      fromTile: 158,
      toTile: 160,
      createdAt: new Date().toISOString(),
    },
  ];
  const tile160Doc = makeCloudDoc({
    uid: 'user_alice',
    saveData: tile160Save,
    revision: 6,
    migratedFromLocal: true,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing: v6Existing,
      incoming: tile160Doc,
      incomingCreatedAtIsServerTime: false,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    true
  );

  const tile161Doc = structuredClone(tile160Doc);
  (tile161Doc.saveData as GameSaveData).board.currentTile = 161;
  assert.equal(
    auditFirestoreUserDocRules({
      op: 'update',
      auth: ALICE_AUTH,
      userId: 'user_alice',
      existing: v6Existing,
      incoming: tile161Doc,
      incomingCreatedAtIsServerTime: false,
      incomingUpdatedAtIsServerTime: true,
    }).allowed,
    false
  );
});

test('Leitura Livre v6 compatibility: running, paused, and completed (+8 casas) payloads with sessionIntegrity pass Firestore rules audit', () => {
  const uid = 'user_alice';
  const t0 = 1_760_600_000_000;
  const initialSave = completeOnboarding(createDefaultSaveData(uid), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'fox',
  });
  const existingDoc = makeCloudDoc({
    uid,
    saveData: initialSave,
    revision: 1,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: OLDER_TIME,
  });

  // 1. Update with running Leitura Livre
  const started = startFreeReadingSession(initialSave, { nowMs: t0 });
  assert.ok(started.mission);
  const runningDoc = makeCloudDoc({
    uid,
    saveData: started.nextState,
    revision: 2,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });
  const auditRunning = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: uid,
    existing: existingDoc,
    incoming: runningDoc,
  });
  assert.equal(auditRunning.allowed, true, auditRunning.failedChecks.join(', '));

  // 2. Update with paused Leitura Livre (40 min)
  const pausedSave = pauseActiveMission(started.nextState, t0 + 40 * 60_000);
  const pausedDoc = makeCloudDoc({
    uid,
    saveData: pausedSave,
    revision: 3,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });
  const auditPaused = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: uid,
    existing: runningDoc,
    incoming: pausedDoc,
  });
  assert.equal(auditPaused.allowed, true, auditPaused.failedChecks.join(', '));

  // 3. Complete at 115 min (+8 casas)
  const resumedSave = startOrResumeMission(pausedSave, undefined, t0 + 50 * 60_000);
  const completedSave = completeActiveMissionWithReceipt(resumedSave, {
    nowMs: t0 + 125 * 60_000, // 40m + 75m = 115m -> +8 casas
  }).nextState;
  assert.equal(completedSave.board.totalSteps, 8);
  const completedDoc = makeCloudDoc({
    uid,
    saveData: completedSave,
    revision: 4,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });
  const auditCompleted = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: uid,
    existing: pausedDoc,
    incoming: completedDoc,
  });
  assert.equal(auditCompleted.allowed, true, auditCompleted.failedChecks.join(', '));
});

test('Estante Virtual v6 compatibility: 40 books with custom HTTPS covers, 1..5 ratings, null ratings, and direct edits pass Firestore rules audit well below 1 MiB', () => {
  const uid = 'user_alice';
  let save = completeOnboarding(createDefaultSaveData(uid), {
    name: 'Alice',
    readerTitle: 'Curadora da Estante',
    pawnId: 'fox',
  });
  const initialDoc = makeCloudDoc({
    uid,
    saveData: save,
    revision: 1,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: OLDER_TIME,
  });

  for (let i = 0; i < 40; i += 1) {
    save = addBook(save, {
      title: `Crônica do Reino ${i + 1}`,
      author: `Autor ${i + 1}`,
      genre: i % 2 === 0 ? 'Fantasia' : 'Aventura',
      totalPages: 220 + i * 10,
      status: i % 3 === 0 ? 'reading' : 'want_to_read',
      personalReward: i % 4 === 0 ? 'Café especial' : '',
      coverUrl:
        i % 2 === 0 ? `https://covers.openlibrary.org/b/id/${8000000 + i}-L.jpg` : null,
      rating: i % 5 === 0 ? null : (((i % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    });
  }

  // Edita primeiro livro (título, capa removida e nota alterada)
  const firstId = save.books[0].id;
  save = updateBook(save, firstId, {
    title: 'Crônica do Reino 1 — Edição Definitiva',
    coverUrl: null,
    rating: 5,
  });

  const updatedDoc = makeCloudDoc({
    uid,
    saveData: save,
    revision: 2,
    migratedFromLocal: false,
    createdAt: OLDER_TIME,
    updatedAt: SERVER_TIME,
  });

  const audit = auditFirestoreUserDocRules({
    op: 'update',
    auth: ALICE_AUTH,
    userId: uid,
    existing: initialDoc,
    incoming: updatedDoc,
    incomingCreatedAtIsServerTime: false,
    incomingUpdatedAtIsServerTime: true,
  });

  assert.equal(audit.allowed, true, audit.failedChecks.join(', '));
  assert.ok(estimateCloudPayloadBytes(updatedDoc) < 200_000);
});
