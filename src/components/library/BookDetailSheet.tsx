import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookmarkPlus,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Edit3,
  Feather,
  FolderHeart,
  Gift,
  Headphones,
  Heart,
  History,
  Plus,
  Quote,
  Save,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { GAME_CONFIG } from '@/src/config/gameConfig';
import {
  MAX_BOOK_AUTHOR_LENGTH,
  MAX_BOOK_GENRE_LENGTH,
  MAX_BOOK_REWARD_LENGTH,
  MAX_BOOK_TITLE_LENGTH,
  computeBookHistorySummary,
  getEpicWorkflowLabel,
  isFreeReadingMission,
  validateBookCoverUrl,
} from '@/src/engine/gameEngine';
import type {
  ActiveMission,
  AdventureLogEntry,
  Book,
  BookFormat,
  BookRating,
  BookStatus,
  EpicMission,
  PersonalRewardRecord,
  RewardLedgerEntry,
} from '@/src/types/game';
import type { SocialReaction } from '@/src/types/friends';
import {
  MAX_COLLECTION_NAME_LENGTH,
  MAX_READING_NOTE_LENGTH,
  type BookReadingNote,
  type ReadingNoteKind,
  type ShelfCollection,
} from '@/src/engine/libraryPremiumExtras';
import {
  canUseReadingNotes,
  canUseShelfCollections,
  type PremiumFeatureKey,
  type UserPlanTier,
} from '@/src/types/plan';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { BookCategoryField } from './BookCategoryField';
import { BookCoverArtwork } from './BookCoverArtwork';
import { BookCoverSelector } from './BookCoverSelector';
import { BookStarRating } from './BookStarRating';
import {
  BOOK_STATUS_LABELS,
  canonicalizeBookCategory,
  formatBookDatePtBr,
  getBookProgressPercent,
} from './bookVisuals';

export type BookUpdatePatch = Partial<
  Pick<
    Book,
    | 'title'
    | 'author'
    | 'genre'
    | 'totalPages'
    | 'currentPage'
    | 'format'
    | 'status'
    | 'personalReward'
    | 'coverUrl'
    | 'rating'
    | 'sharedWithClub'
  >
>;

interface BookDetailSheetProps {
  book: Book;
  allBooks: Book[];
  epicMissions: EpicMission[];
  missionHistory: ActiveMission[];
  activeMission: ActiveMission | null;
  personalRewards: PersonalRewardRecord[];
  rewardLedger: RewardLedgerEntry[];
  adventureLog: AdventureLogEntry[];
  isReadingLocked: boolean;
  hasActiveClub?: boolean;
  activeClubName?: string | null;
  bookReactions?: SocialReaction[];
  planTier?: UserPlanTier;
  collections?: ShelfCollection[];
  bookNotes?: BookReadingNote[];
  onCreateCollection?: (
    name: string,
    options?: { initialBookId?: string }
  ) => { ok: boolean; error?: string } | void;
  onToggleBookCollection?: (collectionId: string, bookId: string) => void;
  onAddReadingNote?: (
    bookId: string,
    input: { kind: ReadingNoteKind; text: string; page?: number | null }
  ) => { ok: boolean; error?: string } | void;
  onUpdateReadingNote?: (
    bookId: string,
    noteId: string,
    patch: { kind: ReadingNoteKind; text: string; page?: number | null }
  ) => { ok: boolean; error?: string } | void;
  onDeleteReadingNote?: (bookId: string, noteId: string) => void;
  onRequestPremium?: (feature: PremiumFeatureKey, contextLabel?: string) => void;
  onClose: () => void;
  onUpdateBook: (bookId: string, patch: BookUpdatePatch) => void;
  onCompleteBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
}

