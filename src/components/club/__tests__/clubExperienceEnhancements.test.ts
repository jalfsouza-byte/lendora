import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClubView } from '@/src/components/ClubView';
import { BingoView } from '@/src/components/BingoView';
import { ChallengesHubView } from '@/src/components/ChallengesHubView';
import { TrophiesView } from '@/src/components/TrophiesView';
import { ClubRankingSection } from '@/src/components/club/ClubRankingSection';
import {
  isSecondaryAdventureScreen,
  resolveReturnNavigation,
} from '@/src/components/club/clubNavigationHelpers';
import {
  buildClubChallengeContributionMap,
  computeClubCommonBookProgress,
  computeClubWeeklyChallenge,
} from '@/src/components/club/clubChallengeHelpers';
import { computeClubWeeklyPulse } from '@/src/components/club/clubPulseHelpers';
import { computeReadingStreak } from '@/src/engine/readingStreak';
import {
  buildClubBookReactionDocId,
  buildClubBookReactionProjection,
  buildOfficialCommonBookProjection,
  buildSharedBookProjection,
  computeSharedBooksSyncDiff,
  extractClubBookReactionsFromSharedDocs,
  filterAndSortClubSharedBooks,
  getMemberSharedBooks,
  isClubBookReactionDoc,
  isClubChallengeMetaSharedBookDoc,
  isValidClubSharedBookPayload,
  summarizeClubBookReactionsByBookId,
} from '@/src/firebase/clubSharedBooksHelpers';
import { getIsoWeekKeyFromDateKey, getMonthKeyFromDateKey } from '@/src/firebase/clubRankingHelpers';
import { addBook, createDefaultSaveData } from '@/src/engine/gameEngine';
import {
  DEFAULT_CLUB_JOIN_SHARING_PREFERENCES,
  DEFAULT_CLUB_SHARING_PREFERENCES,
  type ClubCommonBook,
  type ClubMember,
  type ClubMemberRankingSummary,
  type ClubSharedBook,
} from '@/src/types/club';
import type { ActiveMission, Book } from '@/src/types/game';

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

const CLUB_ID = 'club_enhancements01';
const TODAY_KEY = '2026-11-27';
const NOW_MS = new Date('2026-11-27T15:00:00Z').getTime();
const WEEK_KEY = getIsoWeekKeyFromDateKey(TODAY_KEY);
const PREV_WEEK_KEY = '2026-W47';
const MONTH_KEY = getMonthKeyFromDateKey(TODAY_KEY);

const UID_ANA = 'uid_ana_founder';
const UID_BRUNO = 'uid_bruno_member';
const UID_CLARA = 'uid_clara_member';
const UID_DIEGO = 'uid_diego_inactive';

const MEMBERS: ClubMember[] = [
  {
    uid: UID_ANA,
    clubId: CLUB_ID,
    nickname: 'Ana',
    pawnId: 'owl',
    role: 'founder',
    status: 'active',
    sharingPreferences: { ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES },
    joinedAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-11-27T10:00:00Z',
  },
  {
    uid: UID_BRUNO,
    clubId: CLUB_ID,
    nickname: 'Bruno',
    pawnId: 'fox',
    role: 'member',
    status: 'active',
    sharingPreferences: { ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES },
    joinedAt: '2026-10-02T10:00:00Z',
    updatedAt: '2026-11-27T10:00:00Z',
  },
  {
    uid: UID_CLARA,
    clubId: CLUB_ID,
    nickname: 'Clara',
    pawnId: 'cat',
    role: 'member',
    status: 'active',
    sharingPreferences: { ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES },
    joinedAt: '2026-10-03T10:00:00Z',
    updatedAt: '2026-11-27T10:00:00Z',
  },
];

function makeBook(overrides: Partial<Book>): Book {
  return {
    id: 'book_duna',
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 400,
    currentPage: 100,
    maxPageReached: 100,
    status: 'reading',
    format: 'book',
    rating: 5,
    coverUrl: null,
    personalReward: 'Segredo pessoal',
    completionRewardClaimed: false,
    epicRewardClaimed: false,
    sharedWithClub: true,
    createdAt: '2026-11-10T10:00:00Z',
    ...overrides,
  };
}

function makeRanking(
  uid: string,
  overrides: Partial<ClubMemberRankingSummary> = {}
): ClubMemberRankingSummary {
  return {
    uid,
    clubId: CLUB_ID,
    weekKey: WEEK_KEY,
    weeklyMinutes: 0,
    monthKey: MONTH_KEY,
    monthlyMinutes: 0,
    totalHistoricalMinutes: 120,
    hasReliableHistory: true,
    currentStreak: 0,
    longestStreak: 3,
    streakValidUntilMs: 0,
    journeyTotalSteps: 25,
    journeyLapsCompleted: 0,
    revision: 1,
    updatedAt: '2026-11-27T12:00:00Z',
    ...overrides,
  };
}

describe('1. Club Default Sharing Preferences on Create / Join / Approve', () => {
  it('enables board position and club rankings by default on join/create while keeping library sharing strictly opt-in', () => {
    assert.equal(DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareBoardPosition, true);
    assert.equal(DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareClubRankings, true);
    assert.equal(DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareLibrarySummary, false);
    assert.equal(DEFAULT_CLUB_JOIN_SHARING_PREFERENCES.shareChronicleEvents, false);

    // Conservative fallback for legacy docs remains unchanged
    assert.equal(DEFAULT_CLUB_SHARING_PREFERENCES.shareLibrarySummary, false);

    // Newly added personal books stay strictly opt-in (sharedWithClub: false)
    const base = createDefaultSaveData(UID_ANA);
    const withBook = addBook(base, {
      title: 'O Hobbit',
      author: 'J.R.R. Tolkien',
      genre: 'Fantasia',
      totalPages: 310,
      status: 'reading',
      format: 'book',
      personalReward: 'Chocolate quente',
    });
    assert.equal(withBook.books[0].sharedWithClub, false);
    assert.equal(Object.keys(withBook).length, 19);

    // Verify clubService applies DEFAULT_CLUB_JOIN_SHARING_PREFERENCES in all 3 entry paths
    const serviceSrc = readSrc('src/firebase/clubService.ts');
    assert.match(serviceSrc, /DEFAULT_CLUB_JOIN_SHARING_PREFERENCES/);
    assert.match(serviceSrc, /shareClubRankings\?: boolean/);
    assert.match(serviceSrc, /sharingPreferences: \{ \.\.\.DEFAULT_CLUB_JOIN_SHARING_PREFERENCES \}/);
  });
});

