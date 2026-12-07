import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Headphones,
  Pause,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GAME_CONFIG } from '@/src/config/gameConfig';
import {
  isFreeReadingMission,
  isSessionBelowMinimumDuration,
} from '@/src/engine/gameEngine';
import type { ActiveMission, GameSaveData } from '@/src/types/game';
import {
  MissionCategoryEmblem,
  PawnAvatar,
} from '@/src/components/IllustratedIcons';
import { formatClockMs } from '@/src/components/TimerView';
import { formatNextMilestoneHint } from '@/src/components/reading/readingHubHelpers';

const SHORT_SESSION_DISCARD_WARNING =
  'Sessões com menos de 10 minutos não são registradas no histórico nem pontuam no Bingo. Deseja descartar esta sessão ou continuar lendo?';

interface ReadingModeViewProps {
  saveData: GameSaveData;
  activeMission: ActiveMission;
  formattedTimer: string;
  remainingMs: number;
  elapsedMs: number;
  targetMs: number;
  dailyQuotaRemaining: number;
  isMissionTimerFinished: boolean;
  onPauseMission: () => void;
  onCompleteMission: (options?: { earlyExitWithoutReward?: boolean }) => void;
  onAbandonMission?: () => void;
  onToggleSound: (enabled: boolean) => void;
}

/**
 * Minimalist, distraction-free Focused Reading Mode overlay active while
 * activeMission.status === 'running' (both Free Reading and Roulette sessions).
 * Reuses the single timer engine and hides board/journey/achievement clutter
 * so the reader can focus entirely on their book.
 */
