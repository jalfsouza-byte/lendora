import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  addBook,
  createDefaultSaveData,
  mergeLocalAndCloudSaves,
  migrateSaveData,
  updateBook,
} from '@/src/engine/gameEngine';
import { sanitizeGameSaveForCloud } from '@/src/firebase/payloadSanitizer';
import {
  buildDesiredSharedBookProjections,
  buildSharedBookDocId,
  buildSharedBookProjection,
  CLUB_SHARED_BOOK_ALLOWED_KEYS,
  computeSharedBooksSyncDiff,
  filterAndSortClubSharedBooks,
  getSharedBookFingerprint,
  isValidClubSharedBookPayload,
  parseClubSharedBookDoc,
} from '@/src/firebase/clubSharedBooksHelpers';
import { DEFAULT_CLUB_SHARING_PREFERENCES, type ClubSharedBook } from '@/src/types/club';
import type { Book } from '@/src/types/game';

const CLUB_ID = 'club_s1shared01';
const USER_A = 's1UserA_90ET7lgZKI9FK4Lkh7t1';
const USER_B = 's1UserB_90ET7lgZKI9FK4Lkh7t2';

function makeBook(overrides?: Partial<Book>): Book {
  return {
    id: 'book_duna_01',
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    currentPage: 204,
    maxPageReached: 204,
    status: 'reading',
    format: 'book',
    rating: 5,
    coverUrl: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
    personalReward: 'Jantar especial secreto',
    completionRewardClaimed: false,
    epicMissionId: 'epic_secret_1',
    epicRewardClaimed: false,
    sharedWithClub: true,
    createdAt: '2026-11-20T12:00:00.000Z',
    ...(overrides ?? {}),
  };
}

test('1. Books are private by default (sharedWithClub=false), preserve GameSaveData v6 19-key schema, and stay independent from shareLibrarySummary', () => {
  const initial = createDefaultSaveData(USER_A);

  // Add default book (no sharedWithClub passed -> must default to false)
  const withPrivate = addBook(initial, {
    title: 'O Hobbit',
    author: 'J.R.R. Tolkien',
    genre: 'Fantasia',
    totalPages: 310,
    status: 'reading',
    format: 'book',
    personalReward: '',
  });
  assert.equal(withPrivate.books.length, 1);
  assert.equal(withPrivate.books[0].sharedWithClub, false);

  // Add explicitly shared book
  const withShared = addBook(withPrivate, {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    status: 'reading',
    format: 'book',
    personalReward: 'Café especial',
    sharedWithClub: true,
  });
  assert.equal(withShared.books.length, 2);
  const dunaBook = withShared.books.find((b) => b.title === 'Duna');
  const hobbitBook = withShared.books.find((b) => b.title === 'O Hobbit');
  assert.ok(dunaBook);
  assert.ok(hobbitBook);
  assert.equal(dunaBook.sharedWithClub, true);
  assert.equal(hobbitBook.sharedWithClub, false);

  // Toggling sharedWithClub via updateBook grants zero board steps or rewards
  const stepsBefore = withShared.board.totalSteps;
  const ledgerBefore = withShared.rewardLedger.length;
  const toggled = updateBook(withShared, dunaBook.id, {
    sharedWithClub: false,
  });
  const dunaToggled = toggled.books.find((b) => b.id === dunaBook.id);
  assert.equal(dunaToggled?.sharedWithClub, false);
  assert.equal(toggled.board.totalSteps, stepsBefore);
  assert.equal(toggled.rewardLedger.length, ledgerBefore);

  // Legacy books without sharedWithClub migrate safely to false
  const legacyRaw = JSON.parse(JSON.stringify(withPrivate)) as Record<string, unknown>;
  delete (legacyRaw.books as Array<Record<string, unknown>>)[0].sharedWithClub;
  const migrated = migrateSaveData(legacyRaw, USER_A);
  assert.equal(migrated.books[0].sharedWithClub, false);

  // GameSaveData v6 sanitizer keeps exact 19 top-level keys and preserves boolean sharedWithClub
  const sanitized = sanitizeGameSaveForCloud(withShared, USER_A);
  assert.equal(Object.keys(sanitized).length, 19);
  assert.equal(sanitized.version, 6);
  assert.equal(
    sanitized.books.find((b) => b.id === hobbitBook.id)?.sharedWithClub,
    false
  );
  assert.equal(
    sanitized.books.find((b) => b.id === dunaBook.id)?.sharedWithClub,
    true
  );

  // Cloud merge preserves sharedWithClub preference cleanly
  const cloudVersion = updateBook(withShared, hobbitBook.id, {
    sharedWithClub: true,
  });
  const merged = mergeLocalAndCloudSaves(cloudVersion, withShared, USER_A);
  const hobbit = merged.books.find((b) => b.title === 'O Hobbit');
  assert.equal(hobbit?.sharedWithClub, true);

  // Club sharing preferences still keep shareLibrarySummary strictly separate
  assert.equal(DEFAULT_CLUB_SHARING_PREFERENCES.shareLibrarySummary, false);
});

