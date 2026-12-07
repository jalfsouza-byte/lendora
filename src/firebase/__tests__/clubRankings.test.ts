import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  addBook,
  completeActiveMissionWithReceipt,
  completeOnboarding,
  createDefaultSaveData,
  pauseActiveMission,
  startOrResumeMission,
  startFreeReadingSession,
} from '@/src/engine/gameEngine';
import {
  formatDateKeyInTimeZone,
  type ArchivedReadingSession,
} from '@/src/engine/readingStreak';
import {
  buildClubRankingRows,
  buildSharedRankingSnapshotFromSave,
  clearPendingClubRankingSync,
  formatMonthLabelPtBr,
  formatReadingDurationPtBr,
  formatWeekRangePtBr,
  getEffectiveCurrentStreak,
  getEffectivePeriodMinutes,
  getEndOfDateKeyUtcMs,
  getIsoWeekBoundsFromDateKey,
  getIsoWeekKeyFromDateKey,
  getMonthKeyFromDateKey,
  getSharedRankingFingerprint,
  hasSharedRankingChanged,
  isValidMonthKey,
  isValidWeekKey,
  loadPendingClubRankingSync,
  parseClubRankingDoc,
  savePendingClubRankingSync,
  shouldAcceptIncomingRanking,
} from '@/src/firebase/clubRankingHelpers';
import {
  DEFAULT_CLUB_SHARING_PREFERENCES,
  type ClubMember,
  type ClubMemberRankingSummary,
  type SharedRankingSnapshot,
} from '@/src/types/club';
import type { ActiveMission, GameSaveData } from '@/src/types/game';

const TZ_SP = 'America/Sao_Paulo';
const TZ_TOKYO = 'Asia/Tokyo';

function makeUtcMs(iso: string): number {
  return Date.parse(iso);
}

function makeHistoryEntry(opts: {
  id: string;
  completedAt: string;
  effectiveMs: number;
  mode?: 'free_reading' | 'roulette';
  isDemoMode?: boolean;
  status?: ActiveMission['status'];
}): ActiveMission {
  const effectiveMinutes = Math.floor(opts.effectiveMs / 60_000);
  const completedMs = Date.parse(opts.completedAt);
  const startedAt = new Date(completedMs - opts.effectiveMs).toISOString();
  const mode = opts.mode ?? 'free_reading';
  return {
    id: opts.id,
    mode,
    title: mode === 'roulette' ? 'Missão da Roleta' : 'Leitura Livre',
    prompt: 'Leia com foco.',
    category: mode === 'roulette' ? 'focus_challenge' : 'free_reading',
    durationMinutes: effectiveMinutes,
    isDemoMode: opts.isDemoMode ?? false,
    rewardSteps: 2,
    status: opts.status ?? 'completed',
    accumulatedElapsedMs: opts.effectiveMs,
    lastResumedAtMs: null,
    createdAt: startedAt,
    completedAt: opts.completedAt,
    isRewardedDaily: true,
    sessionIntegrity: {
      startedAtMs: completedMs - opts.effectiveMs,
      lastCheckpointAtMs: completedMs,
      endedAtMs: completedMs,
      effectiveElapsedMs: opts.effectiveMs,
      pauseCount: 0,
      segments:
        opts.effectiveMs > 0
          ? [
              {
                startedAtMs: completedMs - opts.effectiveMs,
                endedAtMs: completedMs,
                durationMs: opts.effectiveMs,
              },
            ]
          : [],
      clientClockDriftSuspected: false,
      clockDriftEvents: 0,
      validationSource: 'client_local',
    },
  };
}

function makeMember(
  uid: string,
  nickname: string,
  opts?: {
    pawnId?: ClubMember['pawnId'];
    role?: ClubMember['role'];
    shareBoardPosition?: boolean;
    shareClubRankings?: boolean;
  }
): ClubMember {
  return {
    uid,
    clubId: 'clb_abcdef123456',
    nickname,
    pawnId: opts?.pawnId ?? 'owl',
    role: opts?.role ?? 'member',
    status: 'active',
    sharingPreferences: {
      ...DEFAULT_CLUB_SHARING_PREFERENCES,
      shareBoardPosition: opts?.shareBoardPosition ?? false,
      shareClubRankings: opts?.shareClubRankings ?? false,
    },
    joinedAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-11-20T12:00:00.000Z',
  };
}

function toSummary(
  uid: string,
  snapshot: SharedRankingSnapshot,
  revision = 1,
  updatedAt = '2026-11-25T15:00:00.000Z'
): ClubMemberRankingSummary {
  return {
    ...snapshot,
    uid,
    clubId: 'clb_abcdef123456',
    revision,
    updatedAt,
  };
}

function makeSaveWithSessions(
  uid: string,
  sessions: ActiveMission[],
  boardOverrides?: Partial<GameSaveData['board']>
): GameSaveData {
  const base = completeOnboarding(createDefaultSaveData(uid), {
    name: `Leitor ${uid}`,
    readerTitle: 'Explorador',
    pawnId: 'owl',
  });
  return {
    ...base,
    missionHistory: sessions,
    board: {
      ...base.board,
      ...(boardOverrides ?? {}),
    },
  };
}

// ============================================================================
// 1. Date / Week / Month & Formatting Helpers
// ============================================================================

test('ISO week keys, month keys, week bounds, and PT-BR formatters work deterministically', () => {
  assert.equal(isValidWeekKey('2026-W48'), true);
  assert.equal(isValidWeekKey('2026-W01'), true);
  assert.equal(isValidWeekKey('2026-W53'), true);
  assert.equal(isValidWeekKey('2026-W00'), false);
  assert.equal(isValidWeekKey('2026-W54'), false);
  assert.equal(isValidWeekKey('2026-48'), false);

  assert.equal(isValidMonthKey('2026-11'), true);
  assert.equal(isValidMonthKey('2026-01'), true);
  assert.equal(isValidMonthKey('2026-12'), true);
  assert.equal(isValidMonthKey('2026-00'), false);
  assert.equal(isValidMonthKey('2026-13'), false);

  // 2026-11-25 is Wednesday of ISO week 2026-W48 (Mon 2026-11-23 .. Sun 2026-11-29)
  assert.equal(getIsoWeekKeyFromDateKey('2026-11-25'), '2026-W48');
  assert.equal(getMonthKeyFromDateKey('2026-11-25'), '2026-11');
  assert.deepEqual(getIsoWeekBoundsFromDateKey('2026-11-25'), {
    startKey: '2026-11-23',
    endKey: '2026-11-29',
  });
  assert.equal(formatWeekRangePtBr('2026-11-25'), '23 a 29 nov');
  // Cross-month week: 2026-12-01 (Tuesday) belongs to Mon 30 nov .. Sun 6 dez
  assert.equal(formatWeekRangePtBr('2026-12-01'), '30 nov a 6 dez');
  assert.equal(formatMonthLabelPtBr('2026-11'), 'Novembro de 2026');

  assert.equal(formatReadingDurationPtBr(0), '0 min');
  assert.equal(formatReadingDurationPtBr(45), '45 min');
  assert.equal(formatReadingDurationPtBr(60), '1h');
  assert.equal(formatReadingDurationPtBr(135), '2h 15min');
});

