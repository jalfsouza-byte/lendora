import React, { useMemo, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Crown,
  Flame,
  Medal,
  Shield,
  Trophy,
} from 'lucide-react';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { getPlayerPawnColor } from '@/src/components/pawnVisuals';
import { formatRankingGapHint } from '@/src/components/club/clubPulseHelpers';
import {
  buildClubRankingRows,
  formatMonthLabelPtBr,
  formatWeekRangePtBr,
  getIsoWeekKeyFromDateKey,
  getMonthKeyFromDateKey,
} from '@/src/firebase/clubRankingHelpers';
import { formatRelativeClubSyncTime } from '@/src/firebase/clubProgressHelpers';
import type {
  ClubMember,
  ClubMemberRankingSummary,
  ClubRankingCategory,
  ClubRankingRow,
  ClubRankingSyncStatus,
  ClubReadingTimePeriod,
} from '@/src/types/club';

export interface ClubRankingSectionProps {
  currentUserUid: string;
  members: ClubMember[];
  rankingsByUid: Record<string, ClubMemberRankingSummary>;
  rankingSyncStatus: ClubRankingSyncStatus;
  todayKey: string;
  nowMs: number;
  sharedBookCountByUid?: Record<string, number>;
  onSelectMember?: (member: ClubMember) => void;
  embedded?: boolean;
  defaultCategory?: ClubRankingCategory;
}

interface UnifiedMemberRankEntry {
  member: ClubMember;
  row: ClubRankingRow | null;
  rowIndex: number;
  isCurrentUser: boolean;
}

const RANKING_FILTER_OPTIONS: Array<{
  id: ClubRankingCategory;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'reading_time', label: 'Tempo', icon: Clock },
  { id: 'streaks', label: 'Ofensiva', icon: Flame },
  { id: 'journey', label: 'Jornada', icon: Compass },
];

const READING_PERIOD_OPTIONS: Array<{
  id: ClubReadingTimePeriod;
  label: string;
}> = [
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mês' },
  { id: 'all_time', label: 'Histórico' },
];

function getRankMedallionStyle(row: ClubRankingRow | null): {
  containerClass: string;
  badgeClass: string;
  icon: 'gold' | 'silver' | 'bronze' | 'plain';
} {
  if (!row) {
    return {
      containerClass:
        'border-[#231B15]/15 bg-[#FAF5E8]/80 dark:border-[#8FA396]/25 dark:bg-[#1B221E]/85',
      badgeClass:
        'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/25 dark:bg-[#2B3630] dark:text-[#C9C0AE] dark:border-[#8FA396]/35',
      icon: 'plain',
    };
  }
  const hasScore = row.primaryValue > 0;
  if (hasScore && row.rank === 1) {
    return {
      containerClass: row.isCurrentUser
        ? 'border-[#145338] bg-[#FFFBEB] shadow-[0_2px_0_#231B15] dark:border-[#62D39A] dark:bg-[#312814] dark:shadow-[0_2px_0_#080B09]'
        : 'border-[#D9910F] bg-[#FFFBEB] dark:border-[#F7D463]/70 dark:bg-[#312814]',
      badgeClass: 'bg-[#F5CE52] text-[#231B15] border-[#231B15]',
      icon: 'gold',
    };
  }
  if (hasScore && row.rank === 2) {
    return {
      containerClass: row.isCurrentUser
        ? 'border-[#145338] bg-[#FAF5E8] dark:border-[#62D39A] dark:bg-[#1B221E]'
        : 'border-[#231B15]/35 bg-[#FAF5E8] dark:border-[#64766B] dark:bg-[#1B221E]',
      badgeClass: 'bg-[#E2E8F0] text-[#1E293B] border-[#231B15]',
      icon: 'silver',
    };
  }
  if (hasScore && row.rank === 3) {
    return {
      containerClass: row.isCurrentUser
        ? 'border-[#145338] bg-[#FAF5E8] dark:border-[#62D39A] dark:bg-[#1B221E]'
        : 'border-[#C99E5C] bg-[#FAF5E8] dark:border-[#C99E5C]/80 dark:bg-[#1B221E]',
      badgeClass: 'bg-[#F5C6A5] text-[#5B270A] border-[#231B15]',
      icon: 'bronze',
    };
  }
  return {
    containerClass: row.isCurrentUser
      ? 'border-[#145338] bg-[#EAF5EE]/75 dark:border-[#62D39A] dark:bg-[#163326]'
      : 'border-[#231B15]/20 bg-[#FAF5E8] dark:border-[#8FA396]/30 dark:bg-[#1B221E]',
    badgeClass:
      'bg-[#F2EBD9] text-[#231B15] border-[#231B15]/30 dark:bg-[#2B3630] dark:text-[#F5EFE1] dark:border-[#8FA396]/40',
    icon: 'plain',
  };
}