test('2. Projections strictly include only opted-in books, strip all private fields, and generate collision-safe doc IDs', () => {
  const privateBook = makeBook({
    id: 'book_private',
    title: 'Diário Secreto',
    sharedWithClub: false,
    personalReward: 'Presente pessoal privado',
  });
  const sharedBook = makeBook({
    id: 'book_shared_1',
    title: 'Duna',
    sharedWithClub: true,
    personalReward: 'Segredo que nunca deve vazar',
    epicMissionId: 'epic_42',
    completionRewardClaimed: true,
    epicRewardClaimed: true,
    maxPageReached: 350,
  });

  const projections = buildDesiredSharedBookProjections({
    books: [privateBook, sharedBook],
    clubId: CLUB_ID,
    ownerUid: USER_A,
    ownerNickname: 'Alice',
    ownerPawnId: 'owl',
  });

  assert.equal(projections.length, 1);
  const proj = projections[0];
  assert.equal(proj.id, buildSharedBookDocId(USER_A, 'book_shared_1'));
  assert.equal(proj.sourceBookId, 'book_shared_1');
  assert.equal(proj.title, 'Duna');
  assert.equal(proj.progressPercent, 30);

  // Collision-safety: same sourceBookId from two different users produces distinct doc IDs
  assert.notEqual(
    buildSharedBookDocId(USER_A, 'book_1'),
    buildSharedBookDocId(USER_B, 'book_1')
  );

  // Zero private fields leaked into projection
  const record = proj as unknown as Record<string, unknown>;
  assert.equal('personalReward' in record, false);
  assert.equal('epicMissionId' in record, false);
  assert.equal('completionRewardClaimed' in record, false);
  assert.equal('epicRewardClaimed' in record, false);
  assert.equal('maxPageReached' in record, false);
  assert.equal('createdAt' in record, false);
  assert.equal('email' in record, false);

  // Exact schema match with updatedAt
  const withTimestamp = {
    ...proj,
    updatedAt: '2026-11-26T10:00:00.000Z',
  };
  assert.equal(Object.keys(withTimestamp).length, CLUB_SHARED_BOOK_ALLOWED_KEYS.length);
  assert.equal(isValidClubSharedBookPayload(withTimestamp, CLUB_ID, proj.id), true);
});

