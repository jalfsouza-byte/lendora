import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  Compass,
  Headphones,
  Heart,
  Loader2,
  MapPin,
  Star,
  UserMinus,
  X,
} from 'lucide-react';
import { getTerritoryForTile } from '@/src/config/boardConfig';
import type { BookStatus, PawnId } from '@/src/types/game';
import type {
  FriendBookReaction,
  FriendBookReactionType,
  FriendSharedBook,
  FriendSummaryItem,
} from '@/src/types/friends';
import {
  buildFriendBookReactionDocId,
  fetchFriendSharedShelf,
  summarizeFriendBookReactions,
  toggleFriendBookReaction,
} from '@/src/firebase/friendsService';
import { PawnAvatar } from '@/src/components/IllustratedIcons';

interface FriendShelfModalProps {
  open: boolean;
  friend: FriendSummaryItem | null;
  currentUid: string;
  currentNickname: string;
  currentPawnId: PawnId;
  currentColorHex?: string | null;
  onClose: () => void;
  onViewFriendOnBoard: (tileIndex: number) => void;
  onRemoveFriend: (pairId: string, friendNickname: string) => Promise<void>;
  /** Optional preloaded shelf data (used in tests or instant preview) */
  initialBooks?: FriendSharedBook[];
  initialReactionsByBookId?: Record<string, FriendBookReaction[]>;
  /** Optional callback to cache already-fetched shared books and reactions in parent (zero extra reads) */
  onBooksLoaded?: (
    friendUid: string,
    books: FriendSharedBook[],
    reactionsByBookId?: Record<string, FriendBookReaction[]>
  ) => void;
}

type ShelfFilter = 'all' | 'reading' | 'completed' | 'want_to_read';

const STATUS_LABELS: Record<BookStatus, string> = {
  reading: 'Lendo',
  completed: 'Concluído',
  want_to_read: 'Quero ler',
  paused: 'Pausado',
};

