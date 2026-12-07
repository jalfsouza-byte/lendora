import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Clock,
  Play,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { GAME_CONFIG } from '@/src/config/gameConfig';
import {
  getMissionStatusLabel,
  isFreeReadingMission,
} from '@/src/engine/gameEngine';
import type { ActiveMission, Book, MissionCategory } from '@/src/types/game';
import { MissionCategoryEmblem } from '@/src/components/IllustratedIcons';
import { ReadingBookSelector } from '@/src/components/reading/ReadingBookSelector';
import { pickDefaultBookIdForSession } from '@/src/components/reading/readingHubHelpers';
import { soundFX } from '@/src/utils/sound';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';
import { COIN_SHOP_CONFIG } from '@/src/engine/coinEconomy';
import { CoinIcon } from '@/src/components/coins/CoinCollectorVisuals';

interface RouletteWheelProps {
  compact?: boolean;
  modal?: boolean;
  activeMission: ActiveMission | null;
  isMissionTimerFinished?: boolean;
  books: Book[];
  dailyCount: number;
  dailyLimit: number;
  coinBalance?: number;
  onSpinResult: () => ActiveMission;
  onPaidRerollRoulette?: () => ActiveMission | null;
  onOpenCoinShop?: () => void;
  onStartMission: (bookId?: string) => void;
  onAssignBook?: (bookId?: string) => void;
  onOpenTimer: () => void;
  onOpenFullRoulette?: () => void;
  onNavigateToLibrary?: () => void;
  onSaveForLater?: () => void;
  onDiscardMission?: () => void;
}

const SECTOR_ANGLES: Record<MissionCategory, { start: number; end: number }> = {
  free_reading: { start: 0, end: 180 }, // 50%
  focus_challenge: { start: 180, end: 288 }, // 30%
  literary_exploration: { start: 288, end: 360 }, // 20%
};

const RIVET_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSector(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    start.x,
    start.y,
    'A',
    r,
    r,
    0,
    largeArc,
    0,
    end.x,
    end.y,
    'Z',
  ].join(' ');
}