describe('2. Per-Member Shared Shelf & Lightweight Reactions ("Amei" / "Quero!")', () => {
  it('creates firestore.rules-valid 17-key reaction projections, isolates them from library/pulse/sync diff, and summarizes accurately', () => {
    const anaSharedBook: ClubSharedBook = {
      ...buildSharedBookProjection({
        book: makeBook({ id: 'ana_b1', title: 'Duna', author: 'Frank Herbert' }),
        clubId: CLUB_ID,
        ownerUid: UID_ANA,
        ownerNickname: 'Ana',
        ownerPawnId: 'owl',
      }),
      updatedAt: '2026-11-27T10:00:00Z',
    };

    const brunoSharedBook: ClubSharedBook = {
      ...buildSharedBookProjection({
        book: makeBook({
          id: 'bruno_b1',
          title: 'O Nome do Vento',
          author: 'Patrick Rothfuss',
          status: 'completed',
          currentPage: 650,
          totalPages: 650,
        }),
        clubId: CLUB_ID,
        ownerUid: UID_BRUNO,
        ownerNickname: 'Bruno',
        ownerPawnId: 'fox',
      }),
      updatedAt: '2026-11-27T11:00:00Z',
    };

    const officialCommonDoc: ClubSharedBook = {
      ...buildOfficialCommonBookProjection({
        clubId: CLUB_ID,
        founderUid: UID_ANA,
        founderNickname: 'Ana',
        founderPawnId: 'owl',
        cycleId: '20261127_duna',
        input: { title: 'Duna', author: 'Frank Herbert', targetPages: 300 },
      }),
      updatedAt: '2026-11-27T09:00:00Z',
    };

    // Bruno reacts "Amei" and "Quero!" to Ana's book
    const loveProj = buildClubBookReactionProjection({
      clubId: CLUB_ID,
      reactorUid: UID_BRUNO,
      reactorNickname: 'Bruno',
      reactorPawnId: 'fox',
      targetBookId: anaSharedBook.id,
      targetOwnerUid: UID_ANA,
      reactionType: 'love',
    });
    const wantProj = buildClubBookReactionProjection({
      clubId: CLUB_ID,
      reactorUid: UID_CLARA,
      reactorNickname: 'Clara',
      reactorPawnId: 'cat',
      targetBookId: anaSharedBook.id,
      targetOwnerUid: UID_ANA,
      reactionType: 'want',
    });
    // Self-reaction spoof by Ana on her own book MUST be ignored
    const selfSpoofProj = buildClubBookReactionProjection({
      clubId: CLUB_ID,
      reactorUid: UID_ANA,
      reactorNickname: 'Ana',
      reactorPawnId: 'owl',
      targetBookId: anaSharedBook.id,
      targetOwnerUid: UID_ANA,
      reactionType: 'love',
    });
    // Inactive member reaction MUST be ignored
    const inactiveProj = buildClubBookReactionProjection({
      clubId: CLUB_ID,
      reactorUid: UID_DIEGO,
      reactorNickname: 'Diego',
      reactorPawnId: 'frog',
      targetBookId: anaSharedBook.id,
      targetOwnerUid: UID_ANA,
      reactionType: 'love',
    });

    const loveDoc: ClubSharedBook = { ...loveProj, updatedAt: '2026-11-27T12:00:00Z' };
    const wantDoc: ClubSharedBook = { ...wantProj, updatedAt: '2026-11-27T12:05:00Z' };
    const selfSpoofDoc: ClubSharedBook = { ...selfSpoofProj, updatedAt: '2026-11-27T12:10:00Z' };
    const inactiveDoc: ClubSharedBook = { ...inactiveProj, updatedAt: '2026-11-27T12:15:00Z' };

    // Deterministic doc ID is strictly firestore.rules compatible
    assert.equal(
      loveDoc.id,
      buildClubBookReactionDocId({
        reactorUid: UID_BRUNO,
        targetBookId: anaSharedBook.id,
        reactionType: 'love',
      })
    );
    assert.equal(
      isValidClubSharedBookPayload(loveDoc as unknown as Record<string, unknown>, CLUB_ID, loveDoc.id),
      true
    );
    assert.equal(
      isValidClubSharedBookPayload(wantDoc as unknown as Record<string, unknown>, CLUB_ID, wantDoc.id),
      true
    );
    assert.equal(isClubBookReactionDoc(loveDoc), true);
    assert.equal(isClubChallengeMetaSharedBookDoc(loveDoc), true);

    const allDocs = [
      anaSharedBook,
      brunoSharedBook,
      officialCommonDoc,
      loveDoc,
      wantDoc,
      selfSpoofDoc,
      inactiveDoc,
    ];

    // Per-member shelf returns ONLY that member's real opt-in shared books
    const anaShelf = getMemberSharedBooks(allDocs, UID_ANA);
    assert.equal(anaShelf.length, 1);
    assert.equal(anaShelf[0].id, anaSharedBook.id);

    const brunoShelf = getMemberSharedBooks(allDocs, UID_BRUNO);
    assert.equal(brunoShelf.length, 1);
    assert.equal(brunoShelf[0].id, brunoSharedBook.id);

    const claraShelf = getMemberSharedBooks(allDocs, UID_CLARA);
    assert.equal(claraShelf.length, 0);

    // Regular library filter & pulse NEVER count meta/reaction docs as shared books
    const libraryBooks = filterAndSortClubSharedBooks(allDocs, {
      activeMemberUids: [UID_ANA, UID_BRUNO, UID_CLARA],
    });
    assert.equal(libraryBooks.length, 2);

    const pulse = computeClubWeeklyPulse({
      currentUserUid: UID_ANA,
      members: MEMBERS,
      rankingsByUid: {},
      sharedBooks: allDocs,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });
    assert.equal(pulse.totalSharedBooksCount, 2);
    assert.equal(pulse.sharedReadingNowCount, 1);

    // Sync diff NEVER deletes Bruno's reaction doc when syncing Bruno's own personal books
    const brunoDiff = computeSharedBooksSyncDiff({
      desiredProjections: [],
      existingClubBooks: allDocs,
      ownerUid: UID_BRUNO,
    });
    assert.deepEqual(brunoDiff.toDeleteIds, [brunoSharedBook.id]);

    // Reaction extraction & summary ignore self-reactions and inactive members
    const extracted = extractClubBookReactionsFromSharedDocs({
      sharedBooks: allDocs,
      activeMemberUids: [UID_ANA, UID_BRUNO, UID_CLARA],
    });
    assert.equal(extracted.length, 2);

    const summaryForBruno = summarizeClubBookReactionsByBookId({
      sharedBooks: allDocs,
      activeMemberUids: [UID_ANA, UID_BRUNO, UID_CLARA],
      currentUserUid: UID_BRUNO,
    });
    assert.equal(summaryForBruno[anaSharedBook.id].loveCount, 1);
    assert.equal(summaryForBruno[anaSharedBook.id].wantCount, 1);
    assert.equal(summaryForBruno[anaSharedBook.id].currentUserLoved, true);
    assert.equal(summaryForBruno[anaSharedBook.id].currentUserWanted, false);
  });
});

