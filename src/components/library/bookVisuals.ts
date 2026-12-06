import type { Book, BookFormat, BookStatus } from '@/src/types/game';

export type LibraryViewMode = 'shelf' | 'list';

export type LibraryTabFilter = 'all' | BookStatus | 'favorites';

export type LibrarySortOption =
  | 'updated_desc'
  | 'created_desc'
  | 'title_asc'
  | 'author_asc'
  | 'rating_desc';

export const BOOK_STATUS_LABELS: Record<BookStatus, string> = {
  reading: 'Lendo',
  want_to_read: 'Quero ler',
  completed: 'Concluído',
  paused: 'Pausado',
};

export const LIBRARY_SORT_OPTIONS: Array<{
  value: LibrarySortOption;
  label: string;
}> = [
  { value: 'updated_desc', label: 'Atualização mais recente' },
  { value: 'created_desc', label: 'Data de cadastro' },
  { value: 'title_asc', label: 'Título (A–Z)' },
  { value: 'author_asc', label: 'Autor (A–Z)' },
  { value: 'rating_desc', label: 'Avaliação pessoal' },
];

export interface IllustratedCoverPalette {
  id: string;
  baseHex: string;
  spineHex: string;
  accentHex: string;
  foilHex: string;
  textHex: string;
  motif: 'leaf' | 'compass' | 'star' | 'crown' | 'quill' | 'lantern';
}

const COVER_PALETTES: IllustratedCoverPalette[] = [
  {
    id: 'bosques_emerald',
    baseHex: '#187a4e',
    spineHex: '#105737',
    accentHex: '#239964',
    foilHex: '#f8d35c',
    textHex: '#fdf9ef',
    motif: 'leaf',
  },
  {
    id: 'porto_cobalt',
    baseHex: '#1f56d6',
    spineHex: '#163d99',
    accentHex: '#356de6',
    foilHex: '#f8d35c',
    textHex: '#fdf9ef',
    motif: 'compass',
  },
  {
    id: 'carmim_real',
    baseHex: '#c83428',
    spineHex: '#8f2219',
    accentHex: '#e04c3e',
    foilHex: '#f8d35c',
    textHex: '#fdf9ef',
    motif: 'crown',
  },
  {
    id: 'colinas_indigo',
    baseHex: '#4b3b9c',
    spineHex: '#32266e',
    accentHex: '#6351b8',
    foilHex: '#f8d35c',
    textHex: '#fdf9ef',
    motif: 'star',
  },
  {
    id: 'ambar_biblioteca',
    baseHex: '#b86814',
    spineHex: '#82470b',
    accentHex: '#d48124',
    foilHex: '#fdf2c4',
    textHex: '#fdf9ef',
    motif: 'lantern',
  },
  {
    id: 'mogno_cronica',
    baseHex: '#7c2d1d',
    spineHex: '#541d12',
    accentHex: '#9c3c28',
    foilHex: '#f8d35c',
    textHex: '#fdf9ef',
    motif: 'quill',
  },
  {
    id: 'turquesa_mapa',
    baseHex: '#146b73',
    spineHex: '#0d4a50',
    accentHex: '#1f8892',
    foilHex: '#f8d35c',
    textHex: '#fdf9ef',
    motif: 'compass',
  },
  {
    id: 'ameixa_contos',
    baseHex: '#7d295c',
    spineHex: '#561b3f',
    accentHex: '#9c3a75',
    foilHex: '#f8d35c',
    textHex: '#fdf9ef',
    motif: 'star',
  },
];

