import {
  buildClubRankingRows,
  getIsoWeekKeyFromDateKey,
  getMonthKeyFromDateKey,
} from '@/src/firebase/clubRankingHelpers';
import { formatPulseMinutes } from '@/src/components/club/clubPulseHelpers';
import {
  CLUB_COMMON_BOOK_CHALLENGE_BONUS_STEPS,
  CLUB_WEEKLY_CHALLENGE_BONUS_STEPS,
  MAX_BOOK_AUTHOR_LENGTH,
  MAX_BOOK_GENRE_LENGTH,
  MAX_BOOK_TITLE_LENGTH,
  validateBookCoverUrl,
} from '@/src/engine/gameEngine';
import { isClubChallengeMetaSharedBookDoc } from '@/src/firebase/clubSharedBooksHelpers';
import type {
  ClubCommonBook,
  ClubMember,
  ClubMemberRankingSummary,
  ClubSharedBook,
} from '@/src/types/club';
import type { ActiveMission, Book, PawnId } from '@/src/types/game';

/** Target valid reading minutes per active club member for the weekly challenge. */
export const CLUB_CHALLENGE_MINUTES_PER_MEMBER = 60;
/** Minimum effective minutes for a reading session to count as a valid contribution. */
export const CLUB_COMMON_BOOK_MIN_VALID_SESSION_MINUTES = 10;
export {
  CLUB_COMMON_BOOK_CHALLENGE_BONUS_STEPS,
  CLUB_WEEKLY_CHALLENGE_BONUS_STEPS,
};

const NUDGE_STORAGE_PREFIX = 'lendora_club_nudges_v1';

export type ClubChallengeMode = 'solo_preview' | 'duo' | 'collective';
export type ClubWeeklyChallengeSourceMode = 'common_book' | 'general_reading';

export interface ClubChallengeContributor {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  isCurrentUser: boolean;
  optedIn: boolean;
  weeklyMinutes: number;
  formattedMinutes: string;
  commonBookPages: number;
  contributedToWeeklyGoal: boolean;
  sharePercentOfGoal: number;
  currentStreak: number;
}

export interface ClubWeeklyChallengeSummary {
  weekKey: string;
  mode: ClubChallengeMode;
  sourceMode: ClubWeeklyChallengeSourceMode;
  commonBookTitle: string | null;
  unit: 'pages' | 'minutes';
  title: string;
  subtitle: string;
  targetValue: number;
  totalValue: number;
  remainingValue: number;
  targetMinutes: number;
  formattedTarget: string;
  totalMinutes: number;
  formattedTotal: string;
  remainingMinutes: number;
  formattedRemaining: string;
  progressPercent: number;
  isCompleted: boolean;
  bonusSteps: number;
  currentUserWeeklyMinutes: number;
  currentUserContributionValue: number;
  currentUserContributed: boolean;
  eligibleContributorsCount: number;
  participatingCount: number;
  activeMembersCount: number;
  countdownLabel: string;
  contributors: ClubChallengeContributor[];
}

/**
 * Computes the remaining time until the end of the current ISO week
 * (Sunday 23:59:59 corresponding to `todayKey`).
 * Pure & deterministic — safe for both browser and UTC test runners.
 */
export function computeWeekCountdownLabel(
  todayKey: string,
  nowMs: number
): string {
  const parts = todayKey.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return 'Encerra no domingo';
  }
  const [year, month, day] = parts;
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const utcDay = noonUtc.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const isoDay = utcDay === 0 ? 7 : utcDay; // 1..7
  const daysUntilSunday = 7 - isoDay;

  // Match local calendar end-of-Sunday when nowMs is close to local midnight,
  // falling back cleanly to UTC end-of-Sunday if clocks differ.
  const localEndOfSunday = new Date(
    year,
    month - 1,
    day + daysUntilSunday,
    23,
    59,
    59,
    999
  ).getTime();
  const utcEndOfSunday = Date.UTC(
    year,
    month - 1,
    day + daysUntilSunday,
    23,
    59,
    59,
    999
  );

  // Pick whichever Sunday boundary aligns within [0, 7d] of nowMs (handles UTC test timestamps cleanly)
  const localDiff = localEndOfSunday - nowMs;
  const utcDiff = utcEndOfSunday - nowMs;
  const maxWeekMs = 7 * 86_400_000 + 3_600_000;
  const diffMs =
    localDiff >= 0 && localDiff <= maxWeekMs
      ? localDiff
      : Math.max(0, utcDiff);

  if (diffMs <= 60_000) {
    return 'Encerra em instantes';
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days >= 1) {
    const prefix = days === 1 ? 'Falta' : 'Faltam';
    return hours > 0 ? `${prefix} ${days}d ${hours}h` : `${prefix} ${days}d`;
  }
  if (hours >= 1) {
    const prefix = hours === 1 ? 'Falta' : 'Faltam';
    return minutes > 0
      ? `${prefix} ${hours}h ${minutes}m`
      : `${prefix} ${hours}h`;
  }
  return `Restam ${Math.max(1, minutes)} min`;
}