test('3. Diff computation minimizes writes: creates new, updates changed, skips unchanged, deletes unshared/removed', () => {
  const book1 = makeBook({ id: 'b1', title: 'Duna', currentPage: 100, totalPages: 500 });
  const book2 = makeBook({ id: 'b2', title: 'O Hobbit', currentPage: 50, totalPages: 250 });

  const proj1 = buildSharedBookProjection({
    book: book1,
    clubId: CLUB_ID,
    ownerUid: USER_A,
    ownerNickname: 'Alice',
    ownerPawnId: 'owl',
  });
  const proj2 = buildSharedBookProjection({
    book: book2,
    clubId: CLUB_ID,
    ownerUid: USER_A,
    ownerNickname: 'Alice',
    ownerPawnId: 'owl',
  });

  // Other member's doc must NEVER be touched by USER_A's diff
  const otherMemberDoc: ClubSharedBook = {
    ...buildSharedBookProjection({
      book: makeBook({ id: 'b_other', title: 'Fundação' }),
      clubId: CLUB_ID,
      ownerUid: USER_B,
      ownerNickname: 'Bruno',
      ownerPawnId: 'fox',
    }),
    updatedAt: '2026-11-26T09:00:00.000Z',
  };

  // Step A: Initial sync -> creates 2 docs
  const diffCreate = computeSharedBooksSyncDiff({
    desiredProjections: [proj1, proj2],
    existingClubBooks: [otherMemberDoc],
    ownerUid: USER_A,
  });
  assert.equal(diffCreate.hasChanges, true);
  assert.equal(diffCreate.toCreate.length, 2);
  assert.equal(diffCreate.toUpdate.length, 0);
  assert.equal(diffCreate.toDeleteIds.length, 0);

  // Step B: No changes -> 0 writes (Spark-plan efficient)
  const existingAfterCreate: ClubSharedBook[] = [
    otherMemberDoc,
    { ...proj1, updatedAt: '2026-11-26T10:00:00.000Z' },
    { ...proj2, updatedAt: '2026-11-26T10:00:00.000Z' },
  ];
  const diffNoop = computeSharedBooksSyncDiff({
    desiredProjections: [proj1, proj2],
    existingClubBooks: existingAfterCreate,
    ownerUid: USER_A,
  });
  assert.equal(diffNoop.hasChanges, false);
  assert.equal(diffNoop.toCreate.length, 0);
  assert.equal(diffNoop.toUpdate.length, 0);
  assert.equal(diffNoop.toDeleteIds.length, 0);

  // Step C: Progress updated on book1 + book2 unshared -> 1 update, 1 delete, 0 creates
  const proj1Updated = buildSharedBookProjection({
    book: { ...book1, currentPage: 250 },
    clubId: CLUB_ID,
    ownerUid: USER_A,
    ownerNickname: 'Alice',
    ownerPawnId: 'owl',
  });
  assert.notEqual(
    getSharedBookFingerprint(proj1),
    getSharedBookFingerprint(proj1Updated)
  );
  const diffUpdateAndDelete = computeSharedBooksSyncDiff({
    desiredProjections: [proj1Updated],
    existingClubBooks: existingAfterCreate,
    ownerUid: USER_A,
  });
  assert.equal(diffUpdateAndDelete.hasChanges, true);
  assert.equal(diffUpdateAndDelete.toCreate.length, 0);
  assert.equal(diffUpdateAndDelete.toUpdate.length, 1);
  assert.equal(diffUpdateAndDelete.toUpdate[0].currentPage, 250);
  assert.deepEqual(diffUpdateAndDelete.toDeleteIds, [proj2.id]);
});

test('4. Active-member defense-in-depth filtering, status/member filters, accent-insensitive search, and parser sanitization', () => {
  const docs: ClubSharedBook[] = [
    parseClubSharedBookDoc(buildSharedBookDocId(USER_A, 'b1'), CLUB_ID, {
      id: buildSharedBookDocId(USER_A, 'b1'),
      sourceBookId: 'b1',
      clubId: CLUB_ID,
      ownerUid: USER_A,
      ownerNickname: 'Alice',
      ownerPawnId: 'owl',
      title: 'Cem Anos de Solidão',
      author: 'Gabriel García Márquez',
      genre: 'Realismo Mágico',
      format: 'book',
      status: 'reading',
      currentPage: 120,
      totalPages: 400,
      progressPercent: 30,
      rating: 5,
      coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg',
      updatedAt: '2026-11-26T10:00:00.000Z',
    }),
    parseClubSharedBookDoc(buildSharedBookDocId(USER_B, 'b2'), CLUB_ID, {
      id: buildSharedBookDocId(USER_B, 'b2'),
      sourceBookId: 'b2',
      clubId: CLUB_ID,
      ownerUid: USER_B,
      ownerNickname: 'Bruno',
      ownerPawnId: 'fox',
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      format: 'audiobook',
      status: 'completed',
      currentPage: 680,
      totalPages: 680,
      progressPercent: 100,
      rating: 4,
      coverUrl: 'http://insecure.example.com/cover.jpg', // must be sanitized to null!
      updatedAt: '2026-11-26T11:00:00.000Z',
    }),
  ];

  // Insecure HTTP coverUrl is stripped to null by parser
  assert.equal(docs[1].coverUrl, null);

  // Departed member USER_B is excluded when activeMemberUids contains only USER_A
  const onlyActive = filterAndSortClubSharedBooks(docs, {
    activeMemberUids: [USER_A],
  });
  assert.equal(onlyActive.length, 1);
  assert.equal(onlyActive[0].ownerUid, USER_A);

  // Filter by status
  const completedOnly = filterAndSortClubSharedBooks(docs, {
    activeMemberUids: [USER_A, USER_B],
    statusFilter: 'completed',
  });
  assert.equal(completedOnly.length, 1);
  assert.equal(completedOnly[0].title, 'Duna');

  // Accent-insensitive search ("solidao" matches "Solidão")
  const searchMatched = filterAndSortClubSharedBooks(docs, {
    activeMemberUids: [USER_A, USER_B],
    searchQuery: 'solidao',
  });
  assert.equal(searchMatched.length, 1);
  assert.equal(searchMatched[0].title, 'Cem Anos de Solidão');
});

