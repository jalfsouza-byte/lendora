import React from 'react';
import { Headphones, Heart, Star, Users } from 'lucide-react';
import type { Book } from '@/src/types/game';
import type { SocialReaction } from '@/src/types/friends';
import { BookCoverArtwork } from './BookCoverArtwork';
import { BOOK_STATUS_LABELS, getBookProgressPercent } from './bookVisuals';

interface BookshelfGridProps {
  books: Book[];
  selectedBookId: string | null;
  bookReactionsByBookId?: Record<string, SocialReaction[]>;
  onSelectBook: (bookId: string) => void;
}

export const BookshelfGrid: React.FC<BookshelfGridProps> = ({
  books,
  selectedBookId,
  bookReactionsByBookId = {},
  onSelectBook,
}) => {
  return (
    <div
      data-testid="library-bookshelf-grid"
      aria-label="Estante virtual de livros"
      className="grid grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-4 pt-0.5 w-full min-w-0"
    >
      {books.map((book) => {
        const isSelected = selectedBookId === book.id;
        const pct = getBookProgressPercent(book);
        const reactions = bookReactionsByBookId[book.id] ?? [];
        const reactionCount = reactions.length;
        const reactionNames = Array.from(
          new Set(reactions.map((r) => r.reactorNickname))
        ).join(', ');
        const showInlineProgress =
          book.status === 'reading' &&
          book.format !== 'audiobook' &&
          !book.completionRewardClaimed &&
          pct > 0;

        return (
          <button
            key={book.id}
            type="button"
            onClick={() => onSelectBook(book.id)}
            aria-label={`Abrir ficha de ${book.title}, de ${book.author}, categoria ${book.genre} — ${BOOK_STATUS_LABELS[book.status]}${
              book.rating ? `, avaliado com ${book.rating} de 5 estrelas` : ''
            }${
              reactionCount > 0
                ? `, ${reactionCount} ${reactionCount === 1 ? 'reação recebida' : 'reações recebidas'}`
                : ''
            }`}
            className={`group flex flex-col min-w-0 text-left rounded-xl sm:rounded-2xl p-1.5 sm:p-2.5 border-[1.5px] sm:border-2 transition-[transform,border-color,background-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF5E8] ${
              isSelected
                ? 'bg-[#F5CE52]/25 border-[#145338] shadow-[0_2px_0_#145338] dark:border-[#62D39A]'
                : 'bg-[#F2EBD9] border-[#231B15]/16 shadow-[0_2px_0_rgba(35,27,21,0.12)] hover:border-[#231B15] hover:shadow-[0_3px_0_#231B15] hover:-translate-y-0.5 dark:bg-[#212A25] dark:border-[#8FA396]/25'
            }`}
          >
            {/* Clean Unobstructed Book Cover Artwork */}
            <div className="w-full transition-transform duration-200 ease-out group-hover:-translate-y-0.5">
              <BookCoverArtwork
                book={book}
                size="sm"
                showStatusRibbon={false}
                showRatingBadge={false}
                showProgressEdge={false}
                className="w-full"
              />
            </div>

            {/* Compact Editorial Metadata Block Below Cover */}
            <div className="mt-1.5 sm:mt-2 flex-1 flex flex-col justify-between gap-1.5 w-full min-w-0 px-0.5">
              <div className="space-y-0.5 min-w-0">
                <p className="font-display font-bold text-[11px] sm:text-[13px] text-[#231B15] leading-tight line-clamp-2 group-hover:text-[#145338] transition-colors dark:text-[#F5EFE1]">
                  {book.title}
                </p>
                <p className="text-[10px] sm:text-[11px] text-[#5C4C40] truncate dark:text-[#C9C0AE]">
                  {book.author}
                </p>
              </div>

              {/* Compact Discreet Footer Under Cover: Progress / Status + Essential Indicators */}
              <div
                data-testid="shelf-book-footer"
                className="pt-1.5 border-t border-[#231B15]/10 flex items-center justify-between gap-1 text-[10px] sm:text-[11px] min-w-0 dark:border-[#8FA396]/25"
              >
                {showInlineProgress ? (
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    <div
                      aria-hidden="true"
                      className="h-1 sm:h-1.5 flex-1 min-w-[16px] max-w-[56px] rounded-full bg-[#231B15]/14 overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-[#145338]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] sm:text-[11px] font-bold text-[#145338] tabular-nums whitespace-nowrap dark:text-[#62D39A]">
                      {pct}%
                    </span>
                  </div>
                ) : (
                  <span
                    className={`truncate font-bold ${
                      book.status === 'completed'
                        ? 'text-[#145338] dark:text-[#62D39A]'
                        : book.status === 'reading'
                          ? 'text-[#B83220] dark:text-[#FF8A7A]'
                          : 'text-[#5C4C40] dark:text-[#C9C0AE]'
                    }`}
                  >
                    {BOOK_STATUS_LABELS[book.status]}
                  </span>
                )}

                <div className="inline-flex items-center gap-1 shrink-0">
                  {reactionCount > 0 && (
                    <span
                      data-testid={`book-reactions-badge-${book.id}`}
                      title={`Reações de ${reactionNames}`}
                      aria-label={`${reactionCount} ${reactionCount === 1 ? 'reação' : 'reações'} de amigos e clubes`}
                      className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-[#FEE2E2] border border-[#B83220]/30 font-mono text-[9.5px] sm:text-[10.5px] font-extrabold text-[#B83220] tabular-nums dark:bg-[#381B1B] dark:text-[#FF8A7A]"
                    >
                      <Heart
                        className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-[#B83220] text-[#B83220] dark:text-[#FF8A7A]"
                        aria-hidden="true"
                      />
                      <span>{reactionCount}</span>
                    </span>
                  )}
                  {book.format === 'audiobook' && (
                    <span
                      title="Audiolivro"
                      aria-label="Audiolivro"
                      className="inline-flex items-center text-[#5C4C40] dark:text-[#C9C0AE]"
                    >
                      <Headphones className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
                  {book.sharedWithClub && reactionCount === 0 && (
                    <span
                      title="Compartilhado com amigos e clubes"
                      aria-label="Compartilhado com amigos e clubes"
                      className="inline-flex items-center text-[#145338] dark:text-[#62D39A]"
                    >
                      <Users className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
                  {book.rating && book.rating >= 1 ? (
                    <span
                      className="inline-flex items-center gap-0.5 font-mono text-[10px] sm:text-[11px] font-bold text-[#8A5A00] tabular-nums dark:text-[#F7D463]"
                      aria-label={`${book.rating} de 5 estrelas`}
                    >
                      <Star
                        className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-[#F5CE52] text-[#8A5A00] dark:text-[#F7D463]"
                        aria-hidden="true"
                      />
                      <span>{book.rating}</span>
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
