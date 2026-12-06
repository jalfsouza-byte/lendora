import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  addBook,
  completeActiveMissionWithReceipt,
  createDefaultSaveData,
  getLocalDateKey,
  mergeLocalAndCloudSaves,
  pauseActiveMission,
  spinMissionRoulette,
  startFreeReadingSession,
  startOrResumeMission,
  updatePlayerProfile,
} from '@/src/engine/gameEngine';
import {
  DAILY_STREAK_GOAL_MINUTES,
  DAILY_STREAK_GOAL_MS,
  addDaysToDateKey,
  buildMonthCalendarGrid,
  computeReadingStreak,
  extractArchivedSessionsFromHistory,
  formatDateKeyInTimeZone,
  formatDateKeyPtBr,
  isValidDateKey,
  isValidIanaTimeZone,
} from '@/src/engine/readingStreak';
import { buildSharedProgressSnapshotFromSave } from '@/src/firebase/clubProgressHelpers';
import { auditFirestoreUserDocRules } from '@/src/firebase/cloudSyncDiagnostics';
import { buildUserCloudPayload } from '@/src/firebase/payloadSanitizer';
import {
  clearArchivedReadingSessions,
  clearGameSave,
  exportSaveAsJson,
  getPersistedPlayerTimeZone,
  loadArchivedReadingSessions,
  loadGameSave,
  parseImportedSave,
  saveGameData,
  setPersistedPlayerTimeZone,
  syncArchivedReadingSessions,
} from '@/src/storage/persistence';
import type { ActiveMission, GameSaveData } from '@/src/types/game';

const MIN = 60_000;

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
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
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

function runFreeReadingSession(
  state: GameSaveData,
  params: {
    startMs: number;
    durationMs: number;
    timeZone: string;
    bookId?: string;
    earlyExitWithoutReward?: boolean;
  }
): GameSaveData {
  const startedRes = startFreeReadingSession(state, {
    bookId: params.bookId,
    nowMs: params.startMs,
  });
  assert.ok(startedRes.mission, 'expected free reading mission to start');
  const endMs = params.startMs + params.durationMs;
  const res = completeActiveMissionWithReceipt(startedRes.nextState, {
    nowMs: endMs,
    earlyExitWithoutReward:
      params.earlyExitWithoutReward ?? params.durationMs < DAILY_STREAK_GOAL_MS,
    timeZone: params.timeZone,
  });
  assert.ok(res.receipt, 'expected free reading session receipt');
  return res.nextState;
}

function runRouletteSession(
  state: GameSaveData,
  params: {
    startMs: number;
    durationMs: number;
    timeZone: string;
    bookId?: string;
    earlyExitWithoutReward?: boolean;
  }
): GameSaveData {
  const spun = spinMissionRoulette(state);
  const started = startOrResumeMission(
    spun.nextState,
    params.bookId,
    params.startMs
  );
  const endMs = params.startMs + params.durationMs;
  const res = completeActiveMissionWithReceipt(started, {
    nowMs: endMs,
    earlyExitWithoutReward: params.earlyExitWithoutReward ?? true,
    timeZone: params.timeZone,
  });
  assert.ok(res.receipt, 'expected roulette session receipt');
  return res.nextState;
}

// 1. Single session > 10 minutes completes day once
test('1. Single session > 10 minutes fulfills daily goal and counts day once', () => {
  const tz = 'America/Sao_Paulo';
  const startMs = Date.parse('2026-05-10T14:00:00Z'); // 11:00 BRT
  let state = createDefaultSaveData('reader_1');
  state = runFreeReadingSession(state, {
    startMs,
    durationMs: 14 * MIN,
    timeZone: tz,
  });

  const streak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: startMs + 20 * MIN,
  });

  assert.equal(streak.todayGoalMet, true);
  assert.equal(streak.todayEffectiveMinutes, 14);
  assert.equal(streak.todayRemainingMinutes, 0);
  assert.equal(streak.currentStreak, 1);
  assert.equal(streak.longestStreak, 1);
  assert.equal(streak.totalCompletedDays, 1);
  assert.equal(streak.streakState, 'completed_today');

  // Adding a second 12m session on the same day keeps totalCompletedDays === 1
  state = runFreeReadingSession(state, {
    startMs: startMs + 60 * MIN,
    durationMs: 12 * MIN,
    timeZone: tz,
  });
  const streakAfterSecond = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: startMs + 90 * MIN,
  });
  assert.equal(streakAfterSecond.todayEffectiveMinutes, 26);
  assert.equal(streakAfterSecond.currentStreak, 1);
  assert.equal(streakAfterSecond.totalCompletedDays, 1);
});