describe('3. "Dar toque" Strictly Gated to Members Without Active Challenge Contribution', () => {
  it('hides/blocks Dar toque for self and for any member who contributed to the weekly goal OR active Livro em Comum', () => {
    const commonBook: ClubCommonBook = {
      docId: `cb_official__${UID_ANA}`,
      cycleId: '20261127_duna',
      clubId: CLUB_ID,
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      format: 'book',
      targetPages: 300,
      coverUrl: null,
      setByUid: UID_ANA,
      setByNickname: 'Ana',
      setByPawnId: 'owl',
      updatedAt: '2026-11-27T08:00:00Z',
    };

    // Ana read 40 min this week; Bruno has 0 min this week (stale prev week!), BUT shared 50 pages on Duna;
    // Clara has 0 min this week AND 0 pages on Duna -> ONLY Clara can receive a nudge!
    const rankings: Record<string, ClubMemberRankingSummary> = {
      [UID_ANA]: makeRanking(UID_ANA, { weekKey: WEEK_KEY, weeklyMinutes: 40 }),
      [UID_BRUNO]: makeRanking(UID_BRUNO, {
        weekKey: PREV_WEEK_KEY,
        weeklyMinutes: 90, // stale week -> 0 effective minutes this week
      }),
      [UID_CLARA]: makeRanking(UID_CLARA, { weekKey: WEEK_KEY, weeklyMinutes: 0 }),
    };

    const brunoDunaShared: ClubSharedBook = {
      ...buildSharedBookProjection({
        book: makeBook({ id: 'bruno_duna', title: 'Duna', author: 'Frank Herbert', currentPage: 50 }),
        clubId: CLUB_ID,
        ownerUid: UID_BRUNO,
        ownerNickname: 'Bruno',
        ownerPawnId: 'fox',
      }),
      updatedAt: '2026-11-27T10:00:00Z',
    };

    const weekly = computeClubWeeklyChallenge({
      currentUserUid: UID_ANA,
      members: MEMBERS,
      rankingsByUid: rankings,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });

    // Stale week ranking MUST NOT inflate weekly total or eligibleContributorsCount
    assert.equal(weekly.totalMinutes, 40);
    assert.equal(weekly.eligibleContributorsCount, 1);

    const commonProgress = computeClubCommonBookProgress({
      commonBook,
      currentUserUid: UID_ANA,
      members: MEMBERS,
      ownBooks: [],
      ownMissionHistory: [],
      clubSharedBooks: [brunoDunaShared],
    });

    const contribMap = buildClubChallengeContributionMap({
      currentUserUid: UID_ANA,
      members: MEMBERS,
      weeklyChallenge: weekly,
      commonBookProgress: commonProgress,
    });

    // Self cannot be nudged
    assert.equal(contribMap[UID_ANA].hasWeeklyContribution, true);
    assert.equal(contribMap[UID_ANA].canReceiveNudge, false);

    // Bruno contributed to Livro em Comum -> cannot be nudged!
    assert.equal(contribMap[UID_BRUNO].hasWeeklyContribution, false);
    assert.equal(contribMap[UID_BRUNO].hasCommonBookContribution, true);
    assert.equal(contribMap[UID_BRUNO].hasContributedToActiveChallenge, true);
    assert.equal(contribMap[UID_BRUNO].canReceiveNudge, false);

    // Clara has zero contribution in both active challenges -> CAN receive nudge!
    assert.equal(contribMap[UID_CLARA].hasContributedToActiveChallenge, false);
    assert.equal(contribMap[UID_CLARA].canReceiveNudge, true);
  });
});

