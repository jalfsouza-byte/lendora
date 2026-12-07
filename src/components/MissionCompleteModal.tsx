import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Clock,
  Grid2x2,
  Headphones,
  Timer,
} from 'lucide-react';
import { GAME_CONFIG } from '@/src/config/gameConfig';
import { COIN_REWARDS_CONFIG } from '@/src/engine/coinEconomy';
import type { MissionCompletionReceipt } from '@/src/types/game';
import {
  formatClockMs,
  formatStopwatchMs,
} from '@/src/components/TimerView';
import { MissionCategoryEmblem } from '@/src/components/IllustratedIcons';
import { MissionStreakUpdateBanner } from '@/src/components/reading/ReadingStreakWidgets';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';

interface MissionCompleteModalProps {
  receipt: MissionCompletionReceipt;
  streakSummary?: ReadingStreakSummary;
  onSaveBookPage: (params: {
    missionId: string;
    bookId: string;
    newPage: number;
  }) => {
    updated: boolean;
    reachedLastPage: boolean;
    newlyEligibleBingoPrompts: string[];
  };
  onGoToBingo: () => void;
  onGoToLibrary: () => void;
  onGoToJourney?: () => void;
  onClose: () => void;
}

export const MissionCompleteModal: React.FC<MissionCompleteModalProps> = ({
  receipt,
  streakSummary,
  onSaveBookPage,
  onGoToBingo,
  onGoToLibrary,
  onGoToJourney,
  onClose,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const isFreeReading = receipt.missionMode === 'free_reading';
  const categoryMeta = GAME_CONFIG.rouletteCategories.find(
    (c) => c.id === receipt.category
  );

  const [pageInput, setPageInput] = useState<string>(
    receipt.previousPage !== undefined ? String(receipt.previousPage) : ''
  );
  const [pageError, setPageError] = useState<string | null>(null);
  const [submittedState, setSubmittedState] = useState<{
    savedPage: number;
    reachedLastPage: boolean;
    unlockedPrompts: string[];
  } | null>(
    receipt.pageUpdateSubmitted && receipt.updatedToPage !== undefined
      ? {
          savedPage: receipt.updatedToPage,
          reachedLastPage:
            receipt.totalPages !== undefined &&
            receipt.updatedToPage >= receipt.totalPages,
          unlockedPrompts: [],
        }
      : null
  );

  const allEligibleBingo = Array.from(
    new Set([
      ...receipt.newlyEligibleBingoPrompts,
      ...(submittedState?.unlockedPrompts ?? []),
    ])
  );

  const prevPct =
    receipt.totalPages && receipt.previousPage !== undefined
      ? Math.min(100, Math.round((receipt.previousPage / receipt.totalPages) * 100))
      : 0;

  const handleSavePage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receipt.bookId || receipt.totalPages === undefined || submittedState) {
      return;
    }
    const trimmed = pageInput.trim();
    if (!trimmed) {
      onClose();
      return;
    }
    const parsed = parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > receipt.totalPages) {
      setPageError(
        `Informe uma página entre 0 e ${receipt.totalPages}.`
      );
      return;
    }
    setPageError(null);
    const res = onSaveBookPage({
      missionId: receipt.missionId,
      bookId: receipt.bookId,
      newPage: parsed,
    });
    if (res.updated) {
      setSubmittedState({
        savedPage: parsed,
        reachedLastPage: res.reachedLastPage,
        unlockedPrompts: res.newlyEligibleBingoPrompts,
      });
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231915]/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mission-complete-title"
    >
      <div
        className={`collectible-card rounded-2xl max-w-lg w-full overflow-hidden parchment-surface max-h-[92vh] overflow-y-auto ${
          prefersReducedMotion ? '' : 'animate-celebration-pop'
        }`}
      >
        {/* Thematic Collectible Header Band */}
        <div
          className="px-6 py-4 border-b-2 border-[#231915] flex items-start gap-3.5 text-[#fdf9ef] dark:border-[#64766B]"
          style={{
            backgroundColor: isFreeReading
              ? '#187a4e'
              : categoryMeta?.color ?? '#187a4e',
          }}
        >
          <div className="w-12 h-12 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] flex items-center justify-center shadow-[0_3px_0_#231915] shrink-0 dark:border-[#64766B] dark:bg-[#1E2621] dark:text-[#F5EFE1] dark:shadow-[0_3px_0_#080B09]">
            {isFreeReading ? (
              <Timer className="w-6 h-6 text-[#187a4e] dark:text-[#62D39A]" />
            ) : (
              <MissionCategoryEmblem category={receipt.category} className="w-6 h-6" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold opacity-95">
              {isFreeReading
                ? 'Leitura Livre · Cronômetro Progressivo'
                : `${categoryMeta?.label} · ${
                    receipt.endedEarlyWithoutReward
                      ? 'Registrada antes do prazo'
                      : 'Sessão finalizada'
                  }`}
            </p>
            <h2
              id="mission-complete-title"
              className="font-display text-2xl sm:text-3xl font-bold mt-0.5 leading-tight"
            >
              {isFreeReading
                ? receipt.endedEarlyWithoutReward
                  ? 'Leitura Livre Registrada'
                  : 'Leitura Livre Concluída!'
                : receipt.endedEarlyWithoutReward
                ? 'Sessão encerrada'
                : 'Missão Concluída!'}
            </h2>
            <p className="text-sm font-semibold opacity-95 truncate">
              {receipt.missionTitle}
            </p>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Metrics: Recorded Time + Board Steps */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-1 dark:border-[#64766B] dark:bg-[#1E2621]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#554238] dark:text-[#C9C0AE]">
                <Clock className="w-3.5 h-3.5 text-[#1f56d6] dark:text-[#82B7FF]" />
                <span>
                  {isFreeReading ? 'Tempo efetivo' : 'Tempo registrado'}
                </span>
              </div>
              <p className="font-mono text-xl font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                {isFreeReading
                  ? formatStopwatchMs(receipt.elapsedMs)
                  : formatClockMs(receipt.elapsedMs)}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-1 dark:border-[#64766B] dark:bg-[#1E2621]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#554238] dark:text-[#C9C0AE]">
                <Award className="w-3.5 h-3.5 text-[#d63628] dark:text-[#FF8A7A]" />
                <span>Avanço conquistado</span>
              </div>
              <p className="font-mono text-xl font-bold text-[#187a4e] tabular-nums dark:text-[#62D39A]">
                {receipt.stepsEarned > 0
                  ? `+${receipt.stepsEarned} ${
                      receipt.stepsEarned === 1 ? 'casa' : 'casas'
                    }`
                  : '+0 casas'}
              </p>
            </div>
          </div>

          {isFreeReading && (
            <div className="p-3 rounded-xl border border-[#231915]/25 bg-[#f9f1de] text-xs text-[#231915] space-y-1 dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]">
              {receipt.achievedMilestoneMinutes &&
              receipt.achievedMilestoneMinutes > 0 ? (
                <p className="font-bold text-[#187a4e] dark:text-[#62D39A]">
                  Maior marco alcançado: {receipt.achievedMilestoneMinutes} min
                  {receipt.stepsEarned > 0
                    ? ` → +${receipt.stepsEarned} ${
                        receipt.stepsEarned === 1 ? 'casa' : 'casas'
                      } no total (recompensa única)`
                    : ' · cota diária atingida hoje (+0 casas)'}
                </p>
              ) : (
                <p className="font-semibold text-[#554238] dark:text-[#C9C0AE]">
                  Sessão válida registrada no histórico sem avanço adicional no tabuleiro.
                </p>
              )}
              {receipt.dailyLimitReached && (
                <p className="text-[11px] font-semibold text-[#b45309] dark:text-[#F7D463]">
                  Seu limite diário de sessões recompensadas (Roleta + Leitura Livre) já havia sido atingido hoje.
                </p>
              )}
            </div>
          )}

          {/* Discrete Daily Reading Streak Update */}
          {streakSummary && (
            <MissionStreakUpdateBanner
              streak={streakSummary}
              isDemoMode={Boolean(receipt.isDemoMode)}
            />
          )}

          {/* Linked Book + Page Progress Update */}
          {receipt.bookId && receipt.bookTitle && (
            <div className="p-4 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-3 dark:border-[#64766B] dark:bg-[#1E2621]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#1f56d6] dark:text-[#82B7FF]">
                    {receipt.bookFormat === 'audiobook' ? (
                      <Headphones className="w-4 h-4 shrink-0" />
                    ) : (
                      <BookOpen className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {receipt.bookFormat === 'audiobook'
                        ? 'Audiolivro utilizado'
                        : 'Livro utilizado'}
                    </span>
                  </div>
                  <p className="font-display font-bold text-base text-[#231915] truncate mt-0.5 dark:text-[#F5EFE1]">
                    {receipt.bookTitle}
                  </p>
                  <p className="text-xs text-[#554238] truncate dark:text-[#C9C0AE]">
                    {receipt.bookAuthor}
                  </p>
                </div>
                {receipt.totalPages !== undefined &&
                  receipt.previousPage !== undefined && (
                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                        Progresso anterior
                      </p>
                      <p className="font-mono text-xs font-bold text-[#231915] tabular-nums dark:text-[#F5EFE1]">
                        {receipt.previousPage}/{receipt.totalPages} págs. ({prevPct}%)
                      </p>
                    </div>
                  )}
              </div>

              {submittedState ? (
                <div className="p-3 rounded-lg border border-[#187a4e] bg-[#187a4e]/10 text-xs text-[#231915] space-y-2 dark:border-[#62D39A] dark:text-[#F5EFE1]">
                  <p className="font-bold text-[#187a4e] dark:text-[#62D39A]">
                    Progresso atualizado para a página {submittedState.savedPage} de{' '}
                    {receipt.totalPages}.
                  </p>
                  {submittedState.reachedLastPage && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[#554238] dark:text-[#C9C0AE]">
                        Você chegou à última página cadastrada! Se terminou a obra, confirme manualmente a conclusão na Biblioteca para receber +6 casas.
                      </p>
                      <button
                        type="button"
                        onClick={onGoToLibrary}
                        className="board-button bg-[#187a4e] text-[#fdf9ef] px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Ir à Biblioteca confirmar conclusão
                      </button>
                    </div>
                  )}
                </div>
              ) : receipt.bookFormat === 'audiobook' ? (
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                    Audiolivro selecionado: a atualização por página é dispensada. Caso queira, você ainda pode registrar um marco numérico abaixo.
                  </p>
                  <form onSubmit={handleSavePage} className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      min={0}
                      max={receipt.totalPages}
                      value={pageInput}
                      onChange={(e) => setPageInput(e.target.value)}
                      placeholder={`Opcional (0–${receipt.totalPages})`}
                      aria-label="Marca atual opcional"
                      className="w-36 min-h-[40px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white font-mono text-xs font-bold tabular-nums dark:border-[#64766B] dark:bg-[#232C27]"
                    />
                    <button
                      type="submit"
                      className="board-button bg-[#ebdcb9] text-[#231915] px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
                    >
                      Salvar marca
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2 min-h-[40px] rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Concluir sem páginas
                    </button>
                  </form>
                </div>
              ) : (
                <form onSubmit={handleSavePage} className="space-y-2.5 pt-1">
                  <label
                    htmlFor="post-mission-page-input"
                    className="block text-xs font-bold text-[#231915] dark:text-[#F5EFE1]"
                  >
                    Em que página você parou? (opcional, máx. {receipt.totalPages})
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="post-mission-page-input"
                      type="number"
                      min={0}
                      max={receipt.totalPages}
                      value={pageInput}
                      onChange={(e) => {
                        setPageInput(e.target.value);
                        setPageError(null);
                      }}
                      placeholder={String(receipt.previousPage ?? 0)}
                      className="w-28 min-h-[40px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white font-mono text-sm font-bold tabular-nums dark:border-[#64766B] dark:bg-[#232C27]"
                    />
                    <button
                      type="submit"
                      className="board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2 min-h-[40px] rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Salvar Página
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2 min-h-[40px] rounded-lg text-xs font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
                    >
                      Atualizar depois
                    </button>
                  </div>
                  {pageError && (
                    <p className="text-xs font-bold text-[#d63628] dark:text-[#FF8A7A]" role="alert">
                      {pageError}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Newly Eligible Bingo Cells */}
          {allEligibleBingo.length > 0 && (
            <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fff4cc] space-y-2 dark:border-[#64766B] dark:bg-[#312814]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#d63628] dark:text-[#FF8A7A]">
                  <Grid2x2 className="w-4 h-4 shrink-0" />
                  <span>
                    Bingo pronto para carimbar (linha +{COIN_REWARDS_CONFIG.bingoLineCoins} moedas · cartela +{COIN_REWARDS_CONFIG.bingoFullCardCoins} moedas
                    {GAME_CONFIG.bingoRewards.lineSteps > 0 || GAME_CONFIG.bingoRewards.fullCardSteps > 0
                      ? ` · +${GAME_CONFIG.bingoRewards.lineSteps}/${GAME_CONFIG.bingoRewards.fullCardSteps} casas`
                      : ''}
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onGoToBingo}
                  className="text-xs font-bold text-[#1f56d6] underline cursor-pointer shrink-0 dark:text-[#82B7FF]"
                >
                  Abrir Bingo
                </button>
              </div>
              <ul className="space-y-1 text-xs font-semibold text-[#231915] dark:text-[#F5EFE1]">
                {allEligibleBingo.map((prompt) => (
                  <li key={prompt}>· {prompt}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Unlocked Trophies */}
          {receipt.newlyUnlockedTrophyTitles.length > 0 && (
            <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#ebdcb9] space-y-1 dark:border-[#64766B] dark:bg-[#2B3630]">
              <p className="text-xs font-bold text-[#1f56d6] dark:text-[#82B7FF]">
                Novo(s) Troféu(s) Desbloqueado(s) · +{COIN_REWARDS_CONFIG.trophyUnlockCoins} moedas cada
              </p>
              <ul className="text-xs font-semibold text-[#231915] space-y-0.5 dark:text-[#F5EFE1]">
                {receipt.newlyUnlockedTrophyTitles.map((t) => (
                  <li key={t}>· {t}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Footer CTA when no book or after saving */}
          {(!receipt.bookId || submittedState) && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={onClose}
                className="w-full board-button bg-[#187a4e] text-[#fdf9ef] py-2.5 px-4 min-h-[46px] rounded-xl font-bold text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
              >
                Concluir
              </button>
              {onGoToJourney && receipt.stepsEarned > 0 && (
                <button
                  type="button"
                  onClick={onGoToJourney}
                  className="w-full min-h-[40px] rounded-xl text-xs font-bold text-[#1f56d6] hover:underline cursor-pointer dark:text-[#82B7FF]"
                >
                  Ver avanço na Jornada →
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
