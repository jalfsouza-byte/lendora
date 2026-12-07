import React, { useEffect, useRef } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Crosshair,
  Gem,
  Gift,
  Grid2x2,
  History,
  ScrollText,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  EXPEDITION_BOARD_LENGTH,
  TROPHY_CATALOG,
} from '@/src/config/gameConfig';
import type {
  AdventureClub,
  ClubProgressSyncStatus,
} from '@/src/types/club';
import type {
  ActiveMission,
  BoardState,
  JourneyAchievementRecord,
  JourneyPlayerMarker,
  PawnId,
  ScreenId,
} from '@/src/types/game';
import {
  DAILY_STREAK_GOAL_MINUTES,
  type ReadingStreakSummary,
} from '@/src/engine/readingStreak';
import { ClubEmblemBadge } from '@/src/components/ClubEmblemBadge';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { getPlayerPawnColor } from '@/src/components/pawnVisuals';
import { LanternFlameIcon } from '@/src/components/reading/ReadingStreakWidgets';

export type JourneyHudSheetId =
  | 'territories'
  | 'streak_quota'
  | 'challenges'
  | 'collection'
  | 'club';

export interface JourneyHudTerritoryItem {
  id: number;
  name: string;
  shortName: string;
  subtitle: string;
  rangeLabel: string;
  startTile: number;
  endTile: number;
  headerBg: string;
}

export interface JourneyMobileHudProps {
  pawnId: PawnId;
  playerName: string;
  displayedTile: number;
  nextTileIndex: number;
  currentLapNumber: number;
  expeditionProgressPct: number;
  board: BoardState;
  currentTerritory: JourneyHudTerritoryItem;
  currentSegmentIndex: number;
  currentSegmentName: string;
  territories: JourneyHudTerritoryItem[];
  friendsByTerritory: Map<number, JourneyPlayerMarker[]>;
  allTerritoriesExpanded: boolean;
  // Daily quota, streak, challenges, collection
  streakSummary?: ReadingStreakSummary;
  dailyCount: number;
  dailyLimit: number;
  stampsCount: number;
  markedBingoCount: number;
  readyBingoCount: number;
  activeEpicsCount: number;
  eligibleEpicsCount: number;
  relicsCount: number;
  unlockedTrophiesCount: number;
  unclaimedRewardsCount: number;
  // Lap history & legacy achievements
  availableLaps: number[];
  selectedLapFilter: 'current' | 'all' | number;
  legacyClassicRouteAchievements: JourneyAchievementRecord[];
  legacyUnlocatedAchievements: JourneyAchievementRecord[];
  // Club
  activeClub: AdventureClub | null;
  clubSyncStatus: ClubProgressSyncStatus;
  ownSharingEnabled: boolean;
  otherPlayers: JourneyPlayerMarker[];
  animatedFriendTiles: Record<string, number>;
  // Active session strip
  activeMission: ActiveMission | null;
  activeMissionLabel: string | null;
  formattedTimer: string | null;
  isFreeReadingActive: boolean;
  freeReadingEligibleSteps: number;
  isReadingMode: boolean;
  // Sheet state
  activeSheet: JourneyHudSheetId | null;
  /** Controls whether the sticky top shortcut bar is currently revealed (collapsed on initial Jornada entry until user scrolls) */
  isVisible?: boolean;
  /** Reports the actual rendered pixel height of the return strip so the board reserves exact top clearance */
  onMeasuredHeightChange?: (heightPx: number) => void;
  onOpenSheet: (sheet: JourneyHudSheetId) => void;
  onCloseSheet: () => void;
  // Handlers
  onScrollToPawn: () => void;
  onJumpToTerritory: (territoryId: number) => void;
  onToggleExpandAllTerritories: () => void;
  onSelectLapFilter: (filter: 'current' | 'all' | number) => void;
  onInspectAchievements: (list: JourneyAchievementRecord[]) => void;
  onFocusFriendTile: (tileIndex: number) => void;
  onNavigate: (screen: ScreenId) => void;
  onOpenClubRhythm?: () => void;
  onOpenFreeReading: () => void;
  onOpenRoulette: () => void;
  onOpenChronicle: () => void;
}

