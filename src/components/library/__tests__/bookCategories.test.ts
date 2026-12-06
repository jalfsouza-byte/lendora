import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_CONFIG } from '@/src/config/gameConfig';
import {
  BOOK_CATEGORY_OPTIONS,
  canonicalizeBookCategory,
  filterAndSortBooks,
  getLibraryCategoryFilterOptions,
  normalizeBookCategoryKey,
} from '../bookVisuals';
import {
  CURRENT_SAVE_VERSION,
  addBook,
  completeBook,
  completeOnboarding,
  createDefaultSaveData,
  mergeLocalAndCloudSaves,
  migrateSaveData,
  updateBook,
} from '@/src/engine/gameEngine';
import {
  buildUserCloudPayload,
  sanitizeGameSaveForCloud,
} from '@/src/firebase/payloadSanitizer';
import { auditFirestoreUserDocRules } from '@/src/firebase/cloudSyncDiagnostics';
import type { GameSaveData } from '@/src/types/game';

const EXPECTED_EXISTING_CATEGORIES = [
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
];

const EXPECTED_NEW_CATEGORIES = ['Contos', 'Crônicas', 'Acadêmicos'];

function makePlayerSave(name: string, pawnId: 'owl' | 'fox' | 'cat' | 'frog'): GameSaveData {
  return completeOnboarding(createDefaultSaveData(), {
    name,
    readerTitle: 'Exploradora',
    pawnId,
  });
}

