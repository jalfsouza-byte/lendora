import type { ActiveMission } from '@/src/types/game';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';

export type MascotMood =
  | 'neutral'
  | 'reading_focus'
  | 'streak_fire'
  | 'celebrating'
  | 'sleepy_nudge';

export const MASCOT_MOODS: readonly MascotMood[] = [
  'neutral',
  'reading_focus',
  'streak_fire',
  'celebrating',
  'sleepy_nudge',
] as const;

export interface MascotMoodMeta {
  id: MascotMood;
  label: string;
  shortLabel: string;
  accentHex: string;
  ringHex: string;
  faviconHref: string;
}

export const MASCOT_MOOD_META: Record<MascotMood, MascotMoodMeta> = {
  neutral: {
    id: 'neutral',
    label: 'Pronto para explorar',
    shortLabel: 'Sereno',
    accentHex: '#145338',
    ringHex: '#FAF5E8',
    faviconHref: '/favicon-owl-neutral.svg',
  },
  reading_focus: {
    id: 'reading_focus',
    label: 'Em foco de leitura',
    shortLabel: 'Lendo',
    accentHex: '#145338',
    ringHex: '#F5CE52',
    faviconHref: '/favicon-owl-reading.svg',
  },
  streak_fire: {
    id: 'streak_fire',
    label: 'Ofensiva do dia acesa',
    shortLabel: 'Ofensiva',
    accentHex: '#D63B27',
    ringHex: '#F5CE52',
    faviconHref: '/favicon-owl-streak.svg',
  },
  celebrating: {
    id: 'celebrating',
    label: 'Comemorando conquista',
    shortLabel: 'Festa',
    accentHex: '#D9910F',
    ringHex: '#F5CE52',
    faviconHref: '/favicon-owl-celebrating.svg',
  },
  sleepy_nudge: {
    id: 'sleepy_nudge',
    label: 'Hora de ler hoje',
    shortLabel: 'Lembrete',
    accentHex: '#4A5D7A',
    ringHex: '#E8DFC9',
    faviconHref: '/favicon-owl-sleepy.svg',
  },
};

export interface MascotMoodDerivationInput {
  activeMission: Pick<ActiveMission, 'status'> | null;
  isMissionTimerFinished?: boolean;
  streakSummary?: Pick<
    ReadingStreakSummary,
    'streakState' | 'currentStreak' | 'todayGoalMet'
  > | null;
  isCelebratingModalOpen?: boolean;
  hasRecentCelebration?: boolean;
  hasPendingBoardEvent?: boolean;
  incomingNudgesCount?: number;
}

/**
 * Pure, zero-I/O mascot expression derivation computed strictly from in-memory
 * UI and reading state. Never mutates GameSaveData v6, never triggers Firestore
 * reads, and grants zero competitive advantage.
 */
export function deriveMascotMood(input: MascotMoodDerivationInput): MascotMood {
  const {
    activeMission,
    isMissionTimerFinished = false,
    streakSummary = null,
    isCelebratingModalOpen = false,
    hasRecentCelebration = false,
    hasPendingBoardEvent = false,
    incomingNudgesCount = 0,
  } = input;

  // 1. Highest priority: active celebration (completed session, chest/event, book/habit modal)
  const isFinishedActiveTimer =
    Boolean(activeMission) &&
    (activeMission?.status === 'running' || activeMission?.status === 'paused') &&
    isMissionTimerFinished;

  if (
    isCelebratingModalOpen ||
    hasRecentCelebration ||
    hasPendingBoardEvent ||
    isFinishedActiveTimer
  ) {
    return 'celebrating';
  }

  // 2. Active reading session in progress or paused
  if (
    activeMission &&
    (activeMission.status === 'running' || activeMission.status === 'paused')
  ) {
    return 'reading_focus';
  }

  // 3. Today's 10-minute streak goal already completed
  if (
    streakSummary &&
    (streakSummary.todayGoalMet || streakSummary.streakState === 'completed_today')
  ) {
    return 'streak_fire';
  }

  // 4. Gentle nudge when an active streak is at risk today or a club nudge arrived
  if (
    incomingNudgesCount > 0 ||
    streakSummary?.streakState === 'at_risk_today'
  ) {
    return 'sleepy_nudge';
  }

  // 5. Calm default mood
  return 'neutral';
}

export function resolveDynamicFaviconHref(mood: MascotMood): string {
  return (MASCOT_MOOD_META[mood] ?? MASCOT_MOOD_META.neutral).faviconHref;
}

/**
 * Updates the active browser tab `<link rel="icon">` to match the current
 * expressive owl mood variant. Safe no-op in SSR / headless test environments.
 */
export function applyDynamicFavicon(
  mood: MascotMood,
  doc?: Document | null
): string {
  const href = resolveDynamicFaviconHref(mood);
  const targetDoc =
    doc !== undefined ? doc : typeof document !== 'undefined' ? document : null;

  if (!targetDoc || !targetDoc.head) {
    return href;
  }

  let link = targetDoc.querySelector<HTMLLinkElement>(
    'link[rel="icon"][data-lendora-dynamic-favicon="true"]'
  );
  if (!link) {
    link = targetDoc.querySelector<HTMLLinkElement>(
      'link[rel="icon"][type="image/svg+xml"]'
    );
  }
  if (!link) {
    link = targetDoc.querySelector<HTMLLinkElement>('link[rel="icon"]');
  }

  if (!link) {
    link = targetDoc.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    link.setAttribute('data-lendora-dynamic-favicon', 'true');
    targetDoc.head.appendChild(link);
  } else {
    link.setAttribute('data-lendora-dynamic-favicon', 'true');
    if (link.type !== 'image/svg+xml') {
      link.type = 'image/svg+xml';
    }
  }

  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href);
  }

  return href;
}
