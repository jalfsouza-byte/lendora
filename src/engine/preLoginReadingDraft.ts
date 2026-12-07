import {
  addBook,
  completeActiveMissionWithReceipt,
} from '@/src/engine/gameEngine';
import {
  DAILY_STREAK_GOAL_MS,
  detectDeviceIanaTimeZone,
  formatDateKeyInTimeZone,
  isValidIanaTimeZone,
} from '@/src/engine/readingStreak';
import type {
  ActiveMission,
  AdventureLogEntry,
  GameSaveData,
  ReadingSessionSegment,
} from '@/src/types/game';

/**
 * Isolated localStorage key for a pre-login reading session recorded before
 * Google sign-in or Local Mode onboarding. Strictly outside GameSaveData v6 (19 keys).
 */
export const PRE_LOGIN_READING_DRAFT_STORAGE_KEY =
  'lendora_prelogin_reading_draft_v1';

export const PRE_LOGIN_GOAL_DURATION_MS = DAILY_STREAK_GOAL_MS; // 10 minutes
const MAX_PRE_LOGIN_DURATION_MS = 8 * 60 * 60 * 1000; // 8 hours sanity cap

export type PreLoginTimerMode = 'goal_10' | 'free_reading';

export interface PreLoginReadingDraft {
  id: string;
  mode: PreLoginTimerMode;
  bookTitle: string;
  startedAtMs: number;
  completedAtMs: number;
  effectiveElapsedMs: number;
  pauseCount: number;
  segments: ReadingSessionSegment[];
  completedTimeZone: string;
  completedDateKey: string;
}

export interface PreLoginDraftApplyResult {
  nextState: GameSaveData;
  applied: boolean;
  stepsAwarded: number;
  qualifiedForStreak: boolean;
  effectiveMinutes: number;
  bookAdded: boolean;
}

function generateDraftId(nowMs: number): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `pre_${nowMs}_${rand}`;
}

export function formatPreLoginClock(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? Math.floor(ms) : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function createPreLoginReadingDraft(input: {
  id?: string;
  mode: PreLoginTimerMode;
  bookTitle?: string;
  startedAtMs: number;
  completedAtMs?: number;
  effectiveElapsedMs: number;
  pauseCount?: number;
  segments?: ReadingSessionSegment[];
  timeZone?: string;
}): PreLoginReadingDraft {
  const completedAtMs =
    typeof input.completedAtMs === 'number' && Number.isFinite(input.completedAtMs)
      ? Math.floor(input.completedAtMs)
      : Date.now();
  const effectiveElapsedMs = Math.max(
    0,
    Math.min(
      MAX_PRE_LOGIN_DURATION_MS,
      Number.isFinite(input.effectiveElapsedMs)
        ? Math.floor(input.effectiveElapsedMs)
        : 0
    )
  );
  const startedAtMs =
    typeof input.startedAtMs === 'number' && Number.isFinite(input.startedAtMs)
      ? Math.min(completedAtMs, Math.floor(input.startedAtMs))
      : Math.max(0, completedAtMs - effectiveElapsedMs);

  const completedTimeZone = isValidIanaTimeZone(input.timeZone)
    ? input.timeZone
    : detectDeviceIanaTimeZone();
  const completedDateKey = formatDateKeyInTimeZone(
    completedAtMs,
    completedTimeZone
  );

  const rawSegments = Array.isArray(input.segments) ? input.segments : [];
  const segments: ReadingSessionSegment[] = rawSegments
    .filter(
      (seg): seg is ReadingSessionSegment =>
        Boolean(seg) &&
        typeof seg.startedAtMs === 'number' &&
        typeof seg.endedAtMs === 'number' &&
        typeof seg.durationMs === 'number' &&
        Number.isFinite(seg.durationMs) &&
        seg.durationMs > 0
    )
    .slice(-100);

  if (segments.length === 0 && effectiveElapsedMs > 0) {
    segments.push({
      startedAtMs,
      endedAtMs: completedAtMs,
      durationMs: effectiveElapsedMs,
    });
  }

  return {
    id:
      typeof input.id === 'string' && input.id.trim().length > 0
        ? input.id.trim().slice(0, 64)
        : generateDraftId(completedAtMs),
    mode: input.mode === 'free_reading' ? 'free_reading' : 'goal_10',
    bookTitle: (input.bookTitle ?? '').trim().slice(0, 120),
    startedAtMs,
    completedAtMs,
    effectiveElapsedMs,
    pauseCount: Math.max(0, Math.floor(input.pauseCount ?? 0)),
    segments,
    completedTimeZone,
    completedDateKey,
  };
}

function isValidDraftObject(value: unknown): value is PreLoginReadingDraft {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PreLoginReadingDraft>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.trim().length > 0 &&
    (candidate.mode === 'goal_10' || candidate.mode === 'free_reading') &&
    typeof candidate.effectiveElapsedMs === 'number' &&
    Number.isFinite(candidate.effectiveElapsedMs) &&
    candidate.effectiveElapsedMs > 0 &&
    typeof candidate.startedAtMs === 'number' &&
    typeof candidate.completedAtMs === 'number'
  );
}