/**
 * Pure selector computing the Club's weekly collective or duo reading challenge
 * solely from already-subscribed club members, opt-in ranking summaries, and
 * (when defined) the active official "Livro em Comum" progress.
 *
 * Rules:
 * - When an active `commonBookProgress` is present (`sourceMode === 'common_book'`),
 *   the challenge bar, goal completion, and chest eligibility strictly track
 *   progress in that Livro em Comum (unrelated personal books never inflate it,
 *   while continuing to count normally for personal streaks, trail steps, Bingo,
 *   and opt-in club rankings).
 * - When no Livro em Comum is active (`sourceMode === 'general_reading'`), the
 *   challenge operates automatically and non-blockingly in general reading mode
 *   using valid 10+ min sessions across any book via opt-in weekly rankings.
 * - Zero extra Firestore reads/writes.
 */
export function computeClubWeeklyChallenge(params: {
  currentUserUid: string;
  members: ClubMember[];
  rankingsByUid: Record<string, ClubMemberRankingSummary>;
  todayKey: string;
  nowMs: number;
  commonBookProgress?: ClubCommonBookProgressSummary | null;
}): ClubWeeklyChallengeSummary {
  const {
    currentUserUid,
    members,
    rankingsByUid,
    todayKey,
    nowMs,
    commonBookProgress = null,
  } = params;

  const activeMembers = members.filter((m) => m.status === 'active');
  const currentWeekKey = getIsoWeekKeyFromDateKey(todayKey);
  const currentMonthKey = getMonthKeyFromDateKey(todayKey);

  const weeklyRows = buildClubRankingRows({
    category: 'reading_time',
    period: 'week',
    currentUserUid,
    members: activeMembers,
    rankingsByUid,
    currentWeekKey,
    currentMonthKey,
    nowMs,
  });

  const streakRows = buildClubRankingRows({
    category: 'streaks',
    period: 'week',
    currentUserUid,
    members: activeMembers,
    rankingsByUid,
    currentWeekKey,
    currentMonthKey,
    nowMs,
  });

  const weeklyMinutesByUid = new Map<string, number>();
  for (const row of weeklyRows) {
    weeklyMinutesByUid.set(row.uid, Math.max(0, row.primaryValue));
  }

  const streakByUid = new Map<string, number>();
  for (const row of streakRows) {
    streakByUid.set(row.uid, Math.max(0, row.primaryValue));
  }

  const activeMembersCount = activeMembers.length;
  const mode: ClubChallengeMode =
    activeMembersCount === 2
      ? 'duo'
      : activeMembersCount >= 3
      ? 'collective'
      : 'solo_preview';

  const title =
    mode === 'duo'
      ? 'Desafio em Dupla da Semana'
      : mode === 'collective'
      ? 'Desafio Coletivo da Semana'
      : 'Desafio Semanal do Clube';

  const countdownLabel = computeWeekCountdownLabel(todayKey, nowMs);

  // Mode 1: Active official Livro em Comum drives the weekly goal & chest eligibility
  if (commonBookProgress) {
    const commonParticipantByUid = new Map<
      string,
      ClubCommonBookParticipantProgress
    >();
    for (const participant of commonBookProgress.participants) {
      commonParticipantByUid.set(participant.uid, participant);
    }

    const targetPages = commonBookProgress.targetPages;
    const totalPagesRead = commonBookProgress.totalPagesRead;
    const remainingPages = commonBookProgress.remainingPages;

    const contributors: ClubChallengeContributor[] = activeMembers
      .map((member) => {
        const optedIn = true;
        const minutes = weeklyMinutesByUid.get(member.uid) ?? 0;
        const participant = commonParticipantByUid.get(member.uid);
        const commonBookPages = participant ? Math.max(0, participant.pagesRead) : 0;
        const contributedToWeeklyGoal = Boolean(participant?.contributed);
        const sharePercentOfGoal =
          targetPages > 0
            ? Math.min(100, Math.round((commonBookPages / targetPages) * 100))
            : 0;
        return {
          uid: member.uid,
          nickname: member.nickname,
          pawnId: member.pawnId,
          isCurrentUser: member.uid === currentUserUid,
          optedIn,
          weeklyMinutes: minutes,
          formattedMinutes: formatPulseMinutes(minutes),
          commonBookPages,
          contributedToWeeklyGoal,
          sharePercentOfGoal,
          currentStreak: optedIn ? streakByUid.get(member.uid) ?? 0 : 0,
        };
      })
      .sort((a, b) => {
        if (a.contributedToWeeklyGoal !== b.contributedToWeeklyGoal) {
          return a.contributedToWeeklyGoal ? -1 : 1;
        }
        if (b.commonBookPages !== a.commonBookPages) {
          return b.commonBookPages - a.commonBookPages;
        }
        if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
        return a.nickname.localeCompare(b.nickname, 'pt-BR');
      });

    const currentUserContributor =
      contributors.find((c) => c.isCurrentUser) ?? null;
    const currentUserWeeklyMinutes =
      currentUserContributor && currentUserContributor.optedIn
        ? currentUserContributor.weeklyMinutes
        : 0;
    const currentUserContributionValue =
      commonBookProgress.currentUserPages > 0
        ? commonBookProgress.currentUserPages
        : commonBookProgress.currentUserValidSessions;

    const bookTitle = commonBookProgress.commonBook.title;
    const subtitle =
      mode === 'duo'
        ? `Meta da dupla no Livro em Comum "${bookTitle}" (${targetPages} pág.)`
        : mode === 'collective'
        ? `Meta coletiva no Livro em Comum "${bookTitle}" (${targetPages} pág.)`
        : `Meta no Livro em Comum "${bookTitle}" (${targetPages} pág.)`;

    return {
      weekKey: currentWeekKey,
      mode,
      sourceMode: 'common_book',
      commonBookTitle: bookTitle,
      unit: 'pages',
      title,
      subtitle,
      targetValue: targetPages,
      totalValue: totalPagesRead,
      remainingValue: remainingPages,
      targetMinutes: 0,
      formattedTarget: `${targetPages} pág.`,
      totalMinutes: 0,
      formattedTotal: `${totalPagesRead} pág.`,
      remainingMinutes: 0,
      formattedRemaining: `${remainingPages} pág.`,
      progressPercent: commonBookProgress.progressPercent,
      isCompleted: commonBookProgress.isCompleted,
      bonusSteps: CLUB_WEEKLY_CHALLENGE_BONUS_STEPS,
      currentUserWeeklyMinutes,
      currentUserContributionValue,
      currentUserContributed: commonBookProgress.currentUserContributed,
      eligibleContributorsCount: commonBookProgress.eligibleContributorsCount,
      participatingCount: commonBookProgress.participatingReadersCount,
      activeMembersCount,
      countdownLabel,
      contributors,
    };
  }

  // Mode 2: Non-blocking fallback (no Livro em Comum defined) — general reading mode
  const targetMinutes =
    Math.max(1, activeMembersCount) * CLUB_CHALLENGE_MINUTES_PER_MEMBER;

  const totalMinutes = weeklyRows.reduce(
    (sum, r) => sum + Math.max(0, r.primaryValue),
    0
  );
  const remainingMinutes = Math.max(0, targetMinutes - totalMinutes);
  const progressPercent =
    targetMinutes > 0
      ? Math.min(100, Math.round((totalMinutes / targetMinutes) * 100))
      : 0;
  const isCompleted = totalMinutes >= targetMinutes && targetMinutes > 0;

  const contributors: ClubChallengeContributor[] = activeMembers
    .map((member) => {
      const optedIn = true;
      const minutes = weeklyMinutesByUid.get(member.uid) ?? 0;
      const sharePercentOfGoal =
        targetMinutes > 0
          ? Math.min(100, Math.round((minutes / targetMinutes) * 100))
          : 0;
      return {
        uid: member.uid,
        nickname: member.nickname,
        pawnId: member.pawnId,
        isCurrentUser: member.uid === currentUserUid,
        optedIn,
        weeklyMinutes: minutes,
        formattedMinutes: formatPulseMinutes(minutes),
        commonBookPages: 0,
        contributedToWeeklyGoal: optedIn && minutes > 0,
        sharePercentOfGoal,
        currentStreak: optedIn ? streakByUid.get(member.uid) ?? 0 : 0,
      };
    })
    .sort((a, b) => {
      if (a.optedIn !== b.optedIn) return a.optedIn ? -1 : 1;
      if (b.weeklyMinutes !== a.weeklyMinutes) {
        return b.weeklyMinutes - a.weeklyMinutes;
      }
      if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
      return a.nickname.localeCompare(b.nickname, 'pt-BR');
    });

  const subtitle =
    mode === 'duo'
      ? `Somem ${formatPulseMinutes(targetMinutes)} válidos juntos até domingo`
      : mode === 'collective'
      ? `Meta em grupo: ${formatPulseMinutes(targetMinutes)} válidos lidos nesta semana`
      : `Meta inicial de ${formatPulseMinutes(targetMinutes)} — convide amigos para somar em equipe`;

  const currentUserContributor =
    contributors.find((c) => c.isCurrentUser) ?? null;
  const currentUserWeeklyMinutes =
    currentUserContributor && currentUserContributor.optedIn
      ? currentUserContributor.weeklyMinutes
      : 0;
  const currentUserContributed = currentUserWeeklyMinutes > 0;
  const eligibleContributorsCount = contributors.filter(
    (c) => c.optedIn && c.weeklyMinutes > 0
  ).length;

  return {
    weekKey: currentWeekKey,
    mode,
    sourceMode: 'general_reading',
    commonBookTitle: null,
    unit: 'minutes',
    title,
    subtitle,
    targetValue: targetMinutes,
    totalValue: totalMinutes,
    remainingValue: remainingMinutes,
    targetMinutes,
    formattedTarget: formatPulseMinutes(targetMinutes),
    totalMinutes,
    formattedTotal: formatPulseMinutes(totalMinutes),
    remainingMinutes,
    formattedRemaining: formatPulseMinutes(remainingMinutes),
    progressPercent,
    isCompleted,
    bonusSteps: CLUB_WEEKLY_CHALLENGE_BONUS_STEPS,
    currentUserWeeklyMinutes,
    currentUserContributionValue: currentUserWeeklyMinutes,
    currentUserContributed,
    eligibleContributorsCount,
    participatingCount: weeklyRows.length,
    activeMembersCount,
    countdownLabel,
    contributors,
  };
}