export function getBookCoverPalette(book: Pick<Book, 'id' | 'genre' | 'title'>): IllustratedCoverPalette {
  const seed = `${book.id}:${book.genre || ''}:${book.title || ''}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 9973;
  }
  return COVER_PALETTES[Math.abs(hash) % COVER_PALETTES.length];
}

export function getBookProgressPercent(book: Pick<Book, 'currentPage' | 'totalPages' | 'completionRewardClaimed'>): number {
  if (book.completionRewardClaimed) return 100;
  if (!book.totalPages || book.totalPages <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((book.currentPage / book.totalPages) * 100)));
}

export function formatBookDatePtBr(iso?: string): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function getEffectiveBookUpdatedAt(book: Book): string {
  return book.updatedAt || book.completedAt || book.startedAt || book.createdAt || '';
}

export const BOOK_CATEGORY_OPTIONS = [
  'Fantasia',
  'Ficção Científica',
  'Romance',
  'Suspense',
  'Mistério',
  'Clássico',
  'Não Ficção',
  'Biografia',
  'História',
  'Aventura',
  'Contos',
  'Crônicas',
  'Acadêmicos',
] as const;

export type BookCategoryOption = (typeof BOOK_CATEGORY_OPTIONS)[number];

export const DEFAULT_BOOK_CATEGORY = 'Literatura';

export interface LibraryCategoryFilterOption {
  key: string;
  label: string;
  count: number;
}

export function normalizeBookCategoryKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

const CANONICAL_CATEGORY_BY_KEY: ReadonlyMap<string, string> = new Map([
  ...BOOK_CATEGORY_OPTIONS.map((label) => [normalizeBookCategoryKey(label), label] as const),
  [normalizeBookCategoryKey(DEFAULT_BOOK_CATEGORY), DEFAULT_BOOK_CATEGORY],
]);

export function canonicalizeBookCategory(
  value: string | null | undefined,
  fallback: string = DEFAULT_BOOK_CATEGORY
): string {
  const cleaned = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  const key = normalizeBookCategoryKey(cleaned);
  return CANONICAL_CATEGORY_BY_KEY.get(key) ?? cleaned;
}

export function isPresetBookCategory(value: string | null | undefined): boolean {
  const key = normalizeBookCategoryKey(value ?? '');
  if (!key) return false;
  return BOOK_CATEGORY_OPTIONS.some(
    (option) => normalizeBookCategoryKey(option) === key
  );
}

export function getLibraryCategoryFilterOptions(
  books: Array<Pick<Book, 'genre'>>
): LibraryCategoryFilterOption[] {
  const byKey = new Map<string, LibraryCategoryFilterOption>();

  for (const label of BOOK_CATEGORY_OPTIONS) {
    const key = normalizeBookCategoryKey(label);
    byKey.set(key, { key, label, count: 0 });
  }

  for (const book of books) {
    const canonical = canonicalizeBookCategory(book.genre);
    const key = normalizeBookCategoryKey(canonical);
    if (!key) continue;
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      byKey.set(key, { key, label: canonical, count: 1 });
    }
  }

  return Array.from(byKey.values());
}

function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const PAUSED_INACTIVITY_DAYS = 30;
export const PAUSED_INACTIVITY_MS = PAUSED_INACTIVITY_DAYS * 24 * 60 * 60 * 1000;

export function isFavoriteBook(book: Pick<Book, 'rating'>): boolean {
  return book.rating === 5;
}

export function isPausedBook(
  book: Pick<Book, 'status' | 'updatedAt' | 'completedAt' | 'startedAt' | 'createdAt'>,
  nowMs: number = Date.now()
): boolean {
  if (book.status === 'paused') return true;
  if (book.status !== 'reading') return false;
  const lastUpdatedIso = getEffectiveBookUpdatedAt(book as Book);
  if (!lastUpdatedIso) return false;
  const lastUpdatedMs = Date.parse(lastUpdatedIso);
  if (!Number.isFinite(lastUpdatedMs)) return false;
  return nowMs - lastUpdatedMs > PAUSED_INACTIVITY_MS;
}

export function filterAndSortBooks(
  books: Book[],
  options: {
    statusFilter: LibraryTabFilter;
    categoryFilter?: string;
    formatFilter?: 'all' | BookFormat;
    sharedOnly?: boolean;
    searchQuery: string;
    sortBy: LibrarySortOption;
    nowMs?: number;
  }
): Book[] {
  const {
    statusFilter,
    categoryFilter = 'all',
    formatFilter = 'all',
    sharedOnly = false,
    searchQuery,
    sortBy,
    nowMs = Date.now(),
  } = options;
  const normalizedQuery = normalizeForSearch(searchQuery);
  const normalizedCategoryFilter =
    categoryFilter && categoryFilter !== 'all'
      ? normalizeBookCategoryKey(categoryFilter)
      : '';

  const filtered = books.filter((book) => {
    if (statusFilter === 'favorites') {
      if (!isFavoriteBook(book)) {
        return false;
      }
    } else if (statusFilter === 'paused') {
      if (!isPausedBook(book, nowMs)) {
        return false;
      }
    } else if (statusFilter !== 'all' && book.status !== statusFilter) {
      return false;
    }
    if (formatFilter !== 'all') {
      const effectiveFormat: BookFormat = book.format ?? 'book';
      if (effectiveFormat !== formatFilter) {
        return false;
      }
    }
    if (sharedOnly && !book.sharedWithClub) {
      return false;
    }
    if (normalizedCategoryFilter) {
      const bookCategoryKey = normalizeBookCategoryKey(
        canonicalizeBookCategory(book.genre)
      );
      if (bookCategoryKey !== normalizedCategoryFilter) {
        return false;
      }
    }
    if (normalizedQuery) {
      const hayTitle = normalizeForSearch(book.title);
      const hayAuthor = normalizeForSearch(book.author);
      if (!hayTitle.includes(normalizedQuery) && !hayAuthor.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sortBy) {
      case 'title_asc':
        return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
      case 'author_asc': {
        const cmp = a.author.localeCompare(b.author, 'pt-BR', { sensitivity: 'base' });
        return cmp !== 0
          ? cmp
          : a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
      }
      case 'created_desc':
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      case 'rating_desc': {
        const ra = a.rating ?? 0;
        const rb = b.rating ?? 0;
        if (rb !== ra) return rb - ra;
        return getEffectiveBookUpdatedAt(b).localeCompare(getEffectiveBookUpdatedAt(a));
      }
      case 'updated_desc':
      default: {
        const cmp = getEffectiveBookUpdatedAt(b).localeCompare(getEffectiveBookUpdatedAt(a));
        return cmp !== 0
          ? cmp
          : (b.createdAt || '').localeCompare(a.createdAt || '');
      }
    }
  });

  return sorted;
}
