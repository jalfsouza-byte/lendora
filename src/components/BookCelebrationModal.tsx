import React from 'react';
import { Award, BookCheck, Gift, Grid2x2, Sparkles, Trophy } from 'lucide-react';
import type { BookCompletionCelebration } from '@/src/types/game';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';

interface BookCelebrationModalProps {
  celebration: BookCompletionCelebration;
  onGoToBoard: () => void;
  onGoToBingo: () => void;
  onGoToEpics?: () => void;
  onGoToTrophies: () => void;
  onClose: () => void;
}

export const BookCelebrationModal: React.FC<BookCelebrationModalProps> = ({
  celebration,
  onGoToBoard,
  onGoToBingo,
  onGoToEpics,
  onGoToTrophies,
  onClose,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-celebration-title"
    >
      <div
        className={`collectible-card rounded-2xl max-w-xl w-full overflow-hidden parchment-surface max-h-[92vh] overflow-y-auto ${
          prefersReducedMotion ? '' : 'animate-celebration-pop'
        }`}
      >
        {/* Thematic Collectible Header Banner */}
        <div className="px-6 py-4 bg-[#187a4e] text-[#fdf9ef] border-b-2 border-[#231915] flex items-start gap-4">
          <div className="w-13 h-13 rounded-2xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] flex items-center justify-center shadow-[0_4px_0_#231915] shrink-0">
            <BookCheck className="w-7 h-7" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#f8d35c]">
              Obra Finalizada · Celebração da Estante
            </p>
            <h2
              id="book-celebration-title"
              className="font-display text-2xl sm:text-3xl font-bold mt-0.5 leading-tight"
            >
              {celebration.bookTitle}
            </h2>
            <p className="text-sm opacity-90">por {celebration.bookAuthor}</p>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Distinct Breakdown of Every Unlocked Reward */}
          <div className="space-y-3">
            {/* 1. +6 casas completion */}
            <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-[#187a4e] shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#231915]">
                    Conclusão do Livro
                  </p>
                  <p className="text-xs text-[#554238]">
                    Leitura concluída e registrada permanentemente
                  </p>
                </div>
              </div>
              <span className="font-mono text-base font-bold text-[#187a4e] tabular-nums shrink-0">
                +{celebration.bookSteps} casas
              </span>
            </div>

            {/* 2. Newly eligible Bingo cells (NOT auto-granted!) */}
            {celebration.newlyEligibleBingoPrompts.length > 0 && (
              <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fff4cc] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#d63628]">
                    <Grid2x2 className="w-4 h-4 shrink-0" />
                    <span>Bingo Literário Liberado para Carimbo</span>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToBingo}
                    className="text-xs font-bold text-[#1f56d6] underline cursor-pointer shrink-0"
                  >
                    Ir carimbar
                  </button>
                </div>
                <ul className="text-xs font-semibold text-[#231915] space-y-1">
                  {celebration.newlyEligibleBingoPrompts.map((prompt) => (
                    <li key={prompt}>
                      · {prompt} (carimbe para avançar nas linhas do Bingo)
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 4. Personal Rewards Unlocked */}
            {celebration.unlockedPersonalRewards.length > 0 && (
              <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#d63628]">
                    <Gift className="w-4 h-4 shrink-0" />
                    <span>Recompensa Pessoal Desbloqueada</span>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToTrophies}
                    className="text-xs font-bold text-[#1f56d6] underline cursor-pointer shrink-0"
                  >
                    Ver na Sala de Troféus
                  </button>
                </div>
                <ul className="text-xs font-semibold text-[#231915] space-y-1">
                  {celebration.unlockedPersonalRewards.map((r) => (
                    <li key={r.id}>· {r.title}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 5. Trophies Conquered */}
            {celebration.unlockedTrophies.length > 0 && (
              <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#ebdcb9] space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#231915]">
                  <Trophy className="w-4 h-4 text-[#e5a00d] shrink-0" />
                  <span>Troféus Conquistados</span>
                </div>
                <ul className="text-xs font-semibold text-[#231915] space-y-1">
                  {celebration.unlockedTrophies.map((t) => (
                    <li key={t.id}>· {t.title}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            {celebration.unlockedPersonalRewards.length > 0 && (
              <button
                type="button"
                onClick={onGoToTrophies}
                className="board-button bg-[#f8d35c] text-[#231915] px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
              >
                Ver na Sala de Troféus
              </button>
            )}
            <button
              type="button"
              onClick={onGoToBoard}
              className="board-button bg-[#187a4e] text-[#fdf9ef] px-5 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
            >
              Ver Avanço no Tabuleiro
            </button>
            <button
              type="button"
              onClick={onClose}
              className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