// 2. Sessions under 10 minutes are discarded and do NOT combine toward the daily streak
test('2. Sessions under 10 minutes are discarded and never combine to fulfill the 10-minute goal', () => {
  const tz = 'America/New_York';
  const dayStart = Date.parse('2026-05-10T14:00:00Z');
  let state = createDefaultSaveData('reader_2');

  // Session A: 6 min (< 10m) -> discarded, NOT recorded in history
  const sA = startFreeReadingSession(state, { nowMs: dayStart });
  const rA = completeActiveMissionWithReceipt(sA.nextState, {
    nowMs: dayStart + 6 * MIN,
    earlyExitWithoutReward: true,
    timeZone: tz,
  });
  assert.equal(rA.receipt, null);
  assert.equal(rA.nextState.activeMission, null);
  assert.equal(rA.nextState.missionHistory.length, 0);
  state = rA.nextState;

  // Session B: 5 min (< 10m) -> also discarded, NOT combined with Session A
  const sB = startFreeReadingSession(state, { nowMs: dayStart + 120 * MIN });
  const rB = completeActiveMissionWithReceipt(sB.nextState, {
    nowMs: dayStart + 125 * MIN,
    earlyExitWithoutReward: true,
    timeZone: tz,
  });
  assert.equal(rB.receipt, null);
  assert.equal(rB.nextState.missionHistory.length, 0);
  state = rB.nextState;

  const afterShortSessions = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: dayStart + 130 * MIN,
  });
  assert.equal(afterShortSessions.todayGoalMet, false);
  assert.equal(afterShortSessions.todayEffectiveMinutes, 0);
  assert.equal(afterShortSessions.todayRemainingMinutes, 10);
  assert.equal(afterShortSessions.currentStreak, 0);
  assert.equal(afterShortSessions.totalCompletedDays, 0);
  assert.equal(state.board.totalSteps, 0);
});

// 3. Even legacy/direct < 10 min records in missionHistory are ignored by computeReadingStreak
test('3. Sessions under 10 minutes are excluded even if present in legacy history records', () => {
  const tz = 'Europe/Lisbon';
  const dayStart = Date.parse('2026-05-10T10:00:00Z');

  const legacyShortSessions: ActiveMission[] = [
    {
      id: 'legacy_short_1',
      mode: 'free_reading',
      category: 'free_reading',
      title: 'Leitura curta 1',
      prompt: '',
      durationMinutes: 4,
      rewardSteps: 0,
      status: 'completed',
      accumulatedElapsedMs: 4 * MIN,
      lastResumedAtMs: null,
      isRewardedDaily: false,
      endedEarlyWithoutReward: true,
      createdAt: '2026-05-10T10:00:00.000Z',
      completedAt: '2026-05-10T10:04:00.000Z',
      completedTimeZone: tz,
      completedDateKey: '2026-05-10',
    },
    {
      id: 'legacy_short_2',
      mode: 'free_reading',
      category: 'free_reading',
      title: 'Leitura curta 2',
      prompt: '',
      durationMinutes: 7,
      rewardSteps: 0,
      status: 'completed',
      accumulatedElapsedMs: 7 * MIN,
      lastResumedAtMs: null,
      isRewardedDaily: false,
      endedEarlyWithoutReward: true,
      createdAt: '2026-05-10T11:00:00.000Z',
      completedAt: '2026-05-10T11:07:00.000Z',
      completedTimeZone: tz,
      completedDateKey: '2026-05-10',
    },
  ];

  assert.equal(
    extractArchivedSessionsFromHistory(legacyShortSessions, tz).length,
    0
  );

  const streak = computeReadingStreak({
    missionHistory: legacyShortSessions,
    timeZone: tz,
    nowMs: dayStart + 120 * MIN,
  });
  assert.equal(streak.todayGoalMet, false);
  assert.equal(streak.todayEffectiveMinutes, 0);
  assert.equal(streak.todayRemainingMinutes, 10);
  assert.equal(streak.currentStreak, 0);
  assert.equal(streak.totalCompletedDays, 0);
});

// 4. Valid Free Reading + valid Roulette (>= 10 min each) combine on the same day
test('4. Valid Free Reading and Roulette sessions on the same day combine while < 10 min Roulette early exits are discarded', () => {
  const tz = 'America/Sao_Paulo';
  const dayStart = Date.parse('2026-05-11T15:00:00Z');
  let state = createDefaultSaveData('reader_4');

  // 10 min Free Reading
  state = runFreeReadingSession(state, {
    startMs: dayStart,
    durationMs: 10 * MIN,
    timeZone: tz,
  });
  // 10 min Roulette session
  state = runRouletteSession(state, {
    startMs: dayStart + 90 * MIN,
    durationMs: 10 * MIN,
    timeZone: tz,
    earlyExitWithoutReward: true,
  });
  // 5 min Roulette early exit (< 10m) -> discarded
  const spunShort = spinMissionRoulette(state, 'focus_challenge');
  const startedShort = startOrResumeMission(
    spunShort.nextState,
    undefined,
    dayStart + 130 * MIN
  );
  const shortExit = completeActiveMissionWithReceipt(startedShort, {
    nowMs: dayStart + 135 * MIN,
    earlyExitWithoutReward: true,
    timeZone: tz,
  });
  assert.equal(shortExit.receipt, null);
  state = shortExit.nextState;

  const streak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: dayStart + 140 * MIN,
  });
  assert.equal(streak.todayGoalMet, true);
  assert.equal(streak.todayEffectiveMinutes, 20);
  assert.equal(streak.currentStreak, 1);
  assert.equal(streak.daysByKey[streak.todayKey]?.sessionCount, 2);
});