// ============================================================================
// 2. Two Players With Different Reading Times (Free + Roulette, Exclusions)
// ============================================================================

test('Ranking 1 sums Free Reading + Roulette, excludes Demo/paused/unconfirmed/future sessions, and ranks players accurately', () => {
  // Wednesday 2026-11-25 18:00 UTC (15:00 BRT)
  const nowMs = makeUtcMs('2026-11-25T18:00:00.000Z');
  const todayKey = formatDateKeyInTimeZone(nowMs, TZ_SP);
  const currentWeekKey = getIsoWeekKeyFromDateKey(todayKey);
  const currentMonthKey = getMonthKeyFromDateKey(todayKey);

  // Alice: 25m Free Reading (with 40m real pause excluded!) + 20m Roulette today
  // + 90m Demo (IGNORED) + 120m future timestamp (IGNORED) + abandoned session (IGNORED) + 0m unconfirmed (IGNORED)
  let saveAlice = completeOnboarding(createDefaultSaveData('alice'), {
    name: 'Alice',
    readerTitle: 'Guardiã',
    pawnId: 'fox',
  });
  saveAlice = addBook(saveAlice, {
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    genre: 'Clássicos',
    totalPages: 256,
    status: 'reading',
    personalReward: 'Café especial',
    rating: 5,
  });

  // Start Free Reading at 13:00 UTC, read 15m, pause 40m, resume at 13:55 UTC, read 10m, complete at 14:05 UTC -> 25m effective
  const tStart = makeUtcMs('2026-11-25T13:00:00.000Z');
  const startedFree = startFreeReadingSession(saveAlice, { nowMs: tStart });
  const pausedFree = pauseActiveMission(startedFree.nextState, tStart + 15 * 60_000);
  const resumedFree = startOrResumeMission(pausedFree, undefined, tStart + 55 * 60_000);
  const completedFree = completeActiveMissionWithReceipt(resumedFree, {
    nowMs: tStart + 65 * 60_000,
    timeZone: TZ_SP,
  });

  saveAlice = {
    ...completedFree.nextState,
    missionHistory: [
      ...completedFree.nextState.missionHistory,
      makeHistoryEntry({
        id: 'roulette-alice-1',
        mode: 'roulette',
        completedAt: '2026-11-25T16:00:00.000Z',
        effectiveMs: 20 * 60_000,
      }),
      makeHistoryEntry({
        id: 'demo-alice-ignored',
        mode: 'free_reading',
        completedAt: '2026-11-25T16:30:00.000Z',
        effectiveMs: 90 * 60_000,
        isDemoMode: true,
      }),
      makeHistoryEntry({
        id: 'abandoned-alice-ignored',
        mode: 'free_reading',
        completedAt: '2026-11-25T16:35:00.000Z',
        effectiveMs: 45 * 60_000,
        status: 'abandoned',
      }),
      makeHistoryEntry({
        id: 'future-alice-ignored',
        mode: 'free_reading',
        completedAt: '2026-11-26T18:00:00.000Z',
        effectiveMs: 120 * 60_000,
      }),
      makeHistoryEntry({
        id: 'zero-unconfirmed-ignored',
        mode: 'free_reading',
        completedAt: '2026-11-25T16:45:00.000Z',
        effectiveMs: 0,
      }),
    ],
  };

  // Bruno: 75m effective reading this week (45m Mon + 30m Wed)
  const saveBruno = makeSaveWithSessions('bruno', [
    makeHistoryEntry({
      id: 'bruno-1',
      mode: 'free_reading',
      completedAt: '2026-11-23T15:00:00.000Z',
      effectiveMs: 45 * 60_000,
    }),
    makeHistoryEntry({
      id: 'bruno-2',
      mode: 'roulette',
      completedAt: '2026-11-25T14:00:00.000Z',
      effectiveMs: 30 * 60_000,
    }),
  ]);

  const snapAlice = buildSharedRankingSnapshotFromSave({
    saveData: saveAlice,
    timeZone: TZ_SP,
    nowMs,
  });
  const snapBruno = buildSharedRankingSnapshotFromSave({
    saveData: saveBruno,
    timeZone: TZ_SP,
    nowMs,
  });

  // Alice: strictly 25m (not 65m!) + 20m = 45m; demo/future/zero ignored
  assert.equal(snapAlice.weeklyMinutes, 45);
  assert.equal(snapAlice.monthlyMinutes, 45);
  assert.equal(snapAlice.totalHistoricalMinutes, 45);
  assert.equal(snapAlice.hasReliableHistory, true);

  // Bruno: 45m + 30m = 75m
  assert.equal(snapBruno.weeklyMinutes, 75);
  assert.equal(snapBruno.monthlyMinutes, 75);
  assert.equal(snapBruno.totalHistoricalMinutes, 75);

  // Ensure private fields (book titles, currentTile, personalReward) are NOT present in snapshot
  const snapKeys = Object.keys(snapAlice);
  assert.equal(snapKeys.includes('currentTile'), false);
  assert.equal(snapKeys.includes('books'), false);
  assert.equal(snapKeys.includes('missionHistory'), false);

  const members = [
    makeMember('alice', 'Alice', { pawnId: 'fox', shareClubRankings: true }),
    makeMember('bruno', 'Bruno', { pawnId: 'cat', shareClubRankings: true }),
  ];
  const rows = buildClubRankingRows({
    category: 'reading_time',
    period: 'week',
    currentUserUid: 'alice',
    members,
    rankingsByUid: {
      alice: toSummary('alice', snapAlice),
      bruno: toSummary('bruno', snapBruno),
    },
    currentWeekKey,
    currentMonthKey,
    nowMs,
  });

  assert.equal(rows.length, 2);
  assert.equal(rows[0].uid, 'bruno');
  assert.equal(rows[0].rank, 1);
  assert.equal(rows[0].isTied, false);
  assert.equal(rows[0].formattedPrimaryValue, '1h 15min');

  assert.equal(rows[1].uid, 'alice');
  assert.equal(rows[1].rank, 2);
  assert.equal(rows[1].isCurrentUser, true);
  assert.equal(rows[1].formattedPrimaryValue, '45 min');
});

// ============================================================================
// 3. Ties Across All 3 Rankings (Standard Competition Ranking 1, 1, 3)
// ============================================================================