/**
 * Builds a friendly, low-pressure encouragement message for a clubmate.
 */
export function buildFriendlyNudgeMessage(params: {
  senderName: string;
  targetNickname: string;
  clubName: string;
  remainingMinutes: number;
  isCompleted: boolean;
}): string {
  const { senderName, targetNickname, clubName, remainingMinutes, isCompleted } =
    params;
  if (isCompleted) {
    return `Oi ${targetNickname}! ${senderName} mandou um salve no clube "${clubName}" — já abrimos o baú da semana, bora manter a chama acesa!`;
  }
  return `Oi ${targetNickname}! ${senderName} te deu um toque no clube "${clubName}" no Lendora: faltam ${formatPulseMinutes(
    remainingMinutes
  )} para abrirmos o baú coletivo da semana. Bora ler 10 minutinhos hoje?`;
}

function getNudgeStorageKey(clubId: string, todayKey: string): string {
  return `${NUDGE_STORAGE_PREFIX}:${clubId}:${todayKey}`;
}

/**
 * Reads today's locally stored nudged member UIDs (zero Firestore writes).
 */
export function loadTodayNudgedUids(
  clubId: string,
  todayKey: string
): Record<string, string> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(
      getNudgeStorageKey(clubId, todayKey)
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Records a local daily friendly nudge cooldown for a member (zero Firestore writes).
 */
export function saveTodayNudgedUid(
  clubId: string,
  todayKey: string,
  targetUid: string,
  timestampIso: string
): Record<string, string> {
  const current = loadTodayNudgedUids(clubId, todayKey);
  const next = { ...current, [targetUid]: timestampIso };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        getNudgeStorageKey(clubId, todayKey),
        JSON.stringify(next)
      );
    } catch {
      // Ignore storage quota / private mode failures safely
    }
  }
  return next;
}

