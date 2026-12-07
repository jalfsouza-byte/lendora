import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LibraryView } from '@/src/components/LibraryView';
import { ProfileView } from '@/src/components/ProfileView';
import { BookDetailSheet } from '@/src/components/library/BookDetailSheet';
import { BookshelfGrid } from '@/src/components/library/BookshelfGrid';
import { BookListView } from '@/src/components/library/BookListView';
import { filterAndSortBooks } from '@/src/components/library/bookVisuals';
import { createDefaultCoinWallet } from '@/src/engine/coinEconomy';
import {
  CURRENT_SAVE_VERSION,
  addBook,
  createDefaultSaveData,
} from '@/src/engine/gameEngine';
import type { Book } from '@/src/types/game';

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function makeSampleBooks(): Book[] {
  let save = createDefaultSaveData('u_lib_test');
  save = addBook(save, {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 656,
    status: 'reading',
    personalReward: 'Café especial',
    format: 'book',
    rating: 5,
    sharedWithClub: true,
    coverUrl: 'https://covers.openlibrary.org/b/id/8231856-L.jpg',
  });
  save = addBook(save, {
    title: 'Crônicas de Uma Cidade',
    author: 'José Saramago',
    genre: 'Crônicas',
    totalPages: 240,
    status: 'completed',
    personalReward: '',
    format: 'book',
    rating: 4,
    sharedWithClub: false,
  });
  save = addBook(save, {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    status: 'want_to_read',
    personalReward: '',
    format: 'audiobook',
    sharedWithClub: false,
  });
  // Ensure deterministic progress on the reading book
  save.books = save.books.map((book) =>
    book.title === 'O Nome do Vento' ? { ...book, currentPage: 328 } : book
  );
  return save.books;
}

