/**
 * Premium-exclusive personal bookshelf extras:
 * 1. Custom thematic collections/lists (a book can belong to 0, 1, or multiple collections
 *    without duplicating the book in the main shelf).
 * 2. Per-book reading notes (quotes with optional page number & personal impressions).
 *
 * Stored locally per account (Spark-safe, zero Firestore schema impact, zero mutation
 * to GameSaveData v6 19-key schema, and zero competitive advantage).
 */

export interface ShelfCollection {
  id: string;
  name: string;
  bookIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type ReadingNoteKind = 'quote' | 'impression';

export interface BookReadingNote {
  id: string;
  bookId: string;
  kind: ReadingNoteKind;
  text: string;
  page?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryPremiumExtrasState {
  version: 1;
  accountId: string;
  collections: ShelfCollection[];
  notesByBookId: Record<string, BookReadingNote[]>;
  updatedAt: string;
}

export interface CollectionActionResult {
  ok: boolean;
  state: LibraryPremiumExtrasState;
  collection?: ShelfCollection;
  error?: string;
}

export interface ReadingNoteActionResult {
  ok: boolean;
  state: LibraryPremiumExtrasState;
  note?: BookReadingNote;
  error?: string;
}

export const LIBRARY_EXTRAS_STORAGE_PREFIX = 'lendora_library_extras_v1_';
export const MAX_SHELF_COLLECTIONS = 24;
export const MAX_COLLECTION_NAME_LENGTH = 40;
export const MAX_READING_NOTE_LENGTH = 600;
export const MAX_NOTES_PER_BOOK = 100;
export const MAX_NOTE_PAGE_NUMBER = 99999;

export const SUGGESTED_SHELF_COLLECTIONS: readonly string[] = [
  'Clássicos de 2026',
  'Para ler com calma',
  'Presentear',
];

function sanitizeAccountKey(accountId: string | null | undefined): string {
  const cleaned = String(accountId ?? 'local').trim();
  return cleaned ? cleaned.replace(/[^a-zA-Z0-9_-]/g, '_') : 'local';
}

export function getLibraryExtrasStorageKey(accountId: string | null | undefined): string {
  return `${LIBRARY_EXTRAS_STORAGE_PREFIX}${sanitizeAccountKey(accountId)}`;
}

function generateId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}

export function normalizeCollectionName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_COLLECTION_NAME_LENGTH);
}

export function normalizeReadingNoteText(raw: string): string {
  return raw.replace(/\r\n/g, '\n').trim().slice(0, MAX_READING_NOTE_LENGTH);
}

export function normalizeReadingNotePage(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(Math.floor(parsed), MAX_NOTE_PAGE_NUMBER);
}

export function createDefaultLibraryExtras(
  accountId: string | null | undefined,
  nowIso: string = new Date().toISOString()
): LibraryPremiumExtrasState {
  return {
    version: 1,
    accountId: sanitizeAccountKey(accountId),
    collections: [],
    notesByBookId: {},
    updatedAt: nowIso,
  };
}