// 5. Completed day without linked book
test('5. Session without a linked book fulfills the daily streak normally', () => {
  const tz = 'UTC';
  const startMs = Date.parse('2026-05-12T12:00:00Z');
  let state = createDefaultSaveData('reader_5');
  assert.equal(state.books.length, 0);

  state = runFreeReadingSession(state, {
    startMs,
    durationMs: 12 * MIN,
    timeZone: tz,
    bookId: undefined,
  });

  const streak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: startMs + 15 * MIN,
  });
  assert.equal(streak.todayGoalMet, true);
  assert.equal(streak.currentStreak, 1);
  assert.equal(state.missionHistory[0]?.bookId, undefined);
});

// 6. Demo Mode sessions are excluded
test('6. Demo Mode sessions never count toward daily minutes or streak', () => {
  const tz = 'America/Sao_Paulo';
  const startMs = Date.parse('2026-05-12T15:00:00Z');
  let state = createDefaultSaveData('reader_6');
  state = updatePlayerProfile(state, { demoSpeedTimer: true });

  const started = startFreeReadingSession(state, { nowMs: startMs });
  // In demo mode, 25 seconds fulfills the 25-min demo milestone, but MUST NOT count for streaks
  const res = completeActiveMissionWithReceipt(started.nextState, {
    nowMs: startMs + 25_000,
    timeZone: tz,
  });
  assert.ok(res.receipt);
  assert.equal(res.receipt.isDemoMode, true);

  const streak = computeReadingStreak({
    missionHistory: res.nextState.missionHistory,
    timeZone: tz,
    nowMs: startMs + 30_000,
  });
  assert.equal(streak.todayGoalMet, false);
  assert.equal(streak.todayEffectiveMinutes, 0);
  assert.equal(streak.currentStreak, 0);
  assert.equal(streak.totalCompletedDays, 0);
});

// 7. Paused time is never counted as reading time
test('7. Paused time is excluded from effective reading minutes and < 10 min effective after pause is discarded', () => {
  const tz = 'America/Sao_Paulo';
  const t0 = Date.parse('2026-05-12T13:00:00Z');
  let state = createDefaultSaveData('reader_7');

  // Part A: Read 5m -> Pause for 30m -> Resume & read 3m -> Total effective = 8m (< 10m) -> discarded even though wall-clock was 38m!
  state = startFreeReadingSession(state, { nowMs: t0 }).nextState;
  state = pauseActiveMission(state, t0 + 5 * MIN);
  state = startOrResumeMission(state, undefined, t0 + 35 * MIN);
  const discarded = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 38 * MIN,
    earlyExitWithoutReward: true,
    timeZone: tz,
  });
  assert.equal(discarded.receipt, null);
  assert.equal(discarded.nextState.missionHistory.length, 0);

  const streakDiscarded = computeReadingStreak({
    missionHistory: discarded.nextState.missionHistory,
    timeZone: tz,
    nowMs: t0 + 40 * MIN,
  });
  assert.equal(streakDiscarded.todayEffectiveMinutes, 0);
  assert.equal(streakDiscarded.todayGoalMet, false);
  assert.equal(streakDiscarded.currentStreak, 0);

  // Part B: Read 6m -> Pause for 30m -> Resume & read 5m -> Total effective = 11m (NOT 41m)
  const t1 = t0 + 60 * MIN;
  let validState = startFreeReadingSession(discarded.nextState, { nowMs: t1 }).nextState;
  validState = pauseActiveMission(validState, t1 + 6 * MIN);
  validState = startOrResumeMission(validState, undefined, t1 + 36 * MIN);
  const completed = completeActiveMissionWithReceipt(validState, {
    nowMs: t1 + 41 * MIN,
    timeZone: tz,
  });
  assert.ok(completed.receipt);

  const streakValid = computeReadingStreak({
    missionHistory: completed.nextState.missionHistory,
    timeZone: tz,
    nowMs: t1 + 45 * MIN,
  });
  assert.equal(streakValid.todayEffectiveMinutes, 11);
  assert.equal(streakValid.todayGoalMet, true);
  assert.equal(streakValid.currentStreak, 1);
});

