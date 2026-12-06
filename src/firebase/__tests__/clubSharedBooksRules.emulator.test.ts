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
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import {
  generateClubId,
  generateInviteToken,
} from '@/src/firebase/clubInviteStorage';
import { buildSharedBookDocId } from '@/src/firebase/clubSharedBooksHelpers';
import {
  CLUB_MAX_MEMBERS,
  DEFAULT_CLUB_SHARING_PREFERENCES,
} from '@/src/types/club';

/**
 * Official Firebase Firestore Emulator test suite for Etapa S1
 * (Biblioteca Compartilhada por Livro — clubs/{clubId}/sharedBooks/{bookId}).
 *
 * Execute via:
 *   firebase emulators:exec --only firestore "npm run test:rules:emulator"
 *
 * Verifies:
 * - Active club members can get & list sharedBooks; non-members/unverified/cross-club denied
 * - Only the verified active owner can create & update their own shared book projection
 * - Strict schema validation (exact 17 keys, HTTPS coverUrl, page bounds, rating bounds, serverTimestamp)
 * - Owner can delete on unshare/delete; Founder can delete any member's sharedBooks on removal/dissolution
 * - Removed/departed members immediately lose read and write access
 * - Zero leakage of private users/{uid}.saveData and zero regression on E3A (/progress) & S2 (/rankings)
 */

const RULES_FILE = process.env.FIRESTORE_RULES_PATH || 'firestore.rules';
const EMULATOR_HOST =
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1';
const EMULATOR_PORT = Number(
  process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8089
);

const USER_A = 's1UserA_90ET7lgZKI9FK4Lkh7t1';
const USER_B = 's1UserB_90ET7lgZKI9FK4Lkh7t2';
const USER_C = 's1UserC_90ET7lgZKI9FK4Lkh7t3';
const OUTSIDER_X = 's1OutsiderX_7lgZKI9FK4Lkh7t9';

let testEnv: RulesTestEnvironment;

function ctxDb(uid: string, emailVerified = true): Firestore {
  return testEnv
    .authenticatedContext(uid, {
      email: `${uid}@example.com`,
      email_verified: emailVerified,
    })
    .firestore() as unknown as Firestore;
}

function buildSampleSharedBookPayload(params: {
  clubId: string;
  ownerUid: string;
  sourceBookId?: string;
  overrides?: Record<string, unknown>;
}): { docId: string; payload: Record<string, unknown> } {
  const sourceBookId = params.sourceBookId ?? 'book_duna_01';
  const docId = buildSharedBookDocId(params.ownerUid, sourceBookId);
  return {
    docId,
    payload: {
      id: docId,
      sourceBookId,
      clubId: params.clubId,
      ownerUid: params.ownerUid,
      ownerNickname: 'Alice',
      ownerPawnId: 'owl',
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      format: 'book',
      status: 'reading',
      currentPage: 150,
      totalPages: 680,
      progressPercent: 22,
      rating: 5,
      coverUrl: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
      updatedAt: serverTimestamp(),
      ...(params.overrides ?? {}),
    },
  };
}