export function sanitizeLibraryExtrasState(
  raw: unknown,
  accountId: string | null | undefined
): LibraryPremiumExtrasState {
  const safeAccountId = sanitizeAccountKey(accountId);
  const fallback = createDefaultLibraryExtras(safeAccountId);
  if (!raw || typeof raw !== 'object') return fallback;

  const candidate = raw as Partial<LibraryPremiumExtrasState>;
  const seenCollectionIds = new Set<string>();
  const seenCollectionNames = new Set<string>();
  const collections: ShelfCollection[] = [];

  if (Array.isArray(candidate.collections)) {
    for (const item of candidate.collections) {
      if (collections.length >= MAX_SHELF_COLLECTIONS) break;
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
      const name = typeof item.name === 'string' ? normalizeCollectionName(item.name) : '';
      const lowerName = name.toLocaleLowerCase('pt-BR');
      if (!id || !name || seenCollectionIds.has(id) || seenCollectionNames.has(lowerName)) {
        continue;
      }
      seenCollectionIds.add(id);
      seenCollectionNames.add(lowerName);
      const uniqueBookIds = Array.isArray(item.bookIds)
        ? Array.from(
            new Set(
              item.bookIds
                .filter((bookId): bookId is string => typeof bookId === 'string' && bookId.trim().length > 0)
                .map((bookId) => bookId.trim())
            )
          )
        : [];
      const createdAt =
        typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : fallback.updatedAt;
      const updatedAt =
        typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : createdAt;

      collections.push({
        id,
        name,
        bookIds: uniqueBookIds,
        createdAt,
        updatedAt,
      });
    }
  }

  const notesByBookId: Record<string, BookReadingNote[]> = {};
  if (candidate.notesByBookId && typeof candidate.notesByBookId === 'object') {
    for (const [bookId, rawNotes] of Object.entries(candidate.notesByBookId)) {
      const cleanBookId = bookId.trim();
      if (!cleanBookId || !Array.isArray(rawNotes)) continue;
      const seenNoteIds = new Set<string>();
      const validNotes: BookReadingNote[] = [];
      for (const rawNote of rawNotes) {
        if (validNotes.length >= MAX_NOTES_PER_BOOK) break;
        if (!rawNote || typeof rawNote !== 'object') continue;
        const noteId =
          typeof rawNote.id === 'string' && rawNote.id.trim() ? rawNote.id.trim() : '';
        const text =
          typeof rawNote.text === 'string' ? normalizeReadingNoteText(rawNote.text) : '';
        const kind: ReadingNoteKind =
          rawNote.kind === 'quote' || rawNote.kind === 'impression'
            ? rawNote.kind
            : 'impression';
        if (!noteId || !text || seenNoteIds.has(noteId)) continue;
        seenNoteIds.add(noteId);
        const createdAt =
          typeof rawNote.createdAt === 'string' && rawNote.createdAt
            ? rawNote.createdAt
            : fallback.updatedAt;
        const updatedAt =
          typeof rawNote.updatedAt === 'string' && rawNote.updatedAt
            ? rawNote.updatedAt
            : createdAt;
        validNotes.push({
          id: noteId,
          bookId: cleanBookId,
          kind,
          text,
          page: normalizeReadingNotePage(rawNote.page),
          createdAt,
          updatedAt,
        });
      }
      if (validNotes.length > 0) {
        notesByBookId[cleanBookId] = validNotes;
      }
    }
  }

  return {
    version: 1,
    accountId: safeAccountId,
    collections,
    notesByBookId,
    updatedAt:
      typeof candidate.updatedAt === 'string' && candidate.updatedAt
        ? candidate.updatedAt
        : fallback.updatedAt,
  };
}

export function loadLibraryExtras(
  accountId: string | null | undefined
): LibraryPremiumExtrasState {
  const safeAccountId = sanitizeAccountKey(accountId);
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultLibraryExtras(safeAccountId);
  }
  try {
    const raw = window.localStorage.getItem(getLibraryExtrasStorageKey(safeAccountId));
    if (!raw) return createDefaultLibraryExtras(safeAccountId);
    return sanitizeLibraryExtrasState(JSON.parse(raw), safeAccountId);
  } catch {
    return createDefaultLibraryExtras(safeAccountId);
  }
}

export function saveLibraryExtras(state: LibraryPremiumExtrasState): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const sanitized = sanitizeLibraryExtrasState(state, state.accountId);
    window.localStorage.setItem(
      getLibraryExtrasStorageKey(sanitized.accountId),
      JSON.stringify(sanitized)
    );
    return true;
  } catch {
    return false;
  }
}