describe('4. Collective / Duo Goal Audit & Club Entry Prioritization Guardrails', () => {
  it('rejects zero-elapsed missions in Livro em Comum even if durationMinutes >= 10', () => {
    const commonBook: ClubCommonBook = {
      docId: `cb_official__${UID_ANA}`,
      cycleId: '20261127_duna',
      clubId: CLUB_ID,
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      format: 'book',
      targetPages: 300,
      coverUrl: null,
      setByUid: UID_ANA,
      setByNickname: 'Ana',
      setByPawnId: 'owl',
      updatedAt: '2026-11-27T08:00:00Z',
    };

    const zeroElapsedMission: ActiveMission = {
      id: 'm_zero_elapsed',
      mode: 'roulette',
      title: 'Sessão de Leitura',
      prompt: 'Leia 25 min',
      category: 'focus_challenge',
      durationMinutes: 25,
      rewardSteps: 2,
      bookId: 'book_duna',
      status: 'completed',
      accumulatedElapsedMs: 0, // zero real elapsed time!
      lastResumedAtMs: null,
      createdAt: '2026-11-27T10:00:00Z',
      completedAt: '2026-11-27T10:25:00Z',
      isRewardedDaily: true,
    };

    const progress = computeClubCommonBookProgress({
      commonBook,
      currentUserUid: UID_ANA,
      members: MEMBERS,
      ownBooks: [makeBook({ id: 'book_duna', currentPage: 0, sharedWithClub: false })],
      ownMissionHistory: [zeroElapsedMission],
      clubSharedBooks: [],
    });

    assert.ok(progress);
    assert.equal(progress.currentUserValidSessions, 0);
    assert.equal(progress.currentUserContributed, false);
  });

  it('verifies ClubView exact vertical order, icon-only header buttons, Ofensiva-default horizontal podium, and member modal wiring', () => {
    const clubSrc = readSrc('src/components/ClubView.tsx');
    const challengeSrc = readSrc('src/components/club/ClubChallengeBlock.tsx');
    const rankingSrc = readSrc('src/components/club/ClubRankingSection.tsx');
    const shelfModalSrc = readSrc('src/components/club/ClubMemberShelfModal.tsx');
    const sharedLibSrc = readSrc('src/components/club/ClubSharedLibrarySection.tsx');

    // Primary entry defaults to overview with Ofensiva-default ranking, Livro em Comum -> Meta do Clube, and zero Biblioteca / Metas e Membros tabs
    assert.match(clubSrc, /sectionRequest\?\.section \?\? 'overview'/);
    assert.match(clubSrc, /defaultCategory="streaks"/);
    assert.match(clubSrc, /displayMode="common_book_only"/);
    assert.match(clubSrc, /displayMode="weekly_only"/);
    assert.equal(clubSrc.includes('ClubSharedLibrarySection'), false);
    assert.equal(clubSrc.includes('Meta &amp; Membros'), false);
    assert.equal(clubSrc.includes('Biblioteca Compartilhada'), false);

    // Weekly challenge displays actual contributors (eligibleContributorsCount) rather than all opted-in members
    assert.match(challengeSrc, /challenge\.eligibleContributorsCount/);

    // Non-contributor nudge gating wired from ClubView into ClubMemberShelfModal
    assert.match(clubSrc, /buildClubChallengeContributionMap/);
    assert.match(clubSrc, /memberContributionByUid\[selectedMemberShelf\.uid\]/);
    assert.match(shelfModalSrc, /contributionStatus\?\.canReceiveNudge/);

    // Member shared shelf, lightweight reactions, founder member removal, and board privacy toggle wired cleanly
    assert.match(clubSrc, /<ClubMemberShelfModal/);
    assert.match(rankingSrc, /onSelectMember/);
    assert.match(shelfModalSrc, /Estante compartilhada/);
    assert.match(shelfModalSrc, /Amei/);
    assert.match(shelfModalSrc, /Quero!/);
    assert.match(shelfModalSrc, /Ver na trilha/);
    assert.match(shelfModalSrc, /Dar toque/);
    assert.match(shelfModalSrc, /Remover \$\{member\.nickname\} do clube/);
    assert.match(sharedLibSrc, /Amei/);
    assert.match(sharedLibSrc, /Quero!/);

    // 1. SSR ClubRankingSection with 5 members: defaults to Ofensiva, shows 1st/2nd/3rd horizontal busts podium, 4th/5th below, discreet Tempo/Ofensiva/Jornada filter
    const fiveMembers: ClubMember[] = [
      ...MEMBERS,
      {
        uid: 'uid_elena_member',
        clubId: CLUB_ID,
        nickname: 'Elena',
        pawnId: 'frog',
        role: 'member',
        status: 'active',
        sharingPreferences: { ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES },
        joinedAt: '2026-10-04T10:00:00Z',
        updatedAt: '2026-11-27T10:00:00Z',
      },
      {
        uid: 'uid_felipe_member',
        clubId: CLUB_ID,
        nickname: 'Felipe',
        pawnId: 'owl',
        role: 'member',
        status: 'active',
        sharingPreferences: { ...DEFAULT_CLUB_JOIN_SHARING_PREFERENCES },
        joinedAt: '2026-10-05T10:00:00Z',
        updatedAt: '2026-11-27T10:00:00Z',
      },
    ];

    const futureValidMs = NOW_MS + 24 * 60 * 60 * 1000;
    const fiveRankings: Record<string, ClubMemberRankingSummary> = {
      [UID_ANA]: makeRanking(UID_ANA, {
        currentStreak: 12,
        streakValidUntilMs: futureValidMs,
        weeklyMinutes: 90,
      }),
      [UID_BRUNO]: makeRanking(UID_BRUNO, {
        currentStreak: 8,
        streakValidUntilMs: futureValidMs,
        weeklyMinutes: 60,
      }),
      [UID_CLARA]: makeRanking(UID_CLARA, {
        currentStreak: 5,
        streakValidUntilMs: futureValidMs,
        weeklyMinutes: 45,
      }),
      uid_elena_member: makeRanking('uid_elena_member', {
        currentStreak: 3,
        streakValidUntilMs: futureValidMs,
        weeklyMinutes: 30,
      }),
      uid_felipe_member: makeRanking('uid_felipe_member', {
        currentStreak: 1,
        streakValidUntilMs: futureValidMs,
        weeklyMinutes: 15,
      }),
    };

    const rankingHtml = renderToStaticMarkup(
      React.createElement(ClubRankingSection, {
        embedded: true,
        currentUserUid: UID_ANA,
        members: fiveMembers,
        rankingsByUid: fiveRankings,
        rankingSyncStatus: 'live',
        todayKey: TODAY_KEY,
        nowMs: NOW_MS,
        onSelectMember: () => undefined,
      })
    );

    // Zero obsolete opt-in switch or private ranking labels
    assert.equal(rankingHtml.includes('role="switch"'), false);
    assert.equal(rankingHtml.includes('Participar dos rankings'), false);
    assert.equal(rankingHtml.includes('Ranking privado'), false);

    // Defaults to Ofensiva (streaks) and offers discreet Tempo / Ofensiva / Jornada tabs
    assert.match(rankingHtml, /data-active-ranking-category="streaks"/);
    assert.match(
      rankingHtml,
      /data-testid="club-ranking-filter-reading_time"[^>]*>[\s\S]*?Tempo/
    );
    assert.match(
      rankingHtml,
      /aria-selected="true"[^>]*data-testid="club-ranking-filter-streaks"[^>]*>[\s\S]*?Ofensiva/
    );
    assert.match(
      rankingHtml,
      /data-testid="club-ranking-filter-journey"[^>]*>[\s\S]*?Jornada/
    );

    // Horizontal podium row highlights 1º, 2º, 3º with names below mascots
    const podiumBlock = rankingHtml.match(
      /data-testid="club-podium-busts-row"[\s\S]*?(?=data-testid="club-ranking-remaining-list")/
    );
    assert.ok(podiumBlock, 'Horizontal podium busts row should precede remaining list');
    assert.match(podiumBlock[0], /data-podium-rank="1"/);
    assert.match(podiumBlock[0], /data-podium-rank="2"/);
    assert.match(podiumBlock[0], /data-podium-rank="3"/);
    assert.match(podiumBlock[0], /Ana/);
    assert.match(podiumBlock[0], /Bruno/);
    assert.match(podiumBlock[0], /Clara/);

    // Remaining participants (4º & 5º) appear below the podium
    const remainingBlock = rankingHtml.match(
      /data-testid="club-ranking-remaining-list"[\s\S]*?<\/ol>/
    );
    assert.ok(remainingBlock, 'Remaining 4th+ participants list should render below podium');
    assert.match(remainingBlock[0], /data-testid="club-ranking-member-uid_elena_member"/);
    assert.match(remainingBlock[0], /4º/);
    assert.match(remainingBlock[0], /Elena/);
    assert.match(remainingBlock[0], /data-testid="club-ranking-member-uid_felipe_member"/);
    assert.match(remainingBlock[0], /5º/);
    assert.match(remainingBlock[0], /Felipe/);

    // 2. Full SSR ClubView (Founder view): verifies exact top-to-bottom sequence & icon-only buttons
    const activeClub = {
      id: CLUB_ID,
      name: 'Clube das Folhas',
      description: 'Leitores unidos',
      emblemId: 'owl_crest' as const,
      visibility: 'public' as const,
      founderUid: UID_ANA,
      memberCount: 5,
      memberUids: fiveMembers.map((m) => m.uid),
      maxMembers: 6,
      status: 'active' as const,
      revision: 1,
      createdAt: '2026-10-01T10:00:00Z',
      updatedAt: '2026-11-27T10:00:00Z',
    };

    const founderClubHtml = renderToStaticMarkup(
      React.createElement(ClubView, {
        cloudUser: {
          uid: UID_ANA,
          email: 'ana@example.com',
          displayName: 'Ana',
          photoURL: null,
          emailVerified: true,
        },
        authBusy: false,
        showRedirectFallback: false,
        profile: createDefaultSaveData(UID_ANA).profile,
        ownSnapshot: {
          pawnId: 'owl',
          routeVersion: 'expedition_160',
          currentTile: 64,
          totalSteps: 63,
          lapsCompleted: 0,
        },
        membership: {
          uid: UID_ANA,
          status: 'active',
          activeClubId: CLUB_ID,
          activeClubIds: [CLUB_ID],
          role: 'founder',
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: '2026-11-27T12:00:00Z',
        },
        membershipLoading: false,
        userActiveClubs: [activeClub],
        switchingClubBusy: false,
        onSwitchActiveClub: async () => undefined,
        club: activeClub,
        members: fiveMembers,
        progressByUid: {},
        rankingsByUid: fiveRankings,
        sharedBooks: [],
        ownSharedBooksCount: 0,
        clubSharedBooksSyncStatus: 'live',
        clubLoading: false,
        clubStreamError: null,
        clubSyncStatus: 'live',
        clubRankingSyncStatus: 'live',
        rankingTodayKey: TODAY_KEY,
        rankingNowMs: NOW_MS,
        pendingInviteToken: null,
        onLocateExplorerOnBoard: () => undefined,
        onClearPendingInvite: () => undefined,
        onSignInGoogle: () => undefined,
        onSignInGoogleRedirect: () => undefined,
        onNavigate: () => undefined,
        onToast: () => undefined,
        planTier: 'premium',
      })
    );

    // Exact top-to-bottom order verification:
    // Meus clubes -> Identidade do clube -> Pódio & Ranking -> Livro em Comum -> Meta do Clube -> Dock integrado (Clube, Ritmo, Desafios, Coleções)
    const idxMyClubs = founderClubHtml.indexOf('data-testid="club-multi-switcher"');
    const idxIdentity = founderClubHtml.indexOf('data-testid="club-identity-header"');
    const idxPodiumRanking = founderClubHtml.indexOf('data-testid="club-ranking-podium-section"');
    const idxCommonBook = founderClubHtml.indexOf('data-testid="club-common-book-block"');
    const idxWeeklyGoal = founderClubHtml.indexOf('data-testid="club-weekly-goal-block"');
    const idxIntegratedDock = founderClubHtml.indexOf('data-testid="club-section-tablist"');

    assert.ok(idxMyClubs > 0, 'Meus clubes section must render at top');
    assert.ok(idxIdentity > idxMyClubs, 'Club identity header must follow Meus clubes');
    assert.ok(idxPodiumRanking > idxIdentity, 'Podium & ranking must follow club identity');
    assert.ok(idxCommonBook > idxPodiumRanking, 'Livro em Comum must follow podium & ranking');
    assert.ok(
      idxWeeklyGoal > idxCommonBook,
      'Meta do Clube must render directly below Livro em Comum'
    );
    assert.ok(
      idxIntegratedDock > idxWeeklyGoal,
      'Integrated navigation & shortcuts bar must follow Meta do Clube'
    );

    // Integrated bar contains Clube, Ritmo, Desafios, and Coleções — and strictly omits Biblioteca & Metas e Membros
    const dockBlock = founderClubHtml.match(
      /data-testid="club-section-tablist"[\s\S]*?<\/section>/
    );
    assert.ok(dockBlock, 'Integrated Clube/Ritmo/Desafios/Coleções dock must render');
    assert.match(dockBlock[0], /data-testid="club-nav-overview"/);
    assert.match(dockBlock[0], /data-testid="club-nav-rhythm"/);
    assert.match(dockBlock[0], /data-testid="club-nav-challenges"/);
    assert.match(dockBlock[0], /data-testid="club-nav-collections"/);
    assert.match(dockBlock[0], />Clube</);
    assert.match(dockBlock[0], />Ritmo</);
    assert.match(dockBlock[0], />Desafios</);
    assert.match(dockBlock[0], />Coleções</);
    assert.doesNotMatch(dockBlock[0], /Biblioteca/);
    assert.doesNotMatch(dockBlock[0], /Meta &amp; Membros|Metas e Membros/);
    assert.doesNotMatch(founderClubHtml, /data-testid="club-challenges-collection-block"/);
    assert.equal(founderClubHtml.includes('role="switch"'), false);
    assert.equal(founderClubHtml.includes('Mostrar minha posição na trilha'), false);
    assert.equal(founderClubHtml.includes('Participar dos rankings'), false);

    // Icon-only founder buttons (Convites, Gerenciar, Editar) have aria-label & title and ZERO visible text labels
    for (const testId of [
      'club-action-invites',
      'club-action-manage',
      'club-action-edit',
    ]) {
      const btnMatch = founderClubHtml.match(
        new RegExp(`<button[^>]*data-testid="${testId}"[\\s\\S]*?<\\/button>`)
      );
      assert.ok(btnMatch, `Founder button ${testId} must render`);
      assert.match(btnMatch[0], /aria-label="/);
      assert.match(btnMatch[0], /title="/);
      const strippedText = btnMatch[0]
        .replace(/<svg[\s\S]*?<\/svg>/g, '')
        .replace(/<[^>]+>/g, '')
        .trim();
      assert.equal(
        strippedText,
        '',
        `Icon-only button ${testId} must not contain visible text (got "${strippedText}")`
      );
    }

    // 3. Member (non-founder) view shows icon-only Leave button and hides founder-only icon buttons
    const memberClubHtml = renderToStaticMarkup(
      React.createElement(ClubView, {
        cloudUser: {
          uid: UID_BRUNO,
          email: 'bruno@example.com',
          displayName: 'Bruno',
          photoURL: null,
          emailVerified: true,
        },
        authBusy: false,
        showRedirectFallback: false,
        profile: createDefaultSaveData(UID_BRUNO).profile,
        ownSnapshot: {
          pawnId: 'fox',
          routeVersion: 'expedition_160',
          currentTile: 48,
          totalSteps: 47,
          lapsCompleted: 0,
        },
        membership: {
          uid: UID_BRUNO,
          status: 'active',
          activeClubId: CLUB_ID,
          activeClubIds: [CLUB_ID],
          role: 'member',
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: '2026-11-27T12:00:00Z',
        },
        membershipLoading: false,
        userActiveClubs: [activeClub],
        switchingClubBusy: false,
        onSwitchActiveClub: async () => undefined,
        club: activeClub,
        members: fiveMembers,
        progressByUid: {},
        rankingsByUid: fiveRankings,
        sharedBooks: [],
        ownSharedBooksCount: 0,
        clubSharedBooksSyncStatus: 'live',
        clubLoading: false,
        clubStreamError: null,
        clubSyncStatus: 'live',
        clubRankingSyncStatus: 'live',
        rankingTodayKey: TODAY_KEY,
        rankingNowMs: NOW_MS,
        pendingInviteToken: null,
        onLocateExplorerOnBoard: () => undefined,
        onClearPendingInvite: () => undefined,
        onSignInGoogle: () => undefined,
        onSignInGoogleRedirect: () => undefined,
        onNavigate: () => undefined,
        onToast: () => undefined,
        planTier: 'free',
      })
    );

    assert.match(memberClubHtml, /data-testid="club-action-leave"/);
    assert.doesNotMatch(memberClubHtml, /data-testid="club-action-invites"/);
    assert.doesNotMatch(memberClubHtml, /data-testid="club-action-manage"/);
    assert.doesNotMatch(memberClubHtml, /data-testid="club-action-edit"/);

    // 4. Club identity header gives long club titles full clean wrapping (no truncate squeezing) and wraps icon actions cleanly with shrink-0
    const longTitleClub = {
      ...activeClub,
      name: 'Clube Extraordinário dos Leitores Noturnos da Torre',
    };
    const longTitleFounderHtml = renderToStaticMarkup(
      React.createElement(ClubView, {
        cloudUser: {
          uid: UID_ANA,
          email: 'ana@example.com',
          displayName: 'Ana',
          photoURL: null,
          emailVerified: true,
        },
        authBusy: false,
        showRedirectFallback: false,
        profile: { ...createDefaultSaveData(UID_ANA).profile, name: 'Ana Silva' },
        ownSnapshot: {
          pawnId: 'owl',
          routeVersion: 'expedition_160',
          currentTile: 64,
          totalSteps: 63,
          lapsCompleted: 0,
        },
        membership: {
          uid: UID_ANA,
          status: 'active',
          activeClubId: CLUB_ID,
          activeClubIds: [CLUB_ID],
          role: 'founder',
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: '2026-11-27T12:00:00Z',
        },
        membershipLoading: false,
        userActiveClubs: [longTitleClub],
        switchingClubBusy: false,
        onSwitchActiveClub: async () => undefined,
        club: longTitleClub,
        members: fiveMembers,
        progressByUid: {},
        rankingsByUid: fiveRankings,
        sharedBooks: [],
        ownSharedBooksCount: 0,
        clubSharedBooksSyncStatus: 'live',
        clubLoading: false,
        clubStreamError: null,
        clubSyncStatus: 'live',
        clubRankingSyncStatus: 'live',
        rankingTodayKey: TODAY_KEY,
        rankingNowMs: NOW_MS,
        pendingInviteToken: null,
        onLocateExplorerOnBoard: () => undefined,
        onClearPendingInvite: () => undefined,
        onSignInGoogle: () => undefined,
        onSignInGoogleRedirect: () => undefined,
        onNavigate: () => undefined,
        onToast: () => undefined,
        planTier: 'premium',
      })
    );

    const titleMatch = longTitleFounderHtml.match(
      /<h1[^>]*data-testid="club-identity-title"[^>]*>[\s\S]*?<\/h1>/
    );
    assert.ok(titleMatch, 'Club identity title must render with data-testid="club-identity-title"');
    assert.match(titleMatch[0], /Clube Extraordinário dos Leitores Noturnos da Torre/);
    assert.match(titleMatch[0], /break-words/);
    assert.doesNotMatch(titleMatch[0], /\btruncate\b/);

    const actionsContainerMatch = longTitleFounderHtml.match(
      /<div[^>]*data-testid="club-icon-actions"[^>]*>/
    );
    assert.ok(actionsContainerMatch, 'Club icon actions container must render');
    assert.match(actionsContainerMatch[0], /\bflex-wrap\b/);

    for (const testId of [
      'club-action-invites',
      'club-action-manage',
      'club-action-edit',
      'club-action-sync-profile',
    ]) {
      const btnMatch = longTitleFounderHtml.match(
        new RegExp(`<button[^>]*data-testid="${testId}"[\\s\\S]*?<\\/button>`)
      );
      assert.ok(btnMatch, `Header action button ${testId} must render`);
      assert.match(btnMatch[0], /\bshrink-0\b/);
      assert.match(btnMatch[0], /<svg[^>]*\bshrink-0\b/);
      assert.match(btnMatch[0], /aria-label="/);
      assert.match(btnMatch[0], /title="/);
    }

    const memberLeaveBtnMatch = memberClubHtml.match(
      /<button[^>]*data-testid="club-action-leave"[\s\S]*?<\/button>/
    );
    assert.ok(memberLeaveBtnMatch, 'Member leave button must render');
    assert.match(memberLeaveBtnMatch[0], /\bshrink-0\b/);
    assert.match(memberLeaveBtnMatch[0], /<svg[^>]*\bshrink-0\b/);
    assert.match(memberLeaveBtnMatch[0], /aria-label="Sair do clube"/);
    assert.match(memberLeaveBtnMatch[0], /title="Sair do clube"/);
  });

  it('supports Ritmo & Calendário, Desafios and Coleções cleanly in both club and no-club/local modes without duplicate screens', () => {
    // 1. Contextual return navigation helper
    assert.equal(isSecondaryAdventureScreen('challenges'), true);
    assert.equal(isSecondaryAdventureScreen('bingo'), true);
    assert.equal(isSecondaryAdventureScreen('epics'), true);
    assert.equal(isSecondaryAdventureScreen('trophies'), true);
    assert.equal(isSecondaryAdventureScreen('club'), false);
    assert.equal(isSecondaryAdventureScreen('board'), false);

    assert.deepEqual(resolveReturnNavigation('club', true), {
      targetScreen: 'club',
      label: 'Voltar ao Clube',
    });
    assert.deepEqual(resolveReturnNavigation('club', false), {
      targetScreen: 'club',
      label: 'Voltar para Clubes',
    });
    assert.deepEqual(resolveReturnNavigation('board', false), {
      targetScreen: 'board',
      label: 'Voltar para a Jornada',
    });
    assert.deepEqual(resolveReturnNavigation(null, true), {
      targetScreen: 'club',
      label: 'Voltar ao Clube',
    });
    assert.deepEqual(resolveReturnNavigation(null, false), {
      targetScreen: 'board',
      label: 'Voltar para a Jornada',
    });

    const localSave = createDefaultSaveData('local_reader');
    const localStreak = computeReadingStreak({
      missionHistory: localSave.missionHistory,
      timeZone: 'America/Sao_Paulo',
      nowMs: NOW_MS,
    });

    const baseNoClubProps = {
      authBusy: false,
      showRedirectFallback: false,
      profile: localSave.profile,
      ownSnapshot: {
        pawnId: localSave.profile.pawnId,
        routeVersion: 'expedition_160' as const,
        currentTile: localSave.board.currentTile,
        totalSteps: localSave.board.totalSteps,
        lapsCompleted: localSave.board.lapsCompleted,
      },
      membership: null,
      membershipLoading: false,
      userActiveClubs: [],
      switchingClubBusy: false,
      onSwitchActiveClub: async () => undefined,
      club: null,
      members: [],
      progressByUid: {},
      rankingsByUid: {},
      sharedBooks: [],
      ownSharedBooksCount: 0,
      clubSharedBooksSyncStatus: 'idle' as const,
      clubLoading: false,
      clubStreamError: null,
      clubSyncStatus: 'idle' as const,
      clubRankingSyncStatus: 'idle' as const,
      rankingTodayKey: TODAY_KEY,
      rankingNowMs: NOW_MS,
      pendingInviteToken: null,
      onLocateExplorerOnBoard: () => undefined,
      onClearPendingInvite: () => undefined,
      onSignInGoogle: () => undefined,
      onSignInGoogleRedirect: () => undefined,
      onNavigate: () => undefined,
      onToast: () => undefined,
      planTier: 'free' as const,
      streakSummary: localStreak,
      readingHistory: localSave.missionHistory,
      dailyGoalMinutes: 10,
      streakProtectionEnabled: false,
      streakFreezeCount: 0,
      streakRescuesUsed: 0,
      freeReadingMinutes: 0,
      rouletteMinutes: 0,
      completedBooksCount: 0,
    };

    // 2. Local / signed-out mode — overview shows unified 4-button dock once with no duplicate shortcuts/rhythm stacked below
    const localOverviewHtml = renderToStaticMarkup(
      React.createElement(ClubView, {
        ...baseNoClubProps,
        cloudUser: null,
        sectionRequest: null,
      })
    );
    assert.match(localOverviewHtml, /data-testid="club-section-tablist"/);
    assert.match(localOverviewHtml, /data-testid="club-nav-overview"/);
    assert.match(localOverviewHtml, /data-testid="club-nav-rhythm"/);
    assert.match(localOverviewHtml, /data-testid="club-nav-challenges"/);
    assert.match(localOverviewHtml, /data-testid="club-nav-collections"/);
    assert.doesNotMatch(localOverviewHtml, /data-testid="club-solo-rhythm-panel"/);
    assert.doesNotMatch(localOverviewHtml, /Atalhos de Desafios e Coleção/);

    // 3. Local / signed-out mode — Ritmo & Calendário renders cleanly without requiring a club or showing club-only Pulso
    const localRhythmHtml = renderToStaticMarkup(
      React.createElement(ClubView, {
        ...baseNoClubProps,
        cloudUser: null,
        sectionRequest: { section: 'rhythm', nonce: 1 },
      })
    );
    assert.match(localRhythmHtml, /data-testid="club-solo-rhythm-panel"/);
    assert.match(localRhythmHtml, /data-testid="club-rhythm-back-button"/);
    assert.match(localRhythmHtml, /Voltar para Clubes/);
    assert.match(localRhythmHtml, /Ritmo &amp; Calendário/);
    assert.match(localRhythmHtml, /data-testid="club-section-tablist"/);
    assert.doesNotMatch(localRhythmHtml, /Pulso da Semana/);

    // 4. Signed-in without club — Ritmo & Calendário also renders cleanly with solo rhythm panel and unified dock
    const signedInNoClubRhythmHtml = renderToStaticMarkup(
      React.createElement(ClubView, {
        ...baseNoClubProps,
        cloudUser: {
          uid: UID_BRUNO,
          email: 'bruno@example.com',
          displayName: 'Bruno',
          photoURL: null,
          emailVerified: true,
        },
        membership: {
          uid: UID_BRUNO,
          status: 'none',
          activeClubId: null,
          activeClubIds: [],
          role: null,
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: '2026-11-27T12:00:00Z',
        },
        sectionRequest: { section: 'rhythm', nonce: 2 },
      })
    );
    assert.match(signedInNoClubRhythmHtml, /data-testid="club-solo-rhythm-panel"/);
    assert.match(signedInNoClubRhythmHtml, /data-testid="club-rhythm-back-button"/);
    assert.match(signedInNoClubRhythmHtml, /data-testid="club-section-tablist"/);
    assert.doesNotMatch(signedInNoClubRhythmHtml, /Pulso da Semana/);

    // 5. Active club mode — Ritmo & Calendário integrates Pulso da Semana + ReadingStatisticsSection without duplicating Desafios/Coleções inline
    const activeClub = {
      id: CLUB_ID,
      name: 'Clube da Neblina',
      description: 'Leitores noturnos',
      emblemId: 'owl_crest' as const,
      visibility: 'public' as const,
      founderUid: UID_ANA,
      memberCount: 2,
      memberUids: MEMBERS.slice(0, 2).map((m) => m.uid),
      maxMembers: 6,
      status: 'active' as const,
      revision: 1,
      createdAt: '2026-11-01T10:00:00Z',
      updatedAt: '2026-11-27T12:00:00Z',
    };
    const clubRhythmHtml = renderToStaticMarkup(
      React.createElement(ClubView, {
        ...baseNoClubProps,
        cloudUser: {
          uid: UID_ANA,
          email: 'ana@example.com',
          displayName: 'Ana',
          photoURL: null,
          emailVerified: true,
        },
        membership: {
          uid: UID_ANA,
          status: 'active',
          activeClubId: CLUB_ID,
          activeClubIds: [CLUB_ID],
          role: 'founder',
          pendingClubId: null,
          pendingClubName: null,
          pendingInviteToken: null,
          updatedAt: '2026-11-27T12:00:00Z',
        },
        userActiveClubs: [activeClub],
        club: activeClub,
        members: MEMBERS.slice(0, 2),
        rankingsByUid: {
          [UID_ANA]: makeRanking(UID_ANA, {
            weeklyMinutes: 60,
            currentStreak: 4,
            streakValidUntilMs: NOW_MS + 86_400_000,
          }),
        },
        clubSyncStatus: 'live',
        clubRankingSyncStatus: 'live',
        clubSharedBooksSyncStatus: 'live',
        sectionRequest: { section: 'rhythm', nonce: 3 },
      })
    );
    assert.match(clubRhythmHtml, /Pulso da Semana/);
    assert.match(clubRhythmHtml, /Voltar ao clube/);
    assert.match(clubRhythmHtml, /data-testid="club-section-tablist"/);
    assert.doesNotMatch(clubRhythmHtml, /data-testid="challenges-hub-bingo-only"/);
    assert.doesNotMatch(clubRhythmHtml, /data-testid="trophies-back-button"/);

    // 6. Desafios (Bingo) and Coleções (Troféus) operate purely on local SaveData with contextual return button
    const challengesHtml = renderToStaticMarkup(
      React.createElement(ChallengesHubView, {
        onBack: () => undefined,
        backLabel: 'Voltar para Clubes',
        bingoContent: React.createElement(BingoView, {
          bingo: localSave.bingo,
          books: localSave.books,
          onMarkCell: () => ({
            stepsEarned: 0,
            newLinesCount: 0,
            completedFullCard: false,
          }),
          onNewRound: () => undefined,
        }),
      })
    );
    assert.match(challengesHtml, /data-testid="challenges-back-button"/);
    assert.match(challengesHtml, /Voltar para Clubes/);
    assert.match(challengesHtml, /Bingo/i);

    const trophiesHtml = renderToStaticMarkup(
      React.createElement(TrophiesView, {
        saveData: localSave,
        streakSummary: localStreak,
        unlockedTrophies: localSave.unlockedTrophies,
        personalRewards: localSave.personalRewards,
        onToggleClaimReward: () => undefined,
        onAddStandaloneReward: () => undefined,
        onBack: () => undefined,
        backLabel: 'Voltar ao Clube',
      })
    );
    assert.match(trophiesHtml, /data-testid="trophies-back-button"/);
    assert.match(trophiesHtml, /Voltar ao Clube/);
  });
});