// 8, 9, 10, 11. Consecutive days, new-day non-premature reset, missed day break, return, longestStreak preserved
test('8-11. Consecutive days, recoverable new morning, missed day break, return after break, and longestStreak preservation', () => {
  const tz = 'America/Sao_Paulo';
  let state = createDefaultSaveData('reader_streak');

  // Day 1 (May 1), Day 2 (May 2), Day 3 (May 3) -> 3-day streak
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-01T15:00:00Z'),
    durationMs: 12 * MIN,
    timeZone: tz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-02T15:00:00Z'),
    durationMs: 11 * MIN,
    timeZone: tz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-03T15:00:00Z'),
    durationMs: 15 * MIN,
    timeZone: tz,
  });

  // End of Day 3 -> current = 3, longest = 3
  const endDay3 = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-03T20:00:00Z'),
  });
  assert.equal(endDay3.currentStreak, 3);
  assert.equal(endDay3.longestStreak, 3);
  assert.equal(endDay3.streakState, 'completed_today');

  // Morning of Day 4 (May 4, before reading) -> MUST NOT prematurely reset!
  const morningDay4 = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-04T12:00:00Z'),
  });
  assert.equal(morningDay4.currentStreak, 3);
  assert.equal(morningDay4.longestStreak, 3);
  assert.equal(morningDay4.todayGoalMet, false);
  assert.equal(morningDay4.streakState, 'at_risk_today');

  // Full missed day (May 4 missed completely) -> On May 5 morning, streak is broken, longest preserved
  const morningDay5 = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-05T12:00:00Z'),
  });
  assert.equal(morningDay5.currentStreak, 0);
  assert.equal(morningDay5.longestStreak, 3);
  assert.equal(morningDay5.totalCompletedDays, 3);
  assert.equal(morningDay5.streakState, 'inactive');

  // Returning on May 5 with 12m -> fresh streak = 1, longest stays 3, totalCompletedDays = 4
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-05T16:00:00Z'),
    durationMs: 12 * MIN,
    timeZone: tz,
  });
  const afterReturn = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-05T17:00:00Z'),
  });
  assert.equal(afterReturn.currentStreak, 1);
  assert.equal(afterReturn.longestStreak, 3);
  assert.equal(afterReturn.totalCompletedDays, 4);
  assert.equal(afterReturn.streakState, 'completed_today');
});

// 12. Session crossing midnight attributed strictly to completion day (never duplicated)
test('12. Midnight crossover attributes session only to completion day without duplication', () => {
  const tz = 'America/Sao_Paulo'; // UTC-3
  // 23:50 BRT on 2026-05-10 is 2026-05-11T02:50:00Z
  // Ends at 00:10 BRT on 2026-05-11 (2026-05-11T03:10:00Z) -> 20 min effective
  const startMs = Date.parse('2026-05-11T02:50:00Z');
  let state = createDefaultSaveData('reader_midnight');
  state = runFreeReadingSession(state, {
    startMs,
    durationMs: 20 * MIN,
    timeZone: tz,
  });

  const streak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-11T03:15:00Z'),
  });

  assert.equal(streak.daysByKey['2026-05-10'], undefined);
  assert.equal(streak.daysByKey['2026-05-11']?.totalEffectiveMinutes, 20);
  assert.equal(streak.daysByKey['2026-05-11']?.goalMet, true);
  assert.equal(streak.totalCompletedDays, 1);
  assert.equal(streak.currentStreak, 1);
});

// 13. Non-Brasília IANA timezones, DST transitions, and travel stability
test('13. Non-Brasília IANA timezones, DST transition, and traveling preserve date attribution', () => {
  assert.equal(isValidIanaTimeZone('Asia/Tokyo'), true);
  assert.equal(isValidIanaTimeZone('America/New_York'), true);
  assert.equal(isValidIanaTimeZone('Invalid/Zone'), false);
  assert.equal(isValidDateKey('2026-02-29'), false); // 2026 is not leap year
  assert.equal(isValidDateKey('2024-02-29'), true);

  // DST spring-forward weekend in America/New_York (2026-03-08)
  const nyTz = 'America/New_York';
  let state = createDefaultSaveData('reader_dst');
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-03-07T18:00:00Z'), // Mar 7 13:00 EST
    durationMs: 12 * MIN,
    timeZone: nyTz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-03-08T18:00:00Z'), // Mar 8 14:00 EDT (23h day)
    durationMs: 12 * MIN,
    timeZone: nyTz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-03-09T18:00:00Z'), // Mar 9 14:00 EDT
    durationMs: 12 * MIN,
    timeZone: nyTz,
  });

  const dstStreak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: nyTz,
    nowMs: Date.parse('2026-03-09T20:00:00Z'),
  });
  assert.equal(dstStreak.currentStreak, 3);
  assert.equal(dstStreak.longestStreak, 3);
  assert.equal(addDaysToDateKey('2026-03-07', 1), '2026-03-08');
  assert.equal(addDaysToDateKey('2026-03-08', 1), '2026-03-09');

  // Traveling to Asia/Tokyo later keeps already-recorded completedDateKey intact without duplicating
  const traveledStreak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: 'Asia/Tokyo',
    nowMs: Date.parse('2026-03-09T20:00:00Z'), // Already 2026-03-10 05:00 in Tokyo
  });
  assert.equal(traveledStreak.todayKey, '2026-03-10');
  assert.equal(traveledStreak.totalCompletedDays, 3);
  assert.equal(traveledStreak.currentStreak, 3); // Mar 9 was yesterday in Tokyo -> recoverable!
  assert.equal(traveledStreak.streakState, 'at_risk_today');
});

