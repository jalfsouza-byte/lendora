import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  addBook,
  buildClubCommonBookChallengeOperationId,
  claimClubCommonBookChallengeReward,
  claimClubWeeklyChallengeReward,
  CLUB_COMMON_BOOK_CHALLENGE_BONUS_STEPS,
  createDefaultSaveData,
  hasClaimedClubCommonBookChallengeReward,
  hasClaimedClubWeeklyChallengeReward,
  mergeLocalAndCloudSaves,
} from '@/src/engine/gameEngine';
import { ClubChallengeBlock } from '@/src/components/club/ClubChallengeBlock';
import { sanitizeGameSaveForCloud } from '@/src/firebase/payloadSanitizer';
import {
  buildCommonBookSuggestionProjection,
  buildOfficialCommonBookProjection,
  buildSharedBookProjection,
  computeSharedBooksSyncDiff,
  extractClubCommonBookFromSharedDocs,
  extractClubCommonBookSuggestionsFromSharedDocs,
  filterAndSortClubSharedBooks,
  isClubChallengeMetaSharedBookDoc,
  isValidClubSharedBookPayload,
} from '@/src/firebase/clubSharedBooksHelpers';
import {
  buildClubBookPrefillFromShelfBook,
  computeClubCommonBookProgress,
  computeClubWeeklyChallenge,
  doesBookMatchCommonBook,
  formatShelfBookPickerLabel,
  sortShelfBooksForClubPicker,
} from '@/src/components/club/clubChallengeHelpers';
import {
  DEFAULT_CLUB_SHARING_PREFERENCES,
  type ClubCommonBook,
  type ClubMember,
  type ClubMemberRankingSummary,
  type ClubSharedBook,
} from '@/src/types/club';
import type { ActiveMission, Book } from '@/src/types/game';

const CLUB_ID = 'club_commonbook01';
const FOUNDER_UID = 'founderUid_111111';
const MEMBER_B_UID = 'memberBUid_222222';
const MEMBER_C_UID = 'memberCUid_333333';

const SAMPLE_MEMBERS: ClubMember[] = [
  {
    uid: FOUNDER_UID,
    clubId: CLUB_ID,
    nickname: 'Ana Fundadora',
    pawnId: 'owl',
    role: 'founder',
    status: 'active',
    sharingPreferences: {
      ...DEFAULT_CLUB_SHARING_PREFERENCES,
      shareClubRankings: true,
    },
    joinedAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-28T10:00:00.000Z',
  },
  {
    uid: MEMBER_B_UID,
    clubId: CLUB_ID,
    nickname: 'Bruno',
    pawnId: 'fox',
    role: 'member',
    status: 'active',
    sharingPreferences: {
      ...DEFAULT_CLUB_SHARING_PREFERENCES,
      shareClubRankings: true,
    },
    joinedAt: '2026-11-02T10:00:00.000Z',
    updatedAt: '2026-11-28T10:00:00.000Z',
  },
  {
    uid: MEMBER_C_UID,
    clubId: CLUB_ID,
    nickname: 'Clara',
    pawnId: 'cat',
    role: 'member',
    status: 'active',
    sharingPreferences: {
      ...DEFAULT_CLUB_SHARING_PREFERENCES,
      shareClubRankings: true,
    },
    joinedAt: '2026-11-03T10:00:00.000Z',
    updatedAt: '2026-11-28T10:00:00.000Z',
  },
];

function makePersonalBook(overrides: Partial<Book>): Book {
  return {
    id: 'book_1',
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 400,
    currentPage: 0,
    maxPageReached: 0,
    status: 'reading',
    format: 'book',
    rating: null,
    coverUrl: null,
    personalReward: 'Café especial secreto',
    completionRewardClaimed: false,
    epicRewardClaimed: false,
    sharedWithClub: false,
    createdAt: '2026-11-20T12:00:00.000Z',
    ...overrides,
  };
}

function makeCompletedMission(overrides: Partial<ActiveMission>): ActiveMission {
  return {
    id: 'mission_1',
    mode: 'roulette',
    title: 'Sessão de Leitura',
    prompt: 'Leia 25 minutos',
    category: 'focus_challenge',
    durationMinutes: 25,
    rewardSteps: 2,
    bookId: 'book_1',
    status: 'completed',
    accumulatedElapsedMs: 25 * 60_000,
    lastResumedAtMs: null,
    createdAt: '2026-11-28T10:00:00.000Z',
    completedAt: '2026-11-28T10:25:00.000Z',
    isRewardedDaily: true,
    ...overrides,
  };
}

