import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Headphones,
  Heart,
  Loader2,
  RotateCcw,
  Search,
  Shield,
  Star,
  Users,
  X,
} from 'lucide-react';
import { PawnAvatar } from '@/src/components/IllustratedIcons';
import { getPlayerPawnColor } from '@/src/components/pawnVisuals';
import { BookCoverArtwork } from '@/src/components/library/BookCoverArtwork';
import { BOOK_STATUS_LABELS } from '@/src/components/library/bookVisuals';
import { formatRelativeClubSyncTime } from '@/src/firebase/clubProgressHelpers';
import { filterAndSortClubSharedBooks } from '@/src/firebase/clubSharedBooksHelpers';
import type {
  ClubBookReactionSummary,
  ClubBookReactionType,
  ClubMember,
  ClubSharedBook,
  ClubSharedBooksSyncStatus,
  ClubSharedBookStatusFilter,
} from '@/src/types/club';
import type { ScreenId } from '@/src/types/game';

interface ClubSharedLibrarySectionProps {
  currentUserUid: string;
  members: ClubMember[];
  sharedBooks: ClubSharedBook[];
  syncStatus: ClubSharedBooksSyncStatus;
  ownSharedBooksCount: number;
  onNavigate: (screen: ScreenId) => void;
  bookReactionsByBookId?: Record<string, ClubBookReactionSummary>;
  reactingBookKey?: string | null;
  onToggleBookReaction?: (
    book: ClubSharedBook,
    reactionType: ClubBookReactionType
  ) => Promise<void>;
  onOpenMemberShelf?: (member: ClubMember) => void;
}

export const CLUB_SHARED_BOOKS_PAGE_SIZE = 6;

const STATUS_FILTER_OPTIONS: Array<{
  id: ClubSharedBookStatusFilter;
  label: string;
}> = [
  { id: 'all', label: 'Todos' },
  { id: 'reading', label: 'Lendo' },
  { id: 'want_to_read', label: 'Quero ler' },
  { id: 'completed', label: 'Concluídos' },
  { id: 'paused', label: 'Pausados' },
];

