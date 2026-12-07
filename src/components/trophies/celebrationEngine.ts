import { TROPHY_CATALOG } from '@/src/config/gameConfig';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import type { GameSaveData, PawnId, TrophyDefinition } from '@/src/types/game';

export const STREAK_CELEBRATION_MILESTONES = [3, 7, 14, 30, 50, 100, 365] as const;

export type CelebrationKind = 'daily_goal' | 'streak_milestone' | 'trophy';

export interface CelebrationEvent {
  /** Stable idempotency key persisted locally so celebrations never repeat */
  eventKey: string;
  kind: CelebrationKind;
  kicker: string;
  title: string;
  subtitle: string;
  accentHex: string;
  iconKind: TrophyDefinition['iconKind'];
  trophyId?: string;
  streakDays?: number;
  metricBadge: string;
  achievedDateLabel: string;
  playerName: string;
  pawnId?: PawnId;
  /** True when explicitly re-opened by the user from TrophiesView */
  isReplay?: boolean;
}

const STORAGE_KEY_PREFIX = 'lendora_seen_celebrations_v1:';
const MAX_STORED_CELEBRATION_KEYS = 200;

function getStorageKey(playerId: string): string {
  const safeId = (playerId || 'default').trim() || 'default';
  return `${STORAGE_KEY_PREFIX}${safeId}`;
}

export function loadSeenCelebrationKeys(playerId: string): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return new Set();
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(playerId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((k): k is string => typeof k === 'string' && k.length > 0));
  } catch {
    return new Set();
  }
}

export function persistSeenCelebrationKeys(
  playerId: string,
  keys: Iterable<string>
): Set<string> {
  const deduped = Array.from(new Set(keys));
  const bounded =
    deduped.length > MAX_STORED_CELEBRATION_KEYS
      ? deduped.slice(deduped.length - MAX_STORED_CELEBRATION_KEYS)
      : deduped;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getStorageKey(playerId), JSON.stringify(bounded));
    } catch {
      // Ignore quota / private mode failures
    }
  }
  return new Set(bounded);
}

export function markCelebrationKeysSeen(
  playerId: string,
  newKeys: string[]
): Set<string> {
  const existing = loadSeenCelebrationKeys(playerId);
  for (const key of newKeys) {
    if (key) existing.add(key);
  }
  return persistSeenCelebrationKeys(playerId, existing);
}

/**
 * Collects all celebration keys already earned in a hydrated save (reload, login,
 * cloud sync, or import) so they are marked seen silently without popping modals.
 */
export function collectAlreadyEarnedCelebrationKeys(
  saveData: GameSaveData,
  streakSummary: ReadingStreakSummary
): string[] {
  const keys: string[] = [];

  for (const unlock of saveData.unlockedTrophies) {
    keys.push(`trophy:${unlock.trophyId}`);
  }

  if (streakSummary.todayGoalMet && streakSummary.todayKey) {
    keys.push(`daily_goal:${streakSummary.todayKey}`);
  }

  const maxStreak = Math.max(streakSummary.currentStreak, streakSummary.longestStreak);
  for (const milestone of STREAK_CELEBRATION_MILESTONES) {
    if (maxStreak >= milestone) {
      keys.push(`streak_milestone:${milestone}`);
    }
  }

  return keys;
}

export function seedSeenCelebrationsFromSave(
  saveData: GameSaveData,
  streakSummary: ReadingStreakSummary
): Set<string> {
  const alreadyEarned = collectAlreadyEarnedCelebrationKeys(saveData, streakSummary);
  return markCelebrationKeysSeen(saveData.profile.id, alreadyEarned);
}

function formatDatePtBr(iso?: string | null): string {
  try {
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) {
      return new Date().toLocaleDateString('pt-BR');
    }
    return d.toLocaleDateString('pt-BR');
  } catch {
    return '';
  }
}

export function buildTrophyCelebrationEvent(params: {
  trophy: TrophyDefinition;
  unlockedAt?: string | null;
  playerName: string;
  pawnId?: PawnId;
  accentHex: string;
  isReplay?: boolean;
}): CelebrationEvent {
  const { trophy, unlockedAt, playerName, pawnId, accentHex, isReplay = false } = params;
  return {
    eventKey: `trophy:${trophy.id}`,
    kind: 'trophy',
    kicker: trophy.category === 'relic' ? 'Relíquia da Expedição' : 'Conquista Desbloqueada',
    title: trophy.title,
    subtitle: trophy.description,
    accentHex,
    iconKind: trophy.iconKind,
    trophyId: trophy.id,
    metricBadge: trophy.category === 'relic' ? 'Relíquia Rara' : 'Troféu Lendora',
    achievedDateLabel: formatDatePtBr(unlockedAt),
    playerName,
    pawnId,
    isReplay,
  };
}