export const ReadingModeView: React.FC<ReadingModeViewProps> = ({
  saveData,
  activeMission,
  formattedTimer,
  remainingMs,
  elapsedMs,
  targetMs,
  dailyQuotaRemaining,
  isMissionTimerFinished,
  onPauseMission,
  onCompleteMission,
  onAbandonMission,
  onToggleSound,
}) => {
  const [confirmEarlyExit, setConfirmEarlyExit] = useState(false);

  const { profile, books } = saveData;
  const isFreeReading = isFreeReadingMission(activeMission);
  const effectiveDemo = Boolean(
    activeMission.isDemoMode || profile.demoSpeedTimer
  );
  const categoryMeta = GAME_CONFIG.rouletteCategories.find(
    (c) => c.id === activeMission.category
  );
  const linkedBook = activeMission.bookId
    ? books.find((b) => b.id === activeMission.bookId)
    : undefined;

  const isFreeReadingRewarded = Boolean(
    effectiveDemo ||
      activeMission.isRewardedDaily ||
      dailyQuotaRemaining > 0
  );

  const freeMilestoneHint = isFreeReading
    ? formatNextMilestoneHint({
        elapsedMs,
        demoSpeedTimer: effectiveDemo,
        isRewardedDaily: isFreeReadingRewarded,
      })
    : null;

  const progressRatio = isFreeReading
    ? freeMilestoneHint?.progressRatio ?? 0
    : targetMs > 0
    ? Math.min(1, Math.max(0, (targetMs - remainingMs) / targetMs))
    : 1;

  const isBelowMinimum = isSessionBelowMinimumDuration(elapsedMs, effectiveDemo);

  const handlePrimaryFinishClick = () => {
    if (isFreeReading) {
      if (isBelowMinimum) {
        setConfirmEarlyExit(true);
        return;
      }
      onCompleteMission();
      return;
    }

    if (isMissionTimerFinished) {
      onCompleteMission();
      return;
    }

    setConfirmEarlyExit(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#f6eedb] text-[#231915] flex flex-col justify-between overflow-y-auto dark:bg-[#121714] dark:text-[#F5EFE1]"
      role="region"
      aria-label="Modo Leitura Focada"
    >
      {/* Minimalist Top Bar: Mode label + Sound toggle only */}
      <header className="px-4 sm:px-6 pt-3 pb-2 shrink-0">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 min-w-0">
            <span
              className="w-7 h-7 rounded-lg border-2 border-[#231915] flex items-center justify-center shrink-0 text-[#fdf9ef] dark:border-[#64766B]"
              style={{
                backgroundColor: isFreeReading
                  ? '#187a4e'
                  : categoryMeta?.color ?? '#1f56d6',
              }}
              aria-hidden="true"
            >
              {isFreeReading ? (
                <Timer className="w-3.5 h-3.5" />
              ) : (
                <MissionCategoryEmblem
                  category={activeMission.category}
                  className="w-3.5 h-3.5"
                />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                {isFreeReading
                  ? 'Leitura Livre'
                  : categoryMeta?.shortLabel ?? 'Sessão Cronometrada'}
              </p>
              <p className="text-[11px] font-medium text-[#554238] truncate dark:text-[#C9C0AE]">
                Modo Leitura Focada
                {effectiveDemo ? ' · Demo' : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onToggleSound(!profile.soundEnabled)}
            aria-label={
              profile.soundEnabled
                ? 'Silenciar avisos sonoros'
                : 'Ativar avisos sonoros'
            }
            className="min-w-[44px] min-h-[44px] rounded-xl border-2 border-[#231915]/40 bg-[#fdf9ef] hover:border-[#231915] text-[#231915] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187a4e] transition-colors dark:border-[#8FA396]/50 dark:bg-[#1E2621] dark:text-[#F5EFE1]"
          >
            {profile.soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#187a4e] dark:text-[#62D39A]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#554238] dark:text-[#C9C0AE]" />
            )}
          </button>
        </div>
      </header>

      {/* Distraction-Free Centerpiece: Book context (if linked) + Large Timer + Discrete Progress */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-4">
        <div className="w-full max-w-md mx-auto flex flex-col items-center text-center space-y-6">
          {/* Quiet Book Context (when linked) or concise Roulette mission title */}
          <div className="space-y-1.5 max-w-sm">
            {linkedBook ? (
              <div className="inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-xl border border-[#231915]/20 bg-[#fdf9ef]/90 max-w-full dark:border-[#8FA396]/25 dark:bg-[#1B221E]/90">
                {linkedBook.format === 'audiobook' ? (
                  <Headphones
                    className="w-4 h-4 text-[#1f56d6] shrink-0 dark:text-[#82B7FF]"
                    aria-hidden="true"
                  />
                ) : (
                  <BookOpen
                    className="w-4 h-4 text-[#187a4e] shrink-0 dark:text-[#62D39A]"
                    aria-hidden="true"
                  />
                )}
                <span className="font-display font-bold text-sm sm:text-base text-[#231915] truncate dark:text-[#F5EFE1]">
                  {linkedBook.title}
                </span>
              </div>
            ) : (
              <p className="text-xs font-semibold text-[#554238] dark:text-[#C9C0AE]">
                Leitura sem livro vinculado
              </p>
            )}

            {!isFreeReading && (
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#231915] leading-snug dark:text-[#F5EFE1]">
                {activeMission.title}
              </h1>
            )}
          </div>

          {/* Primary Focal Timer Surface */}
          <section
            aria-label="Cronômetro de leitura"
            className="w-full rounded-3xl border-2 border-[#231915] bg-[#fdf9ef] shadow-[0_6px_0_rgba(35,25,21,0.12)] px-5 sm:px-8 py-8 sm:py-10 space-y-5 dark:border-[#64766B] dark:bg-[#1E2621]"
          >
            <div className="flex justify-center">
              <PawnAvatar
                pawnId={profile.pawnId}
                size="md"
                isCurrentUser={true}
                mood={isMissionTimerFinished ? 'celebrating' : 'reading_focus'}
              />
            </div>

            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#554238] dark:text-[#C9C0AE]">
              {isFreeReading
                ? 'Tempo de leitura'
                : isMissionTimerFinished
                ? 'Tempo concluído'
                : 'Tempo restante'}
            </p>

            <div
              className={`font-mono text-[3.1rem] sm:text-6xl font-bold tracking-tight tabular-nums leading-none ${
                isMissionTimerFinished
                  ? 'text-[#187a4e] dark:text-[#62D39A]'
                  : 'text-[#231915] dark:text-[#F5EFE1]'
              }`}
              aria-live="off"
            >
              {formattedTimer}
            </div>

            {/* Clean Progress Bar */}
            <div className="space-y-2.5 pt-1">
              <div
                className="w-full h-2.5 rounded-full bg-[#e8dcc0] border border-[#231915]/30 overflow-hidden dark:bg-[#2B3630] dark:border-[#8FA396]/35"
                role="progressbar"
                aria-valuenow={Math.round(progressRatio * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progresso da sessão de leitura"
              >
                <div
                  className={`h-full transition-all duration-300 ${
                    isFreeReading || isMissionTimerFinished
                      ? 'bg-[#187a4e]'
                      : 'bg-[#1f56d6]'
                  }`}
                  style={{ width: `${Math.round(progressRatio * 100)}%` }}
                />
              </div>

              {/* Discrete Single-Line Status / Next Milestone Indicator */}
              {isFreeReading && freeMilestoneHint ? (
                <div className="space-y-0.5 text-center">
                  <p className="text-xs font-semibold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                    {freeMilestoneHint.primaryText}
                  </p>
                  {freeMilestoneHint.secondaryText && (
                    <p className="text-[11px] font-medium text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                      {freeMilestoneHint.secondaryText}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                  {isMissionTimerFinished
                    ? activeMission.rewardSteps > 0
                      ? `Sessão completa · +${activeMission.rewardSteps} ${
                          activeMission.rewardSteps === 1 ? 'casa' : 'casas'
                        } prontas para registrar`
                      : 'Sessão completa · pronta para registrar'
                    : `Meta de ${activeMission.durationMinutes} ${
                        effectiveDemo ? 'seg' : 'min'
                      }${
                        activeMission.rewardSteps > 0
                          ? ` · +${activeMission.rewardSteps} ${
                              activeMission.rewardSteps === 1 ? 'casa' : 'casas'
                            }`
                          : ''
                      }`}
                </p>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Ergonomic Thumb-Zone Controls */}
      <footer className="px-4 sm:px-6 pb-5 pt-2 shrink-0 pb-safe">
        <div className="max-w-md mx-auto space-y-2.5">
          {isFreeReading ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onPauseMission}
                className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-3.5 min-h-[52px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                <Pause className="w-4 h-4 shrink-0" />
                <span>Pausar</span>
              </button>

              <button
                type="button"
                onClick={handlePrimaryFinishClick}
                className="board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-3.5 min-h-[52px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Finalizar</span>
              </button>
            </div>
          ) : isMissionTimerFinished ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onCompleteMission()}
                className="w-full board-button bg-[#187a4e] text-[#fdf9ef] px-5 py-3.5 min-h-[54px] rounded-xl font-bold text-base flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
              >
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>Concluir Sessão</span>
              </button>
              <button
                type="button"
                onClick={onPauseMission}
                className="w-full min-h-[44px] text-xs font-bold text-[#554238] hover:text-[#231915] cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
              >
                Pausar por enquanto
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onPauseMission}
                className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-3.5 min-h-[52px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                <Pause className="w-4 h-4 shrink-0" />
                <span>Pausar</span>
              </button>

              <button
                type="button"
                onClick={handlePrimaryFinishClick}
                className="px-4 py-3.5 min-h-[52px] rounded-xl border-2 border-[#231915]/45 bg-[#fdf9ef] text-[#231915] hover:border-[#d63628] hover:text-[#d63628] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d63628] dark:border-[#8FA396]/50 dark:bg-[#1E2621] dark:text-[#F5EFE1] dark:hover:text-[#FF8A7A]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Finalizar</span>
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* Early Finish Confirmation Dialog */}
      {confirmEarlyExit && (
        <div
          className="fixed inset-0 z-[60] bg-[#231915]/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="early-exit-title"
        >
          <div className="collectible-card rounded-2xl max-w-md w-full p-5 sm:p-6 parchment-surface space-y-4 text-left">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] flex items-center justify-center shrink-0 dark:border-[#231B15]">
                <AlertTriangle className="w-5 h-5 text-[#d63628] dark:text-[#FF8A7A]" />
              </div>
              <div>
                <h2
                  id="early-exit-title"
                  className="font-display text-lg font-bold text-[#231915] dark:text-[#F5EFE1]"
                >
                  {isBelowMinimum
                    ? 'Descartar sessão abaixo de 10 minutos?'
                    : 'Encerrar antes do tempo?'}
                </h2>
                <p className="text-xs sm:text-sm text-[#554238] mt-1 leading-relaxed dark:text-[#C9C0AE]">
                  {isBelowMinimum ? (
                    <>
                      {SHORT_SESSION_DISCARD_WARNING}
                      {effectiveDemo && (
                        <span className="block mt-1 text-[11px] font-semibold text-[#1f56d6] dark:text-[#82B7FF]">
                          No Modo Demo, o mínimo equivale a 10 segundos.
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      Ainda restam{' '}
                      <strong className="font-mono text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                        {formatClockMs(remainingMs)}
                      </strong>
                      . Encerrar agora registra o tempo lido no histórico com{' '}
                      <strong className="text-[#231915] dark:text-[#F5EFE1]">+0 casas</strong> e sem gastar sua cota diária.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmEarlyExit(false)}
                className="board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer"
              >
                Continuar lendo
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmEarlyExit(false);
                  if (isBelowMinimum) {
                    if (onAbandonMission) {
                      onAbandonMission();
                    } else {
                      onCompleteMission({ earlyExitWithoutReward: true });
                    }
                  } else {
                    onCompleteMission({
                      earlyExitWithoutReward: true,
                    });
                  }
                }}
                className={`board-button px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer ${
                  isBelowMinimum
                    ? 'bg-[#d63628] text-[#fdf9ef]'
                    : 'bg-[#ebdcb9] text-[#231915] dark:bg-[#2B3630] dark:text-[#F5EFE1]'
                }`}
              >
                {isBelowMinimum
                  ? 'Descartar sessão'
                  : 'Finalizar e registrar tempo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