// 14. Reload persistence (localStorage + IANA timezone + local archive)
test('14. Streak and IANA timezone persist across app reload and clear cleanly on reset', () => {
  installMemoryLocalStorage();
  const playerId = 'reader_reload';
  setPersistedPlayerTimeZone(playerId, 'Europe/Lisbon');
  assert.equal(getPersistedPlayerTimeZone(playerId), 'Europe/Lisbon');

  let state = createDefaultSaveData(playerId);
  const startMs = Date.parse('2026-05-14T18:00:00Z');
  state = runFreeReadingSession(state, {
    startMs,
    durationMs: 15 * MIN,
    timeZone: 'Europe/Lisbon',
  });
  saveGameData(state);
  syncArchivedReadingSessions(playerId, state.missionHistory, 'Europe/Lisbon');

  // Simulate reload
  const reloaded = loadGameSave(playerId);
  const reloadedArchive = loadArchivedReadingSessions(playerId);
  const reloadedTz = getPersistedPlayerTimeZone(playerId);
  const streak = computeReadingStreak({
    missionHistory: reloaded.missionHistory,
    archivedSessions: reloadedArchive,
    timeZone: reloadedTz,
    nowMs: startMs + 30 * MIN,
  });

  assert.equal(streak.currentStreak, 1);
  assert.equal(streak.todayEffectiveMinutes, 15);
  assert.equal(reloadedArchive.length, 1);

  // Explicit reset clears archive too
  clearGameSave(playerId);
  assert.equal(loadArchivedReadingSessions(playerId).length, 0);
  clearArchivedReadingSessions(playerId);
});

// 15. Offline session and subsequent Firestore v6 payload sync passes existing firestore.rules with ZERO rule changes
test('15. Offline session synced to Firestore passes existing v6 firestore.rules audit with zero rules changes', () => {
  const uid = 'uid_offline_sync';
  const tz = 'America/Sao_Paulo';
  let state = createDefaultSaveData(uid);
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-15T14:00:00Z'),
    durationMs: 12 * MIN,
    timeZone: tz,
  });

  const serverTs = { __isTimestamp: true, ms: Date.parse('2026-05-15T14:30:00Z') };
  const payload = buildUserCloudPayload({
    user: {
      uid,
      displayName: 'Leitor Offline',
      photoURL: null,
    },
    saveData: state,
    revision: 1,
    migratedFromLocal: false,
  });
  const createDoc = {
    ...payload,
    createdAt: serverTs,
    updatedAt: serverTs,
  } as unknown as Record<string, unknown>;

  const createAudit = auditFirestoreUserDocRules({
    op: 'create',
    userId: uid,
    auth: { uid, emailVerified: true },
    incoming: createDoc,
    incomingCreatedAtIsServerTime: true,
    incomingUpdatedAtIsServerTime: true,
  });
  assert.equal(
    createAudit.allowed,
    true,
    `Expected create Firestore rules audit to pass, failed checks: ${createAudit.failedChecks.join(', ')}`
  );
  assert.equal(
    payload.saveData.missionHistory[0]?.completedTimeZone,
    'America/Sao_Paulo'
  );
  assert.equal(payload.saveData.missionHistory[0]?.completedDateKey, '2026-05-15');

  // Offline second session synced later as revision 2 (update)
  const stateAfterOffline = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-16T14:00:00Z'),
    durationMs: 11 * MIN,
    timeZone: tz,
  });
  const updateServerTs = {
    __isTimestamp: true,
    ms: Date.parse('2026-05-16T14:30:00Z'),
  };
  const updatePayload = buildUserCloudPayload({
    user: {
      uid,
      displayName: 'Leitor Offline',
      photoURL: null,
    },
    saveData: stateAfterOffline,
    revision: 2,
    migratedFromLocal: false,
  });
  const updateDoc = {
    ...updatePayload,
    createdAt: serverTs,
    updatedAt: updateServerTs,
  } as unknown as Record<string, unknown>;

  const updateAudit = auditFirestoreUserDocRules({
    op: 'update',
    userId: uid,
    auth: { uid, emailVerified: true },
    existing: createDoc,
    incoming: updateDoc,
    incomingCreatedAtIsServerTime: false,
    incomingUpdatedAtIsServerTime: true,
  });
  assert.equal(
    updateAudit.allowed,
    true,
    `Expected update Firestore rules audit to pass, failed checks: ${updateAudit.failedChecks.join(', ')}`
  );
});

