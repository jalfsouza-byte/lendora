import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  addBook,
  addStandaloneReward,
  completeActiveMissionWithReceipt,
  completeOnboarding,
  createDefaultSaveData,
  startFreeReadingSession,
  updateBook,
  updatePlayerProfile,
} from '@/src/engine/gameEngine';
import {
  buildClubExplorerMarkers,
  buildClubJourneyRoster,
  buildSharedProgressSnapshotFromSave,
  clearPendingClubProgressSync,
  formatRelativeClubSyncTime,
  getExplorerProgressPercent,
  getSharedProgressFingerprint,
  hasSharedProgressChanged,
  loadPendingClubProgressSync,
  parseClubProgressDoc,
  savePendingClubProgressSync,
  shouldAcceptIncomingProgress,
} from '@/src/firebase/clubProgressHelpers';
import {
  DEFAULT_CLUB_SHARING_PREFERENCES,
  type ClubMember,
  type ClubMemberProgress,
} from '@/src/types/club';

function makeMember(
  uid: string,
  nickname: string,
  overrides: Partial<ClubMember> = {}
): ClubMember {
  return {
    uid,
    clubId: 'club_lendora_e3a',
    nickname,
    pawnId: 'owl',
    role: 'member',
    status: 'active',
    sharingPreferences: {
      ...DEFAULT_CLUB_SHARING_PREFERENCES,
      shareBoardPosition: true,
    },
    joinedAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeProgress(
  uid: string,
  overrides: Partial<ClubMemberProgress> = {}
): ClubMemberProgress {
  return {
    uid,
    clubId: 'club_lendora_e3a',
    pawnId: 'owl',
    currentTile: 12,
    lapsCompleted: 0,
    totalSteps: 11,
    routeVersion: 'expedition_160',
    revision: 1,
    updatedAt: '2026-11-24T12:00:00.000Z',
    ...overrides,
  };
}

test('E3A-U01. firestore.rules binds /progress visibility to active club membership and blocks collection listing', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rulesText, /function isValidClubProgressDoc\(/);
  assert.match(rulesText, /function isActiveClubMember\(/);
  assert.match(rulesText, /function isActiveClubMemberAfter\(/);
  assert.match(rulesText, /match \/progress\/\{memberUid\}/);
  assert.match(rulesText, /isActiveClubMember\(clubId, memberUid\)/);
  assert.match(rulesText, /isActiveClubMemberAfter\(clubId, memberUid\)/);
  assert.match(rulesText, /allow list: if false;/);
});

test('E3A-U02. Solo player and 1-member club produce zero fellow markers without errors', () => {
  // Solo (no club)
  assert.deepEqual(
    buildClubExplorerMarkers({
      currentUserUid: 'uid_a',
      members: [],
      progressByUid: {},
    }),
    []
  );
  assert.deepEqual(
    buildClubJourneyRoster({
      currentUserUid: 'uid_a',
      ownSnapshot: null,
      members: [],
      progressByUid: {},
    }),
    []
  );

  // 1-member club (founder alone)
  const soloFounder = makeMember('uid_a', 'Alice', {
    role: 'founder',
    pawnId: 'fox',
  });
  const markers = buildClubExplorerMarkers({
    currentUserUid: 'uid_a',
    members: [soloFounder],
    progressByUid: {
      uid_a: makeProgress('uid_a', { pawnId: 'fox', currentTile: 27 }),
    },
  });
  assert.equal(markers.length, 0);

  const roster = buildClubJourneyRoster({
    currentUserUid: 'uid_a',
    ownSnapshot: {
      pawnId: 'fox',
      currentTile: 27,
      lapsCompleted: 0,
      totalSteps: 26,
      routeVersion: 'expedition_160',
    },
    members: [soloFounder],
    progressByUid: {
      uid_a: makeProgress('uid_a', { pawnId: 'fox', currentTile: 27 }),
    },
  });
  assert.equal(roster.length, 1);
  assert.equal(roster[0].isCurrentUser, true);
  assert.equal(roster[0].tileIndex, 27);
  assert.equal(roster[0].canLocateOnBoard, true);
});

test('E3A-U03. 6-member club shows all active members automatically (including legacy shareBoardPosition=false), preserves same-tile co-occupancy, different laps, and non-competitive ordering', () => {
  const members: ClubMember[] = [
    makeMember('uid_1', 'Fundadora Ana', { role: 'founder', pawnId: 'owl' }),
    makeMember('uid_2', 'Bruno', { pawnId: 'fox' }),
    makeMember('uid_3', 'Carla', { pawnId: 'cat' }),
    makeMember('uid_4', 'Diego (Legado)', {
      pawnId: 'frog',
      sharingPreferences: {
        ...DEFAULT_CLUB_SHARING_PREFERENCES,
        shareBoardPosition: false,
      },
    }),
    makeMember('uid_5', 'Elena (Sem sync)', { pawnId: 'owl' }),
    makeMember('uid_6', 'Fábio (Clássico)', { pawnId: 'cat' }),
  ];

  const progressByUid: Record<string, ClubMemberProgress> = {
    uid_1: makeProgress('uid_1', { pawnId: 'owl', currentTile: 45, lapsCompleted: 0, totalSteps: 44 }),
    uid_2: makeProgress('uid_2', { pawnId: 'fox', currentTile: 45, lapsCompleted: 1, totalSteps: 204 }),
    uid_3: makeProgress('uid_3', { pawnId: 'cat', currentTile: 132, lapsCompleted: 2, totalSteps: 451 }),
    uid_4: makeProgress('uid_4', { pawnId: 'frog', currentTile: 99, lapsCompleted: 0, totalSteps: 98 }),
    uid_6: makeProgress('uid_6', {
      pawnId: 'cat',
      currentTile: 28,
      lapsCompleted: 0,
      totalSteps: 27,
      routeVersion: 'classic_40',
    }),
  };

  const markers = buildClubExplorerMarkers({
    currentUserUid: 'uid_1',
    members,
    progressByUid,
  });

  // All active fellow members with published progress appear automatically (including legacy shareBoardPosition=false uid_4); uid_1 is self and uid_5 hasn't published yet
  assert.deepEqual(
    markers.map((m) => m.id),
    ['uid_2', 'uid_3', 'uid_4', 'uid_6']
  );

  // Co-occupancy on tile 45 with different lap number preserved
  assert.equal(markers[0].tileIndex, 45);
  assert.equal(markers[0].lapsCompleted, 1);
  assert.equal(markers[0].territoryName, 'Porto dos Mapas');

  // Highest territory (121..160)
  assert.equal(markers[1].tileIndex, 132);
  assert.equal(markers[1].territoryName, 'Jardins Reais e Grande Biblioteca');

  // Legacy active member Diego appears automatically at tile 99
  assert.equal(markers[2].tileIndex, 99);
  assert.equal(markers[2].pawnId, 'frog');

  // Legacy classic_40 explorer safely clamped and mapped
  assert.equal(markers[3].tileIndex, 28);
  assert.equal(markers[3].routeVersion, 'classic_40');

  // Roster for ClubView contains all 6 members, current user first, NEVER sorted by totalSteps
  const roster = buildClubJourneyRoster({
    currentUserUid: 'uid_1',
    ownSnapshot: {
      pawnId: 'owl',
      currentTile: 45,
      lapsCompleted: 0,
      totalSteps: 44,
      routeVersion: 'expedition_160',
    },
    members,
    progressByUid,
  });
  assert.deepEqual(
    roster.map((r) => r.uid),
    ['uid_1', 'uid_2', 'uid_3', 'uid_4', 'uid_5', 'uid_6']
  );

  // Legacy active member Diego is automatically visible on the trail without needing a manual toggle
  const diego = roster.find((r) => r.uid === 'uid_4')!;
  assert.equal(diego.shareBoardPosition, true);
  assert.equal(diego.hasPublishedProgress, true);
  assert.equal(diego.tileIndex, 99);
  assert.equal(diego.totalSteps, 98);
  assert.equal(diego.canLocateOnBoard, true);

  // Active member without first published progress shows waiting state (no Casa 1 ghost)
  const elena = roster.find((r) => r.uid === 'uid_5')!;
  assert.equal(elena.shareBoardPosition, true);
  assert.equal(elena.hasPublishedProgress, false);
  assert.equal(elena.tileIndex, null);
  assert.equal(elena.canLocateOnBoard, false);
});

test('E3A-U04. Removed or departing member vanishes immediately even if stale progress entry exists', () => {
  const membersAfterRemoval = [
    makeMember('uid_1', 'Ana', { role: 'founder' }),
  ];
  const staleProgress = {
    uid_1: makeProgress('uid_1', { currentTile: 10 }),
    uid_2: makeProgress('uid_2', { currentTile: 33 }),
  };

  const markers = buildClubExplorerMarkers({
    currentUserUid: 'uid_1',
    members: membersAfterRemoval,
    progressByUid: staleProgress,
  });
  assert.equal(markers.length, 0);
});

test('E3A-U05. Minimal snapshot extraction & deduplication: non-board edits cause zero club writes and leak zero private data', () => {
  let save = completeOnboarding(createDefaultSaveData('uid_alice'), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'owl',
  });
  save = addBook(save, {
    title: 'Segredo Particular',
    author: 'Autor Privado',
    genre: 'Fantasia',
    totalPages: 400,
    status: 'reading',
    personalReward: 'Chocolate quente',
    rating: 5,
  });

  const snap1 = buildSharedProgressSnapshotFromSave(save);
  assert.deepEqual(Object.keys(snap1).sort(), [
    'currentTile',
    'lapsCompleted',
    'pawnId',
    'routeVersion',
    'totalSteps',
  ]);
  assert.doesNotMatch(JSON.stringify(snap1), /Segredo Particular|Chocolate|Autor/);

  // Edit book author, rating, and add a personal reward (no board change)
  const bookId = save.books[0].id;
  let afterLibraryEdits = updateBook(save, bookId, {
    author: 'Novo Autor Editado',
    rating: 4,
    currentPage: 150,
  });
  afterLibraryEdits = addStandaloneReward(afterLibraryEdits, 'Ir ao cinema');

  const snap2 = buildSharedProgressSnapshotFromSave(afterLibraryEdits);
  assert.equal(hasSharedProgressChanged(snap1, snap2), false);
  assert.equal(
    getSharedProgressFingerprint(snap1),
    getSharedProgressFingerprint(snap2)
  );

  // Change mascot pawn -> detected as a real shared change
  const afterPawnChange = updatePlayerProfile(afterLibraryEdits, {
    pawnId: 'fox',
  });
  const snap3 = buildSharedProgressSnapshotFromSave(afterPawnChange);
  assert.equal(hasSharedProgressChanged(snap2, snap3), true);
  assert.equal(snap3.pawnId, 'fox');

  // Complete a 25-min Leitura Livre session (+2 casas) -> detected, single reward ledger entry untouched
  const t0 = 1_760_700_000_000;
  const started = startFreeReadingSession(afterPawnChange, { nowMs: t0 });
  const completed = completeActiveMissionWithReceipt(started.nextState, {
    nowMs: t0 + 25 * 60_000,
  }).nextState;
  const snap4 = buildSharedProgressSnapshotFromSave(completed);
  assert.equal(hasSharedProgressChanged(snap3, snap4), true);
  assert.equal(snap4.totalSteps, 2);
  assert.equal(snap4.currentTile, 3);
  assert.equal(completed.rewardLedger.length, 1);
  assert.equal(completed.processedOperationIds.length, 1);
});

test('E3A-U06. shouldAcceptIncomingProgress rejects stale lower revisions and accepts monotonic advances', () => {
  const rev3 = makeProgress('uid_b', {
    revision: 3,
    currentTile: 20,
    totalSteps: 19,
    updatedAt: '2026-11-24T12:05:00.000Z',
  });
  const staleRev2 = makeProgress('uid_b', {
    revision: 2,
    currentTile: 15,
    totalSteps: 14,
    updatedAt: '2026-11-24T12:06:00.000Z',
  });
  const freshRev4 = makeProgress('uid_b', {
    revision: 4,
    currentTile: 24,
    totalSteps: 23,
    updatedAt: '2026-11-24T12:05:30.000Z',
  });

  assert.equal(shouldAcceptIncomingProgress(undefined, rev3), true);
  assert.equal(shouldAcceptIncomingProgress(rev3, staleRev2), false);
  assert.equal(shouldAcceptIncomingProgress(rev3, freshRev4), true);
});

test('E3A-U07. Offline pending progress queue saves, loads, sanitizes, and clears per uid + clubId', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  savePendingClubProgressSync(
    'uid_a',
    'club_1',
    {
      pawnId: 'cat',
      currentTile: 88,
      lapsCompleted: 1,
      totalSteps: 247,
      routeVersion: 'expedition_160',
    },
    mockStorage
  );

  const loaded = loadPendingClubProgressSync('uid_a', 'club_1', mockStorage);
  assert.ok(loaded);
  assert.equal(loaded.snapshot.pawnId, 'cat');
  assert.equal(loaded.snapshot.currentTile, 88);
  assert.equal(loaded.snapshot.lapsCompleted, 1);

  // Scoped strictly to uid + clubId
  assert.equal(loadPendingClubProgressSync('uid_b', 'club_1', mockStorage), null);
  assert.equal(loadPendingClubProgressSync('uid_a', 'club_2', mockStorage), null);

  clearPendingClubProgressSync('uid_a', 'club_1', mockStorage);
  assert.equal(loadPendingClubProgressSync('uid_a', 'club_1', mockStorage), null);
});

test('E3A-U08. parseClubProgressDoc clamps invalid payloads and helper formatters return safe values', () => {
  const parsed = parseClubProgressDoc('uid_x', 'club_x', {
    pawnId: 'invalid_pawn',
    currentTile: 999,
    lapsCompleted: -5,
    totalSteps: -10,
    routeVersion: 'expedition_160',
    revision: 0,
    updatedAt: '2026-11-24T10:00:00.000Z',
  });
  assert.equal(parsed.pawnId, 'owl');
  assert.equal(parsed.currentTile, 160);
  assert.equal(parsed.lapsCompleted, 0);
  assert.equal(parsed.totalSteps, 0);
  assert.equal(parsed.revision, 1);

  assert.equal(getExplorerProgressPercent(80, 'expedition_160'), 50);
  assert.equal(getExplorerProgressPercent(20, 'classic_40'), 50);
  assert.equal(
    formatRelativeClubSyncTime(
      '2026-11-24T11:59:30.000Z',
      Date.parse('2026-11-24T12:00:00.000Z')
    ),
    'agora mesmo'
  );
  assert.equal(
    formatRelativeClubSyncTime(
      '2026-11-24T11:55:00.000Z',
      Date.parse('2026-11-24T12:00:00.000Z')
    ),
    'há 5 min'
  );
});