describe('Etapa A2 — Ampliação das Categorias de Livros', () => {
  it('preserves all existing categories in original order and appends Contos, Crônicas, Acadêmicos', () => {
    assert.deepEqual(
      [...BOOK_CATEGORY_OPTIONS],
      [...EXPECTED_EXISTING_CATEGORIES, ...EXPECTED_NEW_CATEGORIES]
    );
  });

  it('canonicalizes accents and capitalization without duplicating categories', () => {
    assert.equal(canonicalizeBookCategory('contos'), 'Contos');
    assert.equal(canonicalizeBookCategory('CONTOS'), 'Contos');
    assert.equal(canonicalizeBookCategory('cronicas'), 'Crônicas');
    assert.equal(canonicalizeBookCategory('  CRÔNICAS  '), 'Crônicas');
    assert.equal(canonicalizeBookCategory('academicos'), 'Acadêmicos');
    assert.equal(canonicalizeBookCategory('Acadêmicos'), 'Acadêmicos');
    assert.equal(canonicalizeBookCategory('ficcao cientifica'), 'Ficção Científica');
    assert.equal(canonicalizeBookCategory('nao ficcao'), 'Não Ficção');
    assert.equal(canonicalizeBookCategory('classico'), 'Clássico');
    assert.equal(canonicalizeBookCategory('historia'), 'História');
    assert.equal(canonicalizeBookCategory('misterio'), 'Mistério');
    assert.equal(canonicalizeBookCategory(''), 'Literatura');
    // Custom legacy categories are preserved cleanly
    assert.equal(canonicalizeBookCategory('  Alta Fantasia  '), 'Alta Fantasia');
    assert.equal(canonicalizeBookCategory('Poesia'), 'Poesia');
  });

  it('deduplicates filter options across accent and capitalization variants', () => {
    const options = getLibraryCategoryFilterOptions([
      { genre: 'Crônicas' },
      { genre: 'cronicas' },
      { genre: 'CRÔNICAS' },
      { genre: 'academicos' },
      { genre: 'Acadêmicos' },
      { genre: 'Contos' },
      { genre: 'fantasia' },
      { genre: 'Fantasia' },
      { genre: 'Poesia' },
      { genre: 'poesia' },
    ]);

    const keys = options.map((opt) => opt.key);
    assert.equal(new Set(keys).size, keys.length, 'category keys must be unique');

    const cronicas = options.find((o) => o.key === normalizeBookCategoryKey('Crônicas'));
    assert.ok(cronicas);
    assert.equal(cronicas.label, 'Crônicas');
    assert.equal(cronicas.count, 3);

    const academicos = options.find((o) => o.key === normalizeBookCategoryKey('Acadêmicos'));
    assert.ok(academicos);
    assert.equal(academicos.label, 'Acadêmicos');
    assert.equal(academicos.count, 2);

    const contos = options.find((o) => o.key === normalizeBookCategoryKey('Contos'));
    assert.ok(contos);
    assert.equal(contos.count, 1);

    const fantasia = options.find((o) => o.key === normalizeBookCategoryKey('Fantasia'));
    assert.ok(fantasia);
    assert.equal(fantasia.count, 2);

    const poesia = options.find((o) => o.key === normalizeBookCategoryKey('Poesia'));
    assert.ok(poesia);
    assert.equal(poesia.count, 2);
  });

  it('adds books in Contos, Crônicas and Acadêmicos without altering format or granting rewards', () => {
    let save = makePlayerSave('Marina', 'owl');

    const initialSteps = save.board.totalSteps;
    const initialLedgerLen = save.rewardLedger.length;
    const initialOpsLen = save.processedOperationIds.length;

    save = addBook(save, {
      title: 'Laços de Família',
      author: 'Clarice Lispector',
      genre: canonicalizeBookCategory('Contos'),
      totalPages: 160,
      status: 'reading',
      personalReward: 'Chá especial',
      format: 'book',
      rating: 5,
    });

    save = addBook(save, {
      title: 'Para Gostar de Ler',
      author: 'Rubem Braga',
      genre: canonicalizeBookCategory('Crônicas'),
      totalPages: 144,
      status: 'want_to_read',
      personalReward: '',
      format: 'audiobook',
    });

    save = addBook(save, {
      title: 'Metodologia Científica',
      author: 'Marina Marconi',
      genre: canonicalizeBookCategory('Acadêmicos'),
      totalPages: 320,
      status: 'reading',
      personalReward: '',
      format: 'book',
      coverUrl: 'https://example.com/academicos.jpg',
    });

    assert.equal(save.books.length, 3);
    const [acad, cron, contos] = save.books;
    assert.equal(acad.genre, 'Acadêmicos');
    assert.equal(acad.format, 'book');
    assert.equal(acad.coverUrl, 'https://example.com/academicos.jpg');

    assert.equal(cron.genre, 'Crônicas');
    assert.equal(cron.format, 'audiobook');

    assert.equal(contos.genre, 'Contos');
    assert.equal(contos.format, 'book');
    assert.equal(contos.rating, 5);

    // Zero reward side effects
    assert.equal(save.board.totalSteps, initialSteps);
    assert.equal(save.rewardLedger.length, initialLedgerLen);
    assert.equal(save.processedOperationIds.length, initialOpsLen);
  });

  it('edits category of existing books without altering format, progress, rating or rewards', () => {
    let save = makePlayerSave('Rafael', 'fox');

    save = addBook(save, {
      title: 'Livro Antigo',
      author: 'Autora Clássica',
      genre: 'Fantasia',
      totalPages: 200,
      status: 'reading',
      personalReward: 'Café',
      format: 'audiobook',
      coverUrl: 'https://example.com/capa.png',
      rating: 4,
    });

    const bookId = save.books[0].id;
    save = updateBook(save, bookId, { currentPage: 80 });
    const stepsBeforeEdit = save.board.totalSteps;
    const ledgerBeforeEdit = save.rewardLedger.length;

    // Recategorize to Crônicas (even via unaccented input canonicalized in UI)
    save = updateBook(save, bookId, {
      genre: canonicalizeBookCategory('cronicas'),
    });

    const updated = save.books.find((b) => b.id === bookId)!;
    assert.equal(updated.genre, 'Crônicas');
    assert.equal(updated.format, 'audiobook');
    assert.equal(updated.currentPage, 80);
    assert.equal(updated.totalPages, 200);
    assert.equal(updated.rating, 4);
    assert.equal(updated.coverUrl, 'https://example.com/capa.png');
    assert.equal(save.board.totalSteps, stepsBeforeEdit);
    assert.equal(save.rewardLedger.length, ledgerBeforeEdit);

    // Complete book and verify category change afterwards never duplicates completion reward
    save = completeBook(save, bookId);
    const stepsAfterComplete = save.board.totalSteps;
    const ledgerAfterComplete = save.rewardLedger.length;

    save = updateBook(save, bookId, {
      genre: canonicalizeBookCategory('Acadêmicos'),
    });

    assert.equal(save.books.find((b) => b.id === bookId)!.genre, 'Acadêmicos');
    assert.equal(save.board.totalSteps, stepsAfterComplete);
    assert.equal(save.rewardLedger.length, ledgerAfterComplete);
  });

  it('filters by new and existing categories combined with status and title/author search', () => {
    let save = makePlayerSave('Clara', 'cat');

    save = addBook(save, {
      title: 'Contos de Machado',
      author: 'Machado de Assis',
      genre: 'Contos',
      totalPages: 210,
      status: 'reading',
      personalReward: '',
    });
    save = addBook(save, {
      title: 'Crônicas da Cidade',
      author: 'Luis Fernando Verissimo',
      genre: 'cronicas', // legacy unaccented value
      totalPages: 180,
      status: 'reading',
      personalReward: '',
    });
    save = addBook(save, {
      title: 'Introdução à Linguística',
      author: 'José Luiz Fiorin',
      genre: 'Acadêmicos',
      totalPages: 280,
      status: 'paused',
      personalReward: '',
    });
    save = addBook(save, {
      title: 'O Hobbit',
      author: 'J. R. R. Tolkien',
      genre: 'Fantasia',
      totalPages: 310,
      status: 'reading',
      personalReward: '',
    });

    const onlyContos = filterAndSortBooks(save.books, {
      statusFilter: 'all',
      categoryFilter: 'Contos',
      searchQuery: '',
      sortBy: 'title_asc',
    });
    assert.deepEqual(
      onlyContos.map((b) => b.title),
      ['Contos de Machado']
    );

    // Legacy unaccented "cronicas" matches canonical filter "Crônicas"
    const onlyCronicas = filterAndSortBooks(save.books, {
      statusFilter: 'all',
      categoryFilter: 'Crônicas',
      searchQuery: '',
      sortBy: 'title_asc',
    });
    assert.deepEqual(
      onlyCronicas.map((b) => b.title),
      ['Crônicas da Cidade']
    );

    // Combined category + status + accent-insensitive author search
    const filteredAcad = filterAndSortBooks(save.books, {
      statusFilter: 'paused',
      categoryFilter: 'Acadêmicos',
      searchQuery: 'fiorin',
      sortBy: 'title_asc',
    });
    assert.deepEqual(
      filteredAcad.map((b) => b.title),
      ['Introdução à Linguística']
    );

    // Search by title combined with existing category
    const filteredFantasia = filterAndSortBooks(save.books, {
      statusFilter: 'reading',
      categoryFilter: 'Fantasia',
      searchQuery: 'hobbit',
      sortBy: 'title_asc',
    });
    assert.deepEqual(
      filteredFantasia.map((b) => b.title),
      ['O Hobbit']
    );
  });

  it('persists new categories through reload, v5 backup import, v6 cloud sanitization, rules audit and cross-device merge', () => {
    const uid = 'uid_a2_test';
    let localSave = makePlayerSave('Helena', 'frog');
    localSave = {
      ...localSave,
      profile: { ...localSave.profile, id: uid },
    };

    const initialDoc = {
      ...buildUserCloudPayload({
        user: { uid, displayName: 'Helena', photoURL: null },
        saveData: localSave,
        migratedFromLocal: false,
        revision: 1,
      }),
      createdAt: { seconds: 1700000000, nanoseconds: 0 },
      updatedAt: { seconds: 1700000000, nanoseconds: 0 },
    };

    localSave = addBook(localSave, {
      title: 'A Hora da Estrela e Outros Contos',
      author: 'Clarice Lispector',
      genre: 'Contos',
      totalPages: 190,
      status: 'reading',
      personalReward: '',
      rating: 5,
    });
    localSave = addBook(localSave, {
      title: 'A Vida que Ninguém Vê',
      author: 'Eliane Brum',
      genre: 'Crônicas',
      totalPages: 224,
      status: 'reading',
      personalReward: '',
      rating: 5,
    });
    localSave = addBook(localSave, {
      title: 'Pedagogia da Autonomia',
      author: 'Paulo Freire',
      genre: 'Acadêmicos',
      totalPages: 144,
      status: 'want_to_read',
      personalReward: '',
    });

    // 1. Reload round-trip via JSON + migrateSaveData
    const reloaded = migrateSaveData(JSON.parse(JSON.stringify(localSave)));
    assert.ok(reloaded);
    assert.equal(reloaded.version, CURRENT_SAVE_VERSION);
    assert.deepEqual(
      reloaded.books.map((b) => b.genre).sort(),
      ['Acadêmicos', 'Contos', 'Crônicas']
    );

    // 2. Cloud payload sanitization + Firestore rules audit (no schema/rules change needed)
    const sanitized = sanitizeGameSaveForCloud(reloaded, uid);
    assert.deepEqual(
      sanitized.books.map((b) => b.genre).sort(),
      ['Acadêmicos', 'Contos', 'Crônicas']
    );

    const updatedDoc = {
      ...buildUserCloudPayload({
        user: { uid, displayName: 'Helena', photoURL: null },
        saveData: sanitized,
        migratedFromLocal: false,
        revision: 2,
      }),
      createdAt: { seconds: 1700000000, nanoseconds: 0 },
      updatedAt: { seconds: 1700001000, nanoseconds: 0 },
    };

    const audit = auditFirestoreUserDocRules({
      op: 'update',
      auth: { uid, emailVerified: true },
      userId: uid,
      existing: initialDoc as unknown as Record<string, unknown>,
      incoming: updatedDoc as unknown as Record<string, unknown>,
      incomingCreatedAtIsServerTime: false,
      incomingUpdatedAtIsServerTime: true,
    });
    assert.equal(audit.allowed, true, `Rules audit failed: ${audit.failedChecks.join('; ')}`);

    // 3. Cross-device merge preserves updated category on newer book
    const targetBookId = reloaded.books[0].id;
    const remoteSave = updateBook(
      {
        ...reloaded,
        books: reloaded.books.map((b) => ({ ...b })),
      },
      targetBookId,
      { genre: 'Crônicas' }
    );
    remoteSave.books = remoteSave.books.map((b) =>
      b.id === targetBookId
        ? { ...b, updatedAt: '2099-01-01T00:00:00.000Z' }
        : b
    );
    const merged = mergeLocalAndCloudSaves(remoteSave, reloaded, uid);
    assert.equal(
      merged.books.find((b) => b.id === targetBookId)?.genre,
      'Crônicas'
    );

    // 4. Importing older v5 backup preserves existing categories + deduplicates legacy casing
    const legacyV5Backup = {
      ...JSON.parse(JSON.stringify(localSave)),
      version: 5,
      books: [
        {
          id: 'legacy_v5_1',
          title: 'Duna',
          author: 'Frank Herbert',
          genre: 'Ficção Científica',
          totalPages: 680,
          currentPage: 120,
          status: 'reading',
          personalReward: '',
          completionRewardClaimed: false,
          epicRewardClaimed: false,
          createdAt: '2025-10-01T12:00:00.000Z',
        },
        {
          id: 'legacy_v5_2',
          title: 'Comédias da Vida Privada',
          author: 'Luis Fernando Verissimo',
          genre: 'cronicas',
          totalPages: 250,
          currentPage: 50,
          status: 'reading',
          personalReward: '',
          completionRewardClaimed: false,
          epicRewardClaimed: false,
          createdAt: '2025-11-01T12:00:00.000Z',
        },
      ],
    };

    const migratedLegacy = migrateSaveData(legacyV5Backup);
    assert.ok(migratedLegacy);
    assert.equal(migratedLegacy.version, CURRENT_SAVE_VERSION);
    assert.equal(migratedLegacy.books[0].genre, 'Ficção Científica');
    assert.equal(migratedLegacy.books[1].genre, 'cronicas');

    // Filter still matches canonical "Crônicas" without duplicates
    const legacyFilterOptions = getLibraryCategoryFilterOptions(migratedLegacy.books);
    const cronicasEntries = legacyFilterOptions.filter(
      (opt) => normalizeBookCategoryKey(opt.label) === 'cronicas'
    );
    assert.equal(cronicasEntries.length, 1);
    assert.equal(cronicasEntries[0].label, 'Crônicas');
    assert.equal(cronicasEntries[0].count, 1);

    const matchedLegacy = filterAndSortBooks(migratedLegacy.books, {
      statusFilter: 'all',
      categoryFilter: 'Crônicas',
      searchQuery: '',
      sortBy: 'title_asc',
    });
    assert.equal(matchedLegacy.length, 1);
    assert.equal(matchedLegacy[0].id, 'legacy_v5_2');
  });
});