test('Standard competition ranking handles ties cleanly (1, 1, 3) with isTied across all 3 rankings', () => {
  const nowMs = makeUtcMs('2026-11-25T18:00:00.000Z');
  const currentWeekKey = '2026-W48';
  const currentMonthKey = '2026-11';
  const validUntil = nowMs + 86_400_000;

  const members = [
    makeMember('u1', 'Clara', { shareClubRankings: true }),
    makeMember('u2', 'Arthur', { shareClubRankings: true }),
    makeMember('u3', 'Diego', { shareClubRankings: true }),
  ];

  const rankingsByUid: Record<string, ClubMemberRankingSummary> = {
    u1: toSummary('u1', {
      weekKey: currentWeekKey,
      weeklyMinutes: 60,
      monthKey: currentMonthKey,
      monthlyMinutes: 60,
      totalHistoricalMinutes: 120,
      hasReliableHistory: true,
      currentStreak: 5,
      longestStreak: 7,
      streakValidUntilMs: validUntil,
      journeyTotalSteps: 100,
      journeyLapsCompleted: 0,
    }),
    u2: toSummary('u2', {
      weekKey: currentWeekKey,
      weeklyMinutes: 60,
      monthKey: currentMonthKey,
      monthlyMinutes: 60,
      totalHistoricalMinutes: 180,
      hasReliableHistory: true,
      currentStreak: 5,
      longestStreak: 12,
      streakValidUntilMs: validUntil,
      journeyTotalSteps: 100,
      journeyLapsCompleted: 0,
    }),
    u3: toSummary('u3', {
      weekKey: currentWeekKey,
      weeklyMinutes: 30,
      monthKey: currentMonthKey,
      monthlyMinutes: 30,
      totalHistoricalMinutes: 30,
      hasReliableHistory: true,
      currentStreak: 2,
      longestStreak: 2,
      streakValidUntilMs: validUntil,
      journeyTotalSteps: 40,
      journeyLapsCompleted: 0,
    }),
  };

  for (const category of ['reading_time', 'streaks', 'journey'] as const) {
    const rows = buildClubRankingRows({
      category,
      period: 'week',
      currentUserUid: 'u1',
      members,
      rankingsByUid,
      currentWeekKey,
      currentMonthKey,
      nowMs,
    });
    assert.equal(rows[0].rank, 1);
    assert.equal(rows[0].isTied, true);
    assert.equal(rows[1].rank, 1);
    assert.equal(rows[1].isTied, true);
    assert.equal(rows[2].rank, 3);
    assert.equal(rows[2].isTied, false);
    assert.equal(rows[2].uid, 'u3');
  }
});

// ============================================================================
// 4. Zero Registered Sessions
// ============================================================================

test('Player with zero registered sessions produces hasReliableHistory=false and safe zero labels', () => {
  const nowMs = makeUtcMs('2026-11-25T18:00:00.000Z');
  const saveEmpty = makeSaveWithSessions('zero_user', []);
  const snap = buildSharedRankingSnapshotFromSave({
    saveData: saveEmpty,
    timeZone: TZ_SP,
    nowMs,
  });

  assert.equal(snap.hasReliableHistory, false);
  assert.equal(snap.weeklyMinutes, 0);
  assert.equal(snap.monthlyMinutes, 0);
  assert.equal(snap.totalHistoricalMinutes, 0);
  assert.equal(snap.currentStreak, 0);
  assert.equal(snap.longestStreak, 0);
  assert.equal(snap.streakValidUntilMs, 0);
  assert.equal(snap.journeyTotalSteps, 0);
  assert.equal(snap.journeyLapsCompleted, 0);

  const members = [makeMember('zero_user', 'Novato', { shareClubRankings: true })];
  const rows = buildClubRankingRows({
    category: 'reading_time',
    period: 'all_time',
    currentUserUid: 'zero_user',
    members,
    rankingsByUid: { zero_user: toSummary('zero_user', snap) },
    currentWeekKey: snap.weekKey,
    currentMonthKey: snap.monthKey,
    nowMs,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].primaryValue, 0);
  assert.equal(rows[0].formattedPrimaryValue, '0 min');
  assert.equal(rows[0].secondaryLabel, 'Sem sessões válidas registradas');
});

// ============================================================================
// 5. Week & Month Rollover + Month-Boundary Week (weeklyMinutes > monthlyMinutes)
// ============================================================================

test('Different week and month roll over automatically to 0 without Cloud Functions while preserving historical totals', () => {
  // Published in week 2026-W47 (Nov 20, 2026)
  const publishedMs = makeUtcMs('2026-11-20T18:00:00.000Z');
  const save = makeSaveWithSessions('reader_a', [
    makeHistoryEntry({
      id: 'oct-1',
      completedAt: '2026-10-15T15:00:00.000Z',
      effectiveMs: 50 * 60_000,
    }),
    makeHistoryEntry({
      id: 'nov-w47-1',
      completedAt: '2026-11-20T15:00:00.000Z',
      effectiveMs: 40 * 60_000,
    }),
  ]);
  const snap = buildSharedRankingSnapshotFromSave({
    saveData: save,
    timeZone: TZ_SP,
    nowMs: publishedMs,
  });

  assert.equal(snap.weekKey, '2026-W47');
  assert.equal(snap.weeklyMinutes, 40);
  assert.equal(snap.monthKey, '2026-11');
  assert.equal(snap.monthlyMinutes, 40);
  assert.equal(snap.totalHistoricalMinutes, 90);

  // Viewed in next week (2026-W48), same month (2026-11): week resets to 0, month stays 40
  assert.equal(getEffectivePeriodMinutes(snap, 'week', '2026-W48', '2026-11'), 0);
  assert.equal(getEffectivePeriodMinutes(snap, 'month', '2026-W48', '2026-11'), 40);
  assert.equal(getEffectivePeriodMinutes(snap, 'all_time', '2026-W48', '2026-11'), 90);

  // Viewed in next month (2026-12, week 2026-W49): both week & month reset to 0, historical stays 90
  assert.equal(getEffectivePeriodMinutes(snap, 'week', '2026-W49', '2026-12'), 0);
  assert.equal(getEffectivePeriodMinutes(snap, 'month', '2026-W49', '2026-12'), 0);
  assert.equal(getEffectivePeriodMinutes(snap, 'all_time', '2026-W49', '2026-12'), 90);
});

