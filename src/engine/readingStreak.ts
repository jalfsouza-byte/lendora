import type { ActiveMission } from '@/src/types/game';

export const DAILY_STREAK_GOAL_MINUTES = 10;
export const DAILY_STREAK_GOAL_MS = DAILY_STREAK_GOAL_MINUTES * 60 * 1000;

/**
 * Small tolerance (5 minutes) for legitimate minor client clock skew without
 * allowing fabricated future-dated completions.
 */
const FUTURE_TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_SINGLE_SESSION_MS = 24 * 60 * 60 * 1000;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type ReadingDayStatus = 'completed' | 'partial' | 'none';

export type ReadingStreakVisualState =
  | 'completed_today'
  | 'at_risk_today'
  | 'in_progress_new'
  | 'inactive';

export interface ArchivedReadingSession {
  id: string;
  completedAt: string;
  completedTimeZone?: string;
  completedDateKey?: string;
  startedDateKey?: string;
  effectiveElapsedMs: number;
  mode: 'free_reading' | 'roulette';
  isDemoMode: boolean;
  clockDriftSuspected?: boolean;
}

export interface ReadingDayRecord {
  dateKey: string;
  totalEffectiveMs: number;
  totalEffectiveMinutes: number;
  sessionCount: number;
  sessionIds: string[];
  goalMet: boolean;
  status: ReadingDayStatus;
}

export interface ReadingStreakSummary {
  timeZone: string;
  todayKey: string;
  currentStreak: number;
  longestStreak: number;
  totalCompletedDays: number;
  todayEffectiveMs: number;
  todayEffectiveMinutes: number;
  todayGoalMet: boolean;
  todayRemainingMs: number;
  todayRemainingMinutes: number;
  todayProgressRatio: number;
  streakState: ReadingStreakVisualState;
  daysByKey: Record<string, ReadingDayRecord>;
  completedDateKeys: string[];
  protectedDateKeys?: string[];
  midnightBridgedDateKeys?: string[];
  earliestDateKey: string | null;
  hasLegacySessionsWithoutReliableTime: boolean;
  excludedFutureSessionsCount: number;
  validSessionsCount: number;
}

export interface CalendarDayCell {
  dateKey: string | null;
  dayOfMonth: number | null;
  status: ReadingDayStatus;
  totalEffectiveMinutes: number;
  sessionCount: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface CalendarMonthGrid {
  year: number;
  monthIndex0: number;
  monthKey: string;
  label: string;
  cells: CalendarDayCell[];
  completedDaysInMonth: number;
  partialDaysInMonth: number;
  totalMinutesInMonth: number;
}

/**
 * Checks whether a string is a valid IANA time zone supported by the runtime.
 */
export function isValidIanaTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Detects the current runtime's IANA time zone safely (never hardcodes Brasília).
 */
export function detectDeviceIanaTimeZone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidIanaTimeZone(resolved)) {
      return resolved;
    }
  } catch {
    // Fallback to UTC below
  }
  return 'UTC';
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_REGEX.test(value)) return false;
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

/**
 * Formats a UTC epoch timestamp (ms) into an exact local YYYY-MM-DD key
 * in the specified IANA time zone, resilient to DST transitions and locale formats.
 */
export function formatDateKeyInTimeZone(
  timestampMs: number,
  timeZone: string
): string {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : 'UTC';
  const safeMs = Number.isFinite(timestampMs) ? timestampMs : Date.now();
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date(safeMs));
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/**
 * Adds or subtracts whole calendar days on a YYYY-MM-DD key using UTC calendar
 * math so DST 23h/25h days never cause off-by-one errors.
 */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const ny = utc.getUTCFullYear();
  const nm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(utc.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

/**
 * Returns the signed calendar day difference (laterKey - earlierKey).
 */
export function diffDateKeysInDays(
  laterKey: string,
  earlierKey: string
): number {
  const [y1, m1, d1] = laterKey.split('-').map(Number);
  const [y2, m2, d2] = earlierKey.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc1 - utc2) / 86_400_000);
}