async function createClubWithMembers(
  founderUid: string,
  memberUids: string[]
): Promise<string> {
  const dbFounder = ctxDb(founderUid);
  const clubId = generateClubId();

  await runTransaction(dbFounder, async (tx) => {
    const membershipRef = doc(
      dbFounder,
      'users',
      founderUid,
      'clubMembership',
      'current'
    );
    const mSnap = await tx.get(membershipRef);
    tx.set(doc(dbFounder, 'clubs', clubId), {
      id: clubId,
      name: 'Clube Biblioteca S1',
      description: 'Leitura compartilhada por livro.',
      emblemId: 'owl_crest',
      founderUid,
      status: 'active',
      memberCount: 1,
      memberUids: [founderUid],
      maxMembers: CLUB_MAX_MEMBERS,
      revision: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.set(doc(dbFounder, 'clubs', clubId, 'members', founderUid), {
      uid: founderUid,
      clubId,
      nickname: 'Fundador',
      pawnId: 'owl',
      role: 'founder',
      status: 'active',
      sharingPreferences: { ...DEFAULT_CLUB_SHARING_PREFERENCES },
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const ptr = {
      uid: founderUid,
      status: 'active',
      activeClubId: clubId,
      role: 'founder',
      pendingClubId: null,
      pendingClubName: null,
      pendingInviteToken: null,
      updatedAt: serverTimestamp(),
    };
    if (mSnap.exists()) tx.update(membershipRef, ptr);
    else tx.set(membershipRef, ptr);
  });

  if (memberUids.length === 0) return clubId;

  const token = generateInviteToken();
  await setDoc(doc(dbFounder, 'clubInvites', token), {
    token,
    clubId,
    clubName: 'Clube Biblioteca S1',
    clubEmblemId: 'owl_crest',
    createdByUid: founderUid,
    founderNickname: 'Fundador',
    status: 'active',
    expiresAt: Timestamp.fromDate(new Date(Date.now() + 7 * 86_400_000)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (let i = 0; i < memberUids.length; i += 1) {
    const uid = memberUids[i];
    const dbMember = ctxDb(uid);

    await runTransaction(dbMember, async (tx) => {
      const mRef = doc(dbMember, 'users', uid, 'clubMembership', 'current');
      const mSnap = await tx.get(mRef);
      tx.set(doc(dbMember, 'clubs', clubId, 'joinRequests', uid), {
        uid,
        clubId,
        inviteToken: token,
        nickname: `Leitor ${i + 2}`,
        pawnId: 'fox',
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        decidedAt: null,
        decidedByUid: null,
      });
      const pendingPtr = {
        uid,
        status: 'pending',
        activeClubId: null,
        role: null,
        pendingClubId: clubId,
        pendingClubName: 'Clube Biblioteca S1',
        pendingInviteToken: token,
        updatedAt: serverTimestamp(),
      };
      if (mSnap.exists()) tx.update(mRef, pendingPtr);
      else tx.set(mRef, pendingPtr);
    });

    await runTransaction(dbFounder, async (tx) => {
      const clubRef = doc(dbFounder, 'clubs', clubId);
      const reqRef = doc(dbFounder, 'clubs', clubId, 'joinRequests', uid);
      const memRef = doc(dbFounder, 'clubs', clubId, 'members', uid);
      const ptrRef = doc(dbFounder, 'users', uid, 'clubMembership', 'current');
      const [cSnap, rSnap] = await Promise.all([
        tx.get(clubRef),
        tx.get(reqRef),
      ]);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      const rData = rSnap.data() as { nickname: string; pawnId: string };
      const nextUids = [...cData.memberUids, uid];
      tx.update(clubRef, {
        memberCount: nextUids.length,
        memberUids: nextUids,
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      tx.set(memRef, {
        uid,
        clubId,
        nickname: rData.nickname,
        pawnId: rData.pawnId,
        role: 'member',
        status: 'active',
        sharingPreferences: { ...DEFAULT_CLUB_SHARING_PREFERENCES },
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(reqRef, {
        status: 'approved',
        decidedAt: serverTimestamp(),
        decidedByUid: founderUid,
        updatedAt: serverTimestamp(),
      });
      tx.update(ptrRef, {
        status: 'active',
        activeClubId: clubId,
        role: 'member',
        pendingClubId: null,
        pendingClubName: null,
        pendingInviteToken: null,
        updatedAt: serverTimestamp(),
      });
    });
  }

  return clubId;
}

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

test('S1-01. Active club members can create, update, read, list, and delete their own opted-in shared books', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const clubId = await createClubWithMembers(USER_A, [USER_B]);

  const { docId, payload } = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'book_1',
  });
  const bookRefA = doc(dbA, 'clubs', clubId, 'sharedBooks', docId);
  const bookRefB = doc(dbB, 'clubs', clubId, 'sharedBooks', docId);

  // Owner A creates shared book
  await assertSucceeds(setDoc(bookRefA, payload));

  // Active member B can get and list sharedBooks
  const snapB = await assertSucceeds(getDoc(bookRefB));
  assert.equal(snapB.exists(), true);
  assert.equal(snapB.data()?.title, 'Duna');

  const listB = await assertSucceeds(
    getDocs(collection(dbB, 'clubs', clubId, 'sharedBooks'))
  );
  assert.equal(listB.size, 1);

  // Owner A updates progress and rating
  await assertSucceeds(
    updateDoc(bookRefA, {
      currentPage: 340,
      progressPercent: 50,
      rating: 4,
      updatedAt: serverTimestamp(),
    })
  );

  const updatedB = await assertSucceeds(getDoc(bookRefB));
  assert.equal(updatedB.data()?.currentPage, 340);
  assert.equal(updatedB.data()?.progressPercent, 50);

  // Owner A unshares -> deletes doc cleanly
  await assertSucceeds(deleteDoc(bookRefA));
  const afterDelete = await assertSucceeds(getDoc(bookRefB));
  assert.equal(afterDelete.exists(), false);
});

test('S1-02. Outsiders, unverified users, and members of another club are strictly denied read/list/write/delete', async () => {
  const dbA = ctxDb(USER_A);
  const dbC = ctxDb(USER_C);
  const dbOutsider = ctxDb(OUTSIDER_X);
  const dbUnverified = ctxDb(USER_A, false);
  const dbUnauth = testEnv.unauthenticatedContext().firestore() as unknown as Firestore;

  const club1 = await createClubWithMembers(USER_A, [USER_B]);
  await createClubWithMembers(USER_C, []); // Separate club2

  const { docId, payload } = buildSampleSharedBookPayload({
    clubId: club1,
    ownerUid: USER_A,
  });
  await assertSucceeds(setDoc(doc(dbA, 'clubs', club1, 'sharedBooks', docId), payload));

  // Unauthenticated denied
  await assertFails(getDoc(doc(dbUnauth, 'clubs', club1, 'sharedBooks', docId)));
  await assertFails(getDocs(collection(dbUnauth, 'clubs', club1, 'sharedBooks')));

  // Unverified email denied
  await assertFails(getDoc(doc(dbUnverified, 'clubs', club1, 'sharedBooks', docId)));
  await assertFails(getDocs(collection(dbUnverified, 'clubs', club1, 'sharedBooks')));

  // Outsider denied get, list, create, delete
  await assertFails(getDoc(doc(dbOutsider, 'clubs', club1, 'sharedBooks', docId)));
  await assertFails(getDocs(collection(dbOutsider, 'clubs', club1, 'sharedBooks')));
  const outsiderPayload = buildSampleSharedBookPayload({
    clubId: club1,
    ownerUid: OUTSIDER_X,
  });
  await assertFails(
    setDoc(
      doc(dbOutsider, 'clubs', club1, 'sharedBooks', outsiderPayload.docId),
      outsiderPayload.payload
    )
  );
  await assertFails(deleteDoc(doc(dbOutsider, 'clubs', club1, 'sharedBooks', docId)));

  // Member of Club 2 (USER_C) denied reading/writing Club 1
  await assertFails(getDoc(doc(dbC, 'clubs', club1, 'sharedBooks', docId)));
  await assertFails(getDocs(collection(dbC, 'clubs', club1, 'sharedBooks')));
});

test('S1-03. Ownership integrity: members cannot spoof ownerUid, edit another member book, or delete another member book', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const clubId = await createClubWithMembers(USER_A, [USER_B]);

  const { docId, payload } = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
  });
  await assertSucceeds(setDoc(doc(dbA, 'clubs', clubId, 'sharedBooks', docId), payload));

  // Member B cannot create a shared book pretending to be USER_A
  const spoofed = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'spoofed_book',
  });
  await assertFails(
    setDoc(doc(dbB, 'clubs', clubId, 'sharedBooks', spoofed.docId), spoofed.payload)
  );

  // Member B cannot edit USER_A's shared book
  await assertFails(
    updateDoc(doc(dbB, 'clubs', clubId, 'sharedBooks', docId), {
      title: 'Título Hackeado',
      updatedAt: serverTimestamp(),
    })
  );

  // Non-founder Member B cannot delete Founder A's shared book
  await assertFails(deleteDoc(doc(dbB, 'clubs', clubId, 'sharedBooks', docId)));

  // Owner A cannot mutate immutable identity fields (ownerUid, clubId, sourceBookId, id)
  await assertFails(
    updateDoc(doc(dbA, 'clubs', clubId, 'sharedBooks', docId), {
      ownerUid: USER_B,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(dbA, 'clubs', clubId, 'sharedBooks', docId), {
      sourceBookId: 'different_book_id',
      updatedAt: serverTimestamp(),
    })
  );
});

test('S1-04. Strict schema validation rejects private/shadow fields, insecure coverUrl, bad page bounds, bad rating, and forged timestamps', async () => {
  const dbA = ctxDb(USER_A);
  const clubId = await createClubWithMembers(USER_A, []);

  // Reject private shadow field (personalReward)
  const withPrivate = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'bad_shadow',
    overrides: { personalReward: 'Segredo' },
  });
  await assertFails(
    setDoc(
      doc(dbA, 'clubs', clubId, 'sharedBooks', withPrivate.docId),
      withPrivate.payload
    )
  );

  // Reject http:// coverUrl and data: URI coverUrl
  const withHttpCover = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'bad_http',
    overrides: { coverUrl: 'http://example.com/cover.jpg' },
  });
  await assertFails(
    setDoc(
      doc(dbA, 'clubs', clubId, 'sharedBooks', withHttpCover.docId),
      withHttpCover.payload
    )
  );

  const withDataCover = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'bad_data',
    overrides: { coverUrl: 'data:image/png;base64,AAAA' },
  });
  await assertFails(
    setDoc(
      doc(dbA, 'clubs', clubId, 'sharedBooks', withDataCover.docId),
      withDataCover.payload
    )
  );

  // Reject currentPage > totalPages
  const badPages = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'bad_pages',
    overrides: { currentPage: 700, totalPages: 680 },
  });
  await assertFails(
    setDoc(doc(dbA, 'clubs', clubId, 'sharedBooks', badPages.docId), badPages.payload)
  );

  // Reject invalid rating (0 or 6)
  const badRating = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'bad_rating',
    overrides: { rating: 6 },
  });
  await assertFails(
    setDoc(
      doc(dbA, 'clubs', clubId, 'sharedBooks', badRating.docId),
      badRating.payload
    )
  );

  // Reject forged client timestamp
  const badTimestamp = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'bad_ts',
    overrides: { updatedAt: Timestamp.fromDate(new Date(Date.now() - 60_000)) },
  });
  await assertFails(
    setDoc(
      doc(dbA, 'clubs', clubId, 'sharedBooks', badTimestamp.docId),
      badTimestamp.payload
    )
  );

  // Null coverUrl & null rating are valid
  const minimalValid = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'valid_nulls',
    overrides: { coverUrl: null, rating: null },
  });
  await assertSucceeds(
    setDoc(
      doc(dbA, 'clubs', clubId, 'sharedBooks', minimalValid.docId),
      minimalValid.payload
    )
  );
});