// 16. Cross-device merge combines sessions without duplicating minutes
test('16. Cross-device merge combines distinct sessions from two devices without duplicating shared ones', () => {
  const uid = 'uid_cross_device';
  const tz = 'America/Sao_Paulo';
  const base = createDefaultSaveData(uid);

  // Device A reads 10m on May 16
  const deviceA = runFreeReadingSession(base, {
    startMs: Date.parse('2026-05-16T13:00:00Z'),
    durationMs: 10 * MIN,
    timeZone: tz,
  });

  // Device B reads 12m later on May 16 (different session ID)
  const deviceB = runFreeReadingSession(base, {
    startMs: Date.parse('2026-05-16T17:00:00Z'),
    durationMs: 12 * MIN,
    timeZone: tz,
  });

  const merged = mergeLocalAndCloudSaves(deviceA, deviceB, uid);
  const streak = computeReadingStreak({
    missionHistory: merged.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-16T18:00:00Z'),
  });
  assert.equal(streak.todayEffectiveMinutes, 22);
  assert.equal(streak.todayGoalMet, true);
  assert.equal(streak.currentStreak, 1);

  // Re-merging identical saves again must NOT double minutes
  const reMerged = mergeLocalAndCloudSaves(merged, deviceA, uid);
  const streakAfterReMerge = computeReadingStreak({
    missionHistory: reMerged.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-16T18:00:00Z'),
  });
  assert.equal(streakAfterReMerge.todayEffectiveMinutes, 22);
});

// 17. Legacy backup import & unreliable zero-ms legacy entries do not invent history
test('17. Legacy backup import preserves valid past sessions and refuses to invent history for zero-ms legacy records', () => {
  const tz = 'America/Sao_Paulo';
  const base = createDefaultSaveData('legacy_user');
  const legacyValid: ActiveMission = {
    id: 'legacy_valid_1',
    mode: 'roulette',
    category: 'focus_challenge',
    title: 'Leitura Antiga',
    prompt: 'Leia 15 minutos',
    durationMinutes: 15,
    rewardSteps: 2,
    status: 'completed',
    accumulatedElapsedMs: 15 * MIN,
    lastResumedAtMs: null,
    isRewardedDaily: true,
    createdAt: '2026-05-08T14:00:00.000Z',
    completedAt: '2026-05-08T14:15:00.000Z',
  };
  const legacyUnreliableZeroMs: ActiveMission = {
    id: 'legacy_zero_1',
    mode: 'roulette',
    category: 'focus_challenge',
    title: 'Registro muito antigo sem tempo',
    prompt: 'Leia',
    durationMinutes: 15,
    rewardSteps: 1,
    status: 'completed',
    accumulatedElapsedMs: 0,
    lastResumedAtMs: null,
    isRewardedDaily: true,
    createdAt: '2026-05-07T14:00:00.000Z',
    completedAt: '2026-05-07T14:15:00.000Z',
  };

  const withLegacy: GameSaveData = {
    ...base,
    missionHistory: [legacyValid, legacyUnreliableZeroMs],
  };

  const exported = exportSaveAsJson(withLegacy);
  const imported = parseImportedSave(exported);
  assert.ok(imported);
  assert.equal(imported.missionHistory.length, 2); // Old records preserved, never deleted

  const streak = computeReadingStreak({
    missionHistory: imported.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-08T18:00:00Z'),
  });
  assert.equal(streak.totalCompletedDays, 1); // Only May 8 valid session counted
  assert.equal(streak.daysByKey['2026-05-07'], undefined); // Did NOT invent May 7
  assert.equal(streak.hasLegacySessionsWithoutReliableTime, true);
});

// 18. Absence of minute duplication across missionHistory + local archive + repeated calls
test('18. Same session in both missionHistory and local archive is never double-counted', () => {
  const tz = 'America/Sao_Paulo';
  const startMs = Date.parse('2026-05-18T14:00:00Z');
  let state = createDefaultSaveData('reader_dedup');
  state = runFreeReadingSession(state, {
    startMs,
    durationMs: 12 * MIN,
    timeZone: tz,
  });

  const archived = extractArchivedSessionsFromHistory(state.missionHistory, tz);
  // Pass same session in BOTH missionHistory and duplicated twice in archivedSessions
  const streak = computeReadingStreak({
    missionHistory: state.missionHistory,
    archivedSessions: [...archived, ...archived],
    timeZone: tz,
    nowMs: startMs + 20 * MIN,
  });

  assert.equal(streak.todayEffectiveMinutes, 12); // Strictly 12, NEVER 24 or 36!
  assert.equal(streak.todayGoalMet, true);
  assert.equal(streak.validSessionsCount, 1);
});

