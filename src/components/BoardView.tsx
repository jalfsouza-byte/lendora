import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Expand,
  Gift,
  Grid2x2,
  Headphones,
  Lock,
  Pause,
  RotateCw,
  ScrollText,
  Settings,
  Sparkles,
  StopCircle,
  Trophy,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BOARD_TABLE_BACKDROP_PATH,
  BOARD_TILES,
  GAME_CONFIG,
  PAWNS,
  TROPHY_CATALOG,
} from '@/src/config/gameConfig';
import {
  evaluateEpicEligibility,
  getEpicWorkflowLabel,
  getMissionStatusLabel,
  getVisualTargetForBoard,
  isReadingModeLocked,
} from '@/src/engine/gameEngine';
import type {
  ActiveMission,
  AdventureLogEntry,
  BoardTile,
  GameSaveData,
  ScreenId,
  TileKind,
} from '@/src/types/game';
import {
  BoardPawnToken,
  PawnAvatar,
  TileSpecialIcon,
} from '@/src/components/IllustratedIcons';
import { deriveOwnPawnBadges } from '@/src/components/pawnVisuals';
import { RouletteWheel } from '@/src/components/RouletteWheel';
import { soundFX } from '@/src/utils/sound';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';

interface BoardViewProps {
  saveData: GameSaveData;
  formattedTimer: string | null;
  isMissionTimerFinished?: boolean;
  settledSteps: number;
  settledTile: number;
  suppressEventModal?: boolean;
  onBoardSettled: (totalSteps: number, currentTile: number) => void;
  onNavigate: (screen: ScreenId) => void;
  onSpinRoulette: () => ActiveMission;
  onStartMission: (bookId?: string) => void;
  onPauseMission: () => void;
  onCompleteMission: (options?: { earlyExitWithoutReward?: boolean }) => void;
  onAssignBook: (bookId?: string) => void;
  onDismissEvent: (eventId?: string) => void;
  onAcceptEpic: (epicId: string) => { error?: string };
  onToggleSound?: (enabled: boolean) => void;
}

type PoiKind = 'epics' | 'bingo' | 'trophies';