/**
 * Formats a YYYY-MM-DD key into a friendly Brazilian date (DD/MM/YYYY).
 * Falls back safely to the original string if malformed.
 */
export function formatDateKeyPtBr(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [year, month, day] = dateKey.split('-');
  return `${day}/${month}/${year}`;
}

const MAX_MIDNIGHT_CROSSOVER_SPAN_MS = 12 * 60 * 60 * 1000;

/**
 * Resolves the local start date key of a completed session strictly when it
 * legitimately started on the previous calendar day and crossed midnight (00h)
 * into `completedDateKey` within a bounded single-session span.
 */
function resolveMidnightCrossoverStartDateKey(params: {
  session: ActiveMission;
  completedAtMs: number;
  completedDateKey: string;
  timeZone: string;
}): string | undefined {
  const { session, completedAtMs, completedDateKey, timeZone } = params;
  const startedAtMs =
    typeof session.sessionIntegrity?.startedAtMs === 'number' &&
    Number.isFinite(session.sessionIntegrity.startedAtMs)
      ? session.sessionIntegrity.startedAtMs
      : Array.isArray(session.sessionIntegrity?.segments) &&
        typeof session.sessionIntegrity.segments[0]?.startedAtMs === 'number' &&
        Number.isFinite(session.sessionIntegrity.segments[0].startedAtMs)
      ? session.sessionIntegrity.segments[0].startedAtMs
      : typeof session.createdAt === 'string' && session.createdAt
      ? Date.parse(session.createdAt)
      : NaN;

  if (!Number.isFinite(startedAtMs)) return undefined;
  const spanMs = completedAtMs - startedAtMs;
  if (spanMs <= 0 || spanMs > MAX_MIDNIGHT_CROSSOVER_SPAN_MS) return undefined;

  const startDateKey = formatDateKeyInTimeZone(startedAtMs, timeZone);
  const expectedPrevKey = addDaysToDateKey(completedDateKey, -1);
  return startDateKey === expectedPrevKey ? startDateKey : undefined;
}

/**
 * Extracts reliable effective reading milliseconds from a completed session,
 * strictly excluding paused intervals and never inventing time for zero-ms records.
 */
export function resolveSessionEffectiveMs(session: ActiveMission): number {
  const integrity = session.sessionIntegrity;
  const rawAccumulated =
    Number.isFinite(session.accumulatedElapsedMs) &&
    session.accumulatedElapsedMs > 0
      ? Math.floor(session.accumulatedElapsedMs)
      : 0;

  if (integrity) {
    const integrityMs =
      Number.isFinite(integrity.effectiveElapsedMs) &&
      integrity.effectiveElapsedMs > 0
        ? Math.floor(integrity.effectiveElapsedMs)
        : rawAccumulated;

    // If client clock drift was suspected during the session, clamp to the sum of
    // trusted monotonic segments when available.
    if (
      integrity.clientClockDriftSuspected &&
      Array.isArray(integrity.segments) &&
      integrity.segments.length > 0
    ) {
      const segSum = integrity.segments.reduce((sum, seg) => {
        const dur =
          Number.isFinite(seg.durationMs) && seg.durationMs > 0
            ? Math.floor(seg.durationMs)
            : 0;
        return sum + dur;
      }, 0);
      return Math.min(MAX_SINGLE_SESSION_MS, Math.min(integrityMs, segSum));
    }

    return Math.min(MAX_SINGLE_SESSION_MS, integrityMs);
  }

  return Math.min(MAX_SINGLE_SESSION_MS, rawAccumulated);
}

/**
 * Converts completed real sessions from missionHistory into compact, idempotent
 * archive entries (used to preserve local history beyond the 60-session cloud window).
 */
