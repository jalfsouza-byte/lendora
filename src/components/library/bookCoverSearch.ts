import {
  MAX_BOOK_AUTHOR_LENGTH,
  MAX_BOOK_TITLE_LENGTH,
  validateBookCoverUrl,
} from '@/src/engine/gameEngine';

export type BookCoverSource = 'open_library' | 'google_books';

export interface BookCoverSuggestion {
  id: string;
  title: string;
  author: string;
  coverUrl: string;
  source: BookCoverSource;
  publishedYear?: string | null;
}

export interface BookCoverSearchQuery {
  query?: string;
  title?: string;
  author?: string;
}

export interface BookCoverSearchResult {
  suggestions: BookCoverSuggestion[];
  status: 'ok' | 'empty' | 'network_error';
  message?: string;
}

const DEFAULT_MAX_RESULTS = 6;
const DEFAULT_OPEN_LIBRARY_TIMEOUT_MS = 12000;
const DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS = 8000;

const GOOGLE_COVER_HOSTS = new Set([
  'books.google.com',
  'books.googleusercontent.com',
]);

/**
 * Extracts a clean ISBN-10 or ISBN-13 if the user typed an ISBN (with or without hyphens/spaces).
 */
export function extractNormalizedIsbn(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const stripped = trimmed
    .replace(/^isbn[:\s-]*/i, '')
    .replace(/[\s-]+/g, '')
    .toUpperCase();
  if (/^\d{13}$/.test(stripped)) {
    return stripped;
  }
  if (/^\d{9}[\dX]$/.test(stripped)) {
    return stripped;
  }
  return null;
}

/**
 * Normalizes and validates an external cover URL returned by a public catalog API.
 * - Converts any `http://` cover URL returned by catalog APIs to `https://` before validation.
 * - Strips Google's `edge=curl` parameter and upgrades tiny `zoom=5` thumbnails to `zoom=1`.
 * - Strictly rejects `data:`, `javascript:`, `blob:`, `file:`, and malformed/oversized URLs.
 * - Enforces Lendora's canonical `validateBookCoverUrl` (`https://`, valid hostname, <= 500 chars).
 */
export function normalizeExternalCoverUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let candidate = trimmed;

  try {
    const parsed = new URL(trimmed);

    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    } else if (parsed.protocol !== 'https:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    if (GOOGLE_COVER_HOSTS.has(host)) {
      if (parsed.searchParams.get('edge') === 'curl') {
        parsed.searchParams.delete('edge');
      }
      if (parsed.searchParams.get('zoom') === '5') {
        parsed.searchParams.set('zoom', '1');
      }
    }

    candidate = parsed.toString();
  } catch {
    return null;
  }

  const validation = validateBookCoverUrl(candidate);
  return validation.valid ? validation.normalized : null;
}

/**
 * Resolves the effective user search intent (explicit quick search OR form's title + author).
 */
export function resolveEffectiveSearchTerms(params: BookCoverSearchQuery): {
  isbn: string | null;
  freeQuery: string;
  title: string;
  author: string;
} {
  const customQuery = (params.query ?? '').trim();
  if (customQuery) {
    const isbn = extractNormalizedIsbn(customQuery);
    return {
      isbn,
      freeQuery: customQuery,
      title: '',
      author: '',
    };
  }

  const title = (params.title ?? '').trim();
  const author = (params.author ?? '').trim();
  const isbn = extractNormalizedIsbn(title);

  return {
    isbn,
    freeQuery: [title, author].filter(Boolean).join(' ').trim(),
    title,
    author,
  };
}

/**
 * Builds the primary Open Library search URL (`https://openlibrary.org/search.json?q=...&limit=8`).
 * Note: Open Library's `search.json` enforces a minimum of 3 characters on `q` (HTTP 422 otherwise),
 * so short titles like "It" (2 chars) are safely wrapped in quotes (`"It"`, 4 chars) and URI-encoded.
 */
export function buildOpenLibrarySearchUrl(params: BookCoverSearchQuery): string | null {
  const { isbn, freeQuery } = resolveEffectiveSearchTerms(params);
  const rawTerm = isbn || freeQuery;
  if (!rawTerm) return null;

  const effectiveQuery =
    rawTerm.length < 3 ? `"${rawTerm.replace(/"/g, '')}"` : rawTerm;

  return `https://openlibrary.org/search.json?q=${encodeURIComponent(
    effectiveQuery
  )}&limit=8&fields=key,title,author_name,cover_i,isbn,first_publish_year`;
}

