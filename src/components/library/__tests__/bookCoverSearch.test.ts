import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addBook,
  createDefaultSaveData,
  updateBook,
  validateBookCoverUrl,
} from '@/src/engine/gameEngine';
import { sanitizeGameSaveForCloud } from '@/src/firebase/payloadSanitizer';
import {
  buildGoogleBooksSearchUrl,
  buildOpenLibrarySearchUrl,
  extractNormalizedIsbn,
  mergeAndDedupeCoverSuggestions,
  normalizeExternalCoverUrl,
  parseGoogleBooksResponse,
  parseOpenLibraryResponse,
  searchBookCovers,
} from '@/src/components/library/bookCoverSearch';

test('1. Short terms ("It"), title+author, and ISBNs are properly encoded for Open Library primary and Google Books fallback', () => {
  assert.equal(extractNormalizedIsbn('978-85-359-0277-8'), '9788535902778');
  assert.equal(extractNormalizedIsbn('ISBN: 0-7475-3269-9'), '0747532699');
  assert.equal(extractNormalizedIsbn('0-14-044913-x'), '014044913X');
  assert.equal(extractNormalizedIsbn('It'), null);

  // Short 2-char term ("It") is wrapped in quotes for Open Library (avoids HTTP 422 min 3 chars) and encoded
  const olShort = buildOpenLibrarySearchUrl({ title: 'It' });
  assert.ok(olShort);
  assert.ok(olShort.startsWith('https://openlibrary.org/search.json?q='));
  assert.ok(olShort.includes('q=%22It%22'));
  assert.ok(olShort.includes('limit=8'));

  // Google Books encodes short term cleanly too
  const gbShort = buildGoogleBooksSearchUrl({ title: 'It' });
  assert.ok(gbShort);
  assert.ok(gbShort.startsWith('https://www.googleapis.com/books/v1/volumes?q=It'));

  // Title + Author combined cleanly with encodeURIComponent
  const olTitleAuthor = buildOpenLibrarySearchUrl({
    title: 'O Senhor dos Anéis',
    author: 'J.R.R. Tolkien',
  });
  assert.ok(olTitleAuthor?.includes(encodeURIComponent('O Senhor dos Anéis J.R.R. Tolkien')));

  const gbTitleAuthor = buildGoogleBooksSearchUrl({
    title: 'Duna',
    author: 'Frank Herbert',
  });
  assert.ok(gbTitleAuthor?.includes(`q=${encodeURIComponent('Duna Frank Herbert')}`));

  // ISBN search
  const olIsbn = buildOpenLibrarySearchUrl({ query: '978-85-359-0277-8' });
  assert.ok(olIsbn?.includes('q=9788535902778'));
  const gbIsbn = buildGoogleBooksSearchUrl({ query: '978-85-359-0277-8' });
  assert.ok(gbIsbn?.includes(`q=${encodeURIComponent('isbn:9788535902778')}`));

  assert.equal(buildOpenLibrarySearchUrl({ title: '   ', author: '' }), null);
  assert.equal(buildGoogleBooksSearchUrl({ title: '   ', author: '' }), null);
});

test('2. External cover URL normalization converts http:// to https:// before validation and rejects dangerous/malformed URLs', () => {
  // Google Books http:// thumbnail is upgraded to https://, edge=curl removed, zoom=5 -> zoom=1
  const upgradedGoogle = normalizeExternalCoverUrl(
    'http://books.google.com/books/content?id=abc123&printsec=frontcover&img=1&zoom=5&edge=curl'
  );
  assert.ok(upgradedGoogle);
  assert.ok(upgradedGoogle.startsWith('https://books.google.com/books/content?'));
  assert.equal(upgradedGoogle.includes('edge=curl'), false);
  assert.ok(upgradedGoogle.includes('zoom=1'));
  assert.equal(validateBookCoverUrl(upgradedGoogle).valid, true);

  // Any returned http:// cover URL is upgraded to https:// before validateBookCoverUrl
  const upgradedGeneric = normalizeExternalCoverUrl(
    'http://covers.openlibrary.org/b/id/8569284-M.jpg'
  );
  assert.equal(upgradedGeneric, 'https://covers.openlibrary.org/b/id/8569284-M.jpg');
  assert.equal(validateBookCoverUrl(upgradedGeneric).valid, true);

  // Dangerous schemes & Base64 data URIs are STRICTLY rejected
  assert.equal(normalizeExternalCoverUrl('data:image/png;base64,iVBORw0KGgo='), null);
  assert.equal(normalizeExternalCoverUrl('javascript:alert(1)'), null);
  assert.equal(normalizeExternalCoverUrl('blob:https://example.com/uuid'), null);
  assert.equal(normalizeExternalCoverUrl('file:///etc/passwd'), null);

  // Oversized URL (> 500 chars) is rejected
  const hugeUrl = `https://covers.openlibrary.org/b/id/${'1'.repeat(490)}.jpg`;
  assert.equal(normalizeExternalCoverUrl(hugeUrl), null);
});