const GENERIC_AUTHOR_TOKENS = new Set([
  '',
  'autor desconhecido',
  'desconhecido',
  'unknown',
  'anonimo',
]);

/**
 * Normalizes a book title or author for accent-insensitive, punctuation-tolerant matching.
 */
export function normalizeCommonBookMatchText(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function areAuthorsCompatible(
  authorA: string | null | undefined,
  authorB: string | null | undefined
): boolean {
  const normA = normalizeCommonBookMatchText(authorA);
  const normB = normalizeCommonBookMatchText(authorB);
  if (GENERIC_AUTHOR_TOKENS.has(normA) || GENERIC_AUTHOR_TOKENS.has(normB)) {
    return true;
  }
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) {
    return true;
  }
  const tokensA = normA.split(' ').filter((t) => t.length >= 3);
  const tokensB = new Set(normB.split(' ').filter((t) => t.length >= 3));
  return tokensA.some((t) => tokensB.has(t));
}

/**
 * Checks whether a personal or shared book matches the club's official "Livro em Comum".
 * Strictly prevents unrelated personal titles from inflating the Livro em Comum progress bar.
 */
export function doesBookMatchCommonBook(
  candidate: { title: string; author?: string | null },
  commonBook: { title: string; author?: string | null }
): boolean {
  const candTitle = normalizeCommonBookMatchText(candidate.title);
  const targetTitle = normalizeCommonBookMatchText(commonBook.title);
  if (!candTitle || !targetTitle) return false;

  const exactTitleMatch = candTitle === targetTitle;
  const shorterLen = Math.min(candTitle.length, targetTitle.length);
  const editionSubstringMatch =
    shorterLen >= 4 &&
    (candTitle.includes(targetTitle) || targetTitle.includes(candTitle));

  if (!exactTitleMatch && !editionSubstringMatch) {
    return false;
  }

  return areAuthorsCompatible(candidate.author, commonBook.author);
}