test('Month-boundary ISO week legitimately allows weeklyMinutes > monthlyMinutes without truncation', () => {
  // Tuesday 2026-12-01 18:00 UTC (ISO week 2026-W49 includes Mon 2026-11-30 + Tue 2026-12-01)
  const nowMs = makeUtcMs('2026-12-01T18:00:00.000Z');
  const save = makeSaveWithSessions('boundary_reader', [
    makeHistoryEntry({
      id: 'nov-30',
      completedAt: '2026-11-30T15:00:00.000Z',
      effectiveMs: 60 * 60_000, // in 2026-W49 and 2026-11
    }),
    makeHistoryEntry({
      id: 'dec-01',
      completedAt: '2026-12-01T15:00:00.000Z',
      effectiveMs: 20 * 60_000, // in 2026-W49 and 2026-12
    }),
  ]);
  const snap = buildSharedRankingSnapshotFromSave({
    saveData: save,
    timeZone: TZ_SP,
    nowMs,
  });

  assert.equal(snap.weekKey, '2026-W49');
  assert.equal(snap.monthKey, '2026-12');
  assert.equal(snap.weeklyMinutes, 80);
  assert.equal(snap.monthlyMinutes, 20);
  assert.equal(snap.totalHistoricalMinutes, 80);
  assert.ok(snap.weeklyMinutes > snap.monthlyMinutes);
});

// ============================================================================
// 6. Interrupted Streak & Cross-Timezone Grace Expiration
// ============================================================================

test('Interrupted streak expires cleanly after local grace midnight while preserving longestStreak personal record', () => {
  // Player completes 15 min on Nov 21, 22, 23 in America/Sao_Paulo -> 3-day streak
  const publishedMs = makeUtcMs('2026-11-23T20:00:00.000Z');
  const save = makeSaveWithSessions('streak_user', [
    makeHistoryEntry({
      id: 's1',
      completedAt: '2026-11-21T15:00:00.000Z',
      effectiveMs: 15 * 60_000,
    }),
    makeHistoryEntry({
      id: 's2',
      completedAt: '2026-11-22T15:00:00.000Z',
      effectiveMs: 15 * 60_000,
    }),
    makeHistoryEntry({
      id: 's3',
      completedAt: '2026-11-23T15:00:00.000Z',
      effectiveMs: 15 * 60_000,
    }),
  ]);

  const snap = buildSharedRankingSnapshotFromSave({
    saveData: save,
    timeZone: TZ_SP,
    nowMs: publishedMs,
  });
  assert.equal(snap.currentStreak, 3);
  assert.equal(snap.longestStreak, 3);
  assert.ok(snap.streakValidUntilMs > publishedMs);

  // Grace day is 2026-11-24 in America/Sao_Paulo (UTC-3) -> ends 2026-11-25T02:59:59.999Z
  const endOfGrace = getEndOfDateKeyUtcMs('2026-11-24', TZ_SP);
  assert.equal(snap.streakValidUntilMs, endOfGrace);
  assert.equal(formatDateKeyInTimeZone(endOfGrace, TZ_SP), '2026-11-24');
  assert.equal(formatDateKeyInTimeZone(endOfGrace + 1, TZ_SP), '2026-11-25');

  // 1 ms before grace midnight: still 3 days
  assert.equal(getEffectiveCurrentStreak(snap, endOfGrace), 3);
  // 1 ms after grace midnight: interrupted -> 0 days, record preserved
  assert.equal(getEffectiveCurrentStreak(snap, endOfGrace + 1), 0);

  // Verify Asia/Tokyo (UTC+9) computes its own local end-of-day accurately
  const tokyoEnd = getEndOfDateKeyUtcMs('2026-11-24', TZ_TOKYO);
  assert.equal(formatDateKeyInTimeZone(tokyoEnd, TZ_TOKYO), '2026-11-24');
  assert.equal(formatDateKeyInTimeZone(tokyoEnd + 1, TZ_TOKYO), '2026-11-25');
  assert.ok(tokyoEnd < endOfGrace);

  // Ranking UI row after streak interruption shows 0 dias + Recorde pessoal: 3 dias
  const rows = buildClubRankingRows({
    category: 'streaks',
    period: 'week',
    currentUserUid: 'streak_user',
    members: [makeMember('streak_user', 'Marina', { shareClubRankings: true })],
    rankingsByUid: { streak_user: toSummary('streak_user', snap) },
    currentWeekKey: '2026-W48',
    currentMonthKey: '2026-11',
    nowMs: endOfGrace + 60_000,
  });
  assert.equal(rows[0].primaryValue, 0);
  assert.equal(rows[0].formattedPrimaryValue, '0 dias');
  assert.equal(rows[0].secondaryLabel, 'Recorde pessoal: 3 dias');
});

test('buildSharedRankingSnapshotFromSave aligns currentStreak with protectedDateKeys (Streak Freeze / 24h Rescue) without adding artificial days', () => {
  // Player read on Nov 21 & Nov 22 (2 valid days), missed Nov 23, now it is Nov 24 15:00 BRT (18:00 UTC)
  const nowNov24Ms = makeUtcMs('2026-11-24T18:00:00.000Z');
  const saveTwoDays = makeSaveWithSessions('protected_reader', [
    makeHistoryEntry({
      id: 'pr-1',
      completedAt: '2026-11-21T15:00:00.000Z',
      effectiveMs: 15 * 60_000,
    }),
    makeHistoryEntry({
      id: 'pr-2',
      completedAt: '2026-11-22T15:00:00.000Z',
      effectiveMs: 20 * 60_000,
    }),
  ]);

  // 1. Default behavior without protectedDateKeys: streak is broken (0) on Nov 24
  const snapUnprotected = buildSharedRankingSnapshotFromSave({
    saveData: saveTwoDays,
    timeZone: TZ_SP,
    nowMs: nowNov24Ms,
  });
  assert.equal(snapUnprotected.currentStreak, 0);
  assert.equal(snapUnprotected.longestStreak, 2);
  assert.equal(snapUnprotected.streakValidUntilMs, 0);

  // 2. With Nov 23 protected by reward (Streak Freeze / 24h Rescue):
  // currentStreak stays strictly 2 (no artificial 3rd day), valid through end of Nov 24
  const snapProtectedYesterday = buildSharedRankingSnapshotFromSave({
    saveData: saveTwoDays,
    protectedDateKeys: ['2026-11-23'] as readonly string[],
    timeZone: TZ_SP,
    nowMs: nowNov24Ms,
  });
  assert.equal(snapProtectedYesterday.currentStreak, 2);
  assert.equal(snapProtectedYesterday.longestStreak, 2);
  assert.equal(
    snapProtectedYesterday.streakValidUntilMs,
    getEndOfDateKeyUtcMs('2026-11-24', TZ_SP)
  );
  assert.equal(getEffectiveCurrentStreak(snapProtectedYesterday, nowNov24Ms), 2);
  assert.equal(
    getEffectiveCurrentStreak(
      snapProtectedYesterday,
      getEndOfDateKeyUtcMs('2026-11-24', TZ_SP) + 1
    ),
    0
  );
  // Fingerprint must differ from unprotected snapshot so ranking publish triggers
  assert.equal(
    hasSharedRankingChanged(snapUnprotected, snapProtectedYesterday),
    true
  );

  // 3. When player reads again on Nov 24 after protected Nov 23:
  // currentStreak is strictly 3 real completed days (Nov 21, 22, 24 — never 4!)
  const saveBridged = makeSaveWithSessions('protected_reader', [
    ...saveTwoDays.missionHistory,
    makeHistoryEntry({
      id: 'pr-3',
      completedAt: '2026-11-24T16:00:00.000Z',
      effectiveMs: 15 * 60_000,
    }),
  ]);
  const snapBridged = buildSharedRankingSnapshotFromSave({
    saveData: saveBridged,
    protectedDateKeys: ['2026-11-23'] as readonly string[],
    timeZone: TZ_SP,
    nowMs: nowNov24Ms,
  });
  assert.equal(snapBridged.currentStreak, 3);
  assert.equal(snapBridged.longestStreak, 3);
  assert.equal(
    snapBridged.streakValidUntilMs,
    getEndOfDateKeyUtcMs('2026-11-25', TZ_SP)
  );
  assert.equal(getEffectiveCurrentStreak(snapBridged, nowNov24Ms), 3);

  // 4. Isolated protected day with zero reading sessions never fabricates a streak
  const snapIsolatedProtected = buildSharedRankingSnapshotFromSave({
    saveData: makeSaveWithSessions('empty_reader', []),
    protectedDateKeys: ['2026-11-23'] as readonly string[],
    timeZone: TZ_SP,
    nowMs: nowNov24Ms,
  });
  assert.equal(snapIsolatedProtected.currentStreak, 0);
  assert.equal(snapIsolatedProtected.longestStreak, 0);
  assert.equal(snapIsolatedProtected.streakValidUntilMs, 0);

  // 5. Verify App.tsx passes getProtectedStreakDateKeys(coinWallet) into ownRankingSnapshot
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  assert.match(
    appSrc,
    /ownRankingSnapshot[\s\S]*?buildSharedRankingSnapshotFromSave\(\{[\s\S]*?protectedDateKeys:\s*getProtectedStreakDateKeys\(coinWallet\)[\s\S]*?\}\),\s*\[\s*saveData,\s*archivedReadingSessions,\s*coinWallet,\s*playerTimeZone,\s*nowMs\s*\]/
  );
});

