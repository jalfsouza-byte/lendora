import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Edit3,
  Info,
  Lightbulb,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  buildClubBookPrefillFromShelfBook,
  computeClubWeeklyChallenge,
  doesBookMatchCommonBook,
  formatShelfBookPickerLabel,
  sortShelfBooksForClubPicker,
  type ClubCommonBookProgressSummary,
} from '@/src/components/club/clubChallengeHelpers';
import { BookCoverArtwork } from '@/src/components/library/BookCoverArtwork';
import type {
  ClubCommonBook,
  ClubCommonBookInput,
  ClubCommonBookSuggestion,
  ClubCommonBookSuggestionInput,
  ClubMember,
  ClubMemberRankingSummary,
} from '@/src/types/club';
import type { Book } from '@/src/types/game';

interface ClubChallengeBlockProps {
  currentUserUid: string;
  isFounder?: boolean;
  members: ClubMember[];
  rankingsByUid: Record<string, ClubMemberRankingSummary>;
  todayKey: string;
  nowMs: number;
  bonusClaimed?: boolean;
  onClaimBonus?: () => void;
  /** Official active "Livro em Comum" (strictly 1 active per club, founder-governed) */
  commonBook?: ClubCommonBook | null;
  commonBookProgress?: ClubCommonBookProgressSummary | null;
  commonBookSuggestions?: ClubCommonBookSuggestion[];
  commonBookBonusClaimed?: boolean;
  commonBookBusy?: boolean;
  onClaimCommonBookBonus?: () => void;
  onSaveCommonBook?: (
    input: ClubCommonBookInput,
    options?: { preserveCycleId?: string | null; promoteSuggestionDocId?: string | null }
  ) => Promise<boolean>;
  onClearCommonBook?: () => Promise<boolean>;
  onAddCommonBookSuggestion?: (input: ClubCommonBookSuggestionInput) => Promise<boolean>;
  onDeleteCommonBookSuggestion?: (suggestion: ClubCommonBookSuggestion) => Promise<boolean>;
  onAddCommonBookToShelf?: (commonBook: ClubCommonBook) => void;
  onNavigateToRead?: () => void;
  /** Optional navigation shortcut to the user's Estante Virtual to register a new book */
  onNavigateToShelf?: () => void;
  /** Controls whether to render both goals, only Livro em Comum, or only the weekly collective/duo goal */
  displayMode?: 'all' | 'common_book_only' | 'weekly_only';
  /** Optional external trigger to open the Livro em Comum editor or suggestions drawer */
  externalActionRequest?: { type: 'define' | 'suggest'; nonce: number } | null;
  /** Optional local books from the user's Estante Virtual for official Livro em Comum selection and optional suggestion prefill (strictly local, never alters opt-in sharing) */
  ownBooks?: Book[];
  /** Optional initial visibility flags (used for deterministic SSR/testing; defaults to false) */
  defaultEditorOpen?: boolean;
  defaultSuggestionsExpanded?: boolean;
  /** Optional callbacks from weekly_only fallback notice to jump to Livro em Comum actions */
  onRequestDefineCommonBook?: () => void;
  onRequestSuggestCommonBook?: () => void;
}

/**
 * Tactile editorial SVG Treasure Chest ("Baú do Clube") placed at the end of
 * the collective progress bar. Opening the chest awards +2 bonus steps on the
 * trail exclusively to active members who contributed in that challenge.
 */
const ClubMilestoneChestIcon: React.FC<{ unlocked: boolean }> = ({
  unlocked,
}) => (
  <svg
    viewBox="0 0 44 40"
    className="w-8 h-7 shrink-0"
    aria-hidden="true"
  >
    {unlocked && (
      <g opacity="0.9">
        <path
          d="M22 1L23.6 5.2L22 6.8L20.4 5.2Z"
          fill="#F5CE52"
          stroke="#231B15"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M10 4L13 6.8L11.5 8.2L8.8 5.5Z"
          fill="#F5CE52"
          stroke="#231B15"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <path
          d="M34 4L35.2 5.5L32.5 8.2L31 6.8Z"
          fill="#F5CE52"
          stroke="#231B15"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </g>
    )}

    <rect
      x="6"
      y="18"
      width="32"
      height="18"
      rx="3.5"
      fill={unlocked ? '#A45F24' : '#7C5A3B'}
      stroke="#231B15"
      strokeWidth="2.2"
    />

    {unlocked ? (
      <>
        <path
          d="M7 18C7 11.5 11.5 8 22 8C32.5 8 37 11.5 37 18Z"
          fill="#F5CE52"
          stroke="#231B15"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M11 17.5C13 13.5 17 12 22 12C27 12 31 13.5 33 17.5Z"
          fill="#FFF3B0"
        />
      </>
    ) : (
      <path
        d="M6 19C6 12.5 11 9.5 22 9.5C33 9.5 38 12.5 38 19Z"
        fill="#946B45"
        stroke="#231B15"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    )}

    <rect
      x="11"
      y="18"
      width="3.2"
      height="18"
      fill={unlocked ? '#F5CE52' : '#C8B08A'}
      stroke="#231B15"
      strokeWidth="1.3"
    />
    <rect
      x="29.8"
      y="18"
      width="3.2"
      height="18"
      fill={unlocked ? '#F5CE52' : '#C8B08A'}
      stroke="#231B15"
      strokeWidth="1.3"
    />

    <rect
      x="18.2"
      y="16.5"
      width="7.6"
      height="7.5"
      rx="1.8"
      fill={unlocked ? '#F5CE52' : '#D9C8A9'}
      stroke="#231B15"
      strokeWidth="1.8"
    />
    <circle cx="22" cy="20.3" r="1.4" fill="#231B15" />
  </svg>
);

