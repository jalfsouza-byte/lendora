import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Grid2x2,
  Lock,
  RefreshCw,
  Sparkles,
  Stamp,
} from 'lucide-react';
import { GAME_CONFIG } from '@/src/config/gameConfig';
import { COIN_REWARDS_CONFIG } from '@/src/engine/coinEconomy';
import type {
  BingoAutoRule,
  BingoBoard,
  BingoCell,
  BingoCellCategory,
  Book,
} from '@/src/types/game';
import { BingoCategoryEmblem } from '@/src/components/IllustratedIcons';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';

interface BingoViewProps {
  bingo: BingoBoard;
  books: Book[];
  onMarkCell: (cellId: string, bookId?: string) => {
    stepsEarned: number;
    newLinesCount: number;
    completedFullCard: boolean;
  };
  onNewRound: () => { error?: string } | void;
}

const CATEGORY_LABELS: Record<BingoCellCategory, string> = {
  session: 'Desafio de Sessão',
  book: 'Desafio de Livro',
  manual: 'Conquista Anterior',
};

const CATEGORY_SHORT_LABELS: Record<BingoCellCategory, string> = {
  session: 'Sessão',
  book: 'Livro',
  manual: 'Legado',
};

const CATEGORY_HEADER_BG: Record<BingoCellCategory, string> = {
  session: '#1f56d6',
  book: '#187a4e',
  manual: '#b45309',
};

function getAutoRuleUnlockHint(autoRule?: BingoAutoRule): string {
  switch (autoRule) {
    case 'session_10min':
      return 'Conclua qualquer sessão cronometrada de 10 minutos ou mais (Roleta ou Leitura Livre).';
    case 'session_25min':
      return 'Conclua uma sessão cronometrada de 25 minutos ou mais na Roleta ou na Leitura Livre.';
    case 'session_40min':
      return 'Conclua uma sessão longa de 40 minutos ou mais na Roleta ou na Leitura Livre.';
    case 'session_free_reading':
      return 'Inicie uma sessão de Leitura Livre e conclua com pelo menos 10 minutos lidos.';
    case 'session_roulette':
      return 'Gire a Roleta de Missões e conclua a sessão sorteada até o fim.';
    case 'session_exploration':
      return 'Sorteie e conclua uma missão da categoria Exploração Literária na Roleta.';
    case 'session_two_same_day':
      return 'Conclua duas sessões válidas de leitura no mesmo dia.';
    case 'session_two_days':
      return 'Registre ao menos uma sessão de leitura em dois dias seguidos.';
    case 'session_three_days':
      return 'Registre sessões de leitura em três dias diferentes durante esta cartela.';
    case 'session_total_60min':
      return 'Some 60 minutos ou mais em sessões concluídas durante esta cartela.';
    case 'session_with_book':
      return 'Escolha um livro da Biblioteca ao iniciar uma sessão e conclua a leitura.';
    case 'pages_20':
      return 'Avance 20 páginas ou mais em um livro, ou conclua uma sessão de 25 min vinculada a um audiolivro.';
    case 'book_start':
      return 'Inicie uma nova leitura na Biblioteca (livro ou audiolivro com status "Lendo").';
    case 'book_progress_update':
      return 'Atualize o progresso de páginas de um livro na estante ou registre uma sessão em um audiolivro.';
    case 'book_quarter':
      return 'Atinja 25% das páginas de um livro (ou conclua um livro/audiolivro).';
    case 'book_half':
      return 'Ultrapasse 50% das páginas de um livro (ou conclua um livro/audiolivro).';
    case 'book_three_quarters':
      return 'Atinja 75% das páginas de um livro (ou conclua um livro/audiolivro).';
    case 'book_finish':
      return 'Conclua qualquer livro ou audiolivro da sua Biblioteca.';
    case 'book_rate':
      return 'Dê uma avaliação de 1 a 5 estrelas na ficha de um livro da Estante Virtual.';
    case 'book_add_library':
      return 'Cadastre um novo livro ou audiolivro na sua Biblioteca.';
    case 'book_two_sessions_same_book':
      return 'Conclua duas sessões válidas de leitura vinculadas ao mesmo livro durante esta cartela.';
    default:
      return 'Continue registrando suas sessões de leitura e atualizando seus livros na Biblioteca para liberar este selo automaticamente.';
  }
}