// ============================================================================
// 7. Full Lap Completed on Journey (board.totalSteps) Without Exposing currentTile
// ============================================================================

test('Journey ranking ranks full-lap explorer ahead of lap-1 player on higher currentTile without exposing currentTile', () => {
  const nowMs = makeUtcMs('2026-11-25T18:00:00.000Z');
  // Veteran completed 1 full 160-tile lap and is on tile 12 (totalSteps = 171)
  const saveVeteran = makeSaveWithSessions('veteran', [], {
    currentTile: 12,
    lapsCompleted: 1,
    totalSteps: 171,
  });
  // Sprinter is still on lap 0, tile 140 (totalSteps = 139)
  const saveSprinter = makeSaveWithSessions('sprinter', [], {
    currentTile: 140,
    lapsCompleted: 0,
    totalSteps: 139,
  });

  const snapVeteran = buildSharedRankingSnapshotFromSave({
    saveData: saveVeteran,
    timeZone: TZ_SP,
    nowMs,
  });
  const snapSprinter = buildSharedRankingSnapshotFromSave({
    saveData: saveSprinter,
    timeZone: TZ_SP,
    nowMs,
  });

  assert.equal(snapVeteran.journeyTotalSteps, 171);
  assert.equal(snapVeteran.journeyLapsCompleted, 1);
  assert.equal('currentTile' in snapVeteran, false);

  const rows = buildClubRankingRows({
    category: 'journey',
    period: 'week',
    currentUserUid: 'veteran',
    members: [
      makeMember('veteran', 'Sofia', { shareClubRankings: true, shareBoardPosition: false }),
      makeMember('sprinter', 'Lucas', { shareClubRankings: true, shareBoardPosition: true }),
    ],
    rankingsByUid: {
      veteran: toSummary('veteran', snapVeteran),
      sprinter: toSummary('sprinter', snapSprinter),
    },
    currentWeekKey: snapVeteran.weekKey,
    currentMonthKey: snapVeteran.monthKey,
    nowMs,
  });

  assert.equal(rows[0].uid, 'veteran');
  assert.equal(rows[0].rank, 1);
  assert.equal(rows[0].formattedPrimaryValue, '171 passos');
  assert.equal(rows[0].secondaryLabel, '1 volta concluída na expedição');

  assert.equal(rows[1].uid, 'sprinter');
  assert.equal(rows[1].rank, 2);
  assert.equal(rows[1].formattedPrimaryValue, '139 passos');
});

// ============================================================================
// 8. Automatic Active-Member Visibility & Strict Exclusion of Removed Members
// ============================================================================

test('All active club members participate automatically in rankings (including legacy sharingPreferences=false) while removed members are strictly excluded', () => {
  const nowMs = makeUtcMs('2026-11-25T18:00:00.000Z');
  assert.equal(DEFAULT_CLUB_SHARING_PREFERENCES.shareClubRankings, false);

  const baseSnap: SharedRankingSnapshot = {
    weekKey: '2026-W48',
    weeklyMinutes: 90,
    monthKey: '2026-11',
    monthlyMinutes: 120,
    totalHistoricalMinutes: 200,
    hasReliableHistory: true,
    currentStreak: 4,
    longestStreak: 6,
    streakValidUntilMs: nowMs + 86_400_000,
    journeyTotalSteps: 85,
    journeyLapsCompleted: 0,
  };

  // Active member with legacy shareBoardPosition=false MUST appear automatically
  const boardLegacyMember = makeMember('board_legacy', 'Helena', {
    shareBoardPosition: false,
    shareClubRankings: true,
  });
  // Active member with legacy shareClubRankings=false MUST ALSO appear automatically while active
  const rankingLegacyMember = makeMember('ranking_legacy', 'Mateus', {
    shareBoardPosition: true,
    shareClubRankings: false,
  });
  // Inactive member (status !== 'active') MUST NOT appear
  const inactiveMember: ClubMember = {
    ...makeMember('inactive_uid', 'Sofia', {
      shareBoardPosition: true,
      shareClubRankings: true,
    }),
    status: 'removed' as ClubMember['status'],
  };
  // Removed member is absent from active members[] even if stale summary remains in map
  const rankingsByUid: Record<string, ClubMemberRankingSummary> = {
    board_legacy: toSummary('board_legacy', baseSnap),
    ranking_legacy: toSummary('ranking_legacy', { ...baseSnap, weeklyMinutes: 500, monthlyMinutes: 500, totalHistoricalMinutes: 500 }),
    inactive_uid: toSummary('inactive_uid', { ...baseSnap, weeklyMinutes: 800, monthlyMinutes: 800, totalHistoricalMinutes: 800 }),
    removed_uid: toSummary('removed_uid', { ...baseSnap, weeklyMinutes: 999, monthlyMinutes: 999, totalHistoricalMinutes: 999 }),
  };

  const rows = buildClubRankingRows({
    category: 'reading_time',
    period: 'week',
    currentUserUid: 'board_legacy',
    members: [boardLegacyMember, rankingLegacyMember, inactiveMember],
    rankingsByUid,
    currentWeekKey: '2026-W48',
    currentMonthKey: '2026-11',
    nowMs,
  });

  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => r.uid),
    ['ranking_legacy', 'board_legacy']
  );
  assert.equal(rows[0].rank, 1);
  assert.equal(rows[1].rank, 2);
});