export function extractArchivedSessionsFromHistory(
  missionHistory: ActiveMission[],
  fallbackTimeZone: string
): ArchivedReadingSession[] {
  const safeTz = isValidIanaTimeZone(fallbackTimeZone)
    ? fallbackTimeZone
    : 'UTC';
  const out: ArchivedReadingSession[] = [];

  for (const m of missionHistory) {
    if (!m || typeof m.id !== 'string' || !m.id) continue;
    if (m.status !== 'completed') continue;
    if (m.isDemoMode) continue;

    const completedAtIso =
      typeof m.completedAt === 'string' && m.completedAt
        ? m.completedAt
        : typeof m.sessionIntegrity?.endedAtMs === 'number'
        ? new Date(m.sessionIntegrity.endedAtMs).toISOString()
        : '';
    if (!completedAtIso) continue;
    const parsedMs = Date.parse(completedAtIso);
    if (!Number.isFinite(parsedMs)) continue;

    const effectiveMs = resolveSessionEffectiveMs(m);
    // Sessions under 10 effective minutes never count as valid reading sessions
    if (effectiveMs < DAILY_STREAK_GOAL_MS) continue;

    const sessionTz = isValidIanaTimeZone(m.completedTimeZone)
      ? m.completedTimeZone
      : safeTz;
    const dateKey = isValidDateKey(m.completedDateKey)
      ? m.completedDateKey
      : formatDateKeyInTimeZone(parsedMs, sessionTz);
    const startedDateKey = resolveMidnightCrossoverStartDateKey({
      session: m,
      completedAtMs: parsedMs,
      completedDateKey: dateKey,
      timeZone: sessionTz,
    });

    out.push({
      id: m.id,
      completedAt: completedAtIso,
      completedTimeZone: sessionTz,
      completedDateKey: dateKey,
      ...(startedDateKey ? { startedDateKey } : {}),
      effectiveElapsedMs: effectiveMs,
      mode: m.mode === 'free_reading' ? 'free_reading' : 'roulette',
      isDemoMode: false,
      ...(m.sessionIntegrity?.clientClockDriftSuspected
        ? { clockDriftSuspected: true }
        : {}),
    });
  }

  return out;
}

/**
 * Pure, deterministic Reading Streak computation derived directly from persisted
 * completed sessions (deduplicated by stable session ID).
 *
 * Rules:
 * - Minimum valid reading session: >= 10 effective minutes (600,000 ms). Individual
 *   sessions below 10 effective minutes are excluded from both archival and streak totals.
 * - Daily goal: >= 10 effective minutes (600,000 ms) from valid completed sessions
 *   attributed to the same local completion day (Free Reading + Roulette, with or without book).
 * - Excludes Demo Mode sessions, incomplete/abandoned sessions, paused time, unreliable
 *   zero-time legacy entries, and future-dated completions beyond clock tolerance.
 * - Does NOT prematurely reset an active streak on a new day while today is still in progress.
 * - Preserves longest historical streak even after a break.
 */
