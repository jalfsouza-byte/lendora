import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  addBookReadingNote,
  createDefaultLibraryExtras,
  createShelfCollection,
  deleteBookReadingNote,
  deleteShelfCollection,
  getBookCollectionIds,
  pruneRemovedBookFromExtras,
  renameShelfCollection,
  sanitizeLibraryExtrasState,
  toggleBookInCollection,
  updateBookReadingNote,
} from '@/src/engine/libraryPremiumExtras';
import { createDefaultSaveData } from '@/src/engine/gameEngine';
import {
  canUseReadingNotes,
  canUseShelfCollections,
  createDefaultFreeEntitlement,
} from '@/src/types/plan';
import { LibraryView } from '@/src/components/LibraryView';
import { BookDetailSheet } from '@/src/components/library/BookDetailSheet';
import { PremiumFeatureModal } from '@/src/components/PremiumFeatureModal';
import type { Book } from '@/src/types/game';

function makeBook(overrides: Partial<Book> & { id: string; title: string }): Book {
  return {
    id: overrides.id,
    title: overrides.title,
    author: overrides.author ?? 'Machado de Assis',
    genre: overrides.genre ?? 'Clássicos',
    totalPages: overrides.totalPages ?? 320,
    currentPage: overrides.currentPage ?? 84,
    format: overrides.format ?? 'book',
    status: overrides.status ?? 'reading',
    personalReward: overrides.personalReward ?? '',
    completionRewardClaimed: overrides.completionRewardClaimed ?? false,
    epicRewardClaimed: overrides.epicRewardClaimed ?? false,
    createdAt: overrides.createdAt ?? '2026-11-01T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-11-15T10:00:00.000Z',
    rating: overrides.rating ?? null,
    sharedWithClub: overrides.sharedWithClub ?? false,
  };
}