describe('Club Livro em Comum Governance & Schema Compatibility', () => {
  it('produces firestore.rules-valid 17-key docs, enforces founder-only official book, and isolates meta docs from shared library & personal diff sync', () => {
    const officialProj = buildOfficialCommonBookProjection({
      clubId: CLUB_ID,
      founderUid: FOUNDER_UID,
      founderNickname: 'Ana Fundadora',
      founderPawnId: 'owl',
      cycleId: '20261130_abc123',
      input: {
        title: 'Duna',
        author: 'Frank Herbert',
        genre: 'Ficção Científica',
        targetPages: 320,
        coverUrl: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
      },
    });
    const officialDoc: ClubSharedBook = {
      ...officialProj,
      updatedAt: '2026-11-30T10:00:00.000Z',
    };

    // Valid strictly under existing clubs/{clubId}/sharedBooks rules (17 exact keys)
    assert.equal(isValidClubSharedBookPayload(officialDoc as unknown as Record<string, unknown>, CLUB_ID, officialDoc.id), true);
    assert.equal(isClubChallengeMetaSharedBookDoc(officialDoc), true);

    // Spoofed official doc created by a non-founder MUST be ignored by extraction
    const spoofProj = buildOfficialCommonBookProjection({
      clubId: CLUB_ID,
      founderUid: MEMBER_B_UID,
      founderNickname: 'Bruno',
      founderPawnId: 'fox',
      cycleId: '20261130_spoof9',
      input: {
        title: 'Livro Invasor',
        author: 'Outro Autor',
        targetPages: 100,
      },
    });
    const spoofDoc: ClubSharedBook = {
      ...spoofProj,
      updatedAt: '2026-11-30T12:00:00.000Z',
    };

    // Member suggestion doc (allowed for any member, never alters official choice)
    const suggestionProj = buildCommonBookSuggestionProjection({
      clubId: CLUB_ID,
      memberUid: MEMBER_B_UID,
      memberNickname: 'Bruno',
      memberPawnId: 'fox',
      suggestionId: 'sug_hobbit1',
      input: {
        title: 'O Hobbit',
        author: 'J.R.R. Tolkien',
        targetPages: 310,
      },
    });
    const suggestionDoc: ClubSharedBook = {
      ...suggestionProj,
      updatedAt: '2026-11-30T11:00:00.000Z',
    };
    assert.equal(isValidClubSharedBookPayload(suggestionDoc as unknown as Record<string, unknown>, CLUB_ID, suggestionDoc.id), true);
    assert.equal(isClubChallengeMetaSharedBookDoc(suggestionDoc), true);

    // Regular opted-in shared book from founder
    const realSharedBook: ClubSharedBook = {
      ...buildSharedBookProjection({
        book: makePersonalBook({ id: 'real_1', title: 'Fundação', author: 'Isaac Asimov', sharedWithClub: true }),
        clubId: CLUB_ID,
        ownerUid: FOUNDER_UID,
        ownerNickname: 'Ana Fundadora',
        ownerPawnId: 'owl',
      }),
      updatedAt: '2026-11-30T09:00:00.000Z',
    };

    const allDocs = [officialDoc, spoofDoc, suggestionDoc, realSharedBook];

    // Extraction strictly selects ONLY the founder's single official Livro em Comum
    const extractedOfficial = extractClubCommonBookFromSharedDocs({
      sharedBooks: allDocs,
      founderUid: FOUNDER_UID,
    });
    assert.ok(extractedOfficial);
    assert.equal(extractedOfficial.title, 'Duna');
    assert.equal(extractedOfficial.cycleId, '20261130_abc123');
    assert.equal(extractedOfficial.setByUid, FOUNDER_UID);

    // Suggestions extracted cleanly without leaking official or real books
    const suggestions = extractClubCommonBookSuggestionsFromSharedDocs({
      sharedBooks: allDocs,
      activeMemberUids: [FOUNDER_UID, MEMBER_B_UID, MEMBER_C_UID],
    });
    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0].title, 'O Hobbit');
    assert.equal(suggestions[0].suggestedByUid, MEMBER_B_UID);

    // Shared library filter NEVER exposes official or suggestion meta docs
    const libraryBooks = filterAndSortClubSharedBooks(allDocs, {
      activeMemberUids: [FOUNDER_UID, MEMBER_B_UID, MEMBER_C_UID],
    });
    assert.equal(libraryBooks.length, 1);
    assert.equal(libraryBooks[0].title, 'Fundação');

    // Sync diff NEVER deletes founder's official doc or member's suggestions
    const founderDiff = computeSharedBooksSyncDiff({
      desiredProjections: [],
      existingClubBooks: allDocs,
      ownerUid: FOUNDER_UID,
    });
    assert.deepEqual(founderDiff.toDeleteIds, [realSharedBook.id]);

    const memberBDiff = computeSharedBooksSyncDiff({
      desiredProjections: [],
      existingClubBooks: allDocs,
      ownerUid: MEMBER_B_UID,
    });
    assert.deepEqual(memberBDiff.toDeleteIds, []);
  });
});