export const ClubChallengeBlock: React.FC<ClubChallengeBlockProps> = ({
  currentUserUid,
  isFounder = false,
  members,
  rankingsByUid,
  todayKey,
  nowMs,
  bonusClaimed = false,
  onClaimBonus,
  commonBook = null,
  commonBookProgress = null,
  commonBookSuggestions = [],
  commonBookBonusClaimed = false,
  commonBookBusy = false,
  onClaimCommonBookBonus,
  onSaveCommonBook,
  onClearCommonBook,
  onAddCommonBookSuggestion,
  onDeleteCommonBookSuggestion,
  onAddCommonBookToShelf,
  onNavigateToRead,
  onNavigateToShelf,
  displayMode = 'all',
  externalActionRequest = null,
  ownBooks = [],
  defaultEditorOpen = false,
  defaultSuggestionsExpanded = false,
  onRequestDefineCommonBook,
  onRequestSuggestCommonBook,
}) => {
  const challenge = useMemo(
    () =>
      computeClubWeeklyChallenge({
        currentUserUid,
        members,
        rankingsByUid,
        todayKey,
        nowMs,
        commonBookProgress,
      }),
    [currentUserUid, members, rankingsByUid, todayKey, nowMs, commonBookProgress]
  );

  const sortedOwnBooks = useMemo(
    () => sortShelfBooksForClubPicker(ownBooks),
    [ownBooks]
  );

  const resolveInitialEditorShelfBookId = () => {
    if (commonBook) {
      const matched = sortedOwnBooks.find((b) =>
        doesBookMatchCommonBook(b, commonBook)
      );
      if (matched) return matched.id;
    }
    return sortedOwnBooks.length === 1 ? sortedOwnBooks[0].id : '';
  };

  // Founder shelf-only official Livro em Comum selector state
  const [editorOpen, setEditorOpen] = useState(defaultEditorOpen);
  const [selectedEditorShelfBookId, setSelectedEditorShelfBookId] = useState<string>(
    () => resolveInitialEditorShelfBookId()
  );
  const [startNewCycle, setStartNewCycle] = useState(!commonBook);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Collapsible member suggestions drawer & empty-state explanation (shelf-only suggestions)
  const [commonBookInfoExpanded, setCommonBookInfoExpanded] = useState(false);
  const [suggestionsExpanded, setSuggestionsExpanded] = useState(
    defaultSuggestionsExpanded
  );
  const [selectedSuggestShelfBookId, setSelectedSuggestShelfBookId] = useState<string>(
    () => (sortedOwnBooks.length === 1 ? sortedOwnBooks[0].id : '')
  );
  const [suggestError, setSuggestError] = useState<string | null>(null);

  const selectedEditorShelfBook = useMemo(
    () => sortedOwnBooks.find((b) => b.id === selectedEditorShelfBookId) ?? null,
    [sortedOwnBooks, selectedEditorShelfBookId]
  );

  const selectedEditorShelfDraft = useMemo(
    () =>
      selectedEditorShelfBook
        ? buildClubBookPrefillFromShelfBook(selectedEditorShelfBook, {
            defaultPages: 300,
            defaultGenre: 'Livro em Comum',
          })
        : null,
    [selectedEditorShelfBook]
  );

  const selectedSuggestShelfBook = useMemo(
    () => sortedOwnBooks.find((b) => b.id === selectedSuggestShelfBookId) ?? null,
    [sortedOwnBooks, selectedSuggestShelfBookId]
  );

  const selectedSuggestShelfDraft = useMemo(
    () =>
      selectedSuggestShelfBook
        ? buildClubBookPrefillFromShelfBook(selectedSuggestShelfBook, {
            defaultPages: 280,
          })
        : null,
    [selectedSuggestShelfBook]
  );

  const ownHasWeeklyContribution = challenge.currentUserContributed;
  const effectiveWeeklyBonusClaimed =
    challenge.sourceMode === 'common_book'
      ? Boolean(commonBookBonusClaimed || bonusClaimed)
      : Boolean(bonusClaimed);
  const effectiveWeeklyClaimHandler =
    challenge.sourceMode === 'common_book'
      ? onClaimCommonBookBonus ?? onClaimBonus
      : onClaimBonus;
  const chestBonusGranted =
    challenge.isCompleted &&
    ownHasWeeklyContribution &&
    effectiveWeeklyBonusClaimed;
  const chestBonusReadyToClaim =
    challenge.isCompleted &&
    ownHasWeeklyContribution &&
    !effectiveWeeklyBonusClaimed;

  const commonChestBonusGranted = Boolean(
    commonBookProgress?.isCompleted &&
      commonBookProgress.currentUserContributed &&
      commonBookBonusClaimed
  );
  const commonChestBonusReady = Boolean(
    commonBookProgress?.isCompleted &&
      commonBookProgress.currentUserContributed &&
      !commonBookBonusClaimed
  );

  const openEditorForCurrentOrNew = () => {
    setEditorError(null);
    setConfirmClearOpen(false);
    setSelectedEditorShelfBookId(resolveInitialEditorShelfBookId());
    setStartNewCycle(!commonBook);
    setEditorOpen(true);
  };

  const handleSelectEditorShelfBook = (bookId: string) => {
    setSelectedEditorShelfBookId(bookId);
    setEditorError(null);
  };

  const handleSelectSuggestShelfBook = (bookId: string) => {
    setSelectedSuggestShelfBookId(bookId);
    setSuggestError(null);
  };

  useEffect(() => {
    if (!externalActionRequest) return;
    if (externalActionRequest.type === 'define' && isFounder && onSaveCommonBook) {
      openEditorForCurrentOrNew();
    } else if (externalActionRequest.type === 'suggest') {
      setSuggestionsExpanded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalActionRequest?.nonce]);

  const handleSubmitCommonBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCommonBook || !isFounder || commonBookBusy) return;

    if (!selectedEditorShelfBook || !selectedEditorShelfDraft) {
      setEditorError(
        'Escolha um livro já cadastrado na sua Estante para definir o Livro em Comum.'
      );
      return;
    }

    const trimmedTitle = selectedEditorShelfDraft.title.trim();
    const trimmedAuthor =
      selectedEditorShelfDraft.author.trim() || 'Autor desconhecido';
    const parsedPages = Math.max(
      1,
      Math.min(10_000, Math.round(Number(selectedEditorShelfDraft.targetPages) || 300))
    );

    if (!trimmedTitle) {
      setEditorError('O livro selecionado precisa ter um título válido na Estante.');
      return;
    }

    setEditorError(null);
    const sameBookAsCurrent =
      Boolean(commonBook) &&
      commonBook!.title.trim().toLowerCase() === trimmedTitle.toLowerCase() &&
      commonBook!.author.trim().toLowerCase() === trimmedAuthor.toLowerCase();

    const preserveCycleId =
      !startNewCycle && sameBookAsCurrent && commonBook ? commonBook.cycleId : null;

    const ok = await onSaveCommonBook(
      {
        title: trimmedTitle,
        author: trimmedAuthor,
        genre: selectedEditorShelfDraft.genre || 'Livro em Comum',
        format:
          selectedEditorShelfBook.format === 'audiobook' ? 'audiobook' : 'book',
        targetPages: parsedPages,
        coverUrl: selectedEditorShelfDraft.hasValidCoverUrl
          ? selectedEditorShelfDraft.coverUrl
          : null,
      },
      { preserveCycleId }
    );
    if (ok) {
      setEditorOpen(false);
    }
  };

  const handleConfirmClearCommonBook = async () => {
    if (!onClearCommonBook || !isFounder || commonBookBusy) return;
    const ok = await onClearCommonBook();
    if (ok) {
      setConfirmClearOpen(false);
      setEditorOpen(false);
    }
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddCommonBookSuggestion || commonBookBusy) return;

    if (!selectedSuggestShelfBook || !selectedSuggestShelfDraft) {
      setSuggestError(
        'Escolha um livro já cadastrado na sua Estante para sugerir ao clube.'
      );
      return;
    }

    const trimmedTitle = selectedSuggestShelfDraft.title.trim();
    const trimmedAuthor =
      selectedSuggestShelfDraft.author.trim() || 'Autor desconhecido';
    const parsedPages = Math.max(
      1,
      Math.min(10_000, Math.round(Number(selectedSuggestShelfDraft.targetPages) || 280))
    );

    if (!trimmedTitle) {
      setSuggestError('O livro selecionado precisa ter um título válido na Estante.');
      return;
    }

    setSuggestError(null);
    const ok = await onAddCommonBookSuggestion({
      title: trimmedTitle,
      author: trimmedAuthor,
      targetPages: parsedPages,
      coverUrl: selectedSuggestShelfDraft.hasValidCoverUrl
        ? selectedSuggestShelfDraft.coverUrl
        : null,
    });
    if (ok) {
      setSelectedSuggestShelfBookId(
        sortedOwnBooks.length === 1 ? sortedOwnBooks[0].id : ''
      );
    }
  };

  const handlePromoteSuggestion = async (suggestion: ClubCommonBookSuggestion) => {
    if (!onSaveCommonBook || !isFounder || commonBookBusy) return;
    await onSaveCommonBook(
      {
        title: suggestion.title,
        author: suggestion.author,
        genre: 'Livro em Comum',
        format: 'book',
        targetPages: suggestion.targetPages,
        coverUrl: suggestion.coverUrl,
      },
      {
        preserveCycleId: null,
        promoteSuggestionDocId: suggestion.docId,
      }
    );
  };

  const showWeeklySection = displayMode !== 'common_book_only';
  const showCommonBookSection = displayMode !== 'weekly_only';

  return (
    <section
      aria-label={
        displayMode === 'common_book_only'
          ? 'Livro em Comum do Clube'
          : displayMode === 'weekly_only'
          ? 'Meta do Clube'
          : 'Desafios do Clube'
      }
      className="rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] overflow-hidden dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_3px_0_#080B09]"
    >
      {/* Top Weekly Collective Challenge Block */}
      {showWeeklySection && (
      <div
        data-weekly-source-mode={challenge.sourceMode}
        className="p-3.5 sm:p-4 space-y-3 bg-gradient-to-b from-[#F2EBD9] via-[#FAF5E8] to-[#FAF5E8] dark:from-[#1B221E] dark:via-[#181F1B] dark:to-[#151B17]"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#145338] dark:text-[#62D39A]">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {displayMode === 'weekly_only' ? 'Meta do Clube' : 'Desafios do Clube'}
                </span>
              </span>
              <span className="text-[11px] font-semibold text-[#6A5749] tabular-nums dark:text-[#C9C0AE]">
                · {challenge.weekKey}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wide text-[#4A3B31] bg-[#FAF5E8] border border-[#231B15]/15 px-1.5 py-0.5 rounded-md dark:text-[#C9C0AE] dark:bg-[#1B221E] dark:border-[#8FA396]/25">
                {challenge.sourceMode === 'common_book'
                  ? 'Foco: Livro em Comum'
                  : 'Modo leitura livre'}
              </span>
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[#231B15] leading-tight mt-0.5 dark:text-[#F5EFE1]">
              {challenge.title}
            </h2>
            <p className="text-[11px] font-medium text-[#5C4C40] mt-0.5 leading-snug dark:text-[#C9C0AE]">
              {challenge.sourceMode === 'common_book' && challenge.commonBookTitle
                ? `A barra e o baú desta meta acompanham o Livro em Comum "${challenge.commonBookTitle}". Leituras em livros pessoais seguem valendo para ofensiva, passos na trilha, Bingo e rankings.`
                : 'Modo leitura livre: toda sessão válida (10+ min) em qualquer livro da sua Estante soma automaticamente na meta semanal.'}
            </p>
          </div>

          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#231B15]/20 bg-[#F2EBD9] text-[11px] font-bold text-[#4A3B31] tabular-nums shrink-0 dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#C9C0AE]">
            <Clock className="w-3 h-3 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
            <span>{challenge.countdownLabel}</span>
          </span>
        </div>

        {/* Collective Weekly Progress Bar + Milestone Chest */}
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <p className="font-extrabold text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
              {challenge.formattedTotal}{' '}
              <span className="font-semibold text-[#6A5749] dark:text-[#C9C0AE]">
                / {challenge.formattedTarget}
              </span>
            </p>
            <p className="text-[11px] font-extrabold text-[#145338] tabular-nums dark:text-[#62D39A]">
              {challenge.isCompleted
                ? 'Meta atingida!'
                : `Faltam ${challenge.formattedRemaining}`}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className="flex-1 h-3.5 rounded-full border-2 border-[#231B15] bg-[#E8DEC5] overflow-hidden dark:bg-[#2B3630] dark:border-[#64766B]"
              role="progressbar"
              aria-label="Progresso semanal do desafio do clube"
              aria-valuenow={challenge.progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full transition-all duration-500 ${
                  challenge.isCompleted
                    ? 'bg-gradient-to-r from-[#145338] via-[#1E7550] to-[#F5CE52]'
                    : 'bg-[#145338]'
                }`}
                style={{
                  width: `${
                    challenge.totalValue > 0
                      ? Math.max(4, challenge.progressPercent)
                      : 0
                  }%`,
                }}
              />
            </div>

            {chestBonusReadyToClaim && effectiveWeeklyClaimHandler ? (
              <button
                type="button"
                onClick={effectiveWeeklyClaimHandler}
                className="flex items-center gap-1 px-2 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] cursor-pointer hover:bg-[#e7bd3f] shrink-0 dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]"
                title={`Resgatar +${challenge.bonusSteps} passos extras na trilha`}
              >
                <ClubMilestoneChestIcon unlocked />
                <span className="text-[11px] font-extrabold tabular-nums">
                  +{challenge.bonusSteps}
                </span>
              </button>
            ) : (
              <div
                className={`flex items-center gap-1 px-2 py-1 rounded-xl border-2 shrink-0 ${
                  chestBonusGranted
                    ? 'border-[#145338] bg-[#145338] text-[#FAF5E8] dark:border-[#62D39A]'
                    : challenge.isCompleted
                    ? 'border-[#231B15] bg-[#F5CE52] text-[#231B15] dark:border-[#231B15]'
                    : 'border-[#231B15]/25 bg-[#F2EBD9] text-[#5C4C40] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#C9C0AE]'
                }`}
                title={
                  chestBonusGranted
                    ? `+${challenge.bonusSteps} passos extras creditados na trilha`
                    : challenge.isCompleted
                    ? 'Baú semanal aberto'
                    : `Baú semanal: +${challenge.bonusSteps} passos extras para quem contribuir`
                }
              >
                <ClubMilestoneChestIcon unlocked={challenge.isCompleted} />
                <span className="text-[11px] font-extrabold tabular-nums">
                  {chestBonusGranted ? (
                    <span className="inline-flex items-center gap-0.5">
                      <Check className="w-3 h-3" aria-hidden="true" />+
                      {challenge.bonusSteps}
                    </span>
                  ) : (
                    `${challenge.progressPercent}%`
                  )}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
              {challenge.eligibleContributorsCount} de{' '}
              {challenge.activeMembersCount} integrantes somando na semana
            </span>

            {chestBonusGranted ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#145338] dark:text-[#62D39A]">
                <Sparkles className="w-3 h-3 text-[#C28A0A] dark:text-[#F7D463]" aria-hidden="true" />
                <span>
                  Baú aberto · +{challenge.bonusSteps} passos creditados na trilha!
                </span>
              </span>
            ) : chestBonusReadyToClaim && effectiveWeeklyClaimHandler ? (
              <button
                type="button"
                onClick={effectiveWeeklyClaimHandler}
                className="text-[11px] font-extrabold text-[#145338] underline underline-offset-2 cursor-pointer dark:text-[#62D39A]"
              >
                Resgatar +{challenge.bonusSteps} passos do baú
              </button>
            ) : challenge.isCompleted && !ownHasWeeklyContribution ? (
              <span className="text-[11px] font-semibold text-[#7A5210]">
                {challenge.sourceMode === 'common_book'
                  ? `Baú aberto · avance no Livro em Comum para ganhar +${challenge.bonusSteps} passos`
                  : `Baú aberto · compartilhe minutos na semana para ganhar +${challenge.bonusSteps} passos`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#145338] dark:text-[#62D39A]">
                <Sparkles className="w-3 h-3 text-[#C28A0A] dark:text-[#F7D463]" aria-hidden="true" />
                <span>
                  Baú semanal: +{challenge.bonusSteps} passos para quem contribuir
                </span>
              </span>
            )}
          </div>
        </div>

      </div>
      )}

      {/* ================================================================= */}
      {/* LIVRO EM COMUM DO CLUBE — Specific Title Goal (Founder-governed)  */}
      {/* ================================================================= */}
      {showCommonBookSection && (
      <div
        className={`${
          showWeeklySection ? 'border-t-2 border-[#231B15]/15 dark:border-[#8FA396]/25' : ''
        } bg-[#FAF5E8] p-3.5 sm:p-4 space-y-3 dark:bg-[#1B221E]`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg border-2 border-[#231B15] bg-[#145338] text-[#F5CE52] flex items-center justify-center shrink-0 dark:border-[#64766B]">
              <BookMarked className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-tight dark:text-[#F5EFE1]">
                  Livro em Comum
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wide text-[#5C4C40] bg-[#F2EBD9] border border-[#231B15]/15 px-1.5 py-0.5 rounded-md dark:text-[#C9C0AE] dark:bg-[#212A25] dark:border-[#8FA396]/25">
                  Meta específica
                </span>
              </div>
            </div>
          </div>

          {isFounder && onSaveCommonBook && (
            <button
              type="button"
              disabled={commonBookBusy}
              onClick={openEditorForCurrentOrNew}
              className="min-h-[34px] px-2.5 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              {commonBook ? (
                <>
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Alterar livro</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Definir Livro em Comum</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Active Official Livro em Comum Card */}
        {commonBook && commonBookProgress ? (
          <div className="rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9]/70 p-3 space-y-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]/70">
            <div className="flex items-start gap-3">
              <div className="shrink-0">
                <BookCoverArtwork
                  book={{
                    id: commonBook.docId,
                    title: commonBook.title,
                    author: commonBook.author,
                    genre: commonBook.genre,
                    format: commonBook.format,
                    status: commonBookProgress.isCompleted ? 'completed' : 'reading',
                    currentPage: Math.min(
                      commonBook.targetPages,
                      commonBookProgress.totalPagesRead
                    ),
                    totalPages: commonBook.targetPages,
                    completionRewardClaimed: commonBookProgress.isCompleted,
                    coverUrl: commonBook.coverUrl,
                    rating: null,
                  }}
                  size="sm"
                  showStatusRibbon={false}
                  showRatingBadge={false}
                  showProgressEdge={false}
                />
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-snug line-clamp-2 dark:text-[#F5EFE1]">
                      {commonBook.title}
                    </h4>
                    <p className="text-xs font-semibold text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                      {commonBook.author}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold text-[#5C4C40] dark:text-[#C9C0AE]">
                  <span className="inline-flex items-center gap-1">
                    <Crown className="w-3 h-3 text-[#C28A0A] dark:text-[#F7D463]" aria-hidden="true" />
                    <span>Escolha oficial · {commonBook.setByNickname}</span>
                  </span>
                  <span className="tabular-nums">
                    · Meta: {commonBookProgress.targetPages} pág.
                  </span>
                </div>

                {/* Personal shelf status & 1-tap optional Add to Shelf */}
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  {commonBookProgress.currentUserHasBookOnShelf ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[#145338]/30 bg-[#145338]/10 text-[11px] font-bold text-[#145338] tabular-nums dark:border-[#62D39A]/30 dark:text-[#62D39A]">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>
                          Na sua Estante · {commonBookProgress.currentUserPages} pág.
                          {commonBookProgress.currentUserValidSessions > 0
                            ? ` · ${commonBookProgress.currentUserValidSessions} ${
                                commonBookProgress.currentUserValidSessions === 1
                                  ? 'sessão'
                                  : 'sessões'
                              }`
                            : ''}
                        </span>
                      </span>
                      {onNavigateToRead && (
                        <button
                          type="button"
                          onClick={onNavigateToRead}
                          className="min-h-[30px] px-2.5 py-0.5 rounded-lg border border-[#231B15]/25 bg-[#FAF5E8] hover:bg-[#F5CE52]/40 text-[11px] font-extrabold text-[#231B15] inline-flex items-center gap-1 cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                        >
                          <BookOpen className="w-3 h-3 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                          <span>Ler agora</span>
                        </button>
                      )}
                    </>
                  ) : (
                    onAddCommonBookToShelf && (
                      <button
                        type="button"
                        onClick={() => onAddCommonBookToShelf(commonBook)}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border-2 border-[#231B15] bg-[#FAF5E8] hover:bg-[#F5CE52]/50 text-[11px] font-extrabold text-[#231B15] inline-flex items-center gap-1.5 cursor-pointer dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                        <span>Adicionar à minha Estante</span>
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Specific Livro em Comum Progress Bar & Chest */}
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <p className="font-extrabold text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                  {commonBookProgress.totalPagesRead}{' '}
                  <span className="font-semibold text-[#6A5749] dark:text-[#C9C0AE]">
                    / {commonBookProgress.targetPages} páginas neste título
                  </span>
                </p>
                <p className="text-[11px] font-extrabold text-[#145338] tabular-nums dark:text-[#62D39A]">
                  {commonBookProgress.isCompleted
                    ? 'Livro concluído!'
                    : `Faltam ${commonBookProgress.remainingPages} pág.`}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <div
                  className="flex-1 h-3 rounded-full border-2 border-[#231B15] bg-[#E8DEC5] overflow-hidden dark:bg-[#2B3630] dark:border-[#64766B]"
                  role="progressbar"
                  aria-label="Progresso do Livro em Comum do clube"
                  aria-valuenow={commonBookProgress.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full transition-all duration-500 ${
                      commonBookProgress.isCompleted
                        ? 'bg-gradient-to-r from-[#145338] via-[#1E7550] to-[#F5CE52]'
                        : 'bg-[#145338]'
                    }`}
                    style={{
                      width: `${
                        commonBookProgress.totalPagesRead > 0
                          ? Math.max(4, commonBookProgress.progressPercent)
                          : 0
                      }%`,
                    }}
                  />
                </div>

                {commonChestBonusReady && onClaimCommonBookBonus ? (
                  <button
                    type="button"
                    onClick={onClaimCommonBookBonus}
                    className="flex items-center gap-1 px-2 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_2px_0_#231B15] cursor-pointer hover:bg-[#e7bd3f] shrink-0 dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]"
                    title={`Resgatar +${commonBookProgress.bonusSteps} passos extras do Livro em Comum`}
                  >
                    <ClubMilestoneChestIcon unlocked />
                    <span className="text-[11px] font-extrabold tabular-nums">
                      +{commonBookProgress.bonusSteps}
                    </span>
                  </button>
                ) : (
                  <div
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border-2 shrink-0 ${
                      commonChestBonusGranted
                        ? 'border-[#145338] bg-[#145338] text-[#FAF5E8] dark:border-[#62D39A]'
                        : commonBookProgress.isCompleted
                        ? 'border-[#231B15] bg-[#F5CE52] text-[#231B15] dark:border-[#231B15]'
                        : 'border-[#231B15]/25 bg-[#FAF5E8] text-[#5C4C40] dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#C9C0AE]'
                    }`}
                    title={
                      commonChestBonusGranted
                        ? `+${commonBookProgress.bonusSteps} passos extras creditados pelo Livro em Comum`
                        : `Baú do Livro em Comum: +${commonBookProgress.bonusSteps} passos para quem avançar neste título`
                    }
                  >
                    <ClubMilestoneChestIcon unlocked={commonBookProgress.isCompleted} />
                    <span className="text-[11px] font-extrabold tabular-nums">
                      {commonChestBonusGranted ? (
                        <span className="inline-flex items-center gap-0.5">
                          <Check className="w-3 h-3" aria-hidden="true" />+
                          {commonBookProgress.bonusSteps}
                        </span>
                      ) : (
                        `${commonBookProgress.progressPercent}%`
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                  {commonBookProgress.eligibleContributorsCount === 0
                    ? 'Apenas avanços neste livro alimentam esta barra'
                    : commonBookProgress.eligibleContributorsCount === 1
                    ? '1 leitor contribuindo neste título'
                    : `${commonBookProgress.eligibleContributorsCount} leitores contribuindo neste título`}
                </span>

                {commonChestBonusGranted ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#145338] dark:text-[#62D39A]">
                    <Sparkles className="w-3 h-3 text-[#C28A0A] dark:text-[#F7D463]" aria-hidden="true" />
                    <span>+{commonBookProgress.bonusSteps} passos creditados!</span>
                  </span>
                ) : commonChestBonusReady && onClaimCommonBookBonus ? (
                  <button
                    type="button"
                    onClick={onClaimCommonBookBonus}
                    className="text-[11px] font-extrabold text-[#145338] underline underline-offset-2 cursor-pointer dark:text-[#62D39A]"
                  >
                    Resgatar +{commonBookProgress.bonusSteps} passos do livro
                  </button>
                ) : commonBookProgress.isCompleted &&
                  !commonBookProgress.currentUserContributed ? (
                  <span className="text-[11px] font-semibold text-[#7A5210]">
                    Meta atingida · bônus reservado a quem leu este título
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#145338] dark:text-[#62D39A]">
                    <Sparkles className="w-3 h-3 text-[#C28A0A] dark:text-[#F7D463]" aria-hidden="true" />
                    <span>
                      Baú do título: +{commonBookProgress.bonusSteps} passos para quem ler este livro
                    </span>
                  </span>
                )}
              </div>

              {/* Compact contributors strip (strictly participants of this exact book) */}
              {commonBookProgress.participants.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {commonBookProgress.participants.map((p) => (
                    <span
                      key={p.uid}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold tabular-nums ${
                        p.isCurrentUser
                          ? 'border-[#145338]/35 bg-[#145338]/10 text-[#145338] dark:border-[#62D39A]/35 dark:text-[#62D39A]'
                          : 'border-[#231B15]/15 bg-[#FAF5E8] text-[#4A3B31] dark:border-[#8FA396]/25 dark:bg-[#1B221E] dark:text-[#C9C0AE]'
                      }`}
                    >
                      <span>{p.isCurrentUser ? 'Você' : p.nickname}</span>
                      <span className="text-[#6A5749] dark:text-[#C9C0AE]">· {p.pagesRead} pág.</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 overflow-hidden dark:border-[#8FA396]/25 dark:bg-[#212A25]/55">
            <button
              type="button"
              aria-expanded={commonBookInfoExpanded}
              onClick={() => setCommonBookInfoExpanded((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] font-semibold text-[#5C4C40] hover:text-[#231B15] cursor-pointer transition-colors dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                <Info
                  className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
                  aria-hidden="true"
                />
                <span className="truncate">
                  Nenhum Livro em Comum ativo · como funciona
                </span>
              </span>
              <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-[#145338] shrink-0 whitespace-nowrap dark:text-[#62D39A]">
                <span>{commonBookInfoExpanded ? 'Ocultar' : 'Detalhes'}</span>
                {commonBookInfoExpanded ? (
                  <ChevronUp className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                )}
              </span>
            </button>
            {commonBookInfoExpanded && (
              <p className="px-3 pb-2.5 text-[11px] text-[#5C4C40] leading-relaxed border-t border-[#231B15]/10 pt-2 dark:text-[#C9C0AE] dark:border-[#8FA396]/25">
                {isFounder
                  ? 'Escolha 1 Livro em Comum oficial para focar a meta e o baú do clube neste título. Leituras em livros pessoais continuam valendo para ofensiva, passos na trilha, Bingo e rankings.'
                  : 'Nenhum Livro em Comum oficial ativo no momento. Enquanto isso, suas leituras válidas contam automaticamente no Desafio Semanal e você pode sugerir títulos abaixo.'}
              </p>
            )}
          </div>
        )}

        {/* Founder-only Shelf Selection Panel (strictly hidden for non-founders; selects exclusively from Estante Virtual) */}
        {isFounder && editorOpen && onSaveCommonBook && (
          <form
            data-testid="common-book-shelf-only-form"
            onSubmit={(e) => void handleSubmitCommonBook(e)}
            className="rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] p-3.5 space-y-3 shadow-[0_3px_0_#231B15] dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_3px_0_#080B09]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-[#C28A0A] dark:text-[#F7D463]" aria-hidden="true" />
                <h4 className="font-display text-sm font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  {commonBook
                    ? 'Trocar Livro em Comum oficial'
                    : 'Definir Livro em Comum oficial'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Fechar seletor do Livro em Comum"
                className="w-7 h-7 rounded-lg border border-[#231B15]/20 bg-[#F2EBD9] hover:bg-[#E8DEC5] flex items-center justify-center text-[#231B15] cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#F5EFE1]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-[11px] font-medium text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
              Escolha um livro já cadastrado na sua Estante Virtual (limite de 1 Livro em Comum ativo por vez). Outros integrantes não precisam compartilhar livros privados.
            </p>

            {sortedOwnBooks.length > 0 ? (
              <div className="space-y-3">
                <div
                  data-testid="common-book-shelf-picker-wrap"
                  className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/75 p-2.5 space-y-1.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]/75"
                >
                  <label
                    htmlFor="club-common-book-shelf-select"
                    className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#145338] dark:text-[#62D39A]"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Livro da minha estante</span>
                  </label>
                  <select
                    id="club-common-book-shelf-select"
                    data-testid="common-book-shelf-select"
                    value={selectedEditorShelfBookId}
                    onChange={(e) => handleSelectEditorShelfBook(e.target.value)}
                    disabled={commonBookBusy}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border-2 border-[#231B15]/25 bg-white text-xs font-semibold text-[#231B15] focus:outline-none focus:border-[#145338] cursor-pointer disabled:opacity-60 dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
                  >
                    <option value="">
                      Escolha um livro já cadastrado na sua estante...
                    </option>
                    {sortedOwnBooks.map((book) => (
                      <option key={book.id} value={book.id}>
                        {formatShelfBookPickerLabel(book)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Live editorial preview of the chosen shelf book */}
                {selectedEditorShelfBook && selectedEditorShelfDraft && (
                  <div
                    data-testid="common-book-selected-shelf-preview"
                    className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/55 p-2.5 flex items-center gap-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]/55"
                  >
                    <div className="w-11 shrink-0">
                      <BookCoverArtwork
                        book={selectedEditorShelfBook}
                        size="sm"
                        showStatusRibbon={false}
                        showRatingBadge={false}
                        showProgressEdge={false}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="font-display text-xs sm:text-sm font-bold text-[#231B15] leading-snug truncate dark:text-[#F5EFE1]">
                        {selectedEditorShelfDraft.title}
                      </p>
                      <p className="text-[11px] font-semibold text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                        {selectedEditorShelfDraft.author || 'Autor desconhecido'}
                      </p>
                      <p className="text-[11px] font-medium text-[#6A5749] tabular-nums dark:text-[#C9C0AE]">
                        {selectedEditorShelfDraft.genre} · {selectedEditorShelfDraft.targetPages} pág.
                      </p>
                    </div>
                  </div>
                )}

                {/* Non-blocking guidance when desired title is not yet on shelf */}
                <div
                  data-testid="common-book-shelf-missing-hint"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#231B15]/14 bg-[#F2EBD9]/45 px-2.5 py-2 dark:border-[#8FA396]/25 dark:bg-[#212A25]/45"
                >
                  <span className="text-[11px] font-medium text-[#5C4C40] dark:text-[#C9C0AE]">
                    Não encontrou o livro desejado na lista?
                  </span>
                  {onNavigateToShelf ? (
                    <button
                      type="button"
                      data-testid="common-book-go-to-shelf-cta"
                      onClick={() => {
                        setEditorOpen(false);
                        onNavigateToShelf();
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#145338] hover:underline underline-offset-2 cursor-pointer dark:text-[#62D39A]"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Cadastrar na Estante</span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-bold text-[#145338] dark:text-[#62D39A]">
                      Cadastre-o primeiro na aba Estante
                    </span>
                  )}
                </div>

                {commonBook && (
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#4A3B31] cursor-pointer dark:text-[#C9C0AE]">
                    <input
                      type="checkbox"
                      checked={startNewCycle}
                      onChange={(e) => setStartNewCycle(e.target.checked)}
                      className="rounded border-[#231B15] dark:border-[#64766B]"
                    />
                    <span>Iniciar novo ciclo de desafio (gera novo baú +2 passos)</span>
                  </label>
                )}
              </div>
            ) : (
              <div
                data-testid="common-book-empty-shelf-notice"
                className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/80 p-3.5 space-y-2.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]/80"
              >
                <div className="space-y-1">
                  <p className="text-xs font-extrabold text-[#231B15] dark:text-[#F5EFE1]">
                    Cadastre um livro na sua Estante para definir o Livro em Comum
                  </p>
                  <p className="text-[11px] font-medium text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                    O Livro em Comum oficial usa um título já cadastrado na sua Estante Virtual para puxar capa, autor e páginas com segurança. Enquanto você escolhe, o clube continua normalmente no modo leitura livre.
                  </p>
                </div>
                {onNavigateToShelf && (
                  <button
                    type="button"
                    data-testid="common-book-go-to-shelf-cta"
                    onClick={() => {
                      setEditorOpen(false);
                      onNavigateToShelf();
                    }}
                    className="board-button min-h-[38px] px-3.5 py-2 rounded-xl bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Ir para a Estante cadastrar livro</span>
                  </button>
                )}
              </div>
            )}

            {editorError && (
              <p className="text-xs font-bold text-[#B91C1C] dark:text-[#FF8A7A]" role="alert">
                {editorError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {commonBook && onClearCommonBook ? (
                confirmClearOpen ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={commonBookBusy}
                      onClick={() => void handleConfirmClearCommonBook()}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl border-2 border-[#991B1B] bg-[#DC2626] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      Confirmar encerramento
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearOpen(false)}
                      className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] text-[#231B15] text-xs font-bold cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={commonBookBusy}
                    onClick={() => setConfirmClearOpen(true)}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#B91C1C]/35 bg-[#FEF2F2] text-[#991B1B] text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#FEE2E2] dark:bg-[#381B1B]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Encerrar livro atual</span>
                  </button>
                )
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] text-xs font-bold text-[#231B15] cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  {sortedOwnBooks.length > 0 ? 'Cancelar' : 'Fechar'}
                </button>
                {sortedOwnBooks.length > 0 && (
                  <button
                    type="submit"
                    disabled={commonBookBusy || !selectedEditorShelfBook}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#145338] hover:bg-[#0F422C] text-[#FAF5E8] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]"
                  >
                    {commonBookBusy && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>Salvar Livro em Comum</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        )}

        {/* Collapsible Member Title Suggestions Drawer (any member can suggest; never alters official pick) */}
        {(onAddCommonBookSuggestion || commonBookSuggestions.length > 0) && (
          <div className="rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 overflow-hidden dark:border-[#8FA396]/25 dark:bg-[#212A25]/55">
            <button
              type="button"
              aria-expanded={suggestionsExpanded}
              onClick={() => setSuggestionsExpanded((prev) => !prev)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#F2EBD9] dark:hover:bg-[#2B3630]"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                <Lightbulb className="w-3.5 h-3.5 text-[#C28A0A] dark:text-[#F7D463]" aria-hidden="true" />
                <span>
                  Sugestões de título do clube ({commonBookSuggestions.length})
                </span>
              </span>
              {suggestionsExpanded ? (
                <ChevronUp className="w-4 h-4 text-[#5C4C40] dark:text-[#C9C0AE]" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#5C4C40] dark:text-[#C9C0AE]" aria-hidden="true" />
              )}
            </button>

            {suggestionsExpanded && (
              <div className="px-3 pb-3 pt-1.5 border-t border-[#231B15]/10 space-y-2.5 dark:border-[#8FA396]/25">
                <p className="text-[11px] font-medium text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                  Qualquer integrante pode sugerir livros da própria Estante Virtual para o próximo ciclo, sem alterar o Livro em Comum oficial.
                </p>

                {onAddCommonBookSuggestion &&
                  (sortedOwnBooks.length > 0 ? (
                    <form
                      data-testid="suggestion-shelf-only-form"
                      onSubmit={(e) => void handleSubmitSuggestion(e)}
                      className="space-y-2"
                    >
                      <div
                        data-testid="suggestion-shelf-picker-wrap"
                        className="rounded-lg border border-[#231B15]/18 bg-[#FAF5E8] p-2 space-y-1.5 dark:border-[#8FA396]/25 dark:bg-[#1B221E]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="club-suggestion-shelf-select"
                            className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#145338] dark:text-[#62D39A]"
                          >
                            <BookOpen
                              className="w-3.5 h-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Escolher livro da minha estante</span>
                          </label>
                          {onNavigateToShelf && (
                            <button
                              type="button"
                              data-testid="suggestion-go-to-shelf-cta"
                              onClick={onNavigateToShelf}
                              className="text-[10.5px] font-extrabold text-[#145338] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap dark:text-[#62D39A]"
                            >
                              Ir à Estante
                            </button>
                          )}
                        </div>
                        <select
                          id="club-suggestion-shelf-select"
                          data-testid="suggestion-shelf-select"
                          value={selectedSuggestShelfBookId}
                          onChange={(e) =>
                            handleSelectSuggestShelfBook(e.target.value)
                          }
                          disabled={commonBookBusy}
                          className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-[#231B15]/25 bg-white text-xs font-semibold text-[#231B15] focus:outline-none focus:border-[#145338] cursor-pointer disabled:opacity-60 dark:border-[#8FA396]/35 dark:bg-[#232C27] dark:text-[#F5EFE1]"
                        >
                          <option value="">
                            Selecione um livro já cadastrado na sua estante...
                          </option>
                          {sortedOwnBooks.map((book) => (
                            <option key={book.id} value={book.id}>
                              {formatShelfBookPickerLabel(book)}
                            </option>
                          ))}
                        </select>
                      </div>

                      {selectedSuggestShelfBook && selectedSuggestShelfDraft && (
                        <div
                          data-testid="suggestion-selected-shelf-preview"
                          className="rounded-lg border border-[#231B15]/16 bg-[#FAF5E8] px-2.5 py-2 flex items-center gap-2.5 dark:border-[#8FA396]/25 dark:bg-[#1B221E]"
                        >
                          <div className="w-8 shrink-0">
                            <BookCoverArtwork
                              book={selectedSuggestShelfBook}
                              size="xs"
                              showStatusRibbon={false}
                              showRatingBadge={false}
                              showProgressEdge={false}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-extrabold text-[#231B15] truncate dark:text-[#F5EFE1]">
                              {selectedSuggestShelfDraft.title}
                            </p>
                            <p className="text-[11px] font-medium text-[#5C4C40] truncate tabular-nums dark:text-[#C9C0AE]">
                              {selectedSuggestShelfDraft.author || 'Autor desconhecido'} ·{' '}
                              {selectedSuggestShelfDraft.targetPages} pág.
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {suggestError ? (
                          <span className="text-[11px] font-bold text-[#B91C1C] dark:text-[#FF8A7A]">
                            {suggestError}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-[#6A5749] dark:text-[#C9C0AE]">
                            Até 2 sugestões ativas por integrante
                          </span>
                        )}
                        <button
                          type="submit"
                          disabled={commonBookBusy || !selectedSuggestShelfBook}
                          className="min-h-[34px] px-3 py-1 rounded-lg border-2 border-[#231B15] bg-[#FAF5E8] hover:bg-[#F5CE52]/50 text-[11px] font-extrabold text-[#231B15] inline-flex items-center gap-1 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                          <span>Enviar sugestão</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div
                      data-testid="suggestion-empty-shelf-notice"
                      className="rounded-lg border border-[#231B15]/18 bg-[#FAF5E8] p-2.5 space-y-2 dark:border-[#8FA396]/25 dark:bg-[#1B221E]"
                    >
                      <div className="space-y-0.5">
                        <p className="text-xs font-extrabold text-[#231B15] dark:text-[#F5EFE1]">
                          As sugestões vêm da sua Estante Virtual
                        </p>
                        <p className="text-[11px] font-medium text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                          Cadastre pelo menos um livro na sua Estante para sugeri-lo ao clube (sem precisar compartilhar seus livros privados).
                        </p>
                      </div>
                      {onNavigateToShelf && (
                        <button
                          type="button"
                          data-testid="suggestion-go-to-shelf-cta"
                          onClick={onNavigateToShelf}
                          className="board-button min-h-[34px] px-3 py-1.5 rounded-lg bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                        >
                          <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Ir para a Estante</span>
                        </button>
                      )}
                    </div>
                  ))}

                {commonBookSuggestions.length > 0 ? (
                  <ul className="space-y-1.5">
                    {commonBookSuggestions.map((sug) => {
                      const canDelete =
                        sug.suggestedByUid === currentUserUid || isFounder;
                      return (
                        <li
                          key={sug.docId}
                          className="px-2.5 py-2 rounded-lg border border-[#231B15]/15 bg-[#FAF5E8] flex flex-wrap items-center justify-between gap-2 dark:border-[#8FA396]/25 dark:bg-[#1B221E]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {sug.coverUrl && (
                              <img
                                src={sug.coverUrl}
                                alt={`Capa de ${sug.title}`}
                                className="w-7 h-10 object-cover rounded border border-[#231B15]/20 shrink-0 dark:border-[#8FA396]/25"
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-[#231B15] truncate dark:text-[#F5EFE1]">
                                {sug.title}
                              </p>
                              <p className="text-[11px] font-medium text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                                {sug.author} · {sug.targetPages} pág. · sugerido por{' '}
                                {sug.suggestedByUid === currentUserUid
                                  ? 'Você'
                                  : sug.suggestedByNickname}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isFounder && onSaveCommonBook && (
                              <button
                                type="button"
                                disabled={commonBookBusy}
                                onClick={() => void handlePromoteSuggestion(sug)}
                                className="min-h-[30px] px-2 py-0.5 rounded-lg border border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[11px] font-extrabold text-[#231B15] cursor-pointer disabled:opacity-60 dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                              >
                                Definir oficial
                              </button>
                            )}
                            {canDelete && onDeleteCommonBookSuggestion && (
                              <button
                                type="button"
                                disabled={commonBookBusy}
                                onClick={() => void onDeleteCommonBookSuggestion(sug)}
                                aria-label={`Remover sugestão ${sug.title}`}
                                className="w-7 h-7 rounded-lg border border-[#231B15]/20 bg-white hover:bg-[#FEE2E2] text-[#7A5210] hover:text-[#991B1B] flex items-center justify-center cursor-pointer disabled:opacity-60 dark:border-[#8FA396]/25 dark:bg-[#232C27]"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-[11px] font-medium text-[#6A5749] dark:text-[#C9C0AE]">
                    Nenhuma sugestão enviada ainda. Seja o primeiro a indicar uma leitura!
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </section>
  );
};