test('3. Open Library is primary (using -M.jpg covers) and automatically falls back to Google Books on failure or empty results', async () => {
  const olItPayload = {
    docs: [
      {
        key: '/works/OL81613W',
        title: 'It',
        author_name: ['Stephen King'],
        cover_i: 8569284,
        first_publish_year: 1986,
      },
      {
        key: '/works/OL_NO_COVER',
        title: 'It (sem capa)',
        author_name: ['Stephen King'],
      },
    ],
  };

  const gbItPayload = {
    items: [
      {
        id: 'vol_it_1',
        volumeInfo: {
          title: 'It: A Coisa',
          authors: ['Stephen King'],
          publishedDate: '1986',
          imageLinks: {
            thumbnail:
              'http://books.google.com/books/content?id=vol_it_1&printsec=frontcover&img=1&zoom=1&edge=curl',
          },
        },
      },
    ],
  };

  assert.equal(parseOpenLibraryResponse(olItPayload).length, 1);
  assert.equal(
    parseOpenLibraryResponse(olItPayload)[0].coverUrl,
    'https://covers.openlibrary.org/b/id/8569284-M.jpg'
  );
  assert.equal(parseGoogleBooksResponse(gbItPayload).length, 1);

  // Case A: Open Library succeeds -> returns immediately without even needing Google Books
  const calledUrlsA: string[] = [];
  const openLibraryPrimaryFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calledUrlsA.push(url);
    if (url.includes('openlibrary.org')) {
      return new Response(JSON.stringify(olItPayload), { status: 200 });
    }
    return new Response('Rate limited', { status: 429 });
  }) as typeof fetch;

  const resPrimary = await searchBookCovers({
    title: 'It',
    fetchImpl: openLibraryPrimaryFetch,
  });
  assert.equal(resPrimary.status, 'ok');
  assert.equal(resPrimary.suggestions.length, 1);
  assert.equal(resPrimary.suggestions[0].source, 'open_library');
  assert.equal(
    resPrimary.suggestions[0].coverUrl,
    'https://covers.openlibrary.org/b/id/8569284-M.jpg'
  );
  assert.equal(calledUrlsA.length, 1);
  assert.ok(calledUrlsA[0].includes('openlibrary.org/search.json'));

  // Case B: Open Library fails (e.g., 503/network) -> falls back automatically to Google Books
  const fallbackOnErrorFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('openlibrary.org')) {
      return new Response('Service Unavailable', { status: 503 });
    }
    return new Response(JSON.stringify(gbItPayload), { status: 200 });
  }) as typeof fetch;

  const resFallbackError = await searchBookCovers({
    title: 'It',
    fetchImpl: fallbackOnErrorFetch,
  });
  assert.equal(resFallbackError.status, 'ok');
  assert.equal(resFallbackError.suggestions.length, 1);
  assert.equal(resFallbackError.suggestions[0].source, 'google_books');
  assert.ok(resFallbackError.suggestions[0].coverUrl.startsWith('https://'));

  // Case C: Open Library returns 0 covers -> falls back automatically to Google Books
  const fallbackOnEmptyFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('openlibrary.org')) {
      return new Response(JSON.stringify({ docs: [] }), { status: 200 });
    }
    return new Response(JSON.stringify(gbItPayload), { status: 200 });
  }) as typeof fetch;

  const resFallbackEmpty = await searchBookCovers({
    title: 'It',
    fetchImpl: fallbackOnEmptyFetch,
  });
  assert.equal(resFallbackEmpty.status, 'ok');
  assert.equal(resFallbackEmpty.suggestions[0].source, 'google_books');

  // Case D: Open Library returns empty and Google Books returns 429 -> returns clean 'empty' (NOT network_error)
  const olEmptyGb429Fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('openlibrary.org')) {
      return new Response(JSON.stringify({ docs: [] }), { status: 200 });
    }
    return new Response('Quota exceeded', { status: 429 });
  }) as typeof fetch;

  const resEmpty = await searchBookCovers({
    title: 'zzzzbooknotfound',
    fetchImpl: olEmptyGb429Fetch,
  });
  assert.equal(resEmpty.status, 'empty');
  assert.equal(resEmpty.suggestions.length, 0);

  // Case E: Both providers fail with network/HTTP error -> friendly network_error
  const bothFailFetch = (async () => {
    throw new Error('Offline');
  }) as typeof fetch;
  const resErr = await searchBookCovers({
    title: 'It',
    fetchImpl: bothFailFetch,
  });
  assert.equal(resErr.status, 'network_error');
  assert.equal(resErr.suggestions.length, 0);
  assert.ok(resErr.message && resErr.message.length > 0);

  // Deduplication prevents duplicate URLs
  const deduped = mergeAndDedupeCoverSuggestions([
    resPrimary.suggestions,
    resPrimary.suggestions,
  ]);
  assert.equal(deduped.length, 1);
});