export interface ClubCommonBookParticipantProgress {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  isCurrentUser: boolean;
  pagesRead: number;
  validSessions: number;
  contributed: boolean;
  source: 'private_local' | 'club_shared';
}

export interface ClubCommonBookProgressSummary {
  commonBook: ClubCommonBook;
  targetPages: number;
  totalPagesRead: number;
  remainingPages: number;
  progressPercent: number;
  isCompleted: boolean;
  bonusSteps: number;
  participants: ClubCommonBookParticipantProgress[];
  participatingReadersCount: number;
  eligibleContributorsCount: number;
  currentUserHasBookOnShelf: boolean;
  currentUserMatchedBookId: string | null;
  currentUserPages: number;
  currentUserValidSessions: number;
  currentUserContributed: boolean;
}

function getEffectiveBookPagesRead(book: {
  status: string;
  currentPage: number;
  totalPages: number;
}): number {
  const safeTotal = Math.max(1, Math.round(Number(book.totalPages) || 1));
  if (book.status === 'completed') {
    return safeTotal;
  }
  const safeCurrent = Math.round(Number(book.currentPage) || 0);
  return Math.max(0, Math.min(safeTotal, safeCurrent));
}

function isValidMissionForCommonBook(mission: ActiveMission): boolean {
  if (mission.status !== 'completed') return false;
  if (mission.isDemoMode === true) return false;
  if (mission.endedEarlyWithoutReward === true) return false;
  if (typeof mission.accumulatedElapsedMs === 'number' && Number.isFinite(mission.accumulatedElapsedMs)) {
    const fromElapsed = Math.floor(mission.accumulatedElapsedMs / 60_000);
    return fromElapsed >= CLUB_COMMON_BOOK_MIN_VALID_SESSION_MINUTES;
  }
  const fromDuration = Number(mission.durationMinutes) || 0;
  return fromDuration >= CLUB_COMMON_BOOK_MIN_VALID_SESSION_MINUTES;
}