export const FriendShelfModal: React.FC<FriendShelfModalProps> = ({
  open,
  friend,
  currentUid,
  currentNickname,
  currentPawnId,
  currentColorHex = null,
  onClose,
  onViewFriendOnBoard,
  onRemoveFriend,
  initialBooks,
  initialReactionsByBookId,
  onBooksLoaded,
}) => {
  const [books, setBooks] = useState<FriendSharedBook[]>(initialBooks ?? []);
  const [reactionsByBookId, setReactionsByBookId] = useState<
    Record<string, FriendBookReaction[]>
  >(initialReactionsByBookId ?? {});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ShelfFilter>('all');
  const [busyReactionKey, setBusyReactionKey] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!open || !friend) return;
    setStatusFilter('all');
    setConfirmRemove(false);
    setLoadError(null);

    if (initialBooks !== undefined) {
      setBooks(initialBooks);
      setReactionsByBookId(initialReactionsByBookId ?? {});
      onBooksLoaded?.(friend.friendUid, initialBooks, initialReactionsByBookId ?? {});
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetchFriendSharedShelf(friend.friendUid)
      .then((res) => {
        if (cancelled) return;
        setBooks(res.books);
        setReactionsByBookId(res.reactionsByBookId);
        onBooksLoaded?.(friend.friendUid, res.books, res.reactionsByBookId);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Não foi possível carregar a estante compartilhada agora.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, friend, initialBooks, initialReactionsByBookId, onBooksLoaded]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredBooks = useMemo(() => {
    if (statusFilter === 'all') return books;
    return books.filter((b) => b.status === statusFilter);
  }, [books, statusFilter]);

  if (!open || !friend) return null;

  const sharedProgress = friend.sharedProgress?.shareBoardPosition
    ? friend.sharedProgress
    : null;
  const territory = sharedProgress
    ? getTerritoryForTile(sharedProgress.currentTile)
    : null;

  const handleToggleReaction = async (
    book: FriendSharedBook,
    reactionType: FriendBookReactionType
  ) => {
    const key = `${book.id}:${reactionType}`;
    if (busyReactionKey) return;

    const currentList = reactionsByBookId[book.id] ?? [];
    const reactionId = buildFriendBookReactionDocId(currentUid, reactionType);
    const currentlyActive = currentList.some((r) => r.id === reactionId);

    // Optimistic update
    const nextList = currentlyActive
      ? currentList.filter((r) => r.id !== reactionId)
      : [
          ...currentList,
          {
            id: reactionId,
            bookId: book.id,
            bookOwnerUid: friend.friendUid,
            reactorUid: currentUid,
            reactorNickname: currentNickname,
            reactorPawnId: currentPawnId,
            reactionType,
            createdAt: new Date().toISOString(),
          },
        ];

    setReactionsByBookId((prev) => ({ ...prev, [book.id]: nextList }));
    setBusyReactionKey(key);

    try {
      await toggleFriendBookReaction({
        bookOwnerUid: friend.friendUid,
        bookId: book.id,
        bookTitle: book.title,
        reactorUid: currentUid,
        reactorNickname: currentNickname,
        reactorPawnId: currentPawnId,
        reactorColorHex: currentColorHex,
        reactionType,
        currentlyActive,
      });
    } catch {
      // Revert optimistic state on failure
      setReactionsByBookId((prev) => ({ ...prev, [book.id]: currentList }));
    } finally {
      setBusyReactionKey(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (removing) return;
    setRemoving(true);
    try {
      await onRemoveFriend(friend.pairId, friend.nickname);
      onClose();
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="friend-shelf-modal-title"
      data-testid="friend-shelf-modal"
      className="fixed inset-0 z-50 bg-[#231B15]/65 flex items-center justify-center p-2.5 sm:p-4 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_8px_0_#231B15] dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_8px_0_#080B09]">
        {/* Header */}
        <header className="px-4 sm:px-5 py-3.5 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-center justify-between gap-3 shrink-0 dark:border-[#64766B]">
          <div className="flex items-center gap-3 min-w-0">
            <PawnAvatar pawnId={friend.pawnId} size="md" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wide text-[#F5CE52]">
                Estante Compartilhada · Amigo
              </p>
              <h2
                id="friend-shelf-modal-title"
                className="font-display text-lg sm:text-xl font-bold truncate leading-tight"
              >
                {friend.nickname}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar estante do amigo"
            className="w-10 h-10 rounded-xl border-2 border-[#FAF5E8]/35 bg-[#FAF5E8]/10 hover:bg-[#FAF5E8]/20 text-[#FAF5E8] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5CE52] dark:bg-[#1B221E]/10 dark:hover:bg-[#2B3630]"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {/* Shared Journey Position Card */}
          <section
            data-testid="friend-shelf-journey-card"
            className="rounded-xl border-2 border-[#231B15]/25 bg-[#F2EBD9] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:border-[#8FA396]/35 dark:bg-[#212A25]"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg border-2 border-[#231B15] bg-[#FAF5E8] text-[#145338] flex items-center justify-center shrink-0 dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#62D39A]">
                <Compass className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#5C4C40] dark:text-[#C9C0AE]">
                  Posição na Jornada
                </p>
                {sharedProgress && territory ? (
                  <>
                    <p className="text-sm font-bold text-[#231B15] leading-snug dark:text-[#F5EFE1]">
                      Casa {sharedProgress.currentTile} · {territory.name}
                    </p>
                    <p className="text-xs text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                      {sharedProgress.totalSteps} passos acumulados
                      {sharedProgress.lapsCompleted > 0
                        ? ` · ${sharedProgress.lapsCompleted} ${
                            sharedProgress.lapsCompleted === 1
                              ? 'volta completa'
                              : 'voltas completas'
                          }`
                        : ''}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[#5C4C40] leading-relaxed dark:text-[#C9C0AE]">
                    {friend.nickname} optou por manter a posição na trilha privada.
                  </p>
                )}
              </div>
            </div>

            {sharedProgress && (
              <button
                type="button"
                data-testid="friend-shelf-view-on-board"
                onClick={() => {
                  onClose();
                  onViewFriendOnBoard(sharedProgress.currentTile);
                }}
                className="board-button bg-[#F5CE52] text-[#231B15] px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ver na trilha</span>
              </button>
            )}
          </section>

          {/* Shared Books Section */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Livros compartilhados ({books.length})
                </h3>
                <p className="text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                  Apenas livros liberados individualmente na Estante aparecem aqui.
                </p>
              </div>

              {books.length > 0 && (
                <div
                  role="tablist"
                  aria-label="Filtrar livros compartilhados"
                  className="flex flex-wrap items-center gap-1"
                >
                  {(
                    [
                      ['all', 'Todos'],
                      ['reading', 'Lendo'],
                      ['completed', 'Concluídos'],
                      ['want_to_read', 'Quero ler'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={statusFilter === key}
                      onClick={() => setStatusFilter(key)}
                      className={`px-2.5 py-1.5 min-h-[34px] rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                        statusFilter === key
                          ? 'bg-[#145338] text-[#FAF5E8] border-[#231B15] dark:border-[#64766B]'
                          : 'bg-[#FAF5E8] text-[#5C4C40] border-[#231B15]/25 hover:text-[#231B15] dark:bg-[#1B221E] dark:text-[#C9C0AE] dark:border-[#8FA396]/35 dark:hover:text-[#F5EFE1]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {loading ? (
              <div className="rounded-xl border-2 border-[#231B15]/15 bg-[#F2EBD9]/70 py-10 px-4 flex flex-col items-center justify-center gap-2 text-[#5C4C40] dark:border-[#8FA396]/25 dark:bg-[#212A25]/70 dark:text-[#C9C0AE]">
                <Loader2 className="w-5 h-5 animate-spin text-[#145338] dark:text-[#62D39A]" />
                <p className="text-xs font-semibold">
                  Carregando estante compartilhada...
                </p>
              </div>
            ) : loadError ? (
              <div className="rounded-xl border-2 border-[#D63B27]/40 bg-[#FAF5E8] p-4 text-xs font-semibold text-[#A12C1D] dark:bg-[#1B221E]">
                {loadError}
              </div>
            ) : books.length === 0 ? (
              <div
                data-testid="friend-shelf-empty"
                className="rounded-xl border-2 border-dashed border-[#231B15]/25 bg-[#F2EBD9]/50 p-6 text-center space-y-1.5 dark:border-[#8FA396]/35 dark:bg-[#212A25]/50"
              >
                <BookOpen
                  className="w-6 h-6 text-[#5C4C40] mx-auto dark:text-[#C9C0AE]"
                  aria-hidden="true"
                />
                <p className="text-sm font-bold text-[#231B15] dark:text-[#F5EFE1]">
                  Nenhum livro compartilhado ainda
                </p>
                <p className="text-xs text-[#5C4C40] max-w-sm mx-auto leading-relaxed dark:text-[#C9C0AE]">
                  Quando {friend.nickname} escolher compartilhar livros na própria Estante, eles aparecerão aqui para vocês trocarem reações.
                </p>
              </div>
            ) : filteredBooks.length === 0 ? (
              <div className="rounded-xl border border-[#231B15]/20 bg-[#F2EBD9]/50 p-5 text-center text-xs text-[#5C4C40] dark:border-[#8FA396]/25 dark:bg-[#212A25]/50 dark:text-[#C9C0AE]">
                Nenhum livro compartilhado neste filtro.
              </div>
            ) : (
              <div className="space-y-3" data-testid="friend-shelf-books-list">
                {filteredBooks.map((book) => {
                  const summary = summarizeFriendBookReactions(
                    reactionsByBookId[book.id] ?? [],
                    currentUid
                  );
                  const lovedBusy = busyReactionKey === `${book.id}:loved`;
                  const wantBusy =
                    busyReactionKey === `${book.id}:want_to_read`;

                  return (
                    <article
                      key={book.id}
                      data-testid={`friend-shared-book-${book.id}`}
                      className="rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_3px_0_#231B15] p-3.5 flex gap-3 dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_3px_0_#080B09]"
                    >
                      {/* Cover or Editorial Spine Fallback */}
                      <div className="w-14 h-20 rounded-lg border-2 border-[#231B15]/30 bg-[#F2EBD9] overflow-hidden flex items-center justify-center shrink-0 dark:border-[#8FA396]/35 dark:bg-[#212A25]">
                        {book.coverUrl ? (
                          <img
                            src={book.coverUrl}
                            alt={`Capa de ${book.title}`}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : book.format === 'audiobook' ? (
                          <Headphones
                            className="w-6 h-6 text-[#145338] dark:text-[#62D39A]"
                            aria-hidden="true"
                          />
                        ) : (
                          <BookOpen
                            className="w-6 h-6 text-[#145338] dark:text-[#62D39A]"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="font-display text-sm sm:text-base font-bold text-[#231B15] leading-snug line-clamp-2 dark:text-[#F5EFE1]">
                              {book.title}
                            </h4>
                            <p className="text-xs text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                              {book.author} · {book.genre}
                            </p>
                          </div>
                          <span className="text-[11px] font-bold text-[#145338] whitespace-nowrap shrink-0 dark:text-[#62D39A]">
                            {STATUS_LABELS[book.status]}
                          </span>
                        </div>

                        {/* Progress + Rating */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C4C40] tabular-nums dark:text-[#C9C0AE]">
                            <span>
                              {book.currentPage}/{book.totalPages}{' '}
                              {book.format === 'audiobook' ? 'min' : 'págs'} (
                              {book.progressPercent}%)
                            </span>
                            {book.rating !== null && (
                              <span
                                className="inline-flex items-center gap-0.5 font-bold text-[#231B15] dark:text-[#F5EFE1]"
                                aria-label={`Nota ${book.rating} de 5`}
                              >
                                <Star
                                  className="w-3 h-3 fill-[#F5CE52] text-[#231B15] dark:text-[#F5EFE1]"
                                  aria-hidden="true"
                                />
                                {book.rating}/5
                              </span>
                            )}
                          </div>
                          <div className="h-2 rounded-full bg-[#F2EBD9] border border-[#231B15]/20 overflow-hidden dark:bg-[#212A25] dark:border-[#8FA396]/25">
                            <div
                              className="h-full bg-[#145338] transition-all"
                              style={{ width: `${book.progressPercent}%` }}
                            />
                          </div>
                        </div>

                        {/* Lightweight Reactions ("Amei" / "Quero!") */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            data-testid={`friend-book-react-loved-${book.id}`}
                            disabled={lovedBusy}
                            aria-pressed={summary.reactedLovedByMe}
                            onClick={() => handleToggleReaction(book, 'loved')}
                            className={`px-3 py-1.5 min-h-[36px] rounded-xl border-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                              summary.reactedLovedByMe
                                ? 'bg-[#D63B27] text-[#FAF5E8] border-[#231B15] shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]'
                                : 'bg-[#F2EBD9] text-[#231B15] border-[#231B15]/30 hover:border-[#231B15] dark:bg-[#212A25] dark:text-[#F5EFE1] dark:border-[#8FA396]/35'
                            }`}
                          >
                            <Heart
                              className={`w-3.5 h-3.5 ${
                                summary.reactedLovedByMe ? 'fill-current' : ''
                              }`}
                              aria-hidden="true"
                            />
                            <span>Amei</span>
                            {summary.lovedCount > 0 && (
                              <span className="font-mono text-[11px] tabular-nums">
                                {summary.lovedCount}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            data-testid={`friend-book-react-want-${book.id}`}
                            disabled={wantBusy}
                            aria-pressed={summary.reactedWantToReadByMe}
                            onClick={() =>
                              handleToggleReaction(book, 'want_to_read')
                            }
                            className={`px-3 py-1.5 min-h-[36px] rounded-xl border-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                              summary.reactedWantToReadByMe
                                ? 'bg-[#145338] text-[#FAF5E8] border-[#231B15] shadow-[0_2px_0_#231B15] dark:border-[#64766B] dark:shadow-[0_2px_0_#080B09]'
                                : 'bg-[#F2EBD9] text-[#231B15] border-[#231B15]/30 hover:border-[#231B15] dark:bg-[#212A25] dark:text-[#F5EFE1] dark:border-[#8FA396]/35'
                            }`}
                          >
                            <BookmarkPlus
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                            <span>Quero!</span>
                            {summary.wantToReadCount > 0 && (
                              <span className="font-mono text-[11px] tabular-nums">
                                {summary.wantToReadCount}
                              </span>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer — Safe two-step remove friendship */}
        <footer className="px-4 sm:px-5 py-3 bg-[#F2EBD9] border-t-2 border-[#231B15]/20 flex flex-wrap items-center justify-between gap-2 shrink-0 dark:bg-[#212A25] dark:border-[#8FA396]/25">
          {!confirmRemove ? (
            <button
              type="button"
              data-testid="friend-shelf-remove-trigger"
              onClick={() => setConfirmRemove(true)}
              className="text-xs font-bold text-[#8E2A1E] hover:text-[#D63B27] inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer dark:hover:text-[#FF8A7A]"
            >
              <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Remover amigo</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#231B15] dark:text-[#F5EFE1]">
                Encerrar amizade com {friend.nickname}?
              </span>
              <button
                type="button"
                data-testid="friend-shelf-remove-confirm"
                disabled={removing}
                onClick={handleConfirmRemove}
                className="px-3 py-1.5 min-h-[34px] rounded-lg border-2 border-[#231B15] bg-[#D63B27] text-[#FAF5E8] text-xs font-bold cursor-pointer disabled:opacity-50 dark:border-[#64766B]"
              >
                {removing ? 'Removendo...' : 'Sim, remover'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemove(false)}
                className="px-3 py-1.5 min-h-[34px] rounded-lg border border-[#231B15]/30 bg-[#FAF5E8] text-[#231B15] text-xs font-bold cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#1B221E] dark:text-[#F5EFE1]"
              >
                Cancelar
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[38px] rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-[#231B15] text-xs font-bold cursor-pointer hover:bg-[#F5CE52]/30 dark:border-[#64766B] dark:bg-[#1B221E] dark:text-[#F5EFE1]"
          >
            Fechar
          </button>
        </footer>
      </div>
    </div>
  );
};