export const ClubSharedLibrarySection: React.FC<ClubSharedLibrarySectionProps> = ({
  currentUserUid,
  members,
  sharedBooks,
  syncStatus,
  ownSharedBooksCount,
  onNavigate,
  bookReactionsByBookId = {},
  reactingBookKey = null,
  onToggleBookReaction,
  onOpenMemberShelf,
}) => {
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] =
    useState<ClubSharedBookStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState<number>(
    CLUB_SHARED_BOOKS_PAGE_SIZE
  );
  const [sharingNoticeExpanded, setSharingNoticeExpanded] = useState(false);

  useEffect(() => {
    setVisibleCount(CLUB_SHARED_BOOKS_PAGE_SIZE);
  }, [ownerFilter, statusFilter, searchQuery]);

  const activeMemberMap = useMemo(() => {
    const map = new Map<string, ClubMember>();
    for (const m of members) {
      if (m.status === 'active') {
        map.set(m.uid, m);
      }
    }
    return map;
  }, [members]);

  const activeMemberUids = useMemo(
    () => Array.from(activeMemberMap.keys()),
    [activeMemberMap]
  );

  // Defense-in-depth: strictly display books from currently active club members
  const activeClubBooks = useMemo(
    () =>
      filterAndSortClubSharedBooks(sharedBooks, {
        activeMemberUids,
      }),
    [sharedBooks, activeMemberUids]
  );

  const countByMemberUid = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of activeClubBooks) {
      counts[b.ownerUid] = (counts[b.ownerUid] ?? 0) + 1;
    }
    return counts;
  }, [activeClubBooks]);

  const filteredBooks = useMemo(
    () =>
      filterAndSortClubSharedBooks(activeClubBooks, {
        activeMemberUids,
        ownerUidFilter: ownerFilter,
        statusFilter,
        searchQuery,
      }),
    [activeClubBooks, activeMemberUids, ownerFilter, statusFilter, searchQuery]
  );

  const visibleBooks = useMemo(
    () => filteredBooks.slice(0, visibleCount),
    [filteredBooks, visibleCount]
  );
  const remainingBooksCount = Math.max(
    0,
    filteredBooks.length - visibleBooks.length
  );

  const hasFilters =
    ownerFilter !== 'all' ||
    statusFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const syncLabel =
    syncStatus === 'live'
      ? 'Sincronizado com o clube'
      : syncStatus === 'reconnecting' || syncStatus === 'error'
      ? 'Reconectando...'
      : syncStatus === 'syncing' || syncStatus === 'connecting'
      ? 'Atualizando estante...'
      : 'Pronto';

  const handleClearFilters = () => {
    setOwnerFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 bg-[#FAF5E8] dark:bg-[#1B221E]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl border-2 border-[#231B15] bg-[#145338] text-[#F5CE52] flex items-center justify-center shrink-0 shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]">
            <BookMarked className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#231915] leading-tight dark:text-[#F5EFE1]">
              Biblioteca do Clube
            </h2>
            <p className="text-[11px] font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
              {activeClubBooks.length}{' '}
              {activeClubBooks.length === 1
                ? 'livro compartilhado'
                : 'livros compartilhados'}
              <span aria-hidden="true"> · </span>
              <span>{syncLabel}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="board-button w-auto shrink-0 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F5CE52] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer hover:bg-[#e5bd3d] whitespace-nowrap dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            {ownSharedBooksCount > 0
              ? `Meus compartilhados (${ownSharedBooksCount})`
              : 'Escolher livros na estante'}
          </span>
        </button>
      </div>

      {/* Filters bar (shown whenever at least 1 shared book exists) */}
      {activeClubBooks.length > 0 && (
        <div className="p-3 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de] space-y-2.5 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
          {/* Status tabs (wrap cleanly without visible grey scrollbar) */}
          <div
            role="tablist"
            aria-label="Filtrar livros do clube por status"
            className="flex flex-wrap items-center gap-1.5 no-scrollbar"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(opt.id)}
                  className={`w-auto shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer border-2 ${
                    active
                      ? 'bg-[#145338] text-[#F5CE52] border-[#231B15] dark:border-[#64766B]'
                      : 'bg-[#FAF5E8] text-[#4a3629] border-[#231B15]/20 hover:bg-[#F2EBD9] dark:bg-[#1B221E] dark:border-[#8FA396]/25 dark:hover:bg-[#2B3630]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Search + Member filter */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[#7a6452] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#C9C0AE]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar título, autor, gênero ou leitor..."
                aria-label="Buscar na biblioteca do clube"
                className="w-full pl-8 pr-8 py-2 rounded-xl bg-[#fdf9ef] border-2 border-[#231915]/25 focus:border-[#231915] focus:outline-none text-xs sm:text-sm text-[#231915] placeholder:text-[#8a7560] dark:bg-[#1E2621] dark:border-[#8FA396]/35 dark:text-[#F5EFE1] dark:placeholder:text-[#9F9584]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[#6b5645] hover:text-[#231915] cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="relative">
              <Users
                className="w-3.5 h-3.5 text-[#7a6452] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#C9C0AE]"
                aria-hidden="true"
              />
              <select
                aria-label="Filtrar por integrante do clube"
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="w-full sm:w-52 pl-8 pr-3 py-2 rounded-xl bg-[#fdf9ef] border-2 border-[#231915]/25 focus:border-[#231915] focus:outline-none text-xs sm:text-sm font-semibold text-[#231915] cursor-pointer dark:bg-[#1E2621] dark:border-[#8FA396]/35 dark:text-[#F5EFE1]"
              >
                <option value="all">
                  Todos os membros ({activeClubBooks.length})
                </option>
                {members.map((member) => {
                  const count = countByMemberUid[member.uid] ?? 0;
                  return (
                    <option key={member.uid} value={member.uid}>
                      {member.nickname}
                      {member.uid === currentUserUid ? ' (Você)' : ''} ({count})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {hasFilters && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#554238] pt-0.5 dark:text-[#C9C0AE]">
              <span>
                Exibindo{' '}
                <strong className="font-mono text-[#231915] dark:text-[#F5EFE1]">
                  {filteredBooks.length}
                </strong>{' '}
                de{' '}
                <strong className="font-mono text-[#231915] dark:text-[#F5EFE1]">
                  {activeClubBooks.length}
                </strong>{' '}
                {activeClubBooks.length === 1 ? 'livro' : 'livros'}
              </span>
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 font-bold text-[#d63628] hover:underline cursor-pointer dark:text-[#FF8A7A]"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Limpar filtros</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Empty States or Shared Books Grid */}
      {activeClubBooks.length === 0 ? (
        <div className="p-6 rounded-2xl border-2 border-dashed border-[#231B15]/25 bg-[#FAF5E8] text-center space-y-3 dark:border-[#8FA396]/35 dark:bg-[#1B221E]">
          <div className="mx-auto w-12 h-12 rounded-xl bg-[#F2EBD9] border-2 border-[#231B15]/25 flex items-center justify-center text-[#145338] dark:bg-[#212A25] dark:border-[#8FA396]/35 dark:text-[#62D39A]">
            <BookMarked className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="font-display text-base sm:text-lg font-bold text-[#231B15] dark:text-[#F5EFE1]">
              Nenhum livro compartilhado neste clube ainda
            </h3>
            <p className="text-xs sm:text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
              Todos os livros começam privados por padrão. Para mostrar um livro
              aqui, abra sua <strong>Biblioteca</strong>, toque no volume e
              ative <strong>“Compartilhar este livro com amigos e clubes”</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="board-button min-h-[42px] px-4 py-2 rounded-xl bg-[#F5CE52] text-[#231B15] text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer hover:bg-[#e5bd3d] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F]"
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            <span>Ir para minha Biblioteca</span>
          </button>
        </div>
      ) : filteredBooks.length === 0 ? (
        <div className="p-6 rounded-2xl border-2 border-[#231915]/20 bg-[#fdf9ef] text-center space-y-3 dark:border-[#8FA396]/25 dark:bg-[#1E2621]">
          <p className="font-display text-base font-bold text-[#231915] dark:text-[#F5EFE1]">
            Nenhum livro encontrado com esses filtros
          </p>
          <p className="text-xs text-[#554238] dark:text-[#C9C0AE]">
            Tente outro termo de busca ou volte para ver todos os livros do clube.
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="px-3.5 py-2 rounded-xl border-2 border-[#231915] bg-[#f8d35c] text-[#231915] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer dark:border-[#231B15]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Limpar filtros</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {visibleBooks.map((item) => {
              const ownerMember = activeMemberMap.get(item.ownerUid);
              const displayNickname =
                ownerMember?.nickname || item.ownerNickname || 'Leitor';
              const displayPawn = ownerMember?.pawnId || item.ownerPawnId;
              const isMine = item.ownerUid === currentUserUid;

              return (
                <article
                  key={item.id}
                  className={`p-2.5 sm:p-3 rounded-2xl border-2 flex gap-2.5 sm:gap-3 items-start ${
                    isMine
                      ? 'border-[#145338] bg-[#EAF5EE]/70 dark:border-[#62D39A]'
                      : 'border-[#231B15]/20 bg-[#F2EBD9]/55 dark:border-[#8FA396]/25 dark:bg-[#212A25]/55'
                  }`}
                >
                  {/* Compact book cover */}
                  <div className="w-14 sm:w-20 shrink-0">
                    <BookCoverArtwork
                      book={{
                        id: item.sourceBookId,
                        title: item.title,
                        author: item.author,
                        genre: item.genre,
                        format: item.format,
                        status: item.status,
                        currentPage: item.currentPage,
                        totalPages: item.totalPages,
                        completionRewardClaimed: item.status === 'completed',
                        coverUrl: item.coverUrl,
                        rating: item.rating,
                      }}
                      size="sm"
                      showStatusRibbon={false}
                      showRatingBadge={false}
                      showProgressEdge={false}
                    />
                  </div>

                  {/* Compact book details */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="space-y-0.5">
                      <div className="flex items-start justify-between gap-1.5">
                        <h3 className="font-display text-sm font-bold text-[#231B15] leading-snug line-clamp-1 sm:line-clamp-2 dark:text-[#F5EFE1]">
                          {item.title}
                        </h3>
                        {item.rating && item.rating >= 1 && (
                          <span
                            aria-label={`Avaliação: ${item.rating} de 5 estrelas`}
                            className="inline-flex items-center gap-0.5 font-mono text-[11px] font-bold text-[#9c6300] tabular-nums shrink-0"
                          >
                            <Star
                              className="w-3 h-3 fill-[#e5a00d] text-[#231B15] dark:text-[#F5EFE1]"
                              aria-hidden="true"
                            />
                            <span>{item.rating}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-semibold text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                        {item.author}
                      </p>
                      <p className="text-[10.5px] text-[#5C4C40] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 dark:text-[#C9C0AE]">
                        <span className="font-bold text-[#145338] dark:text-[#62D39A]">
                          {BOOK_STATUS_LABELS[item.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[120px]">{item.genre}</span>
                        {item.format === 'audiobook' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 text-[#1f56d6] font-semibold dark:text-[#82B7FF]">
                              <Headphones className="w-3 h-3" aria-hidden="true" />
                              <span>Áudio</span>
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    {/* Progress bar + concise metric */}
                    <div className="space-y-0.5">
                      <div className="w-full h-1.5 rounded-full bg-[#DED3B7] border border-[#231B15]/25 overflow-hidden dark:border-[#8FA396]/35">
                        <div
                          className="h-full bg-[#145338] transition-all"
                          style={{ width: `${item.progressPercent}%` }}
                        />
                      </div>
                      <p className="text-[10px] font-mono font-bold text-[#5C4C40] tabular-nums truncate dark:text-[#C9C0AE]">
                        {item.format === 'audiobook'
                          ? `${item.progressPercent}%`
                          : `${item.currentPage}/${item.totalPages} págs. (${item.progressPercent}%)`}
                      </p>
                    </div>

                    {/* Compact single-line owner + relative time row */}
                    <div className="pt-1 border-t border-[#231B15]/10 flex items-center justify-between gap-2 dark:border-[#8FA396]/25">
                      {ownerMember && onOpenMemberShelf ? (
                        <button
                          type="button"
                          onClick={() => onOpenMemberShelf(ownerMember)}
                          className="flex items-center gap-1.5 min-w-0 text-left hover:underline cursor-pointer"
                          title={`Ver estante compartilhada de ${displayNickname}`}
                        >
                          <PawnAvatar
                            pawnId={displayPawn}
                            size="sm"
                            isCurrentUser={isMine}
                            outlineColor={getPlayerPawnColor(item.ownerUid, isMine).contourHex}
                          />
                          <span className="text-[11px] font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                            {displayNickname}
                          </span>
                          {isMine && (
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#145338] text-[#F5CE52] shrink-0">
                              Você
                            </span>
                          )}
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <PawnAvatar
                            pawnId={displayPawn}
                            size="sm"
                            isCurrentUser={isMine}
                            outlineColor={getPlayerPawnColor(item.ownerUid, isMine).contourHex}
                          />
                          <span className="text-[11px] font-bold text-[#231B15] truncate dark:text-[#F5EFE1]">
                            {displayNickname}
                          </span>
                          {isMine && (
                            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-[#145338] text-[#F5CE52] shrink-0">
                              Você
                            </span>
                          )}
                        </div>
                      )}
                      <span className="text-[10px] font-medium text-[#5C4C40] shrink-0 whitespace-nowrap dark:text-[#C9C0AE]">
                        {formatRelativeClubSyncTime(item.updatedAt)}
                      </span>
                    </div>

                    {/* Lightweight Book Reactions ("Amei" / "Quero!") */}
                    {(() => {
                      const summary = bookReactionsByBookId[item.id];
                      const loveCount = summary?.loveCount ?? 0;
                      const wantCount = summary?.wantCount ?? 0;
                      const loved = Boolean(summary?.currentUserLoved);
                      const wanted = Boolean(summary?.currentUserWanted);
                      const loveBusy = reactingBookKey === `${item.id}:love`;
                      const wantBusy = reactingBookKey === `${item.id}:want`;

                      if (!isMine && onToggleBookReaction) {
                        return (
                          <div className="pt-1.5 border-t border-[#231B15]/10 flex flex-wrap items-center gap-1.5 dark:border-[#8FA396]/25">
                            <button
                              type="button"
                              aria-pressed={loved}
                              aria-label={`Reagir Amei ao livro ${item.title}`}
                              disabled={loveBusy || wantBusy}
                              onClick={() => void onToggleBookReaction(item, 'love')}
                              className={`min-h-[30px] px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold inline-flex items-center gap-1 transition-all cursor-pointer disabled:opacity-60 ${
                                loved
                                  ? 'border-[#231B15] bg-[#FEE2E2] text-[#B91C1C] shadow-[0_1.5px_0_#231B15] dark:border-[#64766B] dark:bg-[#381B1B] dark:text-[#FF8A7A]'
                                  : 'border-[#231B15]/25 bg-[#F2EBD9] text-[#231B15] hover:border-[#231B15] hover:bg-[#FEE2E2]/60 dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]'
                              }`}
                            >
                              {loveBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Heart
                                  className={`w-3 h-3 ${
                                    loved ? 'fill-[#DC2626] text-[#DC2626] dark:text-[#FF8A7A]' : 'text-[#B91C1C] dark:text-[#FF8A7A]'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                              <span>Amei</span>
                              {loveCount > 0 && (
                                <span className="font-mono text-[10px] tabular-nums">
                                  {loveCount}
                                </span>
                              )}
                            </button>

                            <button
                              type="button"
                              aria-pressed={wanted}
                              aria-label={`Reagir Quero! ao livro ${item.title}`}
                              disabled={loveBusy || wantBusy}
                              onClick={() => void onToggleBookReaction(item, 'want')}
                              className={`min-h-[30px] px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold inline-flex items-center gap-1 transition-all cursor-pointer disabled:opacity-60 ${
                                wanted
                                  ? 'border-[#231B15] bg-[#F5CE52] text-[#231B15] shadow-[0_1.5px_0_#231B15] dark:border-[#231B15]'
                                  : 'border-[#231B15]/25 bg-[#F2EBD9] text-[#231B15] hover:border-[#231B15] hover:bg-[#F5CE52]/35 dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#F5EFE1]'
                              }`}
                            >
                              {wantBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <BookmarkPlus
                                  className="w-3 h-3 text-[#145338] dark:text-[#62D39A]"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Quero!</span>
                              {wantCount > 0 && (
                                <span className="font-mono text-[10px] tabular-nums">
                                  {wantCount}
                                </span>
                              )}
                            </button>
                          </div>
                        );
                      }

                      if (loveCount > 0 || wantCount > 0) {
                        return (
                          <div className="pt-1.5 border-t border-[#231B15]/10 space-y-1 text-[10.5px] font-bold text-[#5C4C40] dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {loveCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FEE2E2]/80 text-[#B91C1C] dark:text-[#FF8A7A]">
                                  <Heart className="w-3 h-3 fill-[#DC2626] text-[#DC2626] dark:text-[#FF8A7A]" aria-hidden="true" />
                                  <span>{loveCount} Amei</span>
                                </span>
                              )}
                              {wantCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F5CE52]/45 text-[#231B15] dark:text-[#F5EFE1]">
                                  <BookmarkPlus className="w-3 h-3 text-[#145338] dark:text-[#62D39A]" aria-hidden="true" />
                                  <span>{wantCount} Quero!</span>
                                </span>
                              )}
                            </div>
                            {summary && (summary.loveReactors.length > 0 || summary.wantReactors.length > 0) && (
                              <p className="text-[10.5px] font-medium text-[#5C4C40] leading-snug dark:text-[#C9C0AE]">
                                {[
                                  summary.loveReactors.length > 0
                                    ? `Amei: ${summary.loveReactors.map((r) => r.nickname).join(', ')}`
                                    : null,
                                  summary.wantReactors.length > 0
                                    ? `Quero!: ${summary.wantReactors.map((r) => r.nickname).join(', ')}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Chunked Pagination Bar ("Ver mais livros" / "Mostrar menos") */}
          {filteredBooks.length > CLUB_SHARED_BOOKS_PAGE_SIZE && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                Mostrando{' '}
                <strong className="font-mono text-[#231B15] dark:text-[#F5EFE1]">
                  {visibleBooks.length}
                </strong>{' '}
                de{' '}
                <strong className="font-mono text-[#231B15] dark:text-[#F5EFE1]">
                  {filteredBooks.length}
                </strong>{' '}
                livros
              </p>

              <div className="flex items-center gap-2">
                {visibleBooks.length > CLUB_SHARED_BOOKS_PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount(CLUB_SHARED_BOOKS_PAGE_SIZE)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border-2 border-[#231B15]/25 bg-[#FAF5E8] hover:border-[#231B15] text-xs font-bold text-[#231B15] inline-flex items-center gap-1 cursor-pointer transition-colors dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
                  >
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mostrar menos</span>
                  </button>
                )}

                {remainingBooksCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleCount((prev) => prev + CLUB_SHARED_BOOKS_PAGE_SIZE)
                    }
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#e5bd3d] text-[#231B15] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[0_2px_0_#231B15] cursor-pointer transition-colors dark:border-[#231B15] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:shadow-[0_2px_0_#080B09]"
                  >
                    <span>
                      Ver mais livros ({remainingBooksCount}{' '}
                      {remainingBooksCount === 1 ? 'restante' : 'restantes'})
                    </span>
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Privacy Notice ("Compartilhamento individual e opt-in") */}
      <div className="rounded-xl border border-[#231B15]/15 bg-[#F2EBD9]/55 overflow-hidden dark:border-[#8FA396]/25 dark:bg-[#212A25]/55">
        <button
          type="button"
          aria-expanded={sharingNoticeExpanded}
          onClick={() => setSharingNoticeExpanded((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[11px] font-semibold text-[#5C4C40] hover:text-[#231B15] cursor-pointer transition-colors dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <Shield
              className="w-3.5 h-3.5 text-[#145338] shrink-0 dark:text-[#62D39A]"
              aria-hidden="true"
            />
            <span className="truncate font-bold text-[#231B15] dark:text-[#F5EFE1]">
              Compartilhamento individual e opt-in
            </span>
          </span>
          <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-[#145338] shrink-0 whitespace-nowrap dark:text-[#62D39A]">
            <span>{sharingNoticeExpanded ? 'Ocultar' : 'Detalhes'}</span>
            {sharingNoticeExpanded ? (
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            )}
          </span>
        </button>
        {sharingNoticeExpanded && (
          <p className="px-3 pb-2.5 pt-2 border-t border-[#231B15]/10 text-[11px] text-[#5C4C40] leading-relaxed dark:border-[#8FA396]/25 dark:text-[#C9C0AE]">
            Apenas os livros que cada integrante escolher compartilhar aparecem
            aqui, exibindo capa, título, autor, gênero, status, progresso e
            avaliação. Recompensas pessoais, histórico de sessões, livros
            privados e demais dados da conta permanecem restritos ao dono.
          </p>
        )}
      </div>
    </div>
  );
};