describe('LibraryView & Shelf — Editorial Craft & Mobile/Tablet/Desktop Responsiveness', () => {
  it('keeps the filter panel collapsed by default, shows an active-filter indicator when filtered, and expands cleanly without clipping or horizontal scrollbars', () => {
    const librarySrc = readSrc('src/components/LibraryView.tsx');
    const detailSheetSrc = readSrc('src/components/library/BookDetailSheet.tsx');
    const books = makeSampleBooks();

    const baseProps = {
      books,
      epicMissions: [],
      missionHistory: [],
      activeMission: null,
      personalRewards: [],
      rewardLedger: [],
      adventureLog: [],
      isReadingLocked: false,
      hasActiveClub: true,
      activeClubName: 'Clube da Coruja',
      onAddBook: () => {},
      onUpdateBook: () => {},
      onCompleteBook: () => {},
      onDeleteBook: () => {},
    };

    // 1. Default state: lean 2-row editorial controls box with advanced filter panel collapsed by default
    const defaultHtml = renderToStaticMarkup(React.createElement(LibraryView, baseProps));

    // Light editorial canvas, overflow protection & bottom nav clearance preserved
    assert.match(librarySrc, /min-h-full bg-\[#FAF5E8\] text-\[#231B15\] overflow-x-clip/);
    assert.equal(librarySrc.includes('overflow-x-auto'), false);
    assert.match(defaultHtml, /pb-24/);
    assert.match(defaultHtml, /bg-\[#F2EBD9\]/);
    assert.match(defaultHtml, /Biblioteca de Lendora/);

    // Row 1: compact search + Filtrar button (collapsed), no inline clear when unfiltered, zero duplicate format controls
    assert.match(defaultHtml, /data-testid="library-top-toolbar"/);
    assert.match(defaultHtml, /data-testid="library-search-input"/);
    assert.match(defaultHtml, /placeholder="Buscar na sua estante\.\.\."/);
    assert.match(defaultHtml, /data-testid="library-filters-toggle"/);
    assert.match(defaultHtml, /aria-expanded="false"/);
    assert.match(defaultHtml, /<span>Filtrar<\/span>/);
    assert.equal(defaultHtml.includes('data-testid="library-filters-panel"'), false);
    assert.equal(defaultHtml.includes('data-testid="library-active-filters-indicator"'), false);
    assert.equal(defaultHtml.includes('data-testid="library-clear-filters-inline"'), false);
    assert.equal(defaultHtml.includes('data-testid="library-active-filters-bar"'), false);
    assert.equal(defaultHtml.includes('data-testid="library-format-shortcuts"'), false);
    assert.equal(defaultHtml.includes('data-testid="library-format-filter"'), false);

    // Row 2: single-row status tabs + inline book count + compact Estante/Lista & Ordenar controls (no extra 3rd strip)
    assert.match(defaultHtml, /data-testid="library-secondary-row"/);
    assert.match(defaultHtml, /data-testid="library-status-tablist"/);
    assert.match(defaultHtml, /border-b-\[3px\]/);
    assert.match(defaultHtml, /border-\[#1A4D38\]/);
    assert.match(defaultHtml, /whitespace-nowrap/);
    for (const label of ['Tudo', 'Lendo', 'Favoritos', 'Quero ler', 'Concluídos', 'Pausados']) {
      assert.ok(
        defaultHtml.includes(`>${label}</span>`),
        `Expected full single-row status tab label: ${label}`
      );
    }

    assert.match(defaultHtml, /data-testid="library-summary-bar"/);
    assert.match(defaultHtml, /data-testid="library-filtered-summary"/);
    assert.match(defaultHtml, /livros/);
    assert.match(defaultHtml, /data-testid="library-view-mode-toggle"/);
    assert.match(defaultHtml, /<span>Estante<\/span>/);
    assert.match(defaultHtml, /<span>Lista<\/span>/);
    assert.match(defaultHtml, /data-testid="library-sort-control"/);
    assert.match(defaultHtml, /Ordenar livros/);
    assert.match(defaultHtml, /Atualização mais recente/);
    assert.match(defaultHtml, /data-testid="library-bookshelf-grid"/);

    // 2. Collapsed with active filters: displays visual indicator badge + compact inline clear in Row 1 (no extra footer bar)
    const filteredCollapsedHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        ...baseProps,
        initialStatusFilter: 'reading',
        initialSearchQuery: 'Vento',
      })
    );
    assert.match(filteredCollapsedHtml, /aria-expanded="false"/);
    assert.match(filteredCollapsedHtml, /data-testid="library-active-filters-indicator"/);
    assert.match(filteredCollapsedHtml, /2 filtros ativos/);
    assert.match(filteredCollapsedHtml, /data-testid="library-clear-filters-inline"/);
    assert.match(filteredCollapsedHtml, /Limpar filtros/);
    assert.equal(filteredCollapsedHtml.includes('data-testid="library-active-filters-bar"'), false);
    assert.match(filteredCollapsedHtml, /O Nome do Vento/);
    assert.equal(filteredCollapsedHtml.includes('Duna'), false);

    // 2b. Favorites tab includes ONLY 5-star rated books (4-star and unrated excluded)
    const favoritesHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        ...baseProps,
        initialStatusFilter: 'favorites',
      })
    );
    assert.match(favoritesHtml, /O Nome do Vento/);
    assert.equal(favoritesHtml.includes('Crônicas de Uma Cidade'), false);
    assert.equal(favoritesHtml.includes('Duna'), false);

    // 2c. Paused tab includes explicit paused books AND reading books updated > 30 days ago (never breaks recent or undated books)
    const nowMs = Date.parse('2026-12-04T12:00:00.000Z');
    const dayMs = 24 * 60 * 60 * 1000;
    const pausedTestBooks: Book[] = [
      {
        ...books[0],
        id: 'stale_reading',
        title: 'Leitura Antiga',
        status: 'reading',
        updatedAt: new Date(nowMs - 31 * dayMs).toISOString(),
      },
      {
        ...books[0],
        id: 'recent_reading',
        title: 'Leitura Recente',
        status: 'reading',
        updatedAt: new Date(nowMs - 29 * dayMs).toISOString(),
      },
      {
        ...books[0],
        id: 'undated_reading',
        title: 'Leitura Sem Data',
        status: 'reading',
        createdAt: '',
        updatedAt: undefined,
        startedAt: undefined,
        completedAt: undefined,
      },
      {
        ...books[1],
        id: 'old_completed',
        title: 'Concluído Antigo',
        status: 'completed',
        updatedAt: new Date(nowMs - 60 * dayMs).toISOString(),
      },
      {
        ...books[2],
        id: 'explicit_paused',
        title: 'Pausado Manual',
        status: 'paused',
        updatedAt: new Date(nowMs - 2 * dayMs).toISOString(),
      },
    ];
    const pausedResult = filterAndSortBooks(pausedTestBooks, {
      statusFilter: 'paused',
      searchQuery: '',
      sortBy: 'title_asc',
      nowMs,
    });
    assert.deepEqual(
      pausedResult.map((b) => b.title),
      ['Leitura Antiga', 'Pausado Manual']
    );

    const audiobookHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        ...baseProps,
        initialFormatFilter: 'audiobook',
      })
    );
    assert.match(audiobookHtml, /Duna/);
    assert.equal(audiobookHtml.includes('O Nome do Vento'), false);

    // 3. Expanded state: advanced filter drawer is the single home for category, format (Todos/Livro/Audiolivro) & friends/clubs opt-in filter
    const expandedHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        ...baseProps,
        defaultFiltersExpanded: true,
      })
    );
    assert.match(expandedHtml, /aria-expanded="true"/);
    assert.match(expandedHtml, /data-testid="library-filters-panel"/);
    assert.match(expandedHtml, /data-testid="library-filter-controls"/);
    assert.match(expandedHtml, /Todas as categorias/);
    assert.match(expandedHtml, /data-testid="library-format-filter"/);
    assert.match(expandedHtml, /data-testid="library-format-option-all"/);
    assert.match(expandedHtml, /data-testid="library-format-option-book"/);
    assert.match(expandedHtml, /data-testid="library-format-option-audiobook"/);
    assert.match(expandedHtml, /Compartilhados com amigos e clubes/);

    // No-results empty state supports both "Limpar filtros" and "Cadastrar livro"
    assert.match(librarySrc, /data-testid="library-no-results-state"/);
    assert.match(librarySrc, /<span>Limpar filtros<\/span>/);
    assert.match(librarySrc, /<span>Cadastrar livro<\/span>/);

    // Opt-in book sharing explicitly covers BOTH friends and clubs across LibraryView & BookDetailSheet
    assert.match(librarySrc, /Compartilhar este livro com amigos e clubes/);
    assert.equal(librarySrc.includes('Compartilhar este livro com meu clube'), false);
    assert.match(detailSheetSrc, /Compartilhar este livro com amigos e clubes/);
    assert.equal(detailSheetSrc.includes('Compartilhar este livro com meu clube'), false);

    const sharedBook = books.find((b) => b.sharedWithClub);
    const privateBook = books.find((b) => !b.sharedWithClub);
    assert.ok(sharedBook, 'Expected a shared book in sample shelf');
    assert.ok(privateBook, 'Expected a private book in sample shelf');

    const sharedDetailHtml = renderToStaticMarkup(
      React.createElement(BookDetailSheet, {
        book: sharedBook,
        allBooks: books,
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        hasActiveClub: true,
        activeClubName: 'Clube da Coruja',
        onClose: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );
    assert.match(sharedDetailHtml, /Compartilhar este livro com amigos e clubes/);
    assert.match(sharedDetailHtml, /Amigos e clubes/);
    assert.match(sharedDetailHtml, /Visível para seus amigos conectados/);

    const privateDetailHtml = renderToStaticMarkup(
      React.createElement(BookDetailSheet, {
        book: privateBook,
        allBooks: books,
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        hasActiveClub: false,
        activeClubName: null,
        onClose: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );
    assert.match(privateDetailHtml, /Compartilhar este livro com amigos e clubes/);
    assert.match(privateDetailHtml, /Privado/);
    assert.match(privateDetailHtml, /oculto para amigos e clubes/);
  });

  it('uses a compact 3-column mobile / 4-column larger-screen shelf grid without horizontal scrollbar, with discreet cover footer and unobstructed artwork', () => {
    const books = makeSampleBooks();
    const gridSrc = readSrc('src/components/library/BookshelfGrid.tsx');
    const coverSrc = readSrc('src/components/library/BookCoverArtwork.tsx');

    // Exact 3 mobile / 4 larger screens compact grid with balanced gap and zero horizontal scroll
    assert.match(gridSrc, /grid-cols-3 md:grid-cols-4 gap-2\.5 sm:gap-4/);
    assert.equal(gridSrc.includes('overflow-x-auto'), false);
    assert.equal(gridSrc.includes('overflow-x-scroll'), false);
    // Covers inside shelf grid keep artwork unobstructed (no ribbons, no rating overlays, no bottom bar overlays)
    assert.match(gridSrc, /showStatusRibbon=\{false\}/);
    assert.match(gridSrc, /showRatingBadge=\{false\}/);
    assert.match(gridSrc, /showProgressEdge=\{false\}/);
    // Crisp #231B15 editorial outline on book covers
    assert.match(coverSrc, /border-\[#231B15\]/);

    const gridHtml = renderToStaticMarkup(
      React.createElement(BookshelfGrid, {
        books,
        selectedBookId: null,
        onSelectBook: () => {},
      })
    );

    assert.match(gridHtml, /data-testid="library-bookshelf-grid"/);
    assert.match(gridHtml, /grid-cols-3 md:grid-cols-4 gap-2\.5 sm:gap-4/);
    assert.match(gridHtml, /data-testid="shelf-book-footer"/);
    assert.match(gridHtml, /O Nome do Vento/);
    assert.match(gridHtml, /50%/);
    assert.match(gridHtml, /Compartilhado com amigos e clubes/);
    // No overlaid ribbon titles on shelf covers
    assert.equal(gridHtml.includes('title="Lendo agora"'), false);
    assert.equal(gridHtml.includes('title="Livro concluído"'), false);

    // List view renders clean #F2EBD9 editorial ledger with full metadata
    const listHtml = renderToStaticMarkup(
      React.createElement(BookListView, {
        books,
        selectedBookId: books[0].id,
        onSelectBook: () => {},
      })
    );

    assert.match(listHtml, /data-testid="library-book-list"/);
    assert.match(listHtml, /bg-\[#F2EBD9\]/);
    assert.match(listHtml, /O Nome do Vento/);
    assert.match(listHtml, /328\/656 págs\. \(50%\)/);
    assert.match(listHtml, /Audiolivro/);
    assert.match(listHtml, /Amigos e clubes/);
  });

  it('renders friendly empty shelf state and preserves accent-insensitive search, filtering, sorting, and GameSaveData v6 schema', () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(LibraryView, {
        books: [],
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: [],
        isReadingLocked: false,
        onAddBook: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );

    assert.match(emptyHtml, /data-testid="library-empty-state"/);
    assert.match(emptyHtml, /Cadastrar primeiro livro/);

    // Accent-insensitive search + category + sort still work without regression
    const books = makeSampleBooks();
    const searchMatch = filterAndSortBooks(books, {
      statusFilter: 'all',
      categoryFilter: 'all',
      searchQuery: 'cronicas jose',
      sortBy: 'title_asc',
    });
    // Single-term accent-insensitive matches title and author
    assert.equal(searchMatch.length, 0);

    const accentTitleMatch = filterAndSortBooks(books, {
      statusFilter: 'completed',
      categoryFilter: 'Crônicas',
      searchQuery: 'cronicas',
      sortBy: 'rating_desc',
    });
    assert.deepEqual(
      accentTitleMatch.map((b) => b.title),
      ['Crônicas de Uma Cidade']
    );

    const accentAuthorMatch = filterAndSortBooks(books, {
      statusFilter: 'all',
      categoryFilter: 'all',
      searchQuery: 'jose saramago',
      sortBy: 'author_asc',
    });
    assert.deepEqual(
      accentAuthorMatch.map((b) => b.title),
      ['Crônicas de Uma Cidade']
    );

    // GameSaveData v6 exact 19-key schema & private-by-default opt-in sharing preserved
    let save = createDefaultSaveData('u_schema_check');
    save = addBook(save, {
      title: 'Memórias Póstumas',
      author: 'Machado de Assis',
      genre: 'Clássico',
      totalPages: 256,
      status: 'want_to_read',
      personalReward: 'Bolo de cenoura',
    });
    assert.equal(save.version, CURRENT_SAVE_VERSION);
    assert.equal(save.version, 6);
    assert.equal(Object.keys(save).length, 19);
    assert.equal(save.books[0].sharedWithClub, false);
  });
});

describe('ProfileView — Editorial Hero, Compact Metrics Strip & Visual Appearance Cards', () => {
  it('renders clear profile hero, compact personal metrics strip, visual appearance cards, and clean separation from settings without forbidden copy', () => {
    let save = createDefaultSaveData('u_profile_editorial');
    save = addBook(save, {
      title: 'A Hora da Estrela',
      author: 'Clarice Lispector',
      genre: 'Literatura Brasileira',
      totalPages: 96,
      status: 'completed',
      personalReward: '',
    });
    save.profile.name = 'Marina Leitora';
    save.board.currentTile = 24;

    const wallet = {
      ...createDefaultCoinWallet('u_profile_editorial'),
      balance: 260,
    };

    const html = renderToStaticMarkup(
      React.createElement(ProfileView, {
        saveData: save,
        hasActiveMission: false,
        hasPreDemoBackup: false,
        cloudUser: null,
        cloudStatus: 'signed_out',
        cloudError: null,
        cloudRevision: 0,
        cloudMigratedFromLocal: false,
        lastSyncedAt: null,
        authBusy: false,
        showRedirectFallback: false,
        onSignInGoogle: () => {},
        onSignInGoogleRedirect: () => {},
        onSignOutGoogle: () => {},
        onRetryCloudSync: () => {},
        onReloadFromCloud: () => {},
        onOpenCloudImport: () => {},
        onUpdateProfile: () => {},
        onRestorePreDemo: () => {},
        onImportSave: () => true,
        onResetAdventure: () => {},
        streakSummary: {
          timeZone: 'America/Sao_Paulo',
          todayKey: '2026-12-03',
          currentStreak: 7,
          longestStreak: 12,
          totalCompletedDays: 21,
          todayEffectiveMs: 12 * 60 * 1000,
          todayEffectiveMinutes: 12,
          todayGoalMet: true,
          todayRemainingMs: 0,
          todayRemainingMinutes: 0,
          todayProgressRatio: 1,
          streakState: 'completed_today',
          daysByKey: {},
          completedDateKeys: ['2026-12-03'],
          earliestDateKey: '2026-11-12',
          hasLegacySessionsWithoutReliableTime: false,
          excludedFutureSessionsCount: 0,
          validSessionsCount: 21,
        },
        coinWallet: wallet,
        onOpenCoinShop: () => {},
        onBuyCosmetic: () => {},
        onToggleEquipCosmetic: () => {},
        onResetPawnColor: () => {},
        hasActiveClub: true,
        challengesAlertCount: 2,
        collectionAlertCount: 3,
      })
    );

    // Light editorial surface, overflow protection & comfortable mobile bottom nav clearance
    assert.match(html, /min-h-full bg-\[#FAF5E8\] text-\[#231B15\] overflow-x-clip/);
    assert.match(html, /pb-24/);

    // Editorial Profile Hero + Bio without redundant 4-stat grid or Loja shortcut
    assert.match(html, /data-testid="profile-hero-header"/);
    assert.match(html, /Marina Leitora/);
    assert.match(html, /data-testid="profile-reader-bio"/);
    assert.equal(html.includes('data-testid="profile-metrics-strip"'), false);
    assert.equal(html.includes('Casas na trilha'), false);
    assert.equal(html.includes('Livros concluídos'), false);
    assert.equal(html.includes('Tempo de leitura'), false);
    assert.equal(html.includes('Ofensiva atual'), false);
    assert.equal(html.includes('data-testid="profile-open-coin-shop"'), false);

    // Visual Appearance Choice Cards + Mascot + Accessory Picker
    assert.match(html, /data-testid="profile-pawn-appearance-picker"/);
    assert.match(html, /data-testid="profile-appearance-cards-grid"/);
    assert.match(html, /data-testid="profile-appearance-default-owl"/);
    assert.match(html, /data-testid="profile-accessory-picker"/);
    assert.match(html, /data-testid="profile-mascot-selector"/);

    // Clean Perfil vs icon-only Configurações switcher & 3-column mobile character/appearance grids
    assert.match(html, /data-testid="profile-subnav"/);
    assert.match(html, /data-testid="profile-tab-perfil"/);
    assert.match(html, /data-testid="profile-tab-configuracoes"/);
    const settingsTabMatch = html.match(/<button[^>]*data-testid="profile-tab-configuracoes"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(settingsTabMatch, 'Configurações tab button should render');
    assert.match(settingsTabMatch[0], /aria-label="Configurações"/);
    assert.match(settingsTabMatch[0], /title="Configurações"/);
    assert.equal(
      settingsTabMatch[1].replace(/<[^>]+>/g, '').trim(),
      '',
      'Configurações tab button should render only the gear icon without visible text'
    );
    assert.match(html, /data-testid="profile-panel-perfil"/);
    assert.match(html, /id="profile-reader-name"/);
    assert.match(html, /data-testid="profile-save-identity"/);
    assert.match(html, /Salvar Perfil/);
    assert.match(html, /grid-cols-3 gap-2 sm:gap-3/);
    // Relocated adventure shortcuts render at the very bottom of Perfil after referral section
    assert.match(html, /data-testid="profile-shortcuts-section"/);
    assert.match(html, /data-testid="profile-shortcut-club"/);
    assert.match(html, /data-testid="profile-shortcut-rhythm"/);
    assert.match(html, /data-testid="profile-shortcut-challenges"/);
    assert.match(html, /data-testid="profile-shortcut-collections"/);
    assert.match(html, /Pódio e metas/);
    assert.match(html, /Bingo Literário 4×4/);
    assert.match(html, /Troféus e Relíquias/);
    assert.ok(
      html.indexOf('data-testid="profile-shortcuts-section"') >
        html.indexOf('data-testid="profile-referral-section"'),
      'Shortcuts section must appear at the very end of the Perfil tab'
    );
    // Avoids repeating coin balance redundantly inside Perfil
    assert.equal(html.includes('260 moedas'), false);
    assert.equal(html.includes('Loja de Moedas (260)'), false);

    // Zero forbidden copy or raw hex codes in visible text
    const visibleText = html.replace(/<[^>]+>/g, ' ');
    assert.equal(visibleText.includes('Título na guilda'), false);
    assert.equal(visibleText.includes('Missões Épicas'), false);
    assert.equal(visibleText.includes('Bingo e Épicas'), false);
    assert.equal(/#[0-9A-Fa-f]{6}/.test(visibleText), false);

    // Configurações tab: 3 compact editorial blocks without truncated sync metadata
    const settingsHtml = renderToStaticMarkup(
      React.createElement(ProfileView, {
        saveData: save,
        hasActiveMission: false,
        hasPreDemoBackup: false,
        initialSection: 'configuracoes',
        cloudUser: {
          uid: 'u_profile_editorial',
          displayName: 'Marina Leitora',
          email: 'marina@example.com',
          photoURL: null,
          emailVerified: true,
        },
        cloudStatus: 'synced',
        cloudError: null,
        cloudRevision: 4,
        cloudMigratedFromLocal: true,
        lastSyncedAt: '2026-12-04T15:30:00.000Z',
        authBusy: false,
        showRedirectFallback: false,
        onSignInGoogle: () => {},
        onSignInGoogleRedirect: () => {},
        onSignOutGoogle: () => {},
        onRetryCloudSync: () => {},
        onReloadFromCloud: () => {},
        onOpenCloudImport: () => {},
        onUpdateProfile: () => {},
        onRestorePreDemo: () => {},
        onImportSave: () => true,
        onResetAdventure: () => {},
        coinWallet: wallet,
        onOpenCoinShop: () => {},
        onBuyCosmetic: () => {},
        onToggleEquipCosmetic: () => {},
        onResetPawnColor: () => {},
      })
    );

    assert.match(settingsHtml, /data-testid="profile-panel-configuracoes"/);
    assert.match(settingsHtml, /data-testid="settings-group-account-cloud"/);
    assert.match(settingsHtml, /Conta e Nuvem/);
    assert.match(settingsHtml, /data-testid="settings-cloud-sync-meta"/);
    assert.match(settingsHtml, /Revisão 4/);
    assert.match(settingsHtml, /Sincronizado às/);
    assert.match(settingsHtml, /Privacidade &amp; Beta/);
    assert.match(settingsHtml, /data-testid="settings-group-game-sound"/);
    assert.match(settingsHtml, /Jogo e Som/);
    assert.match(settingsHtml, /data-testid="profile-save-settings"/);
    assert.match(settingsHtml, /data-testid="settings-group-backup-reset"/);
    assert.match(settingsHtml, /Cópia de Segurança e Reinício/);
    assert.match(settingsHtml, /Exportar JSON/);
    assert.match(settingsHtml, /Importar JSON/);
    assert.match(settingsHtml, /Reiniciar Aventura/);
  });
});


