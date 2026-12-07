import React, { useEffect, useMemo } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  Headphones,
  Plus,
  X,
} from 'lucide-react';
import type { Book, BookStatus } from '@/src/types/game';
import { BookCoverArtwork } from '@/src/components/library/BookCoverArtwork';
import { getBookProgressPercent } from '@/src/components/library/bookVisuals';
import { getSelectableBooksForSession } from './readingHubHelpers';

export function getBookStatusShortLabel(status: BookStatus): string {
  switch (status) {
    case 'reading':
      return 'Lendo agora';
    case 'want_to_read':
      return 'Quero ler';
    case 'paused':
      return 'Pausado';
    case 'completed':
      return 'Concluído';
    default:
      return 'Na estante';
  }
}

interface SessionBookCardProps {
  selectedBook: Book | undefined;
  hasSelectableBooks: boolean;
  onOpenPicker: () => void;
  onAddBookShortcut?: () => void;
}

/**
 * Visual selected-book card shared across all reading session preparation flows.
 * Displays BookCoverArtwork (with Lendora illustrated hardcover fallback when coverUrl
 * is absent or unavailable), title, author, reading status, progress, and a clear
 * "Trocar livro" action.
 */
export const SessionBookCard: React.FC<SessionBookCardProps> = ({
  selectedBook,
  hasSelectableBooks,
  onOpenPicker,
  onAddBookShortcut,
}) => {
  if (!selectedBook) {
    const canShowLibraryShortcut = !hasSelectableBooks && Boolean(onAddBookShortcut);
    return (
      <div className="p-3 sm:p-3.5 rounded-2xl border-2 border-[#231915]/25 bg-[#f9f1de] flex items-center justify-between gap-2.5 sm:gap-3 dark:border-[#8FA396]/35 dark:bg-[#212A25]">
        <div className="flex items-center gap-3 min-w-0">
          <div
            aria-hidden="true"
            className="w-11 h-14 rounded-lg border-2 border-dashed border-[#231915]/40 bg-[#fdf9ef] flex items-center justify-center text-[#554238] shrink-0 dark:border-[#8FA396]/50 dark:bg-[#1E2621] dark:text-[#C9C0AE]"
          >
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-[13px] font-bold text-[#231915] leading-snug dark:text-[#F5EFE1]">
              Sem livro vinculado
            </p>
            <p className="text-[11px] text-[#554238] leading-snug mt-0.5 dark:text-[#C9C0AE]">
              {hasSelectableBooks
                ? 'Leitura avulsa · vincule um livro se desejar.'
                : 'Leitura avulsa · cadastre livros na Estante quando quiser.'}
            </p>
          </div>
        </div>

        {hasSelectableBooks ? (
          <button
            type="button"
            onClick={onOpenPicker}
            className="min-h-[40px] px-3 py-2 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] hover:bg-[#f8d35c] text-[#231915] text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] dark:border-[#64766B] dark:bg-[#1E2621] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Escolher</span>
          </button>
        ) : canShowLibraryShortcut ? (
          <button
            type="button"
            onClick={onAddBookShortcut}
            className="min-h-[40px] px-3 py-2 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] hover:bg-[#f8d35c] text-[#231915] text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] dark:border-[#64766B] dark:bg-[#1E2621] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Estante</span>
          </button>
        ) : null}
      </div>
    );
  }

  const pct = getBookProgressPercent(selectedBook);
  const statusLabel = getBookStatusShortLabel(selectedBook.status);

  return (
    <div className="p-3 sm:p-3.5 rounded-2xl border-2 border-[#231915]/30 bg-[#f9f1de] flex items-center gap-3 sm:gap-3.5 dark:border-[#8FA396]/35 dark:bg-[#212A25]">
      <BookCoverArtwork
        book={selectedBook}
        size="sm"
        showStatusRibbon={false}
        showRatingBadge={false}
        showProgressEdge={true}
        className="w-[52px] sm:w-[58px] shrink-0"
      />

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="min-w-0">
          <p className="text-[11px] font-bold text-[#187a4e] truncate dark:text-[#62D39A]">
            {statusLabel}
            {selectedBook.format === 'audiobook' ? ' · Audiolivro' : ''}
          </p>
          <p className="font-display text-sm sm:text-base font-bold text-[#231915] truncate leading-snug dark:text-[#F5EFE1]">
            {selectedBook.title}
          </p>
          <p className="text-xs text-[#554238] truncate dark:text-[#C9C0AE]">
            {selectedBook.author}
          </p>
        </div>

        {selectedBook.format === 'audiobook' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1f56d6] dark:text-[#82B7FF]">
              <Headphones className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Audiolivro</span>
            </span>
            <button
              type="button"
              onClick={onOpenPicker}
              className="min-h-[36px] px-2.5 py-1 rounded-lg border-2 border-[#231915] bg-[#fdf9ef] hover:bg-[#f8d35c] text-[#231915] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] dark:border-[#64766B] dark:bg-[#1E2621] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
            >
              <ArrowLeftRight className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Trocar livro</span>
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="w-full h-1.5 rounded-full bg-[#e4d6b7] overflow-hidden">
              <div
                className="h-full bg-[#187a4e] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="text-[11px] font-semibold text-[#554238] tabular-nums dark:text-[#C9C0AE]">
                Pág. {selectedBook.currentPage}/{selectedBook.totalPages} ({pct}%)
              </span>
              <button
                type="button"
                onClick={onOpenPicker}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border-2 border-[#231915] bg-[#fdf9ef] hover:bg-[#f8d35c] text-[#231915] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] dark:border-[#64766B] dark:bg-[#1E2621] dark:hover:bg-[#F5CE52] dark:hover:text-[#1B140F] dark:text-[#F5EFE1]"
              >
                <ArrowLeftRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Trocar livro</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface BookSessionPickerModalProps {
  open: boolean;
  books: Book[];
  selectedBookId: string;
  onSelectBook: (bookId: string) => void;
  onNavigateToLibrary?: () => void;
  onClose: () => void;
}

/**
 * Visual bottom-sheet / modal book selector with miniature BookCoverArtwork covers,
 * grouped by "Lendo agora" first and always keeping "Sem livro vinculado" available.
 * Uses z-[60] so it layers cleanly above any parent session modal (z-50).
 */
export const BookSessionPickerModal: React.FC<BookSessionPickerModalProps> = ({
  open,
  books,
  selectedBookId,
  onSelectBook,
  onNavigateToLibrary,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const { readingBooks, otherSelectableBooks } = useMemo(() => {
    const selectable = getSelectableBooksForSession(books);
    const reading = selectable.filter((b) => b.status === 'reading');
    const others = selectable.filter(
      (b) => b.status === 'want_to_read' || b.status === 'paused'
    );
    return { readingBooks: reading, otherSelectableBooks: others };
  }, [books]);

  if (!open) return null;

  const renderBookRow = (book: Book) => {
    const isSelected = book.id === selectedBookId;
    const pct = getBookProgressPercent(book);
    return (
      <button
        key={book.id}
        type="button"
        onClick={() => {
          onSelectBook(book.id);
          onClose();
        }}
        className={`w-full p-2.5 rounded-xl border-2 flex items-center gap-3 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] ${
          isSelected
            ? 'border-[#187a4e] bg-[#eef8f1] dark:border-[#62D39A]'
            : 'border-[#231915]/20 bg-[#fdf9ef] hover:border-[#231915]/60 hover:bg-[#f9f1de] dark:border-[#8FA396]/25 dark:bg-[#1E2621] dark:hover:bg-[#2B3630]'
        }`}
      >
        <BookCoverArtwork
          book={book}
          size="xs"
          showStatusRibbon={false}
          showRatingBadge={false}
          showProgressEdge={true}
          className="w-[40px] shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-[#231915] truncate leading-snug dark:text-[#F5EFE1]">
            {book.title}
          </p>
          <p className="text-xs text-[#554238] truncate dark:text-[#C9C0AE]">{book.author}</p>
          <p className="text-[11px] font-semibold text-[#554238] tabular-nums mt-0.5 dark:text-[#C9C0AE]">
            {getBookStatusShortLabel(book.status)}
            {book.format === 'audiobook'
              ? ' · Audiolivro'
              : ` · ${book.currentPage}/${book.totalPages} págs. (${pct}%)`}
          </p>
        </div>
        {isSelected && (
          <span className="w-7 h-7 rounded-full bg-[#187a4e] text-[#fdf9ef] flex items-center justify-center shrink-0">
            <Check className="w-4 h-4" aria-hidden="true" />
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#231915]/65 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-session-picker-title"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t-[2.5px] border-x-[2.5px] sm:border-[2.5px] border-[#231915] bg-[#fdf9ef] shadow-[0_-6px_24px_rgba(35,25,21,0.28)] sm:shadow-[0_6px_0_#231915] max-h-[82vh] flex flex-col overflow-hidden pb-safe dark:border-[#64766B] dark:bg-[#1E2621]"
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-[#231915]/25" />
        </div>

        <div className="px-5 py-3 border-b border-[#231915]/15 flex items-center justify-between gap-3 shrink-0 dark:border-[#8FA396]/25">
          <h2
            id="book-session-picker-title"
            className="font-display text-lg font-bold text-[#231915] dark:text-[#F5EFE1]"
          >
            Livro desta sessão
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar seletor de livro"
            className="w-9 h-9 rounded-xl border border-[#231915]/25 bg-[#f9f1de] hover:bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:hover:bg-[#324038] dark:text-[#F5EFE1]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Option: No linked book */}
          <button
            type="button"
            onClick={() => {
              onSelectBook('');
              onClose();
            }}
            className={`w-full p-3 rounded-xl border-2 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d] ${
              !selectedBookId
                ? 'border-[#187a4e] bg-[#eef8f1] dark:border-[#62D39A]'
                : 'border-[#231915]/20 bg-[#f9f1de] hover:border-[#231915]/50 dark:border-[#8FA396]/25 dark:bg-[#212A25]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg border border-dashed border-[#231915]/40 bg-[#fdf9ef] flex items-center justify-center text-[#554238] shrink-0 dark:border-[#8FA396]/50 dark:bg-[#1E2621] dark:text-[#C9C0AE]">
                <BookOpen className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#231915] dark:text-[#F5EFE1]">
                  Sem livro vinculado (leitura avulsa)
                </p>
                <p className="text-[11px] text-[#554238] dark:text-[#C9C0AE]">
                  Conta normalmente para ofensiva e Jornada
                </p>
              </div>
            </div>
            {!selectedBookId && (
              <span className="w-7 h-7 rounded-full bg-[#187a4e] text-[#fdf9ef] flex items-center justify-center shrink-0">
                <Check className="w-4 h-4" aria-hidden="true" />
              </span>
            )}
          </button>

          {readingBooks.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#187a4e] dark:text-[#62D39A]">Lendo agora</p>
              <div className="space-y-2">{readingBooks.map(renderBookRow)}</div>
            </div>
          )}

          {otherSelectableBooks.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#554238] dark:text-[#C9C0AE]">
                Na estante (Quero ler / Pausados)
              </p>
              <div className="space-y-2">
                {otherSelectableBooks.map(renderBookRow)}
              </div>
            </div>
          )}

          {readingBooks.length === 0 && otherSelectableBooks.length === 0 && (
            <p className="text-xs text-[#554238] text-center py-2 dark:text-[#C9C0AE]">
              Você ainda não tem livros em andamento na Estante Virtual.
            </p>
          )}
        </div>

        {onNavigateToLibrary && (
          <div className="p-4 border-t border-[#231915]/15 bg-[#f9f1de] shrink-0 dark:border-[#8FA396]/25 dark:bg-[#212A25]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToLibrary();
              }}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl border-2 border-[#231915]/30 bg-[#fdf9ef] hover:border-[#231915] text-xs font-bold text-[#1f56d6] flex items-center justify-center gap-1.5 cursor-pointer dark:border-[#8FA396]/35 dark:bg-[#1E2621] dark:text-[#82B7FF]"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Cadastrar ou gerenciar livros na Estante</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
