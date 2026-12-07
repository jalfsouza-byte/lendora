import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Compass,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { EPIC_DECK_COVER_PATH, GAME_CONFIG } from '@/src/config/gameConfig';
import {
  evaluateEpicEligibility,
  getEpicWorkflowLabel,
} from '@/src/engine/gameEngine';
import type {
  ActiveMission,
  Book,
  BookFormat,
  BookStatus,
  EpicMission,
  EpicMode,
  EpicValidationInput,
} from '@/src/types/game';
import { BookCategoryField } from '@/src/components/library/BookCategoryField';
import { canonicalizeBookCategory } from '@/src/components/library/bookVisuals';
import { soundFX } from '@/src/utils/sound';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';

interface EpicsViewProps {
  books: Book[];
  epicMissions: EpicMission[];
  missionHistory?: ActiveMission[];
  onDrawEpic: (
    mode: EpicMode,
    bookId?: string
  ) => { error?: string; epic: EpicMission | null };
  onAcceptEpic: (epicId: string) => { error?: string };
  onLinkBook: (epicId: string, bookId: string) => { error?: string };
  onCompleteEpic: (
    epicId: string,
    bookId?: string,
    validation?: EpicValidationInput
  ) => { error?: string };
  onDiscardEpic: (epicId: string) => void;
  onAddBookForEpic: (input: {
    title: string;
    author: string;
    genre: string;
    totalPages: number;
    status: BookStatus;
    personalReward: string;
    epicMissionId: string;
    format?: BookFormat;
  }) => void;
}