export const BookDetailSheet: React.FC<BookDetailSheetProps> = ({
  book,
  allBooks,
  epicMissions,
  missionHistory,
  activeMission,
  personalRewards,
  rewardLedger,
  adventureLog,
  isReadingLocked,
  hasActiveClub = false,
  activeClubName = null,
  bookReactions = [],
  planTier = 'free',
  collections = [],
  bookNotes = [],
  onCreateCollection,
  onToggleBookCollection,
  onAddReadingNote,
  onUpdateReadingNote,
  onDeleteReadingNote,
  onRequestPremium,
  onClose,
  onUpdateBook,
  onCompleteBook,
  onDeleteBook,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingPagesImpactConfirm, setPendingPagesImpactConfirm] = useState<string | null>(null);
  const [showFullHistory, setShowFullHistory] = useState(true);

  // Premium collections & reading notes inline state
  const isCollectionsUnlocked = canUseShelfCollections(planTier);
  const isReadingNotesUnlocked = canUseReadingNotes(planTier);
  const [showQuickCollectionInput, setShowQuickCollectionInput] = useState(false);
  const [quickCollectionName, setQuickCollectionName] = useState('');
  const [quickCollectionError, setQuickCollectionError] = useState<string | null>(null);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteKind, setNoteKind] = useState<ReadingNoteKind>('quote');
  const [noteText, setNoteText] = useState('');
  const [notePage, setNotePage] = useState('');
  const [noteFormError, setNoteFormError] = useState<string | null>(null);

  // Edit form fields
  const [editTitle, setEditTitle] = useState(book.title);
  const [editAuthor, setEditAuthor] = useState(book.author);
  const [editGenre, setEditGenre] = useState(book.genre);
  const [editFormat, setEditFormat] = useState<BookFormat>(book.format ?? 'book');
  const [editTotalPages, setEditTotalPages] = useState(String(book.totalPages));
  const [editPersonalReward, setEditPersonalReward] = useState(book.personalReward);
  const [editCoverUrl, setEditCoverUrl] = useState(book.coverUrl ?? '');
  const [editSharedWithClub, setEditSharedWithClub] = useState(Boolean(book.sharedWithClub));
  const [previewImgStatus, setPreviewImgStatus] = useState<'idle' | 'loaded' | 'error'>('idle');
  const [formError, setFormError] = useState<string | null>(null);

  // Sync edit state whenever a different book is opened
  useEffect(() => {
    setIsEditing(false);
    setConfirmComplete(false);
    setConfirmDelete(false);
    setPendingPagesImpactConfirm(null);
    setFormError(null);
    setEditTitle(book.title);
    setEditAuthor(book.author);
    setEditGenre(book.genre);
    setEditFormat(book.format ?? 'book');
    setEditTotalPages(String(book.totalPages));
    setEditPersonalReward(book.personalReward);
    setEditCoverUrl(book.coverUrl ?? '');
    setEditSharedWithClub(Boolean(book.sharedWithClub));
    setShowQuickCollectionInput(false);
    setQuickCollectionName('');
    setQuickCollectionError(null);
    setShowNoteForm(false);
    setEditingNoteId(null);
    setNoteKind('quote');
    setNoteText('');
    setNotePage('');
    setNoteFormError(null);
  }, [book.id]);

  // Escape key closes sheet cleanly
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmComplete) {
          setConfirmComplete(false);
        } else if (confirmDelete) {
          setConfirmDelete(false);
        } else if (pendingPagesImpactConfirm) {
          setPendingPagesImpactConfirm(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmComplete, confirmDelete, pendingPagesImpactConfirm, onClose]);

  const history = useMemo(
    () =>
      computeBookHistorySummary(
        {
          books: allBooks,
          missionHistory,
          activeMission,
          epicMissions,
          personalRewards,
          rewardLedger,
          adventureLog,
        },
        book.id
      ),
    [
      allBooks,
      missionHistory,
      activeMission,
      epicMissions,
      personalRewards,
      rewardLedger,
      adventureLog,
      book.id,
    ]
  );

  const pct = getBookProgressPercent(book);
  const remainingPages = Math.max(0, book.totalPages - book.currentPage);
  const hasRemainingPages = book.format === 'audiobook' ? pct < 100 : remainingPages > 0;
  const startedLabel = formatBookDatePtBr(book.startedAt);
  const completedLabel = formatBookDatePtBr(book.completedAt);
  const createdLabel = formatBookDatePtBr(book.createdAt);

  const coverValidation = useMemo(
    () => validateBookCoverUrl(editCoverUrl),
    [editCoverUrl]
  );

  const openEditMode = () => {
    setEditTitle(book.title);
    setEditAuthor(book.author);
    setEditGenre(book.genre);
    setEditFormat(book.format ?? 'book');
    setEditTotalPages(String(book.totalPages));
    setEditPersonalReward(book.personalReward);
    setEditCoverUrl(book.coverUrl ?? '');
    setEditSharedWithClub(Boolean(book.sharedWithClub));
    setFormError(null);
    setPendingPagesImpactConfirm(null);
    setIsEditing(true);
  };

  const commitEdits = () => {
    const parsedPages = Math.min(10000, Math.max(1, parseInt(editTotalPages, 10) || book.totalPages));
    onUpdateBook(book.id, {
      title: editTitle.trim() || book.title,
      author: editAuthor.trim() || 'Autor desconhecido',
      genre: canonicalizeBookCategory(editGenre).slice(0, MAX_BOOK_GENRE_LENGTH),
      format: editFormat,
      totalPages: parsedPages,
      personalReward: editPersonalReward.trim(),
      coverUrl: coverValidation.normalized,
      sharedWithClub: editSharedWithClub,
    });
    setPendingPagesImpactConfirm(null);
    setFormError(null);
    setIsEditing(false);
  };

  const handleSaveEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim()) {
      setFormError('Informe o título do livro.');
      return;
    }
    if (!coverValidation.valid) {
      setFormError(coverValidation.error || 'URL de capa inválida.');
      return;
    }
    const parsedPages = parseInt(editTotalPages, 10);
    if (!Number.isFinite(parsedPages) || parsedPages < 1 || parsedPages > 10000) {
      setFormError('Informe um total de páginas entre 1 e 10.000.');
      return;
    }

    // Evaluate whether changing totalPages affects completion condition
    if (parsedPages !== book.totalPages) {
      if (book.historicalArchive) {
        commitEdits();
        return;
      }
      if (book.completionRewardClaimed) {
        setPendingPagesImpactConfirm(
          `Este livro já foi concluído. Alterar o total de páginas de ${book.totalPages} para ${parsedPages} ajustará o registro da ficha, mantendo a conclusão e a recompensa de +${GAME_CONFIG.bookRewards.completionSteps} casas intactas (sem reverter nem duplicar). Deseja confirmar?`
        );
        return;
      }
      if (parsedPages <= book.currentPage && book.currentPage > 0) {
        setPendingPagesImpactConfirm(
          `O novo total (${parsedPages} págs.) é menor ou igual à sua página atual (${book.currentPage}). Sua página atual será ajustada para ${parsedPages}/${parsedPages} (100%), mas o livro não será concluído automaticamente nem receberá +${GAME_CONFIG.bookRewards.completionSteps} casas até você confirmar a conclusão. Deseja salvar mesmo assim?`
        );
        return;
      }
    }

    commitEdits();
  };

  const isHistoricalArchive = Boolean(book.historicalArchive);
  const canDelete = !book.completionRewardClaimed && !book.epicRewardClaimed;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231B15]/65 flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="collectible-card w-full sm:max-w-3xl max-h-[93dvh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-2xl bg-[#FAF5E8] border-2 border-[#231B15] flex flex-col overflow-hidden animate-card-reveal dark:bg-[#1B221E] dark:border-[#64766B]">
        {/* Top Folio Bar */}
        <div className="relative z-20 px-4 sm:px-6 py-3.5 border-b-2 border-[#231B15] bg-[#145338] text-[#FAF5E8] flex items-center justify-between gap-3 shrink-0 dark:border-[#64766B]">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#F5CE52] truncate">
              Ficha do Livro · {isHistoricalArchive ? 'Lido (acervo histórico)' : BOOK_STATUS_LABELS[book.status]}
              {book.format === 'audiobook' ? ' · Audiolivro' : ''}
            </p>
            <h2
              id="book-sheet-title"
              className="font-display text-lg sm:text-xl font-bold truncate"
            >
              {book.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isEditing && (
              <button
                type="button"
                disabled={isReadingLocked}
                onClick={openEditMode}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] hover:bg-[#e5bd3d] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 shadow-[0_2px_0_#231B15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
              >
                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Editar detalhes</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ficha do livro"
              className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-[#231B15] hover:bg-[#F2EBD9] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:hover:bg-[#2B3630]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6">
          {isReadingLocked && (
            <div className="p-3 rounded-xl border-2 border-[#231B15] bg-[#F5CE52]/25 text-xs font-semibold text-[#231B15] dark:border-[#64766B] dark:text-[#F5EFE1]">
              Modo Leitura em andamento — pause o cronômetro para alterar detalhes ou concluir este livro.
            </div>
          )}

          {isEditing ? (
            /* ================= EDIT MODE ================= */
            <form onSubmit={handleSaveEditSubmit} className="space-y-5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#231B15]/15 dark:border-[#8FA396]/25">
                <div>
                  <h3 className="font-display text-xl font-bold text-[#231B15] dark:text-[#F5EFE1]">
                    Editar detalhes do volume
                  </h3>
                  <p className="text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                    Todas as sessões, missões épicas e recompensas vinculadas serão preservadas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setPendingPagesImpactConfirm(null);
                    setFormError(null);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#231B15]/30 bg-[#F2EBD9] text-xs font-bold text-[#231B15] hover:border-[#231B15] cursor-pointer whitespace-nowrap dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  Cancelar
                </button>
              </div>

              {/* Cover Preview + Core Identity Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                <div className="sm:col-span-4 flex flex-col items-center space-y-2.5 relative z-0 isolate">
                  <div className="w-36 sm:w-40">
                    <BookCoverArtwork
                      book={{
                        ...book,
                        title: editTitle.trim() || book.title,
                        author: editAuthor.trim() || 'Autor desconhecido',
                        genre: canonicalizeBookCategory(editGenre),
                        format: editFormat,
                        coverUrl: coverValidation.valid ? coverValidation.normalized : null,
                      }}
                      size="lg"
                      showStatusRibbon={false}
                      showProgressEdge={false}
                      onImageStatusChange={setPreviewImgStatus}
                    />
                  </div>
                  <p className="text-[11px] font-semibold text-[#554238] text-center dark:text-[#C9C0AE]">
                    Prévia da capa antes de salvar
                  </p>
                  {editCoverUrl.trim() && coverValidation.valid && previewImgStatus === 'error' && (
                    <p className="text-[11px] font-semibold text-[#b45309] text-center leading-snug dark:text-[#F7D463]">
                      Não foi possível carregar esta imagem. A estante exibirá a capa ilustrada padrão caso o link esteja indisponível.
                    </p>
                  )}
                </div>

                <div className="sm:col-span-8 space-y-3.5">
                  <div>
                    <label
                      htmlFor="edit-book-title"
                      className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
                    >
                      Título do livro
                    </label>
                    <input
                      id="edit-book-title"
                      type="text"
                      required
                      maxLength={MAX_BOOK_TITLE_LENGTH}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="edit-book-author"
                        className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
                      >
                        Autor(a)
                      </label>
                      <input
                        id="edit-book-author"
                        type="text"
                        maxLength={MAX_BOOK_AUTHOR_LENGTH}
                        value={editAuthor}
                        onChange={(e) => setEditAuthor(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-book-genre"
                        className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
                      >
                        Categoria / Gênero literário
                      </label>
                      <BookCategoryField
                        id="edit-book-genre"
                        value={editGenre}
                        onChange={setEditGenre}
                        selectClassName="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm font-medium text-[#231915] cursor-pointer dark:border-[#64766B] dark:bg-[#232C27] dark:text-[#F5EFE1]"
                        inputClassName="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm text-[#231915] dark:border-[#64766B] dark:bg-[#232C27] dark:text-[#F5EFE1]"
                        customPlaceholder="Ex.: Poesia, Teatro, Ensaio..."
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="edit-book-format"
                        className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
                      >
                        Tipo de leitura
                      </label>
                      <select
                        id="edit-book-format"
                        value={editFormat}
                        onChange={(e) => setEditFormat(e.target.value as BookFormat)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                      >
                        <option value="book">Livro físico ou e-book</option>
                        <option value="audiobook">Audiolivro</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="edit-book-pages"
                        className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
                      >
                        Total de páginas
                      </label>
                      <input
                        id="edit-book-pages"
                        type="number"
                        min={1}
                        max={10000}
                        required
                        value={editTotalPages}
                        onChange={(e) => setEditTotalPages(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm font-mono tabular-nums dark:border-[#64766B] dark:bg-[#232C27]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-book-reward"
                      className="block text-xs font-bold text-[#231915] mb-1 dark:text-[#F5EFE1]"
                    >
                      Recompensa pessoal ao concluir (opcional)
                    </label>
                    <input
                      id="edit-book-reward"
                      type="text"
                      maxLength={MAX_BOOK_REWARD_LENGTH}
                      value={editPersonalReward}
                      onChange={(e) => setEditPersonalReward(e.target.value)}
                      placeholder="Ex.: Café especial, edição ilustrada..."
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border-2 border-[#231915] bg-white text-sm dark:border-[#64766B] dark:bg-[#232C27]"
                    />
                  </div>
                </div>
              </div>

              {/* Cover Search + Manual HTTPS URL Editor */}
              <BookCoverSelector
                inputId="edit-book-cover-url"
                bookTitle={editTitle}
                bookAuthor={editAuthor}
                coverUrl={editCoverUrl}
                coverValidation={coverValidation}
                previewImageStatus={previewImgStatus}
                onChangeCoverUrl={(nextUrl) => {
                  setEditCoverUrl(nextUrl);
                  setFormError(null);
                }}
                onResetPreviewStatus={() => setPreviewImgStatus('idle')}
                disabled={isReadingLocked}
              />

              {/* Opt-in Friends & Clubs Library Sharing (privado por padrão) */}
              <div className="p-4 rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] flex items-start justify-between gap-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                <div className="space-y-0.5 min-w-0">
                  <label
                    htmlFor="edit-book-share-club"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#231B15] cursor-pointer dark:text-[#F5EFE1]"
                  >
                    <Users className="w-4 h-4 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                    <span>Compartilhar este livro com amigos e clubes</span>
                  </label>
                  <p className="text-[11px] text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                    {hasActiveClub
                      ? `Quando ativado, seus amigos conectados e integrantes ativos de "${activeClubName || 'seu clube'}" veem capa, título, autor, gênero, status, progresso e avaliação. Desative a qualquer momento para remover imediatamente.`
                      : 'Quando ativado, este livro fica visível na sua estante compartilhada para amigos conectados e também nos clubes de que você participar. Desative a qualquer momento.'}
                  </p>
                </div>
                <input
                  id="edit-book-share-club"
                  type="checkbox"
                  checked={editSharedWithClub}
                  onChange={(e) => setEditSharedWithClub(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#145338] cursor-pointer shrink-0"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border-2 border-[#D63B27] bg-[#D63B27]/10 text-xs font-bold text-[#991b1b] dark:border-[#FF8A7A] dark:text-[#FF8A7A]"
                >
                  {formError}
                </div>
              )}

              {pendingPagesImpactConfirm && (
                <div className="p-4 rounded-xl border-2 border-[#231B15] bg-[#F5CE52]/25 space-y-3 dark:border-[#64766B]">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-5 h-5 text-[#92400E] shrink-0 mt-0.5 dark:text-[#F7D463]"
                      aria-hidden="true"
                    />
                    <p className="text-xs sm:text-sm text-[#231B15] leading-relaxed font-medium dark:text-[#F5EFE1]">
                      {pendingPagesImpactConfirm}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingPagesImpactConfirm(null)}
                      className="board-button bg-[#FAF5E8] text-[#231B15] px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold cursor-pointer dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                    >
                      Voltar e revisar
                    </button>
                    <button
                      type="button"
                      onClick={commitEdits}
                      className="board-button bg-[#145338] text-[#FAF5E8] px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Confirmar e salvar
                    </button>
                  </div>
                </div>
              )}

              {!pendingPagesImpactConfirm && (
                <div className="flex flex-wrap justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="board-button bg-[#F2EBD9] text-[#231B15] px-4 py-2 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer dark:bg-[#212A25] dark:text-[#F5EFE1]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isReadingLocked || !coverValidation.valid}
                    className="board-button bg-[#145338] text-[#FAF5E8] px-5 py-2 min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>Salvar alterações</span>
                  </button>
                </div>
              )}
            </form>
          ) : (
            /* ================= READ & MANAGE MODE ================= */
            <>
              {/* Hero Identification Split */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                <div className="sm:col-span-4 flex flex-col items-center relative z-0 isolate">
                  <div className="w-40 sm:w-44">
                    <BookCoverArtwork
                      book={book}
                      size="lg"
                      showStatusRibbon
                      showRatingBadge={false}
                      showProgressEdge={false}
                    />
                  </div>
                </div>

                <div className="sm:col-span-8 space-y-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
                      <span className="text-[#145338] dark:text-[#62D39A]">
                        {BOOK_STATUS_LABELS[book.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{book.genre}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        {book.format === 'audiobook' ? (
                          <>
                            <Headphones className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                            <span>Audiolivro</span>
                          </>
                        ) : (
                          <>
                            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Livro / E-book</span>
                          </>
                        )}
                      </span>
                    </div>

                    <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#231B15] leading-tight [text-wrap:balance] dark:text-[#F5EFE1]">
                      {book.title}
                    </h3>
                    <p className="text-sm sm:text-base font-medium text-[#5C4C40] dark:text-[#C9C0AE]">
                      por <strong className="text-[#231B15] dark:text-[#F5EFE1]">{book.author}</strong>
                    </p>
                  </div>

                  {/* Dates metadata strip (clean unboxed text) */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                    {createdLabel && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                        Cadastrado em {createdLabel}
                      </span>
                    )}
                    {startedLabel && (
                      <span>Iniciado em {startedLabel}</span>
                    )}
                    {completedLabel && (
                      <span className="font-semibold text-[#145338] dark:text-[#62D39A]">
                        Concluído em {completedLabel}
                      </span>
                    )}
                  </div>

                  {/* Personal 1-5 Star Rating */}
                  <div className="pt-2 border-t border-[#231B15]/15 dark:border-[#8FA396]/25">
                    <p className="text-xs font-bold text-[#231B15] mb-2 dark:text-[#F5EFE1]">
                      Sua avaliação pessoal
                    </p>
                    <BookStarRating
                      value={book.rating ?? null}
                      disabled={isReadingLocked}
                      onChange={(nextRating: BookRating | null) =>
                        onUpdateBook(book.id, { rating: nextRating })
                      }
                    />
                  </div>

                  {/* Opt-in Per-Book Friends & Clubs Sharing Switch */}
                  <div className="pt-2.5 border-t border-[#231B15]/15 flex flex-wrap items-center justify-between gap-2.5 dark:border-[#8FA396]/25">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-bold text-[#231B15] inline-flex items-center gap-1.5 dark:text-[#F5EFE1]">
                        <Users className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                        <span>Compartilhar este livro com amigos e clubes</span>
                      </p>
                      <p className="text-[11px] text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                        {book.sharedWithClub
                          ? hasActiveClub
                            ? `Visível para seus amigos conectados e na Biblioteca de "${activeClubName || 'seu clube'}". Sua recompensa pessoal e sessões continuam privadas.`
                            : 'Visível para seus amigos conectados e pronto para aparecer em clubes quando você participar de um. Sua recompensa pessoal e sessões continuam privadas.'
                          : 'Privado na sua estante. Apenas você vê este livro (oculto para amigos e clubes).'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(book.sharedWithClub)}
                      aria-label="Compartilhar este livro com amigos e clubes"
                      disabled={isReadingLocked}
                      onClick={() =>
                        onUpdateBook(book.id, {
                          sharedWithClub: !book.sharedWithClub,
                        })
                      }
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#231B15] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] dark:border-[#64766B] ${
                        book.sharedWithClub
                          ? 'bg-[#145338] text-[#FAF5E8] shadow-[0_2px_0_#231B15] dark:shadow-[0_2px_0_#080B09]'
                          : 'bg-[#FAF5E8] text-[#231B15] hover:bg-[#F5CE52] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{book.sharedWithClub ? 'Amigos e clubes' : 'Privado'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Reading Progress & Status Section */}
              <section
                aria-label="Progresso da leitura"
                className="p-4 sm:p-5 rounded-xl border-2 border-[#231B15] bg-[#F2EBD9] space-y-4 dark:border-[#64766B] dark:bg-[#212A25]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                    {book.format === 'audiobook'
                      ? 'Progresso do audiolivro (opcional)'
                      : 'Progresso de páginas'}
                  </h4>
                  <span className="font-mono text-sm font-bold text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                    {book.format === 'audiobook'
                      ? `${pct}%`
                      : `${book.currentPage} / ${book.totalPages} págs. (${pct}%)`}
                  </span>
                </div>

                <div className="w-full h-3 rounded-full bg-[#FAF5E8] border border-[#231B15] overflow-hidden dark:bg-[#1B221E] dark:border-[#64766B]">
                  <div
                    className="h-full bg-[#145338] transition-all duration-200"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {!book.completionRewardClaimed && !isHistoricalArchive && (
                  <div className="space-y-4 pt-1">
                    {/* Quick page update controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isReadingLocked}
                        onClick={() =>
                          onUpdateBook(book.id, {
                            currentPage: Math.min(book.totalPages, book.currentPage + 10),
                          })
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-xs font-bold text-[#231B15] hover:bg-[#F5CE52] cursor-pointer disabled:opacity-50 transition-colors dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                      >
                        +10 págs
                      </button>
                      <button
                        type="button"
                        disabled={isReadingLocked}
                        onClick={() =>
                          onUpdateBook(book.id, {
                            currentPage: Math.min(book.totalPages, book.currentPage + 25),
                          })
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-xs font-bold text-[#231B15] hover:bg-[#F5CE52] cursor-pointer disabled:opacity-50 transition-colors dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
                      >
                        +25 págs
                      </button>
                      <div className="inline-flex items-center gap-1.5">
                        <label
                          htmlFor="sheet-current-page"
                          className="text-xs font-bold text-[#5C4C40] dark:text-[#C9C0AE]"
                        >
                          Página atual:
                        </label>
                        <input
                          id="sheet-current-page"
                          type="number"
                          min={0}
                          max={book.totalPages}
                          disabled={isReadingLocked}
                          value={book.currentPage}
                          onChange={(e) =>
                            onUpdateBook(book.id, {
                              currentPage: parseInt(e.target.value, 10) || 0,
                            })
                          }
                          className="w-24 min-h-[40px] px-2.5 py-1 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-xs font-mono font-bold tabular-nums text-[#231B15] dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                        />
                      </div>
                    </div>

                    {/* Status Switcher */}
                    <div>
                      <p className="text-xs font-bold text-[#231B15] mb-1.5 dark:text-[#F5EFE1]">
                        Status na estante
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            ['reading', 'Lendo'],
                            ['want_to_read', 'Quero ler'],
                            ['paused', 'Pausado'],
                          ] as const
                        ).map(([st, label]) => (
                          <button
                            key={st}
                            type="button"
                            disabled={isReadingLocked}
                            onClick={() => onUpdateBook(book.id, { status: st as BookStatus })}
                            className={`min-h-[40px] py-2 px-2 rounded-xl border-2 border-[#231B15] text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 dark:border-[#64766B] ${
                              book.status === st
                                ? 'bg-[#145338] text-[#FAF5E8]'
                                : 'bg-[#FAF5E8] text-[#231B15] hover:bg-[#F5CE52]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <p className="text-[11px] font-medium text-[#5C4C40] flex items-center gap-1.5 pt-0.5 dark:text-[#C9C0AE]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]" aria-hidden="true" />
                      <span>Páginas e status são salvos automaticamente ao alterar.</span>
                    </p>
                  </div>
                )}
              </section>

              {/* Distinct Book Completion Milestone Section */}
              <section
                aria-label="Conclusão do livro"
                className={
                  book.completionRewardClaimed
                    ? 'p-3.5 sm:p-4 rounded-xl border-2 border-[#231B15] bg-[#145338] text-[#FAF5E8] flex items-center gap-3 dark:border-[#64766B]'
                    : isHistoricalArchive
                    ? 'p-3.5 sm:p-4 rounded-xl border-2 border-[#231B15]/25 bg-[#F2EBD9] text-[#231B15] flex items-center gap-3 dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]'
                    : 'p-4 sm:p-5 rounded-xl border-2 border-[#231B15]/25 bg-[#F2EBD9] space-y-3 dark:border-[#8FA396]/35 dark:bg-[#212A25]'
                }
              >
                {book.completionRewardClaimed ? (
                  <>
                    <Award className="w-6 h-6 shrink-0 text-[#F5CE52]" aria-hidden="true" />
                    <div className="text-xs sm:text-sm">
                      <p className="font-bold">Livro Concluído!</p>
                      <p className="opacity-90">
                        Recompensa de +{GAME_CONFIG.bookRewards.completionSteps} casas creditada no tabuleiro. Você ainda pode editar detalhes, capa e avaliação livremente.
                      </p>
                    </div>
                  </>
                ) : isHistoricalArchive ? (
                  <>
                    <CheckCircle2 className="w-6 h-6 shrink-0 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                    <div className="text-xs sm:text-sm">
                      <p className="font-bold text-[#145338] dark:text-[#62D39A]">Acervo histórico · Livro já lido</p>
                      <p className="text-[#5C4C40] dark:text-[#C9C0AE]">
                        Cadastrado diretamente como Lido para compor sua estante, sem moedas, XP ou avanço no tabuleiro. Você pode editar detalhes, capa e avaliação livremente.
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start gap-2.5">
                      <Award className="w-5 h-5 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]" aria-hidden="true" />
                      <div className="space-y-0.5">
                        <h4 className="font-display text-sm sm:text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                          Terminou esta leitura?
                        </h4>
                        <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                          Encerra o livro permanentemente na estante e credita a recompensa na trilha.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isReadingLocked}
                      onClick={() => setConfirmComplete(true)}
                      className="w-full bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] border-2 border-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-[1px] active:shadow-none py-3 px-4 min-h-[44px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:border-[#231B15] dark:shadow-[0_2px_0_#080B09]"
                    >
                      <Award className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>
                        Marcar como concluído (+{GAME_CONFIG.bookRewards.completionSteps} casas)
                      </span>
                    </button>
                  </>
                )}
              </section>

              {/* Personal Reward & Linked Epics Row */}
              <div>
                <div className="p-4 rounded-xl border-2 border-[#231915]/25 bg-[#fdf9ef] space-y-1.5 dark:border-[#8FA396]/35 dark:bg-[#1E2621]">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#d63628] dark:text-[#FF8A7A]">
                    <Gift className="w-4 h-4" aria-hidden="true" />
                    <span>Recompensa pessoal</span>
                  </div>
                  {book.personalReward ? (
                    <>
                      <p className="text-sm font-semibold text-[#231915] dark:text-[#F5EFE1]">
                        {book.personalReward}
                      </p>
                      <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                        {history.personalRewardRecord?.claimed
                          ? 'Já resgatada na Sala de Troféus.'
                          : book.completionRewardClaimed
                          ? 'Desbloqueada! Visite a Sala de Troféus para resgatar.'
                          : 'Será desbloqueada ao concluir este livro.'}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                      Nenhuma recompensa pessoal definida. Use "Editar detalhes" para adicionar um mimo.
                    </p>
                  )}
                </div>
              </div>

              {/* Coleções Personalizadas na Estante (Exclusivo Premium) */}
              <section
                data-testid="book-detail-collections"
                aria-label="Coleções personalizadas do livro"
                className="p-3.5 sm:p-4 rounded-xl border-2 border-[#231B15]/20 bg-[#FFFDF6] space-y-2.5 dark:border-[#8FA396]/25 dark:bg-[#1E2621]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#231B15] dark:text-[#F5EFE1]">
                    <FolderHeart className="w-4 h-4 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                    <span>Coleções na estante</span>
                  </div>
                  {isCollectionsUnlocked ? (
                    <button
                      type="button"
                      data-testid="book-detail-quick-collection-toggle"
                      onClick={() => {
                        setShowQuickCollectionInput((prev) => !prev);
                        setQuickCollectionError(null);
                      }}
                      className="min-h-[28px] px-2.5 py-0.5 rounded-lg border border-dashed border-[#145338]/55 bg-[#FAF5E8] hover:border-[#145338] text-[#145338] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer dark:border-[#62D39A]/55 dark:bg-[#1B221E] dark:text-[#62D39A]"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>Nova lista</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F5CE52]/35 border border-[#D9910F]/45 text-[10px] font-extrabold text-[#6E4500]">
                      <Crown className="w-3 h-3" aria-hidden="true" />
                      <span>Premium</span>
                    </span>
                  )}
                </div>

                {isCollectionsUnlocked ? (
                  <div className="space-y-2">
                    {collections.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {collections.map((col) => {
                          const isInCollection = col.bookIds.includes(book.id);
                          return (
                            <button
                              key={col.id}
                              type="button"
                              data-testid={`book-detail-collection-toggle-${col.id}`}
                              aria-pressed={isInCollection}
                              onClick={() => onToggleBookCollection?.(col.id, book.id)}
                              className={`min-h-[32px] px-2.5 py-1 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                isInCollection
                                  ? 'bg-[#145338] text-[#FAF5E8] border-[#231B15] shadow-[0_1px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_1px_0_#080B09]'
                                  : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/20 hover:border-[#145338] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#8FA396]/25'
                              }`}
                            >
                              {isInCollection ? (
                                <Check className="w-3.5 h-3.5 text-[#F5CE52]" aria-hidden="true" />
                              ) : (
                                <Plus className="w-3 h-3 text-[#6B5B4E] dark:text-[#C9C0AE]" aria-hidden="true" />
                              )}
                              <span>{col.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                        Você ainda não criou nenhuma coleção personalizada. Crie uma lista para organizar este livro sem duplicá-lo na estante.
                      </p>
                    )}

                    {showQuickCollectionInput && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const result = onCreateCollection?.(quickCollectionName, {
                            initialBookId: book.id,
                          });
                          if (result && !result.ok) {
                            setQuickCollectionError(
                              result.error ?? 'Não foi possível criar a coleção.'
                            );
                            return;
                          }
                          setQuickCollectionName('');
                          setQuickCollectionError(null);
                          setShowQuickCollectionInput(false);
                        }}
                        className="flex flex-wrap items-center gap-1.5 pt-1"
                      >
                        <input
                          type="text"
                          value={quickCollectionName}
                          onChange={(e) => {
                            setQuickCollectionName(e.target.value);
                            if (quickCollectionError) setQuickCollectionError(null);
                          }}
                          maxLength={MAX_COLLECTION_NAME_LENGTH}
                          placeholder="Ex.: Clássicos de 2026"
                          aria-label="Nome da nova coleção para este livro"
                          className="flex-1 min-w-[160px] min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-xs font-medium text-[#231B15] dark:bg-[#232C27] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                        />
                        <button
                          type="submit"
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-[#145338] text-[#FAF5E8] text-xs font-bold cursor-pointer"
                        >
                          Criar e incluir
                        </button>
                        {quickCollectionError && (
                          <p className="w-full text-[11px] font-bold text-[#B83220] dark:text-[#FF8A7A]">
                            {quickCollectionError}
                          </p>
                        )}
                      </form>
                    )}
                  </div>
                ) : (
                  <div
                    data-testid="book-detail-collections-premium-lock"
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <p className="text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                      Associe este livro a uma ou mais coleções temáticas na sua estante.
                    </p>
                    <button
                      type="button"
                      onClick={() => onRequestPremium?.('library_collections', book.title)}
                      className="min-h-[32px] px-3 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e8be3e] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 dark:border-[#231B15]"
                    >
                      <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Ver no Premium</span>
                    </button>
                  </div>
                )}
              </section>

              {/* Notas de Leitura — Citações e Impressões Pessoais (Exclusivo Premium) */}
              <section
                data-testid="book-detail-reading-notes"
                aria-label="Notas de leitura"
                className="p-3.5 sm:p-4 rounded-xl border-2 border-[#231B15]/20 bg-[#FFFDF6] space-y-3 dark:border-[#8FA396]/25 dark:bg-[#1E2621]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5">
                    <Quote className="w-4 h-4 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                    <h4 className="font-display text-sm sm:text-base font-extrabold text-[#231B15] dark:text-[#F5EFE1]">
                      Notas de leitura
                    </h4>
                    {isReadingNotesUnlocked && bookNotes.length > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#F2EBD9] border border-[#231B15]/15 font-mono text-[11px] font-bold text-[#231B15] tabular-nums dark:bg-[#212A25] dark:border-[#8FA396]/25 dark:text-[#F5EFE1]">
                        {bookNotes.length}
                      </span>
                    )}
                  </div>

                  {isReadingNotesUnlocked ? (
                    <button
                      type="button"
                      data-testid="book-note-add-toggle"
                      onClick={() => {
                        if (showNoteForm && !editingNoteId) {
                          setShowNoteForm(false);
                          setNoteFormError(null);
                          return;
                        }
                        setEditingNoteId(null);
                        setNoteKind('quote');
                        setNoteText('');
                        setNotePage('');
                        setNoteFormError(null);
                        setShowNoteForm(true);
                      }}
                      className="min-h-[32px] px-3 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e8be3e] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1 shadow-[0_1.5px_0_#231B15] cursor-pointer transition-colors dark:border-[#231B15]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Nova nota</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F5CE52]/35 border border-[#D9910F]/45 text-[10px] font-extrabold text-[#6E4500]">
                      <Crown className="w-3 h-3" aria-hidden="true" />
                      <span>Exclusivo Premium</span>
                    </span>
                  )}
                </div>

                {isReadingNotesUnlocked ? (
                  <div className="space-y-3">
                    {(showNoteForm || editingNoteId !== null) && (
                      <form
                        data-testid="book-note-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const parsedPage =
                            notePage.trim() === ''
                              ? null
                              : Number.parseInt(notePage.trim(), 10);
                          const result = editingNoteId
                            ? onUpdateReadingNote?.(book.id, editingNoteId, {
                                kind: noteKind,
                                text: noteText,
                                page: Number.isFinite(parsedPage) ? parsedPage : null,
                              })
                            : onAddReadingNote?.(book.id, {
                                kind: noteKind,
                                text: noteText,
                                page: Number.isFinite(parsedPage) ? parsedPage : null,
                              });
                          if (result && !result.ok) {
                            setNoteFormError(result.error ?? 'Não foi possível salvar a nota.');
                            return;
                          }
                          setShowNoteForm(false);
                          setEditingNoteId(null);
                          setNoteText('');
                          setNotePage('');
                          setNoteFormError(null);
                        }}
                        className="rounded-xl border-2 border-[#145338]/35 bg-[#FAF5E8] p-3 space-y-2.5 dark:border-[#62D39A]/35 dark:bg-[#1B221E]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex rounded-xl border border-[#231B15]/25 bg-[#F2EBD9] p-0.5 dark:border-[#8FA396]/35 dark:bg-[#212A25]">
                            <button
                              type="button"
                              aria-pressed={noteKind === 'quote'}
                              onClick={() => setNoteKind('quote')}
                              className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                noteKind === 'quote'
                                  ? 'bg-[#145338] text-[#FAF5E8]'
                                  : 'text-[#5C4C40] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                              }`}
                            >
                              <Quote className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Citação</span>
                            </button>
                            <button
                              type="button"
                              aria-pressed={noteKind === 'impression'}
                              onClick={() => setNoteKind('impression')}
                              className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                noteKind === 'impression'
                                  ? 'bg-[#145338] text-[#FAF5E8]'
                                  : 'text-[#5C4C40] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                              }`}
                            >
                              <Feather className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Impressão</span>
                            </button>
                          </div>

                          <div className="inline-flex items-center gap-1.5">
                            <label
                              htmlFor="book-note-page-input"
                              className="text-[11px] font-bold text-[#5C4C40] dark:text-[#C9C0AE]"
                            >
                              Página (opcional):
                            </label>
                            <input
                              id="book-note-page-input"
                              data-testid="book-note-page-input"
                              type="number"
                              min={1}
                              max={99999}
                              value={notePage}
                              onChange={(e) => setNotePage(e.target.value)}
                              placeholder="Ex.: 42"
                              className="w-20 min-h-[32px] px-2 py-1 rounded-lg bg-white border border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-xs font-mono font-bold tabular-nums text-[#231B15] dark:bg-[#232C27] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                            />
                          </div>
                        </div>

                        <textarea
                          data-testid="book-note-text-input"
                          rows={3}
                          maxLength={MAX_READING_NOTE_LENGTH}
                          value={noteText}
                          onChange={(e) => {
                            setNoteText(e.target.value);
                            if (noteFormError) setNoteFormError(null);
                          }}
                          placeholder={
                            noteKind === 'quote'
                              ? 'Digite um trecho ou citação marcante deste livro...'
                              : 'Escreva suas impressões pessoais, reflexões ou comentários...'
                          }
                          className="w-full rounded-xl bg-white border border-[#231B15]/25 focus:border-[#145338] focus:outline-none p-2.5 text-xs sm:text-sm text-[#231B15] placeholder:text-[#7A6A5B] resize-y dark:bg-[#232C27] dark:border-[#8FA396]/35 dark:text-[#F5EFE1] dark:placeholder:text-[#9F9584]"
                        />

                        {noteFormError && (
                          <p className="text-[11px] font-bold text-[#B83220] dark:text-[#FF8A7A]">{noteFormError}</p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-[#6B5B4E] tabular-nums dark:text-[#C9C0AE]">
                            {noteText.length}/{MAX_READING_NOTE_LENGTH}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowNoteForm(false);
                                setEditingNoteId(null);
                                setNoteText('');
                                setNotePage('');
                                setNoteFormError(null);
                              }}
                              className="min-h-[34px] px-3 py-1 rounded-lg border border-[#231B15]/20 bg-[#F2EBD9] hover:bg-[#e7dec6] text-[#231B15] text-xs font-bold cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              data-testid="book-note-submit-btn"
                              className="min-h-[34px] px-3.5 py-1 rounded-lg bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{editingNoteId ? 'Salvar alterações' : 'Salvar nota'}</span>
                            </button>
                          </div>
                        </div>
                      </form>
                    )}

                    {bookNotes.length > 0 ? (
                      <ul className="space-y-2.5" data-testid="book-reading-notes-list">
                        {bookNotes.map((note) => {
                          const isQuote = note.kind === 'quote';
                          return (
                            <li
                              key={note.id}
                              data-testid={`book-reading-note-${note.id}`}
                              className={`rounded-xl border border-[#231B15]/16 bg-[#FAF5E8] p-3 space-y-2 border-l-4 dark:border-[#8FA396]/25 dark:bg-[#1B221E] ${
                                isQuote ? 'border-l-[#145338]' : 'border-l-[#D9910F]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${
                                      isQuote
                                        ? 'bg-[#145338]/12 text-[#145338] dark:text-[#62D39A]'
                                        : 'bg-[#F5CE52]/35 text-[#6E4500]'
                                    }`}
                                  >
                                    {isQuote ? (
                                      <Quote className="w-3 h-3" aria-hidden="true" />
                                    ) : (
                                      <Feather className="w-3 h-3" aria-hidden="true" />
                                    )}
                                    <span>{isQuote ? 'Citação' : 'Impressão'}</span>
                                  </span>
                                  {note.page != null && (
                                    <span className="px-2 py-0.5 rounded-md bg-[#F2EBD9] border border-[#231B15]/12 font-mono text-[10px] font-bold text-[#5C4C40] tabular-nums dark:bg-[#212A25] dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
                                      pág. {note.page}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-medium text-[#7A6A5B] dark:text-[#C9C0AE]">
                                    {formatBookDatePtBr(note.updatedAt || note.createdAt)}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    data-testid={`book-note-edit-${note.id}`}
                                    aria-label="Editar nota"
                                    onClick={() => {
                                      setEditingNoteId(note.id);
                                      setNoteKind(note.kind);
                                      setNoteText(note.text);
                                      setNotePage(note.page != null ? String(note.page) : '');
                                      setNoteFormError(null);
                                      setShowNoteForm(true);
                                    }}
                                    className="min-h-[28px] px-2 py-0.5 rounded-lg border border-[#231B15]/15 bg-white hover:border-[#145338] text-[11px] font-bold text-[#231B15] inline-flex items-center gap-1 cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#232C27] dark:text-[#F5EFE1]"
                                  >
                                    <Edit3 className="w-3 h-3" aria-hidden="true" />
                                    <span>Editar</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`book-note-delete-${note.id}`}
                                    aria-label="Excluir nota"
                                    onClick={() => {
                                      onDeleteReadingNote?.(book.id, note.id);
                                      if (editingNoteId === note.id) {
                                        setEditingNoteId(null);
                                        setShowNoteForm(false);
                                      }
                                    }}
                                    className="min-h-[28px] px-2 py-0.5 rounded-lg border border-[#B83220]/25 bg-white hover:border-[#B83220] text-[11px] font-bold text-[#B83220] inline-flex items-center gap-1 cursor-pointer dark:bg-[#232C27] dark:text-[#FF8A7A]"
                                  >
                                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                                    <span>Excluir</span>
                                  </button>
                                </div>
                              </div>

                              <p
                                className={`text-xs sm:text-sm text-[#231B15] whitespace-pre-line leading-relaxed dark:text-[#F5EFE1] ${
                                  isQuote ? 'italic font-serif' : 'font-normal'
                                }`}
                              >
                                {isQuote ? `“${note.text}”` : note.text}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      !showNoteForm && (
                        <p className="text-xs text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                          Nenhuma nota registrada ainda. Guarde citações favoritas (com número da página) e suas impressões pessoais sobre este livro.
                        </p>
                      )
                    )}
                  </div>
                ) : (
                  <div
                    data-testid="book-detail-notes-premium-lock"
                    className="rounded-xl border border-[#D9910F]/40 bg-[#FAF5E8] p-3 space-y-2.5 dark:bg-[#1B221E]"
                  >
                    <p className="text-xs text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                      Guarde trechos e citações marcantes (com página opcional) e suas impressões pessoais em cada livro da estante — um diário literário exclusivo do Plano Premium, sem bônus de passos ou rankings.
                    </p>
                    <button
                      type="button"
                      onClick={() => onRequestPremium?.('reading_notes', book.title)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e8be3e] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[0_1.5px_0_#231B15] cursor-pointer transition-colors dark:border-[#231B15]"
                    >
                      <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Desbloquear no Premium</span>
                    </button>
                  </div>
                )}
              </section>

              {/* Reações recebidas neste livro */}
              {(bookReactions.length > 0 || book.sharedWithClub) && (
                <section
                  data-testid="book-detail-reactions"
                  className="rounded-xl border-2 border-[#231B15]/20 bg-[#FFFDF6] p-3.5 sm:p-4 space-y-2.5 dark:border-[#8FA396]/25 dark:bg-[#1E2621]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5">
                      <Heart
                        className="w-4 h-4 fill-[#B83220] text-[#B83220] dark:text-[#FF8A7A]"
                        aria-hidden="true"
                      />
                      <h4 className="font-display text-sm sm:text-base font-bold text-[#231915] dark:text-[#F5EFE1]">
                        Reações
                      </h4>
                      {bookReactions.length > 0 && (
                        <span className="font-mono text-xs font-bold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                          {bookReactions.length}
                        </span>
                      )}
                    </div>
                    {bookReactions.length > 0 && (
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                        {bookReactions.filter((r) => r.reactionType === 'loved').length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FEE2E2] text-[#B91C1C] tabular-nums dark:bg-[#381B1B] dark:text-[#FF8A7A]">
                            <Heart className="w-3 h-3 fill-[#DC2626] text-[#DC2626] dark:text-[#FF8A7A]" aria-hidden="true" />
                            <span>
                              {bookReactions.filter((r) => r.reactionType === 'loved').length} Amei
                            </span>
                          </span>
                        )}
                        {bookReactions.filter((r) => r.reactionType === 'want_to_read').length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F5CE52]/45 text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                            <BookmarkPlus className="w-3 h-3 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                            <span>
                              {bookReactions.filter((r) => r.reactionType === 'want_to_read').length} Quero!
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {bookReactions.length === 0 ? (
                    <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                      Visível para amigos e clubes. As reações aparecem aqui.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#231915]/10 dark:divide-[#8FA396]/25">
                      {bookReactions.map((reaction) => {
                        const isWant = reaction.reactionType === 'want_to_read';
                        const dateLabel = formatBookDatePtBr(reaction.createdAt);
                        return (
                          <li
                            key={reaction.id}
                            data-testid={`book-detail-reaction-item-${reaction.id}`}
                            className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <PawnAvatar
                                pawnId={reaction.reactorPawnId}
                                outlineColor={reaction.reactorColorHex ?? undefined}
                                size="sm"
                              />
                              <p className="text-xs sm:text-[13px] text-[#231915] truncate dark:text-[#F5EFE1]">
                                <strong className="font-bold">
                                  {reaction.reactorNickname}
                                </strong>{' '}
                                <span className="text-[#554238] dark:text-[#C9C0AE]">
                                  {isWant ? 'quer ler' : 'curtiu'}
                                </span>
                                {dateLabel && (
                                  <span className="text-[11px] text-[#7A6A5B] tabular-nums dark:text-[#C9C0AE]">
                                    {' '}· {dateLabel}
                                  </span>
                                )}
                              </p>
                            </div>

                            <span
                              aria-hidden="true"
                              className={`shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg border ${
                                isWant
                                  ? 'border-[#231B15]/20 bg-[#F5CE52]/40 text-[#145338] dark:border-[#8FA396]/25 dark:text-[#62D39A]'
                                  : 'border-[#B83220]/25 bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#381B1B] dark:text-[#FF8A7A]'
                              }`}
                            >
                              {isWant ? (
                                <BookmarkPlus className="w-3.5 h-3.5" />
                              ) : (
                                <Heart className="w-3.5 h-3.5 fill-[#DC2626] text-[#DC2626] dark:text-[#FF8A7A]" />
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}

              {/* Reading History Section */}
              <section
                aria-label="Histórico de leituras do livro"
                className="p-4 sm:p-5 rounded-xl border-2 border-[#231915]/25 bg-[#fdf9ef] space-y-3 dark:border-[#8FA396]/35 dark:bg-[#1E2621]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFullHistory((v) => !v)}
                    className="inline-flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d63628] rounded"
                  >
                    <History className="w-4 h-4 text-[#554238] dark:text-[#C9C0AE]" aria-hidden="true" />
                    <h4 className="font-display text-base font-bold text-[#231915] dark:text-[#F5EFE1]">
                      Histórico de leitura vinculado
                    </h4>
                  </button>
                  <div className="text-xs text-[#554238] font-mono tabular-nums dark:text-[#C9C0AE]">
                    {history.linkedSessions.length}{' '}
                    {history.linkedSessions.length === 1 ? 'sessão' : 'sessões'}
                    {history.totalEffectiveMinutes > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <strong className="text-[#231915] dark:text-[#F5EFE1]">
                          {history.totalEffectiveMinutes} min lidos
                        </strong>
                      </>
                    )}
                  </div>
                </div>

                {showFullHistory && (
                  <div className="space-y-3">
                    {history.activeLinkedSession && (
                      <div className="p-3 rounded-lg border border-[#187a4e]/40 bg-[#ecfdf5] text-xs text-[#14532d] dark:border-[#62D39A]/40 dark:bg-[#163326]">
                        <strong>Sessão em andamento vinculada:</strong>{' '}
                        {isFreeReadingMission(history.activeLinkedSession)
                          ? 'Leitura Livre'
                          : history.activeLinkedSession.title}{' '}
                        ({history.activeLinkedSession.status === 'paused' ? 'Pausada' : 'Em andamento'})
                      </div>
                    )}

                    {history.linkedSessions.length === 0 ? (
                      <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
                        Ainda não há sessões da Roleta ou de Leitura Livre vinculadas a este livro. Selecione este volume ao iniciar sua próxima leitura para registrar o tempo aqui.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[#231915]/10 dark:divide-[#8FA396]/25">
                        {history.linkedSessions.slice(0, 8).map((sess) => {
                          const isFree = isFreeReadingMission(sess);
                          const minutes = sess.sessionIntegrity
                            ? Math.round(sess.sessionIntegrity.effectiveElapsedMs / 60_000)
                            : sess.durationMinutes;
                          const dateText = formatBookDatePtBr(sess.completedAt || sess.createdAt);
                          return (
                            <li
                              key={sess.id}
                              className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                                  {isFree ? 'Leitura Livre' : sess.title}
                                  {sess.isDemoMode ? ' (Demo)' : ''}
                                </p>
                                <p className="text-[#554238] dark:text-[#C9C0AE]">
                                  {dateText || 'Sessão registrada'}
                                  <span aria-hidden="true"> · </span>
                                  <span className="inline-flex items-center gap-0.5 font-mono tabular-nums">
                                    <Clock className="w-3 h-3" aria-hidden="true" />
                                    {minutes} min
                                  </span>
                                </p>
                              </div>
                              <span className="font-mono font-bold text-[#187a4e] tabular-nums dark:text-[#62D39A]">
                                +{sess.rewardSteps} {sess.rewardSteps === 1 ? 'casa' : 'casas'}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {history.rewardLedgerEntries.length > 0 && (
                      <div className="pt-2 border-t border-[#231915]/10 space-y-1 dark:border-[#8FA396]/25">
                        <p className="text-[11px] font-bold text-[#554238] dark:text-[#C9C0AE]">
                          Registros de conquista e avanços ligados ao volume
                        </p>
                        <ul className="space-y-1">
                          {history.rewardLedgerEntries.slice(0, 5).map((entry) => (
                            <li
                              key={entry.id}
                              className="text-xs text-[#554238] flex items-center justify-between gap-2 dark:text-[#C9C0AE]"
                            >
                              <span className="truncate">{entry.title}</span>
                              <span className="font-mono font-bold text-[#231915] tabular-nums shrink-0 dark:text-[#F5EFE1]">
                                +{entry.stepsAwarded}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Footer Actions: Edit & Delete */}
              <div className="pt-2 border-t border-[#231B15]/15 flex flex-wrap items-center justify-between gap-3 dark:border-[#8FA396]/25">
                {canDelete ? (
                  <button
                    type="button"
                    disabled={isReadingLocked}
                    onClick={() => setConfirmDelete(true)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl border-2 border-[#D63B27]/45 bg-[#FAF5E8] hover:bg-[#D63B27]/10 text-xs font-bold text-[#D63B27] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors dark:bg-[#1B221E] dark:text-[#FF8A7A]"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Remover livro</span>
                  </button>
                ) : (
                  <p className="text-[11px] text-[#5C4C40] dark:text-[#C9C0AE]">
                    Livros concluídos ou com recompensa épica são preservados no histórico da expedição.
                  </p>
                )}

                <button
                  type="button"
                  disabled={isReadingLocked}
                  onClick={openEditMode}
                  className="board-button bg-[#F2EBD9] text-[#231B15] px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Editar detalhes e capa</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Confirm Complete Book Dialog */}
      {confirmComplete && !book.completionRewardClaimed && (
        <div
          className="fixed inset-0 z-[60] bg-[#231B15]/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-complete-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setConfirmComplete(false);
            }
          }}
        >
          <div className="rounded-2xl max-w-md w-full p-5 sm:p-6 bg-[#FAF5E8] border-2 border-[#231B15] shadow-[0_6px_0_#231B15] space-y-4 dark:bg-[#1B221E] dark:border-[#64766B] dark:shadow-[0_6px_0_#080B09]">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#145338] dark:text-[#62D39A]">
              <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Conclusão permanente · +{GAME_CONFIG.bookRewards.completionSteps} casas na trilha
              </span>
            </div>

            <h3
              id="confirm-complete-title"
              className="font-display text-xl font-bold text-[#231B15] leading-snug dark:text-[#F5EFE1]"
            >
              Confirmar conclusão de "{book.title}"?
            </h3>

            {hasRemainingPages && (
              <div
                role="alert"
                className="p-3 rounded-xl border-2 border-[#D63B27]/50 bg-[#D63B27]/10 text-[#231B15] flex items-start gap-2.5 text-xs sm:text-sm dark:text-[#F5EFE1]"
              >
                <AlertTriangle className="w-4 h-4 text-[#D63B27] shrink-0 mt-0.5 dark:text-[#FF8A7A]" aria-hidden="true" />
                <div className="space-y-1 leading-relaxed">
                  <p className="font-bold">
                    {book.format === 'audiobook'
                      ? `O progresso registrado ainda está em ${pct}%.`
                      : `Ainda faltam ${remainingPages} ${remainingPages === 1 ? 'página' : 'páginas'} (${book.currentPage}/${book.totalPages} págs. · ${pct}%).`}
                  </p>
                  <p className="text-[#554238] text-xs dark:text-[#C9C0AE]">
                    Se você só queria atualizar a página ou o status, toque em "Cancelar" — suas alterações já estão salvas.
                  </p>
                </div>
              </div>
            )}

            <div className="p-3.5 rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] space-y-2 text-xs sm:text-sm text-[#231B15] dark:border-[#8FA396]/25 dark:bg-[#212A25] dark:text-[#F5EFE1]">
              <div className="flex items-start gap-2">
                <Award className="w-4 h-4 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]" aria-hidden="true" />
                <span>
                  Avança <strong>+{GAME_CONFIG.bookRewards.completionSteps} casas</strong> na trilha da expedição.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Gift className="w-4 h-4 text-[#D63B27] shrink-0 mt-0.5 dark:text-[#FF8A7A]" aria-hidden="true" />
                <span>
                  {book.personalReward.trim()
                    ? `Desbloqueia sua recompensa pessoal: "${book.personalReward.trim()}".`
                    : 'Desbloqueia eventual recompensa pessoal vinculada na Sala de Troféus.'}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
              Esta ação marca o livro como finalizado permanentemente para proteger o histórico de avanços.
            </p>

            <div className="flex flex-wrap justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmComplete(false)}
                className="bg-[#F2EBD9] hover:bg-[#e7dec6] text-[#231B15] border-2 border-[#231B15] px-4 py-2 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer transition-colors dark:bg-[#212A25] dark:text-[#F5EFE1] dark:border-[#64766B]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmComplete(false);
                  onCompleteBook(book.id);
                }}
                className="bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] border-2 border-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-[1px] active:shadow-none px-5 py-2 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer transition-colors dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]"
              >
                Confirmar conclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Book Dialog */}
      {confirmDelete && canDelete && (
        <div
          className="fixed inset-0 z-[60] bg-[#231B15]/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
        >
          <div className="rounded-2xl max-w-md w-full p-5 sm:p-6 bg-[#FAF5E8] border-2 border-[#231B15] shadow-[0_6px_0_#231B15] space-y-4 dark:bg-[#1B221E] dark:border-[#64766B] dark:shadow-[0_6px_0_#080B09]">
            <p className="text-xs font-bold text-[#D63B27] dark:text-[#FF8A7A]">Remover da estante</p>
            <h3
              id="confirm-delete-title"
              className="font-display text-xl font-bold text-[#231B15] dark:text-[#F5EFE1]"
            >
              Remover "{book.title}"?
            </h3>
            <p className="text-sm text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
              O volume será retirado da sua biblioteca e eventual carta épica ativa voltará para o estado aceito. Deseja continuar?
            </p>
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="board-button bg-[#F2EBD9] text-[#231B15] px-4 py-2 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer dark:bg-[#212A25] dark:text-[#F5EFE1]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false);
                  onDeleteBook(book.id);
                  onClose();
                }}
                className="board-button bg-[#D63B27] text-[#FAF5E8] px-5 py-2 min-h-[44px] rounded-xl text-sm font-bold cursor-pointer"
              >
                Remover Livro
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