export const JourneyMobileHud: React.FC<JourneyMobileHudProps> = ({
  pawnId,
  playerName,
  displayedTile,
  nextTileIndex,
  currentLapNumber,
  expeditionProgressPct,
  board,
  currentTerritory,
  currentSegmentIndex,
  currentSegmentName,
  territories,
  friendsByTerritory,
  allTerritoriesExpanded,
  streakSummary,
  dailyCount,
  dailyLimit,
  stampsCount,
  markedBingoCount,
  readyBingoCount,
  activeEpicsCount,
  eligibleEpicsCount,
  relicsCount,
  unlockedTrophiesCount,
  unclaimedRewardsCount,
  availableLaps,
  selectedLapFilter,
  legacyClassicRouteAchievements,
  legacyUnlocatedAchievements,
  activeClub,
  clubSyncStatus,
  ownSharingEnabled,
  otherPlayers,
  animatedFriendTiles,
  activeMission,
  isReadingMode: _isReadingMode,
  activeSheet,
  isVisible = true,
  onMeasuredHeightChange,
  onOpenSheet,
  onCloseSheet,
  onScrollToPawn,
  onJumpToTerritory,
  onToggleExpandAllTerritories,
  onSelectLapFilter,
  onInspectAchievements,
  onFocusFriendTile,
  onNavigate,
  onOpenClubRhythm,
  onOpenFreeReading,
  onOpenRoulette: _onOpenRoulette,
  onOpenChronicle,
}) => {
  const returnStripRef = useRef<HTMLDivElement | null>(null);

  // Measure actual rendered height of the floating return strip so the first territory card never gets overlapped
  useEffect(() => {
    if (!onMeasuredHeightChange) return;
    const el = returnStripRef.current;
    if (!el) return;

    const reportHeight = () => {
      const rect = el.getBoundingClientRect();
      if (rect.height > 0) {
        onMeasuredHeightChange(Math.ceil(rect.height));
      }
    };

    reportHeight();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      reportHeight();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onMeasuredHeightChange, isVisible]);

  // Close active bottom sheet with Escape key
  useEffect(() => {
    if (!activeSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseSheet();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSheet, onCloseSheet]);

  const currentStreak = streakSummary?.currentStreak ?? 0;
  const todayGoalMet = Boolean(streakSummary?.todayGoalMet);

  const clubStatusShort =
    clubSyncStatus === 'live'
      ? 'Ao vivo'
      : clubSyncStatus === 'reconnecting' || clubSyncStatus === 'error'
      ? 'Reconectando'
      : 'Sincronizando';

  return (
    <>
      {/* 1. COMPACT RETURN-TO-CHARACTER STRIP (hidden while viewing current tile; appears only when scrolled away) */}
      <div
        data-testid="journey-sticky-hud"
        data-hud-visible={isVisible ? 'true' : 'false'}
        className="sticky z-30 bg-[#FAF5E8] top-[62px] sm:top-[66px] lg:top-0 -mx-4 sm:-mx-6 lg:mx-0 h-0 overflow-visible dark:bg-[#1B221E]"
      >
        <div
          ref={returnStripRef}
          aria-hidden={!isVisible}
          data-testid="journey-return-strip"
          className={`absolute inset-x-0 top-0 bg-[#FAF5E8] border-b-2 border-[#231B15]/15 shadow-[0_3px_10px_rgba(35,27,21,0.08)] px-4 sm:px-6 lg:px-0 pt-2.5 sm:pt-3 lg:pt-3 pb-2.5 transition-all duration-200 ease-out motion-reduce:transition-none dark:bg-[#1B221E] dark:border-[#8FA396]/25 ${
            isVisible
              ? 'opacity-100 translate-y-0 visible pointer-events-auto'
              : 'opacity-0 -translate-y-3 invisible pointer-events-none'
          }`}
        >
          {/* Compact Character Avatar + Return-to-Position Bar */}
          <section
            aria-label="Retornar à posição atual na Jornada"
            className="cardstock-panel-sm rounded-2xl px-3 py-2 sm:px-3.5 sm:py-2.5 bg-[#fdf9ef] space-y-2 dark:bg-[#1E2621]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <PawnAvatar pawnId={pawnId} size="sm" isCurrentUser={true} />
                <div className="min-w-0">
                  <p className="font-display text-sm sm:text-base font-bold text-[#231915] truncate leading-tight dark:text-[#F5EFE1]">
                    {currentTerritory.shortName}
                  </p>
                  <p className="text-[11px] sm:text-xs font-semibold text-[#554238] tabular-nums truncate dark:text-[#C9C0AE]">
                    Casa {displayedTile}/{EXPEDITION_BOARD_LENGTH} · {expeditionProgressPct}% concluído
                    {currentLapNumber > 1 ? ` · V${currentLapNumber}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="journey-return-to-pawn-button"
                  onClick={onScrollToPawn}
                  title={`Voltar para a Casa ${displayedTile}`}
                  aria-label={`Centralizar na Casa ${displayedTile}`}
                  className="w-auto shrink-0 min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl border-2 border-[#231915] bg-[#F5CE52] text-[#231B15] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer active:translate-y-0.5 hover:bg-[#fbd96f] transition-colors whitespace-nowrap shadow-[0_2px_0_#231B15] dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]"
                >
                  <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">Casa {displayedTile}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenSheet('territories')}
                  title="Ver territórios, voltas e Crônica da Jornada"
                  aria-label="Abrir detalhes dos 4 territórios e histórico"
                  className="w-auto shrink-0 min-h-[36px] min-w-[36px] px-2 py-1.5 rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] hover:border-[#231915] text-[#231915] text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  <Compass className="w-4 h-4 text-[#145338] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
                  <span className="hidden sm:inline">Territórios</span>
                </button>
              </div>
            </div>

            {/* Slim Clickable 4-Territory Micro Progress Strip */}
            <button
              type="button"
              onClick={() => onOpenSheet('territories')}
              aria-label={`Progresso nos 4 territórios: ${currentTerritory.name}, ${expeditionProgressPct}% concluído. Toque para ver os territórios`}
              className="w-full grid grid-cols-4 gap-1 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] rounded-md"
            >
              {territories.map((ter) => {
                const isCompleted =
                  displayedTile >= ter.endTile ||
                  (board.completedTerritoriesThisLap || []).includes(ter.id);
                const fillPct = isCompleted
                  ? 100
                  : displayedTile < ter.startTile
                  ? 0
                  : Math.round(((displayedTile - ter.startTile + 1) / 40) * 100);
                const isActive = ter.id === currentTerritory.id;
                return (
                  <span
                    key={ter.id}
                    className={`h-1.5 rounded-full bg-[#e6d6b3] overflow-hidden block transition-transform ${
                      isActive ? 'ring-1 ring-[#231915]/60' : ''
                    }`}
                  >
                    <span
                      className="block h-full transition-all"
                      style={{
                        width: `${fillPct}%`,
                        backgroundColor: ter.headerBg,
                      }}
                    />
                  </span>
                );
              })}
            </button>
          </section>
        </div>
      </div>

      {/* 3. ON-DEMAND DETAIL BOTTOM SHEET / MODAL */}
      {activeSheet && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Detalhes da Jornada"
          onClick={onCloseSheet}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t-[2.5px] border-x-[2.5px] sm:border-[2.5px] border-[#231915] bg-[#fdf9ef] shadow-[0_-6px_24px_rgba(35,25,21,0.28)] sm:shadow-[0_6px_0_#231915] max-h-[84vh] flex flex-col overflow-hidden dark:border-[#64766B] dark:bg-[#1E2621]"
          >
            {/* Mobile Drag Handle */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-[#231915]/25" />
            </div>

            {/* Sheet Header */}
            <div className="px-5 py-3 border-b border-[#231915]/15 flex items-center justify-between gap-3 shrink-0 dark:border-[#8FA396]/25">
              <h2 className="font-display text-lg font-bold text-[#231915] dark:text-[#F5EFE1]">
                {activeSheet === 'territories' && 'Territórios e Expedição'}
                {activeSheet === 'streak_quota' && 'Ofensiva e Cota Diária'}
                {activeSheet === 'challenges' && 'Bingo 4×4'}
                {activeSheet === 'collection' && 'Troféus e Relíquias'}
                {activeSheet === 'club' &&
                  (activeClub ? activeClub.name : 'Clube de Aventura')}
              </h2>
              <button
                type="button"
                onClick={onCloseSheet}
                aria-label="Fechar painel"
                className="w-9 h-9 rounded-xl border border-[#231915]/25 bg-[#f9f1de] hover:bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:hover:bg-[#324038] dark:text-[#F5EFE1]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sheet Scrollable Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* SHEET: TERRITORIES & HISTORY */}
              {activeSheet === 'territories' && (
                <>
                  <div className="p-3 rounded-xl border border-[#231915]/20 bg-[#f9f1de] flex items-center justify-between gap-2 text-xs dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                    <div className="min-w-0">
                      <p className="font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                        {currentTerritory.name}
                      </p>
                      <p className="text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                        Casa {displayedTile}/{EXPEDITION_BOARD_LENGTH} · Trecho{' '}
                        {currentSegmentIndex}/4 ({currentSegmentName})
                      </p>
                      <p className="text-[11px] text-[#554238] tabular-nums mt-0.5 dark:text-[#C9C0AE]">
                        Volta {currentLapNumber} · {board.totalSteps} passos · Próxima: Casa {nextTileIndex}
                      </p>
                    </div>
                    <span className="font-mono text-base font-bold text-[#187a4e] tabular-nums shrink-0 dark:text-[#62D39A]">
                      {expeditionProgressPct}%
                    </span>
                  </div>

                  <div className="space-y-2">
                    {territories.map((ter) => {
                      const isActive = ter.id === currentTerritory.id;
                      const isCompleted =
                        displayedTile >= ter.endTile ||
                        (board.completedTerritoriesThisLap || []).includes(ter.id);
                      const fillPct = isCompleted
                        ? 100
                        : displayedTile < ter.startTile
                        ? 0
                        : Math.round(((displayedTile - ter.startTile + 1) / 40) * 100);
                      const terFriends = friendsByTerritory.get(ter.id) ?? [];

                      return (
                        <button
                          key={ter.id}
                          type="button"
                          onClick={() => {
                            onCloseSheet();
                            onJumpToTerritory(ter.id);
                          }}
                          className={`w-full p-3 rounded-xl border-2 text-left space-y-1.5 cursor-pointer transition-colors ${
                            isActive
                              ? 'border-[#231915] bg-[#f8d35c]/30 dark:border-[#64766B]'
                              : 'border-[#231915]/20 bg-[#fdf9ef] hover:border-[#231915]/60 dark:border-[#8FA396]/25 dark:bg-[#1E2621]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                                T{ter.id}. {ter.name}
                              </p>
                              <p className="text-[11px] text-[#554238] truncate dark:text-[#C9C0AE]">
                                {ter.rangeLabel} · {ter.subtitle}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {terFriends.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#1f56d6] text-[#fdf9ef] font-mono text-[10px] font-bold">
                                  {terFriends.length}{' '}
                                  {terFriends.length === 1 ? 'amigo' : 'amigos'}
                                </span>
                              )}
                              {isCompleted && (
                                <CheckCircle2
                                  className="w-4 h-4"
                                  style={{ color: ter.headerBg }}
                                  aria-hidden="true"
                                />
                              )}
                              <ChevronRight className="w-4 h-4 text-[#554238] dark:text-[#C9C0AE]" />
                            </div>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#ebdcb9] overflow-hidden dark:bg-[#2B3630]">
                            <div
                              className="h-full transition-all"
                              style={{
                                width: `${fillPct}%`,
                                backgroundColor: ter.headerBg,
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Territory expand toggle + Chronicle shortcut */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onToggleExpandAllTerritories();
                        onCloseSheet();
                      }}
                      className="min-h-[42px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] hover:border-[#231915] text-xs font-bold text-[#231915] cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                    >
                      {allTerritoriesExpanded
                        ? 'Focar território atual'
                        : 'Expandir 4 territórios'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onCloseSheet();
                        onOpenChronicle();
                      }}
                      className="min-h-[42px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] hover:border-[#231915] text-xs font-bold text-[#1f56d6] flex items-center justify-center gap-1.5 cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#82B7FF]"
                    >
                      <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Abrir Crônica</span>
                    </button>
                  </div>

                  {/* Lap history selector & legacy achievements (only when present) */}
                  {(availableLaps.length > 1 ||
                    legacyClassicRouteAchievements.length > 0 ||
                    legacyUnlocatedAchievements.length > 0) && (
                    <div className="pt-3 border-t border-[#231915]/15 space-y-2.5 dark:border-[#8FA396]/25">
                      {availableLaps.length > 1 && (
                        <div className="space-y-1.5">
                          <span className="text-xs font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
                            <History className="w-3.5 h-3.5 text-[#1f56d6] dark:text-[#82B7FF]" />
                            <span>Revisitar voltas</span>
                          </span>
                          <div
                            role="tablist"
                            aria-label="Filtrar conquistas por volta"
                            className="flex items-center gap-1 p-1 rounded-xl bg-[#ebdcb9] overflow-x-auto dark:bg-[#2B3630]"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={selectedLapFilter === 'current'}
                              onClick={() => onSelectLapFilter('current')}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                                selectedLapFilter === 'current'
                                  ? 'bg-[#231915] text-[#fdf9ef]'
                                  : 'text-[#554238] dark:text-[#C9C0AE]'
                              }`}
                            >
                              Volta atual ({currentLapNumber})
                            </button>
                            {availableLaps
                              .filter((lap) => lap !== currentLapNumber)
                              .map((lap) => (
                                <button
                                  key={lap}
                                  type="button"
                                  role="tab"
                                  aria-selected={selectedLapFilter === lap}
                                  onClick={() => onSelectLapFilter(lap)}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                                    selectedLapFilter === lap
                                      ? 'bg-[#231915] text-[#fdf9ef]'
                                      : 'text-[#554238] dark:text-[#C9C0AE]'
                                  }`}
                                >
                                  Volta {lap}
                                </button>
                              ))}
                            <button
                              type="button"
                              role="tab"
                              aria-selected={selectedLapFilter === 'all'}
                              onClick={() => onSelectLapFilter('all')}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                                selectedLapFilter === 'all'
                                  ? 'bg-[#231915] text-[#fdf9ef]'
                                  : 'text-[#554238] dark:text-[#C9C0AE]'
                              }`}
                            >
                              Todas
                            </button>
                          </div>
                        </div>
                      )}

                      {legacyClassicRouteAchievements.length > 0 && (
                        <div className="flex items-center justify-between gap-2 text-xs text-[#554238] dark:text-[#C9C0AE]">
                          <span>
                            {legacyClassicRouteAchievements.length} conquista(s) do percurso clássico (40 casas)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onCloseSheet();
                              onInspectAchievements(legacyClassicRouteAchievements);
                            }}
                            className="font-bold text-[#1f56d6] hover:underline shrink-0 cursor-pointer dark:text-[#82B7FF]"
                          >
                            Ver histórico
                          </button>
                        </div>
                      )}

                      {legacyUnlocatedAchievements.length > 0 && (
                        <div className="flex items-center justify-between gap-2 text-xs text-[#554238] dark:text-[#C9C0AE]">
                          <span>
                            {legacyUnlocatedAchievements.length} conquista(s) anterior(es) sem casa registrada
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onCloseSheet();
                              onInspectAchievements(legacyUnlocatedAchievements);
                            }}
                            className="font-bold text-[#1f56d6] hover:underline shrink-0 cursor-pointer dark:text-[#82B7FF]"
                          >
                            Inspecionar
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* SHEET: STREAK & DAILY QUOTA */}
              {activeSheet === 'streak_quota' && (
                <>
                  <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#f9f1de] flex items-center gap-3 dark:border-[#64766B] dark:bg-[#212A25]">
                    <LanternFlameIcon
                      state={
                        todayGoalMet
                          ? 'lit'
                          : currentStreak > 0 ||
                            (streakSummary?.todayEffectiveMinutes ?? 0) > 0
                          ? 'waiting'
                          : 'unlit'
                      }
                      className="w-11 h-11 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-display text-lg font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                          {currentStreak}{' '}
                          {currentStreak === 1 ? 'dia' : 'dias'} de ofensiva
                        </p>
                        <span className="text-xs font-bold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                          Recorde: {streakSummary?.longestStreak ?? 0}
                        </span>
                      </div>
                      <p className="text-xs text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                        {todayGoalMet
                          ? `Ofensiva mantida hoje (${streakSummary?.todayEffectiveMinutes ?? 0} min lidos).`
                          : `Você leu ${streakSummary?.todayEffectiveMinutes ?? 0} de ${DAILY_STREAK_GOAL_MINUTES} minutos hoje · faltam ${streakSummary?.todayRemainingMinutes ?? DAILY_STREAK_GOAL_MINUTES} min.`}
                      </p>
                      <div className="w-full h-2 rounded-full bg-[#e4d6b7] overflow-hidden">
                        <div
                          className={`h-full ${
                            todayGoalMet ? 'bg-[#187a4e]' : 'bg-[#e5a00d]'
                          }`}
                          style={{
                            width: `${Math.round(
                              (streakSummary?.todayProgressRatio ?? 0) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-[#231915]/25 bg-[#fdf9ef] space-y-1 dark:border-[#8FA396]/35 dark:bg-[#1E2621]">
                    <div className="flex items-center justify-between text-xs font-bold text-[#231915] dark:text-[#F5EFE1]">
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-[#1f56d6] dark:text-[#82B7FF]" />
                        <span>Cota diária de sessões recompensadas</span>
                      </span>
                      <span className="font-mono tabular-nums">
                        {dailyCount}/{dailyLimit}
                      </span>
                    </div>
                    <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                      Compartilhada entre Leitura Livre e Roleta. Após atingir a cota do dia, você continua lendo normalmente e mantendo sua ofensiva diária.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onCloseSheet();
                        if (activeMission) {
                          onNavigate('timer');
                        } else {
                          onOpenFreeReading();
                        }
                      }}
                      className="min-h-[44px] board-button bg-[#187a4e] text-[#fdf9ef] px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Ir para Leitura
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onCloseSheet();
                        if (onOpenClubRhythm) {
                          onOpenClubRhythm();
                        } else {
                          onNavigate('club');
                        }
                      }}
                      className="min-h-[44px] px-3 py-2 rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] hover:border-[#231915] text-xs font-bold text-[#231915] leading-tight cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                    >
                      Ritmo &amp; Calendário no Clube
                    </button>
                  </div>
                </>
              )}

              {/* SHEET: CHALLENGES (BINGO 4x4) */}
              {activeSheet === 'challenges' && (
                <>
                  <div className="p-3.5 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de] flex items-center justify-between gap-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#d63628] dark:text-[#FF8A7A]">
                        <Grid2x2 className="w-4 h-4 shrink-0" />
                        <span>Bingo Literário 4×4</span>
                      </div>
                      <p className="text-xs font-semibold text-[#554238] dark:text-[#C9C0AE]">
                        {readyBingoCount > 0
                          ? `${readyBingoCount} desafio(s) pronto(s) para carimbar`
                          : `${stampsCount} selos carimbados no mapa`}
                      </p>
                    </div>
                    <p className="font-mono text-2xl font-bold text-[#231915] tabular-nums shrink-0 dark:text-[#F5EFE1]">
                      {markedBingoCount}/16
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onCloseSheet();
                      onNavigate('bingo');
                    }}
                    className="w-full min-h-[44px] board-button bg-[#d63628] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Abrir Bingo 4×4
                  </button>
                </>
              )}

              {/* SHEET: COLLECTION (TROPHIES & RELICS) */}
              {activeSheet === 'collection' && (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de] space-y-1 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#5b36a8]">
                        <Gem className="w-4 h-4 shrink-0" />
                        <span>Relíquias</span>
                      </div>
                      <p className="font-mono text-xl font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                        {relicsCount}/3
                      </p>
                      <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                        Casas 30, 90 e 150
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de] space-y-1 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#b45309] dark:text-[#F7D463]">
                        <Trophy className="w-4 h-4 shrink-0" />
                        <span>Troféus</span>
                      </div>
                      <p className="font-mono text-xl font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                        {unlockedTrophiesCount}/{TROPHY_CATALOG.length}
                      </p>
                      <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                        Galeria literária
                      </p>
                    </div>
                  </div>

                  {unclaimedRewardsCount > 0 && (
                    <div className="p-3 rounded-xl border border-[#187a4e]/40 bg-[#eef8f1] flex items-center gap-2 text-xs font-bold text-[#187a4e] dark:border-[#62D39A]/40 dark:text-[#62D39A]">
                      <Gift className="w-4 h-4 shrink-0" />
                      <span>
                        {unclaimedRewardsCount} recompensa(s) pessoal(is) pronta(s) para resgatar!
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onCloseSheet();
                      onNavigate('trophies');
                    }}
                    className="w-full min-h-[46px] board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    Abrir Troféus e Relíquias
                  </button>
                </>
              )}

              {/* SHEET: CLUB EXPLORERS */}
              {activeSheet === 'club' && (
                <>
                  {activeClub ? (
                    <>
                      <div className="p-3 rounded-xl border border-[#231915]/20 bg-[#f9f1de] flex items-center justify-between gap-2.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ClubEmblemBadge emblemId={activeClub.emblemId} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                              {activeClub.name}
                            </p>
                            <p className="text-[11px] font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                              {clubStatusShort} · {activeClub.memberCount}/
                              {activeClub.maxMembers} participantes
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onCloseSheet();
                            onNavigate('club');
                          }}
                          className="text-xs font-bold text-[#1f56d6] hover:underline shrink-0 cursor-pointer dark:text-[#82B7FF]"
                        >
                          Ver Clube
                        </button>
                      </div>

                      <ul className="space-y-2">
                        <li>
                          <button
                            type="button"
                            onClick={() => {
                              onCloseSheet();
                              onScrollToPawn();
                            }}
                            className="w-full p-2.5 rounded-xl border border-[#231915]/30 bg-[#f8d35c]/30 flex items-center justify-between gap-2 text-left cursor-pointer dark:border-[#8FA396]/35"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <PawnAvatar
                                pawnId={pawnId}
                                size="sm"
                                isCurrentUser={true}
                              />
                              <span className="min-w-0">
                                <span className="block text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                                  {playerName} (Você)
                                </span>
                                <span className="block text-[11px] text-[#554238] truncate dark:text-[#C9C0AE]">
                                  {currentTerritory.shortName} · Volta {currentLapNumber}
                                </span>
                              </span>
                            </span>
                            <span className="font-mono text-xs font-bold text-[#231915] tabular-nums shrink-0 dark:text-[#F5EFE1]">
                              Casa {displayedTile}
                            </span>
                          </button>
                        </li>

                        {otherPlayers.map((friend) => {
                          const friendTile =
                            animatedFriendTiles[friend.id] ?? friend.tileIndex;
                          const friendLap = (friend.lapsCompleted ?? 0) + 1;
                          const friendColor = getPlayerPawnColor(
                            friend.id,
                            false,
                            otherPlayers.map((p) => p.id)
                          );
                          return (
                            <li key={friend.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  onCloseSheet();
                                  onFocusFriendTile(friendTile);
                                }}
                                className="w-full p-2.5 rounded-xl border border-[#231915]/20 bg-[#fdf9ef] hover:bg-[#f9f1de] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors dark:border-[#8FA396]/25 dark:bg-[#1E2621] dark:hover:bg-[#2B3630]"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <PawnAvatar
                                    pawnId={friend.pawnId}
                                    size="sm"
                                    outlineColor={friendColor.contourHex}
                                  />
                                  <span className="min-w-0">
                                    <span className="block text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                                      {friend.name}
                                    </span>
                                    <span className="block text-[11px] text-[#554238] truncate dark:text-[#C9C0AE]">
                                      Volta {friendLap} · Toque para localizar
                                    </span>
                                  </span>
                                </span>
                                <span className="font-mono text-xs font-bold text-[#1f56d6] tabular-nums flex items-center gap-1 shrink-0 dark:text-[#82B7FF]">
                                  <span>Casa {friendTile}</span>
                                  <Crosshair className="w-3.5 h-3.5" />
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>

                      {otherPlayers.length === 0 && (
                        <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                          {activeClub.memberCount > 1
                            ? 'Nenhum amigo compartilhou a posição na jornada ainda.'
                            : 'Convide até 5 amigos na aba Clube para caminhar juntos nesta expedição.'}
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onCloseSheet();
                          onNavigate('club');
                        }}
                        className="w-full min-h-[44px] board-button bg-[#1f56d6] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Abrir aba Clube
                      </button>
                    </>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs sm:text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                        Crie ou participe de um Clube de Aventura com até 6 leitores para acompanhar os peões dos amigos caminhando na mesma expedição.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onCloseSheet();
                          onNavigate('club');
                        }}
                        className="w-full min-h-[46px] board-button bg-[#1f56d6] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
                      >
                        Explorar Clubes de Aventura
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
