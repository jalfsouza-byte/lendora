import React, { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { Book } from '@/src/types/game';
import {
  BookSessionPickerModal,
  SessionBookCard,
} from './BookSessionPickerModal';
import { getSelectableBooksForSession } from './readingHubHelpers';

export interface ReadingBookSelectorProps {
  books: Book[];
  selectedBookId: string;
  onSelectBook: (bookId: string) => void;
  onNavigateToLibrary?: () => void;
  label?: string;
  optionalHint?: string;
  accent?: 'green' | 'blue';
}

/**
 * Single shared visual book selector used across ALL reading session preparation flows:
 * - Central de Leitura & TimerView (botão central Ler)
 * - Leitura Livre modal (atalhos da Jornada mobile/desktop e demais entradas)
 * - Roleta (modal e tela cheia)
 *
 * Displays cover artwork (or Lendora illustrated fallback), title, author, reading
 * status, progress, "Trocar livro", and opens the visual shelf-style picker modal
 * with "Sem livro vinculado" always available.
 */
export const ReadingBookSelector: React.FC<ReadingBookSelectorProps> = ({
  books,
  selectedBookId,
  onSelectBook,
  onNavigateToLibrary,
  label = 'Livro desta sessão',
  optionalHint = 'Opcional',
  accent = 'green',
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);

  const selectableBooks = useMemo(
    () => getSelectableBooksForSession(books),
    [books]
  );

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId),
    [books, selectedBookId]
  );

  const iconColor = accent === 'blue' ? 'text-[#1f56d6]' : 'text-[#187a4e]';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#231915] dark:text-[#F5EFE1]">
        <span className="flex items-center gap-1.5 min-w-0">
          <BookOpen className={`w-3.5 h-3.5 shrink-0 ${iconColor}`} aria-hidden="true" />
          <span className="truncate">{label}</span>
        </span>
        {selectableBooks.length > 0 && optionalHint && (
          <span className="text-[11px] font-semibold text-[#554238] shrink-0 dark:text-[#C9C0AE]">
            {optionalHint}
          </span>
        )}
      </div>

      <SessionBookCard
        selectedBook={selectedBook}
        hasSelectableBooks={selectableBooks.length > 0}
        onOpenPicker={() => setPickerOpen(true)}
        onAddBookShortcut={onNavigateToLibrary}
      />

      <BookSessionPickerModal
        open={pickerOpen}
        books={selectableBooks}
        selectedBookId={selectedBookId}
        onSelectBook={onSelectBook}
        onNavigateToLibrary={onNavigateToLibrary}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
};