test('5. Payload validator rejects shadow fields, invalid URLs, out-of-range pages/ratings, and malformed IDs', () => {
  const validProj = buildSharedBookProjection({
    book: makeBook(),
    clubId: CLUB_ID,
    ownerUid: USER_A,
    ownerNickname: 'Alice',
    ownerPawnId: 'owl',
  });
  const basePayload: Record<string, unknown> = {
    ...validProj,
    updatedAt: '2026-11-26T10:00:00.000Z',
  };

  assert.equal(isValidClubSharedBookPayload(basePayload, CLUB_ID, validProj.id), true);
  assert.equal(
    isValidClubSharedBookPayload(
      { ...basePayload, personalReward: 'Vazamento' },
      CLUB_ID,
      validProj.id
    ),
    false
  );
  assert.equal(
    isValidClubSharedBookPayload(
      { ...basePayload, coverUrl: 'http://example.com/a.jpg' },
      CLUB_ID,
      validProj.id
    ),
    false
  );
  assert.equal(
    isValidClubSharedBookPayload(
      { ...basePayload, coverUrl: 'data:image/png;base64,AAAA' },
      CLUB_ID,
      validProj.id
    ),
    false
  );
  assert.equal(
    isValidClubSharedBookPayload(
      { ...basePayload, currentPage: 999, totalPages: 680 },
      CLUB_ID,
      validProj.id
    ),
    false
  );
  assert.equal(
    isValidClubSharedBookPayload(
      { ...basePayload, rating: 6 },
      CLUB_ID,
      validProj.id
    ),
    false
  );
  assert.equal(
    isValidClubSharedBookPayload(
      { ...basePayload, status: 'archived' },
      CLUB_ID,
      validProj.id
    ),
    false
  );
});

test('6. Security rules, blueprint, and firebase.json preserve S1, S2, E3A, and named Firestore database', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rulesText, /function isValidClubSharedBookDoc\(/);
  assert.match(rulesText, /match \/sharedBooks\/\{bookId\}/);
  // Preserve E1, E3A, S2 rules intact
  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /match \/progress\/\{memberUid\}/);
  assert.match(rulesText, /match \/rankings\/\{memberUid\}/);

  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8')
  ) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };
  assert.ok(blueprint.entities.ClubSharedBook);
  assert.ok(blueprint.firestore['/clubs/{clubId}/sharedBooks/{bookId}']);

  const firebaseJson = JSON.parse(
    fs.readFileSync(path.resolve('firebase.json'), 'utf8')
  ) as {
    firestore?: Array<{ database?: string; rules?: string }> | { database?: string; rules?: string };
  };
  const firestoreEntry = Array.isArray(firebaseJson.firestore)
    ? firebaseJson.firestore[0]
    : firebaseJson.firestore;
  assert.equal(
    firestoreEntry?.database,
    'ai-studio-aventuraentrepgi-4ae72501-b526-4220-b6b4-129f25c0f197'
  );
  assert.equal(firestoreEntry?.rules, 'firestore.rules');
});
