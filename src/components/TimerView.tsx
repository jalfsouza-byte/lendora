import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCw,
  Timer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { FREE_READING_MILESTONES, GAME_CONFIG } from '@/src/config/gameConfig';
import {
  getMissionStatusLabel,
  isFreeReadingMission,
  isSessionBelowMinimumDuration,
} from '@/src/engine/gameEngine';
import type { ActiveMission, Book, PawnId, ScreenId } from '@/src/types/game';
import {
  MissionCategoryEmblem,
  PawnAvatar,
} from '@/src/components/IllustratedIcons';
import {
  formatNextMilestoneHint,
  pickDefaultBookIdForSession,
} from '@/src/components/reading/readingHubHelpers';
import { ReadingBookSelector } from '@/src/components/reading/ReadingBookSelector';
import { ReadingStreakBanner } from '@/src/components/reading/ReadingStreakWidgets';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';

const SHORT_SESSION_DISCARD_WARNING =
  'Sessões com menos de 10 minutos não são registradas no histórico nem pontuam no Bingo. Deseja descartar esta sessão ou continuar lendo?';

interface TimerViewProps {
  activeMission: ActiveMission | null;
  remainingMs: number;
  elapsedMs: number;
  targetMs: number;
  dailyCount: number;
  dailyLimit: number;
  dailyQuotaRemaining: number;
  books: Book[];
  demoSpeedTimer: boolean;
  streakSummary?: ReadingStreakSummary;
  pawnId?: PawnId;
  onStartFreeReadingDirect: (bookId?: string) => void;
  onOpenRoulette: () => void;
  onStartOrResume: (bookId?: string) => void;
  onPause: () => void;
  onAssignBook: (bookId?: string) => void;
  onComplete: (options?: { earlyExitWithoutReward?: boolean }) => void;
  onDiscardReadyMission: () => void;
  onAbandon: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export function formatClockMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStopwatchMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Unified Reading Center & Session Control screen ('timer'):
 * - activeMission === null: Central de Leitura (Leitura Livre primary + Girar Roleta secondary)
 * - activeMission.status === 'ready': Drawn Roulette mission (Start, Link Book, or explicit Discard — never silent!)
 * - activeMission.status === 'paused': Paused session (Resume, Finish, Link Book, or Abandon — blocks duplicate sessions)
 */
export const TimerView: React.FC<TimerViewProps> = ({
  activeMission,
  remainingMs,
  elapsedMs,
  targetMs,
  dailyCount,
  dailyLimit,
  dailyQuotaRemaining,
  books,
  demoSpeedTimer,
  streakSummary,
  pawnId = 'owl',
  onStartFreeReadingDirect,
  onOpenRoulette,
  onStartOrResume,
  onPause,
  onAssignBook,
  onComplete,
  onDiscardReadyMission,
  onAbandon,
  onNavigate,
}) => {
  const [selectedBookId, setSelectedBookId] = useState<string>(() =>
    pickDefaultBookIdForSession(books, activeMission)
  );
  const [milestonesExpanded, setMilestonesExpanded] = useState(false);
  const [confirmEarlyFinish, setConfirmEarlyFinish] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const prevActiveMissionIdRef = useRef<string | null>(activeMission?.id ?? null);

  // Sync book selection when activeMission changes or books are removed, without overriding
  // an explicit "Sem livro vinculado" choice made by the user.
  useEffect(() => {
    const currentId = activeMission?.id ?? null;
    const missionChanged = currentId !== prevActiveMissionIdRef.current;
    prevActiveMissionIdRef.current = currentId;

    if (activeMission) {
      if (missionChanged || activeMission.bookId !== undefined) {
        setSelectedBookId(activeMission.bookId || '');
      }
      return;
    }

    if (missionChanged) {
      setSelectedBookId(pickDefaultBookIdForSession(books, null));
      return;
    }

    setSelectedBookId((prev) => {
      if (!prev) return '';
      if (books.some((b) => b.id === prev)) return prev;
      return pickDefaultBookIdForSession(books, null);
    });
  }, [activeMission?.id, activeMission?.bookId, activeMission, books]);

  const handleBookSelectChange = (nextId: string) => {
    setSelectedBookId(nextId);
    if (activeMission) {
      onAssignBook(nextId || undefined);
    }
  };

  // =========================================================================
  // STATE 1: No active session -> Central de Leitura
  // =========================================================================
  if (!activeMission) {
    const firstMilestone = FREE_READING_MILESTONES[0];
    const lastMilestone =
      FREE_READING_MILESTONES[FREE_READING_MILESTONES.length - 1];
    const unitLabel = demoSpeedTimer ? 'seg' : 'min';

    return (
      <div className="min-h-full bg-[#FAF5E8] text-[#231B15] overflow-x-clip dark:bg-[#121714] dark:text-[#F5EFE1]">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 sm:pb-20 lg:pb-14 space-y-5">
        {/* Clean Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PawnAvatar pawnId={pawnId} size="sm" isCurrentUser={true} />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#145338] dark:text-[#62D39A]">
                Cronômetro de Leitura
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#231B15] leading-tight dark:text-[#F5EFE1]">
                Central de Leitura
              </h1>
            </div>
          </div>
          <div className="text-xs font-semibold text-[#3F3229] tabular-nums dark:text-[#C9C0AE]">
            {demoSpeedTimer ? (
              <span className="text-[#145338] font-bold dark:text-[#62D39A]">
                Modo Demo (1 seg = 1 min)
              </span>
            ) : (
              <>
                Cota hoje:{' '}
                <strong className="text-[#231B15] dark:text-[#F5EFE1]">
                  {dailyCount}/{dailyLimit}
                </strong>
                {dailyQuotaRemaining === 0 && (
                  <span className="text-[#D63B27] font-bold dark:text-[#FF8A7A]">
                    {' '}
                    · cota atingida
                  </span>
                )}
              </>
            )}
          </div>
        </header>

        {/* COMPACT DAILY READING STREAK BANNER */}
        {streakSummary && (
          <ReadingStreakBanner
            streak={streakSummary}
            demoSpeedTimer={demoSpeedTimer}
          />
        )}

        {/* PRIMARY CARD: Leitura Livre (Dominant Visual Hierarchy) */}
        <section
          aria-label="Iniciar Leitura Livre"
          className="rounded-2xl overflow-hidden border-2 border-[#231B15] bg-[#F2EBD9] shadow-[0_3px_0_#231B15] dark:border-[#64766B] dark:bg-[#212A25] dark:shadow-[0_3px_0_#080B09]"
        >
          <div className="px-4 sm:px-5 py-3 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-center justify-between gap-2 dark:border-[#64766B]">
            <div className="flex items-center gap-2 min-w-0">
              <Timer className="w-5 h-5 shrink-0 text-[#F5CE52]" aria-hidden="true" />
              <h2 className="font-display text-lg sm:text-xl font-bold truncate">
                Leitura Livre
              </h2>
            </div>
            <span className="text-[11px] font-bold bg-[#F5CE52] text-[#231B15] border border-[#231B15] px-2.5 py-0.5 rounded-lg whitespace-nowrap dark:border-[#231B15]">
              Modo principal
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <p className="text-xs sm:text-sm font-medium text-[#3F3229] leading-snug dark:text-[#C9C0AE]">
              Leia no seu ritmo com cronômetro progressivo e tela focada, sem distrações.
            </p>

            {/* Visual Book Selector */}
            <ReadingBookSelector
              books={books}
              selectedBookId={selectedBookId}
              onSelectBook={handleBookSelectChange}
              onNavigateToLibrary={() => onNavigate('library')}
              label="Livro desta sessão"
              optionalHint="Opcional"
              accent="green"
            />

            {/* Dominant Primary Start CTA */}
            <button
              type="button"
              onClick={() =>
                onStartFreeReadingDirect(selectedBookId || undefined)
              }
              className="w-full board-button bg-[#F5CE52] text-[#231B15] px-5 py-3.5 min-h-[54px] rounded-xl font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338]"
            >
              <Play className="w-5 h-5 shrink-0" />
              <span>Iniciar Leitura Livre</span>
            </button>

            {/* Compact Collapsible Reward Milestones */}
            <div className="pt-2.5 border-t border-[#231B15]/15 space-y-2 dark:border-[#8FA396]/25">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] sm:text-xs font-semibold text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                <span>
                  Próxima meta:{' '}
                  <strong className="text-[#145338] dark:text-[#62D39A]">
                    {firstMilestone.minutes} {unitLabel} → +
                    {firstMilestone.rewardSteps} casa
                  </strong>
                </span>
                <span className="text-[#3F3229] dark:text-[#C9C0AE]">
                  Máximo:{' '}
                  <strong className="text-[#231B15] dark:text-[#F5EFE1]">
                    {lastMilestone.minutes} {unitLabel} → +
                    {lastMilestone.rewardSteps} casas
                  </strong>
                </span>
              </div>

              {/* Slim Visual Milestone Track */}
              <div
                aria-hidden="true"
                className="grid grid-cols-8 gap-1"
              >
                {FREE_READING_MILESTONES.map((ms, idx) => (
                  <div
                    key={ms.minutes}
                    className={`h-1.5 rounded-full ${
                      idx === 0 ? 'bg-[#145338]' : 'bg-[#231B15]/15'
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                aria-expanded={milestonesExpanded}
                onClick={() => setMilestonesExpanded((prev) => !prev)}
                className="w-full min-h-[36px] py-1 px-2.5 rounded-lg bg-[#FAF5E8]/80 hover:bg-[#FAF5E8] border border-[#231B15]/15 text-xs font-bold text-[#145338] flex items-center justify-between gap-2 cursor-pointer transition-colors dark:bg-[#1B221E]/80 dark:hover:bg-[#2B3630] dark:border-[#8FA396]/25 dark:text-[#62D39A]"
              >
                <span>
                  {milestonesExpanded
                    ? 'Ocultar os 8 marcos'
                    : 'Ver todos os 8 marcos'}
                </span>
                {milestonesExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                )}
              </button>

              {milestonesExpanded && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1">
                    {FREE_READING_MILESTONES.map((ms) => (
                      <div
                        key={ms.minutes}
                        className="px-1 py-1.5 rounded-lg border border-[#231B15]/25 bg-[#FAF5E8] text-center font-mono text-[10px] font-bold text-[#231B15] tabular-nums dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                      >
                        <div>
                          {ms.minutes}
                          {demoSpeedTimer ? 's' : 'm'}
                        </div>
                        <div className="text-[#145338] dark:text-[#62D39A]">+{ms.rewardSteps}</div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] font-medium text-[#3F3229] leading-snug dark:text-[#C9C0AE]">
                    Marcos não cumulativos. Sessões com menos de 10 {unitLabel} não são registradas no histórico nem pontuam no Bingo (sem consumir sua cota diária).
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECONDARY ALTERNATIVE: Girar Roleta (Visually Quieter & Compact) */}
        <section
          aria-label="Roleta de Missões"
          className="rounded-2xl px-3.5 py-3 sm:px-4 sm:py-3.5 border-2 border-[#231B15]/25 bg-[#F2EBD9] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 dark:border-[#8FA396]/35 dark:bg-[#212A25]"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl border-2 border-[#231B15]/25 bg-[#FAF5E8] text-[#D63B27] flex items-center justify-center shrink-0 dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#FF8A7A]">
              <RotateCw className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
                Prefere um desafio sorteado?
              </h2>
              <p className="text-xs font-medium text-[#5C4C40] leading-snug mt-0.5 dark:text-[#C9C0AE]">
                Roleta com sessões de 10, 25 ou 40 min.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenRoulette}
            className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] hover:bg-[#F5CE52] text-[#231B15] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#64766B] dark:bg-[#1B221E] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#D63B27] shrink-0 dark:text-[#FF8A7A]" />
            <span>Girar Roleta</span>
          </button>
        </section>

        {/* Quiet Reassurance Note */}
        <p className="text-center text-xs font-medium text-[#3F3229] px-2 dark:text-[#C9C0AE]">
          Seu progresso atualiza automaticamente a Jornada, o Bingo 4×4 e seus Troféus em segundo plano.
        </p>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STATE 2 & 3: Active Mission ('ready' or 'paused', or fallback if 'running')
  // =========================================================================
  const isFreeReading = isFreeReadingMission(activeMission);
  const effectiveDemo = Boolean(activeMission.isDemoMode || demoSpeedTimer);
  const categoryMeta = GAME_CONFIG.rouletteCategories.find(
    (c) => c.id === activeMission.category
  );
  const isReady = activeMission.status === 'ready';
  const isRunning = activeMission.status === 'running';
  const isPaused = activeMission.status === 'paused';
  const isFinished = !isFreeReading && remainingMs <= 0;
  const statusLabel = getMissionStatusLabel(activeMission, isFinished);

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

  const handleFinishClick = () => {
    if (isFreeReading) {
      if (isBelowMinimum) {
        setConfirmEarlyFinish(true);
        return;
      }
      onComplete();
      return;
    }
    if (isFinished) {
      onComplete();
      return;
    }
    setConfirmEarlyFinish(true);
  };

  return (
    <div className="min-h-full bg-[#FAF5E8] text-[#231B15] overflow-x-clip dark:bg-[#121714] dark:text-[#F5EFE1]">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 sm:pb-20 lg:pb-14 space-y-5">
      <div className="rounded-2xl overflow-hidden border-2 border-[#231B15] bg-[#F2EBD9] shadow-[0_3px_0_#231B15] dark:border-[#64766B] dark:bg-[#212A25] dark:shadow-[0_3px_0_#080B09]">
        {/* Session Status Header */}
        <div
          className="px-4 sm:px-6 py-3.5 border-b-2 border-[#231B15] flex flex-wrap items-center justify-between gap-2 text-[#FAF5E8] dark:border-[#64766B]"
          style={{
            backgroundColor: isFreeReading
              ? '#145338'
              : categoryMeta?.color ?? '#145338',
          }}
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold min-w-0">
            {isFreeReading ? (
              <Timer className="w-4 h-4 shrink-0 text-[#F5CE52]" />
            ) : (
              <MissionCategoryEmblem
                category={activeMission.category}
                className="w-4 h-4 shrink-0"
              />
            )}
            <span className="truncate">
              {isFreeReading
                ? 'Leitura Livre'
                : categoryMeta?.label ?? 'Sessão da Roleta'}
            </span>
          </div>

          <span className="px-2.5 py-0.5 rounded-lg bg-[#FAF5E8] text-[#231B15] border border-[#231B15] font-bold text-xs shrink-0 dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#64766B]">
            {isReady ? 'Pronta para iniciar' : statusLabel}
          </span>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* Mission Title & Concise Context */}
          <div className="text-center space-y-1.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#231B15] [text-wrap:balance] dark:text-[#F5EFE1]">
              {activeMission.title}
            </h1>
            {!isFreeReading && (
              <p className="text-sm text-[#5C4C40] max-w-lg mx-auto leading-relaxed dark:text-[#C9C0AE]">
                {activeMission.prompt}
              </p>
            )}
          </div>

          {/* Clock Display */}
          <div className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] px-5 py-6 text-center space-y-3 dark:border-[#64766B] dark:bg-[#1B221E]">
            <div className="flex justify-center">
              <PawnAvatar
                pawnId={pawnId}
                size="md"
                isCurrentUser={true}
                mood={
                  isFinished
                    ? 'celebrating'
                    : isReady
                    ? undefined
                    : 'reading_focus'
                }
              />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5C4C40] dark:text-[#C9C0AE]">
              {isReady
                ? 'Duração sorteada'
                : isFreeReading
                ? 'Tempo acumulado'
                : isFinished
                ? 'Tempo completo'
                : 'Tempo restante'}
            </p>
            <div className="font-mono text-5xl sm:text-6xl font-bold tracking-tight text-[#231B15] tabular-nums leading-none dark:text-[#F5EFE1]">
              {isFreeReading
                ? formatStopwatchMs(elapsedMs)
                : formatClockMs(remainingMs)}
            </div>

            {!isReady && (
              <div className="max-w-sm mx-auto space-y-2 pt-1">
                <div className="w-full h-2.5 rounded-full bg-[#F2EBD9] border border-[#231B15]/30 overflow-hidden dark:bg-[#212A25] dark:border-[#8FA396]/35">
                  <div
                    className={`h-full transition-all ${
                      isFreeReading || isFinished
                        ? 'bg-[#145338]'
                        : 'bg-[#F5CE52]'
                    }`}
                    style={{ width: `${Math.round(progressRatio * 100)}%` }}
                  />
                </div>
                {isFreeReading && freeMilestoneHint ? (
                  <p className="text-xs font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                    {freeMilestoneHint.primaryText}
                  </p>
                ) : (
                  <p className="text-xs font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                    Meta: {activeMission.durationMinutes}{' '}
                    {effectiveDemo ? 'seg (demo)' : 'min'}
                    {activeMission.rewardSteps > 0
                      ? ` · +${activeMission.rewardSteps} ${
                          activeMission.rewardSteps === 1 ? 'casa' : 'casas'
                        }`
                      : ''}
                  </p>
                )}
              </div>
            )}

            {isReady && (
              <p className="text-xs font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                {activeMission.durationMinutes}{' '}
                {effectiveDemo ? 'seg (demo)' : 'min'} ·{' '}
                {activeMission.rewardSteps > 0
                  ? `+${activeMission.rewardSteps} ${
                      activeMission.rewardSteps === 1 ? 'casa' : 'casas'
                    }`
                  : 'Sem bônus extra hoje'}
              </p>
            )}
          </div>

          {/* Visual Book Linker (editable while ready or paused) */}
          <ReadingBookSelector
            books={books}
            selectedBookId={selectedBookId}
            onSelectBook={handleBookSelectChange}
            onNavigateToLibrary={() => onNavigate('library')}
            label="Livro vinculado"
            optionalHint="Opcional"
            accent="blue"
          />

          {/* Primary & Secondary Session Controls */}
          <div className="space-y-3 pt-1">
            {isReady ? (
              <>
                <button
                  type="button"
                  onClick={() => onStartOrResume(selectedBookId || undefined)}
                  className="w-full board-button bg-[#F5CE52] text-[#231B15] px-5 py-3.5 min-h-[52px] rounded-xl font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338]"
                >
                  <Play className="w-5 h-5 shrink-0" />
                  <span>Iniciar Leitura Agora</span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenRoulette}
                    className="board-button bg-[#FAF5E8] text-[#231B15] px-4 py-2.5 min-h-[44px] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                  >
                    <RotateCw className="w-4 h-4 shrink-0" />
                    <span>Ver na Roleta</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDiscardReadyMission}
                    className="px-4 py-2.5 min-h-[44px] rounded-xl border-2 border-[#D63B27]/70 bg-[#FAF5E8] text-[#D63B27] hover:bg-[#D63B27] hover:text-[#FAF5E8] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer dark:bg-[#1B221E] dark:text-[#FF8A7A]"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Descartar missão sorteada</span>
                  </button>
                </div>

                <p className="text-[11px] text-[#5C4C40] text-center leading-snug dark:text-[#C9C0AE]">
                  Para iniciar uma Leitura Livre em vez desta missão, descarte-a primeiro (sem penalidade e sem gastar sua cota diária).
                </p>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {isRunning ? (
                    <button
                      type="button"
                      onClick={onPause}
                      className="board-button bg-[#F5CE52] text-[#231B15] px-5 py-3.5 min-h-[52px] rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Pause className="w-5 h-5 shrink-0" />
                      <span>Pausar Leitura</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartOrResume(selectedBookId || undefined)}
                      className="board-button bg-[#145338] text-[#FAF5E8] px-5 py-3.5 min-h-[52px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52]"
                    >
                      <Play className="w-5 h-5 shrink-0" />
                      <span>Retomar Leitura</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleFinishClick}
                    className={`board-button px-5 py-3.5 min-h-[52px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer ${
                      isFreeReading || isFinished
                        ? 'bg-[#F5CE52] text-[#231B15]'
                        : 'bg-[#FAF5E8] text-[#231B15] dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                    }`}
                  >
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>
                      {isFinished ? 'Concluir Sessão' : 'Finalizar Sessão'}
                    </span>
                  </button>
                </div>

                {isPaused && (
                  <div className="pt-2 border-t border-[#231B15]/15 flex flex-wrap items-center justify-between gap-2 text-xs dark:border-[#8FA396]/25">
                    <span className="text-[#5C4C40] dark:text-[#C9C0AE]">
                      Retome ou finalize esta sessão antes de iniciar outra.
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmAbandon(true)}
                      className="inline-flex items-center gap-1 font-bold text-[#D63B27] hover:underline py-1 cursor-pointer dark:text-[#FF8A7A]"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Abandonar sem registrar</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Early Finish Confirmation */}
      {confirmEarlyFinish && (
        <div
          className="fixed inset-0 z-50 bg-[#231B15]/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="timer-early-finish-title"
        >
          <div className="collectible-card rounded-2xl max-w-md w-full p-5 sm:p-6 bg-[#FAF5E8] border-2 border-[#231B15] space-y-4 dark:bg-[#1B221E] dark:border-[#64766B]">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] flex items-center justify-center shrink-0 dark:border-[#231B15]">
                <AlertTriangle className="w-5 h-5 text-[#D63B27] dark:text-[#FF8A7A]" />
              </div>
              <div>
                <h2
                  id="timer-early-finish-title"
                  className="font-display text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]"
                >
                  {isBelowMinimum
                    ? 'Descartar sessão abaixo de 10 minutos?'
                    : 'Finalizar antes do tempo?'}
                </h2>
                <p className="text-xs sm:text-sm text-[#5C4C40] mt-1 leading-relaxed dark:text-[#C9C0AE]">
                  {isBelowMinimum ? (
                    <>
                      {SHORT_SESSION_DISCARD_WARNING}
                      {effectiveDemo && (
                        <span className="block mt-1 text-[11px] font-semibold text-[#145338] dark:text-[#62D39A]">
                          No Modo Demo, o mínimo equivale a 10 segundos.
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      O tempo lido será registrado no histórico com{' '}
                      <strong className="text-[#231B15] dark:text-[#F5EFE1]">+0 casas</strong> e sem consumir sua cota diária.
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmEarlyFinish(false)}
                className="board-button bg-[#145338] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer"
              >
                Continuar lendo
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmEarlyFinish(false);
                  if (isBelowMinimum) {
                    onAbandon();
                  } else {
                    onComplete({ earlyExitWithoutReward: true });
                  }
                }}
                className={`board-button px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer ${
                  isBelowMinimum
                    ? 'bg-[#D63B27] text-[#FAF5E8]'
                    : 'bg-[#F2EBD9] text-[#231B15] dark:bg-[#212A25] dark:text-[#F5EFE1]'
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

      {/* Abandon Without Saving Confirmation */}
      {confirmAbandon && (
        <div
          className="fixed inset-0 z-50 bg-[#231B15]/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="timer-abandon-title"
        >
          <div className="collectible-card rounded-2xl max-w-md w-full p-5 sm:p-6 bg-[#FAF5E8] border-2 border-[#231B15] space-y-4 dark:bg-[#1B221E] dark:border-[#64766B]">
            <h2
              id="timer-abandon-title"
              className="font-display text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]"
            >
              Abandonar sessão pausada?
            </h2>
            <p className="text-sm text-[#5C4C40] dark:text-[#C9C0AE]">
              O tempo desta sessão não será registrado no histórico e nenhuma casa será concedida.
            </p>
            <div className="flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmAbandon(false)}
                className="board-button bg-[#F2EBD9] text-[#231B15] px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer dark:bg-[#212A25] dark:text-[#F5EFE1]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmAbandon(false);
                  onAbandon();
                }}
                className="board-button bg-[#D63B27] text-[#FAF5E8] px-4 py-2 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer"
              >
                Sim, abandonar
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
