import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  computeClubWeeklyPulse,
  formatRankingGapHint,
} from '@/src/components/club/clubPulseHelpers';
import {
  buildFriendlyNudgeMessage,
  computeClubWeeklyChallenge,
  computeWeekCountdownLabel,
} from '@/src/components/club/clubChallengeHelpers';
import {
  buildClubRankingRows,
  getIsoWeekKeyFromDateKey,
  getMonthKeyFromDateKey,
} from '@/src/firebase/clubRankingHelpers';
import {
  buildClubWeeklyChallengeOperationId,
  claimClubWeeklyChallengeReward,
  CLUB_WEEKLY_CHALLENGE_BONUS_STEPS,
  createDefaultSaveData,
  hasClaimedClubWeeklyChallengeReward,
  mergeLocalAndCloudSaves,
} from '@/src/engine/gameEngine';
import { sanitizeGameSaveForCloud } from '@/src/firebase/payloadSanitizer';
import type {
  ClubMember,
  ClubMemberRankingSummary,
  ClubSharedBook,
} from '@/src/types/club';

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(relPath), 'utf8');
}

const TODAY_KEY = '2026-11-27';
const NOW_MS = new Date('2026-11-27T15:00:00Z').getTime();
const WEEK_KEY = getIsoWeekKeyFromDateKey(TODAY_KEY);
const MONTH_KEY = getMonthKeyFromDateKey(TODAY_KEY);

const SAMPLE_MEMBERS: ClubMember[] = [
  {
    uid: 'u1',
    clubId: 'club-1',
    nickname: 'Ana',
    pawnId: 'owl',
    role: 'founder',
    status: 'active',
    joinedAt: '2026-10-01T10:00:00Z',
    updatedAt: '2026-10-01T10:00:00Z',
    sharingPreferences: {
      shareBoardPosition: true,
      shareLibrarySummary: false,
      shareChronicleEvents: false,
      shareClubRankings: true,
    },
  },
  {
    uid: 'u2',
    clubId: 'club-1',
    nickname: 'Bruno',
    pawnId: 'fox',
    role: 'member',
    status: 'active',
    joinedAt: '2026-10-02T10:00:00Z',
    updatedAt: '2026-10-02T10:00:00Z',
    sharingPreferences: {
      shareBoardPosition: true,
      shareLibrarySummary: false,
      shareChronicleEvents: false,
      shareClubRankings: true,
    },
  },
  {
    uid: 'u3',
    clubId: 'club-1',
    nickname: 'Clara',
    pawnId: 'cat',
    role: 'member',
    status: 'active',
    joinedAt: '2026-10-03T10:00:00Z',
    updatedAt: '2026-10-03T10:00:00Z',
    sharingPreferences: {
      shareBoardPosition: false,
      shareLibrarySummary: false,
      shareChronicleEvents: false,
      shareClubRankings: false,
    },
  },
];

const SAMPLE_RANKINGS: Record<string, ClubMemberRankingSummary> = {
  u1: {
    uid: 'u1',
    clubId: 'club-1',
    weekKey: WEEK_KEY,
    weeklyMinutes: 95,
    monthKey: MONTH_KEY,
    monthlyMinutes: 240,
    totalHistoricalMinutes: 600,
    hasReliableHistory: true,
    currentStreak: 7,
    longestStreak: 12,
    streakValidUntilMs: NOW_MS + 86_400_000,
    journeyTotalSteps: 48,
    journeyLapsCompleted: 0,
    revision: 1,
    updatedAt: '2026-11-27T14:30:00Z',
  },
  u2: {
    uid: 'u2',
    clubId: 'club-1',
    weekKey: WEEK_KEY,
    weeklyMinutes: 70,
    monthKey: MONTH_KEY,
    monthlyMinutes: 180,
    totalHistoricalMinutes: 420,
    hasReliableHistory: true,
    currentStreak: 3,
    longestStreak: 5,
    streakValidUntilMs: NOW_MS + 86_400_000,
    journeyTotalSteps: 36,
    journeyLapsCompleted: 0,
    revision: 1,
    updatedAt: '2026-11-27T14:00:00Z',
  },
};