test('4. Selecting a searched cover and editing book details preserves GameSaveData v6 compatibility and manual non-HTTPS rejection', () => {
  const uid = 'coverTestUser_123456';
  const initial = createDefaultSaveData(uid);
  const searchedCover = 'https://covers.openlibrary.org/b/id/8569284-M.jpg';

  const withBook = addBook(initial, {
    title: 'It',
    author: 'Stephen King',
    genre: 'Terror',
    totalPages: 1104,
    status: 'reading',
    personalReward: 'Café especial',
    coverUrl: searchedCover,
    rating: 5,
    sharedWithClub: true,
  });

  const book = withBook.books[0];
  assert.equal(book.coverUrl, searchedCover);
  assert.equal(book.sharedWithClub, true);

  // Advance pages, then swap cover via edit -> pages, reward, rating, and sharedWithClub remain intact
  const progressed = updateBook(withBook, book.id, { currentPage: 210 });
  const googleCover = normalizeExternalCoverUrl(
    'http://books.google.com/books/content?id=it123&printsec=frontcover&img=1&zoom=1&edge=curl'
  );
  assert.ok(googleCover);

  const updatedCover = updateBook(progressed, book.id, {
    coverUrl: googleCover,
  });
  assert.equal(updatedCover.books[0].coverUrl, googleCover);
  assert.equal(updatedCover.books[0].currentPage, 210);
  assert.equal(updatedCover.books[0].personalReward, 'Café especial');
  assert.equal(updatedCover.books[0].sharedWithClub, true);

  // Manual non-HTTPS URL passed directly to updateBook is still rejected safely
  const rejectedUpdate = updateBook(updatedCover, book.id, {
    coverUrl: 'http://insecure.example.com/bad.jpg',
  });
  assert.equal(rejectedUpdate.books[0].coverUrl, googleCover);

  // Clearing back to default cover (null) works cleanly
  const cleared = updateBook(updatedCover, book.id, { coverUrl: null });
  assert.equal(cleared.books[0].coverUrl, null);

  // Sanitized cloud save remains exact GameSaveData v6 (19 top-level keys)
  const sanitized = sanitizeGameSaveForCloud(updatedCover, uid);
  assert.equal(sanitized.version, 6);
  assert.equal(Object.keys(sanitized).length, 19);
  assert.equal(sanitized.books[0].coverUrl, googleCover);
});