type BingoFilter = 'all' | 'eligible' | 'session' | 'book';

function matchesBingoFilter(cell: BingoCell, filter: BingoFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'eligible') return Boolean(cell.eligible && !cell.marked);
  return (cell.category ?? 'session') === filter;
}

function formatStepsLabel(steps: number): string {
  return `${steps} ${steps === 1 ? 'casa' : 'casas'}`;
}

function formatCoinsLabel(coins: number): string {
  return `${coins} ${coins === 1 ? 'moeda' : 'moedas'}`;
}

export const BingoView: React.FC<BingoViewProps> = ({
  bingo,
  books,
  onMarkCell,
  onNewRound,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [filter, setFilter] = useState<BingoFilter>('all');
  const [pendingCell, setPendingCell] = useState<BingoCell | null>(null);
  const [lockedInfoCell, setLockedInfoCell] = useState<BingoCell | null>(null);
  const [markedInfoCell, setMarkedInfoCell] = useState<BingoCell | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<string>('');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmNewRound, setConfirmNewRound] = useState(false);
  const [ruleHintExpanded, setRuleHintExpanded] = useState(false);

  const markedCount = bingo.cells.filter((c) => c.marked).length;
  const eligibleCells = useMemo(
    () => bingo.cells.filter((c) => c.eligible && !c.marked),
    [bingo.cells]
  );

  const matchingCount = useMemo(
    () => bingo.cells.filter((cell) => matchesBingoFilter(cell, filter)).length,
    [bingo.cells, filter]
  );

  // Allow dismissing any open Bingo detail dialog with Escape
  useEffect(() => {
    if (!pendingCell && !lockedInfoCell && !markedInfoCell && !confirmNewRound) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPendingCell(null);
        setLockedInfoCell(null);
        setMarkedInfoCell(null);
        setConfirmNewRound(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingCell, lockedInfoCell, markedInfoCell, confirmNewRound]);

  const handleCellClick = (cell: BingoCell) => {
    if (cell.marked) {
      setMarkedInfoCell(cell);
      return;
    }
    if (!cell.eligible) {
      setLockedInfoCell(cell);
      return;
    }
    setPendingCell(cell);
    setSelectedBookId(
      cell.bookId || books.find((b) => b.status === 'reading')?.id || ''
    );
  };

  const handleConfirmMark = () => {
    if (!pendingCell) return;
    const res = onMarkCell(pendingCell.id, selectedBookId || undefined);
    setPendingCell(null);
    setSelectedBookId('');
    const coinsEarned =
      res.newLinesCount * COIN_REWARDS_CONFIG.bingoLineCoins +
      (res.completedFullCard ? COIN_REWARDS_CONFIG.bingoFullCardCoins : 0);
    if (coinsEarned > 0 || res.stepsEarned > 0) {
      const details: string[] = [];
      if (coinsEarned > 0) {
        details.push(`+${formatCoinsLabel(coinsEarned)} no cofre`);
      }
      if (res.stepsEarned > 0) {
        details.push(`+${formatStepsLabel(res.stepsEarned)} no tabuleiro`);
      }
      if (res.newLinesCount > 0) {
        details.push(`${res.newLinesCount} linha(s) completa(s)!`);
      }
      if (res.completedFullCard) {
        details.push('Cartela 4×4 completa!');
      }
      setBannerMsg(details.join(' · '));
    } else {
      setBannerMsg(
        `Casa carimbada! Feche uma linha (+${formatCoinsLabel(
          COIN_REWARDS_CONFIG.bingoLineCoins
        )}) ou a cartela cheia (+${formatCoinsLabel(
          COIN_REWARDS_CONFIG.bingoFullCardCoins
        )}).`
      );
    }
  };

  const getCellNumber = (cellId: string): string => {
    const idx = bingo.cells.findIndex((c) => c.id === cellId);
    return String((idx >= 0 ? idx : 0) + 1).padStart(2, '0');
  };

  const markedInfoBook = markedInfoCell?.bookId
    ? books.find((b) => b.id === markedInfoCell.bookId)
    : undefined;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6 overflow-x-clip">
      <div className="collectible-card rounded-2xl p-3.5 min-[360px]:p-4 sm:p-8 parchment-surface space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b-2 border-[#231915]/15 dark:border-[#8FA396]/25">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-bold text-[#d63628] leading-snug dark:text-[#FF8A7A]">
              Cartela #{bingo.roundNumber} · Linha: +{formatCoinsLabel(COIN_REWARDS_CONFIG.bingoLineCoins)} · Cartela cheia: +{formatCoinsLabel(COIN_REWARDS_CONFIG.bingoFullCardCoins)}
            </p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#231915] mt-1 dark:text-[#F5EFE1]">
              Bingo Literário 4×4
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:gap-4 text-xs sm:text-sm font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
            <span>
              Carimbadas: <strong className="text-[#231915] dark:text-[#F5EFE1]">{markedCount}/16</strong>
            </span>
            <span>
              Prontas: <strong className="text-[#d63628] dark:text-[#FF8A7A]">{eligibleCells.length}</strong>
            </span>
            <span>
              Linhas: <strong className="text-[#231915] dark:text-[#F5EFE1]">{bingo.completedLineIds.length}/10</strong>
            </span>
            {(bingo.fullCardRewardClaimed || markedCount === 0) && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  if (
                    !bingo.fullCardRewardClaimed &&
                    markedCount === 0 &&
                    eligibleCells.length > 0
                  ) {
                    setConfirmNewRound(true);
                    return;
                  }
                  const res = onNewRound();
                  if (res && res.error) {
                    setErrorMsg(res.error);
                  }
                }}
                className="board-button bg-[#1f56d6] text-[#fdf9ef] px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Nova Cartela</span>
              </button>
            )}
          </div>
        </div>

        {/* Eligible Stamp Callout */}
        {eligibleCells.length > 0 && (
          <div className="p-3 sm:p-3.5 rounded-xl border-2 border-[#231915] bg-[#fff4cc] shadow-[0_3px_0_#231915] text-[#231915] text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-2 dark:border-[#64766B] dark:bg-[#312814] dark:shadow-[0_3px_0_#080B09] dark:text-[#F5EFE1]">
            <div className="flex items-center gap-2">
              <Stamp className="w-4 h-4 text-[#d63628] shrink-0 dark:text-[#FF8A7A]" />
              <span>
                {eligibleCells.length === 1
                  ? `1 conquista pronta na cartela! Toque na casa destacada para carimbar e somar moedas em linhas (+${formatCoinsLabel(
                      COIN_REWARDS_CONFIG.bingoLineCoins
                    )}) e cartela cheia (+${formatCoinsLabel(
                      COIN_REWARDS_CONFIG.bingoFullCardCoins
                    )}).`
                  : `${eligibleCells.length} conquistas prontas na cartela! Toque nas casas destacadas para carimbar e fechar linhas (+${formatCoinsLabel(
                      COIN_REWARDS_CONFIG.bingoLineCoins
                    )}) ou a cartela cheia (+${formatCoinsLabel(
                      COIN_REWARDS_CONFIG.bingoFullCardCoins
                    )}).`}
              </span>
            </div>
          </div>
        )}

        {/* Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
          <div
            role="group"
            aria-label="Filtrar destaques da cartela"
            className="flex flex-wrap items-center gap-1 p-1 rounded-xl border-2 border-[#231915] bg-[#ebdcb9] w-full sm:w-auto dark:border-[#64766B] dark:bg-[#2B3630]"
          >
            {(
              [
                ['all', 'Todas'],
                ['eligible', `Prontas (${eligibleCells.length})`],
                ['session', 'Sessão'],
                ['book', 'Livro'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={filter === val}
                onClick={() => setFilter(val)}
                className={`px-2.5 sm:px-3 py-1.5 min-h-[38px] sm:min-h-[36px] rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d63628] ${
                  filter === val
                    ? 'bg-[#231915] text-[#fdf9ef]'
                    : 'text-[#554238] hover:text-[#231915] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="text-[11px] sm:text-xs text-[#554238] leading-snug dark:text-[#C9C0AE]">
            <span className="sm:hidden">
              Toque em qualquer casa para ver como desbloquear ou carimbar.
            </span>
            <span className="hidden sm:inline">
              Suas sessões na Roleta ou Leitura Livre e o progresso na Biblioteca liberam carimbos automaticamente.
            </span>
          </p>
        </div>

        {/* Compact Mobile Category Legend (keeps 4x4 strips clean on 320px-430px) */}
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-[#554238] sm:hidden dark:text-[#C9C0AE]"
          aria-label="Legenda de categorias das casas"
        >
          {(['session', 'book'] as const).map((cat) => (
            <span key={cat} className="inline-flex items-center gap-1">
              <span
                className="w-2.5 h-2.5 rounded-sm border border-[#231915] shrink-0 dark:border-[#64766B]"
                style={{ backgroundColor: CATEGORY_HEADER_BG[cat] }}
                aria-hidden="true"
              />
              <span>{CATEGORY_SHORT_LABELS[cat]}</span>
            </span>
          ))}
        </div>

        {filter !== 'all' && matchingCount === 0 && (
          <div className="px-3 py-2 rounded-xl border border-dashed border-[#231915]/35 bg-[#fdf9ef]/70 text-xs text-[#554238] dark:border-[#8FA396]/35 dark:bg-[#1B221E]/70 dark:text-[#C9C0AE]">
            Nenhuma casa corresponde a este filtro no momento. A cartela 4×4 completa continua disponível abaixo.
          </div>
        )}

        {errorMsg && (
          <div
            className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#d63628] text-[#fdf9ef] text-sm font-bold flex items-center justify-between gap-3 dark:border-[#64766B]"
            role="alert"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-xs underline cursor-pointer shrink-0"
            >
              Fechar
            </button>
          </div>
        )}

        {bannerMsg && (
          <div
            className={`p-3.5 rounded-xl border-2 border-[#231915] bg-[#187a4e] text-[#fdf9ef] shadow-[0_3px_0_#231915] text-sm font-bold flex items-center justify-between gap-3 dark:border-[#64766B] dark:shadow-[0_3px_0_#080B09] ${
              prefersReducedMotion ? '' : 'animate-celebration-pop'
            }`}
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0 text-[#f8d35c]" />
              <span>{bannerMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="text-xs underline cursor-pointer shrink-0"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Strict 4x4 Collectible Bingo Matrix (always 4 columns x 4 rows across 320px-desktop) */}
        <div
          data-testid="bingo-grid-4x4"
          aria-label="Cartela do Bingo Literário 4 por 4"
          className="grid grid-cols-4 gap-1 min-[360px]:gap-1.5 sm:gap-3 md:gap-4 w-full min-w-0"
        >
          {bingo.cells.map((cell, globalIdx) => {
            const linkedBook = cell.bookId
              ? books.find((b) => b.id === cell.bookId)
              : undefined;
            const category: BingoCellCategory = cell.category ?? 'session';
            const isEligible = Boolean(cell.eligible && !cell.marked);
            const isAutoLocked = Boolean(!isEligible && !cell.marked);
            const isHighlighted = matchesBingoFilter(cell, filter);
            const headerBg = CATEGORY_HEADER_BG[category];
            const cellNumber = String(globalIdx + 1).padStart(2, '0');
            const statusTextForA11y = cell.marked
              ? linkedBook
                ? `Conquista carimbada com ${linkedBook.title}. Toque para ver detalhes.`
                : 'Conquista carimbada. Toque para ver detalhes.'
              : isEligible
              ? 'Pronta para carimbar. Toque para confirmar.'
              : 'Desbloqueia automaticamente ao ler. Toque para ver o requisito.';

            return (
              <button
                key={cell.id}
                type="button"
                data-testid={`bingo-cell-${globalIdx + 1}`}
                data-bingo-state={
                  cell.marked ? 'marked' : isEligible ? 'eligible' : 'locked'
                }
                title={cell.prompt}
                aria-label={`Casa ${cellNumber}: ${cell.prompt} — ${CATEGORY_LABELS[category]} — ${statusTextForA11y}`}
                onClick={() => handleCellClick(cell)}
                className={`relative min-w-0 w-full min-h-[104px] min-[375px]:min-h-[112px] min-[420px]:min-h-[118px] sm:min-h-[172px] rounded-xl sm:rounded-2xl border-2 text-left flex flex-col justify-between overflow-hidden transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] ${
                  cell.marked
                    ? 'border-[#231915] bg-[#ebdcb9] shadow-inner hover:bg-[#e5d2a7] dark:border-[#64766B] dark:bg-[#2B3630]'
                    : isEligible
                    ? `border-[#d63628] bg-[#fff4cc] shadow-[0_3px_0_#d63628] sm:shadow-[0_5px_0_#d63628] ring-1 sm:ring-2 ring-[#e5a00d] hover:-translate-y-0.5 ${
                        prefersReducedMotion ? '' : 'animate-eligible-halo'
                      }`
                    : 'border-[#231915]/65 bg-[#f7eed8]/90 hover:bg-[#fdf9ef] dark:border-[#8FA396]/50 dark:hover:bg-[#2B3630]'
                } ${isHighlighted ? '' : 'opacity-40 hover:opacity-80'}`}
              >
                {/* Colored Category Strip */}
                <div
                  className="w-full px-1.5 py-1 sm:px-2.5 sm:py-1.5 border-b-2 border-[#231915] flex items-center justify-between gap-1 text-[#fdf9ef] dark:border-[#64766B]"
                  style={{
                    backgroundColor: cell.marked ? '#554238' : headerBg,
                  }}
                >
                  <span className="flex items-center gap-1 text-[10px] font-bold min-w-0">
                    <BingoCategoryEmblem
                      category={category}
                      className="w-3 h-3 shrink-0"
                    />
                    <span className="hidden sm:inline truncate">
                      {CATEGORY_LABELS[category]}
                    </span>
                  </span>
                  <span className="font-mono text-[9.5px] min-[375px]:text-[10px] font-bold tabular-nums opacity-95 shrink-0">
                    {cellNumber}
                  </span>
                </div>

                {/* Card Body */}
                <div className="px-1.5 py-1.5 min-[390px]:p-2 sm:p-3 flex-1 flex flex-col justify-between gap-1.5 sm:gap-2 w-full min-w-0">
                  <div className="flex items-start justify-between gap-1 sm:gap-2 min-w-0">
                    <p
                      className={`font-display text-[10px] min-[360px]:text-[10.5px] min-[390px]:text-[11px] min-[420px]:text-xs sm:text-sm font-bold leading-[1.2] sm:leading-snug break-words [overflow-wrap:anywhere] line-clamp-3 sm:line-clamp-none ${
                        cell.marked
                          ? 'text-[#554238] line-through dark:text-[#C9C0AE]'
                          : 'text-[#231915] dark:text-[#F5EFE1]'
                      }`}
                    >
                      {cell.prompt}
                    </p>

                    {/* Desktop-sized status seal beside prompt */}
                    <span className="hidden sm:flex shrink-0">
                      {cell.marked ? (
                        <span
                          className={`w-8 h-8 rounded-full border-2 border-[#231915] bg-[#d63628] text-[#fdf9ef] flex items-center justify-center shadow-[0_2px_0_#231915] outline outline-1 outline-[#fdf9ef]/60 -outline-offset-4 dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09] ${
                            prefersReducedMotion ? '' : 'animate-stamp-in'
                          }`}
                          title="Conquista carimbada"
                        >
                          <Check className="w-4 h-4" strokeWidth={3} />
                        </span>
                      ) : isEligible ? (
                        <span
                          className="w-8 h-8 rounded-full border-2 border-[#231915] bg-[#f8d35c] text-[#d63628] flex items-center justify-center shadow-[0_2px_0_#231915] dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]"
                          title="Pronta para carimbar"
                        >
                          <Stamp className="w-4 h-4" />
                        </span>
                      ) : isAutoLocked ? (
                        <span
                          className="w-6 h-6 rounded-full border border-[#231915]/40 bg-[#ebdcb9] text-[#554238] flex items-center justify-center dark:border-[#8FA396]/50 dark:bg-[#2B3630] dark:text-[#C9C0AE]"
                          title="Requisito automático pendente"
                        >
                          <Lock className="w-3 h-3" />
                        </span>
                      ) : (
                        <span className="w-5 h-5 rounded-full border-2 border-dashed border-[#231915]/35 dark:border-[#8FA396]/35" />
                      )}
                    </span>
                  </div>

                  {/* Mobile Compact Status Footer (< 640px) */}
                  <div className="flex sm:hidden items-center justify-between gap-1 pt-1 border-t border-[#231915]/10 min-w-0 dark:border-[#8FA396]/25">
                    <span
                      className={`text-[9px] min-[375px]:text-[9.5px] font-bold truncate ${
                        isEligible
                          ? 'text-[#d63628] dark:text-[#FF8A7A]'
                          : cell.marked
                          ? 'text-[#187a4e] dark:text-[#62D39A]'
                          : 'text-[#554238] dark:text-[#C9C0AE]'
                      }`}
                    >
                      {cell.marked
                        ? 'Feito'
                        : isEligible
                        ? 'Pronta!'
                        : 'Auto'}
                    </span>

                    {cell.marked ? (
                      <span
                        className={`w-4 h-4 min-[390px]:w-5 min-[390px]:h-5 rounded-full border border-[#231915] bg-[#d63628] text-[#fdf9ef] flex items-center justify-center shrink-0 dark:border-[#64766B] ${
                          prefersReducedMotion ? '' : 'animate-stamp-in'
                        }`}
                        aria-hidden="true"
                      >
                        <Check className="w-2.5 h-2.5 min-[390px]:w-3 min-[390px]:h-3" strokeWidth={3} />
                      </span>
                    ) : isEligible ? (
                      <span
                        className="w-4 h-4 min-[390px]:w-5 min-[390px]:h-5 rounded-full border border-[#231915] bg-[#f8d35c] text-[#d63628] flex items-center justify-center shrink-0 dark:border-[#231B15]"
                        aria-hidden="true"
                      >
                        <Stamp className="w-2.5 h-2.5 min-[390px]:w-3 min-[390px]:h-3" />
                      </span>
                    ) : (
                      <span
                        className="w-4 h-4 rounded-full border border-[#231915]/40 bg-[#ebdcb9] text-[#554238] flex items-center justify-center shrink-0 dark:border-[#8FA396]/50 dark:bg-[#2B3630] dark:text-[#C9C0AE]"
                        aria-hidden="true"
                      >
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>

                  {/* Desktop Full Status Footer (>= 640px) */}
                  <p
                    className={`hidden sm:block text-[11px] font-bold truncate ${
                      isEligible
                        ? 'text-[#d63628] dark:text-[#FF8A7A]'
                        : cell.marked
                        ? 'text-[#187a4e] dark:text-[#62D39A]'
                        : 'text-[#554238] dark:text-[#C9C0AE]'
                    }`}
                  >
                    {cell.marked
                      ? linkedBook
                        ? `Carimbada · ${linkedBook.title}`
                        : GAME_CONFIG.bingoRewards.cellSteps > 0
                        ? `Conquista carimbada (+${GAME_CONFIG.bingoRewards.cellSteps})`
                        : 'Conquista carimbada'
                      : isEligible
                      ? 'Pronta! Toque para carimbar'
                      : isAutoLocked
                      ? 'Libera automaticamente ao ler'
                      : 'Libera automaticamente ao ler'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Collapsible Footer Rule Hint */}
        <div className="pt-1">
          <div
            data-testid="bingo-rule-hint"
            className="rounded-xl border border-[#231915]/20 bg-[#F2EBD9]/65 overflow-hidden dark:border-[#8FA396]/25 dark:bg-[#212A25]/65"
          >
            <button
              type="button"
              data-testid="bingo-rule-hint-toggle"
              aria-expanded={ruleHintExpanded}
              aria-controls="bingo-rule-hint-content"
              onClick={() => setRuleHintExpanded((prev) => !prev)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-bold text-[#231915] hover:bg-[#F2EBD9] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Grid2x2
                  className="w-4 h-4 text-[#1f56d6] shrink-0 dark:text-[#82B7FF]"
                  aria-hidden="true"
                />
                <span className="truncate">
                  Como funcionam os carimbos e recompensas
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#145338] shrink-0 whitespace-nowrap dark:text-[#62D39A]">
                <span>{ruleHintExpanded ? 'Ocultar' : 'Ver regras'}</span>
                {ruleHintExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </span>
            </button>
            {ruleHintExpanded && (
              <div
                id="bingo-rule-hint-content"
                className="px-3 pb-2.5 pt-1.5 border-t border-[#231915]/10 text-xs text-[#554238] leading-relaxed dark:border-[#8FA396]/25 dark:text-[#C9C0AE]"
              >
                Carimbar casas marca seu progresso na cartela. Feche linhas horizontais, verticais ou diagonais para ganhar +{formatCoinsLabel(COIN_REWARDS_CONFIG.bingoLineCoins)} por alinhamento e conclua as 16 casas para ganhar +{formatCoinsLabel(COIN_REWARDS_CONFIG.bingoFullCardCoins)} no cofre e liberar uma nova cartela.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Marked cell full-detail inspection dialog */}
      {markedInfoCell && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bingo-marked-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMarkedInfoCell(null);
          }}
        >
          <div className="collectible-card rounded-2xl max-w-md w-full overflow-hidden parchment-surface">
            <div className="px-5 py-3 border-b-2 border-[#231915] bg-[#554238] flex items-center justify-between text-[#fdf9ef] text-xs font-bold dark:border-[#64766B]">
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-[#f8d35c]" strokeWidth={3} />
                <span>
                  Casa {getCellNumber(markedInfoCell.id)} ·{' '}
                  {CATEGORY_LABELS[markedInfoCell.category ?? 'manual']}
                </span>
              </span>
              <span className="font-mono">
                {GAME_CONFIG.bingoRewards.cellSteps > 0
                  ? `+${formatStepsLabel(GAME_CONFIG.bingoRewards.cellSteps)}`
                  : 'Carimbada'}
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <h2
                id="bingo-marked-dialog-title"
                className="font-display text-xl sm:text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]"
              >
                {markedInfoCell.prompt}
              </h2>

              <div className="p-3 rounded-xl border border-[#187a4e] bg-[#187a4e]/10 text-xs font-semibold text-[#187a4e] space-y-1 dark:border-[#62D39A] dark:text-[#62D39A]">
                <p>
                  {GAME_CONFIG.bingoRewards.cellSteps > 0
                    ? `Conquista carimbada nesta cartela (+${formatStepsLabel(
                        GAME_CONFIG.bingoRewards.cellSteps
                      )} já contabilizadas).`
                    : `Conquista carimbada nesta cartela. Ajuda a fechar linhas (+${formatCoinsLabel(
                        COIN_REWARDS_CONFIG.bingoLineCoins
                      )}) e a cartela cheia (+${formatCoinsLabel(
                        COIN_REWARDS_CONFIG.bingoFullCardCoins
                      )}).`}
                </p>
                {markedInfoBook && (
                  <p className="text-[#231915] dark:text-[#F5EFE1]">
                    Livro vinculado: <strong>{markedInfoBook.title}</strong>
                  </p>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setMarkedInfoCell(null)}
                  className="board-button bg-[#231915] text-[#fdf9ef] px-5 py-2 min-h-[44px] rounded-lg text-sm font-bold cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Auto-verified locked challenge helper dialog */}
      {lockedInfoCell && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bingo-locked-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLockedInfoCell(null);
          }}
        >
          <div className="collectible-card rounded-2xl max-w-md w-full overflow-hidden parchment-surface">
            <div
              className="px-5 py-3 border-b-2 border-[#231915] flex items-center justify-between text-[#fdf9ef] text-xs font-bold dark:border-[#64766B]"
              style={{
                backgroundColor:
                  CATEGORY_HEADER_BG[lockedInfoCell.category ?? 'session'],
              }}
            >
              <span className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>
                  Casa {getCellNumber(lockedInfoCell.id)} ·{' '}
                  {CATEGORY_LABELS[lockedInfoCell.category ?? 'session']}
                </span>
              </span>
              <span className="font-mono">
                {GAME_CONFIG.bingoRewards.cellSteps > 0
                  ? `+${GAME_CONFIG.bingoRewards.cellSteps} casas`
                  : 'Conta p/ linha'}
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <h2
                id="bingo-locked-dialog-title"
                className="font-display text-xl sm:text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]"
              >
                {lockedInfoCell.prompt}
              </h2>
              <div className="p-3 rounded-xl border border-[#231915]/25 bg-[#f7eed8] text-xs font-semibold text-[#231915] leading-relaxed dark:border-[#8FA396]/35 dark:text-[#F5EFE1]">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-[#554238] mb-1 dark:text-[#C9C0AE]">
                  Como desbloquear
                </span>
                {getAutoRuleUnlockHint(lockedInfoCell.autoRule)}
              </div>
              <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                Esta casa é verificada automaticamente pelo jogo. Assim que o critério for atendido na Roleta, na Leitura Livre ou na Biblioteca, ela ficará destacada como <strong>Pronta para carimbar</strong>.
              </p>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setLockedInfoCell(null)}
                  className="board-button bg-[#231915] text-[#fdf9ef] px-5 py-2 min-h-[44px] rounded-lg text-sm font-bold cursor-pointer"
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Stamp / Mark Bingo Cell Modal */}
      {pendingCell && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bingo-confirm-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingCell(null);
          }}
        >
          <div className="collectible-card rounded-2xl max-w-md w-full overflow-hidden parchment-surface">
            <div
              className="px-5 py-3 border-b-2 border-[#231915] flex items-center justify-between text-[#fdf9ef] text-xs font-bold dark:border-[#64766B]"
              style={{
                backgroundColor:
                  CATEGORY_HEADER_BG[pendingCell.category ?? 'manual'],
              }}
            >
              <span className="flex items-center gap-1.5">
                <BingoCategoryEmblem
                  category={pendingCell.category ?? 'manual'}
                  className="w-4 h-4"
                />
                <span>
                  Casa {getCellNumber(pendingCell.id)} ·{' '}
                  {pendingCell.eligible
                    ? 'Conquista Verificada!'
                    : CATEGORY_LABELS[pendingCell.category ?? 'manual']}
                </span>
              </span>
              <span className="font-mono">
                {GAME_CONFIG.bingoRewards.cellSteps > 0
                  ? `+${GAME_CONFIG.bingoRewards.cellSteps} casas`
                  : 'Selo da cartela'}
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <h2
                id="bingo-confirm-dialog-title"
                className="font-display text-xl sm:text-2xl font-bold text-[#231915] dark:text-[#F5EFE1]"
              >
                {pendingCell.prompt}
              </h2>

              {pendingCell.eligibleReason && (
                <div className="p-3 rounded-xl border border-[#187a4e] bg-[#187a4e]/10 text-xs font-semibold text-[#187a4e] dark:border-[#62D39A] dark:text-[#62D39A]">
                  Requisito cumprido: {pendingCell.eligibleReason}
                </div>
              )}

              {GAME_CONFIG.bingoRewards.cellSteps === 0 && (
                <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                  Carimbar esta casa marca seu selo na cartela e aproxima você de fechar uma linha (+{formatCoinsLabel(COIN_REWARDS_CONFIG.bingoLineCoins)}) ou a cartela cheia (+{formatCoinsLabel(COIN_REWARDS_CONFIG.bingoFullCardCoins)}).
                </p>
              )}

              {books.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-[#231915] mb-1.5 dark:text-[#F5EFE1]">
                    Com qual livro você cumpriu este desafio? (opcional)
                  </label>
                  <select
                    value={selectedBookId}
                    onChange={(e) => setSelectedBookId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                  >
                    <option value="">Nenhum livro específico</option>
                    {books.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingCell(null)}
                  className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2 min-h-[44px] rounded-lg text-sm font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMark}
                  className="board-button bg-[#d63628] text-[#fdf9ef] px-5 py-2 min-h-[44px] rounded-lg text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Stamp className="w-4 h-4" />
                  <span>Carimbar Casa</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Nova Cartela when eligible unstamped cells exist */}
      {confirmNewRound && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bingo-newround-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmNewRound(false);
          }}
        >
          <div className="collectible-card rounded-2xl max-w-md w-full p-5 sm:p-6 parchment-surface space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#d63628] dark:text-[#FF8A7A]">
              <Stamp className="w-4 h-4" />
              <span>Conquistas Prontas na Cartela Atual</span>
            </div>
            <h2
              id="bingo-newround-dialog-title"
              className="font-display text-xl font-bold text-[#231915] dark:text-[#F5EFE1]"
            >
              Sortear nova cartela mesmo sem carimbar?
            </h2>
            <p className="text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
              Esta cartela já possui{' '}
              <strong>
                {eligibleCells.length}{' '}
                {eligibleCells.length === 1
                  ? 'conquista pronta'
                  : 'conquistas prontas'}
              </strong>{' '}
              para carimbar
              {GAME_CONFIG.bingoRewards.cellSteps > 0
                ? ` (+${eligibleCells.length * GAME_CONFIG.bingoRewards.cellSteps} casas)`
                : ''}
              . Se você descartá-la agora, essas conquistas não serão reativadas pelas mesmas sessões ou livros já registrados.
            </p>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmNewRound(false)}
                className="board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2 min-h-[44px] rounded-lg text-sm font-bold cursor-pointer"
              >
                Voltar e Carimbar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmNewRound(false);
                  const res = onNewRound();
                  if (res && res.error) {
                    setErrorMsg(res.error);
                  }
                }}
                className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2 min-h-[44px] rounded-lg text-sm font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                Descartar e Sortear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
