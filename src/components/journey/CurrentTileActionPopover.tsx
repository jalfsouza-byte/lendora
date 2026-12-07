import React, { useEffect, useRef } from 'react';
import { Info, Play, RotateCw, Timer, X } from 'lucide-react';
import { EXPEDITION_BOARD_LENGTH } from '@/src/config/gameConfig';
import type { ActiveMission, BoardTile } from '@/src/types/game';

export interface CurrentTileActionPopoverState {
  isOpen: boolean;
}

export function createInitialCurrentTilePopoverState(): CurrentTileActionPopoverState {
  return { isOpen: false };
}

export function toggleCurrentTilePopoverState(
  state: CurrentTileActionPopoverState,
  options?: { isReadingMode?: boolean }
): CurrentTileActionPopoverState {
  if (options?.isReadingMode) {
    return { isOpen: false };
  }
  return { isOpen: !state.isOpen };
}

export function closeCurrentTilePopoverOnOutsideClick(
  state: CurrentTileActionPopoverState,
  options: { isInsidePopover: boolean; isCurrentTileTrigger: boolean }
): CurrentTileActionPopoverState {
  if (!state.isOpen) return state;
  if (options.isInsidePopover || options.isCurrentTileTrigger) {
    return state;
  }
  return { isOpen: false };
}

export function closeCurrentTilePopoverOnAction(
  state: CurrentTileActionPopoverState
): CurrentTileActionPopoverState {
  if (!state.isOpen) return state;
  return { isOpen: false };
}

export interface PopoverAnchorMetrics {
  /** Exact horizontal percentage of the current tile node where the top pointer arrow sits */
  arrowLeftPct: number;
  /** CSS `left` expression keeping the popover centered over the node while clamped within horizontal safe margins */
  cardLeftCss: string;
}

/**
 * Computes responsive horizontal positioning for the anchored speech-balloon popover:
 * - On mobile (< 360px), the card fills `calc(100% - 24px)` centered safely with 12px margins.
 * - On tablet/desktop (up to 576px trail width), the 324px card tracks `xPct` and clamps
 *   cleanly inside `[12px, calc(100% - 12px)]`, while the upper pointer arrow stays anchored
 *   directly under the tile center at `arrowLeftPct%`.
 */
export function computePopoverAnchorMetrics(xPct: number): PopoverAnchorMetrics {
  const clampedArrowPct = Math.min(82, Math.max(18, Number.isFinite(xPct) ? xPct : 50));
  const halfCardExpr = 'min(162px, calc(50% - 12px))';
  const cardLeftCss = `clamp(calc(12px + ${halfCardExpr}), ${clampedArrowPct}%, calc(100% - 12px - ${halfCardExpr}))`;
  return {
    arrowLeftPct: clampedArrowPct,
    cardLeftCss,
  };
}

export interface CurrentTileActionPopoverProps {
  tile: BoardTile;
  territoryName: string;
  pawnName: string;
  xPct: number;
  anchorTopPx: number;
  activeMission: ActiveMission | null;
  activeMissionLabel: string | null;
  formattedTimer: string | null;
  isFreeReadingActive: boolean;
  freeReadingEligibleSteps: number;
  onClose: () => void;
  onOpenRoulette: () => void;
  onOpenFreeReading: () => void;
  onOpenActiveMission: () => void;
  onInspectTileDetails?: () => void;
}