/**
 * Computes deterministic progress for the club's official "Livro em Comum".
 *
 * Privacy & fairness invariants:
 * - Current user's matching books and valid 10+ min sessions are read strictly locally
 *   from `saveData.books` / `saveData.missionHistory` — NEVER requires setting `sharedWithClub = true`.
 * - Clubmates' progress uses only already-subscribed opt-in `clubSharedBooks` matching the
 *   exact Livro em Comum title (0 extra reads).
 * - Reading unrelated personal books NEVER inflates this progress bar or grants eligibility
 *   for this chest's +2 steps (those readings continue counting in the weekly collective challenge).
 * - Purely discrete: never depends on `nowMs` or timer ticks.
 */
export function computeClubCommonBookProgress(params: {
  commonBook: ClubCommonBook | null;
  currentUserUid: string;
  members: ClubMember[];
  ownBooks: Book[];
  ownMissionHistory: ActiveMission[];
  clubSharedBooks: ClubSharedBook[];
}): ClubCommonBookProgressSummary | null {
  const {
    commonBook,
    currentUserUid,
    members,
    ownBooks,
    ownMissionHistory,
    clubSharedBooks,
  } = params;

  if (!commonBook) return null;

  const activeMembers = members.filter((m) => m.status === 'active');
  const activeMemberByUid = new Map<string, ClubMember>();
  for (const member of activeMembers) {
    activeMemberByUid.set(member.uid, member);
  }

  const targetPages = Math.max(1, Math.round(Number(commonBook.targetPages) || 1));

  // 1. Current user's private local shelf & valid sessions (100% private, no opt-in sharing forced)
  const ownMatchingBooks = ownBooks.filter((book) =>
    doesBookMatchCommonBook(book, commonBook)
  );
  const ownMatchingBookIds = new Set(ownMatchingBooks.map((b) => b.id));

  let currentUserPages = 0;
  let currentUserMatchedBookId: string | null = null;
  for (const matched of ownMatchingBooks) {
    const pages = getEffectiveBookPagesRead(matched);
    if (currentUserMatchedBookId === null || pages >= currentUserPages) {
      currentUserMatchedBookId = matched.id;
      currentUserPages = pages;
    }
  }

  let currentUserValidSessions = 0;
  if (ownMatchingBookIds.size > 0) {
    for (const mission of ownMissionHistory) {
      if (
        typeof mission.bookId === 'string' &&
        ownMatchingBookIds.has(mission.bookId) &&
        isValidMissionForCommonBook(mission)
      ) {
        currentUserValidSessions += 1;
      }
    }
  }

  const currentUserContributed =
    currentUserPages > 0 || currentUserValidSessions >= 1;
  const currentUserHasBookOnShelf = ownMatchingBooks.length > 0;

  // 2. Fellow active members' opt-in shared books matching the exact Livro em Comum
  const peerBestPagesByUid = new Map<
    string,
    { pagesRead: number; nickname: string; pawnId: PawnId }
  >();

  for (const shared of clubSharedBooks) {
    if (isClubChallengeMetaSharedBookDoc(shared)) continue;
    if (shared.ownerUid === currentUserUid) continue;
    if (activeMemberByUid.size > 0 && !activeMemberByUid.has(shared.ownerUid)) {
      continue;
    }
    if (!doesBookMatchCommonBook(shared, commonBook)) continue;

    const pagesRead = getEffectiveBookPagesRead(shared);
    const memberRecord = activeMemberByUid.get(shared.ownerUid);
    const existing = peerBestPagesByUid.get(shared.ownerUid);
    if (!existing || pagesRead > existing.pagesRead) {
      peerBestPagesByUid.set(shared.ownerUid, {
        pagesRead,
        nickname: memberRecord?.nickname || shared.ownerNickname,
        pawnId: memberRecord?.pawnId || shared.ownerPawnId,
      });
    }
  }

  const participants: ClubCommonBookParticipantProgress[] = [];

  if (currentUserHasBookOnShelf || currentUserContributed) {
    const ownMember = activeMemberByUid.get(currentUserUid);
    participants.push({
      uid: currentUserUid,
      nickname: ownMember?.nickname || 'Você',
      pawnId: ownMember?.pawnId || 'owl',
      isCurrentUser: true,
      pagesRead: currentUserPages,
      validSessions: currentUserValidSessions,
      contributed: currentUserContributed,
      source: 'private_local',
    });
  }

  for (const [uid, peer] of peerBestPagesByUid.entries()) {
    participants.push({
      uid,
      nickname: peer.nickname,
      pawnId: peer.pawnId,
      isCurrentUser: false,
      pagesRead: peer.pagesRead,
      validSessions: 0,
      contributed: peer.pagesRead > 0,
      source: 'club_shared',
    });
  }

  participants.sort((a, b) => {
    if (b.pagesRead !== a.pagesRead) return b.pagesRead - a.pagesRead;
    if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
    return a.nickname.localeCompare(b.nickname, 'pt-BR');
  });

  const totalPagesRead = participants.reduce((acc, p) => acc + p.pagesRead, 0);
  const remainingPages = Math.max(0, targetPages - totalPagesRead);
  const progressPercent = Math.min(
    100,
    Math.round((totalPagesRead / targetPages) * 100)
  );
  const isCompleted = totalPagesRead >= targetPages;
  const eligibleContributorsCount = participants.filter((p) => p.contributed).length;

  return {
    commonBook,
    targetPages,
    totalPagesRead,
    remainingPages,
    progressPercent,
    isCompleted,
    bonusSteps: CLUB_COMMON_BOOK_CHALLENGE_BONUS_STEPS,
    participants,
    participatingReadersCount: participants.length,
    eligibleContributorsCount,
    currentUserHasBookOnShelf,
    currentUserMatchedBookId,
    currentUserPages,
    currentUserValidSessions,
    currentUserContributed,
  };
}