// 19. Preservation of Journey rewards (no extra steps, spins, Bingo stamps, or Epics)
test('19. Streaks grant zero extra board steps, Bingo stamps, or reward ledger mutations', () => {
  const tz = 'America/Sao_Paulo';
  let state = createDefaultSaveData('reader_rewards');
  state = addBook(state, {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 656,
    status: 'reading',
    personalReward: '',
  });
  // Exhaust daily quota before running a valid 12-min session -> fulfills streak with 0 board steps
  state = {
    ...state,
    dailyProgress: {
      dateKey: getLocalDateKey(),
      rewardedQuickMissionsCount: state.profile.dailyQuickMissionLimit,
    },
  };

  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-19T13:00:00Z'),
    durationMs: 12 * MIN,
    timeZone: tz,
    bookId: state.books[0]?.id,
  });

  const beforeSteps = state.board.totalSteps;
  const beforeLedger = state.rewardLedger.length;
  const beforeMarkedBingo = state.bingo.cells.filter((c) => c.marked).length;

  const streak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-19T17:00:00Z'),
  });

  assert.equal(streak.todayGoalMet, true);
  assert.equal(streak.currentStreak, 1);
  assert.equal(beforeSteps, 0);
  assert.equal(beforeLedger, 0);
  assert.equal(beforeMarkedBingo, 0);
});

// 20. Preservation of Multiplayer E3A privacy + clean Focused Reading Mode + future-date guard + calendar grid
test('20. Multiplayer E3A stays private, ReadingModeView stays distraction-free, future dates are rejected, and calendar renders accurately', () => {
  const tz = 'America/Sao_Paulo';
  let state = createDefaultSaveData('reader_e3a');
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-20T14:00:00Z'),
    durationMs: 15 * MIN,
    timeZone: tz,
  });

  // E3A shared snapshot must NEVER leak streak or missionHistory
  const shared = buildSharedProgressSnapshotFromSave(state) as unknown as Record<
    string,
    unknown
  >;
  assert.deepEqual(
    Object.keys(shared).sort(),
    ['currentTile', 'lapsCompleted', 'pawnId', 'routeVersion', 'totalSteps']
  );

  // ReadingModeView must remain completely free of streak clutter/animations
  const readingModeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ReadingModeView.tsx'),
    'utf8'
  );
  assert.equal(readingModeSrc.includes('ReadingStreak'), false);
  assert.equal(readingModeSrc.includes('Ofensiva'), false);

  // Future-dated session (> 5 min ahead of nowMs) is rejected
  const futureSession: ActiveMission = {
    id: 'future_fake_1',
    mode: 'free_reading',
    category: 'free_reading',
    title: 'Sessão futura',
    prompt: '',
    durationMinutes: 20,
    rewardSteps: 0,
    status: 'completed',
    accumulatedElapsedMs: 20 * MIN,
    lastResumedAtMs: null,
    isRewardedDaily: false,
    createdAt: '2026-05-25T14:00:00.000Z',
    completedAt: '2026-05-25T14:20:00.000Z',
    completedTimeZone: tz,
    completedDateKey: '2026-05-25',
  };
  const streakWithFuture = computeReadingStreak({
    missionHistory: [futureSession, ...state.missionHistory],
    timeZone: tz,
    nowMs: Date.parse('2026-05-20T16:00:00Z'),
  });
  assert.equal(streakWithFuture.excludedFutureSessionsCount, 1);
  assert.equal(streakWithFuture.totalCompletedDays, 1);

  // Monthly calendar grid accurately distinguishes completed, partial, none, and today
  const grid = buildMonthCalendarGrid({
    year: 2026,
    monthIndex0: 4, // May
    daysByKey: streakWithFuture.daysByKey,
    todayKey: formatDateKeyInTimeZone(Date.parse('2026-05-20T16:00:00Z'), tz),
  });
  assert.equal(grid.label, 'Maio de 2026');
  assert.equal(grid.completedDaysInMonth, 1);
  assert.equal(grid.totalMinutesInMonth, 15);
  const may20 = grid.cells.find((c) => c.dateKey === '2026-05-20');
  assert.equal(may20?.status, 'completed');
  assert.equal(may20?.isToday, true);
  assert.equal(DAILY_STREAK_GOAL_MINUTES, 10);
});