export const CurrentTileActionPopover: React.FC<CurrentTileActionPopoverProps> = ({
  tile,
  territoryName,
  pawnName,
  xPct,
  anchorTopPx,
  activeMission,
  activeMissionLabel,
  formattedTimer,
  isFreeReadingActive,
  freeReadingEligibleSteps,
  onClose,
  onOpenRoulette,
  onOpenFreeReading,
  onOpenActiveMission,
  onInspectTileDetails,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const { arrowLeftPct, cardLeftCss } = computePopoverAnchorMetrics(xPct);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      const isInsidePopover = Boolean(
        popoverRef.current && target instanceof Node && popoverRef.current.contains(target)
      );
      const isCurrentTileTrigger = Boolean(
        target instanceof Element && target.closest('[data-current-tile-trigger="true"]')
      );
      const next = closeCurrentTilePopoverOnOutsideClick(
        { isOpen: true },
        { isInsidePopover, isCurrentTileTrigger }
      );
      if (!next.isOpen) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleRouletteClick = () => {
    onClose();
    onOpenRoulette();
  };

  const handleFreeReadingClick = () => {
    onClose();
    onOpenFreeReading();
  };

  const handleActiveMissionClick = () => {
    onClose();
    onOpenActiveMission();
  };

  const handleInspectClick = () => {
    onClose();
    onInspectTileDetails?.();
  };

  return (
    <div
      ref={popoverRef}
      id="current-tile-actions-popover"
      data-testid="current-tile-actions-popover"
      role="dialog"
      aria-label={`Ações da Casa ${tile.index} — ${territoryName}`}
      style={{ top: `${anchorTopPx}px` }}
      className="absolute inset-x-0 z-40 pointer-events-none"
    >
      {/* Top Pointer Arrow anchored directly beneath the current tile node */}
      <span
        aria-hidden="true"
        data-testid="current-tile-popover-arrow"
        style={{ left: `${arrowLeftPct}%` }}
        className="absolute -top-[7px] -translate-x-1/2 z-20 w-3.5 h-3.5 rotate-45 bg-[#F2EBD9] border-t-2 border-l-2 border-[#231B15] pointer-events-none dark:bg-[#212A25] dark:border-[#64766B]"
      />

      {/* Clamped Editorial Speech-Balloon Card */}
      <div
        style={{ left: cardLeftCss }}
        className="relative -translate-x-1/2 z-10 w-[min(324px,calc(100%-24px))] pointer-events-auto rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_5px_0_#231B15,0_14px_26px_rgba(35,27,21,0.18)] overflow-hidden dark:border-[#64766B] dark:bg-[#1B221E]"
      >
        {/* Compact Header: Current Territory & Tile */}
        <div className="px-3 py-2 bg-[#F2EBD9] border-b border-[#231B15]/15 flex items-center justify-between gap-2 dark:bg-[#212A25] dark:border-[#8FA396]/25">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#5C4C40] truncate tabular-nums dark:text-[#C9C0AE]">
              Casa {tile.index}/{EXPEDITION_BOARD_LENGTH} · {territoryName}
            </p>
            <p className="text-xs font-extrabold text-[#231B15] truncate leading-tight mt-0.5 dark:text-[#F5EFE1]">
              {tile.title}
              <span className="font-semibold text-[#5C4C40] dark:text-[#C9C0AE]"> · {pawnName}</span>
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onInspectTileDetails && (
              <button
                type="button"
                onClick={handleInspectClick}
                aria-label={`Ver detalhes da Casa ${tile.index}`}
                title="Detalhes da casa"
                className="w-7 h-7 rounded-lg border border-[#231B15]/25 bg-[#FAF5E8] text-[#5C4C40] hover:text-[#231B15] hover:border-[#231B15] flex items-center justify-center cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ações da casa atual"
              className="w-7 h-7 rounded-lg border border-[#231B15]/25 bg-[#FAF5E8] text-[#231B15] hover:bg-[#F5CE52] flex items-center justify-center cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Actions Body */}
        <div className="p-2.5">
          {activeMission ? (
            <div className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/55 p-2.5 flex items-center justify-between gap-2.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]/55">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#5C4C40] truncate tabular-nums dark:text-[#C9C0AE]">
                  {isFreeReadingActive
                    ? `${activeMissionLabel} · ${formattedTimer ?? '00:00'} · +${freeReadingEligibleSteps} ${
                        freeReadingEligibleSteps === 1 ? 'casa' : 'casas'
                      }`
                    : `${activeMissionLabel} · ${activeMission.durationMinutes} min`}
                </p>
                <p className="text-xs font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                  {activeMission.title}
                </p>
              </div>

              <button
                type="button"
                onClick={handleActiveMissionClick}
                className={`board-button min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  activeMission.status === 'paused'
                    ? 'bg-[#F5CE52] text-[#231B15]'
                    : 'bg-[#145338] text-[#FAF5E8]'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                {activeMission.status === 'paused' ? (
                  <span className="tabular-nums">
                    Retomar {formattedTimer ?? ''}
                  </span>
                ) : (
                  <span>Ver Missão</span>
                )}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleRouletteClick}
                aria-label="Girar Roleta — missão de leitura sorteada"
                className="board-button min-h-[48px] px-2.5 py-1.5 rounded-xl bg-[#F5CE52] text-[#231B15] flex flex-col items-center justify-center leading-tight cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338]"
              >
                <span className="flex items-center gap-1 text-xs font-extrabold">
                  <RotateCw className="w-3.5 h-3.5 shrink-0 text-[#D63B27] dark:text-[#FF8A7A]" />
                  <span>Girar Roleta</span>
                </span>
                <span className="text-[10px] font-semibold text-[#5C4C40] dark:text-[#C9C0AE]">
                  Missão sorteada
                </span>
              </button>

              <button
                type="button"
                onClick={handleFreeReadingClick}
                aria-label="Leitura Livre — cronômetro progressivo com duração personalizada"
                className="board-button min-h-[48px] px-2.5 py-1.5 rounded-xl bg-[#145338] text-[#FAF5E8] flex flex-col items-center justify-center leading-tight cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52]"
              >
                <span className="flex items-center gap-1 text-xs font-bold">
                  <Timer className="w-3.5 h-3.5 shrink-0 text-[#F5CE52]" />
                  <span>Leitura Livre</span>
                </span>
                <span className="text-[10px] font-semibold opacity-90">
                  Cronômetro livre
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