describe('Livro em Comum vs Individual Reading ("em comum") Progress Isolation', () => {
  const COMMON_BOOK: ClubCommonBook = {
    docId: `cb_official__${FOUNDER_UID}`,
    cycleId: '20261130_duna01',
    clubId: CLUB_ID,
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    format: 'book',
    targetPages: 300,
    coverUrl: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
    setByUid: FOUNDER_UID,
    setByNickname: 'Ana Fundadora',
    setByPawnId: 'owl',
    updatedAt: '2026-11-28T08:00:00.000Z',
  };

  it('matches edition/accent variants accurately and rejects unrelated titles', () => {
    assert.equal(
      doesBookMatchCommonBook(
        { title: 'Duna (Edição Especial)', author: 'Frank Herbert' },
        { title: 'Duna', author: 'Frank Herbert' }
      ),
      true
    );
    assert.equal(
      doesBookMatchCommonBook(
        { title: 'O Pequeno Príncipe', author: 'Antoine de Saint-Exupéry' },
        { title: 'o pequeno principe', author: 'Saint-Exupery' }
      ),
      true
    );
    assert.equal(
      doesBookMatchCommonBook(
        { title: 'O Hobbit', author: 'J.R.R. Tolkien' },
        { title: 'Duna', author: 'Frank Herbert' }
      ),
      false
    );
  });

  it('tracks private local progress without forcing book sharing and NEVER lets unrelated books inflate Livro em Comum progress', () => {
    // Member B reads ONLY an unrelated personal book ("O Hobbit", 250 pages) — NOT Duna!
    const memberBOwnBooks: Book[] = [
      makePersonalBook({
        id: 'book_hobbit',
        title: 'O Hobbit',
        author: 'J.R.R. Tolkien',
        currentPage: 250,
        totalPages: 310,
        sharedWithClub: false,
      }),
    ];
    const memberBMissions: ActiveMission[] = [
      makeCompletedMission({ id: 'm_hobbit', bookId: 'book_hobbit', durationMinutes: 30 }),
    ];

    // Ana shared her progress on Duna (180 pages) AND another unrelated shared book ("Fundação", 300 pages)
    const clubSharedDocs: ClubSharedBook[] = [
      {
        ...buildSharedBookProjection({
          book: makePersonalBook({
            id: 'ana_duna',
            title: 'Duna',
            author: 'Frank Herbert',
            currentPage: 180,
            totalPages: 400,
            sharedWithClub: true,
          }),
          clubId: CLUB_ID,
          ownerUid: FOUNDER_UID,
          ownerNickname: 'Ana Fundadora',
          ownerPawnId: 'owl',
        }),
        updatedAt: '2026-11-29T10:00:00.000Z',
      },
      {
        ...buildSharedBookProjection({
          book: makePersonalBook({
            id: 'ana_fundacao',
            title: 'Fundação',
            author: 'Isaac Asimov',
            currentPage: 300,
            totalPages: 300,
            status: 'completed',
            sharedWithClub: true,
          }),
          clubId: CLUB_ID,
          ownerUid: FOUNDER_UID,
          ownerNickname: 'Ana Fundadora',
          ownerPawnId: 'owl',
        }),
        updatedAt: '2026-11-29T11:00:00.000Z',
      },
    ];

    // For Bruno (reading O Hobbit, does NOT own Duna):
    const brunoCommonProgress = computeClubCommonBookProgress({
      commonBook: COMMON_BOOK,
      currentUserUid: MEMBER_B_UID,
      members: SAMPLE_MEMBERS,
      ownBooks: memberBOwnBooks,
      ownMissionHistory: memberBMissions,
      clubSharedBooks: clubSharedDocs,
    });
    assert.ok(brunoCommonProgress);
    // Only Ana's 180 pages of Duna count! Neither Bruno's 250 pages of O Hobbit nor Ana's 300 pages of Fundação inflate Duna!
    assert.equal(brunoCommonProgress.totalPagesRead, 180);
    assert.equal(brunoCommonProgress.progressPercent, 60);
    assert.equal(brunoCommonProgress.isCompleted, false);
    assert.equal(brunoCommonProgress.currentUserHasBookOnShelf, false);
    assert.equal(brunoCommonProgress.currentUserPages, 0);
    assert.equal(brunoCommonProgress.currentUserValidSessions, 0);
    assert.equal(brunoCommonProgress.currentUserContributed, false);

    // Meanwhile, Bruno's 30 min valid reading on O Hobbit STILL counts normally in the club's Weekly Collective Challenge ("em comum")!
    const rankings: Record<string, ClubMemberRankingSummary> = {
      [FOUNDER_UID]: {
        uid: FOUNDER_UID,
        clubId: CLUB_ID,
        weekKey: '2026-W48',
        weeklyMinutes: 90,
        monthKey: '2026-11',
        monthlyMinutes: 90,
        totalHistoricalMinutes: 90,
        hasReliableHistory: true,
        currentStreak: 3,
        longestStreak: 3,
        streakValidUntilMs: Date.UTC(2026, 10, 30),
        journeyTotalSteps: 20,
        journeyLapsCompleted: 0,
        revision: 1,
        updatedAt: '2026-11-29T10:00:00.000Z',
      },
      [MEMBER_B_UID]: {
        uid: MEMBER_B_UID,
        clubId: CLUB_ID,
        weekKey: '2026-W48',
        weeklyMinutes: 90,
        monthKey: '2026-11',
        monthlyMinutes: 90,
        totalHistoricalMinutes: 90,
        hasReliableHistory: true,
        currentStreak: 2,
        longestStreak: 2,
        streakValidUntilMs: Date.UTC(2026, 10, 30),
        journeyTotalSteps: 15,
        journeyLapsCompleted: 0,
        revision: 1,
        updatedAt: '2026-11-29T10:00:00.000Z',
      },
    };
    const weeklyForBruno = computeClubWeeklyChallenge({
      currentUserUid: MEMBER_B_UID,
      members: SAMPLE_MEMBERS,
      rankingsByUid: rankings,
      todayKey: '2026-11-29',
      nowMs: Date.UTC(2026, 10, 29, 12, 0, 0),
    });
    assert.equal(weeklyForBruno.isCompleted, true);
    assert.equal(weeklyForBruno.currentUserContributed, true);
    assert.equal(weeklyForBruno.currentUserWeeklyMinutes, 90);

    // For Clara: she owns Duna PRIVATELY (`sharedWithClub: false`) and read 120 pages + 1 valid 25-min session!
    // Combined with Ana's 180 pages = 300/300 -> 100% completed, WITHOUT Clara having to share her private shelf!
    const claraOwnBooks: Book[] = [
      makePersonalBook({
        id: 'clara_duna',
        title: 'Duna',
        author: 'Frank Herbert',
        currentPage: 120,
        totalPages: 400,
        sharedWithClub: false,
      }),
    ];
    const claraMissions: ActiveMission[] = [
      makeCompletedMission({ id: 'm_clara_short', bookId: 'clara_duna', durationMinutes: 5, accumulatedElapsedMs: 5 * 60_000 }),
      makeCompletedMission({ id: 'm_clara_valid', bookId: 'clara_duna', durationMinutes: 25, accumulatedElapsedMs: 25 * 60_000 }),
    ];

    const claraCommonProgress = computeClubCommonBookProgress({
      commonBook: COMMON_BOOK,
      currentUserUid: MEMBER_C_UID,
      members: SAMPLE_MEMBERS,
      ownBooks: claraOwnBooks,
      ownMissionHistory: claraMissions,
      clubSharedBooks: clubSharedDocs,
    });
    assert.ok(claraCommonProgress);
    assert.equal(claraCommonProgress.currentUserHasBookOnShelf, true);
    assert.equal(claraCommonProgress.currentUserPages, 120);
    assert.equal(claraCommonProgress.currentUserValidSessions, 1); // <10 min session ignored
    assert.equal(claraCommonProgress.currentUserContributed, true);
    assert.equal(claraCommonProgress.totalPagesRead, 300);
    assert.equal(claraCommonProgress.progressPercent, 100);
    assert.equal(claraCommonProgress.isCompleted, true);
    assert.equal(claraCommonProgress.eligibleContributorsCount, 2);
  });
});