// ============================================================================
// Active Challenge Contribution & "Dar toque" Eligibility Helpers
// ============================================================================

export interface ClubMemberChallengeContributionStatus {
  uid: string;
  hasWeeklyContribution: boolean;
  weeklyMinutes: number;
  hasCommonBookContribution: boolean;
  commonBookPages: number;
  hasContributedToActiveChallenge: boolean;
  canReceiveNudge: boolean;
}

/**
 * Determines per-member contribution across the club's active challenges
 * (weekly collective/duo reading goal and active Livro em Comum) and enforces
 * that "Dar toque" is ONLY available for other members who have NOT yet
 * contributed in the current cycle.
 */
export function buildClubChallengeContributionMap(params: {
  currentUserUid: string;
  members: ClubMember[];
  weeklyChallenge: ClubWeeklyChallengeSummary | null;
  commonBookProgress: ClubCommonBookProgressSummary | null;
}): Record<string, ClubMemberChallengeContributionStatus> {
  const { currentUserUid, members, weeklyChallenge, commonBookProgress } = params;

  const weeklyByUid = new Map<string, ClubChallengeContributor>();
  if (weeklyChallenge) {
    for (const c of weeklyChallenge.contributors) {
      weeklyByUid.set(c.uid, c);
    }
  }

  const commonBookByUid = new Map<string, ClubCommonBookParticipantProgress>();
  if (commonBookProgress) {
    for (const p of commonBookProgress.participants) {
      commonBookByUid.set(p.uid, p);
    }
  }

  const result: Record<string, ClubMemberChallengeContributionStatus> = {};

  for (const member of members) {
    if (member.status !== 'active') continue;
    const weekly = weeklyByUid.get(member.uid);
    const weeklyMinutes =
      weekly && weekly.optedIn ? Math.max(0, weekly.weeklyMinutes) : 0;
    const hasWeeklyContribution = weeklyMinutes > 0;

    const commonParticipant = commonBookByUid.get(member.uid);
    const commonBookPages = commonParticipant
      ? Math.max(0, commonParticipant.pagesRead)
      : 0;
    const hasCommonBookContribution = Boolean(commonParticipant?.contributed);

    const hasContributedToActiveChallenge =
      hasWeeklyContribution || hasCommonBookContribution;

    result[member.uid] = {
      uid: member.uid,
      hasWeeklyContribution,
      weeklyMinutes,
      hasCommonBookContribution,
      commonBookPages,
      hasContributedToActiveChallenge,
      canReceiveNudge:
        member.uid !== currentUserUid && !hasContributedToActiveChallenge,
    };
  }

  return result;
}