function useViewportTier(): 'phone' | 'tablet' | 'desktop' {
  const [tier, setTier] = useState<'phone' | 'tablet' | 'desktop'>(() => {
    if (typeof window === 'undefined') return 'desktop';
    if (window.innerWidth < 640) return 'phone';
    if (window.innerWidth < 1024) return 'tablet';
    return 'desktop';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      if (window.innerWidth < 640) setTier('phone');
      else if (window.innerWidth < 1024) setTier('tablet');
      else setTier('desktop');
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return tier;
}

interface TileCoords {
  x: number;
  y: number;
}

const CANVAS_W = 1060;
const CANVAS_H = 820;

function computeBoardCoordinates(): Record<number, TileCoords> {
  const coords: Record<number, TileCoords> = {};

  // Bottom row: 1..11 (left -> right) — Bosques da Manhã
  for (let i = 0; i < 11; i++) {
    const idx = i + 1;
    const x = 95 + i * 87;
    const y = 725 + Math.sin(i * 0.75) * 14;
    coords[idx] = { x, y };
  }

  // Right column: 12..20 (bottom -> top) — Porto dos Mapas & Estalagem
  for (let i = 0; i < 9; i++) {
    const idx = 12 + i;
    const x = 965 + Math.sin((i + 1) * 0.8) * 14;
    const y = 650 - i * 60;
    coords[idx] = { x, y };
  }

  // Top row: 21..31 (right -> left) — Colinas Estelares
  for (let i = 0; i < 11; i++) {
    const idx = 21 + i;
    const x = 965 - i * 87;
    const y = 95 + Math.sin(i * 0.75) * 14;
    coords[idx] = { x, y };
  }

  // Left column: 32..40 (top -> bottom) — Jardins Reais & Grande Biblioteca
  for (let i = 0; i < 9; i++) {
    const idx = 32 + i;
    const x = 95 + Math.sin((i + 1) * 0.8) * 14;
    const y = 170 + i * 60;
    coords[idx] = { x, y };
  }

  return coords;
}

function getTerritoryTheme(index: number): {
  name: string;
  normalBg: string;
  normalRing: string;
  traversedBg: string;
  traversedRing: string;
} {
  if (index <= 10) {
    return {
      name: 'Bosques da Manhã',
      normalBg: '#eef8e3',
      normalRing: '#187a4e',
      traversedBg: '#bfe9c8',
      traversedRing: '#135c3b',
    };
  }
  if (index <= 20) {
    return {
      name: 'Porto dos Mapas',
      normalBg: '#e4f3fc',
      normalRing: '#1f56d6',
      traversedBg: '#bce0f8',
      traversedRing: '#163ea3',
    };
  }
  if (index <= 30) {
    return {
      name: 'Colinas Estelares',
      normalBg: '#ece9fc',
      normalRing: '#4338ca',
      traversedBg: '#cfc8fa',
      traversedRing: '#312e81',
    };
  }
  return {
    name: 'Jardins Reais',
    normalBg: '#fef5d6',
    normalRing: '#b45309',
    traversedBg: '#fde08d',
    traversedRing: '#92400e',
  };
}

function getTileColors(
  index: number,
  kind: TileKind,
  isCurrent: boolean,
  isTraversed: boolean
): {
  bg: string;
  text: string;
  ring: string;
} {
  if (isCurrent) {
    return { bg: '#f8d35c', text: '#231915', ring: '#d63628' };
  }
  switch (kind) {
    case 'start':
      return { bg: '#187a4e', text: '#fdf9ef', ring: '#231915' };
    case 'finish':
      return { bg: '#d63628', text: '#fdf9ef', ring: '#f8d35c' };
    case 'portal':
      return { bg: '#1f56d6', text: '#fdf9ef', ring: '#231915' };
    case 'chest':
      return { bg: '#e5a00d', text: '#231915', ring: '#231915' };
    case 'fountain':
      return { bg: '#0891b2', text: '#fdf9ef', ring: '#231915' };
    case 'tavern':
      return { bg: '#b45309', text: '#fdf9ef', ring: '#231915' };
    case 'observatory':
      return { bg: '#4338ca', text: '#fdf9ef', ring: '#231915' };
    default: {
      const territory = getTerritoryTheme(index);
      return isTraversed
        ? {
            bg: territory.traversedBg,
            text: '#231915',
            ring: territory.traversedRing,
          }
        : {
            bg: territory.normalBg,
            text: '#231915',
            ring: territory.normalRing,
          };
    }
  }
}

function getLogCategoryMeta(kind: AdventureLogEntry['kind']): {
  label: string;
  bg: string;
  fg: string;
  Icon: React.FC<{ className?: string }>;
} {
  switch (kind) {
    case 'mission':
      return {
        label: 'Sessão',
        bg: '#1f56d6',
        fg: '#fdf9ef',
        Icon: Clock,
      };
    case 'book':
      return {
        label: 'Livro',
        bg: '#187a4e',
        fg: '#fdf9ef',
        Icon: BookOpen,
      };
    case 'epic':
      return {
        label: 'Épica',
        bg: '#d63628',
        fg: '#fdf9ef',
        Icon: Sparkles,
      };
    case 'bingo':
      return {
        label: 'Bingo',
        bg: '#e5a00d',
        fg: '#231915',
        Icon: Grid2x2,
      };
    case 'trophy':
      return {
        label: 'Troféu',
        bg: '#b45309',
        fg: '#fdf9ef',
        Icon: Trophy,
      };
    default:
      return {
        label: 'Tabuleiro',
        bg: '#4338ca',
        fg: '#fdf9ef',
        Icon: Compass,
      };
  }
}

export const BoardView: React.FC<BoardViewProps> = ({
  saveData,
  formattedTimer,
  isMissionTimerFinished = false,
  settledSteps,
  settledTile,
  suppressEventModal = false,
  onBoardSettled,
  onNavigate,
  onSpinRoulette,
  onStartMission,
  onPauseMission,
  onCompleteMission,
  onAssignBook,
  onDismissEvent,
  onAcceptEpic,
  onToggleSound,
}) => {
  const {
    profile,
    board,
    dailyProgress,
    activeMission,
    books,
    epicMissions,
    bingo,
    unlockedTrophies,
    personalRewards,
    adventureLog,
    missionHistory,
  } = saveData;
  const pawnDef = PAWNS.find((p) => p.id === profile.pawnId) ?? PAWNS[0];
  const tileCoords = useMemo(() => computeBoardCoordinates(), []);
  const prefersReducedMotion = usePrefersReducedMotion();

  const isReadingMode = isReadingModeLocked(saveData);

  const visualTargetTile = useMemo(
    () => getVisualTargetForBoard(board),
    [board]
  );

  // Start from settledTile when board advanced while away
  const [displayedTile, setDisplayedTile] = useState<number>(() =>
    board.totalSteps > settledSteps ? settledTile : visualTargetTile
  );
  const [isHopping, setIsHopping] = useState(false);
  const [highlightedTile, setHighlightedTile] = useState<number | null>(null);
  const [selectedTile, setSelectedTile] = useState<BoardTile | null>(null);

  // Interactive POIs, expanded Chronicle modal, and early-stop confirmation
  const [openPoi, setOpenPoi] = useState<PoiKind | null>(null);
  const [chronicleExpanded, setChronicleExpanded] = useState(false);
  const [confirmEarlyStop, setConfirmEarlyStop] = useState(false);

  // Close overlays automatically whenever Reading Mode engages
  useEffect(() => {
    if (isReadingMode) {
      setOpenPoi(null);
      setChronicleExpanded(false);
      setSelectedTile(null);
    } else {
      setConfirmEarlyStop(false);
    }
  }, [isReadingMode]);

  const viewportTier = useViewportTier();
  const isCompactViewport = viewportTier !== 'desktop';

  // Mobile / tablet zoom & scroll container
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    if (window.innerWidth < 640) return 0.58;
    if (window.innerWidth < 1024) return 0.74;
    return 1;
  });

  // Dynamic POI indicators derived strictly from persisted game state
  const poiStats = useMemo(() => {
    const activeEpics = epicMissions.filter((e) => e.status === 'active');
    const eligibleEpicsCount = activeEpics.filter(
      (e) =>
        evaluateEpicEligibility(e, books, missionHistory).workflowState ===
        'eligible'
    ).length;
    const completedEpicsCount = epicMissions.filter(
      (e) => e.status === 'completed'
    ).length;

    const markedBingoCount = bingo.cells.filter((c) => c.marked).length;
    const readyBingoCount = bingo.cells.filter(
      (c) => !c.marked && c.eligible
    ).length;

    const unclaimedRewardsCount = personalRewards.filter(
      (r) => r.unlocked && !r.claimed
    ).length;

    return {
      activeEpics,
      activeEpicsCount: activeEpics.length,
      eligibleEpicsCount,
      completedEpicsCount,
      markedBingoCount,
      readyBingoCount,
      trophiesCount: unlockedTrophies.length,
      totalTrophies: TROPHY_CATALOG.length,
      unclaimedRewardsCount,
    };
  }, [
    epicMissions,
    books,
    missionHistory,
    bingo.cells,
    unlockedTrophies.length,
    personalRewards,
  ]);

  // Sequential step-by-step pawn movement; waits cleanly while summary modal is open
  useEffect(() => {
    if (suppressEventModal) {
      return;
    }

    if (displayedTile === visualTargetTile) {
      setIsHopping(false);
      if (board.pendingEvents.length === 0) {
        onBoardSettled(board.totalSteps, board.currentTile);
        if (highlightedTile !== null) {
          const clearTimer = window.setTimeout(() => {
            setHighlightedTile(null);
          }, 900);
          return () => window.clearTimeout(clearTimer);
        }
      }
      return;
    }

    if (prefersReducedMotion) {
      setDisplayedTile(visualTargetTile);
      setHighlightedTile(visualTargetTile);
      setIsHopping(false);
      return;
    }

    setIsHopping(true);
    let stepIndex = 0;
    let stopTimeoutId: number | null = null;

    const interval = window.setInterval(() => {
      setDisplayedTile((prev) => {
        if (prev === visualTargetTile) {
          window.clearInterval(interval);
          setIsHopping(false);
          return prev;
        }
        const next = prev >= GAME_CONFIG.boardLength ? 1 : prev + 1;
        soundFX.playPawnHop(stepIndex);
        setHighlightedTile(next);
        stepIndex += 1;
        if (next === visualTargetTile) {
          window.clearInterval(interval);
          stopTimeoutId = window.setTimeout(() => setIsHopping(false), 160);
        }
        return next;
      });
    }, 185);

    return () => {
      window.clearInterval(interval);
      if (stopTimeoutId !== null) window.clearTimeout(stopTimeoutId);
    };
  }, [
    suppressEventModal,
    displayedTile,
    visualTargetTile,
    board.pendingEvents.length,
    board.totalSteps,
    board.currentTile,
    prefersReducedMotion,
    onBoardSettled,
  ]);

  const centerOnPawn = (targetTile = displayedTile, targetZoom = zoom) => {
    const container = scrollContainerRef.current;
    const coord = tileCoords[targetTile];
    if (!container || !coord) return;
    const targetLeft = coord.x * targetZoom - container.clientWidth / 2;
    const targetTop = coord.y * targetZoom - container.clientHeight / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      top: Math.max(0, targetTop),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  useEffect(() => {
    if (isCompactViewport) {
      centerOnPawn(displayedTile, zoom);
    }
  }, [displayedTile, isCompactViewport]);

  // SVG smooth path connecting all 40 tiles in a closed circuit
  const pathD = useMemo(() => {
    const pts = BOARD_TILES.map((t) => tileCoords[t.index]);
    if (pts.length === 0) return '';
    return (
      pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') +
      ' Z'
    );
  }, [tileCoords]);

  // SVG path highlighting the current lap traversed segment (tiles 1..displayedTile)
  const traversedPathD = useMemo(() => {
    if (board.totalSteps === 0 || displayedTile <= 1) return '';
    const pts: TileCoords[] = [];
    for (let idx = 1; idx <= displayedTile; idx++) {
      const c = tileCoords[idx];
      if (c) pts.push(c);
    }
    if (pts.length < 2) return '';
    return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  }, [tileCoords, displayedTile, board.totalSteps]);

  const currentReadingBook = books.find((b) => b.status === 'reading');
  const missionBook = activeMission?.bookId
    ? books.find((b) => b.id === activeMission.bookId)
    : undefined;
  const pawnCoord = tileCoords[displayedTile] ?? tileCoords[1];
  const currentTerritory = getTerritoryTheme(displayedTile);

  const activePendingEvent =
    board.pendingEvents.length > 0 &&
    !suppressEventModal &&
    !isReadingMode &&
    displayedTile === board.pendingEvents[0].tileIndex
      ? board.pendingEvents[0]
      : null;

  const recentChronicle = adventureLog.slice(0, 3);

  const handleOpenPoi = (kind: PoiKind) => {
    if (isReadingMode) return;
    setOpenPoi(kind);
    soundFX.playCardDraw();
  };

  const renderReadingModeConsole = (compactMobile = false) => {
    if (!activeMission || !isReadingMode) return null;
    const categoryMeta = GAME_CONFIG.rouletteCategories.find(
      (c) => c.id === activeMission.category
    );

    return (
      <div
        role="region"
        aria-label="Modo Leitura ativo"
        className={`collectible-card rounded-2xl overflow-hidden bg-[#fdf9ef] border-[3px] border-[#231915] shadow-[0_8px_0_#231915] dark:bg-[#1E2621] dark:border-[#64766B] dark:shadow-[0_8px_0_#080B09] ${
          compactMobile ? 'w-full' : 'w-[300px] xl:w-[325px]'
        }`}
      >
        <div
          className="px-4 py-2 border-b-2 border-[#231915] flex items-center justify-between gap-2 text-[#fdf9ef] dark:border-[#64766B]"
          style={{ backgroundColor: categoryMeta?.color ?? '#1f56d6' }}
        >
          <span className="flex items-center gap-1.5 text-[11px] font-bold truncate">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Modo Leitura Ativo</span>
          </span>
          <span className="font-mono text-[11px] font-bold tabular-nums shrink-0">
            {activeMission.durationMinutes}{' '}
            {activeMission.isDemoMode ? 'seg (demo)' : 'min'} ·{' '}
            {activeMission.rewardSteps > 0
              ? `+${activeMission.rewardSteps}`
              : 'Livre'}
          </span>
        </div>

        <div className="p-4 text-center space-y-2.5">
          <div>
            <h2 className="font-display font-bold text-base sm:text-lg text-[#231915] leading-tight dark:text-[#F5EFE1]">
              {activeMission.title}
            </h2>
            <p className="text-xs font-semibold text-[#1f56d6] truncate mt-0.5 dark:text-[#82B7FF]">
              {missionBook ? `Livro: ${missionBook.title}` : 'Leitura avulsa'}
            </p>
          </div>

          <div className="py-2 px-3 rounded-xl border-2 border-[#231915] bg-[#f9f1de] shadow-inner dark:border-[#64766B] dark:bg-[#212A25]">
            <p
              className={`font-mono font-bold tabular-nums tracking-tight leading-none ${
                compactMobile ? 'text-4xl' : 'text-3xl xl:text-4xl'
              } ${isMissionTimerFinished ? 'text-[#187a4e] dark:text-[#62D39A]' : 'text-[#231915] dark:text-[#F5EFE1]'}`}
            >
              {formattedTimer ?? '00:00'}
            </p>
          </div>

          <p className="text-[11px] font-semibold text-[#554238] leading-snug dark:text-[#C9C0AE]">
            Modo Leitura ativo — sua aventura continua quando a sessão terminar ou for pausada
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {isMissionTimerFinished ? (
              <button
                type="button"
                onClick={() =>
                  onCompleteMission({ earlyExitWithoutReward: false })
                }
                className="flex-1 min-h-[42px] board-button bg-[#187a4e] text-[#fdf9ef] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Concluir{' '}
                  {activeMission.rewardSteps > 0
                    ? `(+${activeMission.rewardSteps})`
                    : ''}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onPauseMission}
                  className="flex-1 min-h-[42px] board-button bg-[#e5a00d] text-[#231915] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pausar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEarlyStop(true)}
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border-2 border-[#d63628] bg-[#fdf9ef] text-[#d63628] hover:bg-[#d63628] hover:text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer dark:border-[#FF8A7A] dark:bg-[#1E2621] dark:text-[#FF8A7A]"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  <span>Interromper</span>
                </button>
              </>
            )}

            {onToggleSound && (
              <button
                type="button"
                onClick={() => onToggleSound(!profile.soundEnabled)}
                title={profile.soundEnabled ? 'Silenciar efeitos' : 'Ativar sons'}
                aria-label={
                  profile.soundEnabled ? 'Silenciar efeitos' : 'Ativar sons'
                }
                className="min-w-[40px] min-h-[42px] rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                {profile.soundEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Tabletop Board (9 cols on xl, full width on lg) */}
        <div className="xl:col-span-9 space-y-3">
          {/* Mobile / Tablet Reading Mode Top Console (keeps buttons large & ergonomic on small screens) */}
          {isReadingMode && (
            <div className="lg:hidden">{renderReadingModeConsole(true)}</div>
          )}

          {/* Mobile / Tablet Zoom, Focus & Quick Roulette Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden bg-[#fdf9ef] border-2 border-[#231915] rounded-xl px-3 py-2 shadow-[0_3px_0_#231915] dark:bg-[#1E2621] dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09]">
            <div className="text-xs font-bold text-[#231915] tabular-nums min-w-0 dark:text-[#F5EFE1]">
              <span>
                Casa {displayedTile}/40 · Volta {board.lapsCompleted + 1}
              </span>
              <span className="block text-[11px] font-semibold text-[#554238] truncate dark:text-[#C9C0AE]">
                {currentTerritory.name}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))
                }
                aria-label="Diminuir zoom do tabuleiro"
                className="min-w-[40px] min-h-[40px] rounded-lg border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(1.2, Number((z + 0.15).toFixed(2))))
                }
                aria-label="Aumentar zoom do tabuleiro"
                className="min-w-[40px] min-h-[40px] rounded-lg border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => centerOnPawn()}
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg border-2 border-[#231915] bg-[#f8d35c] text-[#231915] text-xs font-bold flex items-center gap-1 cursor-pointer dark:border-[#231B15]"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Focar</span>
              </button>
              {!isReadingMode && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(activeMission ? 'timer' : 'roulette')
                  }
                  className="min-h-[40px] px-2.5 py-1.5 rounded-lg border-2 border-[#231915] bg-[#d63628] text-[#fdf9ef] text-xs font-bold flex items-center gap-1 cursor-pointer dark:border-[#64766B]"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{activeMission ? 'Timer' : 'Roleta'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Physical Printed Board Frame */}
          <div className="relative rounded-2xl board-wood-frame p-2 sm:p-3">
            {/* Scrollable & Zoomable Board Surface */}
            <div
              ref={scrollContainerRef}
              className="relative overflow-auto rounded-xl border-2 border-[#231915] bg-[#f9f1de] max-h-[70vh] lg:max-h-none lg:overflow-visible dark:border-[#64766B] dark:bg-[#212A25]"
            >
              {/* Responsive scaling wrapper */}
              <div
                className="relative mx-auto origin-top-left lg:w-full"
                style={{
                  width: isCompactViewport ? `${CANVAS_W * zoom}px` : '100%',
                  aspectRatio: `${CANVAS_W} / ${CANVAS_H}`,
                }}
              >
                <div
                  className="relative w-full h-full"
                  style={{
                    transform: isCompactViewport ? `scale(${zoom})` : undefined,
                    transformOrigin: 'top left',
                    width: isCompactViewport ? `${CANVAS_W}px` : '100%',
                    height: isCompactViewport ? `${CANVAS_H}px` : '100%',
                  }}
                >
                  {/* Subtle Illustrated Map Texture Watermark */}
                  <img
                    src={BOARD_TABLE_BACKDROP_PATH}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none select-none rounded-xl"
                  />

                  {/* SVG 4-Territory Illustrated Board Art, Landmarks & Organic Trail */}
                  <svg
                    viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                    className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-200 ${
                      isReadingMode ? 'opacity-50' : 'opacity-100'
                    }`}
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="meadowGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#bce7b0" stopOpacity="0.58" />
                        <stop offset="50%" stopColor="#d9f2be" stopOpacity="0.55" />
                        <stop offset="100%" stopColor="#bce7b0" stopOpacity="0.55" />
                      </linearGradient>
                      <linearGradient id="portGrad" x1="0" y1="1" x2="0" y2="0">
                        <stop offset="0%" stopColor="#a7def5" stopOpacity="0.6" />
                        <stop offset="100%" stopColor="#cde9fb" stopOpacity="0.52" />
                      </linearGradient>
                      <linearGradient id="hillsGrad" x1="1" y1="0" x2="0" y2="0">
                        <stop offset="0%" stopColor="#d5d0fb" stopOpacity="0.55" />
                        <stop offset="100%" stopColor="#e6defd" stopOpacity="0.5" />
                      </linearGradient>
                      <linearGradient id="royalGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#fde7a9" stopOpacity="0.6" />
                        <stop offset="100%" stopColor="#fbd3b6" stopOpacity="0.62" />
                      </linearGradient>
                    </defs>

                    {/* Printed Outer Double Border */}
                    <rect
                      x="12"
                      y="12"
                      width={CANVAS_W - 24}
                      height={CANVAS_H - 24}
                      rx="26"
                      fill="none"
                      stroke="#231915"
                      strokeWidth="2.5"
                      strokeOpacity="0.28"
                    />

                    {/* Territory Washes */}
                    <path
                      d="M 40 660 Q 530 635 1020 660 L 1020 798 Q 530 806 40 798 Z"
                      fill="url(#meadowGrad)"
                    />
                    <path
                      d="M 885 50 Q 920 400 885 750 L 1038 750 L 1038 50 Z"
                      fill="url(#portGrad)"
                    />
                    <path
                      d="M 40 22 Q 530 14 1020 22 L 1020 155 Q 530 175 40 155 Z"
                      fill="url(#hillsGrad)"
                    />
                    <path
                      d="M 22 50 L 175 50 Q 145 400 175 750 L 22 750 Z"
                      fill="url(#royalGrad)"
                    />

                    {/* Winding Lagoon & River Ribbon */}
                    <path
                      d="M 260 660 Q 430 618 540 666 T 845 645 Q 925 605 900 470 T 915 240"
                      fill="none"
                      stroke="#5ec8f2"
                      strokeWidth="24"
                      strokeLinecap="round"
                      opacity="0.45"
                    />
                    <path
                      d="M 260 660 Q 430 618 540 666 T 845 645 Q 925 605 900 470 T 915 240"
                      fill="none"
                      stroke="#fdf9ef"
                      strokeWidth="3"
                      strokeDasharray="10 12"
                      strokeLinecap="round"
                      opacity="0.65"
                    />

                    {/* Wooden Plank Bridge */}
                    <g transform="translate(808, 622) rotate(-18)">
                      <rect
                        x="-24"
                        y="-14"
                        width="48"
                        height="28"
                        rx="5"
                        fill="#b45309"
                        stroke="#231915"
                        strokeWidth="2.5"
                      />
                      <line x1="-12" y1="-14" x2="-12" y2="14" stroke="#231915" strokeWidth="1.8" />
                      <line x1="0" y1="-14" x2="0" y2="14" stroke="#231915" strokeWidth="1.8" />
                      <line x1="12" y1="-14" x2="12" y2="14" stroke="#231915" strokeWidth="1.8" />
                    </g>

                    {/* Paper Origami Boat */}
                    <g transform="translate(875, 558)">
                      <polygon
                        points="-16,2 16,2 10,10 -10,10"
                        fill="#fdf9ef"
                        stroke="#231915"
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                      <polygon
                        points="-8,2 0,-12 8,2"
                        fill="#f8d35c"
                        stroke="#231915"
                        strokeWidth="2"
                        strokeLinejoin="round"
                      />
                    </g>

                    {/* Territory 1 Landmark: Storybook Trees */}
                    <g transform="translate(195, 622)">
                      <circle cx="-18" cy="6" r="18" fill="#187a4e" stroke="#231915" strokeWidth="2.5" />
                      <circle cx="8" cy="0" r="22" fill="#22a066" stroke="#231915" strokeWidth="2.5" />
                      <circle cx="28" cy="10" r="15" fill="#187a4e" stroke="#231915" strokeWidth="2.5" />
                      <rect x="4" y="18" width="8" height="16" fill="#7c2d12" stroke="#231915" strokeWidth="2" />
                    </g>

                    {/* Tiny Snail with Open-Book Shell */}
                    <g transform="translate(330, 646)">
                      <ellipse cx="0" cy="7" rx="12" ry="4.5" fill="#f8d35c" stroke="#231915" strokeWidth="1.8" />
                      <circle cx="-4" cy="0" r="8" fill="#d63628" stroke="#231915" strokeWidth="1.8" />
                      <circle cx="-4" cy="0" r="3.5" fill="#fdf9ef" />
                      <line x1="9" y1="3" x2="12" y2="-2" stroke="#231915" strokeWidth="1.5" />
                    </g>

                    {/* Fountain Pool beside Tile 5 */}
                    <g transform="translate(442, 650)">
                      <ellipse cx="0" cy="4" rx="22" ry="10" fill="#38bdf8" stroke="#231915" strokeWidth="2" />
                      <path d="M -8 2 Q 0 -14 8 2" fill="none" stroke="#fdf9ef" strokeWidth="2.5" strokeLinecap="round" />
                    </g>

                    {/* Territory 2 Landmark: Leaning Book Stack */}
                    <g transform="translate(888, 395)">
                      <rect x="-18" y="8" width="36" height="10" rx="3" fill="#d63628" stroke="#231915" strokeWidth="2" />
                      <rect x="-14" y="-2" width="32" height="10" rx="3" fill="#1f56d6" stroke="#231915" strokeWidth="2" />
                      <rect x="-16" y="-12" width="30" height="10" rx="3" fill="#f8d35c" stroke="#231915" strokeWidth="2" />
                      <line x1="-10" y1="-7" x2="6" y2="-7" stroke="#231915" strokeWidth="1.5" />
                    </g>

                    {/* Territory 3 Landmark: Starry Observatory Dome */}
                    <g transform="translate(848, 178)">
                      <rect x="-22" y="-2" width="44" height="22" rx="4" fill="#fdf9ef" stroke="#231915" strokeWidth="2.2" />
                      <path
                        d="M -22 -2 A 22 22 0 0 1 22 -2 Z"
                        fill="#4338ca"
                        stroke="#231915"
                        strokeWidth="2.2"
                      />
                      <line x1="8" y1="-16" x2="24" y2="-28" stroke="#f8d35c" strokeWidth="4.5" strokeLinecap="round" />
                      <circle cx="-24" cy="-24" r="3.5" fill="#f8d35c" />
                      <circle cx="28" cy="-8" r="2.5" fill="#f8d35c" />
                    </g>
                    <g transform="translate(495, 165)" opacity="0.88">
                      <path
                        d="M -26 6 A 10 10 0 0 1 -16 -6 A 13 13 0 0 1 10 -8 A 10 10 0 0 1 24 6 Z"
                        fill="#fdf9ef"
                        stroke="#231915"
                        strokeWidth="2"
                      />
                    </g>

                    {/* Territory 4 Landmark: Grande Biblioteca Dome */}
                    <g transform="translate(182, 575)">
                      <rect x="-26" y="0" width="52" height="26" rx="4" fill="#fdf9ef" stroke="#231915" strokeWidth="2.2" />
                      <path
                        d="M -22 0 A 22 22 0 0 1 22 0 Z"
                        fill="#d63628"
                        stroke="#231915"
                        strokeWidth="2.2"
                      />
                      <polygon points="0,-32 -4,-22 4,-22" fill="#f8d35c" stroke="#231915" strokeWidth="1.8" />
                      <rect x="-7" y="10" width="14" height="16" rx="7" fill="#3b2016" />
                    </g>
                    <g transform="translate(188, 182)">
                      <circle cx="0" cy="0" r="18" fill="#fde08d" stroke="#231915" strokeWidth="2.2" />
                      <path d="M -8 5 L -8 -5 Q 0 -9 0 -3 Q 0 -9 8 -5 L 8 5 Q 0 2 0 6 Q 0 2 -8 5 Z" fill="#fdf9ef" stroke="#231915" strokeWidth="1.8" />
                    </g>

                    {/* Central Plaza Illustrated Parchment Courtyard */}
                    <rect
                      x="215"
                      y="190"
                      width="630"
                      height="432"
                      rx="36"
                      fill="#fdf9ef"
                      fillOpacity="0.86"
                      stroke="#231915"
                      strokeWidth="3"
                    />
                    <rect
                      x="225"
                      y="200"
                      width="610"
                      height="412"
                      rx="28"
                      fill="none"
                      stroke="#e5a00d"
                      strokeOpacity="0.65"
                      strokeWidth="2"
                      strokeDasharray="8 6"
                    />

                    {/* Decorative Map Compass Rose (mid-left balance inside plaza) */}
                    <g transform="translate(292, 422)" opacity="0.32">
                      <circle cx="0" cy="0" r="24" fill="none" stroke="#231915" strokeWidth="1.8" strokeDasharray="3 3" />
                      <polygon points="0,-22 5,-5 22,0 5,5 0,22 -5,5 -22,0 -5,-5" fill="#e5a00d" stroke="#231915" strokeWidth="1.5" />
                      <circle cx="0" cy="0" r="4" fill="#231915" />
                    </g>

                    {/* Cobblestone & Printed Ink Road Underlay */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#231915"
                      strokeWidth="24"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      opacity="0.22"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#ebdcb9"
                      strokeWidth="15"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#231915"
                      strokeWidth="2"
                      strokeDasharray="6 8"
                      strokeLinejoin="round"
                      opacity="0.4"
                    />

                    {/* Traversed Trail Highlight */}
                    {traversedPathD && (
                      <>
                        <path
                          d={traversedPathD}
                          fill="none"
                          stroke="#f8d35c"
                          strokeWidth="15"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          opacity="0.88"
                        />
                        <path
                          d={traversedPathD}
                          fill="none"
                          stroke="#187a4e"
                          strokeWidth="4.5"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          opacity="0.95"
                        />
                      </>
                    )}

                    {/* Territory Cartouches */}
                    <g fontFamily="Fraunces, Georgia, serif" fontWeight="700" fontSize="13" fill="#231915" opacity="0.72">
                      <text x="530" y="794" textAnchor="middle">
                        Bosques da Manhã (01–10)
                      </text>
                      <text x="530" y="34" textAnchor="middle">
                        Colinas Estelares (21–30)
                      </text>
                    </g>
                  </svg>

                  {/* Reading Mode subtle dimming scrim over perimeter without obscuring central console */}
                  {isReadingMode && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-[#231915]/28 pointer-events-none z-10 rounded-xl"
                    />
                  )}

                  {/* POI 2: Mural do Bingo (Top-Right inside Courtyard) */}
                  <button
                    type="button"
                    disabled={isReadingMode}
                    onClick={() => handleOpenPoi('bingo')}
                    style={{ left: '72.4%', top: '31.2%' }}
                    title="Mural do Bingo 4×4"
                    aria-label="Abrir prévia do Mural do Bingo"
                    className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 group flex flex-col items-center gap-1 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] rounded-xl p-1 transition-all ${
                      isReadingMode
                        ? 'opacity-40 pointer-events-none'
                        : 'cursor-pointer hover:-translate-y-[54%]'
                    }`}
                  >
                    <div className="relative">
                      <svg
                        viewBox="0 0 84 70"
                        className="w-[70px] h-[58px] drop-shadow-[0_3px_0_#231915]"
                        aria-hidden="true"
                      >
                        {/* Wooden Stand Posts */}
                        <rect x="20" y="46" width="7" height="18" fill="#7c2d12" stroke="#231915" strokeWidth="2" />
                        <rect x="57" y="46" width="7" height="18" fill="#7c2d12" stroke="#231915" strokeWidth="2" />
                        {/* Wood Frame */}
                        <rect x="10" y="10" width="64" height="44" rx="5" fill="#b45309" stroke="#231915" strokeWidth="2.5" />
                        {/* Parchment Card Pinned */}
                        <rect x="16" y="15" width="52" height="34" rx="2" fill="#fdf9ef" stroke="#231915" strokeWidth="1.8" />
                        {/* Mini 4x4 grid dots */}
                        {[0, 1, 2, 3].map((r) =>
                          [0, 1, 2, 3].map((c) => {
                            const cell = bingo.cells[r * 4 + c];
                            const fill = cell?.marked
                              ? '#187a4e'
                              : cell?.eligible
                              ? '#f8d35c'
                              : '#ebdcb9';
                            return (
                              <rect
                                key={`${r}_${c}`}
                                x={21 + c * 11}
                                y={19 + r * 6.8}
                                width="8"
                                height="5"
                                rx="1"
                                fill={fill}
                                stroke="#231915"
                                strokeWidth="0.9"
                              />
                            );
                          })
                        )}
                        <circle cx="42" cy="12" r="2.8" fill="#d63628" stroke="#231915" strokeWidth="1.2" />
                      </svg>
                      <span
                        className={`absolute -top-1 -right-2 px-1.5 py-0.5 rounded-full border-2 border-[#231915] font-mono text-[10px] font-bold tabular-nums shadow-[0_2px_0_#231915] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09] ${
                          poiStats.readyBingoCount > 0
                            ? 'bg-[#d63628] text-[#fdf9ef]'
                            : 'bg-[#fdf9ef] text-[#231915] dark:bg-[#1E2621] dark:text-[#F5EFE1]'
                        }`}
                      >
                        {poiStats.markedBingoCount}/16
                        {poiStats.readyBingoCount > 0
                          ? ` · ${poiStats.readyBingoCount}!`
                          : ''}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-md border-[1.5px] border-[#231915] bg-[#fdf9ef] text-[10px] font-bold text-[#231915] shadow-[0_2px_0_#231915] whitespace-nowrap dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1] dark:shadow-[0_2px_0_#080B09]">
                      Mural do Bingo
                    </span>
                  </button>

                  {/* POI 3: Galeria de Troféus (Mid-Right inside Courtyard) */}
                  <button
                    type="button"
                    disabled={isReadingMode}
                    onClick={() => handleOpenPoi('trophies')}
                    style={{ left: '72.4%', top: '49.6%' }}
                    title="Galeria de Troféus e Relíquias"
                    aria-label="Abrir prévia da Galeria de Troféus"
                    className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 group flex flex-col items-center gap-1 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] rounded-xl p-1 transition-all ${
                      isReadingMode
                        ? 'opacity-40 pointer-events-none'
                        : 'cursor-pointer hover:-translate-y-[54%]'
                    }`}
                  >
                    <div className="relative">
                      <svg
                        viewBox="0 0 80 68"
                        className="w-[66px] h-[56px] drop-shadow-[0_3px_0_#231915]"
                        aria-hidden="true"
                      >
                        {/* Pedestal & Columns */}
                        <rect x="14" y="50" width="52" height="11" rx="3" fill="#ebdcb9" stroke="#231915" strokeWidth="2.2" />
                        <rect x="20" y="24" width="40" height="26" fill="#fdf9ef" stroke="#231915" strokeWidth="2.2" />
                        <path d="M 16 24 L 40 9 L 64 24 Z" fill="#187a4e" stroke="#231915" strokeWidth="2.2" strokeLinejoin="round" />
                        {/* Trophy Cup Icon inside */}
                        <path d="M 33 30 H 47 V 36 C 47 40 44 42 40 42 C 36 42 33 40 33 36 Z" fill="#f8d35c" stroke="#231915" strokeWidth="1.8" />
                        <rect x="38" y="42" width="4" height="5" fill="#e5a00d" stroke="#231915" strokeWidth="1.5" />
                        <rect x="34" y="47" width="12" height="3" fill="#e5a00d" stroke="#231915" strokeWidth="1.5" />
                      </svg>
                      <span
                        className={`absolute -top-1 -right-2 px-1.5 py-0.5 rounded-full border-2 border-[#231915] font-mono text-[10px] font-bold tabular-nums shadow-[0_2px_0_#231915] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09] ${
                          poiStats.unclaimedRewardsCount > 0
                            ? 'bg-[#e5a00d] text-[#231915]'
                            : 'bg-[#fdf9ef] text-[#231915] dark:bg-[#1E2621] dark:text-[#F5EFE1]'
                        }`}
                      >
                        {poiStats.trophiesCount}/{poiStats.totalTrophies}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-md border-[1.5px] border-[#231915] bg-[#fdf9ef] text-[10px] font-bold text-[#231915] shadow-[0_2px_0_#231915] whitespace-nowrap dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1] dark:shadow-[0_2px_0_#080B09]">
                      Galeria de Troféus
                    </span>
                  </button>

                  {/* Central Plaza: Roleta Central OU Modo Leitura (confined strictly above Chronicle ribbon) */}
                  <div
                    style={{
                      top: '24.6%',
                      bottom: '34.0%',
                      left: '34.5%',
                      right: '34.5%',
                    }}
                    className="absolute pointer-events-none flex items-center justify-center z-20"
                  >
                    <div className="pointer-events-auto flex flex-col items-center justify-center px-2 py-1 max-h-full">
                      {isReadingMode ? (
                        renderReadingModeConsole(false)
                      ) : (
                        <RouletteWheel
                          compact
                          activeMission={activeMission}
                          isMissionTimerFinished={isMissionTimerFinished}
                          books={books}
                          dailyCount={dailyProgress.rewardedQuickMissionsCount}
                          dailyLimit={profile.dailyQuickMissionLimit}
                          onSpinResult={onSpinRoulette}
                          onStartMission={onStartMission}
                          onAssignBook={onAssignBook}
                          onOpenTimer={() => onNavigate('timer')}
                          onOpenFullRoulette={() => onNavigate('roulette')}
                        />
                      )}
                    </div>
                  </div>

                  {/* Integrated Chronicle Ribbon ("Crônica da Jornada") inside Bottom Courtyard Edge */}
                  <div
                    style={{
                      left: '22.6%',
                      width: '54.8%',
                      top: '67.4%',
                      height: '6.4%',
                    }}
                    className={`absolute z-20 rounded-xl border-2 border-[#231915] bg-[#f9f1de] shadow-[0_3px_0_#231915] px-2.5 py-1 flex items-center justify-between gap-2.5 transition-opacity dark:border-[#64766B] dark:bg-[#212A25] dark:shadow-[0_3px_0_#080B09] ${
                      isReadingMode ? 'opacity-45 pointer-events-none' : 'opacity-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div className="w-6 h-6 rounded-md border-[1.5px] border-[#231915] bg-[#f8d35c] text-[#231915] flex items-center justify-center shrink-0 dark:border-[#231B15]">
                        <ScrollText className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        {recentChronicle.length === 0 ? (
                          <p className="text-[11px] font-semibold text-[#554238] truncate dark:text-[#C9C0AE]">
                            Crônica da Jornada · Gire a roleta para registrar seus primeiros passos.
                          </p>
                        ) : (() => {
                          const latestEntry = recentChronicle[0];
                          const meta = getLogCategoryMeta(latestEntry.kind);
                          const EntryIcon = meta.Icon;
                          return (
                            <div className="flex items-center gap-1.5 text-[11px] leading-tight min-w-0">
                              <span
                                className="w-4 h-4 rounded border border-[#231915] flex items-center justify-center shrink-0 dark:border-[#64766B]"
                                style={{
                                  backgroundColor: meta.bg,
                                  color: meta.fg,
                                }}
                              >
                                <EntryIcon className="w-2.5 h-2.5" />
                              </span>
                              <span className="font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                                {latestEntry.title}
                              </span>
                              {latestEntry.stepsDelta > 0 && (
                                <span className="font-mono font-bold text-[#187a4e] shrink-0 tabular-nums dark:text-[#62D39A]">
                                  +{latestEntry.stepsDelta}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isReadingMode}
                      onClick={() => setChronicleExpanded(true)}
                      className="shrink-0 px-2 py-1 rounded-lg border-[1.5px] border-[#231915] bg-[#ebdcb9] hover:bg-[#f8d35c] text-[10px] font-bold text-[#231915] flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d63628] dark:border-[#64766B] dark:bg-[#2B3630] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
                    >
                      <Expand className="w-3 h-3" />
                      <span>Expandir Crônica</span>
                    </button>
                  </div>

                  {/* 40 Interactive Enameled Board Tiles (100% preserved) */}
                  {BOARD_TILES.map((tile) => {
                    const coord = tileCoords[tile.index];
                    const isHere = displayedTile === tile.index;
                    const isHighlighted = highlightedTile === tile.index;
                    const isTraversed =
                      board.totalSteps > 0 && tile.index <= displayedTile;
                    const colors = getTileColors(
                      tile.index,
                      tile.kind,
                      isHere,
                      isTraversed
                    );
                    const isSpecial = tile.kind !== 'normal';

                    return (
                      <button
                        key={tile.index}
                        type="button"
                        disabled={isReadingMode}
                        onClick={() => setSelectedTile(tile)}
                        title={`Casa ${tile.index}: ${tile.title}`}
                        style={{
                          left: `${(coord.x / CANVAS_W) * 100}%`,
                          top: `${(coord.y / CANVAS_H) * 100}%`,
                          backgroundColor: colors.bg,
                          color: colors.text,
                          borderColor: isHighlighted ? '#d63628' : colors.ring,
                        }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] enamel-tile flex flex-col items-center justify-center transition-transform duration-150 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#d63628] ${
                          isReadingMode
                            ? 'opacity-55 pointer-events-none'
                            : 'hover:scale-110 cursor-pointer'
                        } ${
                          isSpecial
                            ? 'w-[50px] h-[50px] sm:w-[56px] sm:h-[56px] z-10'
                            : 'w-11 h-11 sm:w-[46px] sm:h-[46px]'
                        } ${
                          isHighlighted
                            ? 'ring-4 ring-[#f8d35c] scale-115 z-20'
                            : ''
                        }`}
                      >
                        {isSpecial ? (
                          <>
                            <TileSpecialIcon
                              kind={tile.kind}
                              className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                            />
                            <span className="font-mono text-[9px] sm:text-[10px] font-bold leading-none mt-0.5 tabular-nums">
                              {String(tile.index).padStart(2, '0')}
                            </span>
                          </>
                        ) : (
                          <span className="font-mono text-[11px] sm:text-xs font-bold tabular-nums">
                            {String(tile.index).padStart(2, '0')}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Animated 2.5D Physical Pawn Piece */}
                  <div
                    style={{
                      left: `${(pawnCoord.x / CANVAS_W) * 100}%`,
                      top: `${(pawnCoord.y / CANVAS_H) * 100}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-[84%] z-20 pointer-events-none ${
                      prefersReducedMotion
                        ? ''
                        : 'transition-all duration-[180ms] ease-out'
                    }`}
                  >
                    <BoardPawnToken
                      pawnId={profile.pawnId}
                      isCurrentUser={true}
                      playerName={profile.name}
                      badges={deriveOwnPawnBadges(saveData)}
                      isMoving={isHopping}
                      isCelebrating={Boolean(activePendingEvent)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Mobile / Tablet Compact POI Dock + Chronicle Bar (non-overlapping below board) */}
          <div className="lg:hidden space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isReadingMode}
                onClick={() => handleOpenPoi('bingo')}
                className={`min-h-[48px] px-2.5 py-2 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] shadow-[0_3px_0_#231915] flex items-center justify-center gap-1.5 text-xs font-bold text-[#231915] dark:border-[#64766B] dark:bg-[#1E2621] dark:shadow-[0_3px_0_#080B09] dark:text-[#F5EFE1] ${
                  isReadingMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <Grid2x2 className="w-4 h-4 text-[#1f56d6] shrink-0 dark:text-[#82B7FF]" />
                <span className="truncate">
                  Bingo ({poiStats.markedBingoCount}/16)
                </span>
              </button>

              <button
                type="button"
                disabled={isReadingMode}
                onClick={() => handleOpenPoi('trophies')}
                className={`min-h-[48px] px-2.5 py-2 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] shadow-[0_3px_0_#231915] flex items-center justify-center gap-1.5 text-xs font-bold text-[#231915] dark:border-[#64766B] dark:bg-[#1E2621] dark:shadow-[0_3px_0_#080B09] dark:text-[#F5EFE1] ${
                  isReadingMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <Trophy className="w-4 h-4 text-[#e5a00d] shrink-0" />
                <span className="truncate">
                  Troféus ({poiStats.trophiesCount}/{poiStats.totalTrophies})
                </span>
              </button>
            </div>

            <div className="collectible-card rounded-xl px-3.5 py-2.5 parchment-surface flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-[11px] font-bold text-[#d63628] flex items-center gap-1 dark:text-[#FF8A7A]">
                  <ScrollText className="w-3.5 h-3.5" />
                  <span>Crônica da Jornada</span>
                </p>
                <p className="text-xs font-semibold text-[#231915] truncate dark:text-[#F5EFE1]">
                  {recentChronicle[0]?.title ??
                    'Gire a roleta para registrar seus primeiros passos.'}
                </p>
              </div>
              <button
                type="button"
                disabled={isReadingMode}
                onClick={() => setChronicleExpanded(true)}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg border-2 border-[#231915] bg-[#ebdcb9] text-xs font-bold text-[#231915] shrink-0 dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1] ${
                  isReadingMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                Expandir
              </button>
            </div>
          </div>

          {/* Tile Inspector Strip */}
          {selectedTile && !isReadingMode && (
            <div className="collectible-card rounded-xl px-4 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full border-2 border-[#231915] bg-[#f8d35c] flex items-center justify-center font-mono text-xs font-bold shrink-0 tabular-nums shadow-[0_2px_0_#231915] dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]">
                  {String(selectedTile.index).padStart(2, '0')}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#187a4e] truncate dark:text-[#62D39A]">
                    {getTerritoryTheme(selectedTile.index).name}
                    {selectedTile.bonusSteps > 0
                      ? ` · Bônus +${selectedTile.bonusSteps} ${
                          selectedTile.bonusSteps === 1 ? 'casa' : 'casas'
                        }`
                      : ''}
                  </p>
                  <p className="font-display font-bold text-sm text-[#231915] truncate dark:text-[#F5EFE1]">
                    {selectedTile.title}
                  </p>
                  <p className="text-xs text-[#554238] truncate dark:text-[#C9C0AE]">
                    {selectedTile.description}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTile(null)}
                className="text-xs font-bold text-[#554238] hover:text-[#231915] px-2.5 py-1.5 rounded-lg border border-[#231915]/25 shrink-0 cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1] dark:border-[#8FA396]/35"
              >
                Fechar
              </button>
            </div>
          )}
        </div>

        {/* Right Side Tabletop Companion Panel (3 cols on xl) */}
        <aside className="xl:col-span-3 space-y-4">
          {/* Player Pawn Plaque */}
          <div className="collectible-card rounded-2xl p-5 parchment-surface space-y-4">
            <div className="flex items-center gap-3.5">
              <PawnAvatar pawnId={profile.pawnId} size="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                  {profile.name}
                </h2>
                <p className="text-xs font-semibold text-[#187a4e] mt-0.5 truncate dark:text-[#62D39A]">
                  {pawnDef.name} · {currentTerritory.name}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#231915]/15 text-center dark:border-[#8FA396]/25">
              <div>
                <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">Casa</p>
                <p className="font-mono text-lg font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                  {displayedTile}/40
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">Passos</p>
                <p className="font-mono text-lg font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                  {board.totalSteps}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">Voltas</p>
                <p className="font-mono text-lg font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                  {board.lapsCompleted}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-[#231915]/15 flex items-center justify-between text-xs font-semibold text-[#554238] dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
              <span>Missões rápidas hoje</span>
              <span className="font-mono font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                {dailyProgress.rewardedQuickMissionsCount} /{' '}
                {profile.dailyQuickMissionLimit}
              </span>
            </div>

            <button
              type="button"
              disabled={isReadingMode}
              onClick={() => onNavigate('profile')}
              className={`w-full board-button py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 ${
                isReadingMode
                  ? 'bg-[#ebdcb9]/60 text-[#554238] cursor-not-allowed dark:bg-[#2B3630]/60 dark:text-[#C9C0AE]'
                  : 'bg-[#ebdcb9] text-[#231915] cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]'
              }`}
            >
              {isReadingMode ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Settings className="w-3.5 h-3.5" />
              )}
              <span>Perfil e Configurações</span>
            </button>
          </div>

          {/* Active Mission / Current Book Quick Card */}
          {activeMission ? (() => {
            const statusLabel = getMissionStatusLabel(
              activeMission,
              isMissionTimerFinished
            );
            const statusColorClass =
              statusLabel === 'Concluída'
                ? 'text-[#187a4e]'
                : statusLabel === 'Pausada'
                ? 'text-[#b45309]'
                : 'text-[#1f56d6]';
            const ctaBgClass =
              statusLabel === 'Concluída' || statusLabel === 'Sorteada'
                ? 'bg-[#187a4e] text-[#fdf9ef]'
                : 'bg-[#1f56d6] text-[#fdf9ef]';
            const ctaText =
              statusLabel === 'Concluída'
                ? 'Concluir Sessão'
                : statusLabel === 'Pausada'
                ? 'Retomar Leitura'
                : statusLabel === 'Sorteada'
                ? 'Iniciar Sessão'
                : 'Pausar Modo Leitura';

            return (
              <div className="collectible-card rounded-2xl p-5 bg-[#fdf9ef] space-y-3 dark:bg-[#1E2621]">
                <div className={`flex items-center justify-between text-xs font-bold ${statusColorClass}`}>
                  <span>Missão · {statusLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formattedTimer ?? `${activeMission.durationMinutes}:00`}
                  </span>
                </div>
                <h3 className="font-display font-bold text-lg text-[#231915] dark:text-[#F5EFE1]">
                  {activeMission.title}
                </h3>
                <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                  {activeMission.prompt}
                </p>
                {isReadingMode ? (
                  <button
                    type="button"
                    onClick={
                      isMissionTimerFinished
                        ? () => onCompleteMission({ earlyExitWithoutReward: false })
                        : onPauseMission
                    }
                    className={`w-full board-button py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                      isMissionTimerFinished
                        ? 'bg-[#187a4e] text-[#fdf9ef]'
                        : 'bg-[#e5a00d] text-[#231915]'
                    }`}
                  >
                    {isMissionTimerFinished ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <Pause className="w-4 h-4" />
                    )}
                    <span>
                      {isMissionTimerFinished ? 'Concluir Sessão' : ctaText}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      activeMission.status === 'ready'
                        ? onStartMission(activeMission.bookId)
                        : onNavigate('timer')
                    }
                    className={`w-full board-button ${ctaBgClass} py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer`}
                  >
                    <Clock className="w-4 h-4" />
                    <span>{ctaText}</span>
                  </button>
                )}
              </div>
            );
          })() : (
            <div className="collectible-card rounded-2xl p-5 bg-[#fdf9ef] space-y-3 dark:bg-[#1E2621]">
              <div className="flex items-center gap-2 text-xs font-bold text-[#187a4e] dark:text-[#62D39A]">
                {currentReadingBook?.format === 'audiobook' ? (
                  <Headphones className="w-4 h-4" />
                ) : (
                  <BookOpen className="w-4 h-4" />
                )}
                <span>Leitura Atual</span>
              </div>
              {currentReadingBook ? (
                <>
                  <h3 className="font-display font-bold text-base text-[#231915] truncate dark:text-[#F5EFE1]">
                    {currentReadingBook.title}
                  </h3>
                  {currentReadingBook.format === 'audiobook' ? (
                    <p className="text-xs text-[#554238] truncate dark:text-[#C9C0AE]">
                      {currentReadingBook.author} · Audiolivro em andamento
                    </p>
                  ) : (
                    <>
                      <p className="text-xs text-[#554238] truncate dark:text-[#C9C0AE]">
                        {currentReadingBook.author} · {currentReadingBook.currentPage} /{' '}
                        {currentReadingBook.totalPages} págs.
                      </p>
                      <div className="w-full h-2.5 rounded-full bg-[#ebdcb9] border border-[#231915] overflow-hidden dark:bg-[#2B3630] dark:border-[#64766B]">
                        <div
                          className="h-full bg-[#187a4e]"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (currentReadingBook.currentPage /
                                  currentReadingBook.totalPages) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    </>
                  )}
                </>
              ) : (
                <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                  Nenhum livro marcado como "Lendo" na sua biblioteca.
                </p>
              )}
              <button
                type="button"
                disabled={isReadingMode}
                onClick={() => onNavigate('library')}
                className="w-full board-button bg-[#f9f1de] text-[#231915] py-2.5 px-3 rounded-xl text-xs font-bold cursor-pointer dark:bg-[#212A25] dark:text-[#F5EFE1]"
              >
                {currentReadingBook ? 'Atualizar Progresso' : 'Abrir Biblioteca'}
              </button>
            </div>
          )}

          {/* Desktop Player Journey & Milestone Summary (replaces duplicate POI links since POIs live on the map) */}
          {(() => {
            const nextSpecialTile = BOARD_TILES.find(
              (t) => t.index > displayedTile && t.kind !== 'normal'
            ) ?? BOARD_TILES[BOARD_TILES.length - 1];
            const distanceToNext = Math.max(0, nextSpecialTile.index - displayedTile);
            const completedBooksCount = books.filter(
              (b) => b.status === 'completed'
            ).length;
            const activeBooksCount = books.filter(
              (b) => b.status === 'reading'
            ).length;

            return (
              <div className="hidden lg:block collectible-card rounded-2xl p-5 bg-[#fdf9ef] space-y-3 dark:bg-[#1E2621]">
                <p className="text-xs font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
                  <Compass className="w-4 h-4 text-[#d63628] dark:text-[#FF8A7A]" />
                  <span>Bússola da Jornada</span>
                </p>

                <div className="p-3 rounded-xl border border-[#231915]/20 bg-[#f9f1de] space-y-1 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                  <p className="text-[11px] font-bold text-[#187a4e] dark:text-[#62D39A]">
                    Próximo Marco · Casa {String(nextSpecialTile.index).padStart(2, '0')}
                  </p>
                  <p className="font-display font-bold text-sm text-[#231915] truncate dark:text-[#F5EFE1]">
                    {nextSpecialTile.title}
                  </p>
                  <p className="text-[11px] text-[#554238] dark:text-[#C9C0AE]">
                    {distanceToNext === 0
                      ? 'Você está na Grande Biblioteca Real!'
                      : `Faltam ${distanceToNext} ${
                          distanceToNext === 1 ? 'casa' : 'casas'
                        } no circuito atual.`}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2.5 rounded-xl border border-[#231915]/15 bg-[#f9f1de] dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                    <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                      Livros Lidos
                    </p>
                    <p className="font-mono text-base font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                      {completedBooksCount}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl border border-[#231915]/15 bg-[#f9f1de] dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                    <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                      Em Leitura
                    </p>
                    <p className="font-mono text-base font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                      {activeBooksCount}
                    </p>
                  </div>
                </div>

                {activeMission && currentReadingBook && (
                  <div className="pt-2 border-t border-[#231915]/15 flex items-center justify-between gap-2 text-xs dark:border-[#8FA396]/25">
                    <span className="font-semibold text-[#554238] truncate dark:text-[#C9C0AE]">
                      Livro atual: <strong className="text-[#231915] dark:text-[#F5EFE1]">{currentReadingBook.title}</strong>
                    </span>
                    <span className="font-mono font-bold text-[#187a4e] shrink-0 tabular-nums dark:text-[#62D39A]">
                      {currentReadingBook.format === 'audiobook'
                        ? 'Áudio'
                        : `${currentReadingBook.currentPage}/${currentReadingBook.totalPages}`}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </aside>
      </div>

      {/* POI Preview Modal (Epics Tent / Bingo Board / Trophy Gallery) */}
      {openPoi && !isReadingMode && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="collectible-card rounded-2xl max-w-lg w-full overflow-hidden parchment-surface max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div
              className="px-5 py-3.5 border-b-2 border-[#231915] flex items-center justify-between text-[#fdf9ef] dark:border-[#64766B]"
              style={{
                backgroundColor:
                  openPoi === 'bingo' ? '#1f56d6' : '#187a4e',
              }}
            >
              <div className="flex items-center gap-2 font-display font-bold text-lg">
                {openPoi === 'bingo' && <Grid2x2 className="w-5 h-5" />}
                {openPoi === 'trophies' && <Trophy className="w-5 h-5" />}
                <span>
                  {openPoi === 'bingo'
                    ? 'Mural do Bingo 4×4'
                    : 'Galeria de Troféus'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpenPoi(null)}
                aria-label="Fechar prévia"
                className="p-1 rounded hover:bg-black/20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {openPoi === 'bingo' && (
                <>
                  <div className="flex items-center justify-between text-xs font-bold text-[#231915] dark:text-[#F5EFE1]">
                    <span>
                      Cartela #{bingo.roundNumber} · {poiStats.markedBingoCount}/16
                      carimbadas
                    </span>
                    <span className="text-[#187a4e] dark:text-[#62D39A]">
                      {poiStats.readyBingoCount} prontas para carimbar
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {bingo.cells.map((cell) => (
                      <div
                        key={cell.id}
                        title={cell.prompt}
                        className={`p-2 rounded-lg border-2 border-[#231915] text-[10px] font-bold leading-tight min-h-[54px] flex items-center justify-center text-center dark:border-[#64766B] ${
                          cell.marked
                            ? 'bg-[#187a4e] text-[#fdf9ef]'
                            : cell.eligible
                            ? 'bg-[#f8d35c] text-[#231915]'
                            : 'bg-[#fdf9ef] text-[#554238] dark:bg-[#1E2621] dark:text-[#C9C0AE]'
                        }`}
                      >
                        <span className="line-clamp-3">{cell.prompt}</span>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenPoi(null);
                      onNavigate('bingo');
                    }}
                    className="w-full board-button bg-[#1f56d6] text-[#fdf9ef] py-2.5 px-4 rounded-xl text-sm font-bold cursor-pointer"
                  >
                    Abrir Cartela do Bingo 4×4
                  </button>
                </>
              )}

              {openPoi === 'trophies' && (
                <>
                  <div className="grid grid-cols-2 gap-3 text-center text-xs">
                    <div className="p-3 rounded-xl border border-[#231915]/30 bg-[#fdf9ef] dark:border-[#8FA396]/35 dark:bg-[#1E2621]">
                      <p className="text-[#554238] font-semibold dark:text-[#C9C0AE]">
                        Troféus desbloqueados
                      </p>
                      <p className="font-mono text-xl font-bold text-[#187a4e] tabular-nums dark:text-[#62D39A]">
                        {poiStats.trophiesCount}/{poiStats.totalTrophies}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-[#231915]/30 bg-[#fff4cc] dark:border-[#8FA396]/35 dark:bg-[#312814]">
                      <p className="text-[#554238] font-semibold dark:text-[#C9C0AE]">
                        Recompensas para resgatar
                      </p>
                      <p className="font-mono text-xl font-bold text-[#d63628] tabular-nums dark:text-[#FF8A7A]">
                        {poiStats.unclaimedRewardsCount}
                      </p>
                    </div>
                  </div>

                  {unlockedTrophies.length === 0 ? (
                    <p className="text-sm text-[#554238] text-center py-2 dark:text-[#C9C0AE]">
                      Avance no tabuleiro para conquistar seu primeiro troféu literário!
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {unlockedTrophies
                        .slice(-3)
                        .reverse()
                        .map((item) => {
                          const def = TROPHY_CATALOG.find(
                            (t) => t.id === item.trophyId
                          );
                          return (
                            <li
                              key={item.trophyId}
                              className="p-3 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] flex items-center gap-3 dark:border-[#64766B] dark:bg-[#1E2621]"
                            >
                              <div className="w-9 h-9 rounded-lg border border-[#231915] bg-[#f8d35c] text-[#231915] flex items-center justify-center shrink-0 dark:border-[#231B15]">
                                <Award className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                                  {def?.title ?? item.trophyId}
                                </p>
                                <p className="text-[11px] text-[#554238] truncate dark:text-[#C9C0AE]">
                                  {def?.description}
                                </p>
                              </div>
                            </li>
                          );
                        })}
                    </ul>
                  )}

                  {poiStats.unclaimedRewardsCount > 0 && (
                    <p className="text-xs font-semibold text-[#d63628] flex items-center gap-1.5 dark:text-[#FF8A7A]">
                      <Gift className="w-4 h-4 shrink-0" />
                      <span>
                        Você tem {poiStats.unclaimedRewardsCount} recompensa(s) pessoal(is) aguardando resgate!
                      </span>
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setOpenPoi(null);
                      onNavigate('trophies');
                    }}
                    className="w-full board-button bg-[#187a4e] text-[#fdf9ef] py-2.5 px-4 rounded-xl text-sm font-bold cursor-pointer"
                  >
                    Abrir Galeria Completa de Troféus
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Expanded Full Chronicle Modal */}
      {chronicleExpanded && !isReadingMode && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chronicle-modal-title"
        >
          <div className="collectible-card rounded-2xl max-w-xl w-full overflow-hidden parchment-surface max-h-[88vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#231915] text-[#fdf9ef] border-b-2 border-[#231915] flex items-center justify-between dark:border-[#64766B]">
              <div className="flex items-center gap-2 font-display font-bold text-lg">
                <ScrollText className="w-5 h-5 text-[#f8d35c]" />
                <h2 id="chronicle-modal-title">Crônica Completa da Jornada</h2>
              </div>
              <button
                type="button"
                onClick={() => setChronicleExpanded(false)}
                aria-label="Fechar Crônica"
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5">
              {adventureLog.length === 0 ? (
                <p className="text-sm text-[#554238] text-center py-4 dark:text-[#C9C0AE]">
                  Nenhum registro na Crônica ainda. Gire a roleta ou cadastre um livro para começar!
                </p>
              ) : (
                adventureLog.map((entry) => {
                  const meta = getLogCategoryMeta(entry.kind);
                  const EntryIcon = meta.Icon;
                  return (
                    <div
                      key={entry.id}
                      className="p-3 rounded-xl border border-[#231915]/25 bg-[#fdf9ef] flex items-start gap-3 dark:border-[#8FA396]/35 dark:bg-[#1E2621]"
                    >
                      <div
                        className="w-8 h-8 rounded-lg border border-[#231915] flex items-center justify-center shrink-0 mt-0.5 dark:border-[#64766B]"
                        style={{ backgroundColor: meta.bg, color: meta.fg }}
                      >
                        <EntryIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs sm:text-sm font-bold text-[#231915] dark:text-[#F5EFE1]">
                            {entry.title}
                          </p>
                          {entry.stepsDelta > 0 && (
                            <span className="font-mono text-xs font-bold text-[#187a4e] shrink-0 tabular-nums dark:text-[#62D39A]">
                              +{entry.stepsDelta}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#554238] mt-0.5 dark:text-[#C9C0AE]">
                          {entry.details}
                        </p>
                        <p className="text-[10px] font-semibold text-[#554238]/75 mt-1">
                          {meta.label} ·{' '}
                          {new Date(entry.timestamp).toLocaleString('pt-BR')}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Early Exit Confirmation Modal during Reading Mode */}
      {confirmEarlyStop && activeMission && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="collectible-card rounded-2xl max-w-md w-full p-6 parchment-surface space-y-4">
            <h3 className="font-display text-xl font-bold text-[#231915] dark:text-[#F5EFE1]">
              Interromper sessão antes do tempo?
            </h3>
            <p className="text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
              O tempo mínimo da missão ainda não foi completado. Se você interromper agora, a leitura será registrada no histórico com{' '}
              <strong>+0 casas</strong> e <strong>não consumirá</strong> sua cota diária de avanços.
            </p>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmEarlyStop(false)}
                className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2 min-h-[42px] rounded-lg text-sm font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                Continuar Lendo
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmEarlyStop(false);
                  onCompleteMission({ earlyExitWithoutReward: true });
                }}
                className="board-button bg-[#d63628] text-[#fdf9ef] px-4 py-2 min-h-[42px] rounded-lg text-sm font-bold cursor-pointer"
              >
                Interromper (+0 casas)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Special Tile Event Collectible Card Modal */}
      {activePendingEvent && (() => {
        const remainingCount = board.pendingEvents.length - 1;
        const eventColors = getTileColors(
          activePendingEvent.tileIndex,
          activePendingEvent.kind,
          false,
          true
        );

        return (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/65 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div
              className={`collectible-card rounded-2xl max-w-md w-full overflow-hidden parchment-surface ${
                prefersReducedMotion ? '' : 'animate-celebration-pop'
              }`}
            >
              <div
                className="px-6 py-4 border-b-2 border-[#231915] flex items-center gap-3.5 dark:border-[#64766B]"
                style={{
                  backgroundColor: eventColors.bg,
                  color: eventColors.text,
                }}
              >
                <div className="w-12 h-12 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] flex items-center justify-center shadow-[0_3px_0_#231915] shrink-0 dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1] dark:shadow-[0_3px_0_#080B09]">
                  {activePendingEvent.kind === 'normal' ? (
                    <Sparkles className="w-6 h-6 text-[#d63628] dark:text-[#FF8A7A]" />
                  ) : (
                    <TileSpecialIcon
                      kind={activePendingEvent.kind}
                      className="w-6 h-6"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold opacity-90">
                    {activePendingEvent.tileIndex === 40
                      ? 'Marco do Circuito · Casa 40'
                      : `Evento Especial · Casa ${activePendingEvent.tileIndex}`}
                    {remainingCount > 0 ? ` · +${remainingCount} na fila` : ''}
                  </p>
                  <h3 className="font-display text-2xl font-bold leading-tight">
                    {activePendingEvent.title}
                  </h3>
                </div>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                  {activePendingEvent.description}
                </p>

                {(activePendingEvent.bonusSteps > 0 ||
                  activePendingEvent.relicTitle) && (
                  <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-1.5 text-xs font-bold text-[#231915] dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1]">
                    {activePendingEvent.bonusSteps > 0 && (
                      <p className="text-[#187a4e] dark:text-[#62D39A]">
                        Avanço extra: +{activePendingEvent.bonusSteps}{' '}
                        {activePendingEvent.bonusSteps === 1 ? 'casa' : 'casas'}
                      </p>
                    )}
                    {activePendingEvent.relicTitle && (
                      <p className="text-[#1f56d6] dark:text-[#82B7FF]">
                        Relíquia desbloqueada na Sala de Troféus:{' '}
                        {activePendingEvent.relicTitle}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onDismissEvent(activePendingEvent.id)}
                  className="w-full board-button bg-[#d63628] text-[#fdf9ef] py-2.5 px-4 rounded-xl font-bold text-sm cursor-pointer"
                >
                  {remainingCount > 0
                    ? `Próximo Evento (${remainingCount})`
                    : 'Continuar Aventura'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