// ============================================================================
// 9. Duplicate Sessions Across missionHistory and archivedSessions
// ============================================================================

test('Duplicate session IDs in missionHistory and archivedSessions are counted strictly once', () => {
  const nowMs = makeUtcMs('2026-11-25T18:00:00.000Z');
  const dupSession = makeHistoryEntry({
    id: 'dup-session-42',
    mode: 'free_reading',
    completedAt: '2026-11-25T14:00:00.000Z',
    effectiveMs: 30 * 60_000,
  });
  const save = makeSaveWithSessions('dedup_user', [dupSession, { ...dupSession }]);
  const archived: ArchivedReadingSession[] = [
    {
      id: 'dup-session-42',
      completedAt: '2026-11-25T14:00:00.000Z',
      effectiveElapsedMs: 30 * 60_000,
      mode: 'free_reading',
      isDemoMode: false,
    },
    {
      id: 'older-archived-99',
      completedAt: '2026-10-10T14:00:00.000Z',
      effectiveElapsedMs: 25 * 60_000,
      mode: 'roulette',
      isDemoMode: false,
    },
  ];

  const snap = buildSharedRankingSnapshotFromSave({
    saveData: save,
    archivedSessions: archived,
    timeZone: TZ_SP,
    nowMs,
  });

  // 30m (counted ONCE, not 90m) this week/month; 30m + 25m = 55m historical
  assert.equal(snap.weeklyMinutes, 30);
  assert.equal(snap.monthlyMinutes, 30);
  assert.equal(snap.totalHistoricalMinutes, 55);
  assert.equal(snap.currentStreak, 1);
});

// ============================================================================
// 10. Multi-Device Revision Guard, Fingerprinting, and Offline Pending Queue
// ============================================================================

test('Fingerprint deduplication, monotonic revision guard, and offline pending queue work reliably', () => {
  const snap1: SharedRankingSnapshot = {
    weekKey: '2026-W48',
    weeklyMinutes: 45,
    monthKey: '2026-11',
    monthlyMinutes: 90,
    totalHistoricalMinutes: 200,
    hasReliableHistory: true,
    currentStreak: 3,
    longestStreak: 5,
    streakValidUntilMs: 1_764_000_000_000,
    journeyTotalSteps: 50,
    journeyLapsCompleted: 0,
  };
  const snap2: SharedRankingSnapshot = { ...snap1, weeklyMinutes: 60, monthlyMinutes: 105, totalHistoricalMinutes: 215 };

  assert.equal(getSharedRankingFingerprint(snap1), getSharedRankingFingerprint({ ...snap1 }));
  assert.equal(hasSharedRankingChanged(snap1, { ...snap1 }), false);
  assert.equal(hasSharedRankingChanged(snap1, snap2), true);

  const r2 = toSummary('u1', snap2, 2, '2026-11-25T16:00:00.000Z');
  const r1Stale = toSummary('u1', snap1, 1, '2026-11-25T15:00:00.000Z');
  const r3Reset = toSummary(
    'u1',
    {
      ...snap1,
      weeklyMinutes: 0,
      monthlyMinutes: 0,
      totalHistoricalMinutes: 0,
      hasReliableHistory: false,
      currentStreak: 0,
      longestStreak: 0,
      streakValidUntilMs: 0,
      journeyTotalSteps: 0,
      journeyLapsCompleted: 0,
    },
    3,
    '2026-11-25T17:00:00.000Z'
  );

  assert.equal(shouldAcceptIncomingRanking(undefined, r2), true);
  assert.equal(shouldAcceptIncomingRanking(r2, r1Stale), false);
  assert.equal(shouldAcceptIncomingRanking(r2, r3Reset), true);

  // Sanitization check via parseClubRankingDoc
  const parsed = parseClubRankingDoc('u1', 'clb_abcdef123456', {
    uid: 'u1',
    clubId: 'clb_abcdef123456',
    weekKey: '2026-W48',
    weeklyMinutes: 500,
    monthKey: '2026-11',
    monthlyMinutes: 400,
    totalHistoricalMinutes: 300, // smaller than weekly/monthly -> clamped
    hasReliableHistory: true,
    currentStreak: 10,
    longestStreak: 4, // smaller than current -> current clamped to longest
    streakValidUntilMs: 1_764_000_000_000,
    journeyTotalSteps: 120,
    journeyLapsCompleted: 0,
    revision: 2,
    updatedAt: '2026-11-25T16:00:00.000Z',
  });
  assert.equal(parsed.weeklyMinutes, 300);
  assert.equal(parsed.monthlyMinutes, 300);
  assert.equal(parsed.currentStreak, 4);

  // Offline localStorage queue
  const memStore = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => memStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStore.set(k, v);
    },
    removeItem: (k: string) => {
      memStore.delete(k);
    },
  };

  savePendingClubRankingSync('u1', 'clb_abcdef123456', snap2, mockStorage);
  const loaded = loadPendingClubRankingSync('u1', 'clb_abcdef123456', mockStorage);
  assert.ok(loaded);
  assert.equal(loaded.snapshot.weeklyMinutes, 60);
  assert.equal(loaded.snapshot.journeyTotalSteps, 50);

  clearPendingClubRankingSync('u1', 'clb_abcdef123456', mockStorage);
  assert.equal(loadPendingClubRankingSync('u1', 'clb_abcdef123456', mockStorage), null);
});

// ============================================================================
// 11. Firestore Rules Static & Rule-Mirror Security Audit for Etapa S2
// ============================================================================