// 21. Rescued & frozen protected days chain prior streak + today cleanly without duplication
test('21. Protected rescuedDateKeys & frozenDateKeys chain prior streak + today without duplicating or fabricating days', () => {
  const tz = 'UTC';
  let state = createDefaultSaveData('reader_rescue_chain');

  // Prior streak: May 6, 7, 8 (3 days) -> missed May 9 -> completed May 10 (today)
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-06T12:00:00Z'),
    durationMs: 15 * MIN,
    timeZone: tz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-07T12:00:00Z'),
    durationMs: 15 * MIN,
    timeZone: tz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-08T12:00:00Z'),
    durationMs: 15 * MIN,
    timeZone: tz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-10T12:00:00Z'),
    durationMs: 15 * MIN,
    timeZone: tz,
  });

  const nowMay10 = Date.parse('2026-05-10T18:00:00Z');

  // Without rescue, May 9 gap splits the chain (current = 1, longest = 3)
  const unbrokenMissing = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: nowMay10,
  });
  assert.equal(unbrokenMissing.currentStreak, 1);
  assert.equal(unbrokenMissing.longestStreak, 3);
  assert.equal(unbrokenMissing.totalCompletedDays, 4);

  // With rescuedDateKeys covering May 9, prior 3 days + May 10 chain to 4 continuous days
  const withRescued = computeReadingStreak({
    missionHistory: state.missionHistory,
    rescuedDateKeys: ['2026-05-09', '2026-05-09'],
    protectedDateKeys: ['2026-05-09'],
    timeZone: tz,
    nowMs: nowMay10,
  });
  assert.equal(withRescued.currentStreak, 4);
  assert.equal(withRescued.longestStreak, 4);
  assert.equal(withRescued.totalCompletedDays, 4);
  assert.equal(withRescued.todayGoalMet, true);
  assert.equal(withRescued.streakState, 'completed_today');
  assert.deepEqual(withRescued.protectedDateKeys, ['2026-05-09']);

  // An isolated rescued/frozen day with zero prior reading NEVER fabricates a streak
  const isolatedOnly = computeReadingStreak({
    missionHistory: [],
    rescuedDateKeys: ['2026-05-09'],
    frozenDateKeys: ['2026-05-08'],
    timeZone: tz,
    nowMs: nowMay10,
  });
  assert.equal(isolatedOnly.currentStreak, 0);
  assert.equal(isolatedOnly.longestStreak, 0);
  assert.equal(isolatedOnly.totalCompletedDays, 0);
  assert.equal(isolatedOnly.streakState, 'inactive');

  assert.equal(formatDateKeyPtBr('2026-05-09'), '09/05/2026');
  assert.equal(formatDateKeyPtBr('invalid'), 'invalid');
});

// 22. Midnight (00h) session crossover preserves prior active streak without duplicating days
test('22. Midnight crossover after active streak bridges previous day without duplicating sessions or minutes', () => {
  const tz = 'America/Sao_Paulo'; // UTC-3
  let state = createDefaultSaveData('reader_midnight_chain');

  // Read May 8 and May 9 normally -> 2-day streak
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-08T18:00:00Z'), // 15:00 BRT May 8
    durationMs: 15 * MIN,
    timeZone: tz,
  });
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-09T18:00:00Z'), // 15:00 BRT May 9
    durationMs: 15 * MIN,
    timeZone: tz,
  });
  // Start reading May 10 at 23:50 BRT (2026-05-11T02:50:00Z), finish May 11 at 00:10 BRT
  state = runFreeReadingSession(state, {
    startMs: Date.parse('2026-05-11T02:50:00Z'),
    durationMs: 20 * MIN,
    timeZone: tz,
  });

  const streak = computeReadingStreak({
    missionHistory: state.missionHistory,
    timeZone: tz,
    nowMs: Date.parse('2026-05-11T03:15:00Z'),
  });

  // Session remains strictly attributed to May 11 (zero duplication on May 10)
  assert.equal(streak.daysByKey['2026-05-10'], undefined);
  assert.equal(streak.daysByKey['2026-05-11']?.totalEffectiveMinutes, 20);
  assert.equal(streak.totalCompletedDays, 3);
  assert.equal(streak.currentStreak, 3);
  assert.equal(streak.longestStreak, 3);
  assert.equal(streak.streakState, 'completed_today');
  assert.deepEqual(streak.midnightBridgedDateKeys, ['2026-05-10']);

  // Archiving preserves the midnight start bridge beyond the 60-session window
  const archived = extractArchivedSessionsFromHistory(state.missionHistory, tz);
  const archivedStreak = computeReadingStreak({
    missionHistory: [],
    archivedSessions: archived,
    timeZone: tz,
    nowMs: Date.parse('2026-05-11T03:15:00Z'),
  });
  assert.equal(archivedStreak.currentStreak, 3);
  assert.equal(archivedStreak.longestStreak, 3);
  assert.deepEqual(archivedStreak.midnightBridgedDateKeys, ['2026-05-10']);
});

