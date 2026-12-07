import React from 'react';
import { ChevronRight, Headphones, Heart, Star, Users } from 'lucide-react';
import type { Book } from '@/src/types/game';
import type { SocialReaction } from '@/src/types/friends';
import { BookCoverArtwork } from './BookCoverArtwork';
import {
  BOOK_STATUS_LABELS,
  formatBookDatePtBr,
  getBookProgressPercent,
} from './bookVisuals';

interface BookListViewProps {
  books: Book[];
  selectedBookId: string | null;
  bookReactionsByBookId?: Record<string, SocialReaction[]>;
  onSelectBook: (bookId: string) => void;
}

export const BookListView: React.FC<BookListViewProps> = ({
  books,
  selectedBookId,
  bookReactionsByBookId = {},
  onSelectBook,
}) => {
  return (
    <div
      data-testid="library-book-list"
      role="list"
      aria-label="Lista de livros da biblioteca"
      className="rounded-2xl overflow-hidden bg-[#F2EBD9] border-2 border-[#231B15]/20 shadow-[0_3px_0_rgba(35,27,21,0.12)] divide-y divide-[#231B15]/12 dark:bg-[#212A25] dark:border-[#8FA396]/25 dark:divide-[#8FA396]/25"
    >
      {books.map((book) => {
        const isSelected = selectedBookId === book.id;
        const pct = getBookProgressPercent(book);
        const updatedLabel = formatBookDatePtBr(book.updatedAt || book.createdAt);
        const reactions = bookReactionsByBookId[book.id] ?? [];
        const reactionCount = reactions.length;
        const reactionNames = Array.from(
          new Set(reactions.map((r) => r.reactorNickname))
        ).join(', ');

        return (
          <div key={book.id} role="listitem">
            <button
              type="button"
              onClick={() => onSelectBook(book.id)}
              className={`w-full text-left px-3.5 sm:px-5 py-3.5 sm:py-4 flex items-center gap-3.5 sm:gap-5 min-h-[82px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#145338] ${
                isSelected
                  ? 'bg-[#F5CE52]/25'
                  : 'hover:bg-[#FAF5E8]/80 dark:hover:bg-[#2B3630]'
              }`}
            >
              {/* Clean book cover thumbnail */}
              <div className="w-12 sm:w-14 shrink-0">
                <BookCoverArtwork
                  book={book}
                  size="sm"
                  showStatusRibbon={false}
                  showRatingBadge={false}
                  showProgressEdge={false}
                />
              </div>

              {/* Primary details & clean unboxed metadata */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2.5">
                  <h3 className="font-display font-bold text-sm sm:text-base text-[#231B15] leading-snug line-clamp-2 sm:truncate dark:text-[#F5EFE1]">
                    {book.title}
                  </h3>
                  <div className="inline-flex items-center gap-2 shrink-0 pt-0.5">
                    {reactionCount > 0 && (
                      <span
                        data-testid={`book-list-reactions-badge-${book.id}`}
                        title={
                          reactions.length === 1
                            ? `${reactions[0].reactorNickname} curtiu`
                            : `Reações de ${reactionNames}`
                        }
                        aria-label={`${reactionCount} ${reactionCount === 1 ? 'reação' : 'reações'}`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#FEE2E2] border border-[#B83220]/30 text-[11px] font-bold text-[#B83220] max-w-[180px] dark:bg-[#381B1B] dark:text-[#FF8A7A]"
                      >
                        <Heart
                          className="w-3 h-3 fill-[#B83220] text-[#B83220] shrink-0 dark:text-[#FF8A7A]"
                          aria-hidden="true"
                        />
                        <span className="font-mono font-extrabold tabular-nums shrink-0">
                          {reactionCount}
                        </span>
                        <span className="hidden sm:inline truncate font-semibold text-[#7F1D1D]">
                          ·{' '}
                          {reactions.length === 1
                            ? `${reactions[0].reactorNickname} curtiu`
                            : `${reactions[0].reactorNickname} +${reactions.length - 1}`}
                        </span>
                      </span>
                    )}
                    {book.rating && book.rating >= 1 ? (
                      <span
                        aria-label={`Avaliação pessoal: ${book.rating} de 5 estrelas`}
                        className="inline-flex items-center gap-0.5 font-mono text-xs font-bold text-[#8A5A00] tabular-nums dark:text-[#F7D463]"
                      >
                        <Star
                          className="w-3.5 h-3.5 fill-[#F5CE52] text-[#8A5A00] dark:text-[#F7D463]"
                          aria-hidden="true"
                        />
                        <span>{book.rating}/5</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C4C40] dark:text-[#C9C0AE]">
                  <span className="font-semibold text-[#231B15] truncate max-w-[190px] sm:max-w-[240px] dark:text-[#F5EFE1]">
                    {book.author}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-bold ${
                      book.status === 'completed'
                        ? 'text-[#145338] dark:text-[#62D39A]'
                        : book.status === 'reading'
                          ? 'text-[#B83220] dark:text-[#FF8A7A]'
                          : 'text-[#5C4C40] dark:text-[#C9C0AE]'
                    }`}
                  >
                    {BOOK_STATUS_LABELS[book.status]}
                  </span>
                  {book.genre && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[160px] sm:max-w-[200px]">
                        {book.genre}
                      </span>
                    </>
                  )}
                  {book.format === 'audiobook' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#145338] font-semibold dark:text-[#62D39A]">
                        <Headphones className="w-3 h-3" aria-hidden="true" />
                        Audiolivro
                      </span>
                    </>
                  )}
                  {book.sharedWithClub && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        title="Compartilhado com amigos e clubes"
                        className="inline-flex items-center gap-1 text-[#145338] font-bold dark:text-[#62D39A]"
                      >
                        <Users className="w-3 h-3" aria-hidden="true" />
                        Amigos e clubes
                      </span>
                    </>
                  )}
                  {updatedLabel && (
                    <>
                      <span aria-hidden="true" className="hidden md:inline">
                        ·
                      </span>
                      <span className="hidden md:inline">
                        Atualizado em {updatedLabel}
                      </span>
                    </>
                  )}
                </div>

                {/* Inline compact progress bar */}
                {book.format !== 'audiobook' && (
                  <div className="pt-0.5 flex items-center gap-2.5 sm:gap-3 max-w-md">
                    <div className="flex-1 h-1.5 rounded-full bg-[#231B15]/14 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#145338]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono font-bold text-[#231B15] tabular-nums whitespace-nowrap dark:text-[#F5EFE1]">
                      {book.currentPage}/{book.totalPages} págs. ({pct}%)
                    </span>
                  </div>
                )}
              </div>

              <ChevronRight
                className="w-4 h-4 text-[#5C4C40] shrink-0 dark:text-[#C9C0AE]"
                aria-hidden="true"
              />
            </button>
          </div>
        );
      })}
    </div>
  );
};
