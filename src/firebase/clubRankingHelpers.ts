import {
  addDaysToDateKey,
  computeReadingStreak,
  detectDeviceIanaTimeZone,
  formatDateKeyInTimeZone,
  isValidDateKey,
  isValidIanaTimeZone,
  type ArchivedReadingSession,
} from '@/src/engine/readingStreak';
import type {
  ClubMember,
  ClubMemberRankingSummary,
  ClubRankingCategory,
  ClubRankingRow,
  ClubReadingTimePeriod,
  SharedRankingSnapshot,
} from '@/src/types/club';
import type { GameSaveData, PawnId } from '@/src/types/game';

const PENDING_CLUB_RANKING_KEY_PREFIX = 'lendora_pending_club_ranking_v1';
const WEEK_KEY_REGEX = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;
const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const MAX_WEEKLY_MINUTES = 10_080; // 7 * 24 * 60
export const MAX_MONTHLY_MINUTES = 44_640; // 31 * 24 * 60
export const MAX_HISTORICAL_MINUTES = 5_000_000;
export const MAX_STREAK_DAYS = 10_000;
export const MAX_JOURNEY_STEPS = 1_000_000;
export const MAX_JOURNEY_LAPS = 2_500;
export const MAX_TIMESTAMP_MS = 9_999_999_999_999;

const PT_BR_MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const PT_BR_MONTH_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

function clampNonNegativeInt(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.floor(value)));
}

function defaultTimestampToIso(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) return value;
  return new Date().toISOString();
}

export function isValidWeekKey(value: unknown): value is string {
  return typeof value === 'string' && WEEK_KEY_REGEX.test(value);
}

export function isValidMonthKey(value: unknown): value is string {
  return typeof value === 'string' && MONTH_KEY_REGEX.test(value);
}

/**
 * Computes the ISO-8601 week key (YYYY-Www, Monday..Sunday) from a calendar
 * YYYY-MM-DD key using pure UTC date math so DST transitions never shift weeks.
 */