export function createShelfCollection(
  state: LibraryPremiumExtrasState,
  rawName: string,
  options?: { initialBookId?: string; nowIso?: string; id?: string }
): CollectionActionResult {
  const name = normalizeCollectionName(rawName);
  if (!name) {
    return { ok: false, state, error: 'Dê um nome para a coleção.' };
  }
  const safeCollections = Array.isArray(state?.collections) ? state.collections : [];
  if (safeCollections.length >= MAX_SHELF_COLLECTIONS) {
    return {
      ok: false,
      state: { ...state, collections: safeCollections },
      error: `Limite de ${MAX_SHELF_COLLECTIONS} coleções personalizadas atingido.`,
    };
  }
  const lower = name.toLocaleLowerCase('pt-BR');
  const duplicate = safeCollections.find(
    (col) => typeof col?.name === 'string' && col.name.toLocaleLowerCase('pt-BR') === lower
  );
  if (duplicate) {
    return {
      ok: false,
      state: { ...state, collections: safeCollections },
      error: 'Já existe uma coleção com esse nome.',
    };
  }

  const nowIso = options?.nowIso ?? new Date().toISOString();
  const initialBookId = options?.initialBookId?.trim();
  const created: ShelfCollection = {
    id: options?.id?.trim() || generateId('col'),
    name,
    bookIds: initialBookId ? [initialBookId] : [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    collection: created,
    state: {
      ...state,
      collections: [...safeCollections, created],
      updatedAt: nowIso,
    },
  };
}

export function renameShelfCollection(
  state: LibraryPremiumExtrasState,
  collectionId: string,
  rawNextName: string,
  nowIso: string = new Date().toISOString()
): CollectionActionResult {
  const existing = state.collections.find((col) => col.id === collectionId);
  if (!existing) {
    return { ok: false, state, error: 'Coleção não encontrada.' };
  }
  const name = normalizeCollectionName(rawNextName);
  if (!name) {
    return { ok: false, state, error: 'O nome da coleção não pode ficar vazio.' };
  }
  const lower = name.toLocaleLowerCase('pt-BR');
  const conflict = state.collections.find(
    (col) => col.id !== collectionId && col.name.toLocaleLowerCase('pt-BR') === lower
  );
  if (conflict) {
    return { ok: false, state, error: 'Já existe outra coleção com esse nome.' };
  }
  if (existing.name === name) {
    return { ok: true, state, collection: existing };
  }

  const updated: ShelfCollection = {
    ...existing,
    name,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    collection: updated,
    state: {
      ...state,
      collections: state.collections.map((col) =>
        col.id === collectionId ? updated : col
      ),
      updatedAt: nowIso,
    },
  };
}

export function deleteShelfCollection(
  state: LibraryPremiumExtrasState,
  collectionId: string,
  nowIso: string = new Date().toISOString()
): LibraryPremiumExtrasState {
  const nextCollections = state.collections.filter((col) => col.id !== collectionId);
  if (nextCollections.length === state.collections.length) return state;
  return {
    ...state,
    collections: nextCollections,
    updatedAt: nowIso,
  };
}

/**
 * Associates or removes a book from a specific collection.
 * Because collections store only references (`bookIds`), a book can belong
 * to one or multiple collections simultaneously without duplicating the book
 * on the main bookshelf.
 */
export function toggleBookInCollection(
  state: LibraryPremiumExtrasState,
  collectionId: string,
  bookId: string,
  nowIso: string = new Date().toISOString()
): LibraryPremiumExtrasState {
  const cleanBookId = bookId.trim();
  if (!cleanBookId) return state;

  let changed = false;
  const nextCollections = state.collections.map((col) => {
    if (col.id !== collectionId) return col;
    changed = true;
    const hasBook = col.bookIds.includes(cleanBookId);
    return {
      ...col,
      bookIds: hasBook
        ? col.bookIds.filter((id) => id !== cleanBookId)
        : [...col.bookIds, cleanBookId],
      updatedAt: nowIso,
    };
  });

  if (!changed) return state;
  return {
    ...state,
    collections: nextCollections,
    updatedAt: nowIso,
  };
}

export function getBookCollectionIds(
  collections: readonly ShelfCollection[],
  bookId: string
): string[] {
  return collections.filter((col) => col.bookIds.includes(bookId)).map((col) => col.id);
}

export function addBookReadingNote(
  state: LibraryPremiumExtrasState,
  input: {
    bookId: string;
    kind: ReadingNoteKind;
    text: string;
    page?: number | string | null;
    nowIso?: string;
    id?: string;
  }
): ReadingNoteActionResult {
  const bookId = input.bookId.trim();
  if (!bookId) {
    return { ok: false, state, error: 'Livro inválido.' };
  }
  const text = normalizeReadingNoteText(input.text);
  if (!text) {
    return { ok: false, state, error: 'Escreva a citação ou impressão antes de salvar.' };
  }
  const currentNotes = state.notesByBookId[bookId] ?? [];
  if (currentNotes.length >= MAX_NOTES_PER_BOOK) {
    return {
      ok: false,
      state,
      error: `Limite de ${MAX_NOTES_PER_BOOK} notas neste livro atingido.`,
    };
  }

  const nowIso = input.nowIso ?? new Date().toISOString();
  const kind: ReadingNoteKind = input.kind === 'quote' ? 'quote' : 'impression';
  const created: BookReadingNote = {
    id: input.id?.trim() || generateId('note'),
    bookId,
    kind,
    text,
    page: normalizeReadingNotePage(input.page),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    note: created,
    state: {
      ...state,
      notesByBookId: {
        ...state.notesByBookId,
        [bookId]: [created, ...currentNotes],
      },
      updatedAt: nowIso,
    },
  };
}

export function updateBookReadingNote(
  state: LibraryPremiumExtrasState,
  bookId: string,
  noteId: string,
  patch: {
    kind?: ReadingNoteKind;
    text: string;
    page?: number | string | null;
  },
  nowIso: string = new Date().toISOString()
): ReadingNoteActionResult {
  const currentNotes = state.notesByBookId[bookId] ?? [];
  const existing = currentNotes.find((n) => n.id === noteId);
  if (!existing) {
    return { ok: false, state, error: 'Nota não encontrada.' };
  }
  const text = normalizeReadingNoteText(patch.text);
  if (!text) {
    return { ok: false, state, error: 'A nota não pode ficar vazia.' };
  }

  const updated: BookReadingNote = {
    ...existing,
    kind: patch.kind === 'quote' || patch.kind === 'impression' ? patch.kind : existing.kind,
    text,
    page:
      patch.page === undefined
        ? existing.page ?? null
        : normalizeReadingNotePage(patch.page),
    updatedAt: nowIso,
  };

  return {
    ok: true,
    note: updated,
    state: {
      ...state,
      notesByBookId: {
        ...state.notesByBookId,
        [bookId]: currentNotes.map((n) => (n.id === noteId ? updated : n)),
      },
      updatedAt: nowIso,
    },
  };
}

export function deleteBookReadingNote(
  state: LibraryPremiumExtrasState,
  bookId: string,
  noteId: string,
  nowIso: string = new Date().toISOString()
): LibraryPremiumExtrasState {
  const currentNotes = state.notesByBookId[bookId];
  if (!currentNotes) return state;
  const nextNotes = currentNotes.filter((n) => n.id !== noteId);
  if (nextNotes.length === currentNotes.length) return state;

  const nextNotesByBookId = { ...state.notesByBookId };
  if (nextNotes.length > 0) {
    nextNotesByBookId[bookId] = nextNotes;
  } else {
    delete nextNotesByBookId[bookId];
  }

  return {
    ...state,
    notesByBookId: nextNotesByBookId,
    updatedAt: nowIso,
  };
}

export function pruneRemovedBookFromExtras(
  state: LibraryPremiumExtrasState,
  removedBookId: string,
  nowIso: string = new Date().toISOString()
): LibraryPremiumExtrasState {
  let changed = false;

  const nextCollections = state.collections.map((col) => {
    if (!col.bookIds.includes(removedBookId)) return col;
    changed = true;
    return {
      ...col,
      bookIds: col.bookIds.filter((id) => id !== removedBookId),
      updatedAt: nowIso,
    };
  });

  const nextNotesByBookId = { ...state.notesByBookId };
  if (Object.prototype.hasOwnProperty.call(nextNotesByBookId, removedBookId)) {
    delete nextNotesByBookId[removedBookId];
    changed = true;
  }

  if (!changed) return state;
  return {
    ...state,
    collections: nextCollections,
    notesByBookId: nextNotesByBookId,
    updatedAt: nowIso,
  };
}
