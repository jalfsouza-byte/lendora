import React from 'react';
import {
  Award,
  BookOpen,
  ChevronRight,
  Clock,
  Compass,
  Crosshair,
  Expand,
  Gift,
  Grid2x2,
  Headphones,
  Play,
  RotateCw,
  ScrollText,
  Sparkles,
  Timer,
  Trophy,
  Users,
} from 'lucide-react';
import {
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_TERRITORIES,
  EXPEDITION_BOARD_LENGTH,
  PAWNS,
  TROPHY_CATALOG,
  getExpeditionProgressPercent,
  getSegmentForTile,
  getTerritoryForTile,
} from '@/src/config/gameConfig';
import {
  evaluateEpicEligibility,
  evaluateFreeReadingProgress,
  getMissionStatusLabel,
  isFreeReadingMission,
} from '@/src/engine/gameEngine';
import type {
  AdventureClub,
  ClubProgressSyncStatus,
} from '@/src/types/club';
import type {
  GameSaveData,
  JourneyPlayerMarker,
  ScreenId,
} from '@/src/types/game';
import { ClubEmblemBadge } from '@/src/components/ClubEmblemBadge';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { getPlayerPawnColor } from '@/src/components/pawnVisuals';

interface JourneySidePanelProps {
  saveData: GameSaveData;
  formattedTimer: string | null;
  elapsedMs?: number;
  isMissionTimerFinished?: boolean;
  /** Active Adventure Club metadata (null when solo) */
  activeClub?: AdventureClub | null;
  /** Discreet real-time sync state for shared club positions */
  clubSyncStatus?: ClubProgressSyncStatus;
  /** Whether the current player opted into sharing their own board position with the club */
  ownSharingEnabled?: boolean;
  /** Active fellow Club participants (excluding current user) */
  otherPlayers?: JourneyPlayerMarker[];
  onNavigate: (screen: ScreenId) => void;
  onOpenRoulette: () => void;
  onOpenFreeReading: () => void;
  onOpenChronicle: () => void;
  onFocusTile?: (tileIndex: number, lapNumber?: number | null) => void;
}

function getClubSyncLabel(status: ClubProgressSyncStatus): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  switch (status) {
    case 'live':
      return {
        label: 'Ao vivo',
        dotClass: 'bg-[#187a4e]',
        textClass: 'text-[#187a4e]',
      };
    case 'syncing':
    case 'connecting':
      return {
        label: 'Sincronizando',
        dotClass: 'bg-[#1f56d6] animate-pulse',
        textClass: 'text-[#1f56d6]',
      };
    case 'reconnecting':
    case 'error':
      return {
        label: 'Reconectando',
        dotClass: 'bg-[#b45309] animate-pulse',
        textClass: 'text-[#b45309]',
      };
    case 'idle':
    default:
      return {
        label: 'Clube ativo',
        dotClass: 'bg-[#554238]',
        textClass: 'text-[#554238]',
      };
  }
}