test('firestore.rules contains strict Etapa S2 ranking validation, active-member gates, allow list: false, and isolated users/{uid}', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');

  // Verify Etapa S2 functions and match block exist with exact hardening primitives
  assert.match(rulesText, /function isValidWeekKey\(wk\)/);
  assert.match(rulesText, /function isValidMonthKey\(mk\)/);
  assert.match(rulesText, /function isValidClubRankingDoc\(data, clubId, memberUid\)/);
  assert.match(rulesText, /function isActiveClubMember\(clubId, memberUid\)/);
  assert.match(rulesText, /function isActiveClubMemberAfter\(clubId, memberUid\)/);
  assert.match(rulesText, /match \/rankings\/\{memberUid\}/);
  assert.match(rulesText, /data\.size\(\) == 15/);
  assert.match(rulesText, /data\.totalHistoricalMinutes >= data\.weeklyMinutes/);
  assert.match(rulesText, /data\.totalHistoricalMinutes >= data\.monthlyMinutes/);
  assert.match(rulesText, /data\.currentStreak <= data\.longestStreak/);

  // Verify sharingPreferences backwards-compatible 3-key or 4-key map
  assert.match(
    rulesText,
    /prefs\.keys\(\)\.hasOnly\(\['shareBoardPosition', 'shareLibrarySummary', 'shareChronicleEvents', 'shareClubRankings'\]\)/
  );
  assert.match(
    rulesText,
    /\(!\('shareClubRankings' in prefs\) \|\| prefs\.shareClubRankings is bool\)/
  );

  // Verify match /rankings/{memberUid} strictly forbids list and binds access to active membership
  const rankingsStart = rulesText.indexOf('match /rankings/{memberUid}');
  const rankingsEnd = rulesText.indexOf('match /joinRequests/{requesterUid}', rankingsStart);
  assert.ok(rankingsStart > 0 && rankingsEnd > rankingsStart);
  const rankingsBlock = rulesText.slice(rankingsStart, rankingsEnd);
  assert.match(rankingsBlock, /allow list:\s*if false;/);
  assert.match(rankingsBlock, /isActiveClubMember\(clubId, memberUid\)/);
  assert.match(rankingsBlock, /isActiveClubMemberAfter\(clubId, memberUid\)/);
  assert.match(rankingsBlock, /request\.auth\.uid == memberUid/);
  assert.match(rankingsBlock, /request\.resource\.data\.updatedAt == request\.time/);

  // Verify private users/{userId} remains strictly owner-only (zero exposure to club members)
  const usersMatch = rulesText.match(/match \/users\/\{userId\}\s*\{[\s\S]*?allow get:\s*if isOwner\(userId\);/);
  assert.ok(usersMatch, 'users/{userId} must remain strictly isOwner(userId)');
});

test('Rule-mirror evaluator validates Etapa S2 invariants and rejects tampered payloads', () => {
  const ALLOWED_KEYS = [
    'uid',
    'clubId',
    'weekKey',
    'weeklyMinutes',
    'monthKey',
    'monthlyMinutes',
    'totalHistoricalMinutes',
    'hasReliableHistory',
    'currentStreak',
    'longestStreak',
    'streakValidUntilMs',
    'journeyTotalSteps',
    'journeyLapsCompleted',
    'revision',
    'updatedAt',
  ] as const;

  function mirrorIsValidClubRankingDoc(
    data: Record<string, unknown>,
    clubId: string,
    memberUid: string
  ): boolean {
    const keys = Object.keys(data);
    if (keys.length !== 15) return false;
    if (!ALLOWED_KEYS.every((k) => k in data)) return false;
    if (!keys.every((k) => (ALLOWED_KEYS as readonly string[]).includes(k))) return false;
    if (data.uid !== memberUid || data.clubId !== clubId) return false;
    if (!isValidWeekKey(data.weekKey) || !isValidMonthKey(data.monthKey)) return false;

    const isIntIn = (v: unknown, min: number, max: number) =>
      typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

    if (!isIntIn(data.weeklyMinutes, 0, 10_080)) return false;
    if (!isIntIn(data.monthlyMinutes, 0, 44_640)) return false;
    if (!isIntIn(data.totalHistoricalMinutes, 0, 5_000_000)) return false;
    if ((data.totalHistoricalMinutes as number) < (data.weeklyMinutes as number)) return false;
    if ((data.totalHistoricalMinutes as number) < (data.monthlyMinutes as number)) return false;
    if (typeof data.hasReliableHistory !== 'boolean') return false;
    if (
      !data.hasReliableHistory &&
      ((data.weeklyMinutes as number) !== 0 ||
        (data.monthlyMinutes as number) !== 0 ||
        (data.totalHistoricalMinutes as number) !== 0)
    ) {
      return false;
    }
    if (!isIntIn(data.currentStreak, 0, 10_000)) return false;
    if (!isIntIn(data.longestStreak, 0, 10_000)) return false;
    if ((data.currentStreak as number) > (data.longestStreak as number)) return false;
    if (!isIntIn(data.streakValidUntilMs, 0, 9_999_999_999_999)) return false;
    if ((data.currentStreak as number) === 0 && (data.streakValidUntilMs as number) !== 0) {
      return false;
    }
    if (!isIntIn(data.journeyTotalSteps, 0, 1_000_000)) return false;
    if (!isIntIn(data.journeyLapsCompleted, 0, 2_500)) return false;
    if (!isIntIn(data.revision, 1, 10_000_000)) return false;
    if (data.updatedAt !== 'SERVER_TIMESTAMP') return false;
    return true;
  }

  const validDoc: Record<string, unknown> = {
    uid: 'userA',
    clubId: 'clb_abcdef123456',
    weekKey: '2026-W48',
    weeklyMinutes: 90,
    monthKey: '2026-11',
    monthlyMinutes: 150,
    totalHistoricalMinutes: 300,
    hasReliableHistory: true,
    currentStreak: 4,
    longestStreak: 10,
    streakValidUntilMs: 1_764_000_000_000,
    journeyTotalSteps: 171,
    journeyLapsCompleted: 1,
    revision: 1,
    updatedAt: 'SERVER_TIMESTAMP',
  };

  assert.equal(mirrorIsValidClubRankingDoc(validDoc, 'clb_abcdef123456', 'userA'), true);
  // Reject shadow field (currentTile / email / books)
  assert.equal(
    mirrorIsValidClubRankingDoc({ ...validDoc, currentTile: 42 }, 'clb_abcdef123456', 'userA'),
    false
  );
  // Reject invalid weekKey / monthKey
  assert.equal(
    mirrorIsValidClubRankingDoc({ ...validDoc, weekKey: '2026-W99' }, 'clb_abcdef123456', 'userA'),
    false
  );
  assert.equal(
    mirrorIsValidClubRankingDoc({ ...validDoc, monthKey: '2026-13' }, 'clb_abcdef123456', 'userA'),
    false
  );
  // Reject weeklyMinutes > totalHistoricalMinutes
  assert.equal(
    mirrorIsValidClubRankingDoc(
      { ...validDoc, weeklyMinutes: 400, totalHistoricalMinutes: 300 },
      'clb_abcdef123456',
      'userA'
    ),
    false
  );
  // Reject currentStreak > longestStreak
  assert.equal(
    mirrorIsValidClubRankingDoc(
      { ...validDoc, currentStreak: 12, longestStreak: 10 },
      'clb_abcdef123456',
      'userA'
    ),
    false
  );
  // Reject hasReliableHistory=false with non-zero minutes
  assert.equal(
    mirrorIsValidClubRankingDoc(
      { ...validDoc, hasReliableHistory: false },
      'clb_abcdef123456',
      'userA'
    ),
    false
  );
  // Reject currentStreak=0 with non-zero streakValidUntilMs
  assert.equal(
    mirrorIsValidClubRankingDoc(
      { ...validDoc, currentStreak: 0, streakValidUntilMs: 123456 },
      'clb_abcdef123456',
      'userA'
    ),
    false
  );
  // Allow month-boundary week where weeklyMinutes > monthlyMinutes (both <= totalHistoricalMinutes)
  assert.equal(
    mirrorIsValidClubRankingDoc(
      { ...validDoc, weekKey: '2026-W49', monthKey: '2026-12', weeklyMinutes: 80, monthlyMinutes: 20, totalHistoricalMinutes: 80 },
      'clb_abcdef123456',
      'userA'
    ),
    true
  );
});