test('S1-05. Cleanup & access revocation: founder cleans up removed member sharedBooks, and removed member immediately loses read/write access', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const clubId = await createClubWithMembers(USER_A, [USER_B]);

  const bookA = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'book_a',
  });
  const bookB = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_B,
    sourceBookId: 'book_b',
  });
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'sharedBooks', bookA.docId), bookA.payload)
  );
  await assertSucceeds(
    setDoc(doc(dbB, 'clubs', clubId, 'sharedBooks', bookB.docId), bookB.payload)
  );

  // Founder A cleans up Member B's sharedBooks before removing B
  const bBooksSnap = await assertSucceeds(
    getDocs(
      query(
        collection(dbA, 'clubs', clubId, 'sharedBooks'),
        where('ownerUid', '==', USER_B)
      )
    )
  );
  assert.equal(bBooksSnap.size, 1);
  for (const d of bBooksSnap.docs) {
    await assertSucceeds(deleteDoc(d.ref));
  }

  // Remove Member B from club atomically
  await assertSucceeds(
    runTransaction(dbA, async (tx) => {
      const clubRef = doc(dbA, 'clubs', clubId);
      const memRef = doc(dbA, 'clubs', clubId, 'members', USER_B);
      const progRef = doc(dbA, 'clubs', clubId, 'progress', USER_B);
      const rankRef = doc(dbA, 'clubs', clubId, 'rankings', USER_B);
      const ptrRef = doc(dbA, 'users', USER_B, 'clubMembership', 'current');
      const [cSnap, ptrSnap] = await Promise.all([tx.get(clubRef), tx.get(ptrRef)]);
      const cData = cSnap.data() as { memberUids: string[]; revision: number };
      const nextUids = cData.memberUids.filter((u) => u !== USER_B);
      tx.update(clubRef, {
        memberCount: nextUids.length,
        memberUids: nextUids,
        revision: cData.revision + 1,
        updatedAt: serverTimestamp(),
      });
      tx.delete(memRef);
      tx.delete(progRef);
      tx.delete(rankRef);
      if (ptrSnap.exists()) {
        tx.update(ptrRef, {
          status: 'none',
          activeClubId: null,
          role: null,
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: serverTimestamp(),
        });
      }
    })
  );

  // Removed member B immediately loses read/list/write access to club sharedBooks
  await assertFails(getDoc(doc(dbB, 'clubs', clubId, 'sharedBooks', bookA.docId)));
  await assertFails(getDocs(collection(dbB, 'clubs', clubId, 'sharedBooks')));
  const newBookB = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_B,
    sourceBookId: 'book_b_after_removal',
  });
  await assertFails(
    setDoc(
      doc(dbB, 'clubs', clubId, 'sharedBooks', newBookB.docId),
      newBookB.payload
    )
  );
});