describe('Livro em Comum +2 Steps Reward & Strict Idempotency', () => {
  it('grants +2 steps strictly to contributing members, blocks zero-contribution members, preserves GameSaveData v6 & 1..160 bounds, and stays idempotent across reload/sync/merge', () => {
    const base = createDefaultSaveData(MEMBER_C_UID);
    const initialSteps = base.board.totalSteps;
    const cycleId = '20261130_duna01';

    // 1. Zero-contribution member is strictly blocked even when club completed the book
    const zeroClaim = claimClubCommonBookChallengeReward(base, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      cycleId,
      bookTitle: 'Duna',
      isChallengeCompleted: true,
      playerContributedPages: 0,
      playerValidSessions: 0,
    });
    assert.equal(zeroClaim.granted, false);
    assert.equal(zeroClaim.stepsAwarded, 0);
    assert.equal(zeroClaim.nextState.board.totalSteps, initialSteps);
    assert.equal(
      hasClaimedClubCommonBookChallengeReward(zeroClaim.nextState, CLUB_ID, cycleId),
      false
    );

    // 2. Incomplete goal is blocked even for contributor
    const incompleteClaim = claimClubCommonBookChallengeReward(base, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      cycleId,
      bookTitle: 'Duna',
      isChallengeCompleted: false,
      playerContributedPages: 120,
      playerValidSessions: 1,
    });
    assert.equal(incompleteClaim.granted, false);
    assert.equal(incompleteClaim.nextState.board.totalSteps, initialSteps);

    // 3. Contributor earns +2 steps exactly once
    const claimed = claimClubCommonBookChallengeReward(base, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      cycleId,
      bookTitle: 'Duna',
      isChallengeCompleted: true,
      playerContributedPages: 120,
      playerValidSessions: 1,
    });
    assert.equal(claimed.granted, true);
    assert.equal(claimed.stepsAwarded, CLUB_COMMON_BOOK_CHALLENGE_BONUS_STEPS);
    assert.equal(claimed.stepsAwarded, 2);
    assert.equal(
      claimed.operationId,
      buildClubCommonBookChallengeOperationId(CLUB_ID, cycleId)
    );
    assert.equal(claimed.nextState.board.totalSteps >= initialSteps + 2, true);
    assert.equal(
      hasClaimedClubCommonBookChallengeReward(claimed.nextState, CLUB_ID, cycleId),
      true
    );
    // Exact GameSaveData v6 19-key schema preserved
    assert.equal(claimed.nextState.version, 6);
    assert.equal(Object.keys(claimed.nextState).length, 19);

    // 4. Duplicate claim on reload is strictly a no-op
    const duplicate = claimClubCommonBookChallengeReward(claimed.nextState, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      cycleId,
      bookTitle: 'Duna',
      isChallengeCompleted: true,
      playerContributedPages: 120,
      playerValidSessions: 1,
    });
    assert.equal(duplicate.granted, false);
    assert.equal(duplicate.alreadyClaimed, true);
    assert.equal(duplicate.stepsAwarded, 0);
    assert.equal(duplicate.nextState.board.totalSteps, claimed.nextState.board.totalSteps);

    // 5. Lap rollover (1..160 bounds), cloud sanitize, and cross-device merge idempotency
    const nearEnd = createDefaultSaveData(MEMBER_C_UID);
    nearEnd.board.currentTile = 159;
    nearEnd.board.expeditionSteps = 158;
    nearEnd.board.totalSteps = 158;
    nearEnd.board.lapsCompleted = 0;

    const deviceA = claimClubCommonBookChallengeReward(nearEnd, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      cycleId,
      bookTitle: 'Duna',
      isChallengeCompleted: true,
      playerContributedPages: 0,
      playerValidSessions: 1, // valid 10+ min session alone also qualifies
    });
    assert.equal(deviceA.granted, true);
    assert.equal(deviceA.nextState.board.lapsCompleted, 1);
    assert.equal(
      deviceA.nextState.board.currentTile >= 1 && deviceA.nextState.board.currentTile <= 160,
      true
    );

    const sanitizedA = sanitizeGameSaveForCloud(deviceA.nextState, MEMBER_C_UID);
    assert.equal(Object.keys(sanitizedA).length, 19);

    const deviceB = claimClubCommonBookChallengeReward(nearEnd, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      cycleId,
      bookTitle: 'Duna',
      isChallengeCompleted: true,
      playerContributedPages: 50,
      playerValidSessions: 1,
    }).nextState;

    const merged = mergeLocalAndCloudSaves(sanitizedA, deviceB, MEMBER_C_UID);
    assert.equal(Object.keys(merged).length, 19);
    assert.equal(merged.board.totalSteps, deviceA.nextState.board.totalSteps);
    assert.equal(
      merged.rewardLedger.filter(
        (e) => e.operationId === buildClubCommonBookChallengeOperationId(CLUB_ID, cycleId)
      ).length,
      1
    );

    // 6. Adding Livro em Comum to shelf defaults to sharedWithClub: false (opt-in privacy preserved)
    const afterAdd = addBook(base, {
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      totalPages: 300,
      status: 'reading',
      format: 'book',
      personalReward: '',
      sharedWithClub: false,
    });
    assert.equal(afterAdd.books[0].sharedWithClub, false);
    assert.equal(Object.keys(afterAdd).length, 19);

    // 7. Static guardrail: ClubChallengeBlock never imports Firestore directly and keeps editorial UX
    const blockSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/club/ClubChallengeBlock.tsx'),
      'utf8'
    );
    assert.equal(blockSrc.includes('firestore'), false);
    assert.match(blockSrc, /Livro em Comum/);
    assert.match(blockSrc, /Definir Livro em Comum/);
    assert.match(blockSrc, /Sugestões de título do clube/);
    assert.match(blockSrc, /Adicionar à minha Estante/);
  });
});