export function savePreLoginReadingDraft(
  draft: PreLoginReadingDraft,
  storage?: Pick<Storage, 'setItem'>
): boolean {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return false;
  try {
    targetStorage.setItem(
      PRE_LOGIN_READING_DRAFT_STORAGE_KEY,
      JSON.stringify(draft)
    );
    return true;
  } catch {
    return false;
  }
}

export function loadPreLoginReadingDraft(
  storage?: Pick<Storage, 'getItem'>
): PreLoginReadingDraft | null {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return null;
  try {
    const raw = targetStorage.getItem(PRE_LOGIN_READING_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidDraftObject(parsed)) return null;
    return createPreLoginReadingDraft({
      id: parsed.id,
      mode: parsed.mode,
      bookTitle: parsed.bookTitle,
      startedAtMs: parsed.startedAtMs,
      completedAtMs: parsed.completedAtMs,
      effectiveElapsedMs: parsed.effectiveElapsedMs,
      pauseCount: parsed.pauseCount,
      segments: parsed.segments,
      timeZone: parsed.completedTimeZone,
    });
  } catch {
    return null;
  }
}

export function clearPreLoginReadingDraft(
  storage?: Pick<Storage, 'removeItem'>
): void {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return;
  try {
    targetStorage.removeItem(PRE_LOGIN_READING_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Idempotently imports a pre-login reading session into a GameSaveData v6 state.
 * - Preserves exact 19-key GameSaveData v6 schema and Firestore rules limits.
 * - Preserves zero competitive advantage: sessions >= 10 min go through the exact
 *   standard Free Reading engine (completeActiveMissionWithReceipt); sessions < 10 min
 *   record a welcoming log entry without fake streaks or extra board steps.
 * - Re-applying the same draft ID is a strict no-op.
 */
export function applyPreLoginReadingDraftToSave(
  state: GameSaveData,
  draft: PreLoginReadingDraft | null,
  options?: { nowMs?: number; timeZone?: string }
): PreLoginDraftApplyResult {
  if (!draft || !Number.isFinite(draft.effectiveElapsedMs) || draft.effectiveElapsedMs <= 0) {
    return {
      nextState: state,
      applied: false,
      stepsAwarded: 0,
      qualifiedForStreak: false,
      effectiveMinutes: 0,
      bookAdded: false,
    };
  }

  const draftOpId = `prelogin_session:${draft.id}`;
  const missionOpId = `complete_mission:${draft.id}`;
  if (
    state.processedOperationIds.includes(draftOpId) ||
    state.processedOperationIds.includes(missionOpId) ||
    state.missionHistory.some((m) => m.id === draft.id)
  ) {
    return {
      nextState: state,
      applied: false,
      stepsAwarded: 0,
      qualifiedForStreak: draft.effectiveElapsedMs >= DAILY_STREAK_GOAL_MS,
      effectiveMinutes: Math.max(
        1,
        Math.floor(draft.effectiveElapsedMs / 60_000)
      ),
      bookAdded: false,
    };
  }

  let workingState = state;
  let linkedBookId: string | undefined;
  let bookAdded = false;

  const trimmedTitle = draft.bookTitle.trim();
  if (trimmedTitle.length > 0) {
    const existingBook = workingState.books.find(
      (b) => b.title.trim().toLowerCase() === trimmedTitle.toLowerCase()
    );
    if (existingBook) {
      linkedBookId = existingBook.id;
    } else if (workingState.books.length < 300) {
      const nextWithBook = addBook(workingState, {
        title: trimmedTitle,
        author: 'Autor não informado',
        genre: 'Geral',
        totalPages: 240,
        status: 'reading',
        personalReward: '',
        sharedWithClub: false,
      });
      if (nextWithBook.books.length > workingState.books.length) {
        linkedBookId = nextWithBook.books[0]?.id;
        workingState = nextWithBook;
        bookAdded = true;
      }
    }
  }

  const completedAtMs = Number.isFinite(draft.completedAtMs)
    ? draft.completedAtMs
    : options?.nowMs ?? Date.now();
  const timeZone = isValidIanaTimeZone(options?.timeZone)
    ? options!.timeZone
    : isValidIanaTimeZone(draft.completedTimeZone)
      ? draft.completedTimeZone
      : detectDeviceIanaTimeZone();

  const qualifiedForStreak = draft.effectiveElapsedMs >= DAILY_STREAK_GOAL_MS;

  if (qualifiedForStreak) {
    const previousActiveMission = workingState.activeMission;
    const pendingMission: ActiveMission = {
      id: draft.id,
      mode: 'free_reading',
      title:
        draft.mode === 'goal_10'
          ? 'Meta de 10 min (Leitura inicial)'
          : 'Leitura Livre (Leitura inicial)',
      prompt:
        'Sessão registrada na tela de abertura e importada para sua jornada.',
      category: 'free_reading',
      durationMinutes: Math.floor(draft.effectiveElapsedMs / 60_000),
      targetDurationMs: 0,
      isDemoMode: false,
      rewardSteps: 0,
      achievedMilestoneMinutes: 0,
      milestonesReached: [],
      sessionIntegrity: {
        startedAtMs: draft.startedAtMs,
        lastCheckpointAtMs: completedAtMs,
        effectiveElapsedMs: draft.effectiveElapsedMs,
        pauseCount: draft.pauseCount,
        segments: draft.segments.slice(-100),
        clientClockDriftSuspected: false,
        clockDriftEvents: 0,
        validationSource: 'client_local',
      },
      bookId: linkedBookId,
      status: 'paused',
      accumulatedElapsedMs: draft.effectiveElapsedMs,
      lastResumedAtMs: null,
      createdAt: new Date(draft.startedAtMs).toISOString(),
      isRewardedDaily: true,
    };

    const { nextState: completedState, receipt } =
      completeActiveMissionWithReceipt(
        {
          ...workingState,
          activeMission: pendingMission,
        },
        {
          nowMs: completedAtMs,
          timeZone,
        }
      );

    const nextProcessedIds = completedState.processedOperationIds.includes(
      draftOpId
    )
      ? completedState.processedOperationIds
      : [...completedState.processedOperationIds, draftOpId].slice(-5000);

    const finalState: GameSaveData = {
      ...completedState,
      activeMission: previousActiveMission,
      processedOperationIds: nextProcessedIds,
    };

    return {
      nextState: finalState,
      applied: true,
      stepsAwarded: receipt?.stepsEarned ?? 0,
      qualifiedForStreak: true,
      effectiveMinutes: Math.max(
        10,
        Math.floor(draft.effectiveElapsedMs / 60_000)
      ),
      bookAdded,
    };
  }

  // Sub-10-min pre-login session: record welcoming log entry without fake streaks or board steps
  const minsRounded = Math.max(1, Math.round(draft.effectiveElapsedMs / 60_000));
  const secondsTotal = Math.max(1, Math.floor(draft.effectiveElapsedMs / 1000));
  const timeLabel =
    secondsTotal < 60
      ? `${secondsTotal}s`
      : `${minsRounded} min`;
  const bookSnippet = trimmedTitle ? ` em "${trimmedTitle}"` : '';

  const logEntry: AdventureLogEntry = {
    id: `log_${draft.id}`,
    timestamp: new Date(completedAtMs).toISOString(),
    kind: 'mission',
    title: 'Leitura inicial registrada',
    details: `Você leu ${timeLabel}${bookSnippet} antes de entrar. Complete 10 min em uma sessão para acender a ofensiva e avançar no tabuleiro.`,
    stepsDelta: 0,
    tileIndex: workingState.board.currentTile,
    lapNumber: workingState.board.lapsCompleted + 1,
  };

  const finalState: GameSaveData = {
    ...workingState,
    adventureLog: [logEntry, ...workingState.adventureLog].slice(0, 80),
    processedOperationIds: [
      ...workingState.processedOperationIds,
      draftOpId,
    ].slice(-5000),
  };

  return {
    nextState: finalState,
    applied: true,
    stepsAwarded: 0,
    qualifiedForStreak: false,
    effectiveMinutes: minsRounded,
    bookAdded,
  };
}