export function computeReadingStreak(params: {
  missionHistory: ActiveMission[];
  archivedSessions?: ArchivedReadingSession[];
  protectedDateKeys?: string[];
  frozenDateKeys?: string[];
  rescuedDateKeys?: string[];
  timeZone: string;
  nowMs?: number;
}): ReadingStreakSummary {
  const safeTz = isValidIanaTimeZone(params.timeZone)
    ? params.timeZone
    : detectDeviceIanaTimeZone();
  const nowMs =
    typeof params.nowMs === 'number' && Number.isFinite(params.nowMs)
      ? params.nowMs
      : Date.now();
  const todayKey = formatDateKeyInTimeZone(nowMs, safeTz);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  const seenSessionIds = new Set<string>();
  const dayAccumulator = new Map<
    string,
    { totalEffectiveMs: number; sessionIds: string[] }
  >();
  const rawMidnightBridgeCandidates = new Set<string>();

  let hasLegacySessionsWithoutReliableTime = false;
  let excludedFutureSessionsCount = 0;
  let validSessionsCount = 0;

  const ingestCandidate = (candidate: {
    id: string;
    completedAtMs: number | null;
    storedDateKey?: string;
    storedStartedDateKey?: string;
    storedTimeZone?: string;
    effectiveMs: number;
    isDemoMode: boolean;
  }) => {
    if (!candidate.id || seenSessionIds.has(candidate.id)) return;
    seenSessionIds.add(candidate.id);

    if (candidate.isDemoMode) return;

    if (
      candidate.completedAtMs === null ||
      !Number.isFinite(candidate.completedAtMs) ||
      candidate.effectiveMs <= 0
    ) {
      hasLegacySessionsWithoutReliableTime = true;
      return;
    }

    // Sessions under 10 effective minutes do not count toward daily reading streaks
    if (candidate.effectiveMs < DAILY_STREAK_GOAL_MS) {
      return;
    }

    // Reject fabricated future timestamps beyond minor clock skew tolerance
    if (candidate.completedAtMs > nowMs + FUTURE_TIMESTAMP_TOLERANCE_MS) {
      excludedFutureSessionsCount += 1;
      return;
    }

    // Attribute session strictly to ONE local day: its completion day.
    // Prefer the stable dateKey captured in the player's IANA timezone when completed
    // so traveling across timezones never duplicates or scrambles past completed days.
    const dayKey = isValidDateKey(candidate.storedDateKey)
      ? candidate.storedDateKey
      : formatDateKeyInTimeZone(
          candidate.completedAtMs,
          isValidIanaTimeZone(candidate.storedTimeZone)
            ? candidate.storedTimeZone
            : safeTz
        );

    // Extra guard against future date keys created via timezone spoofing
    if (diffDateKeysInDays(dayKey, todayKey) > 1) {
      excludedFutureSessionsCount += 1;
      return;
    }

    validSessionsCount += 1;
    const existing = dayAccumulator.get(dayKey) ?? {
      totalEffectiveMs: 0,
      sessionIds: [],
    };
    existing.totalEffectiveMs += candidate.effectiveMs;
    existing.sessionIds.push(candidate.id);
    dayAccumulator.set(dayKey, existing);

    // If a valid completed session genuinely started right before midnight (00h)
    // and finished after 00h on `dayKey`, record `prevDayKey` as a zero-weight
    // continuity bridge so the prior streak is not unfairly broken by reading past 00h.
    if (
      isValidDateKey(candidate.storedStartedDateKey) &&
      candidate.storedStartedDateKey === addDaysToDateKey(dayKey, -1)
    ) {
      rawMidnightBridgeCandidates.add(candidate.storedStartedDateKey);
    }
  };

  // 1. Primary source of truth: persisted missionHistory (synced across devices)
  for (const m of params.missionHistory || []) {
    if (!m || m.status !== 'completed') continue;
    if (m.isDemoMode) continue;

    const completedAtMs =
      typeof m.completedAt === 'string' && m.completedAt
        ? Date.parse(m.completedAt)
        : typeof m.sessionIntegrity?.endedAtMs === 'number'
        ? m.sessionIntegrity.endedAtMs
        : null;

    const sessionTz = isValidIanaTimeZone(m.completedTimeZone)
      ? m.completedTimeZone
      : safeTz;
    const resolvedDayKey = isValidDateKey(m.completedDateKey)
      ? m.completedDateKey
      : completedAtMs !== null && Number.isFinite(completedAtMs)
      ? formatDateKeyInTimeZone(completedAtMs, sessionTz)
      : undefined;
    const startedDateKey =
      resolvedDayKey && completedAtMs !== null && Number.isFinite(completedAtMs)
        ? resolveMidnightCrossoverStartDateKey({
            session: m,
            completedAtMs,
            completedDateKey: resolvedDayKey,
            timeZone: sessionTz,
          })
        : undefined;

    ingestCandidate({
      id: m.id,
      completedAtMs:
        completedAtMs !== null && Number.isFinite(completedAtMs)
          ? completedAtMs
          : null,
      storedDateKey: m.completedDateKey,
      storedStartedDateKey: startedDateKey,
      storedTimeZone: m.completedTimeZone,
      effectiveMs: resolveSessionEffectiveMs(m),
      isDemoMode: Boolean(m.isDemoMode),
    });
  }

  // 2. Optional local archive for sessions older than the 60-session cloud window (deduplicated by ID)
  for (const archived of params.archivedSessions || []) {
    if (!archived || archived.isDemoMode) continue;
    const parsedMs = Date.parse(archived.completedAt);
    ingestCandidate({
      id: archived.id,
      completedAtMs: Number.isFinite(parsedMs) ? parsedMs : null,
      storedDateKey: archived.completedDateKey,
      storedStartedDateKey: archived.startedDateKey,
      storedTimeZone: archived.completedTimeZone,
      effectiveMs:
        Number.isFinite(archived.effectiveElapsedMs) &&
        archived.effectiveElapsedMs > 0
          ? Math.min(MAX_SINGLE_SESSION_MS, Math.floor(archived.effectiveElapsedMs))
          : 0,
      isDemoMode: Boolean(archived.isDemoMode),
    });
  }

  // Build normalized day map
  const daysByKey: Record<string, ReadingDayRecord> = {};
  const allDateKeys = Array.from(dayAccumulator.keys()).sort();
  const completedDateKeys: string[] = [];

  for (const dateKey of allDateKeys) {
    const acc = dayAccumulator.get(dateKey)!;
    const totalEffectiveMinutes = Math.floor(acc.totalEffectiveMs / 60_000);
    const goalMet = acc.totalEffectiveMs >= DAILY_STREAK_GOAL_MS;
    const status: ReadingDayStatus = goalMet
      ? 'completed'
      : acc.totalEffectiveMs > 0
      ? 'partial'
      : 'none';

    daysByKey[dateKey] = {
      dateKey,
      totalEffectiveMs: acc.totalEffectiveMs,
      totalEffectiveMinutes,
      sessionCount: acc.sessionIds.length,
      sessionIds: acc.sessionIds,
      goalMet,
      status,
    };

    if (goalMet && dateKey <= todayKey) {
      completedDateKeys.push(dateKey);
    }
  }

  const completedSet = new Set(completedDateKeys);
  const protectedSet = new Set(
    [
      ...(params.protectedDateKeys || []),
      ...(params.frozenDateKeys || []),
      ...(params.rescuedDateKeys || []),
    ].filter((k) => isValidDateKey(k) && k <= todayKey && !completedSet.has(k))
  );
  const midnightBridgedSet = new Set(
    Array.from(rawMidnightBridgeCandidates).filter(
      (k) => isValidDateKey(k) && k <= todayKey && !completedSet.has(k)
    )
  );
  const bridgeSet = new Set([
    ...Array.from(protectedSet),
    ...Array.from(midnightBridgedSet),
  ]);

  // Compute longest historical streak across completed dates, allowing protected
  // (Streak Freeze / 24h Rescue) and midnight-crossover days to bridge gaps cleanly
  // without duplicating days or fabricating extra streak counts.
  const chainDateKeys = Array.from(
    new Set([...completedDateKeys, ...Array.from(bridgeSet)])
  ).sort();

  let longestStreak = 0;
  let runningBest = 0;
  for (let i = 0; i < chainDateKeys.length; i++) {
    const dateKey = chainDateKeys[i];
    const isConsecutive =
      i > 0 && diffDateKeysInDays(dateKey, chainDateKeys[i - 1]) === 1;
    if (!isConsecutive) {
      runningBest = 0;
    }
    if (completedSet.has(dateKey)) {
      runningBest += 1;
      if (runningBest > longestStreak) {
        longestStreak = runningBest;
      }
    }
  }

  const todayRecord = daysByKey[todayKey];
  const todayEffectiveMs = todayRecord?.totalEffectiveMs ?? 0;
  const todayEffectiveMinutes = Math.floor(todayEffectiveMs / 60_000);
  const todayGoalMet = Boolean(todayRecord?.goalMet);
  const todayRemainingMs = Math.max(0, DAILY_STREAK_GOAL_MS - todayEffectiveMs);
  const todayRemainingMinutes =
    todayRemainingMs === 0 ? 0 : Math.ceil(todayRemainingMs / 60_000);
  const todayProgressRatio = Math.min(
    1,
    Math.max(0, todayEffectiveMs / DAILY_STREAK_GOAL_MS)
  );

  // Helper to walk backwards across consecutive completed or bridged days
  const countStreakEndingAt = (startKey: string): number => {
    let count = 0;
    let cursor = startKey;
    while (completedSet.has(cursor) || bridgeSet.has(cursor)) {
      if (completedSet.has(cursor)) {
        count += 1;
      }
      cursor = addDaysToDateKey(cursor, -1);
    }
    return count;
  };

  // Compute current streak WITHOUT prematurely zeroing when today hasn't ended yet
  let currentStreak = 0;
  let streakState: ReadingStreakVisualState = 'inactive';

  if (completedSet.has(todayKey)) {
    currentStreak = countStreakEndingAt(todayKey);
    streakState = 'completed_today';
  } else if (completedSet.has(yesterdayKey) || bridgeSet.has(yesterdayKey)) {
    currentStreak = countStreakEndingAt(yesterdayKey);
    streakState =
      currentStreak > 0
        ? 'at_risk_today'
        : todayEffectiveMs > 0
        ? 'in_progress_new'
        : 'inactive';
  } else {
    currentStreak = 0;
    streakState = todayEffectiveMs > 0 ? 'in_progress_new' : 'inactive';
  }

  if (currentStreak > longestStreak) {
    longestStreak = currentStreak;
  }

  return {
    timeZone: safeTz,
    todayKey,
    currentStreak,
    longestStreak,
    totalCompletedDays: completedDateKeys.length,
    todayEffectiveMs,
    todayEffectiveMinutes,
    todayGoalMet,
    todayRemainingMs,
    todayRemainingMinutes,
    todayProgressRatio,
    streakState,
    daysByKey,
    completedDateKeys,
    protectedDateKeys: Array.from(protectedSet).sort(),
    midnightBridgedDateKeys: Array.from(midnightBridgedSet).sort(),
    earliestDateKey: allDateKeys.length > 0 ? allDateKeys[0] : null,
    hasLegacySessionsWithoutReliableTime,
    excludedFutureSessionsCount,
    validSessionsCount,
  };
}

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