export function buildStreakCelebrationEvent(params: {
  kind: 'daily_goal' | 'streak_milestone';
  streakDays: number;
  todayKey: string;
  todayMinutes: number;
  playerName: string;
  pawnId?: PawnId;
  isReplay?: boolean;
}): CelebrationEvent {
  const {
    kind,
    streakDays,
    todayKey,
    todayMinutes,
    playerName,
    pawnId,
    isReplay = false,
  } = params;

  if (kind === 'streak_milestone') {
    return {
      eventKey: `streak_milestone:${streakDays}`,
      kind: 'streak_milestone',
      kicker: 'Marco de Ofensiva',
      title: `${streakDays} dias seguidos lendo!`,
      subtitle:
        'Sua constância virou hábito de verdade. Cada página soma passos duradouros na Grande Expedição.',
      accentHex: '#D63B27',
      iconKind: 'flame',
      streakDays,
      metricBadge: `Chama de ${streakDays} dias`,
      achievedDateLabel: formatDatePtBr(),
      playerName,
      pawnId,
      isReplay,
    };
  }

  const streakText =
    streakDays > 1
      ? `Chama acesa por ${streakDays} dias consecutivos.`
      : 'Você acendeu a chama de leitura hoje — volte amanhã para fortalecer a ofensiva.';

  return {
    eventKey: `daily_goal:${todayKey}`,
    kind: 'daily_goal',
    kicker: 'Meta Diária Cumprida',
    title:
      streakDays >= 2
        ? `${streakDays} dias de ofensiva!`
        : 'Chama de leitura acesa!',
    subtitle: `${Math.max(10, todayMinutes)} min lidos hoje. ${streakText}`,
    accentHex: '#145338',
    iconKind: 'flame',
    streakDays,
    metricBadge: `${Math.max(10, todayMinutes)} min hoje · ${streakDays}d`,
    achievedDateLabel: formatDatePtBr(),
    playerName,
    pawnId,
    isReplay,
  };
}

/**
 * Computes ONLY newly earned celebrations from a real gameplay state transition
 * (prevState -> nextState), filtered strictly against seenKeys for idempotency.
 */
export function detectNewCelebrationsForTransition(params: {
  prevState: GameSaveData;
  nextState: GameSaveData;
  prevStreak: ReadingStreakSummary;
  nextStreak: ReadingStreakSummary;
  seenKeys: Set<string>;
  getAccentForTrophy?: (trophy: TrophyDefinition) => string;
}): CelebrationEvent[] {
  const {
    prevState,
    nextState,
    prevStreak,
    nextStreak,
    seenKeys,
    getAccentForTrophy,
  } = params;

  const events: CelebrationEvent[] = [];
  const playerName = nextState.profile.name || 'Explorador';
  const pawnId = nextState.profile.pawnId;

  // 1. Streak milestone celebration (takes priority over generic daily_goal on milestone days)
  let triggeredMilestone = false;
  if (
    nextStreak.todayGoalMet &&
    nextStreak.currentStreak > prevStreak.currentStreak
  ) {
    for (const milestone of STREAK_CELEBRATION_MILESTONES) {
      const key = `streak_milestone:${milestone}`;
      if (
        nextStreak.currentStreak >= milestone &&
        prevStreak.currentStreak < milestone &&
        !seenKeys.has(key)
      ) {
        events.push(
          buildStreakCelebrationEvent({
            kind: 'streak_milestone',
            streakDays: milestone,
            todayKey: nextStreak.todayKey,
            todayMinutes: nextStreak.todayEffectiveMinutes,
            playerName,
            pawnId,
          })
        );
        triggeredMilestone = true;
      }
    }
  }

  // 2. Daily goal / streak ignition celebration (once per calendar day)
  const dailyKey = `daily_goal:${nextStreak.todayKey}`;
  if (
    !triggeredMilestone &&
    nextStreak.todayGoalMet &&
    !prevStreak.todayGoalMet &&
    !seenKeys.has(dailyKey)
  ) {
    events.push(
      buildStreakCelebrationEvent({
        kind: 'daily_goal',
        streakDays: Math.max(1, nextStreak.currentStreak),
        todayKey: nextStreak.todayKey,
        todayMinutes: nextStreak.todayEffectiveMinutes,
        playerName,
        pawnId,
      })
    );
  }

  // 3. Newly unlocked trophies / relics
  const prevTrophyIds = new Set(prevState.unlockedTrophies.map((t) => t.trophyId));
  for (const unlock of nextState.unlockedTrophies) {
    if (prevTrophyIds.has(unlock.trophyId)) continue;
    const key = `trophy:${unlock.trophyId}`;
    if (seenKeys.has(key)) continue;
    const def = TROPHY_CATALOG.find((t) => t.id === unlock.trophyId);
    if (!def) continue;
    events.push(
      buildTrophyCelebrationEvent({
        trophy: def,
        unlockedAt: unlock.unlockedAt,
        playerName,
        pawnId,
        accentHex: getAccentForTrophy ? getAccentForTrophy(def) : '#D9910F',
      })
    );
  }

  return events;
}
