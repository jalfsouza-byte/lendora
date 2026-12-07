import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BookMarked,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  Crown,
  FolderHeart,
  Headphones,
  Heart,
  LayoutGrid,
  List,
  Lock,
  PauseCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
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
  SUGGESTED_SHELF_COLLECTIONS,
  type BookReadingNote,
  type ReadingNoteKind,
  type ShelfCollection,
} from '@/src/engine/libraryPremiumExtras';
import {
  canUseShelfCollections,
  type PremiumFeatureKey,
  type UserPlanTier,
} from '@/src/types/plan';
import { BookCategoryField } from './library/BookCategoryField';
import { BookCoverArtwork } from './library/BookCoverArtwork';
import { BookCoverSelector } from './library/BookCoverSelector';
import { BookDetailSheet, type BookUpdatePatch } from './library/BookDetailSheet';
import { BookListView } from './library/BookListView';
import { BookshelfGrid } from './library/BookshelfGrid';
import { BookStarRating } from './library/BookStarRating';
import {
  LIBRARY_SORT_OPTIONS,
  canonicalizeBookCategory,
  filterAndSortBooks,
  getLibraryCategoryFilterOptions,
  isFavoriteBook,
  isPausedBook,
  type LibrarySortOption,
  type LibraryTabFilter,
  type LibraryViewMode,
} from './library/bookVisuals';

export interface AddBookFormInput {
  title: string;
  author: string;
  genre: string;
  totalPages: number;
  status: BookStatus;
  personalReward: string;
  epicMissionId?: string;
  format?: BookFormat;
  coverUrl?: string | null;
  rating?: BookRating | null;
  sharedWithClub?: boolean;
}

interface LibraryViewProps {
  books: Book[];
  epicMissions: EpicMission[];
  missionHistory: ActiveMission[];
  activeMission: ActiveMission | null;
  personalRewards: PersonalRewardRecord[];
  rewardLedger: RewardLedgerEntry[];
  adventureLog: AdventureLogEntry[];
  isReadingLocked: boolean;
  hasActiveClub?: boolean;
  activeClubName?: string | null;
  bookReactionsByBookId?: Record<string, SocialReaction[]>;
  initialOpenedBookId?: string | null;
  onClearInitialOpenedBookId?: () => void;
  defaultFiltersExpanded?: boolean;
  initialStatusFilter?: LibraryTabFilter;
  initialCategoryFilter?: string;
  initialFormatFilter?: 'all' | BookFormat;
  initialSharedOnly?: boolean;
  initialSearchQuery?: string;
  initialSortBy?: LibrarySortOption;
  initialCollectionFilter?: string;
  planTier?: UserPlanTier;
  collections?: ShelfCollection[];
  bookNotesByBookId?: Record<string, BookReadingNote[]>;
  onCreateCollection?: (
    name: string,
    options?: { initialBookId?: string }
  ) => { ok: boolean; error?: string } | void;
  onRenameCollection?: (
    collectionId: string,
    name: string
  ) => { ok: boolean; error?: string } | void;
  onDeleteCollection?: (collectionId: string) => void;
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
  onAddBook: (input: AddBookFormInput) => void;
  onUpdateBook: (bookId: string, patch: BookUpdatePatch) => void;
  onCompleteBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
}