describe('BookDetailSheet — Proteção contra conclusão acidental', () => {
  const sheetSource = readFileSync(
    resolve(process.cwd(), 'src/components/library/BookDetailSheet.tsx'),
    'utf8'
  );

  it('separates completion CTA from auto-saving progress controls with clear label', () => {
    assert.match(
      sheetSource,
      /Páginas e status são salvos automaticamente ao alterar\./,
      'Progress card must state that page/status edits save automatically'
    );
    assert.match(
      sheetSource,
      /aria-label="Conclusão do livro"/,
      'Completion action must live in its own dedicated milestone section'
    );
    assert.match(
      sheetSource,
      /Marcar como concluído \(\+\{GAME_CONFIG\.bookRewards\.completionSteps\} casas\)/,
      'Completion CTA must unmistakably state completion + trail step reward'
    );
  });

  it('requires explicit confirmation before invoking onCompleteBook and warns on remaining pages', () => {
    const completeCalls = sheetSource.match(/onCompleteBook\s*\(\s*book\.id\s*\)/g) ?? [];
    assert.equal(
      completeCalls.length,
      1,
      'onCompleteBook(book.id) must only be invoked inside the confirmation modal'
    );

    const dialogStart = sheetSource.indexOf('{confirmComplete && !book.completionRewardClaimed && (');
    assert.ok(dialogStart > -1, 'Confirmation dialog must exist');
    const dialogBlock = sheetSource.slice(dialogStart, sheetSource.indexOf('{/* Confirm Delete Book Dialog */}'));

    assert.match(dialogBlock, /onCompleteBook\(book\.id\)/);
    assert.match(dialogBlock, /Cancelar/);
    assert.match(dialogBlock, /Confirmar conclusão/);
    assert.match(dialogBlock, /hasRemainingPages/);
    assert.match(dialogBlock, /Ainda faltam \$\{remainingPages\}/);
    assert.match(dialogBlock, /Desbloqueia sua recompensa pessoal/);
    assert.match(dialogBlock, /GAME_CONFIG\.bookRewards\.completionSteps/);
  });

  it('does not auto-complete when reaching final page via updateBook, and awards steps only on explicit completeBook', () => {
    let save = makePlayerSave('Beatriz', 'owl');
    save = addBook(save, {
      title: 'O Nome do Vento',
      author: 'Patrick Rothfuss',
      genre: 'Fantasia',
      totalPages: 656,
      status: 'reading',
      personalReward: 'Café especial',
    });

    const bookId = save.books[0].id;
    const stepsBefore = save.board.totalSteps;

    // Updating pages even to 100% never triggers completion or awards steps
    save = updateBook(save, bookId, { currentPage: 656 });
    const afterPageUpdate = save.books.find((b) => b.id === bookId)!;
    assert.equal(afterPageUpdate.currentPage, 656);
    assert.equal(afterPageUpdate.status, 'reading');
    assert.equal(afterPageUpdate.completionRewardClaimed, false);
    assert.equal(save.board.totalSteps, stepsBefore);

    // Explicit completion awards completionSteps exactly once
    save = completeBook(save, bookId);
    const afterComplete = save.books.find((b) => b.id === bookId)!;
    assert.equal(afterComplete.status, 'completed');
    assert.equal(afterComplete.completionRewardClaimed, true);
    assert.equal(save.board.totalSteps, stepsBefore + GAME_CONFIG.bookRewards.completionSteps);

    // Second call is strictly idempotent
    const afterSecondCall = completeBook(save, bookId);
    assert.equal(afterSecondCall.board.totalSteps, save.board.totalSteps);
  });
});