const SAMPLE_SHARED_BOOKS: ClubSharedBook[] = [
  {
    id: 'u1__b1',
    clubId: 'club-1',
    ownerUid: 'u1',
    ownerNickname: 'Ana',
    ownerPawnId: 'owl',
    sourceBookId: 'b1',
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    format: 'book',
    status: 'reading',
    currentPage: 150,
    totalPages: 500,
    progressPercent: 30,
    coverUrl: null,
    rating: 5,
    updatedAt: '2026-11-27T13:00:00Z',
  },
  {
    id: 'u2__b2',
    clubId: 'club-1',
    ownerUid: 'u2',
    ownerNickname: 'Bruno',
    ownerPawnId: 'fox',
    sourceBookId: 'b2',
    title: 'O Hobbit',
    author: 'J.R.R. Tolkien',
    genre: 'Fantasia',
    format: 'book',
    status: 'completed',
    currentPage: 310,
    totalPages: 310,
    progressPercent: 100,
    coverUrl: null,
    rating: 5,
    updatedAt: '2026-11-26T18:00:00Z',
  },
];

describe('Club Weekly Pulse & Friendly Gap Helpers', () => {
  it('computes weekly leader, active streaks, shared reading count, and chasing gap accurately', () => {
    const pulse = computeClubWeeklyPulse({
      currentUserUid: 'u2',
      members: SAMPLE_MEMBERS,
      rankingsByUid: SAMPLE_RANKINGS,
      sharedBooks: SAMPLE_SHARED_BOOKS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });

    assert.equal(pulse.weeklyLeader?.uid, 'u1');
    assert.equal(pulse.weeklyLeader?.minutes, 95);
    assert.equal(pulse.weeklyTotalMinutes, 165);
    assert.equal(pulse.activeStreaksCount, 2);
    assert.equal(pulse.totalSharedBooksCount, 2);
    assert.equal(pulse.sharedReadingNowCount, 1);
    assert.equal(pulse.friendlyGap.tone, 'chasing');
    assert.match(pulse.friendlyGap.headline, /25 min/);
    assert.match(pulse.friendlyGap.headline, /Ana/);
  });

  it('computes leading gap when current user leads the week', () => {
    const pulse = computeClubWeeklyPulse({
      currentUserUid: 'u1',
      members: SAMPLE_MEMBERS,
      rankingsByUid: SAMPLE_RANKINGS,
      sharedBooks: SAMPLE_SHARED_BOOKS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });

    assert.equal(pulse.friendlyGap.tone, 'leading');
    assert.match(pulse.friendlyGap.headline, /Você lidera a semana/);
    assert.match(pulse.friendlyGap.detail, /\+25 min à frente de Bruno/);
    assert.equal(pulse.hasActiveRace, true);
    assert.equal(pulse.raceSummary?.headline, '+25 min de vantagem');
    assert.equal(pulse.raceSummary?.detail, 'à frente de Bruno');
  });

  it('hides redundant Disputa race indicator when solo reader leads or when viewer is outside the club, and includes all active members automatically', () => {
    const soloPulse = computeClubWeeklyPulse({
      currentUserUid: 'u1',
      members: SAMPLE_MEMBERS,
      rankingsByUid: { u1: SAMPLE_RANKINGS.u1 },
      sharedBooks: SAMPLE_SHARED_BOOKS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });
    assert.equal(soloPulse.weeklyLeader?.uid, 'u1');
    assert.equal(soloPulse.hasActiveRace, false);
    assert.equal(soloPulse.raceSummary, null);

    // Active member u3 (even with legacy shareClubRankings: false and 0 min) participates automatically
    const pulseForZeroMinMember = computeClubWeeklyPulse({
      currentUserUid: 'u3',
      members: SAMPLE_MEMBERS,
      rankingsByUid: SAMPLE_RANKINGS,
      sharedBooks: SAMPLE_SHARED_BOOKS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });

    assert.equal(pulseForZeroMinMember.participatingInRankingsCount, 3);
    assert.equal(pulseForZeroMinMember.friendlyGap.tone, 'chasing');
    assert.match(pulseForZeroMinMember.friendlyGap.headline, /Bruno/);
    assert.equal(pulseForZeroMinMember.hasActiveRace, true);

    // Non-member viewer sees invite tone and no active race
    const outsiderPulse = computeClubWeeklyPulse({
      currentUserUid: 'u_outsider',
      members: SAMPLE_MEMBERS,
      rankingsByUid: SAMPLE_RANKINGS,
      sharedBooks: SAMPLE_SHARED_BOOKS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });
    assert.equal(outsiderPulse.friendlyGap.tone, 'invite');
    assert.match(outsiderPulse.friendlyGap.detail, /Ana/);
    assert.equal(outsiderPulse.hasActiveRace, false);
    assert.equal(outsiderPulse.raceSummary, null);
  });

  it('formats friendly proximity gap hints between adjacent ranking rows', () => {
    const rows = buildClubRankingRows({
      category: 'reading_time',
      period: 'week',
      currentUserUid: 'u2',
      members: SAMPLE_MEMBERS,
      rankingsByUid: SAMPLE_RANKINGS,
      currentWeekKey: WEEK_KEY,
      currentMonthKey: MONTH_KEY,
      nowMs: NOW_MS,
    });

    assert.equal(formatRankingGapHint(rows, 0, 'reading_time'), '+25 min de vantagem');
    assert.equal(formatRankingGapHint(rows, 1, 'reading_time'), 'a 25 min do 1º');
  });
});