test('S1-06. Regression check: users/{uid}.saveData remains strictly private, and E3A (/progress) & S2 (/rankings) rules remain intact', async () => {
  const dbA = ctxDb(USER_A);
  const dbB = ctxDb(USER_B);
  const clubId = await createClubWithMembers(USER_A, [USER_B]);

  // Share a book from A -> B can read it, yet B STILL cannot read users/{A}
  const bookA = buildSampleSharedBookPayload({
    clubId,
    ownerUid: USER_A,
    sourceBookId: 'book_a_privacy',
  });
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'sharedBooks', bookA.docId), bookA.payload)
  );
  await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId, 'sharedBooks', bookA.docId)));
  await assertFails(getDoc(doc(dbB, 'users', USER_A)));
  await assertFails(getDoc(doc(dbB, 'users', USER_A, 'private', 'account')));

  // Enable board position + rankings on A while leaving shareLibrarySummary=false
  await assertSucceeds(
    updateDoc(doc(dbA, 'clubs', clubId, 'members', USER_A), {
      sharingPreferences: {
        shareBoardPosition: true,
        shareLibrarySummary: false,
        shareChronicleEvents: false,
        shareClubRankings: true,
      },
      updatedAt: serverTimestamp(),
    })
  );

  // E3A progress still works
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'progress', USER_A), {
      uid: USER_A,
      clubId,
      pawnId: 'owl',
      currentTile: 15,
      lapsCompleted: 0,
      totalSteps: 14,
      routeVersion: 'expedition_160',
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
  const progB = await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId, 'progress', USER_A)));
  assert.equal(progB.data()?.currentTile, 15);

  // S2 rankings still work
  await assertSucceeds(
    setDoc(doc(dbA, 'clubs', clubId, 'rankings', USER_A), {
      uid: USER_A,
      clubId,
      weekKey: '2026-W48',
      weeklyMinutes: 50,
      monthKey: '2026-11',
      monthlyMinutes: 110,
      totalHistoricalMinutes: 250,
      hasReliableHistory: true,
      currentStreak: 3,
      longestStreak: 5,
      streakValidUntilMs: Date.now() + 86_400_000,
      journeyTotalSteps: 14,
      journeyLapsCompleted: 0,
      revision: 1,
      updatedAt: serverTimestamp(),
    })
  );
  const rankB = await assertSucceeds(getDoc(doc(dbB, 'clubs', clubId, 'rankings', USER_A)));
  assert.equal(rankB.data()?.weeklyMinutes, 50);
});