/**
 * Builds the fallback Google Books search URL (`https://www.googleapis.com/books/v1/volumes?q=...`).
 */
export function buildGoogleBooksSearchUrl(params: BookCoverSearchQuery): string | null {
  const { isbn, freeQuery, title, author } = resolveEffectiveSearchTerms(params);
  let q = '';
  if (isbn) {
    q = `isbn:${isbn}`;
  } else if (title && author) {
    q = `${title} ${author}`;
  } else if (freeQuery) {
    q = freeQuery;
  }

  if (!q) return null;

  return `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
    q
  )}&maxResults=8&printType=books`;
}

function cleanText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function extractYear(value: unknown): string | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1000 && value <= 2100) {
    return String(value);
  }
  if (typeof value === 'string') {
    const match = value.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
    if (match) return match[1];
  }
  return null;
}

export function parseOpenLibraryResponse(payload: unknown): BookCoverSuggestion[] {
  if (!payload || typeof payload !== 'object') return [];
  const docs = (payload as { docs?: unknown }).docs;
  if (!Array.isArray(docs)) return [];

  const results: BookCoverSuggestion[] = [];
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i] as {
      key?: unknown;
      title?: unknown;
      author_name?: unknown;
      cover_i?: unknown;
      isbn?: unknown;
      first_publish_year?: unknown;
    };
    if (!doc || typeof doc !== 'object') continue;

    let rawCoverUrl: string | null = null;
    if (typeof doc.cover_i === 'number' && Number.isInteger(doc.cover_i) && doc.cover_i > 0) {
      rawCoverUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`;
    } else if (Array.isArray(doc.isbn)) {
      for (const candidateIsbn of doc.isbn) {
        const cleanIsbn = extractNormalizedIsbn(
          typeof candidateIsbn === 'string' ? candidateIsbn : null
        );
        if (cleanIsbn) {
          rawCoverUrl = `https://covers.openlibrary.org/b/isbn/${cleanIsbn}-M.jpg?default=false`;
          break;
        }
      }
    }

    const coverUrl = normalizeExternalCoverUrl(rawCoverUrl);
    if (!coverUrl) continue;

    const authors = Array.isArray(doc.author_name)
      ? doc.author_name.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      : [];

    results.push({
      id: `ol_${typeof doc.key === 'string' && doc.key ? doc.key.replace(/[^a-zA-Z0-9_-]/g, '') : i}`,
      title: cleanText(doc.title, 'Livro sem título', MAX_BOOK_TITLE_LENGTH),
      author: cleanText(authors[0], 'Autor desconhecido', MAX_BOOK_AUTHOR_LENGTH),
      coverUrl,
      source: 'open_library',
      publishedYear: extractYear(doc.first_publish_year),
    });
  }

  return results;
}

export function parseGoogleBooksResponse(payload: unknown): BookCoverSuggestion[] {
  if (!payload || typeof payload !== 'object') return [];
  const items = (payload as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];

  const results: BookCoverSuggestion[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i] as {
      id?: unknown;
      volumeInfo?: {
        title?: unknown;
        authors?: unknown;
        publishedDate?: unknown;
        imageLinks?: {
          medium?: unknown;
          small?: unknown;
          thumbnail?: unknown;
          smallThumbnail?: unknown;
        };
      };
    };

    const info = item?.volumeInfo;
    if (!info || !info.imageLinks) continue;

    const rawCandidates = [
      info.imageLinks.thumbnail,
      info.imageLinks.small,
      info.imageLinks.medium,
      info.imageLinks.smallThumbnail,
    ];

    let coverUrl: string | null = null;
    for (const raw of rawCandidates) {
      const normalized = normalizeExternalCoverUrl(raw);
      if (normalized) {
        coverUrl = normalized;
        break;
      }
    }
    if (!coverUrl) continue;

    const authors = Array.isArray(info.authors)
      ? info.authors.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
      : [];

    results.push({
      id: `gb_${typeof item.id === 'string' && item.id ? item.id : i}`,
      title: cleanText(info.title, 'Livro sem título', MAX_BOOK_TITLE_LENGTH),
      author: cleanText(authors[0], 'Autor desconhecido', MAX_BOOK_AUTHOR_LENGTH),
      coverUrl,
      source: 'google_books',
      publishedYear: extractYear(info.publishedDate),
    });
  }

  return results;
}

/**
 * Deduplicates cover suggestions while preserving provider priority order.
 */