describe('UI Architecture: Light Ler/Estante Canvas & Streaks/Calendar in ClubView', () => {
  it('enforces explicit solid light editorial background on TimerView, LibraryView, and App main, plus scroll-to-top on navigation', () => {
    const appSrc = readSrc('src/App.tsx');
    const timerSrc = readSrc('src/components/TimerView.tsx');
    const librarySrc = readSrc('src/components/LibraryView.tsx');
    const hudSrc = readSrc('src/components/journey/JourneyMobileHud.tsx');
    const journeySrc = readSrc('src/components/JourneyView.tsx');
    const clubSrc = readSrc('src/components/ClubView.tsx');

    assert.match(appSrc, /<main[\s\S]{0,60}className="flex-1 min-w-0 bg-\[#FAF5E8\] text-\[#231B15\]/);
    assert.match(timerSrc, /min-h-full bg-\[#FAF5E8\] text-\[#231B15\]/);
    assert.match(librarySrc, /min-h-full bg-\[#FAF5E8\] text-\[#231B15\]/);

    // Scroll resets to top on every screen / shortcut navigation without mount override in JourneyView
    assert.match(appSrc, /const resetScrollToTop = useCallback/);
    assert.match(appSrc, /window\.scrollTo\(\{ top: 0, left: 0, behavior: 'instant' \}\)/);
    assert.match(appSrc, /document\.scrollingElement\.scrollTop = 0/);
    assert.match(appSrc, /document\.documentElement\.scrollTop = 0/);
    assert.match(appSrc, /mainRef\.current\.scrollTop = 0/);
    assert.match(appSrc, /useLayoutEffect\(/);
    assert.equal(journeySrc.includes('hasAutoScrolledInitialRef'), false);

    // Ofensiva & Cota bottom sheet routes directly to Club -> Ritmo & Calendário (never Profile)
    assert.equal(hudSrc.includes('Calendário no Perfil'), false);
    assert.match(hudSrc, /Ritmo &amp; Calendário no Clube/);
    assert.match(hudSrc, /onOpenClubRhythm/);
    assert.match(appSrc, /const handleOpenClubRhythm = useCallback/);
    assert.match(appSrc, /section: 'rhythm'/);
    assert.match(clubSrc, /sectionRequest\?: ClubSectionRequest \| null/);
  });

  it('relocates ReadingStatisticsSection from ProfileView to ClubView and adds constancy milestones', () => {
    const profileSrc = readSrc('src/components/ProfileView.tsx');
    const clubSrc = readSrc('src/components/ClubView.tsx');
    const rankingSrc = readSrc('src/components/club/ClubRankingSection.tsx');
    const streakSrc = readSrc('src/components/reading/ReadingStreakWidgets.tsx');

    assert.equal(profileSrc.includes('<ReadingStatisticsSection'), false);
    assert.match(clubSrc, /<ReadingStatisticsSection/);
    assert.match(clubSrc, /Pulso da Semana/);
    assert.match(clubSrc, /Ritmo & Calendário/);
    assert.match(clubSrc, /whitespace-nowrap/);
    assert.equal(clubSrc.includes('Quick-jump action chips'), false);
    assert.equal((clubSrc.match(/onClick=\{openEditClubModal\}/g) ?? []).length, 1);
    assert.match(rankingSrc, /Pódio do clube/);
    assert.match(rankingSrc, /formatRankingGapHint/);
    assert.match(rankingSrc, /aria-expanded=\{rankingNoticeExpanded\}/);
    // Obsolete manual toggles/switches for club trail position and rankings are completely removed
    assert.equal(rankingSrc.includes('optInDetailsExpanded'), false);
    assert.equal(rankingSrc.includes('Participar dos rankings do meu clube'), false);
    assert.equal(rankingSrc.includes('role="switch"'), false);
    assert.equal(clubSrc.includes('Mostrar minha posição na trilha'), false);
    assert.equal(clubSrc.includes('role="switch"'), false);
    assert.match(streakSrc, /CONSTANCY_MILESTONES = \[3, 7, 14, 30\]/);
    assert.match(streakSrc, /Marcos de Constância/);
    assert.match(streakSrc, /grid-cols-3 gap-2/);
    assert.match(streakSrc, /aria-expanded=\{streakRulesExpanded\}/);
    // Elevated Club active switcher & non-redundant Pulso da Semana
    assert.match(clubSrc, /weeklyPulse\.hasActiveRace && weeklyPulse\.raceSummary/);
    assert.match(clubSrc, /border-\[#231B15\] bg-\[#145338\] text-\[#FAF5E8\] shadow-\[0_2px_0_#231B15\]/);

    // ClubSharedLibrarySection: collapsible opt-in notice, chunked pagination ("Ver mais livros"), compact cards, scrollbar-free status pills
    const sharedLibrarySrc = readSrc('src/components/club/ClubSharedLibrarySection.tsx');
    assert.match(sharedLibrarySrc, /CLUB_SHARED_BOOKS_PAGE_SIZE = 6/);
    assert.match(sharedLibrarySrc, /Ver mais livros/);
    assert.match(sharedLibrarySrc, /Mostrar menos/);
    assert.match(sharedLibrarySrc, /aria-expanded=\{sharingNoticeExpanded\}/);
    assert.match(sharedLibrarySrc, /Compartilhamento individual e opt-in/);
    assert.match(sharedLibrarySrc, /flex flex-wrap items-center gap-1\.5 no-scrollbar/);
    assert.equal(sharedLibrarySrc.includes('overflow-x-auto pb-0.5'), false);
  });

  it('relocates Clube, Ritmo, Desafios (Bingo 4×4) and Coleções (Troféus e Relíquias) shortcuts to the end of ProfileView while keeping ClubView and JourneyView intact', () => {
    const profileSrc = readSrc('src/components/ProfileView.tsx');
    const clubSrc = readSrc('src/components/ClubView.tsx');
    const journeySrc = readSrc('src/components/JourneyView.tsx');
    const challengeBlockSrc = readSrc('src/components/club/ClubChallengeBlock.tsx');

    // Relocated to the end of ProfileView (after profile-referral-section), keeping ReadingStatisticsSection in ClubView
    assert.equal(profileSrc.includes('Bingo e Épicas'), false);
    assert.equal(profileSrc.includes('<ReadingStatisticsSection'), false);
    assert.match(profileSrc, /data-testid="profile-shortcuts-section"/);
    assert.match(profileSrc, /Bingo Literário 4×4/);
    assert.match(profileSrc, /Troféus e Relíquias/);
    assert.match(profileSrc, /onNavigate\?\.\('club'\)/);
    assert.match(profileSrc, /onNavigate\?\.\('challenges'\)/);
    assert.match(profileSrc, /onNavigate\?\.\('trophies'\)/);
    assert.match(profileSrc, /onOpenClubRhythm/);
    assert.ok(
      profileSrc.indexOf('data-testid="profile-shortcuts-section"') >
        profileSrc.indexOf('data-testid="profile-referral-section"'),
      'Shortcuts section must render at the bottom of ProfileView after the referral section'
    );

    // Removed from ClubView without disturbing ClubChallengeBlock or ReadingStatisticsSection
    assert.equal(clubSrc.includes('data-testid="club-section-tablist"'), false);
    assert.equal(clubSrc.includes('Bingo Literário 4×4'), false);
    assert.equal(clubSrc.includes('Bingo e Épicas'), false);
    assert.equal(clubSrc.includes('Troféus e Relíquias'), false);
    assert.match(clubSrc, /<ClubChallengeBlock/);

    // Preserved intact in JourneyView
    assert.match(journeySrc, /Bingo 4×4/);
    assert.equal(journeySrc.includes('Bingo e Épicas'), false);
    assert.match(journeySrc, /Troféus e Relíquias/);

    // ClubChallengeBlock features: lean progressbar, visual chest milestone, +2 steps bonus for contributors, countdown & contribution summary (no duplicate member list or WhatsApp/copy box)
    assert.match(challengeBlockSrc, /role="progressbar"/);
    assert.match(challengeBlockSrc, /ClubMilestoneChestIcon/);
    assert.match(challengeBlockSrc, /integrantes somando na semana/);
    assert.match(challengeBlockSrc, /passos para quem contribuir/);
    assert.match(challengeBlockSrc, /passos creditados na trilha!/);
    assert.equal(challengeBlockSrc.includes('sem passos extras'), false);
    assert.equal(challengeBlockSrc.includes('Ver integrantes e dar toque'), false);
    assert.equal(challengeBlockSrc.includes('firestore'), false);
    assert.equal(challengeBlockSrc.includes('wa.me'), false);
    assert.equal(challengeBlockSrc.includes('WhatsApp'), false);
    assert.equal(challengeBlockSrc.includes('Copiar recado'), false);

    // Consolidated member profile actions live inside ClubMemberShelfModal (opened by clicking any mascot in the horizontal podium/ranking)
    const shelfModalSrc = readSrc('src/components/club/ClubMemberShelfModal.tsx');
    assert.equal(clubSrc.includes('Participantes do Clube'), false);
    assert.equal(clubSrc.includes('Exploradores na Jornada'), false);
    assert.equal(clubSrc.includes('Integrantes do Clube'), false);
    assert.equal(clubSrc.includes('ClubSharedLibrarySection'), false);
    assert.match(shelfModalSrc, /<span>Dar toque<\/span>/);
    assert.match(shelfModalSrc, /<span>Toque enviado<\/span>/);
    assert.match(shelfModalSrc, /<span>Ver na trilha<\/span>/);
    assert.match(shelfModalSrc, /<span>Remover<\/span>/);
    assert.match(shelfModalSrc, /Remover \$\{member\.nickname\} do clube/);
    // Obsolete manual board-position toggle and private-ranking banner removed from member modal and challenge block
    assert.equal(shelfModalSrc.includes('role="switch"'), false);
    assert.equal(shelfModalSrc.includes('Ranking privado'), false);
    assert.equal(challengeBlockSrc.includes('Participar agora'), false);
    assert.equal(challengeBlockSrc.includes('onToggleShareClubRankings'), false);

    // Compact in-app incoming nudge banner wired in both ClubView and App with shortcut to Ler
    const appSrc = readSrc('src/App.tsx');
    const nudgeBannerSrc = readSrc('src/components/club/ClubNudgeBanner.tsx');
    assert.match(clubSrc, /<ClubNudgeBanner/);
    assert.match(appSrc, /<ClubNudgeBanner/);
    assert.match(nudgeBannerSrc, /Ler/);
    assert.match(nudgeBannerSrc, /Dispensar toque do clube/);

    // Minimalist ClubView & relocated 2x2/4-col shortcuts dock in ProfileView (no clipped horizontal strip), pinned + Novo action, collapsible privacy footer
    assert.match(profileSrc, /grid grid-cols-2 sm:grid-cols-4 gap-2/);
    assert.match(clubSrc, /Criar ou entrar em novo clube/);
    assert.match(clubSrc, /aria-expanded=\{clubSwitcherExpanded\}/);
    assert.match(clubSrc, /aria-expanded=\{privacyNoticeExpanded\}/);
  });

  it('removes duplicate top horizontal action bar and mobile scrollbar from ClubView no-club state', () => {
    const clubSrc = readSrc('src/components/ClubView.tsx');

    // No horizontal overflow scrollbar anywhere in ClubView (eliminates gray mobile scrollbar)
    assert.equal(clubSrc.includes('overflow-x-auto'), false);
    assert.equal(clubSrc.includes('Non-Truncating Mode Switcher'), false);

    // Slice the no-club overview section and confirm single set of action buttons + contextual subview back button
    const noClubStart = clubSrc.indexOf('Clubes de Aventura');
    assert.ok(noClubStart > 0);
    const noClubBlock = clubSrc.slice(noClubStart);

    assert.match(noClubBlock, /data-testid="club-no-club-overview"/);
    assert.match(noClubBlock, /data-testid="club-entry-subview-header"/);
    assert.match(noClubBlock, /data-testid="club-entry-back-button"/);
    assert.equal((noClubBlock.match(/<span>Criar Clube<\/span>/g) ?? []).length, 1);
    assert.equal((noClubBlock.match(/<span>Explorar abertos<\/span>/g) ?? []).length, 1);
    assert.equal((noClubBlock.match(/<span>Com convite<\/span>/g) ?? []).length, 1);
  });
});

describe('Club Weekly Collective & Duo Challenge Helpers', () => {
  it('computes collective weekly goal, progress, and includes all active members automatically', () => {
    const summary = computeClubWeeklyChallenge({
      currentUserUid: 'u2',
      members: SAMPLE_MEMBERS,
      rankingsByUid: SAMPLE_RANKINGS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });

    // 3 active members -> collective mode, 3 * 60 = 180 min goal
    assert.equal(summary.mode, 'collective');
    assert.equal(summary.targetMinutes, 180);
    // Ana (95) + Bruno (70) + Clara (0) = 165 min
    assert.equal(summary.totalMinutes, 165);
    assert.equal(summary.remainingMinutes, 15);
    assert.equal(summary.progressPercent, 92);
    assert.equal(summary.isCompleted, false);
    assert.equal(summary.participatingCount, 3);

    const clara = summary.contributors.find((c) => c.uid === 'u3');
    assert.ok(clara);
    assert.equal(clara.optedIn, true);
    assert.equal(clara.weeklyMinutes, 0);
  });

  it('switches cleanly to duo mode for 2 active members and marks completed when target is met', () => {
    const duoMembers = SAMPLE_MEMBERS.slice(0, 2);
    const summary = computeClubWeeklyChallenge({
      currentUserUid: 'u1',
      members: duoMembers,
      rankingsByUid: SAMPLE_RANKINGS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });

    // 2 active members -> duo mode, 2 * 60 = 120 min goal; 95 + 70 = 165 min >= 120
    assert.equal(summary.mode, 'duo');
    assert.equal(summary.title, 'Desafio em Dupla da Semana');
    assert.equal(summary.targetMinutes, 120);
    assert.equal(summary.isCompleted, true);
    assert.equal(summary.progressPercent, 100);
    assert.equal(summary.remainingMinutes, 0);
  });

  it('formats deterministic ISO week countdown and friendly nudge messages', () => {
    const countdown = computeWeekCountdownLabel(TODAY_KEY, NOW_MS);
    assert.match(countdown, /Faltam 2d/);

    const pendingNudge = buildFriendlyNudgeMessage({
      senderName: 'Ana',
      targetNickname: 'Bruno',
      clubName: 'Clube da Coruja',
      remainingMinutes: 15,
      isCompleted: false,
    });
    assert.match(pendingNudge, /Bruno/);
    assert.match(pendingNudge, /15 min/);

    const completedNudge = buildFriendlyNudgeMessage({
      senderName: 'Ana',
      targetNickname: 'Bruno',
      clubName: 'Clube da Coruja',
      remainingMinutes: 0,
      isCompleted: true,
    });
    assert.match(completedNudge, /baú da semana/);
  });

  it('tracks contributor eligibility fields on ClubWeeklyChallengeSummary accurately', () => {
    const duoMembers = SAMPLE_MEMBERS.slice(0, 2);
    const completedForContributor = computeClubWeeklyChallenge({
      currentUserUid: 'u1',
      members: duoMembers,
      rankingsByUid: SAMPLE_RANKINGS,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });
    assert.equal(completedForContributor.bonusSteps, CLUB_WEEKLY_CHALLENGE_BONUS_STEPS);
    assert.equal(completedForContributor.bonusSteps, 2);
    assert.equal(completedForContributor.currentUserWeeklyMinutes, 95);
    assert.equal(completedForContributor.currentUserContributed, true);
    assert.equal(completedForContributor.eligibleContributorsCount, 2);

    // Opted-out or zero-minute member in completed challenge is NOT eligible
    const completedRankingsWithZeroMember: Record<string, ClubMemberRankingSummary> = {
      ...SAMPLE_RANKINGS,
      u1: { ...SAMPLE_RANKINGS.u1, weeklyMinutes: 120 },
      u2: { ...SAMPLE_RANKINGS.u2, weeklyMinutes: 70 },
    };
    const forOptedOut = computeClubWeeklyChallenge({
      currentUserUid: 'u3',
      members: SAMPLE_MEMBERS,
      rankingsByUid: completedRankingsWithZeroMember,
      todayKey: TODAY_KEY,
      nowMs: NOW_MS,
    });
    assert.equal(forOptedOut.isCompleted, true);
    assert.equal(forOptedOut.currentUserWeeklyMinutes, 0);
    assert.equal(forOptedOut.currentUserContributed, false);
    assert.equal(forOptedOut.eligibleContributorsCount, 2);
  });

  it('grants +2 extra trail steps to contributors once per (clubId, weekKey) and preserves GameSaveData v6 schema', () => {
    const base = createDefaultSaveData('u1');
    const initialSteps = base.board.totalSteps;
    const initialTile = base.board.currentTile;

    const claim = claimClubWeeklyChallengeReward(base, {
      clubId: 'club-1',
      clubName: 'Clube da Coruja',
      weekKey: WEEK_KEY,
      isChallengeCompleted: true,
      playerContributedMinutes: 45,
    });

    assert.equal(claim.granted, true);
    assert.equal(claim.alreadyClaimed, false);
    assert.equal(claim.stepsAwarded, 2);
    assert.equal(claim.operationId, buildClubWeeklyChallengeOperationId('club-1', WEEK_KEY));
    assert.equal(claim.nextState.board.totalSteps >= initialSteps + 2, true);
    assert.equal(claim.nextState.board.currentTile >= initialTile + 2, true);
    assert.equal(hasClaimedClubWeeklyChallengeReward(claim.nextState, 'club-1', WEEK_KEY), true);
    assert.equal(
      claim.nextState.processedOperationIds.includes(claim.operationId),
      true
    );
    const ledgerEntry = claim.nextState.rewardLedger.find(
      (entry) => entry.operationId === claim.operationId
    );
    assert.ok(ledgerEntry);
    assert.equal(ledgerEntry.source, 'club_challenge');
    assert.equal(ledgerEntry.stepsAwarded, 2);

    // Exact 19-key GameSaveData v6 schema preserved
    assert.equal(claim.nextState.version, 6);
    assert.equal(Object.keys(claim.nextState).length, 19);

    // Idempotent on immediate re-claim (reload / re-render)
    const duplicate = claimClubWeeklyChallengeReward(claim.nextState, {
      clubId: 'club-1',
      clubName: 'Clube da Coruja',
      weekKey: WEEK_KEY,
      isChallengeCompleted: true,
      playerContributedMinutes: 45,
    });
    assert.equal(duplicate.granted, false);
    assert.equal(duplicate.alreadyClaimed, true);
    assert.equal(duplicate.stepsAwarded, 0);
    assert.equal(duplicate.nextState.board.totalSteps, claim.nextState.board.totalSteps);
  });

  it('does NOT grant steps to non-contributors (0 min) or when the weekly challenge is incomplete', () => {
    const base = createDefaultSaveData('u1');

    const zeroContributor = claimClubWeeklyChallengeReward(base, {
      clubId: 'club-1',
      weekKey: WEEK_KEY,
      isChallengeCompleted: true,
      playerContributedMinutes: 0,
    });
    assert.equal(zeroContributor.granted, false);
    assert.equal(zeroContributor.alreadyClaimed, false);
    assert.equal(zeroContributor.stepsAwarded, 0);
    assert.equal(zeroContributor.nextState.board.totalSteps, base.board.totalSteps);
    assert.equal(hasClaimedClubWeeklyChallengeReward(zeroContributor.nextState, 'club-1', WEEK_KEY), false);

    const incompleteGoal = claimClubWeeklyChallengeReward(base, {
      clubId: 'club-1',
      weekKey: WEEK_KEY,
      isChallengeCompleted: false,
      playerContributedMinutes: 80,
    });
    assert.equal(incompleteGoal.granted, false);
    assert.equal(incompleteGoal.stepsAwarded, 0);
    assert.equal(incompleteGoal.nextState.board.totalSteps, base.board.totalSteps);
  });

  it('respects board tile bounds (1..160), lap rollover, and idempotency across cloud sanitize & multi-device merge', () => {
    const nearEnd = createDefaultSaveData('u1');
    nearEnd.board.currentTile = 159;
    nearEnd.board.expeditionSteps = 158;
    nearEnd.board.totalSteps = 158;
    nearEnd.board.lapsCompleted = 0;

    const rolled = claimClubWeeklyChallengeReward(nearEnd, {
      clubId: 'club-1',
      weekKey: WEEK_KEY,
      isChallengeCompleted: true,
      playerContributedMinutes: 30,
    });

    assert.equal(rolled.granted, true);
    assert.equal(rolled.nextState.board.lapsCompleted, 1);
    assert.equal(
      rolled.nextState.board.currentTile >= 1 && rolled.nextState.board.currentTile <= 160,
      true
    );
    const rolledExpeditionSteps = rolled.nextState.board.expeditionSteps ?? 0;
    assert.equal(rolledExpeditionSteps >= 0 && rolledExpeditionSteps <= 160, true);

    // Survives cloud payload sanitization + multi-device merge without duplicate +2 steps
    const sanitized = sanitizeGameSaveForCloud(rolled.nextState, 'u1');
    assert.equal(Object.keys(sanitized).length, 19);
    assert.equal(hasClaimedClubWeeklyChallengeReward(sanitized, 'club-1', WEEK_KEY), true);

    const deviceB = claimClubWeeklyChallengeReward(nearEnd, {
      clubId: 'club-1',
      weekKey: WEEK_KEY,
      isChallengeCompleted: true,
      playerContributedMinutes: 30,
    }).nextState;

    const merged = mergeLocalAndCloudSaves(sanitized, deviceB, 'u1');
    assert.equal(Object.keys(merged).length, 19);
    assert.equal(merged.board.totalSteps, rolled.nextState.board.totalSteps);
    assert.equal(
      merged.rewardLedger.filter(
        (entry) => entry.operationId === buildClubWeeklyChallengeOperationId('club-1', WEEK_KEY)
      ).length,
      1
    );
    assert.equal(hasClaimedClubWeeklyChallengeReward(merged, 'club-1', WEEK_KEY), true);

    // Still eligible for a different weekKey
    const nextWeek = claimClubWeeklyChallengeReward(merged, {
      clubId: 'club-1',
      weekKey: '2026-W49',
      isChallengeCompleted: true,
      playerContributedMinutes: 25,
    });
    assert.equal(nextWeek.granted, true);
    assert.equal(nextWeek.stepsAwarded, 2);
  });
});