/**
 * Builds a compact 7-column monthly calendar grid (Sunday..Saturday)
 * for visualizing completed, partial, and empty reading days.
 */
export function buildMonthCalendarGrid(params: {
  year: number;
  monthIndex0: number;
  daysByKey: Record<string, ReadingDayRecord>;
  todayKey: string;
}): CalendarMonthGrid {
  const { year, monthIndex0, daysByKey, todayKey } = params;
  const firstDayUtc = new Date(Date.UTC(year, monthIndex0, 1));
  const leadingEmptyDays = firstDayUtc.getUTCDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const monthStr = String(monthIndex0 + 1).padStart(2, '0');
  const monthKey = `${year}-${monthStr}`;
  const label = `${PT_BR_MONTH_NAMES[monthIndex0] ?? monthStr} de ${year}`;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < leadingEmptyDays; i++) {
    cells.push({
      dateKey: null,
      dayOfMonth: null,
      status: 'none',
      totalEffectiveMinutes: 0,
      sessionCount: 0,
      isToday: false,
      isFuture: false,
    });
  }

  let completedDaysInMonth = 0;
  let partialDaysInMonth = 0;
  let totalMinutesInMonth = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${monthStr}-${String(day).padStart(2, '0')}`;
    const rec = daysByKey[dateKey];
    const status: ReadingDayStatus = rec?.status ?? 'none';
    const mins = rec?.totalEffectiveMinutes ?? 0;

    if (status === 'completed') completedDaysInMonth += 1;
    if (status === 'partial') partialDaysInMonth += 1;
    totalMinutesInMonth += mins;

    cells.push({
      dateKey,
      dayOfMonth: day,
      status,
      totalEffectiveMinutes: mins,
      sessionCount: rec?.sessionCount ?? 0,
      isToday: dateKey === todayKey,
      isFuture: dateKey > todayKey,
    });
  }

  return {
    year,
    monthIndex0,
    monthKey,
    label,
    cells,
    completedDaysInMonth,
    partialDaysInMonth,
    totalMinutesInMonth,
  };
}
