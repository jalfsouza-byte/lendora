import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  CURRENT_SAVE_VERSION,
  acceptEpicMission,
  addBook,
  completeActiveMissionWithReceipt,
  completeBookWithDetails,
  completeOnboarding,
  createDefaultSaveData,
  drawEpicMission,
  linkBookToEpicMission,
  markBingoCell,
  mergeLocalAndCloudSaves,
  migrateSaveData,
  pauseActiveMission,
  spinMissionRoulette,
  startFreeReadingSession,
  startOrResumeMission,
  updateBook,
  updatePlayerProfile,
} from '@/src/engine/gameEngine';
import {
  evaluateCloudImportRelationship,
  prepareSaveForCloudImport,
  summarizeSaveProgress,
} from '@/src/firebase/cloudImport';
import {
  buildUserCloudPayload,
  sanitizeGameSaveForCloud,
} from '@/src/firebase/payloadSanitizer';
import type { GameSaveData } from '@/src/types/game';

/**
 * Official Firebase Firestore Emulator test suite using @firebase/rules-unit-testing.
 * Evaluates the REAL rules file through Google's official Firestore Rules CEL engine.
 *
 * Run via:
 *   firebase emulators:exec --only firestore --project gen-lang-client-0499181633 \
 *     "npx tsx --test src/firebase/__tests__/firestoreRules.emulator.test.ts"
 */

const RULES_FILE = process.env.FIRESTORE_RULES_PATH || 'firestore.rules';
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1';
const EMULATOR_PORT = Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8089);

const ALICE_UID = 'u17y90ET7lgZKI9FK4Lkh7tGAIx1';
const BOB_UID = 'u99y90ET7lgZKI9FK4Lkh7tGAIx9';

function makeCreateDoc(
  uid: string,
  saveData: GameSaveData,
  overrides: Record<string, unknown> = {}
) {
  const payload = buildUserCloudPayload({
    user: {
      uid,
      displayName: 'Leitor Teste',
      photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
    },
    saveData,
    migratedFromLocal: false,
    revision: 1,
  });
  return {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

let testEnv: RulesTestEnvironment;

test.before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'gen-lang-client-0499181633',
    firestore: {
      host: EMULATOR_HOST,
      port: EMULATOR_PORT,
      rules: fs.readFileSync(path.resolve(RULES_FILE), 'utf8'),
    },
  });
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
});

test.after(async () => {
  await testEnv.cleanup();
});

test('1. Authenticated verified user creates own v6 document via runTransaction (exact bootstrapUserCloudSession flow)', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();

  const userRef = doc(aliceDb, 'users', ALICE_UID);
  const initialSave = createDefaultSaveData(ALICE_UID);
  initialSave.profile.name = 'Leitor Teste';

  // Read-only initial check (docExisted=false)
  const preSnap = await assertSucceeds(getDoc(userRef));
  assert.equal(preSnap.exists(), false);

  // Exact transactional CREATE
  await assertSucceeds(
    runTransaction(aliceDb, async (tx) => {
      const snap = await tx.get(userRef);
      assert.equal(snap.exists(), false);
      tx.set(userRef, makeCreateDoc(ALICE_UID, initialSave));
    })
  );

  const postSnap = await assertSucceeds(getDoc(userRef));
  assert.equal(postSnap.exists(), true);
  assert.equal(postSnap.data()?.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(postSnap.data()?.saveVersion, 6);
  assert.equal(postSnap.data()?.revision, 1);
});

test('2-4. Unauthenticated, cross-user (A -> B), unverified email, list, and delete are denied', async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const bobDb = testEnv
    .authenticatedContext(BOB_UID, {
      email: 'bob@example.com',
      email_verified: true,
    })
    .firestore();
  const unverifiedDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: false,
    })
    .firestore();

  const aliceSave = createDefaultSaveData(ALICE_UID);
  const bobSave = createDefaultSaveData(BOB_UID);

  // 2. Unauthenticated denied
  await assertFails(setDoc(doc(unauthDb, 'users', ALICE_UID), makeCreateDoc(ALICE_UID, aliceSave)));
  await assertFails(getDoc(doc(unauthDb, 'users', ALICE_UID)));

  // 3. User A cannot create or read User B's document
  await assertFails(setDoc(doc(aliceDb, 'users', BOB_UID), makeCreateDoc(BOB_UID, bobSave)));
  await assertFails(getDoc(doc(aliceDb, 'users', BOB_UID)));

  // 4. Unverified email denied
  await assertFails(getDoc(doc(unverifiedDb, 'users', ALICE_UID)));
  await assertFails(
    setDoc(doc(unverifiedDb, 'users', ALICE_UID), makeCreateDoc(ALICE_UID, aliceSave))
  );

  // Create Alice's doc legitimately, then verify Bob cannot read/update/delete & Alice cannot list/delete
  await assertSucceeds(
    setDoc(doc(aliceDb, 'users', ALICE_UID), makeCreateDoc(ALICE_UID, aliceSave))
  );
  await assertFails(getDoc(doc(bobDb, 'users', ALICE_UID)));
  await assertFails(updateDoc(doc(bobDb, 'users', ALICE_UID), { displayName: 'Hacked' }));
  await assertFails(deleteDoc(doc(aliceDb, 'users', ALICE_UID)));
  await assertFails(getDocs(collection(aliceDb, 'users')));
});

test('5-7. Incomplete payload, extra/shadow fields, invalid revision, non-HTTPS photoURL, and forged timestamp are denied', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const userRef = doc(aliceDb, 'users', ALICE_UID);
  const baseSave = createDefaultSaveData(ALICE_UID);
  const validDoc = makeCreateDoc(ALICE_UID, baseSave);

  // 5. Missing required top-level field
  const incompleteDoc = { ...validDoc } as Record<string, unknown>;
  delete incompleteDoc.migratedFromLocal;
  await assertFails(setDoc(userRef, incompleteDoc));

  // Missing required field inside saveData
  const incompleteSave = { ...(validDoc.saveData as unknown as Record<string, unknown>) };
  delete incompleteSave.rewardLedger;
  await assertFails(
    setDoc(userRef, {
      ...validDoc,
      saveData: incompleteSave,
    })
  );

  // 6. Extra/shadow top-level field
  await assertFails(
    setDoc(userRef, makeCreateDoc(ALICE_UID, baseSave, { isAdmin: true }))
  );

  // Extra field inside saveData
  await assertFails(
    setDoc(userRef, {
      ...validDoc,
      saveData: { ...validDoc.saveData, hackedField: true },
    })
  );

  // Non-HTTPS photoURL
  await assertFails(
    setDoc(userRef, makeCreateDoc(ALICE_UID, baseSave, { photoURL: 'javascript:alert(1)' }))
  );

  // Forged client createdAt timestamp
  await assertFails(
    setDoc(userRef, makeCreateDoc(ALICE_UID, baseSave, { createdAt: new Date(2020, 0, 1) }))
  );

  // 7. Invalid create revision (2 instead of 1)
  await assertFails(
    setDoc(userRef, makeCreateDoc(ALICE_UID, baseSave, { revision: 2 }))
  );
});