const STATUS_TABS: Array<{
  key: LibraryTabFilter;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  { key: 'all', label: 'Tudo', icon: BookMarked },
  { key: 'reading', label: 'Lendo', icon: BookOpen },
  { key: 'favorites', label: 'Favoritos', icon: Heart },
  { key: 'want_to_read', label: 'Quero ler', icon: Bookmark },
  { key: 'completed', label: 'Concluídos', icon: CheckCircle2 },
  { key: 'paused', label: 'Pausados', icon: PauseCircle },
];

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  epicMissions,
  missionHistory,
  activeMission,
  personalRewards,
  rewardLedger,
  adventureLog,
  isReadingLocked,
  hasActiveClub = false,
  activeClubName = null,
  bookReactionsByBookId = {},
  initialOpenedBookId = null,
  onClearInitialOpenedBookId,
  defaultFiltersExpanded = false,
  initialStatusFilter = 'all',
  initialCategoryFilter = 'all',
  initialFormatFilter = 'all',
  initialSharedOnly = false,
  initialSearchQuery = '',
  initialSortBy = 'updated_desc',
  initialCollectionFilter = 'all',
  planTier = 'free',
  collections = [],
  bookNotesByBookId = {},
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onToggleBookCollection,
  onAddReadingNote,
  onUpdateReadingNote,
  onDeleteReadingNote,
  onRequestPremium,
  onAddBook,
  onUpdateBook,
  onCompleteBook,
  onDeleteBook,
}) => {
  const [viewMode, setViewMode] = useState<LibraryViewMode>('shelf');
  const [filtersExpanded, setFiltersExpanded] = useState(defaultFiltersExpanded);
  const [statusFilter, setStatusFilter] = useState<LibraryTabFilter>(initialStatusFilter);
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter);
  const [formatFilter, setFormatFilter] = useState<'all' | BookFormat>(initialFormatFilter);
  const [sharedOnly, setSharedOnly] = useState<boolean>(initialSharedOnly);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [sortBy, setSortBy] = useState<LibrarySortOption>(initialSortBy);
  const [collectionFilter, setCollectionFilter] = useState<string>(initialCollectionFilter);
  const [openedBookId, setOpenedBookId] = useState<string | null>(initialOpenedBookId);
  const [showAddForm, setShowAddForm] = useState(false);

  // Premium shelf collections inline form state
  const isPremiumCollectionsUnlocked = canUseShelfCollections(planTier);
  const [showCreateCollectionForm, setShowCreateCollectionForm] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [collectionFormError, setCollectionFormError] = useState<string | null>(null);
  const [renamingCollectionId, setRenamingCollectionId] = useState<string | null>(null);
  const [renameCollectionInput, setRenameCollectionInput] = useState('');
  const [renameCollectionError, setRenameCollectionError] = useState<string | null>(null);
  const [confirmDeleteCollectionId, setConfirmDeleteCollectionId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialOpenedBookId) return;
    if (books.some((b) => b.id === initialOpenedBookId)) {
      setOpenedBookId(initialOpenedBookId);
    }
    onClearInitialOpenedBookId?.();
  }, [initialOpenedBookId, books, onClearInitialOpenedBookId]);

  // Add Book modal state
  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [newGenre, setNewGenre] = useState('');
  const [newFormat, setNewFormat] = useState<BookFormat>('book');
  const [newTotalPages, setNewTotalPages] = useState('250');
  const [newStatus, setNewStatus] = useState<BookStatus>('reading');
  const [newReward, setNewReward] = useState('');
  const [newEpicMissionId, setNewEpicMissionId] = useState('');
  const [newCoverUrl, setNewCoverUrl] = useState('');
  const [newRating, setNewRating] = useState<BookRating | null>(null);
  const [newSharedWithClub, setNewSharedWithClub] = useState(false);
  const [addPreviewStatus, setAddPreviewStatus] = useState<'idle' | 'loaded' | 'error'>('idle');
  const [addFormError, setAddFormError] = useState<string | null>(null);

  const counts = useMemo(() => {
    let reading = 0;
    let favorites = 0;
    let wantToRead = 0;
    let completed = 0;
    let paused = 0;
    let rated = 0;
    let shared = 0;
    let audiobooks = 0;
    let readingBooks = 0;
    for (const book of books) {
      if (book.status === 'reading') reading += 1;
      else if (book.status === 'want_to_read') wantToRead += 1;
      else if (book.status === 'completed') completed += 1;
      if (isPausedBook(book)) paused += 1;
      if (isFavoriteBook(book)) favorites += 1;
      if (book.rating != null) rated += 1;
      if (book.sharedWithClub) shared += 1;
      if ((book.format ?? 'book') === 'audiobook') audiobooks += 1;
      else readingBooks += 1;
    }
    return {
      all: books.length,
      reading,
      favorites,
      want_to_read: wantToRead,
      completed,
      paused,
      rated,
      shared,
      audiobooks,
      readingBooks,
    };
  }, [books]);

  const categoryFilterOptions = useMemo(
    () => getLibraryCategoryFilterOptions(books),
    [books]
  );

  const bookIdsSet = useMemo(() => new Set(books.map((b) => b.id)), [books]);

  const activeCollection = useMemo(() => {
    if (!isPremiumCollectionsUnlocked || collectionFilter === 'all') return null;
    return collections.find((col) => col.id === collectionFilter) ?? null;
  }, [isPremiumCollectionsUnlocked, collectionFilter, collections]);

  const filteredBooks = useMemo(() => {
    const baseFiltered = filterAndSortBooks(books, {
      statusFilter,
      categoryFilter,
      formatFilter,
      sharedOnly,
      searchQuery,
      sortBy,
    });
    if (!activeCollection) return baseFiltered;
    const allowedIds = new Set(activeCollection.bookIds);
    return baseFiltered.filter((book) => allowedIds.has(book.id));
  }, [
    books,
    statusFilter,
    categoryFilter,
    formatFilter,
    sharedOnly,
    searchQuery,
    sortBy,
    activeCollection,
  ]);

  const openedBook = useMemo(
    () => (openedBookId ? books.find((b) => b.id === openedBookId) ?? null : null),
    [books, openedBookId]
  );

  const linkableEpicMissions = useMemo(
    () => epicMissions.filter((m) => m.status === 'active'),
    [epicMissions]
  );

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (formatFilter !== 'all' ? 1 : 0) +
    (sharedOnly ? 1 : 0) +
    (activeCollection ? 1 : 0) +
    (searchQuery.trim().length > 0 ? 1 : 0);

  const hasCustomSort = sortBy !== 'updated_desc';
  const hasActiveFilters = activeFilterCount > 0;
  const hasActiveFilterOrSort = hasActiveFilters || hasCustomSort;

  const coverCheck = useMemo(() => validateBookCoverUrl(newCoverUrl), [newCoverUrl]);

  const previewBook = useMemo(() => {
    const parsedPages = Math.max(1, Number.parseInt(newTotalPages, 10) || 250);
    const isHistorical = newStatus === 'completed';
    return {
      id: 'preview_new_book',
      title: newTitle.trim() || 'Novo volume da estante',
      author: newAuthor.trim() || 'Autor desconhecido',
      genre: canonicalizeBookCategory(newGenre),
      format: newFormat,
      status: newStatus,
      currentPage: isHistorical ? parsedPages : 0,
      totalPages: parsedPages,
      completionRewardClaimed: false,
      historicalArchive: isHistorical || undefined,
      coverUrl: coverCheck.valid ? coverCheck.normalized : null,
      rating: newRating,
    };
  }, [newTitle, newAuthor, newGenre, newFormat, newStatus, newTotalPages, coverCheck, newRating]);

  useEffect(() => {
    if (!showAddForm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddForm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddForm]);

  const resetAddForm = () => {
    setNewTitle('');
    setNewAuthor('');
    setNewGenre('');
    setNewFormat('book');
    setNewTotalPages('250');
    setNewStatus('reading');
    setNewReward('');
    setNewEpicMissionId('');
    setNewCoverUrl('');
    setNewRating(null);
    setNewSharedWithClub(false);
    setAddPreviewStatus('idle');
    setAddFormError(null);
  };

  const handleOpenAddModal = () => {
    if (isReadingLocked) return;
    resetAddForm();
    setShowAddForm(true);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAddFormError(null);

    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      setAddFormError('Informe o título do livro para colocá-lo na estante.');
      return;
    }

    const parsedPages = Number.parseInt(newTotalPages, 10);
    if (!Number.isFinite(parsedPages) || parsedPages < 1 || parsedPages > 10000) {
      setAddFormError('Informe um total de páginas válido (entre 1 e 10.000).');
      return;
    }

    if (!coverCheck.valid) {
      setAddFormError(coverCheck.error || 'URL de capa inválida.');
      return;
    }

    const isHistoricalCompleted = newStatus === 'completed';
    onAddBook({
      title: trimmedTitle.slice(0, MAX_BOOK_TITLE_LENGTH),
      author: newAuthor.trim().slice(0, MAX_BOOK_AUTHOR_LENGTH) || 'Autor desconhecido',
      genre: canonicalizeBookCategory(newGenre).slice(0, MAX_BOOK_GENRE_LENGTH),
      totalPages: parsedPages,
      status: newStatus,
      personalReward: isHistoricalCompleted
        ? ''
        : newReward.trim().slice(0, MAX_BOOK_REWARD_LENGTH),
      epicMissionId: isHistoricalCompleted ? undefined : newEpicMissionId || undefined,
      format: newFormat,
      coverUrl: coverCheck.normalized,
      rating: newRating,
      sharedWithClub: newSharedWithClub,
    });

    resetAddForm();
    setShowAddForm(false);
  };

  const handleClearFilters = () => {
    setStatusFilter('all');
    setCategoryFilter('all');
    setFormatFilter('all');
    setSharedOnly(false);
    setCollectionFilter('all');
    setSearchQuery('');
  };

  const handleSubmitCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPremiumCollectionsUnlocked) {
      onRequestPremium?.('library_collections');
      return;
    }
    const result = onCreateCollection?.(newCollectionName);
    if (result && !result.ok) {
      setCollectionFormError(result.error ?? 'Não foi possível criar a coleção.');
      return;
    }
    setNewCollectionName('');
    setCollectionFormError(null);
    setShowCreateCollectionForm(false);
  };

  const handleStartRenameCollection = (col: ShelfCollection) => {
    setRenamingCollectionId(col.id);
    setRenameCollectionInput(col.name);
    setRenameCollectionError(null);
    setConfirmDeleteCollectionId(null);
  };

  const handleSubmitRenameCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingCollectionId) return;
    const result = onRenameCollection?.(renamingCollectionId, renameCollectionInput);
    if (result && !result.ok) {
      setRenameCollectionError(result.error ?? 'Não foi possível renomear a coleção.');
      return;
    }
    setRenamingCollectionId(null);
    setRenameCollectionInput('');
    setRenameCollectionError(null);
  };

  const handleConfirmDeleteCollection = (collectionId: string) => {
    onDeleteCollection?.(collectionId);
    if (collectionFilter === collectionId) {
      setCollectionFilter('all');
    }
    setConfirmDeleteCollectionId(null);
    setRenamingCollectionId(null);
  };

  const activeStatusLabel = useMemo(
    () => STATUS_TABS.find((t) => t.key === statusFilter)?.label ?? 'Tudo',
    [statusFilter]
  );

  const activeFilterSummaryParts = useMemo(() => {
    const parts: string[] = [];
    if (statusFilter !== 'all') parts.push(activeStatusLabel);
    if (formatFilter === 'book') parts.push('Livro');
    else if (formatFilter === 'audiobook') parts.push('Audiolivro');
    if (categoryFilter !== 'all') parts.push(categoryFilter);
    if (sharedOnly) parts.push('Compartilhados com amigos e clubes');
    if (activeCollection) parts.push(`Coleção: ${activeCollection.name}`);
    if (searchQuery.trim()) parts.push(`"${searchQuery.trim()}"`);
    return parts;
  }, [
    statusFilter,
    activeStatusLabel,
    formatFilter,
    categoryFilter,
    sharedOnly,
    activeCollection,
    searchQuery,
  ]);

  return (
    <div className="min-h-full bg-[#FAF5E8] text-[#231B15] overflow-x-clip dark:bg-[#121714] dark:text-[#F5EFE1]">
      <div className="max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-24 sm:pb-20 lg:pb-14 space-y-3 sm:space-y-4">
      {/* Cabeçalho Compacto da Estante */}
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
            <h2 className="font-display text-lg sm:text-2xl font-extrabold text-[#231B15] tracking-tight leading-tight dark:text-[#F5EFE1]">
              Biblioteca de Lendora
            </h2>
            {books.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#5C4C40] font-medium dark:text-[#C9C0AE]">
                <span>
                  <strong className="font-mono text-[#B83220] tabular-nums dark:text-[#FF8A7A]">{counts.reading}</strong> lendo
                </span>
                <span className="text-[#9A8B7A]" aria-hidden="true">·</span>
                <span>
                  <strong className="font-mono text-[#1A4D38] tabular-nums dark:text-[#62D39A]">{counts.completed}</strong>{' '}
                  {counts.completed === 1 ? 'concluído' : 'concluídos'}
                </span>
                {counts.shared > 0 && (
                  <>
                    <span className="text-[#9A8B7A]" aria-hidden="true">·</span>
                    <span
                      title="Livros compartilhados com amigos e clubes"
                      className="inline-flex items-center gap-1 text-[#1A4D38] dark:text-[#62D39A]"
                    >
                      <Users className="w-3 h-3" aria-hidden="true" />
                      <strong className="font-mono tabular-nums">{counts.shared}</strong>{' '}
                      {counts.shared === 1 ? 'compartilhado' : 'compartilhados'}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            disabled={isReadingLocked}
            className="board-button inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
            <span>Cadastrar Livro</span>
          </button>
        </div>

        {isReadingLocked && (
          <div className="flex items-start gap-2 rounded-xl border border-[#D9910F]/45 bg-[#F5CE52]/20 px-3 py-2 text-xs text-[#5E3B00]">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#8A5A00] dark:text-[#F7D463]" aria-hidden="true" />
            <span>
              <strong>Modo Leitura em andamento:</strong> você pode consultar sua estante e abrir fichas livremente. Pause ou conclua a sessão ativa para cadastrar ou editar livros.
            </span>
          </div>
        )}
      </header>

      {/* Quadro Enxuto em 2 Linhas (Linha 1: Busca + Limpar/Filtrar -> Linha 2: Abas + Contagem + Exibir/Ordenar) */}
      {books.length > 0 && (
        <section
          data-testid="library-controls-bar"
          aria-label="Organização da biblioteca"
          className="rounded-2xl bg-[#F2EBD9] border-2 border-[#231B15]/20 shadow-[0_2px_0_rgba(35,27,21,0.10)] overflow-hidden dark:bg-[#212A25] dark:border-[#8FA396]/25"
        >
          {/* Linha 1: Busca ampla + Ação compacta de limpar filtros (quando ativo) + Botão Filtrar */}
          <div
            data-testid="library-top-toolbar"
            className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2"
          >
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[#6B5B4E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#C9C0AE]"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="library-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar na sua estante..."
                aria-label="Buscar na sua estante por título ou autor"
                className="w-full min-h-[38px] sm:min-h-[40px] pl-9 pr-8 py-1.5 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/18 focus:border-[#1A4D38] focus:outline-none text-xs sm:text-sm font-medium text-[#231B15] placeholder:text-[#7A6A5B] dark:bg-[#1B221E] dark:border-[#8FA396]/25 dark:text-[#F5EFE1] dark:placeholder:text-[#9F9584]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#5C4C40] hover:text-[#231B15] hover:bg-[#F2EBD9] cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1] dark:hover:bg-[#2B3630]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                data-testid="library-clear-filters-inline"
                onClick={handleClearFilters}
                aria-label="Limpar filtros ativos"
                title={
                  activeFilterSummaryParts.length > 0
                    ? `Limpar filtros: ${activeFilterSummaryParts.join(' · ')}`
                    : 'Limpar filtros'
                }
                className="min-h-[38px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl border border-[#B83220]/35 bg-[#FAF5E8] hover:border-[#B83220] text-[#B83220] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] dark:bg-[#1B221E] dark:text-[#FF8A7A]"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Limpar filtros</span>
              </button>
            )}

            <button
              type="button"
              data-testid="library-filters-toggle"
              aria-expanded={filtersExpanded}
              aria-controls="library-filters-panel"
              aria-label={filtersExpanded ? 'Recolher filtros da estante' : 'Expandir filtros da estante'}
              onClick={() => setFiltersExpanded((prev) => !prev)}
              className={`min-h-[38px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-xl border-2 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4D38] ${
                hasActiveFilterOrSort
                  ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#231B15] shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]'
                  : filtersExpanded
                    ? 'bg-[#FAF5E8] text-[#231B15] border-[#231B15] shadow-[0_2px_0_#231B15] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]'
                    : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/18 hover:border-[#231B15] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#8FA396]/25'
              }`}
            >
              <SlidersHorizontal
                className={`w-3.5 h-3.5 shrink-0 ${
                  hasActiveFilterOrSort ? 'text-[#F5CE52]' : 'text-[#1A4D38] dark:text-[#62D39A]'
                }`}
                aria-hidden="true"
              />
              <span>Filtrar</span>
              {hasActiveFilterOrSort && (
                <span
                  data-testid="library-active-filters-indicator"
                  aria-label={
                    activeFilterCount > 0
                      ? `${activeFilterCount} ${activeFilterCount === 1 ? 'filtro ativo' : 'filtros ativos'}`
                      : 'Ordenação personalizada ativa'
                  }
                  className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#F5CE52] text-[#231B15] font-mono text-[10px] font-extrabold leading-none tabular-nums"
                >
                  {activeFilterCount > 0 ? activeFilterCount : '•'}
                </span>
              )}
            </button>
          </div>

          {/* Painel de Filtros Avançados (recolhido por padrão — ponto único de categoria, formato e compartilhamento opt-in) */}
          {filtersExpanded && (
            <div
              id="library-filters-panel"
              data-testid="library-filters-panel"
              className="border-t border-[#231B15]/14 bg-[#FAF5E8]/80 px-2.5 sm:px-3.5 py-2.5 dark:border-[#8FA396]/25 dark:bg-[#1B221E]/80"
            >
              <div
                data-testid="library-filter-controls"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_auto_auto] gap-2 items-center"
              >
                <div className="relative min-w-0">
                  <label htmlFor="library-category-select" className="sr-only">
                    Filtrar biblioteca por categoria
                  </label>
                  <Tag
                    className="w-3.5 h-3.5 text-[#6B5B4E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#C9C0AE]"
                    aria-hidden="true"
                  />
                  <select
                    id="library-category-select"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full min-h-[38px] appearance-none pl-9 pr-7 py-1.5 rounded-xl bg-[#FAF5E8] border border-[#231B15]/22 focus:border-[#1A4D38] focus:outline-none text-xs sm:text-[13px] font-semibold text-[#231B15] truncate cursor-pointer dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                  >
                    <option value="all">Todas as categorias</option>
                    {categoryFilterOptions.map((opt) => (
                      <option key={opt.key} value={opt.label}>
                        {opt.count > 0 ? `${opt.label} (${opt.count})` : opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-3.5 h-3.5 text-[#5C4C40] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#C9C0AE]"
                    aria-hidden="true"
                  />
                </div>

                {/* Controle único de Formato (Todos / Livro / Audiolivro) */}
                <div
                  data-testid="library-format-filter"
                  role="group"
                  aria-label="Filtrar por formato"
                  className="inline-flex items-center rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/75 p-0.5 shrink-0 dark:border-[#8FA396]/25 dark:bg-[#212A25]/75"
                >
                  {(
                    [
                      { key: 'all', label: 'Todos', count: counts.all },
                      { key: 'book', label: 'Livro', count: counts.readingBooks },
                      { key: 'audiobook', label: 'Audiolivro', count: counts.audiobooks },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      data-testid={`library-format-option-${opt.key}`}
                      aria-pressed={formatFilter === opt.key}
                      title={`${opt.label} (${opt.count})`}
                      onClick={() => setFormatFilter(opt.key)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                        formatFilter === opt.key
                          ? 'bg-[#1A4D38] text-[#FAF5E8]'
                          : 'text-[#5C4C40] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                      }`}
                    >
                      {opt.key === 'book' && (
                        <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      {opt.key === 'audiobook' && (
                        <Headphones className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>

                {/* Filtro opt-in de compartilhamento com amigos e clubes */}
                <button
                  type="button"
                  data-testid="library-filter-shared-toggle"
                  aria-pressed={sharedOnly}
                  onClick={() => setSharedOnly((prev) => !prev)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    sharedOnly
                      ? 'bg-[#1A4D38] text-[#FAF5E8] border-[#231B15] dark:border-[#64766B]'
                      : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/20 hover:border-[#1A4D38] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#8FA396]/25'
                  }`}
                >
                  <Users
                    className={`w-3.5 h-3.5 shrink-0 ${sharedOnly ? 'text-[#F5CE52]' : 'text-[#1A4D38] dark:text-[#62D39A]'}`}
                    aria-hidden="true"
                  />
                  <span>Compartilhados com amigos e clubes</span>
                  <span
                    className={`font-mono text-[10.5px] tabular-nums ${
                      sharedOnly ? 'text-[#F5CE52]' : 'text-[#7A6A5B] dark:text-[#C9C0AE]'
                    }`}
                  >
                    {counts.shared}
                  </span>
                </button>
              </div>

              {/* Coleções Temáticas Personalizadas dentro de Filtrar (Exclusivo Premium) */}
              <div
                data-testid="library-collections-bar"
                aria-label="Coleções personalizadas da estante"
                className="mt-2.5 pt-2.5 border-t border-[#231B15]/12 dark:border-[#8FA396]/25"
              >
                {isPremiumCollectionsUnlocked ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-[#5C4C40] mr-1 dark:text-[#C9C0AE]">
                        <FolderHeart className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                        <span>Coleções</span>
                      </span>

                      <button
                        type="button"
                        data-testid="library-collection-chip-all"
                        aria-pressed={!activeCollection}
                        onClick={() => {
                          setCollectionFilter('all');
                          setRenamingCollectionId(null);
                          setConfirmDeleteCollectionId(null);
                        }}
                        className={`min-h-[30px] px-2.5 py-1 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          !activeCollection
                            ? 'bg-[#145338] text-[#FAF5E8] border-[#231B15] shadow-[0_1px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_1px_0_#080B09]'
                            : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/20 hover:border-[#145338] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#8FA396]/25'
                        }`}
                      >
                        <span>Todas</span>
                        <span className="font-mono text-[10px] opacity-80 tabular-nums">
                          {books.length}
                        </span>
                      </button>

                      {collections.map((col) => {
                        const isActive = activeCollection?.id === col.id;
                        const colBookCount = col.bookIds.filter((id) => bookIdsSet.has(id)).length;
                        return (
                          <button
                            key={col.id}
                            type="button"
                            data-testid={`library-collection-chip-${col.id}`}
                            aria-pressed={isActive}
                            onClick={() => {
                              setCollectionFilter(isActive ? 'all' : col.id);
                              setRenamingCollectionId(null);
                              setConfirmDeleteCollectionId(null);
                            }}
                            className={`min-h-[30px] px-2.5 py-1 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-[#145338] text-[#FAF5E8] border-[#231B15] shadow-[0_1px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_1px_0_#080B09]'
                                : 'bg-[#FAF5E8] text-[#231B15] border-[#231B15]/20 hover:border-[#145338] dark:bg-[#1B221E] dark:text-[#F5EFE1] dark:border-[#8FA396]/25'
                            }`}
                          >
                            <span className="truncate max-w-[180px]">{col.name}</span>
                            <span
                              className={`font-mono text-[10px] tabular-nums ${
                                isActive ? 'text-[#F5CE52]' : 'text-[#6B5B4E] dark:text-[#C9C0AE]'
                              }`}
                            >
                              {colBookCount}
                            </span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        data-testid="library-create-collection-btn"
                        onClick={() => {
                          setShowCreateCollectionForm((prev) => !prev);
                          setCollectionFormError(null);
                        }}
                        className="min-h-[30px] px-2.5 py-1 rounded-xl border border-dashed border-[#145338]/55 bg-[#FAF5E8]/80 hover:bg-[#FAF5E8] hover:border-[#145338] text-[#145338] text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors dark:border-[#62D39A]/55 dark:bg-[#1B221E]/80 dark:hover:bg-[#2B3630] dark:text-[#62D39A]"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Nova lista</span>
                      </button>
                    </div>

                    {collections.length === 0 && !showCreateCollectionForm && (
                      <p className="text-[11px] text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                        Crie listas temáticas (ex.: Clássicos de 2026, Para ler com calma) e associe cada livro a quantas coleções quiser sem duplicar na estante.
                      </p>
                    )}

                    {showCreateCollectionForm && (
                      <form
                        data-testid="library-create-collection-form"
                        onSubmit={handleSubmitCreateCollection}
                        className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/75 p-2.5 space-y-2 dark:border-[#8FA396]/25 dark:bg-[#212A25]/75"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            data-testid="library-create-collection-input"
                            value={newCollectionName}
                            onChange={(e) => {
                              setNewCollectionName(e.target.value);
                              if (collectionFormError) setCollectionFormError(null);
                            }}
                            maxLength={MAX_COLLECTION_NAME_LENGTH}
                            placeholder="Ex.: Clássicos de 2026, Para ler com calma..."
                            aria-label="Nome da nova coleção"
                            className="flex-1 min-w-[180px] min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-xs font-medium text-[#231B15] dark:bg-[#232C27] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="submit"
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] text-xs font-bold cursor-pointer"
                            >
                              Criar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowCreateCollectionForm(false);
                                setNewCollectionName('');
                                setCollectionFormError(null);
                              }}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#231B15]/20 bg-[#FAF5E8] hover:bg-[#e7dec6] text-[#231B15] text-xs font-bold cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>

                        {collections.length === 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold text-[#6B5B4E] dark:text-[#C9C0AE]">Sugestões:</span>
                            {SUGGESTED_SHELF_COLLECTIONS.map((suggestion) => (
                              <button
                                key={suggestion}
                                type="button"
                                onClick={() => {
                                  setNewCollectionName(suggestion);
                                  setCollectionFormError(null);
                                }}
                                className="px-2 py-0.5 rounded-lg bg-[#FAF5E8] hover:bg-[#F5CE52]/35 border border-[#231B15]/15 text-[11px] font-semibold text-[#231B15] cursor-pointer dark:bg-[#1B221E] dark:border-[#8FA396]/25 dark:text-[#F5EFE1]"
                              >
                                {suggestion}
                              </button>
                            ))}
                          </div>
                        )}

                        {collectionFormError && (
                          <p className="text-[11px] font-bold text-[#B83220] dark:text-[#FF8A7A]">{collectionFormError}</p>
                        )}
                      </form>
                    )}

                    {activeCollection && (
                      <div
                        data-testid="library-active-collection-actions"
                        className="pt-2 border-t border-[#231B15]/12 flex flex-wrap items-center justify-between gap-2 dark:border-[#8FA396]/25"
                      >
                        {renamingCollectionId === activeCollection.id ? (
                          <form
                            onSubmit={handleSubmitRenameCollection}
                            className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0"
                          >
                            <input
                              type="text"
                              data-testid="library-rename-collection-input"
                              value={renameCollectionInput}
                              onChange={(e) => {
                                setRenameCollectionInput(e.target.value);
                                if (renameCollectionError) setRenameCollectionError(null);
                              }}
                              maxLength={MAX_COLLECTION_NAME_LENGTH}
                              aria-label="Novo nome da coleção"
                              className="flex-1 min-w-[160px] min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-[#145338] focus:outline-none text-xs font-bold text-[#231B15] dark:bg-[#232C27] dark:border-[#62D39A] dark:text-[#F5EFE1]"
                            />
                            <button
                              type="submit"
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#145338] text-[#FAF5E8] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Salvar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingCollectionId(null);
                                setRenameCollectionError(null);
                              }}
                              className="min-h-[32px] px-2 py-1 rounded-lg border border-[#231B15]/20 bg-[#FAF5E8] text-[#231B15] text-xs font-bold cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                            >
                              Cancelar
                            </button>
                            {renameCollectionError && (
                              <span className="w-full text-[11px] font-bold text-[#B83220] dark:text-[#FF8A7A]">
                                {renameCollectionError}
                              </span>
                            )}
                          </form>
                        ) : confirmDeleteCollectionId === activeCollection.id ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-xs font-semibold text-[#5C4C40] dark:text-[#C9C0AE]">
                              Excluir lista <strong>"{activeCollection.name}"</strong>? Os livros continuam na sua estante.
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                data-testid="library-confirm-delete-collection-btn"
                                onClick={() => handleConfirmDeleteCollection(activeCollection.id)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-[#B83220] text-[#FAF5E8] text-xs font-bold cursor-pointer"
                              >
                                Excluir lista
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCollectionId(null)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[#231B15]/20 bg-[#FAF5E8] text-[#231B15] text-xs font-bold cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                              Filtrando pela lista{' '}
                              <strong className="text-[#231B15] dark:text-[#F5EFE1]">{activeCollection.name}</strong>{' '}
                              <span className="text-[11px] text-[#6B5B4E] dark:text-[#C9C0AE]">
                                (abra um livro para incluir ou remover desta coleção)
                              </span>
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                data-testid="library-rename-collection-btn"
                                onClick={() => handleStartRenameCollection(activeCollection)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[#231B15]/20 bg-[#FAF5E8] hover:border-[#145338] text-[#231B15] text-xs font-bold inline-flex items-center gap-1 cursor-pointer dark:border-[#8FA396]/25 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Renomear</span>
                              </button>
                              <button
                                type="button"
                                data-testid="library-delete-collection-btn"
                                onClick={() => setConfirmDeleteCollectionId(activeCollection.id)}
                                className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[#B83220]/30 bg-[#FAF5E8] hover:border-[#B83220] text-[#B83220] text-xs font-bold inline-flex items-center gap-1 cursor-pointer dark:bg-[#1B221E] dark:text-[#FF8A7A]"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                <span>Excluir</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderHeart className="w-4 h-4 text-[#8A5A00] shrink-0 dark:text-[#F7D463]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#231B15] leading-tight dark:text-[#F5EFE1]">
                          Listas e coleções personalizadas
                        </p>
                        <p className="text-[11px] text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                          Agrupe livros em coleções temáticas sem duplicar na estante.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="library-collections-premium-cta"
                      onClick={() => onRequestPremium?.('library_collections')}
                      className="min-h-[32px] px-3 py-1 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e8be3e] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[0_1.5px_0_#231B15] cursor-pointer shrink-0 transition-colors dark:border-[#231B15]"
                    >
                      <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Liberar no Premium</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Linha 2: Abas de Status em linha única + Contagem de livros + Exibir (Estante/Lista) + Ordenar */}
          <div
            data-testid="library-secondary-row"
            className="border-t border-[#231B15]/14 bg-[#FAF5E8]/90 px-1.5 sm:px-3 py-1 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-3 gap-y-1.5 dark:border-[#8FA396]/25 dark:bg-[#1B221E]/90"
          >
            <div
              data-testid="library-status-tablist"
              role="tablist"
              aria-label="Filtrar livros por status ou coleção"
              className="w-full lg:w-auto flex items-stretch justify-between lg:justify-start lg:gap-0.5"
            >
              {STATUS_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = statusFilter === tab.key;
                const tabCount = counts[tab.key];
                const tabHint =
                  tab.key === 'favorites'
                    ? 'Livros avaliados com 5 estrelas'
                    : tab.key === 'paused'
                      ? 'Livros pausados ou em leitura há mais de 30 dias sem atualização'
                      : undefined;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    title={tabHint}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`flex-auto lg:flex-initial min-w-0 min-h-[42px] px-1 sm:px-2.5 py-1.5 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 text-[10px] sm:text-xs font-bold whitespace-nowrap border-b-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1A4D38] ${
                      isActive
                        ? 'border-[#1A4D38] text-[#1A4D38] bg-[#F5CE52]/18 dark:border-[#62D39A] dark:text-[#62D39A]'
                        : 'border-transparent text-[#5C4C40] hover:text-[#231B15] hover:bg-[#F2EBD9]/70 dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1] dark:hover:bg-[#2B3630]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#1A4D38] dark:text-[#62D39A]' : 'text-[#7A6A5B] dark:text-[#C9C0AE]'
                      }`}
                      aria-hidden={true}
                    />
                    <span className="leading-none">{tab.label}</span>
                    <span
                      className={`hidden xl:inline font-mono text-[10.5px] tabular-nums ${
                        isActive ? 'text-[#1A4D38]/85' : 'text-[#7A6A5B] dark:text-[#C9C0AE]'
                      }`}
                    >
                      {tabCount}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              data-testid="library-summary-bar"
              className="w-full lg:w-auto flex items-center justify-between lg:justify-end gap-2 pt-1 pb-0.5 lg:py-1.5 border-t lg:border-t-0 border-[#231B15]/10 shrink-0 dark:border-[#8FA396]/25"
            >
              <div
                data-testid="library-filtered-summary"
                className="text-xs font-semibold text-[#5C4C40] whitespace-nowrap shrink-0 dark:text-[#C9C0AE]"
              >
                <strong className="font-mono text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                  {filteredBooks.length}
                </strong>
                {hasActiveFilters ? (
                  <>
                    {' '}de{' '}
                    <strong className="font-mono text-[#231B15] tabular-nums dark:text-[#F5EFE1]">
                      {books.length}
                    </strong>{' '}
                    {books.length === 1 ? 'livro' : 'livros'}
                  </>
                ) : (
                  <>
                    {' '}
                    {filteredBooks.length === 1 ? 'livro' : 'livros'}
                    <span className="sr-only"> na estante</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0 ml-auto lg:ml-0">
                <div
                  data-testid="library-view-mode-toggle"
                  role="group"
                  aria-label="Exibir estante como grade ou lista"
                  className="inline-flex items-center rounded-xl border border-[#231B15]/22 bg-[#F2EBD9]/75 p-0.5 shrink-0 dark:border-[#8FA396]/35 dark:bg-[#212A25]/75"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === 'shelf'}
                    onClick={() => setViewMode('shelf')}
                    className={`min-h-[30px] w-auto shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      viewMode === 'shelf'
                        ? 'bg-[#1A4D38] text-[#FAF5E8]'
                        : 'text-[#5C4C40] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Estante</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={`min-h-[30px] w-auto shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-[#1A4D38] text-[#FAF5E8]'
                        : 'text-[#5C4C40] hover:text-[#231B15] dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Lista</span>
                  </button>
                </div>

                <div
                  data-testid="library-sort-control"
                  className={`relative inline-flex items-center justify-center w-[34px] h-[34px] shrink-0 rounded-xl border transition-colors focus-within:border-[#1A4D38] focus-within:ring-2 focus-within:ring-[#1A4D38]/30 ${
                    sortBy !== 'updated_desc'
                      ? 'bg-[#1A4D38] border-[#231B15] dark:border-[#64766B]'
                      : 'bg-[#FAF5E8] border-[#231B15]/22 hover:border-[#1A4D38] dark:bg-[#1B221E] dark:border-[#8FA396]/35'
                  }`}
                >
                  <label htmlFor="library-sort-select" className="sr-only">
                    Ordenar livros
                  </label>
                  <ArrowUpDown
                    className={`w-4 h-4 pointer-events-none ${
                      sortBy !== 'updated_desc' ? 'text-[#F5CE52]' : 'text-[#1A4D38] dark:text-[#62D39A]'
                    }`}
                    aria-hidden="true"
                  />
                  <select
                    id="library-sort-select"
                    aria-label="Ordenar livros"
                    title={`Ordenar: ${LIBRARY_SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label ?? 'Atualização mais recente'}`}
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as LibrarySortOption)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  >
                    {LIBRARY_SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Conteúdo Principal: Vazio / Sem resultados / Estante / Lista */}
      {books.length === 0 ? (
        <section
          data-testid="library-empty-state"
          className="rounded-2xl border-2 border-[#231B15]/18 bg-[#F2EBD9] shadow-[0_3px_0_rgba(35,27,21,0.10)] px-5 sm:px-8 py-10 sm:py-12 text-center space-y-4 dark:border-[#8FA396]/25 dark:bg-[#212A25]"
        >
          <div className="mx-auto w-20 h-28 rounded-xl border-2 border-dashed border-[#145338]/45 bg-[#FAF5E8] flex flex-col items-center justify-center text-[#145338] dark:border-[#62D39A]/45 dark:bg-[#1B221E] dark:text-[#62D39A]">
            <BookOpen className="w-7 h-7" aria-hidden="true" />
            <span className="mt-1 text-[10px] font-bold uppercase tracking-wider">1º volume</span>
          </div>

          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#231B15] text-balance dark:text-[#F5EFE1]">
              Sua estante de Lendora está pronta
            </h3>
            <p className="text-sm text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
              Cadastre os livros que está lendo ou deseja ler para montar sua coleção, acompanhar páginas e conquistar{' '}
              <strong className="text-[#145338] dark:text-[#62D39A]">+{GAME_CONFIG.bookRewards.completionSteps} casas</strong> ao concluir cada leitura.
            </p>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={handleOpenAddModal}
              disabled={isReadingLocked}
              className="board-button inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] font-extrabold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Cadastrar primeiro livro</span>
            </button>
          </div>
        </section>
      ) : filteredBooks.length === 0 ? (
        <section
          data-testid="library-no-results-state"
          className="rounded-2xl border-2 border-[#231B15]/18 bg-[#F2EBD9] shadow-[0_3px_0_rgba(35,27,21,0.10)] px-5 sm:px-8 py-8 sm:py-10 text-center space-y-4 dark:border-[#8FA396]/25 dark:bg-[#212A25]"
        >
          <div className="mx-auto w-12 h-12 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/20 flex items-center justify-center text-[#145338] dark:bg-[#1B221E] dark:border-[#8FA396]/25 dark:text-[#62D39A]">
            <Search className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#231B15] text-balance dark:text-[#F5EFE1]">
              Nenhum livro encontrado nesta seleção
            </h3>
            <p className="text-sm text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
              {searchQuery.trim()
                ? `Não encontramos resultados para "${searchQuery.trim()}". Limpe os filtros ou cadastre este volume na sua estante.`
                : 'Tente outra aba ou categoria, volte para todos os livros ou cadastre um novo volume.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleClearFilters}
              className="board-button w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-sm font-extrabold cursor-pointer whitespace-nowrap dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
            >
              <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Limpar filtros</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAddModal}
              disabled={isReadingLocked}
              className="board-button w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#FAF5E8] hover:bg-[#EFE6D2] text-[#231B15] text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap dark:bg-[#1B221E] dark:text-[#F5EFE1]"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Cadastrar livro</span>
            </button>
          </div>
        </section>
      ) : viewMode === 'shelf' ? (
        <BookshelfGrid
          books={filteredBooks}
          selectedBookId={openedBookId}
          bookReactionsByBookId={bookReactionsByBookId}
          onSelectBook={setOpenedBookId}
        />
      ) : (
        <BookListView
          books={filteredBooks}
          selectedBookId={openedBookId}
          bookReactionsByBookId={bookReactionsByBookId}
          onSelectBook={setOpenedBookId}
        />
      )}

      {/* Modal de Cadastro de Novo Livro */}
      {showAddForm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-book-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1a110c]/65 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowAddForm(false);
            }
          }}
        >
          <div
            data-testid="add-book-modal-panel"
            className="w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[90vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_12px_36px_rgba(35,27,21,0.45)] dark:border-[#64766B] dark:bg-[#1B221E]"
          >
            <div
              data-testid="add-book-modal-header"
              className="shrink-0 relative z-20 flex items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] dark:border-[#64766B]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <BookMarked className="w-5 h-5 text-[#F5CE52] shrink-0" aria-hidden="true" />
                <h3
                  id="add-book-modal-title"
                  className="font-display text-lg sm:text-xl font-black truncate"
                >
                  Adicionar Livro à Estante
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                aria-label="Fechar formulário de cadastro"
                className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg bg-[#FAF5E8] hover:bg-[#F2EBD9] text-[#231B15] border-2 border-[#231B15] flex items-center justify-center cursor-pointer shrink-0 dark:bg-[#1B221E] dark:hover:bg-[#2B3630] dark:text-[#F5EFE1] dark:border-[#64766B]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleAddSubmit}
              data-testid="add-book-modal-body"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 pt-5 pb-6 space-y-5"
            >
              {/* Pré-visualização ao vivo da capa + campos principais */}
              <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start pt-1">
                <div className="flex flex-col items-center gap-2 shrink-0 relative z-0 isolate">
                  <div className="w-28 sm:w-32">
                    <BookCoverArtwork
                      book={previewBook}
                      size="md"
                      showStatusRibbon
                      showRatingBadge
                      showProgressEdge={false}
                      onImageStatusChange={setAddPreviewStatus}
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-[#5C4C40] text-center dark:text-[#C9C0AE]">
                    Prévia na estante
                  </span>
                </div>

                <div className="w-full space-y-3">
                  <div>
                    <label
                      htmlFor="add-book-title"
                      className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] mb-1 dark:text-[#C9C0AE]"
                    >
                      Título *
                    </label>
                    <input
                      id="add-book-title"
                      type="text"
                      required
                      maxLength={MAX_BOOK_TITLE_LENGTH}
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Ex.: O Nome do Vento"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-sm text-[#231B15] dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="add-book-author"
                        className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] mb-1 dark:text-[#C9C0AE]"
                      >
                        Autor
                      </label>
                      <input
                        id="add-book-author"
                        type="text"
                        maxLength={MAX_BOOK_AUTHOR_LENGTH}
                        value={newAuthor}
                        onChange={(e) => setNewAuthor(e.target.value)}
                        placeholder="Ex.: Patrick Rothfuss"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-sm text-[#231B15] dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="add-book-genre"
                        className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] mb-1 dark:text-[#C9C0AE]"
                      >
                        Categoria / Gênero
                      </label>
                      <BookCategoryField
                        id="add-book-genre"
                        value={newGenre}
                        onChange={setNewGenre}
                        selectClassName="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-sm font-semibold text-[#231B15] cursor-pointer dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                        inputClassName="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-sm text-[#231B15] dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                        customPlaceholder="Ex.: Poesia, Teatro, Ensaio..."
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Formato, Páginas e Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] mb-1 dark:text-[#C9C0AE]">
                    Formato
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewFormat('book')}
                      className={`min-h-[42px] inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-xs font-bold border-2 cursor-pointer transition-colors ${
                        newFormat === 'book'
                          ? 'bg-[#145338] text-[#F5CE52] border-[#231B15] dark:border-[#64766B]'
                          : 'bg-[#FAF5E8] text-[#5C4C40] border-[#231B15]/25 hover:bg-[#F2EBD9] dark:bg-[#1B221E] dark:text-[#C9C0AE] dark:border-[#8FA396]/35 dark:hover:bg-[#2B3630]'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Livro</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewFormat('audiobook')}
                      className={`min-h-[42px] inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-xs font-bold border-2 cursor-pointer transition-colors ${
                        newFormat === 'audiobook'
                          ? 'bg-[#145338] text-[#F5CE52] border-[#231B15] dark:border-[#64766B]'
                          : 'bg-[#FAF5E8] text-[#5C4C40] border-[#231B15]/25 hover:bg-[#F2EBD9] dark:bg-[#1B221E] dark:text-[#C9C0AE] dark:border-[#8FA396]/35 dark:hover:bg-[#2B3630]'
                      }`}
                    >
                      <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Áudio</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="add-book-pages"
                    className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] mb-1 dark:text-[#C9C0AE]"
                  >
                    Total de páginas *
                  </label>
                  <input
                    id="add-book-pages"
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={newTotalPages}
                    onChange={(e) => setNewTotalPages(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-sm font-mono tabular-nums text-[#231B15] dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="add-book-status"
                    className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] mb-1 dark:text-[#C9C0AE]"
                  >
                    Status inicial
                  </label>
                  <select
                    id="add-book-status"
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as BookStatus)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-sm font-semibold text-[#231B15] cursor-pointer dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                  >
                    <option value="reading">Lendo agora</option>
                    <option value="want_to_read">Quero ler</option>
                    <option value="paused">Pausado</option>
                    <option value="completed">Lido (acervo histórico)</option>
                  </select>
                </div>
              </div>

              {newStatus === 'completed' && (
                <div
                  data-testid="add-book-historical-notice"
                  className="rounded-xl border border-[#145338]/30 bg-[#F2EBD9] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#231B15] dark:border-[#62D39A]/30 dark:bg-[#212A25] dark:text-[#F5EFE1]"
                >
                  <CheckCircle2
                    className="w-4 h-4 text-[#145338] shrink-0 mt-0.5 dark:text-[#62D39A]"
                    aria-hidden="true"
                  />
                  <p className="leading-snug">
                    Livros cadastrados diretamente como <strong>Lido</strong> entram no seu acervo histórico e não geram moedas, XP ou avanço no tabuleiro.
                  </p>
                </div>
              )}

              {/* Busca Automática de Capa + URL Manual HTTPS (opcional) */}
              <BookCoverSelector
                inputId="add-book-cover"
                bookTitle={newTitle}
                bookAuthor={newAuthor}
                coverUrl={newCoverUrl}
                coverValidation={coverCheck}
                previewImageStatus={addPreviewStatus}
                onChangeCoverUrl={setNewCoverUrl}
                onResetPreviewStatus={() => setAddPreviewStatus('idle')}
              />

              {/* Avaliação pessoal opcional + Recompensa pessoal */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <span className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] dark:text-[#C9C0AE]">
                    Avaliação pessoal (opcional)
                  </span>
                  <BookStarRating
                    value={newRating}
                    onChange={setNewRating}
                    compact
                    label="Avaliação pessoal inicial do livro"
                  />
                  <p className="text-[11px] text-[#5C4C40] dark:text-[#C9C0AE]">
                    Registro pessoal na estante — não concede casas extras.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="add-book-reward"
                    className="block text-xs font-bold uppercase tracking-wide text-[#5C4C40] mb-1 dark:text-[#C9C0AE]"
                  >
                    Recompensa pessoal ao concluir
                  </label>
                  <input
                    id="add-book-reward"
                    type="text"
                    disabled={newStatus === 'completed'}
                    maxLength={MAX_BOOK_REWARD_LENGTH}
                    value={newStatus === 'completed' ? '' : newReward}
                    onChange={(e) => setNewReward(e.target.value)}
                    placeholder={
                      newStatus === 'completed'
                        ? 'Não se aplica a livros já lidos (acervo)'
                        : 'Ex.: Café especial ou novo marcador'
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF5E8] border-2 border-[#231B15]/25 focus:border-[#145338] focus:outline-none text-sm text-[#231B15] disabled:opacity-60 disabled:bg-[#F2EBD9] disabled:cursor-not-allowed dark:bg-[#1B221E] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
                  />
                </div>
              </div>

              {/* Opt-In Friends & Clubs Sharing Control (privado por padrão) */}
              <div className="rounded-xl border-2 border-[#231B15]/20 bg-[#F2EBD9] p-3.5 flex items-start justify-between gap-3 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
                <div className="space-y-0.5 min-w-0">
                  <label
                    htmlFor="add-book-share-club"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#231B15] cursor-pointer dark:text-[#F5EFE1]"
                  >
                    <Users className="w-3.5 h-3.5 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                    <span>Compartilhar este livro com amigos e clubes</span>
                  </label>
                  <p className="text-[11px] text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                    {hasActiveClub
                      ? `Privado por padrão. Se ativar, seus amigos conectados e integrantes de "${activeClubName || 'seu clube'}" verão capa, título, autor, gênero, status, progresso e avaliação — nunca sua recompensa pessoal ou sessões.`
                      : 'Privado por padrão. Se ativar, este livro ficará visível para seus amigos conectados e também nos clubes de que você participar — nunca sua recompensa pessoal ou sessões.'}
                  </p>
                </div>
                <input
                  id="add-book-share-club"
                  type="checkbox"
                  checked={newSharedWithClub}
                  onChange={(e) => setNewSharedWithClub(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#145338] cursor-pointer shrink-0"
                />
              </div>

              {addFormError && (
                <div className="rounded-xl border-2 border-[#D63B27] bg-[#D63B27]/10 px-3.5 py-2.5 text-xs font-bold text-[#9c1d12] flex items-center gap-2 dark:border-[#FF8A7A]">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#D63B27] dark:text-[#FF8A7A]" aria-hidden="true" />
                  <span>{addFormError}</span>
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-[#231B15]/15 dark:border-[#8FA396]/25">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F2EBD9] hover:bg-[#e7dec6] text-[#231B15] font-bold text-sm border-2 border-[#231B15]/30 cursor-pointer transition-colors dark:bg-[#212A25] dark:text-[#F5EFE1] dark:border-[#8FA396]/35"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="board-button min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#145338] hover:bg-[#0f422c] text-[#FAF5E8] font-bold text-sm cursor-pointer"
                >
                  <BookMarked className="w-4 h-4" aria-hidden="true" />
                  <span>Colocar na Estante</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ficha Interativa Individual do Livro */}
      {openedBook && (
        <BookDetailSheet
          book={openedBook}
          allBooks={books}
          epicMissions={epicMissions}
          missionHistory={missionHistory}
          activeMission={activeMission}
          personalRewards={personalRewards}
          rewardLedger={rewardLedger}
          adventureLog={adventureLog}
          isReadingLocked={isReadingLocked}
          hasActiveClub={hasActiveClub}
          activeClubName={activeClubName}
          bookReactions={bookReactionsByBookId[openedBook.id] ?? []}
          planTier={planTier}
          collections={collections}
          bookNotes={bookNotesByBookId[openedBook.id] ?? []}
          onCreateCollection={onCreateCollection}
          onToggleBookCollection={onToggleBookCollection}
          onAddReadingNote={onAddReadingNote}
          onUpdateReadingNote={onUpdateReadingNote}
          onDeleteReadingNote={onDeleteReadingNote}
          onRequestPremium={onRequestPremium}
          onClose={() => setOpenedBookId(null)}
          onUpdateBook={onUpdateBook}
          onCompleteBook={onCompleteBook}
          onDeleteBook={(bookId) => {
            onDeleteBook(bookId);
            setOpenedBookId(null);
          }}
        />
      )}
      </div>
    </div>
  );
};
