import {
  buildClubRankingRows,
  getIsoWeekKeyFromDateKey,
  getMonthKeyFromDateKey,
} from '@/src/firebase/clubRankingHelpers';
import { isClubChallengeMetaSharedBookDoc } from '@/src/firebase/clubSharedBooksHelpers';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import type {
  ClubMember,
  ClubMemberRankingSummary,
  ClubRankingCategory,
  ClubRankingRow,
  ClubSharedBook,
} from '@/src/types/club';
import type { PawnId } from '@/src/types/game';

export function formatPulseMinutes(minutes: number): string {
  const safe = Math.max(0, Math.floor(minutes));
  if (safe < 60) return `${safe} min`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}

export interface ClubPulseLeader {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  minutes: number;
  formattedMinutes: string;
  isCurrentUser: boolean;
}

export interface ClubPulseStreakMember {
  uid: string;
  nickname: string;
  pawnId: PawnId;
  currentStreak: number;
  isCurrentUser: boolean;
}

export interface ClubPulseFriendlyGap {
  headline: string;
  detail: string;
  tone: 'leading' | 'chasing' | 'tie' | 'invite';
}

export interface ClubPulseRaceSummary {
  headline: string;
  detail: string;
  tone: 'leading' | 'chasing' | 'tie';
}

export interface ClubWeeklyPulse {
  weeklyLeader: ClubPulseLeader | null;
  weeklyTotalMinutes: number;
  formattedWeeklyTotal: string;
  participatingInRankingsCount: number;
  activeStreaksCount: number;
  activeStreakMembers: ClubPulseStreakMember[];
  sharedReadingNowCount: number;
  totalSharedBooksCount: number;
  friendlyGap: ClubPulseFriendlyGap;
  hasActiveRace: boolean;
  raceSummary: ClubPulseRaceSummary | null;
}

/**
 * Pure selector computing the lively weekly club summary ("Pulso da Semana")
 * exclusively from already-subscribed club members, opt-in rankings, and opt-in
 * shared books. Zero extra Firestore reads or writes.
 */