export const RouletteWheel: React.FC<RouletteWheelProps> = ({
  compact = false,
  modal = false,
  activeMission,
  isMissionTimerFinished = false,
  books,
  dailyCount,
  dailyLimit,
  coinBalance = 0,
  onSpinResult,
  onPaidRerollRoulette,
  onOpenCoinShop,
  onStartMission,
  onAssignBook,
  onOpenTimer,
  onOpenFullRoulette,
  onNavigateToLibrary,
  onSaveForLater,
  onDiscardMission,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [justRevealedId, setJustRevealedId] = useState<string | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<string>(() =>
    pickDefaultBookIdForSession(books, activeMission)
  );
  const prevMissionIdRef = useRef<string | null>(activeMission?.id ?? null);
  const tickTimerRef = useRef<number | null>(null);
  const spinDoneTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (tickTimerRef.current) window.clearInterval(tickTimerRef.current);
      if (spinDoneTimerRef.current) window.clearTimeout(spinDoneTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const currentId = activeMission?.id ?? null;
    const missionChanged = currentId !== prevMissionIdRef.current;
    prevMissionIdRef.current = currentId;

    if (missionChanged) {
      setSelectedBookId(pickDefaultBookIdForSession(books, activeMission));
      return;
    }

    if (activeMission && activeMission.bookId !== undefined) {
      setSelectedBookId(activeMission.bookId || '');
    }
  }, [activeMission?.id, activeMission?.bookId, activeMission, books]);

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId),
    [books, selectedBookId]
  );

  const handleBookSelection = (nextId: string) => {
    setSelectedBookId(nextId);
    if (activeMission && onAssignBook) {
      onAssignBook(nextId || undefined);
    }
  };

  const handleSpin = () => {
    if (isSpinning) return;
    if (activeMission && (activeMission.status === 'running' || activeMission.status === 'paused')) {
      onOpenTimer();
      return;
    }

    const drawn = onSpinResult();
    animateSpinToMission(drawn);
  };

  const animateSpinToMission = (drawn: ActiveMission) => {
    if (prefersReducedMotion) {
      setJustRevealedId(drawn.id);
      soundFX.playChime();
      return;
    }

    setIsSpinning(true);
    const sector = SECTOR_ANGLES[drawn.category];
    const padding = 14;
    const targetSectorAngle =
      sector.start +
      padding +
      Math.random() * Math.max(10, sector.end - sector.start - padding * 2);

    // Top pointer is at 0deg; rotating wheel clockwise by (360 - targetSectorAngle) places target under pointer
    const desiredMod = (360 - targetSectorAngle + 360) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const delta = (desiredMod - currentMod + 360) % 360;
    const extraSpins = 360 * 5;
    const finalRotation = rotation + extraSpins + delta;

    setRotation(finalRotation);

    let tickCount = 0;
    if (tickTimerRef.current) window.clearInterval(tickTimerRef.current);
    if (spinDoneTimerRef.current) window.clearTimeout(spinDoneTimerRef.current);

    tickTimerRef.current = window.setInterval(() => {
      tickCount += 1;
      soundFX.playRouletteTick();
      if (tickCount >= 18 && tickTimerRef.current) {
        window.clearInterval(tickTimerRef.current);
      }
    }, 110);

    spinDoneTimerRef.current = window.setTimeout(() => {
      if (tickTimerRef.current) window.clearInterval(tickTimerRef.current);
      setIsSpinning(false);
      setJustRevealedId(drawn.id);
      soundFX.playChime();
    }, 2400);
  };

  const handlePaidReroll = () => {
    if (isSpinning || !onPaidRerollRoulette) return;
    const drawn = onPaidRerollRoulette();
    if (!drawn) return;
    animateSpinToMission(drawn);
  };

  const canAffordReroll = coinBalance >= COIN_SHOP_CONFIG.rouletteRerollCost;

  const isFreeReadingActive = isFreeReadingMission(activeMission);
  const categoryMeta = activeMission
    ? GAME_CONFIG.rouletteCategories.find((c) => c.id === activeMission.category)
    : null;
  const missionStatusLabel = activeMission
    ? getMissionStatusLabel(activeMission, isMissionTimerFinished)
    : null;

  const dailyRemaining = Math.max(0, dailyLimit - dailyCount);

  if (compact) {
    return (
      <div className="flex flex-col items-center justify-center text-center select-none">
        {/* Brass Pointer Pin */}
        <div className="relative flex flex-col items-center">
          <svg
            viewBox="0 0 32 24"
            className="w-7 h-5 -mb-2.5 z-20 drop-shadow-[0_2px_0_#231915]"
            aria-hidden="true"
          >
            <polygon
              points="4,4 28,4 16,22"
              fill="#d63628"
              stroke="#231915"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle cx="16" cy="7" r="3" fill="#f8d35c" stroke="#231915" strokeWidth="1.5" />
          </svg>

          {/* Mahogany & Brass Roulette Bezel */}
          <div
            className="relative w-30 h-30 xl:w-[138px] xl:h-[138px] rounded-full border-[3px] border-[#231915] bg-gradient-to-br from-[#573020] to-[#2e170f] p-1.5 shadow-[0_4px_0_#231915] dark:border-[#64766B] dark:shadow-[0_4px_0_#080B09]"
          >
            <svg
              viewBox="0 0 200 200"
              className="w-full h-full rounded-full"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: isSpinning
                  ? 'transform 2.35s cubic-bezier(0.12, 0.85, 0.22, 1)'
                  : 'none',
              }}
            >
              {/* Outer brass trim ring */}
              <circle cx="100" cy="100" r="98" fill="#e5a00d" stroke="#231915" strokeWidth="2" />
              {GAME_CONFIG.rouletteCategories.map((cat) => {
                const { start, end } = SECTOR_ANGLES[cat.id];
                const mid = (start + end) / 2;
                const labelPos = polarToCartesian(100, 100, 62, mid);
                return (
                  <g key={cat.id}>
                    <path
                      d={describeSector(100, 100, 91, start, end)}
                      fill={cat.color}
                      stroke="#231915"
                      strokeWidth="2.5"
                    />
                    <text
                      x={labelPos.x}
                      y={labelPos.y}
                      fill="#fdf9ef"
                      fontSize="9"
                      fontWeight="700"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${mid}, ${labelPos.x}, ${labelPos.y})`}
                    >
                      {cat.durationMinutes} min · +{cat.rewardSteps}
                    </text>
                  </g>
                );
              })}

              {/* Decorative Brass Rim Rivets */}
              {RIVET_ANGLES.map((deg) => {
                const pos = polarToCartesian(100, 100, 94.5, deg);
                return (
                  <circle
                    key={deg}
                    cx={pos.x}
                    cy={pos.y}
                    r="2.1"
                    fill="#fdf9ef"
                    stroke="#231915"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Printed Inner Rule */}
              <circle
                cx="100"
                cy="100"
                r="42"
                fill="none"
                stroke="#fdf9ef"
                strokeOpacity="0.45"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />

              <circle
                cx="100"
                cy="100"
                r="22"
                fill="#f8d35c"
                stroke="#231915"
                strokeWidth="3"
              />
            </svg>

            {/* Center hub button */}
            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning}
              title="Girar Roleta de Missões"
              aria-label="Girar Roleta de Missões"
              className="absolute inset-0 m-auto w-10 h-10 xl:w-11 xl:h-11 rounded-full bg-[#fdf9ef] border-2 border-[#231915] shadow-[0_2px_0_#231915] flex items-center justify-center hover:bg-[#f8d35c] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] transition-colors cursor-pointer dark:bg-[#1E2621] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              <RotateCw
                className={`w-4 h-4 xl:w-5 xl:h-5 text-[#231915] dark:text-[#F5EFE1] ${
                  isSpinning ? 'animate-spin' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* Compact Collectible Mission Card below wheel inside central plaza */}
        <div className="mt-1.5 space-y-1 w-[236px]">
          {activeMission && !isSpinning ? (
            <div
              key={activeMission.id}
              className={`collectible-card rounded-xl overflow-hidden text-left ${
                justRevealedId === activeMission.id && !prefersReducedMotion
                  ? 'animate-card-reveal'
                  : ''
              }`}
            >
              <div
                className="px-2.5 py-1 border-b-2 border-[#231915] flex items-center justify-between gap-1.5 text-[#fdf9ef] dark:border-[#64766B]"
                style={{ backgroundColor: categoryMeta?.color ?? '#187a4e' }}
              >
                <span className="flex items-center gap-1 text-[10px] font-bold truncate">
                  <MissionCategoryEmblem
                    category={activeMission.category}
                    className="w-3 h-3 shrink-0"
                  />
                  <span className="truncate">{categoryMeta?.shortLabel}</span>
                </span>
                <span className="font-mono text-[10px] font-bold tabular-nums shrink-0">
                  {isFreeReadingActive
                    ? 'Cronômetro livre'
                    : `${activeMission.durationMinutes} min · +${activeMission.rewardSteps}`}
                </span>
              </div>

              <div className="px-2.5 py-1.5 text-center">
                <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold">
                  <span
                    className={
                      missionStatusLabel === 'Concluída'
                        ? 'text-[#187a4e] dark:text-[#62D39A]'
                        : missionStatusLabel === 'Pausada'
                        ? 'text-[#b45309] dark:text-[#F7D463]'
                        : 'text-[#1f56d6] dark:text-[#82B7FF]'
                    }
                  >
                    {missionStatusLabel}
                  </span>
                  {selectedBook && (
                    <span className="text-[#554238] truncate max-w-[140px] dark:text-[#C9C0AE]">
                      · {selectedBook.title}
                    </span>
                  )}
                </div>
                <p className="font-display font-bold text-[13px] leading-tight text-[#231915] truncate mt-0.5 dark:text-[#F5EFE1]">
                  {activeMission.title}
                </p>
                <div className="mt-1.5 flex items-center justify-center gap-2">
                  {activeMission.status === 'ready' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onStartMission(selectedBookId || undefined)}
                        className="board-button bg-[#187a4e] text-[#fdf9ef] px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d]"
                      >
                        Iniciar (+{activeMission.rewardSteps})
                      </button>
                      {onOpenFullRoulette && (
                        <button
                          type="button"
                          onClick={onOpenFullRoulette}
                          className="text-[11px] font-bold text-[#1f56d6] underline hover:text-[#231915] px-1.5 py-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1f56d6] cursor-pointer dark:text-[#82B7FF] dark:hover:text-[#F5EFE1]"
                        >
                          Livro
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenTimer}
                      className={`board-button px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] ${
                        missionStatusLabel === 'Concluída'
                          ? 'bg-[#187a4e] text-[#fdf9ef]'
                          : 'bg-[#1f56d6] text-[#fdf9ef]'
                      }`}
                    >
                      {missionStatusLabel === 'Concluída'
                        ? 'Concluir Sessão'
                        : missionStatusLabel === 'Pausada'
                        ? 'Retomar Timer'
                        : 'Abrir Timer'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <button
                type="button"
                onClick={handleSpin}
                disabled={isSpinning}
                className="board-button bg-[#d63628] text-[#fdf9ef] px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d]"
              >
                {isSpinning ? 'Sorteando...' : 'Girar Roleta'}
              </button>
              <p className="text-[10.5px] font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                {dailyCount} / {dailyLimit} missões recompensadas hoje
              </p>
              {onOpenFullRoulette && (
                <button
                  type="button"
                  onClick={onOpenFullRoulette}
                  className="text-[10.5px] font-bold text-[#1f56d6] underline hover:text-[#231915] cursor-pointer dark:text-[#82B7FF] dark:hover:text-[#F5EFE1]"
                >
                  Detalhes da Roleta
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (modal) {
    const showMissionCard = Boolean(activeMission && !isSpinning);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
          <span>
            Recompensadas hoje:{' '}
            <strong className="text-[#231915] dark:text-[#F5EFE1]">
              {dailyCount} / {dailyLimit}
            </strong>
          </span>
          {dailyRemaining === 0 && (
            <span className="text-[#b45309] font-bold dark:text-[#F7D463]">
              Modo leitura livre (+0 casas)
            </span>
          )}
        </div>

        {!showMissionCard ? (
          <div className="flex flex-col items-center text-center space-y-4 py-1">
            <div className="flex flex-col items-center">
              <svg
                viewBox="0 0 36 28"
                className="w-7 h-5 -mb-2.5 z-20 drop-shadow-[0_2px_0_#231915]"
                aria-hidden="true"
              >
                <polygon
                  points="4,4 32,4 18,26"
                  fill="#d63628"
                  stroke="#231915"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                <circle
                  cx="18"
                  cy="8"
                  r="3.2"
                  fill="#f8d35c"
                  stroke="#231915"
                  strokeWidth="1.5"
                />
              </svg>
              <div className="relative w-52 h-52 sm:w-60 sm:h-60 rounded-full border-4 border-[#231915] bg-gradient-to-br from-[#573020] to-[#2e170f] p-2.5 shadow-[0_6px_0_#231915] dark:border-[#64766B] dark:shadow-[0_6px_0_#080B09]">
                <svg
                  viewBox="0 0 240 240"
                  className="w-full h-full rounded-full"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transition: isSpinning
                      ? 'transform 2.35s cubic-bezier(0.12, 0.85, 0.22, 1)'
                      : 'none',
                  }}
                >
                  <circle
                    cx="120"
                    cy="120"
                    r="118"
                    fill="#e5a00d"
                    stroke="#231915"
                    strokeWidth="2.5"
                  />
                  {GAME_CONFIG.rouletteCategories.map((cat) => {
                    const { start, end } = SECTOR_ANGLES[cat.id];
                    const mid = (start + end) / 2;
                    const labelPos = polarToCartesian(120, 120, 72, mid);
                    return (
                      <g key={cat.id}>
                        <path
                          d={describeSector(120, 120, 108, start, end)}
                          fill={cat.color}
                          stroke="#231915"
                          strokeWidth="3"
                        />
                        <text
                          x={labelPos.x}
                          y={labelPos.y - 6}
                          fill="#fdf9ef"
                          fontSize="11"
                          fontWeight="700"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${mid}, ${labelPos.x}, ${labelPos.y})`}
                        >
                          {cat.shortLabel}
                        </text>
                        <text
                          x={labelPos.x}
                          y={labelPos.y + 9}
                          fill="#f8d35c"
                          fontSize="10"
                          fontWeight="700"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${mid}, ${labelPos.x}, ${labelPos.y})`}
                        >
                          {cat.durationMinutes} min · +{cat.rewardSteps}
                        </text>
                      </g>
                    );
                  })}
                  {RIVET_ANGLES.map((deg) => {
                    const pos = polarToCartesian(120, 120, 113, deg);
                    return (
                      <circle
                        key={deg}
                        cx={pos.x}
                        cy={pos.y}
                        r="2.5"
                        fill="#fdf9ef"
                        stroke="#231915"
                        strokeWidth="1.2"
                      />
                    );
                  })}
                  <circle
                    cx="120"
                    cy="120"
                    r="28"
                    fill="#f8d35c"
                    stroke="#231915"
                    strokeWidth="3.5"
                  />
                </svg>

                <button
                  type="button"
                  onClick={handleSpin}
                  disabled={isSpinning}
                  aria-label="Girar roleta de missões"
                  className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-[#fdf9ef] border-2 border-[#231915] shadow-[0_3px_0_#231915] flex items-center justify-center hover:bg-[#f8d35c] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] transition-colors cursor-pointer dark:bg-[#1E2621] dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                >
                  <RotateCw
                    className={`w-6 h-6 text-[#231915] dark:text-[#F5EFE1] ${
                      isSpinning ? 'animate-spin' : ''
                    }`}
                  />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning}
              className="w-full board-button bg-[#d63628] text-[#fdf9ef] px-6 py-3 min-h-[48px] rounded-xl font-bold text-base cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
            >
              {isSpinning ? 'Sorteando missão...' : 'Girar Roleta'}
            </button>
          </div>
        ) : (
          activeMission && (
            <div
              key={activeMission.id}
              className={`collectible-card rounded-2xl overflow-hidden ${
                justRevealedId === activeMission.id && !prefersReducedMotion
                  ? 'animate-card-reveal'
                  : ''
              }`}
            >
              <div
                className="px-4 py-3 border-b-2 border-[#231915] flex flex-wrap items-center justify-between gap-2 text-[#fdf9ef] dark:border-[#64766B]"
                style={{ backgroundColor: categoryMeta?.color ?? '#187a4e' }}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <MissionCategoryEmblem
                    category={activeMission.category}
                    className="w-4 h-4 shrink-0"
                  />
                  <span>{categoryMeta?.label}</span>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums">
                  {isFreeReadingActive
                    ? 'Cronômetro progressivo (10–115 min)'
                    : `${activeMission.durationMinutes} ${
                        activeMission.isDemoMode ? 'seg (demo)' : 'min'
                      } · ${
                        activeMission.rewardSteps > 0
                          ? `+${activeMission.rewardSteps} ${
                              activeMission.rewardSteps === 1 ? 'casa' : 'casas'
                            }`
                          : 'Leitura livre'
                      }`}
                </span>
              </div>

              <div className="p-4 space-y-3.5 bg-[#fdf9ef] dark:bg-[#1E2621]">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#231915] leading-tight dark:text-[#F5EFE1]">
                    {activeMission.title}
                  </h3>
                  <span className="text-xs font-bold text-[#1f56d6] shrink-0 dark:text-[#82B7FF]">
                    {missionStatusLabel}
                  </span>
                </div>

                <p className="text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                  {activeMission.prompt}
                </p>

                {/* Visual Book Selector (shared across all session flows) */}
                <ReadingBookSelector
                  books={books}
                  selectedBookId={selectedBookId}
                  onSelectBook={handleBookSelection}
                  onNavigateToLibrary={onNavigateToLibrary}
                  label="Livro desta sessão"
                  optionalHint="Opcional"
                  accent="blue"
                />

                {/* Primary & Secondary Actions */}
                <div className="space-y-2 pt-1">
                  {activeMission.status === 'ready' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onStartMission(selectedBookId || undefined)}
                        className="w-full board-button bg-[#187a4e] text-[#fdf9ef] px-5 py-3.5 min-h-[52px] rounded-xl font-bold text-base flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
                      >
                        <Play className="w-5 h-5 shrink-0" />
                        <span>Iniciar Sessão Agora</span>
                      </button>

                      {onPaidRerollRoulette && (
                        <button
                          type="button"
                          data-testid="roulette-paid-reroll-modal"
                          disabled={isSpinning || !canAffordReroll}
                          onClick={handlePaidReroll}
                          className="w-full board-button bg-[#F5CE52] text-[#231B15] px-4 py-2.5 min-h-[44px] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                        >
                          <RotateCw className="w-3.5 h-3.5 shrink-0" />
                          <span>Re-rolar Roleta</span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            (<CoinIcon className="w-3.5 h-3.5" />
                            {COIN_SHOP_CONFIG.rouletteRerollCost})
                          </span>
                        </button>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        {onSaveForLater && (
                          <button
                            type="button"
                            onClick={onSaveForLater}
                            className="board-button bg-[#ebdcb9] text-[#231915] px-3 py-2.5 min-h-[44px] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
                          >
                            <Bookmark className="w-3.5 h-3.5 shrink-0" />
                            <span>Guardar p/ depois</span>
                          </button>
                        )}
                        {onDiscardMission && (
                          <button
                            type="button"
                            onClick={onDiscardMission}
                            className="px-3 py-2.5 min-h-[44px] rounded-xl border-2 border-[#d63628]/70 bg-[#fdf9ef] text-[#d63628] hover:bg-[#d63628] hover:text-[#fdf9ef] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer dark:bg-[#1E2621] dark:text-[#FF8A7A]"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Descartar</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[#554238] text-center dark:text-[#C9C0AE]">
                        Descartar antes de iniciar não consome sua cota diária nem aplica penalidade.
                        {onPaidRerollRoulette && (
                          <>
                            {' '}Saldo:{' '}
                            <strong className="tabular-nums text-[#231B15] dark:text-[#F5EFE1]">
                              {coinBalance} moedas
                            </strong>
                            {onOpenCoinShop && (
                              <>
                                {' · '}
                                <button
                                  type="button"
                                  onClick={onOpenCoinShop}
                                  className="underline font-bold text-[#145338] cursor-pointer dark:text-[#62D39A]"
                                >
                                  Loja
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </p>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenTimer}
                      className={`w-full board-button px-5 py-3 min-h-[48px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${
                        missionStatusLabel === 'Concluída'
                          ? 'bg-[#187a4e] text-[#fdf9ef]'
                          : 'bg-[#1f56d6] text-[#fdf9ef]'
                      }`}
                    >
                      <Clock className="w-4 h-4" />
                      <span>
                        {missionStatusLabel === 'Concluída'
                          ? 'Concluir Sessão'
                          : 'Retomar Sessão Pausada'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        )}
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="collectible-card rounded-2xl p-5 sm:p-8 parchment-surface">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b-2 border-[#231915]/15 dark:border-[#8FA396]/25">
          <div>
            <p className="text-xs font-bold text-[#d63628] dark:text-[#FF8A7A]">
              Sorteio de Sessão Cronometrada
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#231915] mt-1 dark:text-[#F5EFE1]">
              Roleta de Missões Literárias
            </h1>
          </div>
          <div className="text-sm font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
            Recompensadas hoje: <strong className="text-[#231915] dark:text-[#F5EFE1]">{dailyCount} / {dailyLimit}</strong>
            {dailyRemaining === 0 && ' · Modo leitura livre (+0 casas)'}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-8">
          {/* Left: Physical Brass & Mahogany Wheel */}
          <div className="lg:col-span-6 flex flex-col items-center">
            <svg
              viewBox="0 0 36 28"
              className="w-8 h-6 -mb-3 z-20 drop-shadow-[0_3px_0_#231915]"
              aria-hidden="true"
            >
              <polygon
                points="4,4 32,4 18,26"
                fill="#d63628"
                stroke="#231915"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <circle cx="18" cy="8" r="3.5" fill="#f8d35c" stroke="#231915" strokeWidth="1.5" />
            </svg>
            <div className="relative w-64 h-64 sm:w-80 sm:h-80 rounded-full border-4 border-[#231915] bg-gradient-to-br from-[#573020] to-[#2e170f] p-3 shadow-[0_8px_0_#231915] dark:border-[#64766B] dark:shadow-[0_8px_0_#080B09]">
              <svg
                viewBox="0 0 240 240"
                className="w-full h-full rounded-full"
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transition: isSpinning
                    ? 'transform 2.35s cubic-bezier(0.12, 0.85, 0.22, 1)'
                    : 'none',
                }}
              >
                <circle cx="120" cy="120" r="118" fill="#e5a00d" stroke="#231915" strokeWidth="2.5" />
                {GAME_CONFIG.rouletteCategories.map((cat) => {
                  const { start, end } = SECTOR_ANGLES[cat.id];
                  const mid = (start + end) / 2;
                  const labelPos = polarToCartesian(120, 120, 72, mid);
                  return (
                    <g key={cat.id}>
                      <path
                        d={describeSector(120, 120, 108, start, end)}
                        fill={cat.color}
                        stroke="#231915"
                        strokeWidth="3"
                      />
                      <text
                        x={labelPos.x}
                        y={labelPos.y - 6}
                        fill="#fdf9ef"
                        fontSize="11"
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${mid}, ${labelPos.x}, ${labelPos.y})`}
                      >
                        {cat.shortLabel}
                      </text>
                      <text
                        x={labelPos.x}
                        y={labelPos.y + 9}
                        fill="#f8d35c"
                        fontSize="10"
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="middle"
                        transform={`rotate(${mid}, ${labelPos.x}, ${labelPos.y})`}
                      >
                        {cat.durationMinutes} min · +{cat.rewardSteps}
                      </text>
                    </g>
                  );
                })}

                {RIVET_ANGLES.map((deg) => {
                  const pos = polarToCartesian(120, 120, 113, deg);
                  return (
                    <circle
                      key={deg}
                      cx={pos.x}
                      cy={pos.y}
                      r="2.6"
                      fill="#fdf9ef"
                      stroke="#231915"
                      strokeWidth="1.2"
                    />
                  );
                })}

                <circle
                  cx="120"
                  cy="120"
                  r="48"
                  fill="none"
                  stroke="#fdf9ef"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="5 5"
                />

                <circle
                  cx="120"
                  cy="120"
                  r="28"
                  fill="#f8d35c"
                  stroke="#231915"
                  strokeWidth="3.5"
                />
              </svg>

              <button
                type="button"
                onClick={handleSpin}
                disabled={isSpinning}
                aria-label="Girar roleta"
                className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-[#fdf9ef] border-2 border-[#231915] shadow-[0_3px_0_#231915] flex items-center justify-center hover:bg-[#f8d35c] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] transition-colors cursor-pointer dark:bg-[#1E2621] dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
              >
                <RotateCw
                  className={`w-7 h-7 text-[#231915] dark:text-[#F5EFE1] ${
                    isSpinning ? 'animate-spin' : ''
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning}
              className="mt-6 board-button bg-[#d63628] text-[#fdf9ef] px-7 py-3 min-h-[44px] rounded-xl font-bold text-base cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
            >
              {isSpinning
                ? 'Girando Roleta...'
                : activeMission &&
                  (activeMission.status === 'running' ||
                    activeMission.status === 'paused')
                ? missionStatusLabel === 'Concluída'
                  ? 'Concluir Sessão no Timer'
                  : 'Abrir Sessão no Timer'
                : activeMission
                ? 'Sortear Outra Missão'
                : 'Girar Roleta'}
            </button>
          </div>

          {/* Right: Drawn Collectible Card or Rules Legend */}
          <div className="lg:col-span-6 space-y-5">
            {activeMission && !isSpinning ? (
              <div
                key={activeMission.id}
                className={`collectible-card rounded-2xl overflow-hidden ${
                  justRevealedId === activeMission.id && !prefersReducedMotion
                    ? 'animate-card-reveal'
                    : ''
                }`}
              >
                {/* Collectible Card Header Band */}
                <div
                  className="px-6 py-3.5 border-b-2 border-[#231915] flex flex-wrap items-center justify-between gap-2 text-[#fdf9ef] dark:border-[#64766B]"
                  style={{ backgroundColor: categoryMeta?.color ?? '#187a4e' }}
                >
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <MissionCategoryEmblem
                      category={activeMission.category}
                      className="w-4 h-4 shrink-0"
                    />
                    <span>{categoryMeta?.label}</span>
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums">
                    {isFreeReadingActive
                      ? 'Cronômetro progressivo (10–115 min)'
                      : `${activeMission.durationMinutes} ${
                          activeMission.isDemoMode ? 'seg (demo)' : 'min'
                        } · ${
                          activeMission.rewardSteps > 0
                            ? `+${activeMission.rewardSteps} ${
                                activeMission.rewardSteps === 1
                                  ? 'casa'
                                  : 'casas'
                              }`
                            : 'Sem avanço diário extra'
                        }`}
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                      {activeMission.title}
                    </h2>
                    <span
                      className={`px-2.5 py-1 rounded-lg border-2 border-[#231915] text-xs font-bold dark:border-[#64766B] ${
                        missionStatusLabel === 'Concluída'
                          ? 'bg-[#187a4e] text-[#fdf9ef]'
                          : missionStatusLabel === 'Pausada'
                          ? 'bg-[#f8d35c] text-[#231915]'
                          : missionStatusLabel === 'Em andamento'
                          ? 'bg-[#1f56d6] text-[#fdf9ef]'
                          : 'bg-[#ebdcb9] text-[#231915] dark:bg-[#2B3630] dark:text-[#F5EFE1]'
                      }`}
                    >
                      {missionStatusLabel}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                    {activeMission.prompt}
                  </p>

                  {/* Visual Book Selector (shared across all session flows) */}
                  <div className="pt-1">
                    <ReadingBookSelector
                      books={books}
                      selectedBookId={selectedBookId}
                      onSelectBook={handleBookSelection}
                      onNavigateToLibrary={onNavigateToLibrary}
                      label="Livro desta sessão"
                      optionalHint="Opcional"
                      accent="blue"
                    />
                  </div>

                  <div className="pt-1 space-y-2.5">
                    {activeMission.status === 'ready' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartMission(selectedBookId || undefined)}
                          className="w-full board-button bg-[#187a4e] text-[#fdf9ef] px-6 py-3.5 min-h-[52px] rounded-xl font-bold text-base flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
                        >
                          <Play className="w-5 h-5 shrink-0" />
                          <span>Iniciar Sessão Cronometrada</span>
                        </button>
                        <div className="flex flex-wrap items-center gap-2">
                          {onPaidRerollRoulette && (
                            <button
                              type="button"
                              data-testid="roulette-paid-reroll-screen"
                              disabled={isSpinning || !canAffordReroll}
                              onClick={handlePaidReroll}
                              className="w-full sm:w-auto board-button bg-[#F5CE52] text-[#231B15] px-4 py-2.5 min-h-[44px] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums whitespace-nowrap"
                            >
                              <RotateCw className="w-3.5 h-3.5 shrink-0" />
                              <span>Re-rolar Roleta</span>
                              <span className="inline-flex items-center gap-1 font-mono">
                                (<CoinIcon className="w-3.5 h-3.5" />
                                {COIN_SHOP_CONFIG.rouletteRerollCost})
                              </span>
                            </button>
                          )}
                          {onDiscardMission && (
                            <button
                              type="button"
                              onClick={onDiscardMission}
                              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-[#d63628]/70 bg-[#fdf9ef] text-[#d63628] hover:bg-[#d63628] hover:text-[#fdf9ef] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer dark:bg-[#1E2621] dark:text-[#FF8A7A]"
                            >
                              <Trash2 className="w-4 h-4 shrink-0" />
                              <span>Descartar sem penalidade</span>
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenTimer}
                        className={`board-button px-6 py-3 min-h-[44px] rounded-xl font-bold text-sm flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] ${
                          missionStatusLabel === 'Concluída'
                            ? 'bg-[#187a4e] text-[#fdf9ef]'
                            : 'bg-[#1f56d6] text-[#fdf9ef]'
                        }`}
                      >
                        <Clock className="w-4 h-4" />
                        <span>
                          {missionStatusLabel === 'Concluída'
                            ? 'Concluir Sessão no Timer'
                            : missionStatusLabel === 'Pausada'
                            ? 'Retomar no Timer (Pausada)'
                            : 'Ir para o Timer em Andamento'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <h2 className="font-display text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                  Como a Roleta Funciona
                </h2>
                <div className="space-y-3">
                  {GAME_CONFIG.rouletteCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] shadow-[0_3px_0_#231915] flex items-start gap-3 dark:border-[#64766B] dark:bg-[#1E2621] dark:shadow-[0_3px_0_#080B09]"
                    >
                      <div
                        className="w-9 h-9 rounded-lg border-2 border-[#231915] text-[#fdf9ef] flex items-center justify-center shrink-0 dark:border-[#64766B]"
                        style={{ backgroundColor: cat.color }}
                      >
                        <MissionCategoryEmblem category={cat.id} className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                          {cat.shortLabel} · {cat.durationMinutes} min (+{cat.rewardSteps}{' '}
                          {cat.rewardSteps === 1 ? 'casa' : 'casas'})
                        </p>
                        <p className="text-xs text-[#554238] mt-0.5 dark:text-[#C9C0AE]">
                          {cat.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