export const EpicsView: React.FC<EpicsViewProps> = ({
  books,
  epicMissions,
  missionHistory = [],
  onDrawEpic,
  onAcceptEpic,
  onLinkBook,
  onCompleteEpic,
  onDiscardEpic,
  onAddBookForEpic,
}) => {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [selectedCurrentBookId, setSelectedCurrentBookId] = useState<string>('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [coverImgError, setCoverImgError] = useState(false);
  const [newlyDrawnId, setNewlyDrawnId] = useState<string | null>(null);

  // Per-epic reader confirmation + brief justification form state
  const [confirmations, setConfirmations] = useState<Record<string, boolean>>({});
  const [justifications, setJustifications] = useState<Record<string, string>>({});

  // Quick-add book modal for Modo A
  const [creatingForEpicId, setCreatingForEpicId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [newGenre, setNewGenre] = useState('Fantasia');
  const [newPages, setNewPages] = useState('240');

  const activeLinkedBookIds = useMemo(
    () =>
      new Set(
        epicMissions
          .filter((e) => e.status === 'active' && e.bookId)
          .map((e) => e.bookId as string)
      ),
    [epicMissions]
  );

  const eligibleReadingBooks = useMemo(
    () =>
      books.filter(
        (b) =>
          b.status === 'reading' &&
          !b.completionRewardClaimed &&
          !b.epicRewardClaimed &&
          !activeLinkedBookIds.has(b.id)
      ),
    [books, activeLinkedBookIds]
  );

  const eligibleAnyBooks = useMemo(
    () =>
      books.filter(
        (b) =>
          b.status !== 'completed' &&
          !b.completionRewardClaimed &&
          !b.epicRewardClaimed &&
          !activeLinkedBookIds.has(b.id)
      ),
    [books, activeLinkedBookIds]
  );

  const activeEpics = useMemo(
    () => epicMissions.filter((e) => e.status === 'active'),
    [epicMissions]
  );

  const completedEpics = useMemo(
    () => epicMissions.filter((e) => e.status === 'completed'),
    [epicMissions]
  );

  const handleDrawModeA = () => {
    setFeedbackMsg(null);
    const res = onDrawEpic('next_book');
    if (res.error) {
      setFeedbackMsg(res.error);
    } else {
      setNewlyDrawnId(res.epic?.id ?? null);
      soundFX.playCardDraw();
    }
  };

  const handleDrawModeB = () => {
    setFeedbackMsg(null);
    const targetId = selectedCurrentBookId || eligibleReadingBooks[0]?.id;
    const res = onDrawEpic('current_book', targetId);
    if (res.error) {
      setFeedbackMsg(res.error);
    } else {
      setNewlyDrawnId(res.epic?.id ?? null);
      soundFX.playCardDraw();
    }
  };

  const handleAccept = (epicId: string) => {
    setFeedbackMsg(null);
    const res = onAcceptEpic(epicId);
    if (res.error) {
      setFeedbackMsg(res.error);
    } else {
      soundFX.playChime();
    }
  };

  const handleComplete = (epicId: string, bookId?: string) => {
    setFeedbackMsg(null);
    const res = onCompleteEpic(epicId, bookId, {
      confirmed: Boolean(confirmations[epicId]),
      justification: justifications[epicId] ?? '',
    });
    if (res.error) {
      setFeedbackMsg(res.error);
    }
  };

  const handleCreateBookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatingForEpicId || !newTitle.trim()) return;
    onAddBookForEpic({
      title: newTitle.trim(),
      author: newAuthor.trim() || 'Autor desconhecido',
      genre: canonicalizeBookCategory(newGenre),
      totalPages: parseInt(newPages, 10) || 240,
      status: 'reading',
      personalReward: '',
      epicMissionId: creatingForEpicId,
    });
    setCreatingForEpicId(null);
    setNewTitle('');
    setNewAuthor('');
    setNewPages('240');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      {/* Header & Deck Showcase */}
      <div className="collectible-card rounded-2xl p-5 sm:p-8 parchment-surface">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Illustrated Tarot Deck Artwork */}
          <div className="lg:col-span-4 flex justify-center">
            <div className="relative w-48 sm:w-60 aspect-[3/4] rounded-2xl border-[3px] border-[#231915] overflow-hidden shadow-[6px_6px_0_#231915] bg-[#3b2016] dark:border-[#64766B]">
              {!coverImgError ? (
                <img
                  src={EPIC_DECK_COVER_PATH}
                  alt="Baralho de Missões Épicas"
                  referrerPolicy="no-referrer"
                  onError={() => setCoverImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#fdf9ef]">
                  <Sparkles className="w-10 h-10 text-[#f8d35c] mb-2" />
                  <p className="font-display font-bold text-lg">
                    Baralho de Missões Épicas
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Two Epic Modes */}
          <div className="lg:col-span-8 space-y-6">
            <div>
              <p className="text-xs font-bold text-[#d63628] dark:text-[#FF8A7A]">
                Desafios Especiais · +{GAME_CONFIG.bookRewards.epicBonusSteps} casas após cumprir o desafio
              </p>
              <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#231915] mt-1 dark:text-[#F5EFE1]">
                Baralho de Missões Épicas
              </h1>
              <p className="text-sm text-[#554238] mt-2 max-w-2xl dark:text-[#C9C0AE]">
                Cada carta sorteada passa por aceite, vínculo com um livro, progresso real da leitura e validação final do critério. Cada livro recebe no máximo uma recompensa épica (+2 casas).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Modo A */}
              <div className="collectible-card rounded-2xl overflow-hidden flex flex-col justify-between">
                <div className="px-4 py-2 bg-[#1f56d6] text-[#fdf9ef] border-b-2 border-[#231915] flex items-center gap-2 text-xs font-bold dark:border-[#64766B]">
                  <Compass className="w-4 h-4" />
                  <span>Modo A · Próxima Leitura</span>
                </div>
                <div className="p-4 sm:p-5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <h2 className="font-display text-xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                      Descobrir Novo Livro
                    </h2>
                    <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                      Sorteie uma carta temática para guiar a escolha do próximo livro e valide após finalizá-lo na Biblioteca.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDrawModeA}
                    className="board-button bg-[#1f56d6] text-[#fdf9ef] py-2.5 px-4 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
                  >
                    Sortear Carta (Modo A)
                  </button>
                </div>
              </div>

              {/* Modo B */}
              <div className="collectible-card rounded-2xl overflow-hidden flex flex-col justify-between">
                <div className="px-4 py-2 bg-[#d63628] text-[#fdf9ef] border-b-2 border-[#231915] flex items-center gap-2 text-xs font-bold dark:border-[#64766B]">
                  <BookOpen className="w-4 h-4" />
                  <span>Modo B · Livro em Andamento</span>
                </div>
                <div className="p-4 sm:p-5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <h2 className="font-display text-xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                      Desafio para Leitura Atual
                    </h2>
                    {eligibleReadingBooks.length > 0 ? (
                      <select
                        value={selectedCurrentBookId || eligibleReadingBooks[0]?.id}
                        onChange={(e) => setSelectedCurrentBookId(e.target.value)}
                        aria-label="Selecionar livro em andamento"
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-xs font-semibold text-[#231915] dark:border-[#64766B] dark:bg-[#232C27] dark:text-[#F5EFE1]"
                      >
                        {eligibleReadingBooks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.title} — {b.author}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                        Marque um livro como "Lendo" na Biblioteca (que ainda não tenha recebido recompensa épica).
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleDrawModeB}
                    disabled={eligibleReadingBooks.length === 0}
                    className="board-button bg-[#d63628] text-[#fdf9ef] py-2.5 px-4 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d]"
                  >
                    Sortear Carta (Modo B)
                  </button>
                </div>
              </div>
            </div>

            {feedbackMsg && (
              <p
                className="text-sm font-bold text-[#d63628] flex items-center gap-1.5 dark:text-[#FF8A7A]"
                role="alert"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{feedbackMsg}</span>
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Active Collectible Epic Cards */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#231B15] dark:text-[#F5EFE1]">
          Cartas Épicas em Jogo ({activeEpics.length})
        </h2>

        {activeEpics.length === 0 ? (
          <div className="collectible-card rounded-2xl p-8 parchment-surface text-center text-sm text-[#554238] dark:text-[#C9C0AE]">
            Nenhuma carta épica ativa no momento. Sorteie no Modo A ou Modo B acima para começar!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {activeEpics.map((epic) => {
              const linkedBook = epic.bookId
                ? books.find((b) => b.id === epic.bookId)
                : undefined;
              const isModeA = epic.mode === 'next_book';
              const evalRes = evaluateEpicEligibility(epic, books, missionHistory);
              const wfLabel = getEpicWorkflowLabel(evalRes.workflowState);
              const isOffered = evalRes.workflowState === 'offered';
              const isEligible = evalRes.workflowState === 'eligible';
              const confirmedVal = Boolean(confirmations[epic.id]);
              const noteVal = justifications[epic.id] ?? '';
              const formReady =
                !evalRes.requiresSubjectiveValidation ||
                (confirmedVal && noteVal.trim().length >= 8);

              return (
                <div
                  key={epic.id}
                  className={`collectible-card rounded-2xl overflow-hidden parchment-surface flex flex-col justify-between ${
                    newlyDrawnId === epic.id && !prefersReducedMotion
                      ? 'animate-card-reveal'
                      : ''
                  }`}
                >
                  {/* Thematic Deck Card Header */}
                  <div
                    className="px-4 py-2.5 border-b-2 border-[#231915] flex items-center justify-between gap-2 text-[#fdf9ef] dark:border-[#64766B]"
                    style={{ backgroundColor: isModeA ? '#1f56d6' : '#d63628' }}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-bold truncate">
                      {isModeA ? (
                        <Compass className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">
                        {isModeA ? 'Modo A · Próxima Leitura' : 'Modo B · Em Andamento'}
                      </span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs font-bold text-[#f8d35c] tabular-nums">
                        +{epic.rewardSteps} casas
                      </span>
                      <button
                        type="button"
                        onClick={() => onDiscardEpic(epic.id)}
                        title="Cancelar / descartar carta"
                        aria-label="Cancelar carta épica"
                        className="p-1 rounded hover:bg-black/20 text-[#fdf9ef] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border border-[#231915] text-[10px] font-bold dark:border-[#64766B] ${
                            isEligible
                              ? 'bg-[#187a4e] text-[#fdf9ef]'
                              : isOffered
                              ? 'bg-[#f8d35c] text-[#231915]'
                              : 'bg-[#ebdcb9] text-[#231915] dark:bg-[#2B3630] dark:text-[#F5EFE1]'
                          }`}
                        >
                          {wfLabel}
                        </span>
                        <span className="text-[10px] font-bold text-[#554238] dark:text-[#C9C0AE]">
                          {evalRes.requiresSubjectiveValidation
                            ? 'Confirmação + nota'
                            : 'Critério objetivo'}
                        </span>
                      </div>

                      <h3 className="font-display text-xl font-bold text-[#231915] dark:text-[#F5EFE1]">
                        {epic.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                        {epic.description}
                      </p>
                      <p className="text-xs font-semibold text-[#231915] pt-2 border-t border-[#231915]/15 dark:text-[#F5EFE1] dark:border-[#8FA396]/25">
                        Critério: {epic.challengeRule}
                      </p>
                    </div>

                    <div className="space-y-3 pt-1">
                      {/* Progress bar / status feedback */}
                      <div className="p-3 rounded-xl border border-[#231915] bg-[#fdf9ef] space-y-1.5 dark:border-[#64766B] dark:bg-[#1E2621]">
                        {linkedBook && (
                          <p className="text-xs font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                            Livro: {linkedBook.title}
                          </p>
                        )}
                        <p className="text-[11px] font-semibold text-[#554238] dark:text-[#C9C0AE]">
                          {evalRes.progressLabel}
                        </p>
                        <div className="w-full h-2 rounded-full bg-[#ebdcb9] border border-[#231915]/40 overflow-hidden dark:bg-[#2B3630] dark:border-[#8FA396]/50">
                          <div
                            className={`h-full transition-all duration-200 ${
                              isEligible ? 'bg-[#187a4e]' : 'bg-[#1f56d6]'
                            }`}
                            style={{ width: `${evalRes.progressPercent}%` }}
                          />
                        </div>
                        {evalRes.missingReason && !isOffered && (
                          <p className="text-[11px] text-[#b45309] font-semibold pt-0.5 leading-snug dark:text-[#F7D463]">
                            {evalRes.missingReason}
                          </p>
                        )}
                      </div>

                      {/* Step 1: Offered card -> Accept or Decline */}
                      {isOffered ? (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleAccept(epic.id)}
                            className="board-button bg-[#187a4e] text-[#fdf9ef] py-2.5 px-3 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer"
                          >
                            Aceitar Desafio
                          </button>
                          <button
                            type="button"
                            onClick={() => onDiscardEpic(epic.id)}
                            className="board-button bg-[#ebdcb9] text-[#231915] py-2.5 px-3 min-h-[42px] rounded-xl text-xs font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
                          >
                            Recusar
                          </button>
                        </div>
                      ) : !linkedBook ? (
                        /* Step 2: Accepted without book -> Link book */
                        <div className="space-y-2">
                          <select
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                const res = onLinkBook(epic.id, e.target.value);
                                if (res.error) setFeedbackMsg(res.error);
                              }
                            }}
                            className="w-full min-h-[40px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-xs font-semibold dark:border-[#64766B] dark:bg-[#232C27]"
                          >
                            <option value="">Vincular livro existente...</option>
                            {eligibleAnyBooks.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.title}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => setCreatingForEpicId(epic.id)}
                            className="w-full min-h-[40px] py-2 px-3 rounded-lg border-2 border-[#231915] bg-[#ebdcb9] text-xs font-bold text-[#231915] flex items-center justify-center gap-1.5 hover:bg-[#f8d35c] cursor-pointer dark:border-[#64766B] dark:bg-[#2B3630] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Cadastrar Novo Livro para esta Carta</span>
                          </button>
                        </div>
                      ) : (
                        /* Step 3: Linked -> Show validation form ONLY when eligible */
                        <div className="space-y-2.5">
                          {isEligible && evalRes.requiresSubjectiveValidation && (
                            <div className="p-3 rounded-xl border-2 border-[#187a4e] bg-[#eef8e3] space-y-2 dark:border-[#62D39A]">
                              <label className="flex items-start gap-2 text-xs font-bold text-[#231915] cursor-pointer dark:text-[#F5EFE1]">
                                <input
                                  type="checkbox"
                                  checked={confirmedVal}
                                  onChange={(e) =>
                                    setConfirmations((prev) => ({
                                      ...prev,
                                      [epic.id]: e.target.checked,
                                    }))
                                  }
                                  className="mt-0.5 w-4 h-4 accent-[#187a4e]"
                                />
                                <span>
                                  Confirmo que cumpri o desafio desta carta épica
                                </span>
                              </label>
                              <textarea
                                rows={2}
                                value={noteVal}
                                onChange={(e) =>
                                  setJustifications((prev) => ({
                                    ...prev,
                                    [epic.id]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  epic.justificationPrompt ||
                                  'Escreva uma breve justificativa (mín. 8 caracteres)...'
                                }
                                className="w-full px-2.5 py-2 rounded-lg border border-[#231915]/40 bg-white text-xs text-[#231915] dark:border-[#8FA396]/50 dark:bg-[#232C27] dark:text-[#F5EFE1]"
                              />
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={!isEligible || !formReady}
                            onClick={() => handleComplete(epic.id, linkedBook.id)}
                            className={`w-full board-button py-2.5 px-4 min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#e5a00d] ${
                              isEligible && formReady
                                ? 'bg-[#187a4e] text-[#fdf9ef] cursor-pointer'
                                : 'bg-[#ebdcb9] text-[#554238] opacity-70 cursor-not-allowed dark:bg-[#2B3630] dark:text-[#C9C0AE]'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {isEligible
                                ? `Validar e Concluir (+${epic.rewardSteps} casas)`
                                : 'Critérios ainda em progresso'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Epics */}
      {completedEpics.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold text-[#231B15] dark:text-[#F5EFE1]">
            Missões Épicas Concluídas ({completedEpics.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {completedEpics.map((epic) => {
              const linked = books.find((b) => b.id === epic.bookId);
              return (
                <div
                  key={epic.id}
                  className="collectible-card rounded-xl overflow-hidden bg-[#ebdcb9] dark:bg-[#2B3630]"
                >
                  <div className="px-4 py-1.5 bg-[#187a4e] text-[#fdf9ef] border-b border-[#231915] flex items-center justify-between text-[11px] font-bold dark:border-[#64766B]">
                    <span>Concluída</span>
                    <span className="font-mono">+{epic.rewardSteps} casas</span>
                  </div>
                  <div className="p-4 space-y-1">
                    <h3 className="font-display font-bold text-base text-[#231915] dark:text-[#F5EFE1]">
                      {epic.title}
                    </h3>
                    {linked && (
                      <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                        Livro: {linked.title}
                      </p>
                    )}
                    {epic.validationNote && (
                      <p className="text-[11px] italic text-[#554238] pt-1 border-t border-[#231915]/10 dark:text-[#C9C0AE] dark:border-[#8FA396]/25">
                        "{epic.validationNote}"
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal: Create Book directly for Modo A Epic */}
      {creatingForEpicId && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateBookSubmit}
            className="collectible-card rounded-2xl max-w-md w-full p-6 parchment-surface space-y-4"
          >
            <h3 className="font-display text-xl font-bold text-[#231915] dark:text-[#F5EFE1]">
              Novo Livro para Missão Épica
            </h3>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Título do livro escolhido"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
            />
            <input
              type="text"
              value={newAuthor}
              onChange={(e) => setNewAuthor(e.target.value)}
              placeholder="Autor(a)"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
            />
            <div className="grid grid-cols-2 gap-3">
              <BookCategoryField
                id="epic-book-genre"
                value={newGenre}
                onChange={setNewGenre}
                ariaLabel="Categoria do livro da missão épica"
                selectClassName="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm cursor-pointer dark:border-[#64766B] dark:bg-[#232C27]"
                inputClassName="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                customPlaceholder="Outra categoria..."
              />
              <input
                type="number"
                min={10}
                value={newPages}
                onChange={(e) => setNewPages(e.target.value)}
                placeholder="Páginas"
                className="min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm tabular-nums dark:border-[#64766B] dark:bg-[#232C27]"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCreatingForEpicId(null)}
                className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2 min-h-[42px] rounded-lg text-sm font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2 min-h-[42px] rounded-lg text-sm font-bold cursor-pointer"
              >
                Cadastrar e Vincular
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