describe('Premium bookshelf collections & per-book reading notes', () => {
  it('gates custom shelf collections and reading notes strictly to Premium accounts', () => {
    assert.equal(canUseShelfCollections('free'), false);
    assert.equal(canUseShelfCollections('premium'), true);
    assert.equal(canUseReadingNotes('free'), false);
    assert.equal(canUseReadingNotes('premium'), true);

    // GameSaveData v6 remains strictly untouched at exact 19 keys
    const save = createDefaultSaveData();
    assert.equal(save.version, 6);
    assert.equal(Object.keys(save).length, 19);
  });

  it('supports creating, renaming, deleting collections and assigning one book to multiple collections without duplication', () => {
    let state = createDefaultLibraryExtras('uid_premium_reader', '2026-12-07T10:00:00.000Z');

    const c1 = createShelfCollection(state, 'Clássicos de 2026', { id: 'col_classics' });
    assert.equal(c1.ok, true);
    state = c1.state;

    // Duplicate name (case-insensitive) is rejected
    const dup = createShelfCollection(state, '  clássicos de 2026 ');
    assert.equal(dup.ok, false);
    assert.equal(state.collections.length, 1);

    const c2 = createShelfCollection(state, 'Para ler com calma', {
      id: 'col_calm',
      initialBookId: 'book_1',
    });
    assert.equal(c2.ok, true);
    state = c2.state;

    // Assign book_1 to BOTH collections — stored as ID references only (zero book duplication)
    state = toggleBookInCollection(state, 'col_classics', 'book_1');
    state = toggleBookInCollection(state, 'col_classics', 'book_2');

    assert.deepEqual(getBookCollectionIds(state.collections, 'book_1'), [
      'col_classics',
      'col_calm',
    ]);
    assert.deepEqual(getBookCollectionIds(state.collections, 'book_2'), ['col_classics']);

    // Rename collection
    const renamed = renameShelfCollection(state, 'col_classics', 'Clássicos Favoritos');
    assert.equal(renamed.ok, true);
    state = renamed.state;
    assert.equal(
      state.collections.find((c) => c.id === 'col_classics')?.name,
      'Clássicos Favoritos'
    );

    // Toggle book_1 out of col_calm while keeping it in col_classics
    state = toggleBookInCollection(state, 'col_calm', 'book_1');
    assert.deepEqual(getBookCollectionIds(state.collections, 'book_1'), ['col_classics']);

    // Delete collection cleanly
    state = deleteShelfCollection(state, 'col_calm');
    assert.equal(state.collections.length, 1);
    assert.equal(state.collections[0].id, 'col_classics');
  });

  it('supports adding, editing, deleting quotes (with optional page) and personal impressions per book and prunes deleted books', () => {
    let state = createDefaultLibraryExtras('uid_premium_reader', '2026-12-07T10:00:00.000Z');
    state = createShelfCollection(state, 'Presentear', {
      id: 'col_gift',
      initialBookId: 'book_1',
    }).state;

    // Add a quote with page number
    const quoteRes = addBookReadingNote(state, {
      id: 'note_q1',
      bookId: 'book_1',
      kind: 'quote',
      text: 'A vida é uma ópera.',
      page: 84,
      nowIso: '2026-12-07T10:01:00.000Z',
    });
    assert.equal(quoteRes.ok, true);
    state = quoteRes.state;

    // Add a personal impression without page
    const impRes = addBookReadingNote(state, {
      id: 'note_i1',
      bookId: 'book_1',
      kind: 'impression',
      text: 'Narrador irresistivelmente irônico nos primeiros capítulos.',
      page: null,
      nowIso: '2026-12-07T10:02:00.000Z',
    });
    assert.equal(impRes.ok, true);
    state = impRes.state;

    assert.equal(state.notesByBookId.book_1.length, 2);
    assert.equal(state.notesByBookId.book_1[0].id, 'note_i1');
    assert.equal(state.notesByBookId.book_1[1].page, 84);

    // Reject empty note text
    const emptyRes = addBookReadingNote(state, {
      bookId: 'book_1',
      kind: 'quote',
      text: '   ',
    });
    assert.equal(emptyRes.ok, false);

    // Edit quote text and page
    const edited = updateBookReadingNote(
      state,
      'book_1',
      'note_q1',
      {
        kind: 'quote',
        text: 'A vida é uma ópera e uma grande ópera.',
        page: 85,
      },
      '2026-12-07T10:05:00.000Z'
    );
    assert.equal(edited.ok, true);
    state = edited.state;
    const updatedQuote = state.notesByBookId.book_1.find((n) => n.id === 'note_q1');
    assert.equal(updatedQuote?.text, 'A vida é uma ópera e uma grande ópera.');
    assert.equal(updatedQuote?.page, 85);

    // Delete single note
    state = deleteBookReadingNote(state, 'book_1', 'note_i1');
    assert.equal(state.notesByBookId.book_1.length, 1);

    // Sanitization preserves valid data cleanly
    const sanitized = sanitizeLibraryExtrasState(state, 'uid_premium_reader');
    assert.equal(sanitized.collections.length, 1);
    assert.equal(sanitized.notesByBookId.book_1.length, 1);

    // Pruning a deleted book cleans both collections and notes
    state = pruneRemovedBookFromExtras(state, 'book_1');
    assert.deepEqual(state.collections[0].bookIds, []);
    assert.equal(state.notesByBookId.book_1, undefined);
  });

  it('renders Free Premium CTA vs Premium collection filter chips inside the collapsible Filtrar panel in LibraryView', () => {
    const books = [
      makeBook({ id: 'b1', title: 'Dom Casmurro' }),
      makeBook({ id: 'b2', title: 'O Hobbit', author: 'J. R. R. Tolkien', genre: 'Fantasia' }),
    ];

    // Collapsed by default: Filtrar panel (including Coleções) stays hidden until expanded
    const collapsedHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        books,
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        planTier: 'free',
        onAddBook: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );
    assert.equal(collapsedHtml.includes('data-testid="library-collections-bar"'), false);

    // Expanded Filtrar panel for Free user shows Premium CTA inside filters
    const freeExpandedHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        books,
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        defaultFiltersExpanded: true,
        planTier: 'free',
        onAddBook: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );
    assert.match(freeExpandedHtml, /data-testid="library-filters-panel"/);
    assert.match(freeExpandedHtml, /data-testid="library-collections-bar"/);
    assert.match(freeExpandedHtml, /data-testid="library-collections-premium-cta"/);
    assert.match(freeExpandedHtml, /Liberar no Premium/);
    assert.equal(freeExpandedHtml.includes('library-create-collection-btn'), false);

    const collections = [
      {
        id: 'col_2026',
        name: 'Clássicos de 2026',
        bookIds: ['b1'],
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
      {
        id: 'col_calm',
        name: 'Para ler com calma',
        bookIds: ['b1', 'b2'],
        createdAt: '2026-12-07T10:00:00.000Z',
        updatedAt: '2026-12-07T10:00:00.000Z',
      },
    ];

    const premiumFilteredHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        books,
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        defaultFiltersExpanded: true,
        planTier: 'premium',
        collections,
        initialCollectionFilter: 'col_2026',
        onAddBook: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );

    assert.match(premiumFilteredHtml, /data-testid="library-filters-panel"/);
    assert.match(premiumFilteredHtml, /data-testid="library-collection-chip-col_2026"/);
    assert.match(premiumFilteredHtml, /data-testid="library-collection-chip-col_calm"/);
    assert.match(premiumFilteredHtml, /data-testid="library-active-collection-actions"/);
    assert.match(premiumFilteredHtml, /data-testid="library-rename-collection-btn"/);
    assert.match(premiumFilteredHtml, /data-testid="library-delete-collection-btn"/);
    // Filtered to col_2026: Dom Casmurro appears, O Hobbit is filtered out
    assert.match(premiumFilteredHtml, /Dom Casmurro/);
    assert.equal(premiumFilteredHtml.includes('O Hobbit'), false);
  });

  it('renders reading notes and multi-collection assignment inside BookDetailSheet for Premium and preview lock for Free', () => {
    const book = makeBook({ id: 'b1', title: 'Dom Casmurro' });

    const freeSheetHtml = renderToStaticMarkup(
      React.createElement(BookDetailSheet, {
        book,
        allBooks: [book],
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        planTier: 'free',
        onClose: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );

    assert.match(freeSheetHtml, /data-testid="book-detail-collections-premium-lock"/);
    assert.match(freeSheetHtml, /data-testid="book-detail-notes-premium-lock"/);
    assert.equal(freeSheetHtml.includes('book-note-add-toggle'), false);

    const premiumSheetHtml = renderToStaticMarkup(
      React.createElement(BookDetailSheet, {
        book,
        allBooks: [book],
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        planTier: 'premium',
        collections: [
          {
            id: 'col_1',
            name: 'Clássicos de 2026',
            bookIds: ['b1'],
            createdAt: '2026-12-07T10:00:00.000Z',
            updatedAt: '2026-12-07T10:00:00.000Z',
          },
          {
            id: 'col_2',
            name: 'Presentear',
            bookIds: ['b1'],
            createdAt: '2026-12-07T10:00:00.000Z',
            updatedAt: '2026-12-07T10:00:00.000Z',
          },
        ],
        bookNotes: [
          {
            id: 'n_quote',
            bookId: 'b1',
            kind: 'quote',
            text: 'Olhos de ressaca.',
            page: 91,
            createdAt: '2026-12-07T10:00:00.000Z',
            updatedAt: '2026-12-07T10:00:00.000Z',
          },
          {
            id: 'n_imp',
            bookId: 'b1',
            kind: 'impression',
            text: 'Leitura envolvente do início ao fim.',
            page: null,
            createdAt: '2026-12-07T10:01:00.000Z',
            updatedAt: '2026-12-07T10:01:00.000Z',
          },
        ],
        onClose: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );

    assert.match(premiumSheetHtml, /data-testid="book-detail-collection-toggle-col_1"/);
    assert.match(premiumSheetHtml, /data-testid="book-detail-collection-toggle-col_2"/);
    assert.match(premiumSheetHtml, /data-testid="book-note-add-toggle"/);
    assert.match(premiumSheetHtml, /data-testid="book-reading-note-n_quote"/);
    assert.match(premiumSheetHtml, /pág\. 91/);
    assert.match(premiumSheetHtml, /“Olhos de ressaca\.”/);
    assert.match(premiumSheetHtml, /data-testid="book-reading-note-n_imp"/);
    assert.match(premiumSheetHtml, /Leitura envolvente do início ao fim\./);
    assert.match(premiumSheetHtml, /data-testid="book-note-edit-n_quote"/);
    assert.match(premiumSheetHtml, /data-testid="book-note-delete-n_quote"/);
  });

  it('lists shelf collections, reading notes, exclusive accessories, mascots, colors, and dual clubs in PremiumFeatureModal', () => {
    const html = renderToStaticMarkup(
      React.createElement(PremiumFeatureModal, {
        isOpen: true,
        onClose: () => {},
        entitlement: createDefaultFreeEntitlement(),
        cloudUser: null,
        highlightedFeature: 'library_collections',
      })
    );

    assert.match(html, /Listas e coleções extras na estante são Premium/);
    assert.match(html, /Listas\/coleções extras na estante e notas de leitura/);
    assert.match(html, /Coleções de acessórios exclusivos/);
    assert.match(html, /Lobo Encadernador/);
    assert.match(html, /Tartaruga Astrônoma/);
    assert.match(html, /Cores dos personagens/);
    assert.match(html, /2 clubes simultâneos/);
    assert.match(html, /Zero vantagem competitiva/);

    const notesModalHtml = renderToStaticMarkup(
      React.createElement(PremiumFeatureModal, {
        isOpen: true,
        onClose: () => {},
        entitlement: createDefaultFreeEntitlement(),
        cloudUser: null,
        highlightedFeature: 'reading_notes',
        contextLabel: 'Dom Casmurro',
      })
    );
    assert.match(notesModalHtml, /Notas de leitura de &quot;Dom Casmurro&quot; são Premium/);
  });
});
