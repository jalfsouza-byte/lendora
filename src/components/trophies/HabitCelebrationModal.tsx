import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Image as ImageIcon,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { TROPHY_CATALOG } from '@/src/config/gameConfig';
import type { PawnId } from '@/src/types/game';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';
import type { CelebrationEvent } from './celebrationEngine';
import { getTrophyVisualTheme, type TrophyEmblemFrame } from './trophyProgress';
import { TrophyReliquaryEmblem } from './TrophyReliquaryEmblem';
import {
  buildShareCardPayloadFromEvent,
  downloadShareCardPng,
  getShareCardFeedbackMessage,
  loadLendoraLogoImage,
  loadMascotImage,
  renderCelebrationShareCard,
  resolveMascotImageSrc,
  shareCardViaNavigator,
} from './shareCardCanvas';

interface HabitCelebrationModalProps {
  event: CelebrationEvent;
  pawnId?: PawnId;
  pawnImageSrc?: string;
  queuePosition?: number;
  queueTotal?: number;
  onContinue: () => void;
  onDismissAll?: () => void;
}

export const HabitCelebrationModal: React.FC<HabitCelebrationModalProps> = ({
  event,
  pawnId,
  pawnImageSrc,
  queuePosition = 1,
  queueTotal = 1,
  onContinue,
  onDismissAll,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [showCardPreview, setShowCardPreview] = useState(Boolean(event.isReplay));
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const resolvedPawnId = pawnId ?? event.pawnId;

  const sharePayload = useMemo(
    () =>
      buildShareCardPayloadFromEvent(event, {
        pawnId: resolvedPawnId,
        pawnImageSrc,
      }),
    [event, resolvedPawnId, pawnImageSrc]
  );

  const emblemFrame: TrophyEmblemFrame = useMemo(() => {
    if (event.trophyId) {
      const def = TROPHY_CATALOG.find((t) => t.id === event.trophyId);
      if (def) return getTrophyVisualTheme(def).frame;
    }
    return event.kind === 'streak_milestone' ? 'shield' : 'wax_seal';
  }, [event.kind, event.trophyId]);

  useEffect(() => {
    setShareFeedback(null);
    setShowCardPreview(Boolean(event.isReplay));
  }, [event.eventKey, event.isReplay]);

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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onContinue();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onContinue]);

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

  const hasMoreInQueue = queuePosition < queueTotal;

  return (
    <div
      data-testid="habit-celebration-modal"
      className="fixed inset-0 z-[75] bg-[#231B15]/80 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="habit-celebration-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onContinue();
        }
      }}
    >
      <div
        className={`relative w-full max-w-lg rounded-3xl bg-[#FAF5E8] border-2 border-[#231B15] shadow-[0_8px_0_#231B15] overflow-hidden my-auto max-h-[94dvh] flex flex-col dark:bg-[#1B221E] dark:border-[#64766B] dark:shadow-[0_8px_0_#080B09] ${
          prefersReducedMotion ? '' : 'animate-celebration-pop'
        }`}
      >
        {/* Forest Green Ceremonial Header */}
        <div className="bg-[#145338] text-[#FAF5E8] px-5 sm:px-6 py-3.5 border-b-2 border-[#231B15] flex items-center justify-between gap-3 shrink-0 dark:border-[#64766B]">
          <div className="flex items-center gap-2 min-w-0 text-xs font-bold text-[#F5CE52]">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{event.kicker}</span>
            {queueTotal > 1 && (
              <span className="text-[#FAF5E8]/80 font-mono tabular-nums shrink-0">
                · {queuePosition}/{queueTotal}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onDismissAll ?? onContinue}
            aria-label="Fechar celebração"
            className="min-h-[40px] min-w-[40px] rounded-xl border-2 border-[#FAF5E8]/35 bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] flex items-center justify-center cursor-pointer transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Editorial Centerpiece */}
        <div className="px-5 sm:px-7 py-6 overflow-y-auto space-y-5 text-center">
          {/* Emblem Hero */}
          <div className="flex flex-col items-center gap-3.5">
            <TrophyReliquaryEmblem
              iconKind={event.iconKind}
              unlocked={true}
              accentHex={event.accentHex}
              frame={emblemFrame}
              size="lg"
            />

            <div className="space-y-2 max-w-md mx-auto">
              <h2
                id="habit-celebration-title"
                className="font-display text-2xl sm:text-3xl font-bold text-[#231B15] leading-tight text-balance dark:text-[#F5EFE1]"
              >
                {event.title}
              </h2>
              <p className="text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                {event.subtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
              <span className="text-[#145338] font-bold dark:text-[#62D39A]">{event.metricBadge}</span>
              <span aria-hidden="true">·</span>
              <span>{event.playerName}</span>
              {event.achievedDateLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{event.achievedDateLabel}</span>
                </>
              )}
            </div>
          </div>

          {/* Shareable Canvas Preview Toggle & Frame */}
          <div className="pt-4 border-t border-[#231B15]/15 space-y-3 text-left dark:border-[#8FA396]/25">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#231B15] flex items-center gap-1.5 dark:text-[#F5EFE1]">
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
                  data-testid="celebration-share-canvas"
                  aria-label={`Prévia do cartão compartilhável: ${event.title}`}
                  className="w-full max-w-[290px] h-auto aspect-[4/5] rounded-xl border-2 border-[#231B15] shadow-[0_4px_0_#231B15] bg-[#FAF5E8] dark:border-[#64766B] dark:shadow-[0_4px_0_#080B09] dark:bg-[#1B221E]"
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
        </div>

        {/* Sticky Primary Action Footer */}
        <div className="px-5 sm:px-7 py-4 bg-[#F2EBD9] border-t-2 border-[#231B15]/20 shrink-0 dark:bg-[#212A25] dark:border-[#8FA396]/25">
          <button
            type="button"
            onClick={onContinue}
            className="w-full min-h-[46px] px-6 py-3 rounded-xl border-2 border-[#231B15] bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] shadow-[0_3px_0_#231B15] active:translate-y-[1px] active:shadow-none font-bold text-sm sm:text-base cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52] dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09]"
          >
            {hasMoreInQueue ? 'Próxima conquista' : 'Continuar'}
          </button>
        </div>
      </div>
    </div>
  );
};