export function getIsoWeekKeyFromDateKey(dateKey: string): string {
  if (!isValidDateKey(dateKey)) {
    return getIsoWeekKeyFromDateKey(formatDateKeyInTimeZone(Date.now(), 'UTC'));
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dayNum = utc.getUTCDay() || 7; // 1=Mon..7=Sun
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum); // Thursday of the ISO week
  const isoYear = utc.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const weekNo = Math.ceil(((utc.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${String(isoYear).padStart(4, '0')}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Extracts the YYYY-MM month key from a validated YYYY-MM-DD key.
 */
export function getMonthKeyFromDateKey(dateKey: string): string {
  if (!isValidDateKey(dateKey)) {
    return formatDateKeyInTimeZone(Date.now(), 'UTC').slice(0, 7);
  }
  return dateKey.slice(0, 7);
}

/**
 * Returns the Monday..Sunday YYYY-MM-DD bounds for the ISO week containing dateKey.
 */
export function getIsoWeekBoundsFromDateKey(dateKey: string): {
  startKey: string;
  endKey: string;
} {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const dayNum = utc.getUTCDay() || 7; // 1=Mon..7=Sun
  const startKey = addDaysToDateKey(dateKey, -(dayNum - 1));
  const endKey = addDaysToDateKey(startKey, 6);
  return { startKey, endKey };
}

/**
 * Computes the exact UTC epoch millisecond of the last millisecond (23:59:59.999)
 * of a local calendar day (YYYY-MM-DD) in an arbitrary IANA timezone, resilient
 * to all UTC offsets (-12..+14), half-hour offsets, and DST transitions.
 */
export function getEndOfDateKeyUtcMs(dateKey: string, timeZone: string): number {
  if (!isValidDateKey(dateKey)) return 0;
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const [y, m, d] = dateKey.split('-').map(Number);
  const baseUtc = Date.UTC(y, m - 1, d);
  // Search window strictly bracketing every valid timezone offset on Earth
  let lo = baseUtc - 18 * 3_600_000;
  let hi = baseUtc + 42 * 3_600_000;

  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    const keyAtMid = formatDateKeyInTimeZone(mid, safeTz);
    if (keyAtMid <= dateKey) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, Math.min(MAX_TIMESTAMP_MS, lo));
}

/**
 * Formats an effective reading minute total into a concise Portuguese label.
 */
export function formatReadingDurationPtBr(totalMinutes: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalMinutes) ? totalMinutes : 0));
  if (safe < 60) {
    return `${safe} min`;
  }
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${mins}min`;
}

/**
 * Formats a friendly Portuguese label for the current ISO week window.
 */
export function formatWeekRangePtBr(todayKey: string): string {
  const { startKey, endKey } = getIsoWeekBoundsFromDateKey(todayKey);
  const [, sm, sd] = startKey.split('-').map(Number);
  const [, em, ed] = endKey.split('-').map(Number);
  const startMonth = PT_BR_MONTH_SHORT[sm - 1] ?? String(sm);
  const endMonth = PT_BR_MONTH_SHORT[em - 1] ?? String(em);
  if (sm === em) {
    return `${sd} a ${ed} ${endMonth}`;
  }
  return `${sd} ${startMonth} a ${ed} ${endMonth}`;
}

/**
 * Formats a friendly Portuguese label for a YYYY-MM month key.
 */
export function formatMonthLabelPtBr(monthKey: string): string {
  if (!isValidMonthKey(monthKey)) return monthKey;
  const [yStr, mStr] = monthKey.split('-');
  const monthIdx = Number(mStr) - 1;
  const monthName = PT_BR_MONTH_NAMES[monthIdx] ?? mStr;
  return `${monthName} de ${yStr}`;
}

/**
 * Builds the minimal shared ranking snapshot directly from the player's
 * validated reading sessions (reusing computeReadingStreak as the single source
 * of truth!) and accumulated Journey progression (board.totalSteps).
 *
 * Guarantees:
 * - Excludes Demo Mode sessions, paused time, abandoned/incomplete sessions,
 *   duplicate session IDs, zero-time legacy records, and fabricated future timestamps.
 * - Combines Free Reading and Roulette seamlessly.
 * - Never includes detailed session history, book titles, personal rewards, or currentTile.
 */
export function buildSharedRankingSnapshotFromSave(params: {
  saveData: GameSaveData;
  archivedSessions?: ArchivedReadingSession[];
  protectedDateKeys?: readonly string[];
  timeZone: string;
  nowMs?: number;
}): SharedRankingSnapshot {
  const safeTz = isValidIanaTimeZone(params.timeZone)
    ? params.timeZone
    : detectDeviceIanaTimeZone();
  const nowMs =
    typeof params.nowMs === 'number' && Number.isFinite(params.nowMs)
      ? params.nowMs
      : Date.now();

  // Single source of truth: computeReadingStreak already validates, deduplicates by ID,
  // excludes demo/paused/future/unconfirmed sessions, and groups by local completion day.
  const streak = computeReadingStreak({
    missionHistory: params.saveData.missionHistory,
    archivedSessions: params.archivedSessions,
    protectedDateKeys: params.protectedDateKeys
      ? [...params.protectedDateKeys]
      : undefined,
    timeZone: safeTz,
    nowMs,
  });

  const weekKey = getIsoWeekKeyFromDateKey(streak.todayKey);
  const monthKey = getMonthKeyFromDateKey(streak.todayKey);

  let weeklyMs = 0;
  let monthlyMs = 0;
  let totalHistoricalMs = 0;

  for (const dayRecord of Object.values(streak.daysByKey)) {
    if (!dayRecord || dayRecord.totalEffectiveMs <= 0) continue;
    // Never count future days beyond todayKey in historical/period totals
    if (dayRecord.dateKey > streak.todayKey) continue;

    totalHistoricalMs += dayRecord.totalEffectiveMs;
    if (getIsoWeekKeyFromDateKey(dayRecord.dateKey) === weekKey) {
      weeklyMs += dayRecord.totalEffectiveMs;
    }
    if (getMonthKeyFromDateKey(dayRecord.dateKey) === monthKey) {
      monthlyMs += dayRecord.totalEffectiveMs;
    }
  }

  const totalHistoricalMinutes = clampNonNegativeInt(
    Math.floor(totalHistoricalMs / 60_000),
    MAX_HISTORICAL_MINUTES
  );
  const weeklyMinutes = Math.min(
    totalHistoricalMinutes,
    clampNonNegativeInt(Math.floor(weeklyMs / 60_000), MAX_WEEKLY_MINUTES)
  );
  const monthlyMinutes = Math.min(
    totalHistoricalMinutes,
    clampNonNegativeInt(Math.floor(monthlyMs / 60_000), MAX_MONTHLY_MINUTES)
  );
  const hasReliableHistory = streak.validSessionsCount > 0;

  const longestStreak = clampNonNegativeInt(streak.longestStreak, MAX_STREAK_DAYS);
  const currentStreak = Math.min(
    longestStreak,
    clampNonNegativeInt(streak.currentStreak, MAX_STREAK_DAYS)
  );

  let streakValidUntilMs = 0;
  if (currentStreak > 0 && streak.completedDateKeys.length > 0) {
    const isTodayCovered =
      streak.todayGoalMet ||
      Boolean(streak.protectedDateKeys?.includes(streak.todayKey));
    const graceDayKey = isTodayCovered
      ? addDaysToDateKey(streak.todayKey, 1)
      : streak.todayKey;
    streakValidUntilMs = getEndOfDateKeyUtcMs(graceDayKey, safeTz);
  }

  const journeyTotalSteps = clampNonNegativeInt(
    Number(params.saveData.board?.totalSteps ?? 0),
    MAX_JOURNEY_STEPS
  );
  const journeyLapsCompleted = clampNonNegativeInt(
    Number(params.saveData.board?.lapsCompleted ?? 0),
    MAX_JOURNEY_LAPS
  );

  return {
    weekKey,
    weeklyMinutes: hasReliableHistory ? weeklyMinutes : 0,
    monthKey,
    monthlyMinutes: hasReliableHistory ? monthlyMinutes : 0,
    totalHistoricalMinutes: hasReliableHistory ? totalHistoricalMinutes : 0,
    hasReliableHistory,
    currentStreak,
    longestStreak,
    streakValidUntilMs: currentStreak > 0 ? streakValidUntilMs : 0,
    journeyTotalSteps,
    journeyLapsCompleted,
  };
}

/**
 * Deterministic fingerprint used to avoid redundant Firestore writes on unrelated
 * edits (e.g., library book ratings, timer ticks before completion, UI toggles).
 */
export function getSharedRankingFingerprint(
  snapshot: SharedRankingSnapshot
): string {
  return [
    snapshot.weekKey,
    snapshot.weeklyMinutes,
    snapshot.monthKey,
    snapshot.monthlyMinutes,
    snapshot.totalHistoricalMinutes,
    snapshot.hasReliableHistory ? '1' : '0',
    snapshot.currentStreak,
    snapshot.longestStreak,
    snapshot.streakValidUntilMs,
    snapshot.journeyTotalSteps,
    snapshot.journeyLapsCompleted,
  ].join('|');
}

export function hasSharedRankingChanged(
  remote: SharedRankingSnapshot | null | undefined,
  local: SharedRankingSnapshot
): boolean {
  if (!remote) return true;
  return getSharedRankingFingerprint(remote) !== getSharedRankingFingerprint(local);
}

/**
 * Safely parses a Firestore document from `clubs/{clubId}/rankings/{uid}`.
 */
export function parseClubRankingDoc(
  uid: string,
  clubId: string,
  raw: Record<string, unknown>,
  timestampToIso: (val: unknown) => string = defaultTimestampToIso
): ClubMemberRankingSummary {
  const fallbackDateKey = formatDateKeyInTimeZone(Date.now(), 'UTC');
  const weekKey = isValidWeekKey(raw.weekKey)
    ? raw.weekKey
    : getIsoWeekKeyFromDateKey(fallbackDateKey);
  const monthKey = isValidMonthKey(raw.monthKey)
    ? raw.monthKey
    : getMonthKeyFromDateKey(fallbackDateKey);

  const hasReliableHistory = Boolean(raw.hasReliableHistory);
  const totalHistoricalMinutes = hasReliableHistory
    ? clampNonNegativeInt(
        Number(raw.totalHistoricalMinutes ?? 0),
        MAX_HISTORICAL_MINUTES
      )
    : 0;
  const weeklyMinutes = hasReliableHistory
    ? Math.min(
        totalHistoricalMinutes,
        clampNonNegativeInt(Number(raw.weeklyMinutes ?? 0), MAX_WEEKLY_MINUTES)
      )
    : 0;
  const monthlyMinutes = hasReliableHistory
    ? Math.min(
        totalHistoricalMinutes,
        clampNonNegativeInt(Number(raw.monthlyMinutes ?? 0), MAX_MONTHLY_MINUTES)
      )
    : 0;

  const longestStreak = clampNonNegativeInt(
    Number(raw.longestStreak ?? 0),
    MAX_STREAK_DAYS
  );
  const currentStreak = Math.min(
    longestStreak,
    clampNonNegativeInt(Number(raw.currentStreak ?? 0), MAX_STREAK_DAYS)
  );
  const streakValidUntilMs =
    currentStreak > 0
      ? clampNonNegativeInt(Number(raw.streakValidUntilMs ?? 0), MAX_TIMESTAMP_MS)
      : 0;

  const journeyTotalSteps = clampNonNegativeInt(
    Number(raw.journeyTotalSteps ?? 0),
    MAX_JOURNEY_STEPS
  );
  const journeyLapsCompleted = clampNonNegativeInt(
    Number(raw.journeyLapsCompleted ?? 0),
    MAX_JOURNEY_LAPS
  );
  const revision = Math.max(
    1,
    clampNonNegativeInt(Number(raw.revision ?? 1), 10_000_000)
  );

  return {
    uid: typeof raw.uid === 'string' && raw.uid.trim() ? raw.uid : uid,
    clubId:
      typeof raw.clubId === 'string' && raw.clubId.trim() ? raw.clubId : clubId,
    weekKey,
    weeklyMinutes,
    monthKey,
    monthlyMinutes,
    totalHistoricalMinutes,
    hasReliableHistory,
    currentStreak,
    longestStreak,
    streakValidUntilMs,
    journeyTotalSteps,
    journeyLapsCompleted,
    revision,
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

/**
 * Prevents stale out-of-order snapshots from overwriting a newer revision.
 */
export function shouldAcceptIncomingRanking(
  current: ClubMemberRankingSummary | undefined,
  incoming: ClubMemberRankingSummary
): boolean {
  if (!current) return true;
  if (incoming.revision > current.revision) return true;
  if (incoming.revision < current.revision) return false;
  return (
    hasSharedRankingChanged(current, incoming) ||
    incoming.updatedAt >= current.updatedAt
  );
}

/**
 * Evaluates a member's effective current streak at `nowMs`, automatically
 * returning 0 once the player's local grace midnight has elapsed (zero Cloud Functions needed).
 */
export function getEffectiveCurrentStreak(
  entry: Pick<SharedRankingSnapshot, 'currentStreak' | 'streakValidUntilMs'>,
  nowMs: number = Date.now()
): number {
  if (entry.currentStreak <= 0 || entry.streakValidUntilMs <= 0) return 0;
  return nowMs <= entry.streakValidUntilMs ? entry.currentStreak : 0;
}

/**
 * Evaluates a member's effective reading minutes for the selected period,
 * automatically returning 0 for week/month periods when the published summary
 * belongs to a previous week or month (zero Cloud Functions needed).
 */
export function getEffectivePeriodMinutes(
  entry: Pick<
    SharedRankingSnapshot,
    | 'weekKey'
    | 'weeklyMinutes'
    | 'monthKey'
    | 'monthlyMinutes'
    | 'totalHistoricalMinutes'
    | 'hasReliableHistory'
  >,
  period: ClubReadingTimePeriod,
  currentWeekKey: string,
  currentMonthKey: string
): number {
  if (!entry.hasReliableHistory) return 0;
  if (period === 'week') {
    return entry.weekKey === currentWeekKey ? entry.weeklyMinutes : 0;
  }
  if (period === 'month') {
    return entry.monthKey === currentMonthKey ? entry.monthlyMinutes : 0;
  }
  return entry.totalHistoricalMinutes;
}

/**
 * Builds the sorted leaderboard rows for the selected Club Ranking category.
 *
 * Security & fairness guarantees:
 * - Strictly includes ONLY active club members (removed/departing members vanish immediately).
 * - Independent of opt-in book sharing (`sharedWithClub`) and private `users/{uid}.saveData`.
 * - Uses standard competition ranking for ties (1, 1, 3) with deterministic tie ordering.
 * - Never exposes exact `currentTile` or private session logs.
 */
export function buildClubRankingRows(params: {
  category: ClubRankingCategory;
  period: ClubReadingTimePeriod;
  currentUserUid: string | null | undefined;
  members: ClubMember[];
  rankingsByUid: Record<string, ClubMemberRankingSummary>;
  currentWeekKey: string;
  currentMonthKey: string;
  nowMs?: number;
}): ClubRankingRow[] {
  const {
    category,
    period,
    currentUserUid,
    members,
    rankingsByUid,
    currentWeekKey,
    currentMonthKey,
    nowMs = Date.now(),
  } = params;

  const participatingMembers = members.filter((m) => m.status === 'active');
  if (participatingMembers.length === 0) return [];

  interface DraftRow {
    uid: string;
    nickname: string;
    pawnId: PawnId;
    role: ClubMember['role'];
    isCurrentUser: boolean;
    primaryValue: number;
    secondarySortValue: number;
    formattedPrimaryValue: string;
    secondaryLabel: string;
    hasPublishedRanking: boolean;
    updatedAt: string | null;
  }

  const drafts: DraftRow[] = participatingMembers.map((member) => {
    const summary = rankingsByUid[member.uid];
    const isCurrentUser = Boolean(currentUserUid && member.uid === currentUserUid);

    if (!summary) {
      return {
        uid: member.uid,
        nickname: member.nickname,
        pawnId: member.pawnId,
        role: member.role,
        isCurrentUser,
        primaryValue: 0,
        secondarySortValue: 0,
        formattedPrimaryValue:
          category === 'reading_time'
            ? '0 min'
            : category === 'streaks'
            ? '0 dias'
            : '0 passos',
        secondaryLabel: 'Aguardando 1ª sincronização',
        hasPublishedRanking: false,
        updatedAt: null,
      };
    }

    if (category === 'reading_time') {
      const minutes = getEffectivePeriodMinutes(
        summary,
        period,
        currentWeekKey,
        currentMonthKey
      );
      let secondaryLabel = '';
      if (!summary.hasReliableHistory) {
        secondaryLabel = 'Sem sessões válidas registradas';
      } else if (period === 'week') {
        secondaryLabel =
          minutes > 0
            ? 'Leitura confirmada na semana'
            : 'Sem sessões nesta semana';
      } else if (period === 'month') {
        secondaryLabel =
          minutes > 0
            ? 'Leitura confirmada no mês'
            : 'Sem sessões neste mês';
      } else {
        secondaryLabel = 'Acumulado histórico confiável';
      }

      return {
        uid: member.uid,
        nickname: member.nickname,
        pawnId: member.pawnId,
        role: member.role,
        isCurrentUser,
        primaryValue: minutes,
        secondarySortValue: summary.totalHistoricalMinutes,
        formattedPrimaryValue: formatReadingDurationPtBr(minutes),
        secondaryLabel,
        hasPublishedRanking: true,
        updatedAt: summary.updatedAt,
      };
    }

    if (category === 'streaks') {
      const effectiveStreak = getEffectiveCurrentStreak(summary, nowMs);
      const record = summary.longestStreak;
      const formattedPrimaryValue =
        effectiveStreak === 1 ? '1 dia' : `${effectiveStreak} dias`;
      let secondaryLabel = '';
      if (effectiveStreak > 0 && record > effectiveStreak) {
        secondaryLabel = `Sequência ativa · Recorde: ${record} ${
          record === 1 ? 'dia' : 'dias'
        }`;
      } else if (effectiveStreak > 0) {
        secondaryLabel =
          record === effectiveStreak && record >= 2
            ? 'No recorde pessoal!'
            : 'Sequência ativa (10+ min/dia)';
      } else if (record > 0) {
        secondaryLabel = `Recorde pessoal: ${record} ${
          record === 1 ? 'dia' : 'dias'
        }`;
      } else {
        secondaryLabel = 'Meta diária: 10 min de leitura';
      }

      return {
        uid: member.uid,
        nickname: member.nickname,
        pawnId: member.pawnId,
        role: member.role,
        isCurrentUser,
        primaryValue: effectiveStreak,
        secondarySortValue: record,
        formattedPrimaryValue,
        secondaryLabel,
        hasPublishedRanking: true,
        updatedAt: summary.updatedAt,
      };
    }

    // Category 3: Journey Evolution (official metric: board.totalSteps)
    const steps = summary.journeyTotalSteps;
    const laps = summary.journeyLapsCompleted;
    const formattedPrimaryValue =
      steps === 1 ? '1 passo' : `${steps.toLocaleString('pt-BR')} passos`;
    const secondaryLabel =
      laps > 0
        ? `${laps} ${laps === 1 ? 'volta concluída' : 'voltas concluídas'} na expedição`
        : steps > 0
        ? '1ª expedição em andamento'
        : 'Expedição ainda não iniciada';

    return {
      uid: member.uid,
      nickname: member.nickname,
      pawnId: member.pawnId,
      role: member.role,
      isCurrentUser,
      primaryValue: steps,
      secondarySortValue: laps,
      formattedPrimaryValue,
      secondaryLabel,
      hasPublishedRanking: true,
      updatedAt: summary.updatedAt,
    };
  });

  // Sort deterministically: primary metric DESC, secondary metric DESC, nickname ASC, uid ASC
  drafts.sort((a, b) => {
    if (b.primaryValue !== a.primaryValue) return b.primaryValue - a.primaryValue;
    if (b.secondarySortValue !== a.secondarySortValue) {
      return b.secondarySortValue - a.secondarySortValue;
    }
    const nameCmp = a.nickname.localeCompare(b.nickname, 'pt-BR', {
      sensitivity: 'base',
    });
    if (nameCmp !== 0) return nameCmp;
    return a.uid.localeCompare(b.uid);
  });

  // Standard competition ranking (1, 1, 3) based strictly on primaryValue
  const countByPrimary = new Map<number, number>();
  for (const row of drafts) {
    countByPrimary.set(
      row.primaryValue,
      (countByPrimary.get(row.primaryValue) ?? 0) + 1
    );
  }

  let currentRank = 1;
  return drafts.map((row, idx) => {
    if (idx > 0 && row.primaryValue !== drafts[idx - 1].primaryValue) {
      currentRank = idx + 1;
    }
    const isTied = (countByPrimary.get(row.primaryValue) ?? 0) > 1;
    return {
      uid: row.uid,
      nickname: row.nickname,
      pawnId: row.pawnId,
      role: row.role,
      isCurrentUser: row.isCurrentUser,
      rank: currentRank,
      isTied,
      primaryValue: row.primaryValue,
      formattedPrimaryValue: row.formattedPrimaryValue,
      secondaryLabel: row.secondaryLabel,
      hasPublishedRanking: row.hasPublishedRanking,
      updatedAt: row.updatedAt,
    };
  });
}

// ============================================================================
// Offline / Reconnection Pending Queue (localStorage-backed, per uid + clubId)
// ============================================================================

export interface PendingClubRankingRecord {
  uid: string;
  clubId: string;
  snapshot: SharedRankingSnapshot;
  queuedAt: string;
}

function getPendingKey(uid: string, clubId: string): string {
  return `${PENDING_CLUB_RANKING_KEY_PREFIX}:${uid}:${clubId}`;
}

export function savePendingClubRankingSync(
  uid: string,
  clubId: string,
  snapshot: SharedRankingSnapshot,
  storage?: Pick<Storage, 'setItem'>
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    const record: PendingClubRankingRecord = {
      uid,
      clubId,
      snapshot,
      queuedAt: new Date().toISOString(),
    };
    target.setItem(getPendingKey(uid, clubId), JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingClubRankingSync(
  uid: string,
  clubId: string,
  storage?: Pick<Storage, 'getItem'>
): PendingClubRankingRecord | null {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return null;
  try {
    const raw = target.getItem(getPendingKey(uid, clubId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingClubRankingRecord>;
    if (
      !parsed ||
      parsed.uid !== uid ||
      parsed.clubId !== clubId ||
      !parsed.snapshot
    ) {
      return null;
    }
    const sanitized = parseClubRankingDoc(
      uid,
      clubId,
      parsed.snapshot as unknown as Record<string, unknown>
    );
    return {
      uid,
      clubId,
      queuedAt:
        typeof parsed.queuedAt === 'string'
          ? parsed.queuedAt
          : new Date().toISOString(),
      snapshot: {
        weekKey: sanitized.weekKey,
        weeklyMinutes: sanitized.weeklyMinutes,
        monthKey: sanitized.monthKey,
        monthlyMinutes: sanitized.monthlyMinutes,
        totalHistoricalMinutes: sanitized.totalHistoricalMinutes,
        hasReliableHistory: sanitized.hasReliableHistory,
        currentStreak: sanitized.currentStreak,
        longestStreak: sanitized.longestStreak,
        streakValidUntilMs: sanitized.streakValidUntilMs,
        journeyTotalSteps: sanitized.journeyTotalSteps,
        journeyLapsCompleted: sanitized.journeyLapsCompleted,
      },
    };
  } catch {
    return null;
  }
}

export function clearPendingClubRankingSync(
  uid: string,
  clubId: string,
  storage?: Pick<Storage, 'removeItem'>
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.removeItem(getPendingKey(uid, clubId));
  } catch {
    // Ignore storage errors
  }
}