export const JourneySidePanel: React.FC<JourneySidePanelProps> = ({
  saveData,
  formattedTimer,
  elapsedMs = 0,
  isMissionTimerFinished = false,
  activeClub = null,
  clubSyncStatus = 'idle',
  ownSharingEnabled = false,
  otherPlayers = [],
  onNavigate,
  onOpenRoulette,
  onOpenFreeReading,
  onOpenChronicle,
  onFocusTile,
}) => {
  const {
    profile,
    books,
    activeMission,
    dailyProgress,
    bingo,
    epicMissions,
    missionHistory,
    unlockedTrophies,
    personalRewards,
    adventureLog,
  } = saveData;

  const currentBook = books.find((b) => b.status === 'reading') ?? null;
  const bookProgressPct =
    currentBook &&
    currentBook.format !== 'audiobook' &&
    currentBook.totalPages > 0
      ? Math.min(
          100,
          Math.round((currentBook.currentPage / currentBook.totalPages) * 100)
        )
      : null;

  const markedBingoCount = bingo.cells.filter((c) => c.marked).length;
  const readyBingoCount = bingo.cells.filter(
    (c) => !c.marked && c.eligible
  ).length;

  const activeEpics = epicMissions.filter((e) => e.status === 'active');
  const eligibleEpicsCount = activeEpics.filter(
    (e) =>
      evaluateEpicEligibility(e, books, missionHistory).workflowState ===
      'eligible'
  ).length;

  const recentTrophies = unlockedTrophies.slice(-2).reverse();
  const unclaimedRewardsCount = personalRewards.filter(
    (r) => r.unlocked && !r.claimed
  ).length;
  const recentLog = adventureLog.slice(0, 2);

  const missionStatusLabel = activeMission
    ? getMissionStatusLabel(activeMission, isMissionTimerFinished)
    : null;
  const isFreeReadingActive = isFreeReadingMission(activeMission);
  const freeReadingProgress = isFreeReadingActive
    ? evaluateFreeReadingProgress(
        elapsedMs,
        Boolean(activeMission?.isDemoMode || profile.demoSpeedTimer)
      )
    : null;
  const freeReadingEligibleSteps =
    freeReadingProgress &&
    (activeMission?.isDemoMode ||
      profile.demoSpeedTimer ||
      activeMission?.isRewardedDaily !== false)
      ? freeReadingProgress.rewardSteps
      : 0;

  const handleMissionAction = () => {
    if (activeMission?.status === 'paused') {
      onNavigate('timer');
      return;
    }
    onOpenRoulette();
  };

  const currentTerritory = getTerritoryForTile(saveData.board.currentTile);
  const currentSegment = getSegmentForTile(saveData.board.currentTile);
  const expeditionPct = getExpeditionProgressPercent(saveData.board.currentTile);

  return (
    <aside
      aria-label="Informações da Aventura"
      className="hidden xl:flex xl:flex-col w-[308px] 2xl:w-[336px] shrink-0 space-y-2.5"
    >
      {/* 0. Grande Expedição Progress Card */}
      <section className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
            <Compass className="w-4 h-4 text-[#187a4e] dark:text-[#62D39A]" />
            <span>Grande Expedição</span>
          </h2>
          <span className="font-mono text-[11px] font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
            {saveData.board.currentTile}/{EXPEDITION_BOARD_LENGTH} ({expeditionPct}%)
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1" aria-hidden="true">
          {BOARD_TERRITORIES.map((ter) => {
            const tile = saveData.board.currentTile;
            const fillPct =
              tile >= ter.rangeEnd
                ? 100
                : tile < ter.rangeStart
                ? 0
                : Math.round(((tile - ter.rangeStart + 1) / 40) * 100);
            return (
              <div
                key={ter.id}
                className="h-2 rounded-full bg-[#ebdcb9] border border-[#231915]/30 overflow-hidden dark:bg-[#2B3630] dark:border-[#8FA396]/35"
                title={`${ter.name} (${ter.rangeStart}–${ter.rangeEnd})`}
              >
                <div
                  className="h-full transition-all"
                  style={{ width: `${fillPct}%`, backgroundColor: ter.accentHex }}
                />
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
            {currentTerritory.name}
          </span>
          <span className="font-semibold text-[#554238] truncate dark:text-[#C9C0AE]">
            Trecho {currentSegment.indexInTerritory}/4 · {currentSegment.name}
          </span>
        </div>
      </section>

      {/* 0B. Exploradores do Clube (Live Shared Positions when in an Active Club) */}
      {activeClub && (() => {
        const syncMeta = getClubSyncLabel(clubSyncStatus);
        const currentLap = saveData.board.lapsCompleted + 1;
        return (
          <section
            aria-label="Exploradores do Clube"
            className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2.5 dark:bg-[#1E2621]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ClubEmblemBadge emblemId={activeClub.emblemId} size="sm" />
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-bold text-[#231915] truncate leading-tight dark:text-[#F5EFE1]">
                    {activeClub.name}
                  </h2>
                  <p className="text-[10px] font-bold flex items-center gap-1.5 leading-tight mt-0.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    <span className={syncMeta.textClass}>{syncMeta.label}</span>
                    <span className="text-[#554238] dark:text-[#C9C0AE]">
                      · {activeClub.memberCount}/{activeClub.maxMembers}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('club')}
                className="text-[11px] font-bold text-[#1f56d6] hover:underline flex items-center gap-0.5 shrink-0 cursor-pointer dark:text-[#82B7FF]"
              >
                <span>Clube</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <ul className="space-y-1.5">
              {/* Current Player Row */}
              <li>
                <button
                  type="button"
                  onClick={() => onFocusTile?.(saveData.board.currentTile)}
                  className="w-full px-2 py-1.5 rounded-xl border border-[#231915]/25 bg-[#f8d35c]/30 hover:bg-[#f8d35c]/45 transition-colors flex items-center justify-between gap-2 text-left cursor-pointer dark:border-[#8FA396]/35"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <PawnAvatar
                      pawnId={profile.pawnId}
                      size="sm"
                      isCurrentUser={true}
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                        {profile.name}{' '}
                        <span className="text-[10px] text-[#b45309] dark:text-[#F7D463]">(Você)</span>
                      </span>
                      <span className="block text-[10px] font-semibold text-[#554238] truncate dark:text-[#C9C0AE]">
                        {currentTerritory.shortName} · Volta {currentLap}
                      </span>
                    </span>
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[11px] font-bold text-[#231915] tabular-nums shrink-0 dark:text-[#F5EFE1]">
                    <span>Casa {saveData.board.currentTile}</span>
                    <Crosshair className="w-3 h-3 text-[#b45309] dark:text-[#F7D463]" />
                  </span>
                </button>
              </li>

              {/* Fellow Club Explorers */}
              {otherPlayers.map((member) => {
                const memberTerritory = getTerritoryForTile(member.tileIndex);
                const memberLap = (member.lapsCompleted ?? 0) + 1;
                const isClassicRoute =
                  member.routeVersion === BOARD_ROUTE_VERSION_CLASSIC;
                const memberPct = getExpeditionProgressPercent(member.tileIndex);
                const memberColor = getPlayerPawnColor(
                  member.id,
                  false,
                  otherPlayers.map((p) => p.id)
                );
                return (
                  <li key={member.id}>
                    <button
                      type="button"
                      onClick={() => onFocusTile?.(member.tileIndex)}
                      aria-label={`Centralizar em ${member.name} na Casa ${member.tileIndex}`}
                      className="w-full px-2 py-1.5 rounded-xl border border-[#231915]/15 bg-[#f9f1de] hover:border-[#231915]/45 hover:bg-[#f5e6c4] transition-colors space-y-1 text-left cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#212A25]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 min-w-0">
                          <PawnAvatar
                            pawnId={member.pawnId}
                            size="sm"
                            outlineColor={memberColor.contourHex}
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                              {member.name}
                            </span>
                            <span className="block text-[10px] font-semibold text-[#554238] truncate dark:text-[#C9C0AE]">
                              {memberTerritory.shortName} · Volta {memberLap}
                              {isClassicRoute ? ' · 40c' : ''}
                            </span>
                          </span>
                        </span>
                        <span className="flex items-center gap-1 font-mono text-[11px] font-bold text-[#1f56d6] tabular-nums shrink-0 dark:text-[#82B7FF]">
                          <span>Casa {member.tileIndex}</span>
                          <Crosshair className="w-3 h-3" />
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#ebdcb9] overflow-hidden dark:bg-[#2B3630]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${memberPct}%`,
                            backgroundColor: memberTerritory.accentHex,
                          }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {otherPlayers.length === 0 && (
              <p className="text-[11px] text-[#554238] leading-snug px-0.5 dark:text-[#C9C0AE]">
                {activeClub.memberCount > 1
                  ? 'Nenhum amigo compartilhou a posição na jornada ainda.'
                  : 'Convide até 5 amigos na aba Clube para ver os peões deles caminhando nesta expedição.'}
              </p>
            )}

            <p className="text-[10px] text-[#554238]/85 leading-snug border-t border-[#231915]/10 pt-1.5 dark:border-[#8FA396]/25">
              Apenas membros que autorizaram compartilhar posição aparecem aqui.
            </p>
          </section>
        );
      })()}

      {/* 1. Active Mission / Quick Action Card */}
      <section className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
            <Clock className="w-4 h-4 text-[#d63628] dark:text-[#FF8A7A]" />
            <span>Próxima Sessão</span>
          </h2>
          <span className="font-mono text-[11px] font-bold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
            Hoje: {dailyProgress.rewardedQuickMissionsCount}/
            {profile.dailyQuickMissionLimit}
          </span>
        </div>

        {activeMission ? (
          <>
            <div className="px-2.5 py-2 rounded-xl border border-[#231915]/20 bg-[#f9f1de] space-y-0.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
              <p className="text-[11px] font-bold text-[#1f56d6] tabular-nums dark:text-[#82B7FF]">
                {isFreeReadingActive ? (
                  <>
                    {missionStatusLabel} · {formattedTimer ?? '00:00'} · +
                    {freeReadingEligibleSteps}{' '}
                    {freeReadingEligibleSteps === 1 ? 'casa' : 'casas'}
                  </>
                ) : (
                  <>
                    {missionStatusLabel} · {activeMission.durationMinutes} min ·{' '}
                    {activeMission.rewardSteps > 0
                      ? `+${activeMission.rewardSteps} ${
                          activeMission.rewardSteps === 1 ? 'casa' : 'casas'
                        }`
                      : 'Leitura livre'}
                  </>
                )}
              </p>
              <p className="text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                {activeMission.title}
              </p>
            </div>

            <button
              type="button"
              onClick={handleMissionAction}
              className={`w-full min-h-[38px] board-button px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                activeMission.status === 'paused'
                  ? 'bg-[#e5a00d] text-[#231915]'
                  : 'bg-[#187a4e] text-[#fdf9ef]'
              }`}
            >
              {activeMission.status === 'paused' ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    Retomar · {formattedTimer ?? '00:00'}
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Abrir Missão Sorteada</span>
                </>
              )}
            </button>
          </>
        ) : (
          <>
            <p className="text-xs text-[#554238] leading-snug dark:text-[#C9C0AE]">
              Escolha entre uma missão sorteada na Roleta ou o cronômetro progressivo da Leitura Livre.
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={onOpenRoulette}
                className="w-full min-h-[40px] board-button bg-[#d63628] text-[#fdf9ef] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <RotateCw className="w-3.5 h-3.5 shrink-0" />
                  <span>Girar Roleta</span>
                </span>
                <span className="text-[10px] font-semibold opacity-90">
                  Missão sorteada
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenFreeReading}
                className="w-full min-h-[40px] board-button bg-[#187a4e] text-[#fdf9ef] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Timer className="w-3.5 h-3.5 shrink-0" />
                  <span>Leitura Livre</span>
                </span>
                <span className="text-[10px] font-semibold opacity-90">
                  Cronômetro livre
                </span>
              </button>
            </div>
          </>
        )}
      </section>

      {/* 2. Current Book & Progress */}
      <section className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
            {currentBook?.format === 'audiobook' ? (
              <Headphones className="w-4 h-4 text-[#187a4e] dark:text-[#62D39A]" />
            ) : (
              <BookOpen className="w-4 h-4 text-[#187a4e] dark:text-[#62D39A]" />
            )}
            <span>Leitura Atual</span>
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="text-[11px] font-bold text-[#1f56d6] hover:underline flex items-center gap-0.5 cursor-pointer dark:text-[#82B7FF]"
          >
            <span>Biblioteca</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {currentBook ? (
          <div className="space-y-1.5">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                {currentBook.title}
              </p>
              <p className="text-[11px] text-[#554238] truncate dark:text-[#C9C0AE]">
                {currentBook.author}
              </p>
            </div>
            {bookProgressPct !== null ? (
              <div className="space-y-1">
                <div className="w-full h-2 rounded-full bg-[#ebdcb9] border border-[#231915]/40 overflow-hidden dark:bg-[#2B3630] dark:border-[#8FA396]/50">
                  <div
                    className="h-full bg-[#187a4e] transition-all"
                    style={{ width: `${bookProgressPct}%` }}
                  />
                </div>
                <p className="text-[11px] font-semibold text-[#554238] tabular-nums flex items-center justify-between dark:text-[#C9C0AE]">
                  <span>
                    Pág. {currentBook.currentPage}/{currentBook.totalPages}
                  </span>
                  <span className="font-bold text-[#187a4e] dark:text-[#62D39A]">
                    {bookProgressPct}%
                  </span>
                </p>
              </div>
            ) : (
              <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                Audiolivro em andamento
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="w-full p-2 rounded-xl border border-dashed border-[#231915]/35 bg-[#f9f1de] text-xs font-semibold text-[#554238] hover:text-[#231915] hover:border-[#231915] transition-colors cursor-pointer text-left dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
          >
            Nenhum livro em andamento. Escolha ou cadastre sua leitura.
          </button>
        )}
      </section>

      {/* 3. Desafios Summary (Bingo Literário 4×4) */}
      <section className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
            <Sparkles className="w-4 h-4 text-[#b45309] dark:text-[#F7D463]" />
            <span>Desafios</span>
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('challenges')}
            className="text-[11px] font-bold text-[#1f56d6] hover:underline flex items-center gap-0.5 cursor-pointer dark:text-[#82B7FF]"
          >
            <span>Abrir</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('bingo')}
          className="w-full p-2.5 rounded-xl border-2 border-[#231915]/20 hover:border-[#231915] bg-[#f9f1de] text-left transition-colors cursor-pointer space-y-0.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-[#554238] flex items-center gap-1 dark:text-[#C9C0AE]">
              <Grid2x2 className="w-3.5 h-3.5 text-[#b45309] dark:text-[#F7D463]" />
              <span>Bingo Literário 4×4</span>
            </span>
            {readyBingoCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#187a4e] text-[#fdf9ef] font-mono text-[10px] font-bold tabular-nums">
                {readyBingoCount}
              </span>
            )}
          </div>
          <p className="font-mono text-sm font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
            {markedBingoCount}/16
          </p>
          <p className="text-[10px] font-semibold text-[#554238] truncate dark:text-[#C9C0AE]">
            {readyBingoCount > 0
              ? `${readyBingoCount} para carimbar`
              : 'Cartela ativa de leitura'}
          </p>
        </button>
      </section>

      {/* 4. Recent Trophies & Unclaimed Rewards */}
      <section className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
            <Trophy className="w-4 h-4 text-[#e5a00d]" />
            <span>
              Troféus ({unlockedTrophies.length}/{TROPHY_CATALOG.length})
            </span>
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('trophies')}
            className="text-[11px] font-bold text-[#1f56d6] hover:underline flex items-center gap-0.5 cursor-pointer dark:text-[#82B7FF]"
          >
            <span>Coleção</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentTrophies.length === 0 ? (
          <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
            Conclua sua primeira sessão ou livro para inaugurar a galeria.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {recentTrophies.map((item) => {
              const def = TROPHY_CATALOG.find((t) => t.id === item.trophyId);
              return (
                <li
                  key={item.trophyId}
                  className="flex items-center gap-2 text-xs text-[#231915] dark:text-[#F5EFE1]"
                >
                  <span className="w-5 h-5 rounded-md border border-[#231915] bg-[#f8d35c] flex items-center justify-center shrink-0 dark:border-[#231B15]">
                    <Award className="w-3 h-3" />
                  </span>
                  <span className="font-semibold truncate">
                    {def?.title ?? item.trophyId}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {unclaimedRewardsCount > 0 && (
          <button
            type="button"
            onClick={() => onNavigate('trophies')}
            className="w-full pt-1.5 border-t border-[#231915]/15 text-[11px] font-bold text-[#d63628] flex items-center gap-1.5 cursor-pointer hover:underline dark:border-[#8FA396]/25 dark:text-[#FF8A7A]"
          >
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>
              {unclaimedRewardsCount} recompensa(s) para resgatar
            </span>
          </button>
        )}
      </section>

      {/* 5. Crônica da Jornada */}
      <section className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
            <ScrollText className="w-4 h-4 text-[#4338ca]" />
            <span>Crônica</span>
          </h2>
          <button
            type="button"
            onClick={onOpenChronicle}
            className="text-[11px] font-bold text-[#1f56d6] hover:underline flex items-center gap-0.5 cursor-pointer dark:text-[#82B7FF]"
          >
            <Expand className="w-3 h-3" />
            <span>Ver tudo</span>
          </button>
        </div>

        {recentLog.length === 0 ? (
          <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
            Seus passos, sessões e relíquias aparecerão aqui.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {recentLog.map((entry) => (
              <li
                key={entry.id}
                className="text-xs border-b border-[#231915]/10 last:border-b-0 pb-1 last:pb-0 dark:border-[#8FA396]/25"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-[#231915] leading-snug line-clamp-1 dark:text-[#F5EFE1]">
                    {entry.title}
                  </p>
                  {entry.stepsDelta > 0 && (
                    <span className="font-mono text-[11px] font-bold text-[#187a4e] shrink-0 tabular-nums dark:text-[#62D39A]">
                      +{entry.stepsDelta}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#554238] line-clamp-1 dark:text-[#C9C0AE]">
                  {entry.details}
                </p>
                {entry.tileIndex && onFocusTile && (
                  <button
                    type="button"
                    onClick={() =>
                      onFocusTile(entry.tileIndex!, entry.lapNumber ?? null)
                    }
                    className="mt-1 text-[10px] font-bold text-[#1f56d6] hover:underline cursor-pointer dark:text-[#82B7FF]"
                  >
                    Ver na Casa {entry.tileIndex} →
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 6. Clube de Aventura (Solo Teaser when not in a club yet) */}
      {!activeClub && (
        <section className="cardstock-panel-sm rounded-2xl p-3 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
              <Users className="w-4 h-4 text-[#1f56d6] dark:text-[#82B7FF]" />
              <span>Clube de Aventura</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('club')}
              className="text-[11px] font-bold text-[#1f56d6] hover:underline flex items-center gap-0.5 cursor-pointer dark:text-[#82B7FF]"
            >
              <span>Detalhes</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center -space-x-2 shrink-0">
              {PAWNS.map((pawn) => (
                <PawnAvatar
                  key={pawn.id}
                  pawnId={pawn.id}
                  size="sm"
                  className="w-7 h-7"
                />
              ))}
            </div>
            <p className="text-[11px] text-[#554238] leading-snug dark:text-[#C9C0AE]">
              Crie ou entre em um clube para ver seus amigos nesta trilha.
            </p>
          </div>
        </section>
      )}
    </aside>
  );
};