export const ClubRankingSection: React.FC<ClubRankingSectionProps> = ({
  currentUserUid,
  members,
  rankingsByUid,
  rankingSyncStatus,
  todayKey,
  nowMs,
  sharedBookCountByUid,
  onSelectMember,
  embedded = false,
  defaultCategory = 'streaks',
}) => {
  const [category, setCategory] = useState<ClubRankingCategory>(defaultCategory);
  const [period, setPeriod] = useState<ClubReadingTimePeriod>('week');
  const [rankingNoticeExpanded, setRankingNoticeExpanded] = useState(false);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members]
  );

  const memberByUid = useMemo(() => {
    const map = new Map<string, ClubMember>();
    for (const m of activeMembers) {
      map.set(m.uid, m);
    }
    return map;
  }, [activeMembers]);

  const currentWeekKey = useMemo(
    () => getIsoWeekKeyFromDateKey(todayKey),
    [todayKey]
  );
  const currentMonthKey = useMemo(
    () => getMonthKeyFromDateKey(todayKey),
    [todayKey]
  );

  const rows = useMemo(
    () =>
      buildClubRankingRows({
        category,
        period,
        currentUserUid,
        members: activeMembers,
        rankingsByUid,
        currentWeekKey,
        currentMonthKey,
        nowMs,
      }),
    [
      category,
      period,
      currentUserUid,
      activeMembers,
      rankingsByUid,
      currentWeekKey,
      currentMonthKey,
      nowMs,
    ]
  );

  // Unified member entries: ranked members first (in rank order), then active members with private ranking
  const unifiedEntries = useMemo<UnifiedMemberRankEntry[]>(() => {
    const entries: UnifiedMemberRankEntry[] = [];
    const seen = new Set<string>();

    rows.forEach((row, index) => {
      const member = memberByUid.get(row.uid);
      if (!member) return;
      seen.add(row.uid);
      entries.push({
        member,
        row,
        rowIndex: index,
        isCurrentUser: row.uid === currentUserUid,
      });
    });

    for (const member of activeMembers) {
      if (seen.has(member.uid)) continue;
      entries.push({
        member,
        row: null,
        rowIndex: -1,
        isCurrentUser: member.uid === currentUserUid,
      });
    }

    return entries;
  }, [rows, memberByUid, activeMembers, currentUserUid]);

  // Top 3 slots form the horizontal busts podium (ordered [2nd, 1st, 3rd] when 3 exist)
  const podiumVisualEntries = useMemo(() => {
    const topThree = unifiedEntries.slice(0, 3);
    if (topThree.length === 3) {
      return [topThree[1], topThree[0], topThree[2]];
    }
    return topThree;
  }, [unifiedEntries]);

  // Remaining participants (4th+ and any extra active members) appear right below the podium
  const remainingEntries = useMemo(
    () => unifiedEntries.slice(3),
    [unifiedEntries]
  );

  const periodCaption = useMemo(() => {
    if (category === 'reading_time') {
      if (period === 'week') {
        return `Semana · ${formatWeekRangePtBr(todayKey)}`;
      }
      if (period === 'month') {
        return `Mês · ${formatMonthLabelPtBr(currentMonthKey)}`;
      }
      return 'Acumulado histórico de leitura';
    }
    if (category === 'streaks') {
      return 'Dias seguidos com 10+ min de leitura';
    }
    return 'Avanço acumulado na Jornada';
  }, [category, period, todayKey, currentMonthKey]);

  const syncText =
    rankingSyncStatus === 'live'
      ? 'Ao vivo'
      : rankingSyncStatus === 'reconnecting' || rankingSyncStatus === 'error'
      ? 'Reconectando...'
      : rankingSyncStatus === 'syncing' || rankingSyncStatus === 'connecting'
      ? 'Sincronizando...'
      : 'Pronto';

  return (
    <section
      aria-label="Membros e Classificação do Clube"
      data-testid="club-ranking-podium-section"
      data-active-ranking-category={category}
      className={
        embedded
          ? 'rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] p-3.5 sm:p-4 space-y-3 shadow-[0_3px_0_#231B15] dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_3px_0_#080B09]'
          : 'p-4 sm:p-5 space-y-3.5 bg-[#FAF5E8] dark:bg-[#1B221E]'
      }
    >
      {/* Compact Header + Discreet Ranking Type Filter (Tempo | Ofensiva | Jornada) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-[#D9910F] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-tight dark:text-[#F5EFE1]">
              Classificação
            </h2>
          </div>
          <p className="text-[11px] font-semibold text-[#5C4C40] tabular-nums mt-0.5 dark:text-[#C9C0AE]">
            {periodCaption}
            <span aria-hidden="true"> · </span>
            <span>{syncText}</span>
          </p>
        </div>

        {/* Discreet Filter: Tempo / Ofensiva (default) / Jornada */}
        <div
          role="tablist"
          aria-label="Filtrar ranking por Tempo, Ofensiva ou Jornada"
          data-testid="club-ranking-filter"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#F2EBD9] border border-[#231B15]/20 shrink-0 dark:bg-[#212A25] dark:border-[#8FA396]/25"
        >
          {RANKING_FILTER_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = category === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`club-ranking-filter-${opt.id}`}
                onClick={() => setCategory(opt.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#231B15] text-[#FAF5E8]'
                    : 'text-[#5C4C40] hover:text-[#231B15] hover:bg-[#FAF5E8]/80 dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Discreet Period Switcher (only shown when Tempo is active) */}
      {category === 'reading_time' && (
        <div
          role="group"
          aria-label="Período do tempo de leitura"
          className="flex items-center gap-1 p-0.5 rounded-lg bg-[#F2EBD9]/80 border border-[#231B15]/15 dark:bg-[#212A25]/80 dark:border-[#8FA396]/25"
        >
          {READING_PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(opt.id)}
                className={`flex-1 min-h-[30px] px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#145338] text-[#F5CE52]'
                    : 'text-[#5C4C40] hover:bg-[#FAF5E8] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:bg-[#2B3630] dark:hover:text-[#F5EFE1]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Horizontal Member Busts & Visual Podium (1º, 2º, 3º) */}
      {podiumVisualEntries.length > 0 ? (
        <div
          aria-label="Pódio do clube"
          data-testid="club-podium-busts-row"
          className="rounded-2xl border-2 border-[#231B15]/20 bg-[#F2EBD9]/75 px-2.5 pt-3.5 pb-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]/75"
        >
          <div
            className={`grid items-end gap-2 sm:gap-3 ${
              podiumVisualEntries.length === 3
                ? 'grid-cols-3'
                : podiumVisualEntries.length === 2
                ? 'grid-cols-2 max-w-xs mx-auto'
                : 'grid-cols-1 max-w-[160px] mx-auto'
            }`}
          >
            {podiumVisualEntries.map((entry) => {
              const { member, row, isCurrentUser } = entry;
              const rank = row?.rank ?? null;
              const isFirst = rank === 1;
              const isSecond = rank === 2;
              const isThird = rank === 3;
              const sharedCount = sharedBookCountByUid?.[member.uid] ?? 0;

              const slotCardClass = isFirst
                ? 'border-[#231B15] bg-[#F5CE52]/35 shadow-[0_3px_0_#231B15] pt-2.5 pb-2.5 -mt-1.5 dark:border-[#F7D463]/75 dark:bg-[#312814] dark:shadow-[0_3px_0_#080B09]'
                : isSecond
                ? 'border-[#231B15]/45 bg-[#FAF5E8] shadow-[0_2px_0_rgba(35,27,21,0.22)] pt-2 pb-2 dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_2px_0_#080B09]'
                : isThird
                ? 'border-[#C99E5C] bg-[#FAF5E8] shadow-[0_2px_0_rgba(35,27,21,0.18)] pt-2 pb-2 dark:border-[#C99E5C]/80 dark:bg-[#1B221E] dark:shadow-[0_2px_0_#080B09]'
                : 'border-[#231B15]/20 bg-[#FAF5E8]/85 pt-2 pb-2 dark:border-[#8FA396]/30 dark:bg-[#1B221E]/90';

              const medalBadgeClass = isFirst
                ? 'bg-[#F5CE52] text-[#231B15] border-[#231B15]'
                : isSecond
                ? 'bg-[#E2E8F0] text-[#1E293B] border-[#231B15]'
                : isThird
                ? 'bg-[#F5C6A5] text-[#5B270A] border-[#231B15]'
                : 'bg-[#F2EBD9] text-[#5C4C40] border-[#231B15]/30 dark:bg-[#2B3630] dark:text-[#C9C0AE] dark:border-[#8FA396]/40';

              return (
                <button
                  key={`podium-${member.uid}`}
                  type="button"
                  data-testid={`club-podium-member-${member.uid}`}
                  data-podium-rank={rank !== null ? String(rank) : 'pending'}
                  onClick={() => onSelectMember?.(member)}
                  aria-label={`Abrir perfil de ${member.nickname}${
                    rank ? ` (${rank}º lugar)` : ''
                  }`}
                  title={`Ver perfil, trilha e estante de ${member.nickname}${
                    sharedCount > 0 ? ` (${sharedCount} livros)` : ''
                  }`}
                  className={`w-full rounded-xl border-2 px-1.5 sm:px-2.5 text-center flex flex-col items-center gap-1 transition-transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${slotCardClass}`}
                >
                  {/* Podium Rank Medallion (1º / 2º / 3º) */}
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-extrabold leading-none ${medalBadgeClass}`}
                  >
                    {isFirst ? (
                      <Crown className="w-3 h-3 text-[#92400E] dark:text-[#F7D463]" aria-hidden="true" />
                    ) : isSecond ? (
                      <Medal className="w-3 h-3 text-[#475569]" aria-hidden="true" />
                    ) : isThird ? (
                      <Award className="w-3 h-3 text-[#9A3412]" aria-hidden="true" />
                    ) : null}
                    <span>{rank !== null ? `${rank}º` : '—'}</span>
                  </span>

                  {/* Mascot Bust */}
                  <div className="pt-0.5">
                    <PawnAvatar
                      pawnId={member.pawnId}
                      size={isFirst ? 'lg' : 'md'}
                      isCurrentUser={isCurrentUser}
                      outlineColor={
                        getPlayerPawnColor(member.uid, isCurrentUser).contourHex
                      }
                    />
                  </div>

                  {/* Member Name Directly Below Mascot */}
                  <span className="text-xs font-extrabold text-[#231B15] truncate max-w-full leading-tight dark:text-[#F5EFE1]">
                    {member.nickname}
                  </span>

                  {/* Primary Metric Value */}
                  {row ? (
                    <span className="inline-flex items-center justify-center gap-0.5 font-mono text-[11px] font-extrabold text-[#145338] tabular-nums leading-none dark:text-[#62D39A]">
                      {category === 'streaks' && (
                        <Flame
                          className={`w-3 h-3 shrink-0 ${
                            row.primaryValue > 0
                              ? 'fill-[#F5CE52] text-[#D63B27] dark:text-[#FF8A7A]'
                              : 'text-[#5C4C40]/60'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{row.formattedPrimaryValue}</span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-[#5C4C40] dark:text-[#C9C0AE]">
                      Sincronizando
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-2.5 text-center text-[10.5px] font-medium text-[#5C4C40] dark:text-[#C9C0AE]">
            Toque no mascote para abrir perfil, trilha e estante compartilhada
          </p>
        </div>
      ) : (
        <div className="p-5 rounded-2xl border-2 border-dashed border-[#231B15]/25 bg-[#F2EBD9]/60 text-center space-y-1.5 dark:border-[#8FA396]/35 dark:bg-[#212A25]/60">
          <Trophy className="w-5 h-5 mx-auto text-[#5C4C40] dark:text-[#C9C0AE]" aria-hidden="true" />
          <p className="font-display text-sm font-bold text-[#231B15] dark:text-[#F5EFE1]">
            Nenhum participante no ranking ainda
          </p>
        </div>
      )}

      {/* Remaining Participants Below the Podium (4º+ and any members not in Top 3) */}
      {remainingEntries.length > 0 && (
        <ol
          className="space-y-1.5"
          aria-label="Classificação do clube"
          data-testid="club-ranking-remaining-list"
        >
          {remainingEntries.map((entry) => {
            const { member, row, rowIndex, isCurrentUser } = entry;
            const style = getRankMedallionStyle(row);
            const gapHint =
              row && rowIndex >= 0
                ? formatRankingGapHint(rows, rowIndex, category)
                : null;
            const memberStreak = rankingsByUid[member.uid]?.currentStreak ?? 0;

            return (
              <li key={member.uid}>
                <button
                  type="button"
                  data-testid={`club-ranking-member-${member.uid}`}
                  onClick={() => onSelectMember?.(member)}
                  aria-label={`Abrir perfil de ${member.nickname}${
                    row ? ` (${row.rank}º lugar)` : ''
                  }`}
                  className={`w-full text-left p-2.5 rounded-xl border-2 transition-colors hover:border-[#231B15] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] ${style.containerClass}`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg border-2 flex items-center justify-center shrink-0 font-mono text-xs font-extrabold tabular-nums ${style.badgeClass}`}
                        aria-label={
                          row
                            ? `${row.rank}º lugar${row.isTied ? ' (empate)' : ''}`
                            : 'Aguardando sincronização'
                        }
                      >
                        {row ? `${row.rank}º` : '—'}
                      </span>

                      <PawnAvatar
                        pawnId={member.pawnId}
                        size="sm"
                        isCurrentUser={isCurrentUser}
                        outlineColor={
                          getPlayerPawnColor(member.uid, isCurrentUser).contourHex
                        }
                      />

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs sm:text-sm font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                            {member.nickname}
                          </span>
                          {isCurrentUser && (
                            <span className="text-[10px] font-extrabold text-[#145338] shrink-0 dark:text-[#62D39A]">
                              · Você
                            </span>
                          )}
                          {memberStreak > 0 && category !== 'streaks' && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#D63B27] tabular-nums shrink-0 dark:text-[#FF8A7A]">
                              <Flame className="w-3 h-3 fill-[#F5CE52] text-[#D63B27] dark:text-[#FF8A7A]" />
                              <span>{memberStreak}d</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                          {row ? (
                            <>
                              {row.secondaryLabel}
                              {row.updatedAt ? (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>
                                    {formatRelativeClubSyncTime(row.updatedAt, nowMs)}
                                  </span>
                                </>
                              ) : null}
                            </>
                          ) : (
                            'Aguardando 1ª sincronização · Toque para ver perfil'
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-1">
                      <p className="font-mono text-xs sm:text-sm font-extrabold text-[#231B15] tabular-nums whitespace-nowrap dark:text-[#F5EFE1]">
                        {row ? row.formattedPrimaryValue : '—'}
                      </p>
                      {gapHint && (
                        <p className="text-[10px] font-bold text-[#145338] whitespace-nowrap tabular-nums dark:text-[#62D39A]">
                          {gapHint}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {/* Compact Collapsible Minimal Data Notice */}
      <div className="pt-1">
        <div className="rounded-xl border border-[#231B15]/12 bg-[#F2EBD9]/45 overflow-hidden dark:border-[#8FA396]/25 dark:bg-[#212A25]/45">
          <button
            type="button"
            aria-expanded={rankingNoticeExpanded}
            onClick={() => setRankingNoticeExpanded((v) => !v)}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-[10.5px] font-semibold text-[#5C4C40] hover:text-[#231B15] cursor-pointer transition-colors dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
          >
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <Shield className="w-3 h-3 text-[#145338] shrink-0 dark:text-[#62D39A]" />
              <span className="truncate font-bold text-[#231B15] dark:text-[#F5EFE1]">
                Competição amigável e dados mínimos
              </span>
            </span>
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#145338] shrink-0 whitespace-nowrap dark:text-[#62D39A]">
              <span>{rankingNoticeExpanded ? 'Ocultar' : 'Detalhes'}</span>
              {rankingNoticeExpanded ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </span>
          </button>
          {rankingNoticeExpanded && (
            <p className="px-3 pb-2.5 pt-1.5 border-t border-[#231B15]/10 text-[11px] text-[#3F3229] leading-relaxed dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
              Todos os integrantes ativos participam automaticamente enquanto
              estiverem no clube, usando apenas totais resumidos de sessões
              válidas concluídas (sem Modo Demonstração nem tempo pausado). Ao
              sair do clube, seu resumo é removido imediatamente.
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