/**
 * Pure draft produced when a member picks one of their own virtual-shelf books
 * to prefill either the founder's "Definir Livro em Comum oficial" form or the
 * club's "Sugestões de título do clube" form.
 *
 * Strictly client-side convenience:
 * - Never mutates `saveData.books` or flips `sharedWithClub` (opt-in privacy preserved).
 * - Only accepts valid HTTPS cover URLs via `validateBookCoverUrl`.
 * - All resulting fields remain 100% editable before submission.
 */
export interface ShelfBookPrefillDraft {
  bookId: string;
  title: string;
  author: string;
  genre: string;
  targetPages: string;
  coverUrl: string;
  hasValidCoverUrl: boolean;
}

const SHELF_PICKER_STATUS_PRIORITY: Record<Book['status'], number> = {
  reading: 0,
  want_to_read: 1,
  paused: 2,
  completed: 3,
};

/**
 * Returns a non-mutating, user-friendly ordering of the player's shelf books for
 * quick club form prefill (currently reading & want-to-read first, then most
 * recently updated, then alphabetical title).
 */
export function sortShelfBooksForClubPicker(books: readonly Book[]): Book[] {
  return [...books].sort((a, b) => {
    const prioA = SHELF_PICKER_STATUS_PRIORITY[a.status] ?? 4;
    const prioB = SHELF_PICKER_STATUS_PRIORITY[b.status] ?? 4;
    if (prioA !== prioB) return prioA - prioB;

    const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    if (timeB !== timeA) return timeB - timeA;

    return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
  });
}

/**
 * Formats a compact, scannable `<option>` label for the "Puxar da minha estante"
 * quick-picker (e.g. `O Hobbit — J.R.R. Tolkien (310 pág.)`).
 */
export function formatShelfBookPickerLabel(book: Book): string {
  const title = book.title.trim() || 'Livro sem título';
  const author = book.author.trim();
  const hasPages =
    Number.isFinite(book.totalPages) &&
    book.totalPages >= 1 &&
    book.totalPages <= 10_000;

  const base = author ? `${title} — ${author}` : title;
  if (book.format === 'audiobook') {
    return hasPages
      ? `${base} (${Math.round(book.totalPages)} pág. · Audiolivro)`
      : `${base} (Audiolivro)`;
  }
  return hasPages ? `${base} (${Math.round(book.totalPages)} pág.)` : base;
}

/**
 * Extracts sanitized, editable form values from a book on the user's Estante
 * Virtual. Invalid/non-HTTPS covers are silently ignored (never injected).
 */
export function buildClubBookPrefillFromShelfBook(
  book: Book,
  options?: {
    defaultPages?: number;
    defaultGenre?: string;
  }
): ShelfBookPrefillDraft {
  const fallbackPages = Math.max(
    1,
    Math.min(10_000, Math.round(options?.defaultPages ?? 300))
  );
  const fallbackGenre = (options?.defaultGenre ?? 'Livro em Comum').slice(
    0,
    MAX_BOOK_GENRE_LENGTH
  );

  const safeTitle = book.title.trim().slice(0, MAX_BOOK_TITLE_LENGTH);
  const safeAuthor = book.author.trim().slice(0, MAX_BOOK_AUTHOR_LENGTH);
  const rawGenre = (book.genre || '').trim();
  const safeGenre = (rawGenre || fallbackGenre).slice(0, MAX_BOOK_GENRE_LENGTH);

  const rawPages = Math.round(Number(book.totalPages));
  const safePages =
    Number.isFinite(rawPages) && rawPages >= 1 && rawPages <= 10_000
      ? rawPages
      : fallbackPages;

  const coverCheck = validateBookCoverUrl(book.coverUrl ?? null);
  const safeCoverUrl =
    coverCheck.valid && coverCheck.normalized ? coverCheck.normalized : '';

  return {
    bookId: book.id,
    title: safeTitle,
    author: safeAuthor,
    genre: safeGenre,
    targetPages: String(safePages),
    coverUrl: safeCoverUrl,
    hasValidCoverUrl: Boolean(safeCoverUrl),
  };
}