describe('Weekly Collective Challenge Rule: Livro em Comum Focus & Non-Blocking Fallback', () => {
  const TODAY_KEY = '2026-11-27';
  const NOW_MS = Date.UTC(2026, 10, 27, 15, 0, 0);
  const WEEK_KEY = '2026-W48';

  const makeRanking = (
    uid: string,
    weeklyMinutes: number,
    currentStreak = 4
  ): ClubMemberRankingSummary => ({
    uid,
    clubId: CLUB_ID,
    revision: 1,
    weekKey: WEEK_KEY,
    monthKey: '2026-11',
    weeklyMinutes,
    monthlyMinutes: weeklyMinutes,
    totalHistoricalMinutes: weeklyMinutes,
    hasReliableHistory: true,
    currentStreak,
    longestStreak: currentStreak,
    streakValidUntilMs: NOW_MS + 86_400_000,
    journeyTotalSteps: 11,
    journeyLapsCompleted: 0,
    updatedAt: '2026-11-27T14:00:00.000Z',
  });

  const OFFICIAL_DUNA: ClubCommonBook = {
    docId: `cb_official__${FOUNDER_UID}`,
    cycleId: '20261127_duna',
    clubId: CLUB_ID,
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    format: 'book',
    targetPages: 300,
    coverUrl: null,
    setByUid: FOUNDER_UID,
    setByNickname: 'Ana Fundadora',
    setByPawnId: 'owl',
    updatedAt: '2026-11-27T10:00:00.000Z',
  };

  it('focuses weekly challenge goal bar and chest eligibility on active Livro em Comum without inflation from personal books', () => {
    // Ana read 240 minutes in an UNRELATED personal book ("Dom Casmurro") — zero pages/sessions in Duna.
    // Bruno & Clara shared 160 + 140 = 300 pages in Duna (completing the Livro em Comum!).
    const rankings: Record<string, ClubMemberRankingSummary> = {
      [FOUNDER_UID]: makeRanking(FOUNDER_UID, 240, 9),
      [MEMBER_B_UID]: makeRanking(MEMBER_B_UID, 60, 5),
      [MEMBER_C_UID]: makeRanking(MEMBER_C_UID, 50, 3),
    };

    const brunoDuna: ClubSharedBook = {
      ...buildSharedBookProjection({
        book: makePersonalBook({
          id: 'b_duna',
          title: 'Duna',
          author: 'Frank Herbert',
          totalPages: 300,
          currentPage: 160,
          sharedWithClub: true,
        }),
        clubId: CLUB_ID,
        ownerUid: MEMBER_B_UID,
        ownerNickname: 'Bruno',
        ownerPawnId: 'fox',
      }),
      updatedAt: '2026-11-27T12:00:00.000Z',
    };

    const claraDuna: ClubSharedBook = {
      ...buildSharedBookProjection({
        book: makePersonalBook({
          id: 'c_duna',
          title: 'Duna',
          author: 'Frank Herbert',
          totalPages: 300,
          currentPage: 140,
          sharedWithClub: true,
        }),
        clubId: CLUB_ID,
        ownerUid: MEMBER_C_UID,
        ownerNickname: 'Clara',
        ownerPawnId: 'cat',
      }),
      updatedAt: '2026-11-27T13:00:00.000Z',
    };

    const anaPersonalBook: Book = makePersonalBook({
      id: 'ana_dom_casmurro',
      title: 'Dom Casmurro',
      author: 'Machado de Assis',
      genre: 'Clássico',
      totalPages: 256,
      currentPage: 256,
      status: 'completed',
      completionRewardClaimed: true,
      sharedWithClub: false,
    });

    const anaPersonalSession: ActiveMission = makeCompletedMission({
      id: 'm_personal_dom',
      mode: 'free_reading',
      title: 'Leitura Livre',
      prompt: 'Leitura pessoal',
      durationMinutes: 45,
      bookId: anaPersonalBook.id,
      accumulatedElapsedMs: 45 * 60_000,
      createdAt: '2026-11-27T09:00:00.000Z',
      completedAt: '2026-11-27T09:45:00.000Z',
    });

    const commonProgressForAna = computeClubCommonBookProgress({
      commonBook: OFFICIAL_DUNA,
      currentUserUid: FOUNDER_UID,
      members: SAMPLE_MEMBERS,
      ownBooks: [anaPersonalBook],
      ownMissionHistory: [anaPersonalSession],
      clubSharedBooks: [brunoDuna, claraDuna],
    });
    assert.ok(commonProgressForAna);

    const weeklyForAna = computeClubWeeklyChallenge({
      currentUserUid: FOUNDER_UID,
      members: SAMPLE_MEMBERS,
      rankingsByUid: rankings,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
      commonBookProgress: commonProgressForAna,
    });

    // Weekly challenge switches strictly to common_book mode
    assert.equal(weeklyForAna.sourceMode, 'common_book');
    assert.equal(weeklyForAna.unit, 'pages');
    assert.equal(weeklyForAna.commonBookTitle, 'Duna');
    assert.equal(weeklyForAna.totalValue, 300);
    assert.equal(weeklyForAna.targetValue, 300);
    assert.equal(weeklyForAna.formattedTotal, '300 pág.');
    assert.equal(weeklyForAna.formattedTarget, '300 pág.');
    assert.equal(weeklyForAna.isCompleted, true);
    // Personal book minutes do NOT inflate totalMinutes or grant chest eligibility
    assert.equal(weeklyForAna.totalMinutes, 0);
    assert.equal(weeklyForAna.currentUserContributed, false);
    assert.equal(weeklyForAna.eligibleContributorsCount, 2);
    // Ana's personal readings STILL remain reflected in her opt-in weeklyMinutes & streak!
    assert.equal(weeklyForAna.currentUserWeeklyMinutes, 240);
    const anaRow = weeklyForAna.contributors.find((c) => c.uid === FOUNDER_UID);
    assert.ok(anaRow);
    assert.equal(anaRow.weeklyMinutes, 240);
    assert.equal(anaRow.currentStreak, 9);
    assert.equal(anaRow.contributedToWeeklyGoal, false);

    // Explicit contributor guard in claimClubWeeklyChallengeReward strictly blocks Ana
    const anaSave = createDefaultSaveData(FOUNDER_UID);
    const blockedClaim = claimClubWeeklyChallengeReward(anaSave, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      weekKey: WEEK_KEY,
      isChallengeCompleted: weeklyForAna.isCompleted,
      playerContributedMinutes: weeklyForAna.currentUserWeeklyMinutes,
      playerContributed: weeklyForAna.currentUserContributed,
    });
    assert.equal(blockedClaim.granted, false);
    assert.equal(blockedClaim.stepsAwarded, 0);
    assert.equal(blockedClaim.nextState.board.totalSteps, anaSave.board.totalSteps);
    assert.equal(
      hasClaimedClubWeeklyChallengeReward(blockedClaim.nextState, CLUB_ID, WEEK_KEY),
      false
    );

    // Meanwhile, Bruno (who actually contributed 160 pages on Duna) IS eligible and earns +2 steps idempotently
    const commonProgressForBruno = computeClubCommonBookProgress({
      commonBook: OFFICIAL_DUNA,
      currentUserUid: MEMBER_B_UID,
      members: SAMPLE_MEMBERS,
      ownBooks: [
        makePersonalBook({
          id: 'b_duna_private',
          title: 'Duna',
          author: 'Frank Herbert',
          totalPages: 300,
          currentPage: 160,
          sharedWithClub: false, // private local tracking still counts!
        }),
      ],
      ownMissionHistory: [],
      clubSharedBooks: [claraDuna],
    });
    assert.ok(commonProgressForBruno);

    const weeklyForBruno = computeClubWeeklyChallenge({
      currentUserUid: MEMBER_B_UID,
      members: SAMPLE_MEMBERS,
      rankingsByUid: rankings,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
      commonBookProgress: commonProgressForBruno,
    });
    assert.equal(weeklyForBruno.sourceMode, 'common_book');
    assert.equal(weeklyForBruno.isCompleted, true);
    assert.equal(weeklyForBruno.currentUserContributed, true);

    const brunoSave = createDefaultSaveData(MEMBER_B_UID);
    const brunoClaim = claimClubWeeklyChallengeReward(brunoSave, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      weekKey: WEEK_KEY,
      isChallengeCompleted: weeklyForBruno.isCompleted,
      playerContributedMinutes: 0,
      playerContributed: weeklyForBruno.currentUserContributed,
    });
    assert.equal(brunoClaim.granted, true);
    assert.equal(brunoClaim.stepsAwarded, 2);
    assert.equal(brunoClaim.nextState.version, 6);
    assert.equal(Object.keys(brunoClaim.nextState).length, 19);

    const brunoDuplicate = claimClubWeeklyChallengeReward(brunoClaim.nextState, {
      clubId: CLUB_ID,
      clubName: 'Clube da Coruja',
      weekKey: WEEK_KEY,
      isChallengeCompleted: true,
      playerContributedMinutes: 0,
      playerContributed: true,
    });
    assert.equal(brunoDuplicate.granted, false);
    assert.equal(brunoDuplicate.alreadyClaimed, true);
    assert.equal(brunoDuplicate.nextState.board.totalSteps, brunoClaim.nextState.board.totalSteps);
  });

  it('operates automatically in non-blocking general reading fallback mode when NO Livro em Comum is chosen and renders editorial notices/shortcuts cleanly', () => {
    const rankings: Record<string, ClubMemberRankingSummary> = {
      [FOUNDER_UID]: makeRanking(FOUNDER_UID, 80, 6),
      [MEMBER_B_UID]: makeRanking(MEMBER_B_UID, 60, 4),
      [MEMBER_C_UID]: makeRanking(MEMBER_C_UID, 45, 2),
    };

    const fallbackWeekly = computeClubWeeklyChallenge({
      currentUserUid: FOUNDER_UID,
      members: SAMPLE_MEMBERS,
      rankingsByUid: rankings,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
      commonBookProgress: null,
    });

    // 3 active members => 180 min goal; 80 + 60 + 45 = 185 min >= 180 min
    assert.equal(fallbackWeekly.sourceMode, 'general_reading');
    assert.equal(fallbackWeekly.unit, 'minutes');
    assert.equal(fallbackWeekly.commonBookTitle, null);
    assert.equal(fallbackWeekly.totalMinutes, 185);
    assert.equal(fallbackWeekly.targetMinutes, 180);
    assert.equal(fallbackWeekly.isCompleted, true);
    assert.equal(fallbackWeekly.currentUserContributed, true);
    assert.equal(fallbackWeekly.eligibleContributorsCount, 3);

    // 1. SSR for founder with NO Livro em Comum: stays in general_reading mode without duplicating the no-common-book notice shown directly above
    const founderFallbackHtml = renderToStaticMarkup(
      React.createElement(ClubChallengeBlock, {
        displayMode: 'weekly_only',
        currentUserUid: FOUNDER_UID,
        isFounder: true,
        members: SAMPLE_MEMBERS,
        rankingsByUid: rankings,
        todayKey: TODAY_KEY,
        nowMs: NOW_MS,
        commonBook: null,
        commonBookProgress: null,
        onRequestDefineCommonBook: () => undefined,
      })
    );
    assert.match(founderFallbackHtml, /data-weekly-source-mode="general_reading"/);
    assert.match(founderFallbackHtml, /Modo leitura livre/);
    assert.equal(
      founderFallbackHtml.includes('club-weekly-no-common-book-notice'),
      false
    );
    assert.equal(founderFallbackHtml.includes('Sugerir um título'), false);

    // 2. SSR for non-founder member with NO Livro em Comum: stays in general_reading mode cleanly without redundant notice box
    const memberFallbackHtml = renderToStaticMarkup(
      React.createElement(ClubChallengeBlock, {
        displayMode: 'weekly_only',
        currentUserUid: MEMBER_B_UID,
        isFounder: false,
        members: SAMPLE_MEMBERS,
        rankingsByUid: rankings,
        todayKey: TODAY_KEY,
        nowMs: NOW_MS,
        commonBook: null,
        commonBookProgress: null,
        onRequestSuggestCommonBook: () => undefined,
      })
    );
    assert.match(memberFallbackHtml, /data-weekly-source-mode="general_reading"/);
    assert.match(memberFallbackHtml, /Modo leitura livre/);
    assert.equal(
      memberFallbackHtml.includes('club-weekly-no-common-book-notice'),
      false
    );
    assert.equal(memberFallbackHtml.includes('Definir Livro em Comum'), false);

    // 3. SSR with active Livro em Comum: switches weekly card to common_book mode, hides fallback notice, shows pages progress
    const commonProgress = computeClubCommonBookProgress({
      commonBook: OFFICIAL_DUNA,
      currentUserUid: FOUNDER_UID,
      members: SAMPLE_MEMBERS,
      ownBooks: [
        makePersonalBook({
          id: 'ana_duna',
          title: 'Duna',
          author: 'Frank Herbert',
          totalPages: 300,
          currentPage: 90,
          sharedWithClub: false,
        }),
      ],
      ownMissionHistory: [],
      clubSharedBooks: [],
    });

    const activeCommonBookHtml = renderToStaticMarkup(
      React.createElement(ClubChallengeBlock, {
        displayMode: 'weekly_only',
        currentUserUid: FOUNDER_UID,
        isFounder: true,
        members: SAMPLE_MEMBERS,
        rankingsByUid: rankings,
        todayKey: TODAY_KEY,
        nowMs: NOW_MS,
        commonBook: OFFICIAL_DUNA,
        commonBookProgress: commonProgress,
      })
    );
    assert.match(activeCommonBookHtml, /data-weekly-source-mode="common_book"/);
    assert.match(activeCommonBookHtml, /90 pág\./);
    assert.match(activeCommonBookHtml, /300 pág\./);
    assert.match(activeCommonBookHtml, /Foco: Livro em Comum/);
    assert.equal(
      activeCommonBookHtml.includes('club-weekly-no-common-book-notice'),
      false
    );
    // Opt-in shareClubRankings nag is NOT shown in common_book mode (local private tracking works directly)
    assert.equal(activeCommonBookHtml.includes('Participar agora'), false);
  });
});