export function computeClubWeeklyPulse(params: {
  currentUserUid: string;
  members: ClubMember[];
  rankingsByUid: Record<string, ClubMemberRankingSummary>;
  sharedBooks: ClubSharedBook[];
  todayKey: string;
  nowMs: number;
  ownStreakSummary?: ReadingStreakSummary;
}): ClubWeeklyPulse {
  const {
    currentUserUid,
    members,
    rankingsByUid,
    sharedBooks,
    todayKey,
    nowMs,
    ownStreakSummary,
  } = params;

  const activeMembers = members.filter((m) => m.status === 'active');
  const activeUidSet = new Set(activeMembers.map((m) => m.uid));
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

  const weeklyTotalMinutes = weeklyRows.reduce(
    (sum, r) => sum + Math.max(0, r.primaryValue),
    0
  );

  const topWeeklyRow = weeklyRows.find((r) => r.primaryValue > 0) ?? null;
  const weeklyLeader: ClubPulseLeader | null = topWeeklyRow
    ? {
        uid: topWeeklyRow.uid,
        nickname: topWeeklyRow.nickname,
        pawnId: topWeeklyRow.pawnId,
        minutes: topWeeklyRow.primaryValue,
        formattedMinutes: formatPulseMinutes(topWeeklyRow.primaryValue),
        isCurrentUser: topWeeklyRow.isCurrentUser,
      }
    : null;

  const activeStreakMembers: ClubPulseStreakMember[] = streakRows
    .filter((r) => r.primaryValue > 0)
    .map((r) => ({
      uid: r.uid,
      nickname: r.nickname,
      pawnId: r.pawnId,
      currentStreak: r.primaryValue,
      isCurrentUser: r.isCurrentUser,
    }));

  const activeSharedBooks = sharedBooks.filter(
    (b) => !isClubChallengeMetaSharedBookDoc(b) && activeUidSet.has(b.ownerUid)
  );
  const sharedReadingNowCount = activeSharedBooks.filter(
    (b) => b.status === 'reading'
  ).length;

  const ownWeeklyIndex = weeklyRows.findIndex((r) => r.isCurrentUser);
  const ownWeeklyRow = ownWeeklyIndex >= 0 ? weeklyRows[ownWeeklyIndex] : null;

  let friendlyGap: ClubPulseFriendlyGap;
  let raceSummary: ClubPulseRaceSummary | null = null;

  if (!ownWeeklyRow) {
    if (weeklyLeader) {
      friendlyGap = {
        headline: 'Entre no ritmo do clube',
        detail: `${weeklyLeader.nickname} já somou ${weeklyLeader.formattedMinutes} nesta semana.`,
        tone: 'invite',
      };
    } else if (ownStreakSummary && !ownStreakSummary.todayGoalMet) {
      friendlyGap = {
        headline: `Faltam ${ownStreakSummary.todayRemainingMinutes} min hoje`,
        detail: 'Conclua sua leitura de hoje para somar no ritmo semanal do clube.',
        tone: 'invite',
      };
    } else {
      friendlyGap = {
        headline: 'Inaugure a semana',
        detail: 'Sua primeira leitura válida desta semana acende o placar do clube.',
        tone: 'invite',
      };
    }
  } else if (!weeklyLeader) {
    friendlyGap = {
      headline: 'Semana zerada!',
      detail: 'Quem ler primeiro hoje abre a liderança do clube.',
      tone: 'invite',
    };
  } else if (ownWeeklyRow.rank === 1) {
    const tiedLeaders = weeklyRows.filter(
      (r) => r.rank === 1 && !r.isCurrentUser && r.primaryValue > 0
    );
    const runnerUp = weeklyRows.find(
      (r) => !r.isCurrentUser && r.rank > 1 && r.primaryValue > 0
    );
    if (tiedLeaders.length > 0) {
      friendlyGap = {
        headline: 'Empate no 1º lugar!',
        detail: `Você e ${tiedLeaders[0].nickname} dividem a ponta com ${formatPulseMinutes(ownWeeklyRow.primaryValue)}.`,
        tone: 'tie',
      };
      raceSummary = {
        headline: 'Empate no 1º lugar',
        detail: `Dividindo a ponta com ${tiedLeaders[0].nickname}`,
        tone: 'tie',
      };
    } else if (runnerUp) {
      const leadDiff = Math.max(1, ownWeeklyRow.primaryValue - runnerUp.primaryValue);
      friendlyGap = {
        headline: 'Você lidera a semana!',
        detail: `+${formatPulseMinutes(leadDiff)} à frente de ${runnerUp.nickname}.`,
        tone: 'leading',
      };
      raceSummary = {
        headline: `+${formatPulseMinutes(leadDiff)} de vantagem`,
        detail: `à frente de ${runnerUp.nickname}`,
        tone: 'leading',
      };
    } else {
      friendlyGap = {
        headline: 'Você abriu o ritmo!',
        detail: `${formatPulseMinutes(ownWeeklyRow.primaryValue)} lidos esta semana até agora.`,
        tone: 'leading',
      };
    }
  } else {
    // User is ranked below #1 — compute friendly gap to next person above
    const targetRow =
      weeklyRows
        .slice(0, ownWeeklyIndex)
        .reverse()
        .find((r) => r.primaryValue > ownWeeklyRow.primaryValue) ?? weeklyRows[0];

    const diffMinutes = Math.max(
      1,
      targetRow.primaryValue - ownWeeklyRow.primaryValue
    );
    friendlyGap = {
      headline: `A ${formatPulseMinutes(diffMinutes)} de ${targetRow.nickname}`,
      detail: `Você está em ${ownWeeklyRow.rank}º (${formatPulseMinutes(ownWeeklyRow.primaryValue)}) — uma sessão aproxima você do ${targetRow.rank}º lugar!`,
      tone: 'chasing',
    };
    raceSummary = {
      headline: `A ${formatPulseMinutes(diffMinutes)} de ${targetRow.nickname}`,
      detail: `${ownWeeklyRow.rank}º lugar na semana`,
      tone: 'chasing',
    };
  }

  return {
    weeklyLeader,
    weeklyTotalMinutes,
    formattedWeeklyTotal: formatPulseMinutes(weeklyTotalMinutes),
    participatingInRankingsCount: weeklyRows.length,
    activeStreaksCount: activeStreakMembers.length,
    activeStreakMembers,
    sharedReadingNowCount,
    totalSharedBooksCount: activeSharedBooks.length,
    friendlyGap,
    hasActiveRace: raceSummary !== null,
    raceSummary,
  };
}

/**
 * Formats a friendly proximity hint between adjacent club ranking rows
 * to keep comparisons light, motivating, and clear.
 */
export function formatRankingGapHint(
  rows: ClubRankingRow[],
  index: number,
  category: ClubRankingCategory
): string | null {
  const row = rows[index];
  if (!row || rows.length < 2) return null;

  const formatDelta = (delta: number): string => {
    if (category === 'reading_time') return formatPulseMinutes(delta);
    if (category === 'streaks') return delta === 1 ? '1 dia' : `${delta} dias`;
    return delta === 1 ? '1 passo' : `${delta} passos`;
  };

  if (index === 0) {
    if (row.primaryValue <= 0) return null;
    const nextRow = rows.find((r, i) => i > 0 && r.primaryValue < row.primaryValue);
    if (!nextRow) {
      return row.isTied ? 'Empate na liderança' : null;
    }
    const lead = row.primaryValue - nextRow.primaryValue;
    return lead > 0 ? `+${formatDelta(lead)} de vantagem` : null;
  }

  const aboveRow = rows[index - 1];
  if (!aboveRow) return null;

  if (row.primaryValue === aboveRow.primaryValue && row.primaryValue > 0) {
    return 'Mesmo ritmo';
  }

  const gap = aboveRow.primaryValue - row.primaryValue;
  if (gap > 0) {
    return `a ${formatDelta(gap)} do ${aboveRow.rank}º`;
  }

  return null;
}
