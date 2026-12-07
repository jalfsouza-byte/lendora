import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookCheck,
  Check,
  Download,
  Gift,
  Grid2x2,
  Image as ImageIcon,
  Share2,
  Trophy,
} from 'lucide-react';
import type { BookCompletionCelebration, PawnId } from '@/src/types/game';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';
import {
  buildShareCardPayloadFromBookCelebration,
  downloadShareCardPng,
  getShareCardFeedbackMessage,
  loadLendoraLogoImage,
  loadMascotImage,
  renderCelebrationShareCard,
  resolveMascotImageSrc,
  shareCardViaNavigator,
} from '@/src/components/trophies/shareCardCanvas';

interface BookCelebrationModalProps {
  celebration: BookCompletionCelebration;
  playerName?: string;
  pawnId?: PawnId;
  pawnImageSrc?: string;
  onGoToBoard: () => void;
  onGoToBingo: () => void;
  onGoToEpics?: () => void;
  onGoToTrophies: () => void;
  onClose: () => void;
}

export const BookCelebrationModal: React.FC<BookCelebrationModalProps> = ({
  celebration,
  playerName = 'Explorador',
  pawnId,
  pawnImageSrc,
  onGoToBoard,
  onGoToBingo,
  onGoToTrophies,
  onClose,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [showCardPreview, setShowCardPreview] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const sharePayload = useMemo(
    () =>
      buildShareCardPayloadFromBookCelebration({
        celebration,
        playerName,
        pawnId,
        pawnImageSrc,
      }),
    [celebration, playerName, pawnId, pawnImageSrc]
  );

  useEffect(() => {
    setShareFeedback(null);
    setShowCardPreview(false);
  }, [celebration.bookId]);

  useEffect(() => {
    if (!showCardPreview || !canvasRef.current) return;
    const canvas = canvasRef.current;
    renderCelebrationShareCard(canvas, sharePayload);

    let cancelled = false;
    const mascotSrc = resolveMascotImageSrc(
      sharePayload.pawnId,
      sharePayload.pawnImageSrc
    );

    void Promise.all([loadLendoraLogoImage(), loadMascotImage(mascotSrc)]).then(
      ([logoImage, mascotImage]) => {
        if (!cancelled && (logoImage || mascotImage) && canvasRef.current === canvas) {
          renderCelebrationShareCard(canvas, sharePayload, {
            logoImage,
            mascotImage,
          });
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [showCardPreview, sharePayload]);

  const handleDownload = async () => {
    setBusyAction('download');
    try {
      const ok = await downloadShareCardPng(sharePayload);
      setShareFeedback(
        ok
          ? 'Cartão PNG baixado com sucesso!'
          : 'Não foi possível gerar o cartão neste navegador.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    setBusyAction('share');
    try {
      const result = await shareCardViaNavigator(sharePayload);
      const message = getShareCardFeedbackMessage(result);
      if (message) {
        setShareFeedback(message);
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      data-testid="book-celebration-modal"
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
        <div className="px-6 py-4 bg-[#187a4e] text-[#fdf9ef] border-b-2 border-[#231915] flex items-start gap-4 dark:border-[#64766B]">
          <div className="w-13 h-13 rounded-2xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] flex items-center justify-center shadow-[0_4px_0_#231915] shrink-0 dark:border-[#231B15] dark:shadow-[0_4px_0_#080B09]">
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
            <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] flex items-center justify-between gap-3 dark:border-[#64766B] dark:bg-[#1E2621]">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-[#187a4e] shrink-0 dark:text-[#62D39A]" />
                <div>
                  <p className="text-sm font-bold text-[#231915] dark:text-[#F5EFE1]">
                    Conclusão do Livro
                  </p>
                  <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                    Leitura concluída e registrada permanentemente
                  </p>
                </div>
              </div>
              <span className="font-mono text-base font-bold text-[#187a4e] tabular-nums shrink-0 dark:text-[#62D39A]">
                +{celebration.bookSteps} casas
              </span>
            </div>

            {/* 2. Newly eligible Bingo cells (NOT auto-granted!) */}
            {celebration.newlyEligibleBingoPrompts.length > 0 && (
              <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fff4cc] space-y-2 dark:border-[#64766B] dark:bg-[#312814]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#d63628] dark:text-[#FF8A7A]">
                    <Grid2x2 className="w-4 h-4 shrink-0" />
                    <span>Bingo Literário Liberado para Carimbo</span>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToBingo}
                    className="text-xs font-bold text-[#1f56d6] underline cursor-pointer shrink-0 dark:text-[#82B7FF]"
                  >
                    Ir carimbar
                  </button>
                </div>
                <ul className="text-xs font-semibold text-[#231915] space-y-1 dark:text-[#F5EFE1]">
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
              <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-2 dark:border-[#64766B] dark:bg-[#1E2621]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#d63628] dark:text-[#FF8A7A]">
                    <Gift className="w-4 h-4 shrink-0" />
                    <span>Recompensa Pessoal Desbloqueada</span>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToTrophies}
                    className="text-xs font-bold text-[#1f56d6] underline cursor-pointer shrink-0 dark:text-[#82B7FF]"
                  >
                    Ver na Sala de Troféus
                  </button>
                </div>
                <ul className="text-xs font-semibold text-[#231915] space-y-1 dark:text-[#F5EFE1]">
                  {celebration.unlockedPersonalRewards.map((r) => (
                    <li key={r.id}>· {r.title}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 5. Trophies Conquered */}
            {celebration.unlockedTrophies.length > 0 && (
              <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#ebdcb9] space-y-1.5 dark:border-[#64766B] dark:bg-[#2B3630]">
                <div className="flex items-center gap-2 text-sm font-bold text-[#231915] dark:text-[#F5EFE1]">
                  <Trophy className="w-4 h-4 text-[#e5a00d] shrink-0" />
                  <span>Troféus Conquistados</span>
                </div>
                <ul className="text-xs font-semibold text-[#231915] space-y-1 dark:text-[#F5EFE1]">
                  {celebration.unlockedTrophies.map((t) => (
                    <li key={t.id}>· {t.title}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Shareable Collectible Card Section */}
          <div
            data-testid="book-celebration-share-section"
            className="pt-4 border-t border-[#231915]/15 space-y-3 dark:border-[#8FA396]/25"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#231915] flex items-center gap-1.5 dark:text-[#F5EFE1]">
                <ImageIcon className="w-4 h-4 text-[#145338] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
                <span>Cartão compartilhável (WhatsApp / Stories)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowCardPreview((v) => !v)}
                className="text-xs font-bold text-[#145338] underline underline-offset-4 hover:text-[#0f422c] cursor-pointer whitespace-nowrap min-h-[32px] px-1 dark:text-[#62D39A]"
              >
                {showCardPreview ? 'Ocultar prévia' : 'Ver prévia'}
              </button>
            </div>

            {showCardPreview && (
              <div className="p-3 rounded-2xl bg-gradient-to-b from-[#FAF0CE] to-[#F2EBD9] border-2 border-[#B47608]/45 flex justify-center">
                <canvas
                  ref={canvasRef}
                  data-testid="book-celebration-share-canvas"
                  aria-label={`Prévia do cartão compartilhável: ${celebration.bookTitle}`}
                  className="w-full max-w-[270px] h-auto aspect-[4/5] rounded-xl border-2 border-[#231B15] shadow-[0_4px_0_#231B15] bg-[#FAF5E8] dark:border-[#64766B] dark:shadow-[0_4px_0_#080B09] dark:bg-[#1B221E]"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleDownload}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-[#231B15] bg-[#F2EBD9] hover:bg-[#e6dcc4] text-[#231B15] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#64766B] dark:bg-[#212A25] dark:text-[#F5EFE1]"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Baixar PNG</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleShare}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-[1px] active:shadow-none text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
              >
                <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Compartilhar</span>
              </button>
            </div>

            {shareFeedback && (
              <p
                role="status"
                className="text-xs font-bold text-[#145338] flex items-start justify-center gap-1.5 pt-0.5 text-center leading-snug dark:text-[#62D39A]"
              >
                <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{shareFeedback}</span>
              </p>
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
              className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