describe('Optional "Puxar da minha estante" Prefill Shortcut (Official Book & Club Suggestions)', () => {
  const TODAY_KEY = '2026-12-03';
  const NOW_MS = Date.UTC(2026, 11, 3, 15, 0, 0);

  const SHELF_BOOKS: Book[] = [
    makePersonalBook({
      id: 'shelf_completed',
      title: 'Grande Sertão: Veredas',
      author: 'João Guimarães Rosa',
      genre: 'Literatura Brasileira',
      totalPages: 608,
      status: 'completed',
      sharedWithClub: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/100001-L.jpg',
      updatedAt: '2026-12-01T10:00:00.000Z',
    }),
    makePersonalBook({
      id: 'shelf_reading',
      title: 'O Hobbit',
      author: 'J.R.R. Tolkien',
      genre: 'Fantasia',
      totalPages: 310,
      status: 'reading',
      sharedWithClub: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/8231856-L.jpg',
      updatedAt: '2026-12-03T08:00:00.000Z',
    }),
    makePersonalBook({
      id: 'shelf_want_bad_cover',
      title: 'A Metamorfose',
      author: 'Franz Kafka',
      genre: '',
      totalPages: 0,
      format: 'audiobook',
      status: 'want_to_read',
      sharedWithClub: false,
      coverUrl: 'http://insecure.example.com/cover.jpg',
      updatedAt: '2026-12-02T14:00:00.000Z',
    }),
  ];

  it('sorts shelf books with reading first, formats compact labels, extracts sanitized editable drafts with HTTPS cover only, and preserves opt-in privacy', () => {
    const originalSnapshot = SHELF_BOOKS.map((b) => ({
      id: b.id,
      sharedWithClub: b.sharedWithClub,
    }));

    const sorted = sortShelfBooksForClubPicker(SHELF_BOOKS);
    assert.deepEqual(
      sorted.map((b) => b.id),
      ['shelf_reading', 'shelf_want_bad_cover', 'shelf_completed']
    );
    // Input array is never mutated and sharedWithClub remains false
    assert.deepEqual(
      SHELF_BOOKS.map((b) => ({ id: b.id, sharedWithClub: b.sharedWithClub })),
      originalSnapshot
    );

    assert.equal(
      formatShelfBookPickerLabel(sorted[0]),
      'O Hobbit — J.R.R. Tolkien (310 pág.)'
    );
    assert.equal(
      formatShelfBookPickerLabel(sorted[1]),
      'A Metamorfose — Franz Kafka (Audiolivro)'
    );

    // Prefill from valid reading book with HTTPS cover
    const hobbitDraft = buildClubBookPrefillFromShelfBook(sorted[0], {
      defaultPages: 300,
      defaultGenre: 'Livro em Comum',
    });
    assert.equal(hobbitDraft.title, 'O Hobbit');
    assert.equal(hobbitDraft.author, 'J.R.R. Tolkien');
    assert.equal(hobbitDraft.genre, 'Fantasia');
    assert.equal(hobbitDraft.targetPages, '310');
    assert.equal(
      hobbitDraft.coverUrl,
      'https://covers.openlibrary.org/b/id/8231856-L.jpg'
    );
    assert.equal(hobbitDraft.hasValidCoverUrl, true);

    // Prefill from book with insecure http:// cover, empty genre, and 0 pages falls back cleanly
    const kafkaDraft = buildClubBookPrefillFromShelfBook(sorted[1], {
      defaultPages: 280,
      defaultGenre: 'Livro em Comum',
    });
    assert.equal(kafkaDraft.title, 'A Metamorfose');
    assert.equal(kafkaDraft.author, 'Franz Kafka');
    assert.equal(kafkaDraft.genre, 'Livro em Comum');
    assert.equal(kafkaDraft.targetPages, '280');
    assert.equal(kafkaDraft.coverUrl, '');
    assert.equal(kafkaDraft.hasValidCoverUrl, false);

    // Draft (with user edits applied) produces firestore.rules-valid official & suggestion docs
    const officialDoc: ClubSharedBook = {
      ...buildOfficialCommonBookProjection({
        clubId: CLUB_ID,
        founderUid: FOUNDER_UID,
        founderNickname: 'Ana Fundadora',
        founderPawnId: 'owl',
        cycleId: '20261203_hobbit',
        input: {
          title: `${hobbitDraft.title} (Edição Comentada)`,
          author: hobbitDraft.author,
          genre: hobbitDraft.genre,
          targetPages: Number(hobbitDraft.targetPages),
          coverUrl: hobbitDraft.coverUrl,
        },
      }),
      updatedAt: '2026-12-03T12:00:00.000Z',
    };
    assert.equal(
      isValidClubSharedBookPayload(
        officialDoc as unknown as Record<string, unknown>,
        CLUB_ID,
        officialDoc.id
      ),
      true
    );

    const suggestionDoc: ClubSharedBook = {
      ...buildCommonBookSuggestionProjection({
        clubId: CLUB_ID,
        memberUid: MEMBER_B_UID,
        memberNickname: 'Bruno',
        memberPawnId: 'fox',
        suggestionId: 'sug_hobbit_shelf',
        input: {
          title: hobbitDraft.title,
          author: hobbitDraft.author,
          targetPages: Number(hobbitDraft.targetPages),
          coverUrl: hobbitDraft.coverUrl,
        },
      }),
      updatedAt: '2026-12-03T12:05:00.000Z',
    };
    assert.equal(
      isValidClubSharedBookPayload(
        suggestionDoc as unknown as Record<string, unknown>,
        CLUB_ID,
        suggestionDoc.id
      ),
      true
    );
    assert.equal(
      suggestionDoc.coverUrl,
      'https://covers.openlibrary.org/b/id/8231856-L.jpg'
    );
  });

  it('enforces shelf-only selection with zero manual inputs for both official Livro em Comum and club title suggestions, showing Estante guidance when empty', () => {
    const blockSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/club/ClubChallengeBlock.tsx'),
      'utf8'
    );
    // Manual form fields for both official common book and suggestions must NOT exist in ClubChallengeBlock
    assert.equal(blockSrc.includes('BookCoverSelector'), false);
    assert.equal(blockSrc.includes('club-common-book-cover-url'), false);
    assert.equal(blockSrc.includes('Título do livro *'), false);
    assert.equal(blockSrc.includes('Meta de páginas *'), false);
    assert.equal(blockSrc.includes('Sugerir título...'), false);
    assert.equal(blockSrc.includes('Páginas estimadas'), false);

    // 1. With shelf books: both official panel and suggestions drawer show ONLY shelf selector + Estante shortcut (zero manual inputs)
    const withShelfHtml = renderToStaticMarkup(
      React.createElement(ClubChallengeBlock, {
        displayMode: 'common_book_only',
        currentUserUid: FOUNDER_UID,
        isFounder: true,
        members: SAMPLE_MEMBERS,
        rankingsByUid: {},
        todayKey: TODAY_KEY,
        nowMs: NOW_MS,
        commonBook: null,
        commonBookProgress: null,
        commonBookSuggestions: [],
        ownBooks: SHELF_BOOKS,
        defaultEditorOpen: true,
        defaultSuggestionsExpanded: true,
        onSaveCommonBook: async () => true,
        onAddCommonBookSuggestion: async () => true,
        onNavigateToShelf: () => undefined,
      })
    );

    assert.match(withShelfHtml, /data-testid="common-book-shelf-only-form"/);
    assert.match(withShelfHtml, /Definir Livro em Comum oficial/);
    assert.match(withShelfHtml, /data-testid="common-book-shelf-picker-wrap"/);
    assert.match(withShelfHtml, /data-testid="common-book-shelf-select"/);
    assert.match(withShelfHtml, /data-testid="common-book-shelf-missing-hint"/);
    assert.match(withShelfHtml, /data-testid="common-book-go-to-shelf-cta"/);
    assert.match(withShelfHtml, /Cadastrar na Estante/);
    assert.match(withShelfHtml, /O Hobbit — J\.R\.R\. Tolkien \(310 pág\.\)/);
    assert.match(withShelfHtml, /A Metamorfose — Franz Kafka \(Audiolivro\)/);

    // Manual free-entry inputs for both official Livro em Comum and suggestions are strictly absent
    assert.equal(withShelfHtml.includes('Título do livro *'), false);
    assert.equal(withShelfHtml.includes('Autor(a) *'), false);
    assert.equal(withShelfHtml.includes('Meta de páginas *'), false);
    assert.equal(withShelfHtml.includes('Gênero (opcional)'), false);
    assert.equal(withShelfHtml.includes('club-common-book-cover-url'), false);
    assert.equal(withShelfHtml.includes('Sugerir título...'), false);
    assert.equal(withShelfHtml.includes('Páginas estimadas'), false);

    // Suggestions drawer renders shelf-only form & preserves active suggestion limit copy
    assert.match(withShelfHtml, /data-testid="suggestion-shelf-only-form"/);
    assert.match(withShelfHtml, /data-testid="suggestion-shelf-picker-wrap"/);
    assert.match(withShelfHtml, /data-testid="suggestion-shelf-select"/);
    assert.match(withShelfHtml, /Escolher livro da minha estante/);
    assert.match(withShelfHtml, /Até 2 sugestões ativas por integrante/);
    assert.match(withShelfHtml, /Enviar sugestão/);

    // 2. With 1 shelf book: auto-selects it and renders live editorial preview cards in both official & suggestion flows
    const singleBookHtml = renderToStaticMarkup(
      React.createElement(ClubChallengeBlock, {
        displayMode: 'common_book_only',
        currentUserUid: FOUNDER_UID,
        isFounder: true,
        members: SAMPLE_MEMBERS,
        rankingsByUid: {},
        todayKey: TODAY_KEY,
        nowMs: NOW_MS,
        commonBook: null,
        commonBookProgress: null,
        commonBookSuggestions: [],
        ownBooks: [SHELF_BOOKS[1]],
        defaultEditorOpen: true,
        defaultSuggestionsExpanded: true,
        onSaveCommonBook: async () => true,
        onAddCommonBookSuggestion: async () => true,
        onNavigateToShelf: () => undefined,
      })
    );
    assert.match(singleBookHtml, /data-testid="common-book-selected-shelf-preview"/);
    assert.match(singleBookHtml, /data-testid="suggestion-selected-shelf-preview"/);
    assert.match(singleBookHtml, /O Hobbit/);
    assert.match(singleBookHtml, /Fantasia · 310 pág\./);

    // 3. With empty shelf: both official panel and suggestions drawer show clear non-blocking guidance + Estante CTA, zero manual inputs
    const emptyShelfHtml = renderToStaticMarkup(
      React.createElement(ClubChallengeBlock, {
        displayMode: 'common_book_only',
        currentUserUid: FOUNDER_UID,
        isFounder: true,
        members: SAMPLE_MEMBERS,
        rankingsByUid: {},
        todayKey: TODAY_KEY,
        nowMs: NOW_MS,
        commonBook: null,
        commonBookProgress: null,
        commonBookSuggestions: [],
        ownBooks: [],
        defaultEditorOpen: true,
        defaultSuggestionsExpanded: true,
        onSaveCommonBook: async () => true,
        onAddCommonBookSuggestion: async () => true,
        onNavigateToShelf: () => undefined,
      })
    );

    assert.match(emptyShelfHtml, /data-testid="common-book-empty-shelf-notice"/);
    assert.match(emptyShelfHtml, /Cadastre um livro na sua Estante para definir o Livro em Comum/);
    assert.match(emptyShelfHtml, /data-testid="common-book-go-to-shelf-cta"/);
    assert.match(emptyShelfHtml, /Ir para a Estante cadastrar livro/);
    assert.equal(emptyShelfHtml.includes('common-book-shelf-picker-wrap'), false);
    assert.equal(emptyShelfHtml.includes('Título do livro *'), false);
    assert.equal(emptyShelfHtml.includes('Salvar Livro em Comum'), false);

    // Empty-shelf suggestions notice + Estante shortcut, zero manual inputs or submit button
    assert.match(emptyShelfHtml, /data-testid="suggestion-empty-shelf-notice"/);
    assert.match(emptyShelfHtml, /As sugestões vêm da sua Estante Virtual/);
    assert.match(emptyShelfHtml, /data-testid="suggestion-go-to-shelf-cta"/);
    assert.match(emptyShelfHtml, /Ir para a Estante/);
    assert.equal(emptyShelfHtml.includes('suggestion-shelf-picker-wrap'), false);
    assert.equal(emptyShelfHtml.includes('Sugerir título...'), false);
    assert.equal(emptyShelfHtml.includes('Enviar sugestão'), false);
  });
});