export function mergeAndDedupeCoverSuggestions(
  lists: BookCoverSuggestion[][],
  maxResults = DEFAULT_MAX_RESULTS
): BookCoverSuggestion[] {
  const seenUrls = new Set<string>();
  const merged: BookCoverSuggestion[] = [];

  for (const list of lists) {
    for (const item of list) {
      if (!item || seenUrls.has(item.coverUrl)) continue;
      seenUrls.add(item.coverUrl);
      merged.push(item);
      if (merged.length >= maxResults) {
        return merged;
      }
    }
  }

  return merged;
}

async function fetchJsonWithIndependentTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<unknown> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      globalThis.clearTimeout(timer);
      throw new Error('ABORTED');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    // Plain GET without custom headers guarantees a CORS simple request in browsers
    const res = await fetchImpl(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    return await res.json();
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Resilient, user-triggered client-side cover search:
 * 1. Primary query on Open Library (`openlibrary.org/search.json?q=...&limit=8`, covers via `covers.openlibrary.org/b/id/{cover_i}-M.jpg`).
 * 2. Automatic fallback to Google Books (`googleapis.com/books/v1/volumes?q=...`) if Open Library fails, times out, or returns zero covers.
 * Runs ONLY when explicitly invoked by the user and normalizes every cover URL to strict HTTPS.
 */
export async function searchBookCovers(
  params: BookCoverSearchQuery & {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
    maxResults?: number;
  }
): Promise<BookCoverSearchResult> {
  const openLibraryUrl = buildOpenLibrarySearchUrl(params);
  const googleUrl = buildGoogleBooksSearchUrl(params);

  if (!openLibraryUrl && !googleUrl) {
    return {
      suggestions: [],
      status: 'empty',
      message: 'Informe um título, autor ou ISBN para buscar capas.',
    };
  }

  const fetchImpl = params.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return {
      suggestions: [],
      status: 'network_error',
      message:
        'Busca automática indisponível neste navegador. Você pode colar um link HTTPS manualmente abaixo.',
    };
  }

  if (params.signal?.aborted) {
    return { suggestions: [], status: 'empty' };
  }

  const maxResults = params.maxResults ?? DEFAULT_MAX_RESULTS;
  const openLibTimeout = params.timeoutMs ?? DEFAULT_OPEN_LIBRARY_TIMEOUT_MS;
  const googleTimeout = params.timeoutMs ?? DEFAULT_GOOGLE_BOOKS_TIMEOUT_MS;

  let anyProviderSucceeded = false;
  let openLibraryItems: BookCoverSuggestion[] = [];

  // 1. Primary provider: Open Library
  if (openLibraryUrl) {
    try {
      const data = await fetchJsonWithIndependentTimeout(
        openLibraryUrl,
        fetchImpl,
        openLibTimeout,
        params.signal
      );
      anyProviderSucceeded = true;
      openLibraryItems = mergeAndDedupeCoverSuggestions(
        [parseOpenLibraryResponse(data)],
        maxResults
      );
    } catch {
      if (params.signal?.aborted) {
        return { suggestions: [], status: 'empty' };
      }
      // Proceed silently to Google Books fallback
    }
  }

  if (openLibraryItems.length > 0) {
    return {
      suggestions: openLibraryItems,
      status: 'ok',
    };
  }

  // 2. Automatic fallback provider: Google Books
  let googleItems: BookCoverSuggestion[] = [];
  if (googleUrl) {
    try {
      const data = await fetchJsonWithIndependentTimeout(
        googleUrl,
        fetchImpl,
        googleTimeout,
        params.signal
      );
      anyProviderSucceeded = true;
      googleItems = mergeAndDedupeCoverSuggestions(
        [parseGoogleBooksResponse(data)],
        maxResults
      );
    } catch {
      if (params.signal?.aborted) {
        return { suggestions: [], status: 'empty' };
      }
    }
  }

  if (googleItems.length > 0) {
    return {
      suggestions: googleItems,
      status: 'ok',
    };
  }

  if (!anyProviderSucceeded) {
    return {
      suggestions: [],
      status: 'network_error',
      message:
        'Não foi possível consultar os catálogos de capas agora. Verifique sua conexão ou cole uma URL HTTPS manualmente.',
    };
  }

  return {
    suggestions: [],
    status: 'empty',
    message:
      'Nenhuma capa encontrada para essa busca. Tente simplificar o título, pesquisar pelo ISBN ou colar uma URL HTTPS manualmente.',
  };
}