test('8-9. Legitimate CREATE followed by full gameplay UPDATEs, second-device merge sync, anti-tampering, and clean reset', async () => {
  const aliceDevice1 = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const aliceDevice2 = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();

  const ref1 = doc(aliceDevice1, 'users', ALICE_UID);
  const ref2 = doc(aliceDevice2, 'users', ALICE_UID);

  let save = createDefaultSaveData(ALICE_UID);
  await assertSucceeds(setDoc(ref1, makeCreateDoc(ALICE_UID, save)));

  let rev = 1;
  const applyUpdate = async (next: GameSaveData) => {
    rev += 1;
    const payload = buildUserCloudPayload({
      user: {
        uid: ALICE_UID,
        displayName: 'Alice',
        photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
      },
      saveData: next,
      migratedFromLocal: false,
      revision: rev,
    });
    await assertSucceeds(
      updateDoc(ref1, {
        displayName: payload.displayName,
        photoURL: payload.photoURL,
        saveVersion: payload.saveVersion,
        revision: payload.revision,
        saveData: payload.saveData,
        updatedAt: serverTimestamp(),
      })
    );
    save = next;
  };

  // Sequential real gameEngine progression updates
  await applyUpdate(
    completeOnboarding(save, {
      name: 'Alice',
      readerTitle: 'Exploradora',
      pawnId: 'fox',
    })
  );
  await applyUpdate(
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
  const spun = spinMissionRoulette(save);
  await applyUpdate(spun.nextState);
  await applyUpdate(
    startOrResumeMission(save, bookId, Date.now() - 60 * 60 * 1000)
  );
  await applyUpdate(
    completeActiveMissionWithReceipt(save, { nowMs: Date.now() }).nextState
  );
  await applyUpdate(completeBookWithDetails(save, bookId).nextState);
  const drawn = drawEpicMission(save, 'next_book');
  await applyUpdate(drawn.nextState);
  if (drawn.epic) {
    await applyUpdate(acceptEpicMission(save, drawn.epic.id).nextState);
    await applyUpdate(linkBookToEpicMission(save, drawn.epic.id, bookId).nextState);
  }
  const eligibleCell = save.bingo.cells.find((c) => !c.marked && c.eligible);
  if (eligibleCell) {
    await applyUpdate(markBingoCell(save, eligibleCell.id, bookId).nextState);
  }
  await applyUpdate(
    updatePlayerProfile(save, { readerTitle: 'Guardiã das Páginas', pawnId: 'owl' })
  );

  // Invalid stale & skipped revisions denied
  const validPayloadNext = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice', photoURL: null },
    saveData: save,
    migratedFromLocal: false,
    revision: rev + 1,
  });
  await assertFails(
    updateDoc(ref1, {
      revision: rev,
      saveData: validPayloadNext.saveData,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(ref1, {
      revision: rev + 2,
      saveData: validPayloadNext.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Step teleport (+5000) denied
  const teleport = structuredClone(validPayloadNext.saveData);
  teleport.board.totalSteps += 5000;
  await assertFails(
    updateDoc(ref1, {
      revision: rev + 1,
      saveData: teleport,
      updatedAt: serverTimestamp(),
    })
  );

  // Spoofed playerId inside journeyAchievements denied
  const spoofedAch = structuredClone(validPayloadNext.saveData);
  spoofedAch.journeyAchievements = [
    {
      id: 'ach_spoof',
      playerId: BOB_UID,
      kind: 'trophy',
      sourceId: 'first_steps',
      title: 'Spoof',
      description: 'Spoofed',
      tileIndex: 5,
      lapNumber: 1,
      unlockedAt: new Date().toISOString(),
    },
  ];
  await assertFails(
    updateDoc(ref1, {
      revision: rev + 1,
      saveData: spoofedAch,
      updatedAt: serverTimestamp(),
    })
  );

  // Legitimate non-null pendingChallengeOffer + owned journeyAchievements succeeds
  const withOffer = structuredClone(save);
  withOffer.pendingChallengeOffer = {
    discoveryId: 'disc_1',
    tileIndex: 10,
    lapNumber: 1,
    bingoBoardId: withOffer.bingo.id,
    bingoRoundNumber: withOffer.bingo.roundNumber,
    bingoCellId: withOffer.bingo.cells[0].id,
  };
  await applyUpdate(withOffer);

  // 9. Second device reads and merges new local book cleanly
  const dev2Snap = await assertSucceeds(getDoc(ref2));
  assert.equal(dev2Snap.data()?.revision, rev);
  const dev2Remote = dev2Snap.data()?.saveData as GameSaveData;
  const dev2Local = addBook(dev2Remote, {
    title: 'O Hobbit',
    author: 'Tolkien',
    genre: 'Fantasia',
    totalPages: 310,
    status: 'want_to_read',
    personalReward: 'Chá',
  });
  const merged = mergeLocalAndCloudSaves(dev2Remote, dev2Local, ALICE_UID);
  rev += 1;
  const mergedPayload = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice', photoURL: null },
    saveData: merged,
    migratedFromLocal: true,
    revision: rev,
  });
  // One-time local migration (false -> true) succeeds
  await assertSucceeds(
    updateDoc(ref2, {
      migratedFromLocal: true,
      revision: mergedPayload.revision,
      saveVersion: mergedPayload.saveVersion,
      saveData: mergedPayload.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Downgrading migratedFromLocal (true -> false) denied
  await assertFails(
    updateDoc(ref2, {
      migratedFromLocal: false,
      revision: rev + 1,
      saveData: mergedPayload.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Clean-slate adventure reset succeeds
  const cleanReset = createDefaultSaveData(ALICE_UID);
  cleanReset.version = CURRENT_SAVE_VERSION;
  rev += 1;
  const resetPayload = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice', photoURL: null },
    saveData: cleanReset,
    migratedFromLocal: true,
    revision: rev,
  });
  await assertSucceeds(
    updateDoc(ref1, {
      displayName: resetPayload.displayName,
      saveVersion: resetPayload.saveVersion,
      revision: resetPayload.revision,
      saveData: resetPayload.saveData,
      updatedAt: serverTimestamp(),
    })
  );
});

test('10. Legacy v4 document (no revision, extra email field, string createdAt, empty photoURL) upgrades cleanly via official rules', async () => {
  // Seed a real legacy v4 document bypassing rules (simulating pre-E1 cloud data)
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    await setDoc(doc(adminCtx.firestore(), 'users', ALICE_UID), {
      uid: ALICE_UID,
      displayName: 'Alice',
      email: 'alice@example.com',
      photoURL: '',
      saveVersion: 4,
      saveData: { version: 4, board: { totalSteps: 12 } },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
  });

  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const userRef = doc(aliceDb, 'users', ALICE_UID);

  const upgradedSave = completeOnboarding(createDefaultSaveData(ALICE_UID), {
    name: 'Alice',
    readerTitle: 'Viajante',
    pawnId: 'cat',
  });
  const payload = buildUserCloudPayload({
    user: {
      uid: ALICE_UID,
      displayName: 'Alice',
      photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
    },
    saveData: upgradedSave,
    migratedFromLocal: false,
    revision: 1,
  });

  await assertSucceeds(
    runTransaction(aliceDb, async (tx) => {
      const snap = await tx.get(userRef);
      assert.equal(snap.exists(), true);
      tx.set(userRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    })
  );

  // Also verify private/account isolation
  const privateRef = doc(aliceDb, 'users', ALICE_UID, 'private', 'account');
  await assertSucceeds(
    setDoc(privateRef, {
      uid: ALICE_UID,
      email: 'alice@example.com',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  const bobDb = testEnv
    .authenticatedContext(BOB_UID, {
      email: 'bob@example.com',
      email_verified: true,
    })
    .firestore();
  await assertFails(getDoc(doc(bobDb, 'users', ALICE_UID, 'private', 'account')));
});

test('11. Section 5 Acceptance: Browser A (3 books, 10 steps, 1 mission, 1 trophy) imports into existing empty revision=2 doc and Browser B recovers exact state with zero duplicates', async () => {
  const browserADb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const browserBDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();

  const refA = doc(browserADb, 'users', ALICE_UID);
  const refB = doc(browserBDb, 'users', ALICE_UID);

  // Step 1: Recreate the exact real Firestore state: revision=1 created, then onboarding -> revision=2,
  // migratedFromLocal=false, books=[], totalSteps=0, missionHistory=[], rewardLedger=[], processedOperationIds=[], unlockedTrophies=[]
  const emptyInitial = createDefaultSaveData(ALICE_UID);
  await assertSucceeds(setDoc(refA, makeCreateDoc(ALICE_UID, emptyInitial)));

  const emptyOnboarded = completeOnboarding(emptyInitial, {
    name: 'Alice',
    readerTitle: 'Viajante de Histórias',
    pawnId: 'owl',
  });
  const rev2Payload = buildUserCloudPayload({
    user: {
      uid: ALICE_UID,
      displayName: 'Alice',
      photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
    },
    saveData: emptyOnboarded,
    migratedFromLocal: false,
    revision: 2,
  });
  await assertSucceeds(
    updateDoc(refA, {
      displayName: rev2Payload.displayName,
      photoURL: rev2Payload.photoURL,
      saveVersion: rev2Payload.saveVersion,
      revision: 2,
      saveData: rev2Payload.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Verify pre-import cloud document matches exact Section 5 precondition
  const preImportSnap = await assertSucceeds(getDoc(refA));
  assert.equal(preImportSnap.data()?.saveVersion, CURRENT_SAVE_VERSION);
  assert.equal(preImportSnap.data()?.revision, 2);
  assert.equal(preImportSnap.data()?.migratedFromLocal, false);
  assert.equal(preImportSnap.data()?.saveData.books.length, 0);
  assert.equal(preImportSnap.data()?.saveData.board.totalSteps, 0);

  // Step 2: Build Browser A local adventure (3 books, 10 steps, 1 completed mission, 1 trophy)
  let localA = createDefaultSaveData('local_reader');
  localA = completeOnboarding(localA, {
    name: 'Alice Original',
    readerTitle: 'Cartógrafa de Crônicas',
    pawnId: 'fox',
  });
  localA = addBook(localA, {
    title: 'O Hobbit',
    author: 'J.R.R. Tolkien',
    genre: 'Fantasia',
    totalPages: 310,
    status: 'reading',
    personalReward: 'Chocolate quente',
  });
  localA = addBook(localA, {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    status: 'want_to_read',
    personalReward: 'Noite de filme',
  });
  localA = addBook(localA, {
    title: 'A Casa no Mar Cerúleo',
    author: 'TJ Klune',
    genre: 'Fantasia',
    totalPages: 400,
    status: 'want_to_read',
    personalReward: 'Bolo de cenoura',
  });
  const spun = spinMissionRoulette(localA);
  localA = startOrResumeMission(
    spun.nextState,
    localA.books[0].id,
    Date.now() - 40 * 60 * 1000
  );
  localA = completeActiveMissionWithReceipt(localA, { nowMs: Date.now() }).nextState;
  localA = {
    ...localA,
    board: {
      ...localA.board,
      totalSteps: 10,
      currentTile: 11,
      lapsCompleted: 0,
    },
  };
  const expectedTrophyCount = localA.unlockedTrophies.length;
  assert.ok(expectedTrophyCount >= 1);

  // Step 3: Execute Browser A explicit import transaction into the empty revision=2 cloud document
  const remoteCloudBefore = preImportSnap.data()?.saveData as GameSaveData;
  assert.equal(
    evaluateCloudImportRelationship(remoteCloudBefore, localA),
    'cloud_effectively_empty'
  );

  await assertSucceeds(
    runTransaction(browserADb, async (tx) => {
      const snap = await tx.get(refA);
      assert.equal(snap.exists(), true);
      const rawCloud = snap.data() as {
        revision: number;
        migratedFromLocal: boolean;
        saveData: GameSaveData;
      };
      assert.equal(rawCloud.revision, 2);
      assert.equal(rawCloud.migratedFromLocal, false);

      const prepared = prepareSaveForCloudImport({
        cloudSave: rawCloud.saveData,
        candidateSave: localA,
        targetUid: ALICE_UID,
        fallbackDisplayName: 'Alice',
      });
      assert.equal(prepared.mode, 'full_import_into_empty_cloud');

      const payload = buildUserCloudPayload({
        user: {
          uid: ALICE_UID,
          displayName: 'Alice',
          photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
        },
        saveData: prepared.saveData,
        migratedFromLocal: true,
        revision: 3,
      });

      tx.update(refA, {
        displayName: payload.displayName,
        photoURL: payload.photoURL,
        saveVersion: payload.saveVersion,
        revision: 3,
        migratedFromLocal: true,
        saveData: payload.saveData,
        updatedAt: serverTimestamp(),
      });
    })
  );

  // Step 4: Post-commit server read confirmation on Browser A
  const verifiedA = await assertSucceeds(getDoc(refA));
  assert.equal(verifiedA.data()?.revision, 3);
  assert.equal(verifiedA.data()?.migratedFromLocal, true);
  const savedA = verifiedA.data()?.saveData as GameSaveData;
  const summaryA = summarizeSaveProgress(savedA);
  assert.equal(summaryA.booksCount, 3);
  assert.equal(summaryA.totalSteps, 10);
  assert.equal(summaryA.completedMissionsCount, 1);
  assert.equal(summaryA.trophiesCount, expectedTrophyCount);

  // Step 5: Browser B authenticates with the same Google account and recovers the exact adventure
  const snapB = await assertSucceeds(getDoc(refB));
  assert.equal(snapB.exists(), true);
  assert.equal(snapB.data()?.revision, 3);
  assert.equal(snapB.data()?.migratedFromLocal, true);
  const recoveredB = snapB.data()?.saveData as GameSaveData;
  const summaryB = summarizeSaveProgress(recoveredB);
  assert.equal(summaryB.booksCount, 3);
  assert.equal(summaryB.totalSteps, 10);
  assert.equal(summaryB.completedMissionsCount, 1);
  assert.equal(summaryB.trophiesCount, expectedTrophyCount);
  assert.equal(recoveredB.profile.id, ALICE_UID);

  // Step 6: Simulate reload on both Browser A and Browser B — zero duplicated rewards, ledger entries, or ops
  const reloadedA = mergeLocalAndCloudSaves(savedA, localA, ALICE_UID);
  const reloadedB = mergeLocalAndCloudSaves(recoveredB, recoveredB, ALICE_UID);

  assert.equal(reloadedA.books.length, 3);
  assert.equal(reloadedA.board.totalSteps, 10);
  assert.equal(reloadedA.rewardLedger.length, savedA.rewardLedger.length);
  assert.equal(reloadedA.processedOperationIds.length, savedA.processedOperationIds.length);
  assert.equal(reloadedA.unlockedTrophies.length, expectedTrophyCount);

  assert.equal(reloadedB.books.length, 3);
  assert.equal(reloadedB.board.totalSteps, 10);
  assert.equal(reloadedB.rewardLedger.length, recoveredB.rewardLedger.length);
  assert.equal(reloadedB.processedOperationIds.length, recoveredB.processedOperationIds.length);
  assert.equal(reloadedB.unlockedTrophies.length, expectedTrophyCount);
});

test('12. Grande Expedição v6: progression across Territories 1–4 up to tile 160 and wrap-around to tile 3 succeeds cleanly under CEL engine', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const userRef = doc(aliceDb, 'users', ALICE_UID);

  let save = createDefaultSaveData(ALICE_UID);
  await assertSucceeds(setDoc(userRef, makeCreateDoc(ALICE_UID, save)));

  let rev = 1;
  const checkpoints: Array<{
    tile: number;
    prevTile: number;
    expSteps: number;
    totalSteps: number;
    laps: number;
    territories: number[];
  }> = [
    { tile: 40, prevTile: 38, expSteps: 39, totalSteps: 39, laps: 0, territories: [1] },
    { tile: 80, prevTile: 78, expSteps: 79, totalSteps: 79, laps: 0, territories: [1, 2] },
    { tile: 120, prevTile: 118, expSteps: 119, totalSteps: 119, laps: 0, territories: [1, 2, 3] },
    { tile: 160, prevTile: 158, expSteps: 159, totalSteps: 159, laps: 1, territories: [1, 2, 3, 4] },
    { tile: 3, prevTile: 160, expSteps: 2, totalSteps: 162, laps: 1, territories: [] },
  ];

  for (const cp of checkpoints) {
    rev += 1;
    const opId = `op_cp_${cp.tile}_rev_${rev}`;
    save = {
      ...save,
      board: {
        ...save.board,
        currentTile: cp.tile,
        previousTile: cp.prevTile,
        expeditionSteps: cp.expSteps,
        totalSteps: cp.totalSteps,
        lapsCompleted: cp.laps,
        completedTerritoriesThisLap: cp.territories,
        routeVersion: 'expedition_160',
        boardLength: 160,
      },
      processedOperationIds: [...save.processedOperationIds, opId],
      rewardLedger: [
        ...save.rewardLedger,
        {
          id: `rew_${cp.tile}`,
          operationId: opId,
          source: 'book',
          sourceId: `book_${cp.tile}`,
          title: `Avanço até a Casa ${cp.tile}`,
          stepsAwarded: 6,
          fromTile: cp.prevTile,
          toTile: cp.tile,
          createdAt: new Date().toISOString(),
        },
      ],
    };
    const payload = buildUserCloudPayload({
      user: {
        uid: ALICE_UID,
        displayName: 'Alice',
        photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
      },
      saveData: save,
      migratedFromLocal: false,
      revision: rev,
    });
    await assertSucceeds(
      updateDoc(userRef, {
        displayName: payload.displayName,
        photoURL: payload.photoURL,
        saveVersion: payload.saveVersion,
        revision: payload.revision,
        saveData: payload.saveData,
        updatedAt: serverTimestamp(),
      })
    );
  }

  const finalSnap = await assertSucceeds(getDoc(userRef));
  assert.equal(finalSnap.data()?.saveVersion, 6);
  assert.equal(finalSnap.data()?.saveData.board.currentTile, 3);
  assert.equal(finalSnap.data()?.saveData.board.lapsCompleted, 1);
  assert.equal(finalSnap.data()?.saveData.board.totalSteps, 162);
});

test('13-14. Coordinated Beta Transition: v5 client still works, v5->v6 upgrade succeeds, forged upgrade fails, and v5 downgrade of v6 doc is DENIED', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const userRef = doc(aliceDb, 'users', ALICE_UID);

  // Build exact v5 (40-tile) payload as emitted by the published beta client
  const baseV6 = completeOnboarding(createDefaultSaveData(ALICE_UID), {
    name: 'Alice Beta',
    readerTitle: 'Viajante',
    pawnId: 'fox',
  });
  const makeV5SaveData = (currentTile: number, totalSteps: number, ops: string[] = []) =>
    JSON.parse(
      JSON.stringify({
        ...structuredClone(baseV6),
        version: 5,
        board: {
          currentTile,
          previousTile: Math.max(1, currentTile - 1),
          totalSteps,
          lapsCompleted: 0,
          claimedTileEventsThisLap: [1],
          pendingEvents: [],
        },
        processedOperationIds: ops,
        rewardLedger: ops.map((opId, idx) => ({
          id: `rew_v5_${idx}`,
          operationId: opId,
          source: 'mission' as const,
          sourceId: opId,
          title: 'Sessão beta v5',
          stepsAwarded: 2,
          fromTile: 1,
          toTile: Math.max(1, currentTile),
          createdAt: new Date().toISOString(),
        })),
      })
    );

  // 13a. Legacy v5 client CREATE succeeds
  await assertSucceeds(
    setDoc(userRef, {
      uid: ALICE_UID,
      displayName: 'Alice Beta',
      photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
      saveVersion: 5,
      revision: 1,
      migratedFromLocal: false,
      saveData: makeV5SaveData(1, 0, []),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 13b. Legacy v5 client UPDATE within 1..40 succeeds
  await assertSucceeds(
    updateDoc(userRef, {
      saveVersion: 5,
      revision: 2,
      saveData: makeV5SaveData(18, 17, ['op_v5_1']),
      updatedAt: serverTimestamp(),
    })
  );

  // 13c. Legacy v5 client attempting tile 41 is DENIED
  await assertFails(
    updateDoc(userRef, {
      saveVersion: 5,
      revision: 3,
      saveData: makeV5SaveData(41, 40, ['op_v5_1', 'op_v5_2']),
      updatedAt: serverTimestamp(),
    })
  );

  // 14a. Forged step teleport (+5000) during v5 -> v6 upgrade is DENIED
  const forgedV6: GameSaveData = JSON.parse(
    JSON.stringify({
      ...structuredClone(baseV6),
      version: 6,
      board: {
        currentTile: 18,
        previousTile: 17,
        totalSteps: 5017,
        expeditionSteps: 17,
        lapsCompleted: 0,
        claimedTileEventsThisLap: [1, 6, 16],
        pendingEvents: [],
        routeVersion: 'expedition_160',
        boardLength: 160,
        completedTerritoriesThisLap: [],
        legacyClassicLapsCompleted: 0,
        legacyClassicTileBeforeMigration: 18,
        migratedFromRouteVersion: 'classic_40',
      },
      processedOperationIds: ['op_v5_1'],
      rewardLedger: [
        {
          id: 'rew_v5_0',
          operationId: 'op_v5_1',
          source: 'mission',
          sourceId: 'op_v5_1',
          title: 'Sessão beta v5',
          stepsAwarded: 2,
          fromTile: 16,
          toTile: 18,
          createdAt: new Date().toISOString(),
        },
      ],
    })
  );
  await assertFails(
    updateDoc(userRef, {
      saveVersion: 6,
      revision: 3,
      saveData: forgedV6,
      updatedAt: serverTimestamp(),
    })
  );

  // 14b. Clean v5 -> v6 upgrade (preserving exact tile 18 and totalSteps 17) SUCCEEDS
  const cleanV6: GameSaveData = {
    ...forgedV6,
    board: {
      ...forgedV6.board,
      totalSteps: 17,
    },
  };
  const cleanPayload = buildUserCloudPayload({
    user: {
      uid: ALICE_UID,
      displayName: 'Alice Beta',
      photoURL: 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345',
    },
    saveData: cleanV6,
    migratedFromLocal: false,
    revision: 3,
  });
  await assertSucceeds(
    updateDoc(userRef, {
      displayName: cleanPayload.displayName,
      photoURL: cleanPayload.photoURL,
      saveVersion: 6,
      revision: 3,
      saveData: cleanPayload.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // 14c. Anti-downgrade: outdated v5 beta client trying to overwrite the now-v6 doc is DENIED
  await assertFails(
    updateDoc(userRef, {
      saveVersion: 5,
      revision: 4,
      saveData: makeV5SaveData(20, 19),
      updatedAt: serverTimestamp(),
    })
  );
});

test('15. Grande Expedição v6 board invariants: tile 161, boardLength != 160, invalid routeVersion, and expeditionSteps > 160 are DENIED', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const userRef = doc(aliceDb, 'users', ALICE_UID);

  const base = createDefaultSaveData(ALICE_UID);
  await assertSucceeds(setDoc(userRef, makeCreateDoc(ALICE_UID, base)));

  const makeNextSave = (boardPatch: Record<string, unknown>) =>
    JSON.parse(
      JSON.stringify({
        ...structuredClone(base),
        board: {
          ...structuredClone(base.board),
          ...boardPatch,
        },
      })
    );

  // Tile 161 denied
  await assertFails(
    updateDoc(userRef, {
      saveVersion: 6,
      revision: 2,
      saveData: makeNextSave({ currentTile: 161 }),
      updatedAt: serverTimestamp(),
    })
  );

  // boardLength != 160 denied
  await assertFails(
    updateDoc(userRef, {
      saveVersion: 6,
      revision: 2,
      saveData: makeNextSave({ boardLength: 40 }),
      updatedAt: serverTimestamp(),
    })
  );

  // Invalid routeVersion denied
  await assertFails(
    updateDoc(userRef, {
      saveVersion: 6,
      revision: 2,
      saveData: makeNextSave({ routeVersion: 'hacked_route' }),
      updatedAt: serverTimestamp(),
    })
  );

  // expeditionSteps > 160 denied
  await assertFails(
    updateDoc(userRef, {
      saveVersion: 6,
      revision: 2,
      saveData: makeNextSave({ expeditionSteps: 161 }),
      updatedAt: serverTimestamp(),
    })
  );
});

test('16. Leitura Livre v6 under official CEL engine: start -> pause -> complete 115 min (+8 casas) persists cleanly with sessionIntegrity', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const userRef = doc(aliceDb, 'users', ALICE_UID);

  const t0 = 1_760_700_000_000;
  let save = completeOnboarding(createDefaultSaveData(ALICE_UID), {
    name: 'Alice Livre',
    readerTitle: 'Exploradora',
    pawnId: 'owl',
  });
  await assertSucceeds(setDoc(userRef, makeCreateDoc(ALICE_UID, save)));

  const testPhotoUrl = 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345';

  // Step 1: Start Leitura Livre -> rev 2
  const started = startFreeReadingSession(save, { nowMs: t0 });
  assert.ok(started.mission);
  save = started.nextState;
  const p2 = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice Livre', photoURL: testPhotoUrl },
    saveData: save,
    migratedFromLocal: false,
    revision: 2,
  });
  await assertSucceeds(
    updateDoc(userRef, {
      displayName: p2.displayName,
      photoURL: p2.photoURL,
      saveVersion: p2.saveVersion,
      revision: p2.revision,
      saveData: p2.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Step 2: Pause at 40 min -> rev 3
  save = pauseActiveMission(save, t0 + 40 * 60_000);
  const p3 = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice Livre', photoURL: testPhotoUrl },
    saveData: save,
    migratedFromLocal: false,
    revision: 3,
  });
  await assertSucceeds(
    updateDoc(userRef, {
      displayName: p3.displayName,
      photoURL: p3.photoURL,
      saveVersion: p3.saveVersion,
      revision: p3.revision,
      saveData: p3.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Step 3: Resume after 15 min break and complete after +75 min (total 115 min -> +8 casas) -> rev 4
  save = startOrResumeMission(save, undefined, t0 + 55 * 60_000);
  const completedRes = completeActiveMissionWithReceipt(save, {
    nowMs: t0 + 130 * 60_000,
  });
  assert.equal(completedRes.receipt?.stepsEarned, 8);
  assert.equal(completedRes.receipt?.achievedMilestoneMinutes, 115);
  save = completedRes.nextState;
  const p4 = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice Livre', photoURL: testPhotoUrl },
    saveData: save,
    migratedFromLocal: false,
    revision: 4,
  });
  await assertSucceeds(
    updateDoc(userRef, {
      displayName: p4.displayName,
      photoURL: p4.photoURL,
      saveVersion: p4.saveVersion,
      revision: p4.revision,
      saveData: p4.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  const snap = await assertSucceeds(getDoc(userRef));
  const persisted = snap.data()?.saveData as GameSaveData;
  assert.equal(persisted.board.totalSteps, 8);
  assert.equal(persisted.activeMission, null);
  assert.equal(persisted.missionHistory[0]?.mode, 'free_reading');
  assert.equal(persisted.missionHistory[0]?.achievedMilestoneMinutes, 115);
  assert.equal(persisted.missionHistory[0]?.sessionIntegrity?.pauseCount, 1);
  assert.equal(persisted.missionHistory[0]?.sessionIntegrity?.segments.length, 2);
});

test('17. Estante Virtual v6 under official CEL engine: custom HTTPS cover, direct edits, 1..5 rating + clear, completion (+6 casas), and strict owner-only privacy', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const bobDb = testEnv
    .authenticatedContext(BOB_UID, {
      email: 'bob@example.com',
      email_verified: true,
    })
    .firestore();

  const aliceRef = doc(aliceDb, 'users', ALICE_UID);
  const testPhotoUrl = 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345';

  let save = completeOnboarding(createDefaultSaveData(ALICE_UID), {
    name: 'Alice Estante',
    readerTitle: 'Curadora',
    pawnId: 'cat',
  });
  await assertSucceeds(setDoc(aliceRef, makeCreateDoc(ALICE_UID, save)));

  // Rev 2: Add book with custom HTTPS cover + 4-star rating
  save = addBook(save, {
    title: 'O Castelo Animado',
    author: 'Diana Wynne Jones',
    genre: 'Fantasia',
    totalPages: 320,
    status: 'reading',
    personalReward: 'Chá de jasmim',
    coverUrl: 'https://covers.openlibrary.org/b/id/8235116-L.jpg',
    rating: 4,
  });
  const bookId = save.books[0].id;
  const p2 = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice Estante', photoURL: testPhotoUrl },
    saveData: save,
    migratedFromLocal: false,
    revision: 2,
  });
  await assertSucceeds(
    updateDoc(aliceRef, {
      displayName: p2.displayName,
      photoURL: p2.photoURL,
      saveVersion: p2.saveVersion,
      revision: p2.revision,
      saveData: p2.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Rev 3: Edit metadata, clear rating to null, remove custom cover back to null
  save = updateBook(save, bookId, {
    title: 'O Castelo Animado — Edição Especial',
    author: 'D. W. Jones',
    totalPages: 352,
    coverUrl: null,
    rating: null,
  });
  const p3 = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice Estante', photoURL: testPhotoUrl },
    saveData: save,
    migratedFromLocal: false,
    revision: 3,
  });
  await assertSucceeds(
    updateDoc(aliceRef, {
      displayName: p3.displayName,
      photoURL: p3.photoURL,
      saveVersion: p3.saveVersion,
      revision: p3.revision,
      saveData: p3.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  // Rev 4: Set 5 stars and complete book (+6 casas)
  save = updateBook(save, bookId, {
    rating: 5,
    coverUrl: 'https://covers.openlibrary.org/b/id/8235116-L.jpg',
  });
  save = completeBookWithDetails(save, bookId).nextState;
  assert.ok(save.board.totalSteps >= 6);
  const p4 = buildUserCloudPayload({
    user: { uid: ALICE_UID, displayName: 'Alice Estante', photoURL: testPhotoUrl },
    saveData: save,
    migratedFromLocal: false,
    revision: 4,
  });
  await assertSucceeds(
    updateDoc(aliceRef, {
      displayName: p4.displayName,
      photoURL: p4.photoURL,
      saveVersion: p4.saveVersion,
      revision: p4.revision,
      saveData: p4.saveData,
      updatedAt: serverTimestamp(),
    })
  );

  const snap = await assertSucceeds(getDoc(aliceRef));
  const persisted = snap.data()?.saveData as GameSaveData;
  assert.equal(persisted.books[0].title, 'O Castelo Animado — Edição Especial');
  assert.equal(persisted.books[0].rating, 5);
  assert.equal(
    persisted.books[0].coverUrl,
    'https://covers.openlibrary.org/b/id/8235116-L.jpg'
  );
  assert.equal(persisted.books[0].status, 'completed');
  assert.equal(persisted.books[0].completionRewardClaimed, true);

  // Privacy invariant: Bob (another authenticated player / club member) CANNOT read Alice's private books or ratings
  await assertFails(getDoc(doc(bobDb, 'users', ALICE_UID)));
});

test('18. Regressão v5 rev=24 -> v6 rev=25 (steps=13, ledger=8, ops=9): edição de autor, título, capa, estrelas (1..5/null), tx.update e tx.set, concorrência e isolamento', async () => {
  const aliceDb = testEnv
    .authenticatedContext(ALICE_UID, {
      email: 'alice@example.com',
      email_verified: true,
    })
    .firestore();
  const bobDb = testEnv
    .authenticatedContext(BOB_UID, {
      email: 'bob@example.com',
      email_verified: true,
    })
    .firestore();

  const aliceRef = doc(aliceDb, 'users', ALICE_UID);
  const testPhotoUrl = 'https://lh3.googleusercontent.com/a/ACg8ocTestAvatar12345';
  const createdAtTs = Timestamp.fromMillis(Date.now() - 86_400_000);

  // Build realistic v5 document matching production diagnostic (saveVersion=5, rev=24, steps=13, ledger=8, ops=9, ~20KB)
  const buildSeedV5Doc = () => {
    let base = completeOnboarding(createDefaultSaveData(ALICE_UID), {
      name: 'Alice Real',
      readerTitle: 'Exploradora',
      pawnId: 'owl',
    });
    for (let i = 1; i <= 12; i++) {
      base = addBook(base, {
        title: `Crônicas de Lendora Vol. ${i}`,
        author: i === 1 ? 'Autor Original' : `Autor ${i}`,
        genre: 'Fantasia',
        totalPages: 320,
        status: i === 2 ? 'completed' : 'reading',
        personalReward: `Recompensa ${i}`,
      });
    }
    base.books[1].completionRewardClaimed = true;
    const v5Books = base.books.map((b) => {
      const clone: Record<string, unknown> = { ...b };
      delete clone.coverUrl;
      delete clone.rating;
      delete clone.updatedAt;
      return clone;
    });
    const rewardLedger = Array.from({ length: 8 }, (_, idx) => ({
      id: `rew_${idx + 1}`,
      operationId: `op_${idx + 1}`,
      source: 'mission',
      sourceId: `m_${idx + 1}`,
      title: `Sessão ${idx + 1}`,
      stepsAwarded: idx === 0 ? 6 : 1,
      fromTile: idx + 1,
      toTile: idx + 2,
      createdAt: '2026-10-01T10:00:00.000Z',
    }));
    const processedOperationIds = Array.from({ length: 9 }, (_, idx) => `op_${idx + 1}`);
    const v5Save = JSON.parse(
      JSON.stringify({
        ...base,
        version: 5,
        books: v5Books,
        board: {
          currentTile: 14,
          previousTile: 11,
          totalSteps: 13,
          lapsCompleted: 0,
          claimedTileEventsThisLap: [1, 6, 10],
          pendingEvents: [],
        },
        rewardLedger,
        processedOperationIds,
      })
    );
    return {
      uid: ALICE_UID,
      displayName: 'Alice Real',
      photoURL: testPhotoUrl,
      saveVersion: 5,
      revision: 24,
      migratedFromLocal: true,
      saveData: v5Save,
      createdAt: createdAtTs,
      updatedAt: createdAtTs,
    };
  };

  // Seed v5 rev=24 and verify legacy_set (tx.set) author-only edit succeeds cleanly
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', ALICE_UID), buildSeedV5Doc());
  });

  // Cross-user isolation on v5 doc
  await assertFails(getDoc(doc(bobDb, 'users', ALICE_UID)));
  await assertFails(
    updateDoc(doc(bobDb, 'users', ALICE_UID), {
      displayName: 'Invasor',
      updatedAt: serverTimestamp(),
    })
  );

  // 1) Author-only edit via tx.set (exact legacy_set path from production diagnostic)
  await assertSucceeds(
    runTransaction(aliceDb, async (tx) => {
      const snap = await tx.get(aliceRef);
      const raw = snap.data() as Record<string, unknown>;
      const migrated = migrateSaveData(raw.saveData as Partial<GameSaveData>, ALICE_UID);
      const bookId = migrated.books[0].id;
      const edited = updateBook(migrated, bookId, { author: 'Autor Corrigido via legacy_set' });
      const finalSave = sanitizeGameSaveForCloud(edited, ALICE_UID);
      const payload = buildUserCloudPayload({
        user: { uid: ALICE_UID, displayName: 'Alice Real', photoURL: testPhotoUrl },
        saveData: finalSave,
        migratedFromLocal: Boolean(raw.migratedFromLocal),
        revision: 25,
      });
      tx.set(aliceRef, {
        ...payload,
        createdAt: raw.createdAt,
        updatedAt: serverTimestamp(),
      });
    })
  );

  // Re-seed v5 rev=24 and verify canonical tx.update path (v5_to_v6_update) + full v6 lifecycle
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', ALICE_UID), buildSeedV5Doc());
  });

  let workingSave!: GameSaveData;
  let targetBookId = '';

  // 2) Author-only edit via canonical tx.update (v5 rev=24 -> v6 rev=25)
  await assertSucceeds(
    runTransaction(aliceDb, async (tx) => {
      const snap = await tx.get(aliceRef);
      const raw = snap.data() as Record<string, unknown>;
      const migrated = migrateSaveData(raw.saveData as Partial<GameSaveData>, ALICE_UID);
      targetBookId = migrated.books[0].id;
      workingSave = sanitizeGameSaveForCloud(
        updateBook(migrated, targetBookId, { author: 'Autor Corrigido Canônico' }),
        ALICE_UID
      );
      const payload = buildUserCloudPayload({
        user: { uid: ALICE_UID, displayName: 'Alice Real', photoURL: testPhotoUrl },
        saveData: workingSave,
        migratedFromLocal: Boolean(raw.migratedFromLocal),
        revision: 25,
      });
      tx.update(aliceRef, {
        displayName: payload.displayName,
        photoURL: payload.photoURL,
        saveVersion: payload.saveVersion,
        revision: payload.revision,
        saveData: payload.saveData,
        updatedAt: serverTimestamp(),
      });
    })
  );

  // 3) Title edit on already-v6 doc (rev=25 -> 26)
  workingSave = sanitizeGameSaveForCloud(
    updateBook(workingSave, targetBookId, { title: 'Crônicas de Lendora — Edição Revisada' }),
    ALICE_UID
  );
  await assertSucceeds(
    updateDoc(aliceRef, {
      saveVersion: 6,
      revision: 26,
      saveData: workingSave,
      updatedAt: serverTimestamp(),
    })
  );

  // 4) Cover URL edit (valid HTTPS -> rev 27; then cleared to null -> rev 28)
  workingSave = sanitizeGameSaveForCloud(
    updateBook(workingSave, targetBookId, {
      coverUrl: 'https://covers.openlibrary.org/b/id/8235116-L.jpg',
    }),
    ALICE_UID
  );
  await assertSucceeds(
    updateDoc(aliceRef, {
      saveVersion: 6,
      revision: 27,
      saveData: workingSave,
      updatedAt: serverTimestamp(),
    })
  );

  workingSave = sanitizeGameSaveForCloud(
    updateBook(workingSave, targetBookId, { coverUrl: null }),
    ALICE_UID
  );
  await assertSucceeds(
    updateDoc(aliceRef, {
      saveVersion: 6,
      revision: 28,
      saveData: workingSave,
      updatedAt: serverTimestamp(),
    })
  );

  // 5) Star rating edits (1..5 and null) on v6 doc (rev 29..34)
  let rev = 28;
  for (const r of [1, 2, 3, 4, 5, null] as Array<1 | 2 | 3 | 4 | 5 | null>) {
    rev += 1;
    workingSave = sanitizeGameSaveForCloud(
      updateBook(workingSave, targetBookId, { rating: r }),
      ALICE_UID
    );
    await assertSucceeds(
      updateDoc(aliceRef, {
        saveVersion: 6,
        revision: rev,
        saveData: workingSave,
        updatedAt: serverTimestamp(),
      })
    );
  }

  // 6) Stale revision concurrency check: writing stale rev=34 again is DENIED
  await assertFails(
    updateDoc(aliceRef, {
      saveVersion: 6,
      revision: rev,
      saveData: workingSave,
      updatedAt: serverTimestamp(),
    })
  );

  // 7) Divergent revision reconciliation: Device B advances steps (rev 35), Device A merges its local author edit into rev 35 and commits rev 36
  const deviceALocalStale = updateBook(structuredClone(workingSave), targetBookId, {
    author: 'Autor Offline Reconciliado',
    rating: 4,
  });
  deviceALocalStale.books[0].updatedAt = new Date(Date.now() + 120_000).toISOString();

  const deviceBSpin = spinMissionRoulette(workingSave);
  const deviceBActive = startOrResumeMission(
    deviceBSpin.nextState,
    targetBookId,
    Date.now() - 40 * 60_000
  );
  const deviceBCompleted = sanitizeGameSaveForCloud(
    completeActiveMissionWithReceipt(deviceBActive, { nowMs: Date.now() }).nextState,
    ALICE_UID
  );
  assert.ok(deviceBCompleted.board.totalSteps > 13);

  rev += 1; // 35
  await assertSucceeds(
    updateDoc(aliceRef, {
      saveVersion: 6,
      revision: rev,
      saveData: deviceBCompleted,
      updatedAt: serverTimestamp(),
    })
  );

  // Device A merges remote (rev 35) with local unsynced book edit and writes rev 36
  const reconciled = sanitizeGameSaveForCloud(
    mergeLocalAndCloudSaves(deviceBCompleted, deviceALocalStale, ALICE_UID),
    ALICE_UID
  );
  rev += 1; // 36
  await assertSucceeds(
    updateDoc(aliceRef, {
      saveVersion: 6,
      revision: rev,
      saveData: reconciled,
      updatedAt: serverTimestamp(),
    })
  );

  const finalSnap = await assertSucceeds(getDoc(aliceRef));
  const finalData = finalSnap.data()?.saveData as GameSaveData;
  assert.equal(finalSnap.data()?.saveVersion, 6);
  assert.equal(finalSnap.data()?.revision, 36);
  assert.equal(finalData.books[0].author, 'Autor Offline Reconciliado');
  assert.equal(finalData.books[0].title, 'Crônicas de Lendora — Edição Revisada');
  assert.equal(finalData.books[0].rating, 4);
  assert.equal(finalData.books[1].completionRewardClaimed, true);
  assert.equal(finalData.board.totalSteps, deviceBCompleted.board.totalSteps);
  assert.ok(finalData.rewardLedger.length > 8);
  assert.ok(finalData.processedOperationIds.length > 9);

  // Cross-user isolation on v6 doc
  await assertFails(getDoc(doc(bobDb, 'users', ALICE_UID)));
  await assertFails(
    updateDoc(doc(bobDb, 'users', ALICE_UID), {
      saveVersion: 6,
      revision: 37,
      saveData: finalData,
      updatedAt: serverTimestamp(),
    })
  );
});