// ============================================================================
// 12. Named Database Config & Differentiated Ranking Error Handling
// ============================================================================

test('Firebase runtime and CLI deploy configs both target the exact named Firestore database (never default)', () => {
  const appletConfig = JSON.parse(
    fs.readFileSync(path.resolve('firebase-applet-config.json'), 'utf8')
  ) as { projectId: string; firestoreDatabaseId: string };
  const firebaseJson = JSON.parse(
    fs.readFileSync(path.resolve('firebase.json'), 'utf8')
  ) as {
    firestore: Array<{ database: string; rules: string }>;
    emulators?: { firestore?: { port?: number } };
  };
  const firebaserc = JSON.parse(
    fs.readFileSync(path.resolve('.firebaserc'), 'utf8')
  ) as { projects: { default: string } };

  const expectedDb =
    'ai-studio-aventuraentrepgi-4ae72501-b526-4220-b6b4-129f25c0f197';

  assert.equal(appletConfig.firestoreDatabaseId, expectedDb);
  assert.equal(firebaserc.projects.default, appletConfig.projectId);
  assert.equal(Array.isArray(firebaseJson.firestore), true);
  assert.equal(firebaseJson.firestore[0]?.database, expectedDb);
  assert.equal(firebaseJson.firestore[0]?.rules, 'firestore.rules');

  // Verify firebase.ts initializes getFirestore with the named database ID
  const firebaseTs = fs.readFileSync(path.resolve('src/firebase/firebase.ts'), 'utf8');
  assert.match(firebaseTs, /getFirestore\(app,\s*firebaseConfig\.firestoreDatabaseId\)/);
});

test('clubRankingService and formatClubErrorForUser differentiate outdated rules, invalid membership, auth, offline, and stats publish errors without blaming invites', async () => {
  const { ClubActionError, formatClubErrorForUser } = await import(
    '@/src/firebase/clubService'
  );

  // 1. Outdated rules (ClubActionError from diagnoseRankingPermissionDenied)
  const rulesOutdatedMsg = formatClubErrorForUser(
    new ClubActionError(
      'ranking-rules-outdated',
      'O Ranking do Clube exige a publicação das novas regras de segurança do Firestore no servidor. Sua participação no clube continua ativa — tente novamente após a atualização das regras.'
    )
  );
  assert.match(rulesOutdatedMsg, /regras de segurança do Firestore/i);
  assert.equal(/convite/i.test(rulesOutdatedMsg), false);

  // 2. Structured permission-denied on /rankings/{uid} never blames expired invites
  const structuredRankingDenied = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      errorCode: 'permission-denied',
      sourceFunction: 'setOwnClubRankingParticipation',
      operationType: 'get',
      path: 'clubs/clb_abcdef123456/rankings/uid123',
      authInfo: { userId: 'uid123', emailVerified: true },
    })
  );
  const rankingDeniedMsg = formatClubErrorForUser(structuredRankingDenied);
  assert.match(rankingDeniedMsg, /Ranking do Clube/i);
  assert.match(rankingDeniedMsg, /regras/i);
  assert.equal(/convite/i.test(rankingDeniedMsg), false);

  // 3. Unauthenticated / missing userId
  const unauthDenied = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      errorCode: 'permission-denied',
      sourceFunction: 'setOwnClubRankingParticipation',
      operationType: 'update',
      path: 'clubs/clb_abcdef123456/members/uid123',
      authInfo: { userId: null, emailVerified: false },
    })
  );
  assert.match(formatClubErrorForUser(unauthDenied), /autenticado/i);

  // 4. Unverified email
  const unverifiedDenied = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      errorCode: 'permission-denied',
      sourceFunction: 'setOwnClubRankingParticipation',
      operationType: 'update',
      path: 'clubs/clb_abcdef123456/members/uid123',
      authInfo: { userId: 'uid123', emailVerified: false },
    })
  );
  assert.match(formatClubErrorForUser(unverifiedDenied), /e-mail verificado/i);

  // 5. Network / offline failure
  const offlineErr = Object.assign(new Error('Failed to get document because the client is offline.'), {
    code: 'unavailable',
  });
  assert.match(formatClubErrorForUser(offlineErr), /conexão/i);

  // 6. Invalid statistics payload
  const invalidStatsErr = new Error(
    JSON.stringify({
      error: 'Invalid argument',
      errorCode: 'invalid-argument',
      sourceFunction: 'publishOwnClubRanking',
      operationType: 'create',
      path: 'clubs/clb_abcdef123456/rankings/uid123',
      authInfo: { userId: 'uid123', emailVerified: true },
    })
  );
  assert.match(formatClubErrorForUser(invalidStatsErr), /estatístico/i);

  // 7. Invite-only errors still mention invite validity appropriately
  const inviteDenied = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      errorCode: 'permission-denied',
      sourceFunction: 'fetchClubInvitePreview',
      operationType: 'get',
      path: 'clubInvites/tok_1234567890abcdef',
      authInfo: { userId: 'uid123', emailVerified: true },
    })
  );
  assert.match(formatClubErrorForUser(inviteDenied), /convite/i);

  // 8. Verify clubRankingService enforces upfront auth/UID/emailVerified validation and permission diagnosis
  const serviceSrc = fs.readFileSync(
    path.resolve('src/firebase/clubRankingService.ts'),
    'utf8'
  );
  assert.match(serviceSrc, /function assertVerifiedRankingActor\(uid: string\)/);
  assert.match(serviceSrc, /async function diagnoseRankingPermissionDenied\(/);
  assert.match(serviceSrc, /'ranking-rules-outdated'/);
  assert.match(serviceSrc, /'membership-invalid'/);
  assert.match(serviceSrc, /'ranking-publish-denied'/);
  assert.match(serviceSrc, /'network-unavailable'/);
});

