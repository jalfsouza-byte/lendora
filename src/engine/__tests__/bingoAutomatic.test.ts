import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BINGO_PROMPT_CATALOG,
  CHALLENGE_TILE_INDICES,
  EPIC_MISSION_TEMPLATES,
} from '@/src/config/gameConfig';
import {
  CURRENT_SAVE_VERSION,
  acceptEpicMission,
  addBook,
  applyPostMissionBookPage,
  completeActiveMissionWithReceipt,
  completeBookWithDetails,
  createBingoBoard,
  createDefaultSaveData,
  drawEpicMission,
  evaluateBingoEligibility,
  evaluateEpicEligibility,
  markBingoCell,
  mergeLocalAndCloudSaves,
  migrateLegacyManualBingoCells,
  migrateSaveData,
  spinMissionRoulette,
  startFreeReadingSession,
  startNewBingoRound,
  startOrResumeMission,
  updateBook,
} from '@/src/engine/gameEngine';
import {
  loadGameSave,
  parseImportedSave,
  saveGameData,
} from '@/src/storage/persistence';
import { auditFirestoreUserDocRules } from '@/src/firebase/cloudSyncDiagnostics';
import {
  buildUserCloudPayload,
  sanitizeGameSaveForCloud,
} from '@/src/firebase/payloadSanitizer';
import type {
  ActiveMission,
  BingoAutoRule,
  BingoBoard,
  BingoCell,
  GameSaveData,
} from '@/src/types/game';

function setupMemoryLocalStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  return store;
}

function buildStateWithSpecificRules(
  playerId: string,
  rules: Array<{ rule: BingoAutoRule; category: 'session' | 'book'; prompt: string }>
): GameSaveData {
  const state = createDefaultSaveData(playerId);
  const cells: BingoCell[] = state.bingo.cells.map((cell, idx) => {
    const spec = rules[idx];
    if (!spec) return cell;
    return {
      ...cell,
      prompt: spec.prompt,
      category: spec.category,
      autoVerifiable: true,
      autoRule: spec.rule,
      eligible: false,
      marked: false,
      rewardClaimed: false,
      eligibleAt: undefined,
      eligibleReason: undefined,
      eligibleEventKey: undefined,
      bookId: undefined,
    };
  });
  return {
    ...state,
    onboarded: true,
    bingo: {
      ...state.bingo,
      startedAt: '2026-01-01T00:00:00.000Z',
      cells,
    },
  };
}

function makeLegacyManualBoard(): BingoBoard {
  const now = '2026-02-01T10:00:00.000Z';
  const legacyCells: BingoCell[] = [
    // 0: Already marked legacy manual cell -> MUST stay preserved verbatim!
    {
      id: 'cell_legacy_marked_manual',
      row: 0,
      col: 0,
      prompt: 'Ler pela manhã com café ou chá',
      category: 'manual',
      autoVerifiable: false,
      eligible: false,
      marked: true,
      markedAt: '2026-02-02T08:30:00.000Z',
      rewardClaimed: true,
      bookId: 'book_old_1',
    },
    // 1: Already marked legacy auto cell -> MUST stay preserved!
    {
      id: 'cell_legacy_marked_auto',
      row: 0,
      col: 1,
      prompt: 'Ler sem olhar o celular por 25 min',
      category: 'session',
      autoVerifiable: true,
      autoRule: 'session_25min',
      eligible: false,
      marked: true,
      markedAt: '2026-02-03T19:00:00.000Z',
      rewardClaimed: true,
    },
    // 2: Already eligible auto cell (ready to stamp) -> MUST stay eligible!
    {
      id: 'cell_legacy_eligible_auto',
      row: 0,
      col: 2,
      prompt: 'Finalizar um livro inteiro',
      category: 'book',
      autoVerifiable: true,
      autoRule: 'book_finish',
      eligible: true,
      eligibleAt: '2026-02-04T15:00:00.000Z',
      eligibleReason: 'Livro "Duna" concluído',
      eligibleEventKey: 'bingo_evt:book_finish:book_old_1',
      marked: false,
      rewardClaimed: false,
      bookId: 'book_old_1',
    },
    // 3: Valid pending auto cell -> MUST stay preserved!
    {
      id: 'cell_legacy_pending_auto',
      row: 0,
      col: 3,
      prompt: 'Superar a metade de um livro',
      category: 'book',
      autoVerifiable: true,
      autoRule: 'book_half',
      eligible: false,
      marked: false,
      rewardClaimed: false,
    },
    // 4..15: 12 pending purely manual / non-auto-verifiable legacy cells -> MUST be replaced in-place!
    ...[
      'Terminar um capítulo antes de dormir',
      'Anotar uma citação favorita',
      'Ler em voz alta um parágrafo belo',
      'Ler em um dia chuvoso ou nublado',
      'Descobrir uma palavra nova no texto',
      'Ler ao ar livre ou perto da janela',
      'Livro com mapa ou ilustração',
      'História em outra cidade ou reino',
      'Personagem que viaja de trem ou navio',
      'Cena que se passa em uma biblioteca',
      'Personagem com um animal companheiro',
      'Capítulo com reviravolta inesperada',
    ].map((prompt, i) => {
      const idx = i + 4;
      return {
        id: `cell_legacy_manual_${idx}`,
        row: Math.floor(idx / 4),
        col: idx % 4,
        prompt,
        category: (i < 6 ? 'manual' : 'book') as 'manual' | 'book',
        autoVerifiable: false,
        eligible: false,
        marked: false,
        rewardClaimed: false,
      };
    }),
  ];

  return {
    id: 'bingo_legacy_round_1',
    roundNumber: 1,
    startedAt: now,
    cells: legacyCells,
    completedLineIds: [],
    fullCardRewardClaimed: false,
  };
}

test('A3-01: Catálogo e nova cartela do Bingo 4×4 contêm 100% desafios automáticos, zero manuais e 16 casas únicas', () => {
  assert.ok(BINGO_PROMPT_CATALOG.length >= 16);
  for (const def of BINGO_PROMPT_CATALOG) {
    assert.equal(def.autoVerifiable, true, `Desafio "${def.prompt}" deve ser autoVerifiable`);
    assert.ok(def.autoRule, `Desafio "${def.prompt}" deve possuir autoRule`);
    assert.notEqual(def.category, 'manual', `Desafio "${def.prompt}" não pode ter categoria manual`);
  }

  for (let round = 1; round <= 5; round++) {
    const board = createBingoBoard(round);
    assert.equal(board.cells.length, 16);
    const uniquePrompts = new Set(board.cells.map((c) => c.prompt));
    const uniqueRules = new Set(board.cells.map((c) => c.autoRule));
    assert.equal(uniquePrompts.size, 16);
    assert.equal(uniqueRules.size, 16);

    const sessionCount = board.cells.filter((c) => c.category === 'session').length;
    const bookCount = board.cells.filter((c) => c.category === 'book').length;
    const manualCount = board.cells.filter((c) => c.category === 'manual').length;
    assert.equal(sessionCount, 8);
    assert.equal(bookCount, 8);
    assert.equal(manualCount, 0);

    for (const cell of board.cells) {
      assert.equal(cell.autoVerifiable, true);
      assert.ok(cell.autoRule);
      assert.equal(cell.eligible, false);
      assert.equal(cell.marked, false);
      assert.equal(cell.rewardClaimed, false);
    }
  }
});

test('A3-02 & A3-03 & A3-04: Migração segura de cartela legada com manuais preserva carimbos/elegíveis, substitui apenas pendentes in-place e é 100% idempotente sem recompensas retroativas', () => {
  const base = createDefaultSaveData('tester_a3_migration');
  const legacyRaw: GameSaveData = {
    ...base,
    onboarded: true,
    board: { ...base.board, currentTile: 15, totalSteps: 14 },
    bingo: makeLegacyManualBoard(),
    usedBingoEventKeys: ['bingo_evt:book_finish:book_old_1'],
    challengeTileDiscoveries: [
      {
        id: 'chg:bingo_legacy_round_1:lap_1:tile_6',
        playerId: 'tester_a3_migration',
        tileIndex: 6,
        lapNumber: 1,
        bingoBoardId: 'bingo_legacy_round_1',
        bingoRoundNumber: 1,
        bingoCellId: 'cell_legacy_manual_4',
        discoveredAt: '2026-02-04T10:00:00.000Z',
        status: 'saved',
      },
    ],
  };

  const migrated1 = migrateSaveData(legacyRaw, 'tester_a3_migration');
  assert.equal(migrated1.version, CURRENT_SAVE_VERSION);
  assert.equal(migrated1.bingo.cells.length, 16);

  // 0: Marked legacy manual cell preserved verbatim
  const c0 = migrated1.bingo.cells[0];
  assert.equal(c0.id, 'cell_legacy_marked_manual');
  assert.equal(c0.prompt, 'Ler pela manhã com café ou chá');
  assert.equal(c0.marked, true);
  assert.equal(c0.rewardClaimed, true);
  assert.equal(c0.markedAt, '2026-02-02T08:30:00.000Z');
  assert.equal(c0.bookId, 'book_old_1');

  // 1: Marked legacy auto cell preserved
  const c1 = migrated1.bingo.cells[1];
  assert.equal(c1.id, 'cell_legacy_marked_auto');
  assert.equal(c1.marked, true);
  assert.equal(c1.rewardClaimed, true);

  // 2: Already eligible cell preserved intact
  const c2 = migrated1.bingo.cells[2];
  assert.equal(c2.id, 'cell_legacy_eligible_auto');
  assert.equal(c2.eligible, true);
  assert.equal(c2.marked, false);
  assert.equal(c2.eligibleReason, 'Livro "Duna" concluído');
  assert.equal(c2.eligibleEventKey, 'bingo_evt:book_finish:book_old_1');

  // 3: Pending valid auto cell preserved intact
  const c3 = migrated1.bingo.cells[3];
  assert.equal(c3.id, 'cell_legacy_pending_auto');
  assert.equal(c3.autoRule, 'book_half');
  assert.equal(c3.eligible, false);

  // 4..15: Pending legacy manual cells replaced in-place (preserving id, row, col) with unique auto rules
  const replacedCells = migrated1.bingo.cells.slice(4);
  const allRules = new Set<string>();
  const allPrompts = new Set<string>();
  for (let i = 0; i < migrated1.bingo.cells.length; i++) {
    const cell = migrated1.bingo.cells[i];
    assert.equal(cell.row, Math.floor(i / 4));
    assert.equal(cell.col, i % 4);
    assert.equal(allPrompts.has(cell.prompt), false, `Prompt duplicado: ${cell.prompt}`);
    allPrompts.add(cell.prompt);
    if (cell.autoRule) {
      assert.equal(allRules.has(cell.autoRule), false, `Regra duplicada: ${cell.autoRule}`);
      allRules.add(cell.autoRule);
    }
  }
  for (let i = 0; i < replacedCells.length; i++) {
    const cell = replacedCells[i];
    assert.equal(cell.id, `cell_legacy_manual_${i + 4}`);
    assert.equal(cell.autoVerifiable, true);
    assert.ok(cell.autoRule);
    assert.notEqual(cell.category, 'manual');
    assert.equal(cell.eligible, false);
    assert.equal(cell.marked, false);
    assert.equal(cell.rewardClaimed, false);
  }

  // Challenge tile discovery link still points to valid automatic cell!
  const linkedCell = migrated1.bingo.cells.find(
    (c) => c.id === migrated1.challengeTileDiscoveries[0].bingoCellId
  );
  assert.ok(linkedCell);
  assert.equal(linkedCell!.autoVerifiable, true);
  assert.ok(linkedCell!.autoRule);

  // Zero retroactive rewards granted during migration
  assert.equal(migrated1.board.totalSteps, 14);
  assert.equal(migrated1.rewardLedger.length, 0);
  assert.equal(migrated1.processedOperationIds.length, 0);

  // Idempotency & determinism: running migrateSaveData repeatedly produces byte-for-byte identical Bingo board
  const migrated2 = migrateSaveData(migrated1, 'tester_a3_migration');
  const migrated3 = migrateSaveData(migrated2, 'tester_a3_migration');
  assert.deepEqual(migrated2.bingo, migrated1.bingo);
  assert.deepEqual(migrated3.bingo, migrated1.bingo);

  // Determinism across separate devices migrating the same legacy cloud board
  const migratedOtherDevice = migrateLegacyManualBingoCells(makeLegacyManualBoard());
  assert.deepEqual(migratedOtherDevice.cells, migrated1.bingo.cells);
});

test('A3-05: Bloqueio absoluto de marcação manual em casas não elegíveis', () => {
  let state = createDefaultSaveData('tester_a3_no_manual_stamp');
  // Even if a corrupted cell somehow has autoVerifiable: false and eligible: false, markBingoCell MUST refuse
  const corruptedCell = {
    ...state.bingo.cells[0],
    autoVerifiable: false,
    eligible: false,
    marked: false,
    rewardClaimed: false,
  };
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: [corruptedCell, ...state.bingo.cells.slice(1)],
    },
  };

  for (const cell of state.bingo.cells) {
    const res = markBingoCell(state, cell.id);
    assert.equal(res.stepsEarned, 0);
    assert.equal(res.nextState.board.totalSteps, 0);
    assert.equal(
      res.nextState.bingo.cells.find((c) => c.id === cell.id)?.marked,
      false
    );
  }
});

test('A3-06: Elegibilidade automática após sessões na Roleta (10m, 25m, 40m, roleta, livro vinculado, 2 no mesmo dia, 2 dias seguidos, 3 dias distintos, 60 min acumulados)', () => {
  let state = buildStateWithSpecificRules('tester_a3_roulette', [
    { rule: 'session_10min', category: 'session', prompt: 'Concluir uma sessão de leitura (10+ min)' },
    { rule: 'session_25min', category: 'session', prompt: 'Ler sem olhar o celular por 25 min' },
    { rule: 'session_40min', category: 'session', prompt: 'Fazer uma sessão longa de 40 min ou mais' },
    { rule: 'session_roulette', category: 'session', prompt: 'Concluir uma missão sorteada na Roleta' },
    { rule: 'session_with_book', category: 'session', prompt: 'Concluir uma sessão vinculada a um livro' },
    { rule: 'session_two_same_day', category: 'session', prompt: 'Registrar duas sessões no mesmo dia' },
    { rule: 'session_two_days', category: 'session', prompt: 'Ler dois dias seguidos no tabuleiro' },
    { rule: 'session_three_days', category: 'session', prompt: 'Ler em três dias diferentes na jornada' },
    { rule: 'session_total_60min', category: 'session', prompt: 'Acumular 60 minutos de leitura nesta cartela' },
    { rule: 'book_two_sessions_same_book', category: 'book', prompt: 'Registrar 2 sessões no mesmo livro' },
  ]);

  state = addBook(state, {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    status: 'reading',
    personalReward: '',
  });
  const bookId = state.books[0].id;

  // Session 1 (Day 1 - 10 min roulette linked to book)
  const day1Start = new Date('2026-03-10T10:00:00.000Z').getTime();
  state = spinMissionRoulette(state, 'free_reading', 10).nextState;
  state = startOrResumeMission(state, bookId, day1Start);
  state = completeActiveMissionWithReceipt(state, {
    nowMs: day1Start + 10 * 60_000,
    maxSegmentDeltaMs: 60 * 60_000,
  }).nextState;
  // Normalize completedAt to Day 1 so day-based tests are deterministic
  state = {
    ...state,
    missionHistory: state.missionHistory.map((m, i) =>
      i === 0 ? { ...m, createdAt: '2026-03-10T10:00:00.000Z', completedAt: '2026-03-10T10:10:00.000Z' } : m
    ),
  };

  assert.equal(state.bingo.cells[0].eligible, true, 'session_10min deve liberar');
  assert.equal(state.bingo.cells[1].eligible, false, 'session_25min não deve liberar com 10m');
  assert.equal(state.bingo.cells[3].eligible, true, 'session_roulette deve liberar');
  assert.equal(state.bingo.cells[4].eligible, true, 'session_with_book deve liberar');
  assert.equal(state.bingo.cells[5].eligible, false, 'session_two_same_day ainda pendente');

  // Session 2 (Day 1 - 25 min roulette linked to same book) -> unlocks 25min, two_same_day, two_sessions_same_book
  const day1bStart = new Date('2026-03-10T18:00:00.000Z').getTime();
  state = spinMissionRoulette(state, 'free_reading', 25).nextState;
  state = startOrResumeMission(state, bookId, day1bStart);
  const comp2 = completeActiveMissionWithReceipt(state, {
    nowMs: day1bStart + 25 * 60_000,
    maxSegmentDeltaMs: 60 * 60_000,
  }).nextState;
  state = {
    ...comp2,
    missionHistory: comp2.missionHistory.map((m, i) =>
      i === 0 ? { ...m, createdAt: '2026-03-10T18:00:00.000Z', completedAt: '2026-03-10T18:25:00.000Z' } : m
    ),
  };
  state = evaluateBingoEligibility(state).nextState;

  assert.equal(state.bingo.cells[1].eligible, true, 'session_25min deve liberar');
  assert.equal(state.bingo.cells[5].eligible, true, 'session_two_same_day deve liberar');
  assert.equal(state.bingo.cells[9].eligible, true, 'book_two_sessions_same_book deve liberar');
  assert.equal(state.bingo.cells[8].eligible, false, '35 min acumulados ainda < 60 min');

  // Session 3 (Day 2 - 40 min roulette) -> unlocks 40min, session_two_days, session_total_60min (75 min)
  const day2Mission: ActiveMission = {
    id: 'mis_day2_40m',
    title: 'Imersão Total',
    prompt: 'Leia por 40 minutos com foco total.',
    category: 'focus_challenge',
    durationMinutes: 40,
    targetDurationMs: 40 * 60_000,
    isDemoMode: false,
    rewardSteps: 4,
    status: 'completed',
    accumulatedElapsedMs: 40 * 60_000,
    lastResumedAtMs: null,
    isRewardedDaily: true,
    bookId,
    createdAt: '2026-03-11T14:00:00.000Z',
    completedAt: '2026-03-11T14:40:00.000Z',
    mode: 'roulette',
  };
  state = {
    ...state,
    missionHistory: [day2Mission, ...state.missionHistory],
  };
  state = evaluateBingoEligibility(state, { completedMission: day2Mission }).nextState;

  assert.equal(state.bingo.cells[2].eligible, true, 'session_40min deve liberar');
  assert.equal(state.bingo.cells[6].eligible, true, 'session_two_days deve liberar');
  assert.equal(state.bingo.cells[8].eligible, true, 'session_total_60min deve liberar (75m >= 60m)');
  assert.equal(state.bingo.cells[7].eligible, false, 'session_three_days precisa de 3 dias distintos');

  // Session 4 (Day 4 - 10 min) -> unlocks session_three_days
  const day4Mission: ActiveMission = {
    id: 'mis_day4_10m',
    title: 'Capítulo Rápido',
    prompt: 'Leia por 10 minutos seguidos.',
    category: 'focus_challenge',
    durationMinutes: 10,
    targetDurationMs: 10 * 60_000,
    isDemoMode: false,
    rewardSteps: 1,
    status: 'completed',
    accumulatedElapsedMs: 10 * 60_000,
    lastResumedAtMs: null,
    isRewardedDaily: true,
    createdAt: '2026-03-14T15:00:00.000Z',
    completedAt: '2026-03-14T15:10:00.000Z',
    mode: 'roulette',
  };
  state = {
    ...state,
    missionHistory: [day4Mission, ...state.missionHistory],
  };
  state = evaluateBingoEligibility(state, { completedMission: day4Mission }).nextState;
  assert.equal(state.bingo.cells[7].eligible, true, 'session_three_days deve liberar');
});

test('A3-07: Elegibilidade automática após Leitura Livre (e bloqueio para sessão encerrada antes de 10 min)', () => {
  let state = buildStateWithSpecificRules('tester_a3_free', [
    { rule: 'session_free_reading', category: 'session', prompt: 'Concluir uma sessão de Leitura Livre (10+ min)' },
    { rule: 'session_roulette', category: 'session', prompt: 'Concluir uma missão sorteada na Roleta' },
    { rule: 'session_10min', category: 'session', prompt: 'Concluir uma sessão de leitura (10+ min)' },
    { rule: 'session_25min', category: 'session', prompt: 'Ler sem olhar o celular por 25 min' },
  ]);

  const t0 = new Date('2026-04-01T12:00:00.000Z').getTime();
  // Encerrada com apenas 4 minutos -> sem recompensa -> NÃO libera Bingo
  state = startFreeReadingSession(state, { nowMs: t0 }).nextState;
  state = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 4 * 60_000,
    maxSegmentDeltaMs: 60 * 60_000,
  }).nextState;
  assert.equal(state.bingo.cells[0].eligible, false);
  assert.equal(state.bingo.cells[2].eligible, false);

  // Leitura Livre real de 25 minutos -> libera session_free_reading, session_10min e session_25min, mas NÃO session_roulette
  const t1 = t0 + 30 * 60_000;
  state = startFreeReadingSession(state, { nowMs: t1 }).nextState;
  state = completeActiveMissionWithReceipt(state, {
    nowMs: t1 + 25 * 60_000,
    maxSegmentDeltaMs: 60 * 60_000,
  }).nextState;
  assert.equal(state.bingo.cells[0].eligible, true, 'session_free_reading libera');
  assert.equal(state.bingo.cells[1].eligible, false, 'session_roulette NÃO libera por Leitura Livre');
  assert.equal(state.bingo.cells[2].eligible, true, 'session_10min libera');
  assert.equal(state.bingo.cells[3].eligible, true, 'session_25min libera');
});

test('A3-08 & A3-09 & A3-10: Atualização de páginas, marcos 25%/50%/75%, ações da Biblioteca e equivalência completa para Audiolivros', () => {
  // Part 1: Physical / e-book progression + library actions
  let state = buildStateWithSpecificRules('tester_a3_books', [
    { rule: 'book_add_library', category: 'book', prompt: 'Cadastrar um novo livro na Biblioteca' },
    { rule: 'book_start', category: 'book', prompt: 'Iniciar uma nova leitura da lista' },
    { rule: 'book_progress_update', category: 'book', prompt: 'Atualizar o progresso de um livro na estante' },
    { rule: 'pages_20', category: 'book', prompt: 'Ler 20 páginas ou 25 min de audiolivro' },
    { rule: 'book_quarter', category: 'book', prompt: 'Alcançar 25% de progresso em um livro' },
    { rule: 'book_half', category: 'book', prompt: 'Superar a metade de um livro' },
    { rule: 'book_three_quarters', category: 'book', prompt: 'Alcançar 75% de progresso em um livro' },
    { rule: 'book_rate', category: 'book', prompt: 'Avaliar um livro com estrelas na estante' },
    { rule: 'book_finish', category: 'book', prompt: 'Finalizar um livro inteiro' },
  ]);

  // Add want_to_read -> unlocks book_add_library only
  state = addBook(state, {
    title: 'O Hobbit',
    author: 'J.R.R. Tolkien',
    genre: 'Fantasia',
    totalPages: 200,
    status: 'want_to_read',
    personalReward: '',
  });
  const bookId = state.books[0].id;
  assert.equal(state.bingo.cells[0].eligible, true, 'book_add_library liberado');
  assert.equal(state.bingo.cells[1].eligible, false, 'book_start ainda pendente');

  // Start reading -> unlocks book_start
  state = updateBook(state, bookId, { status: 'reading' });
  assert.equal(state.bingo.cells[1].eligible, true, 'book_start liberado');

  // Update page to 15 -> unlocks book_progress_update only (< 20 pages, < 25%)
  state = updateBook(state, bookId, { currentPage: 15 });
  assert.equal(state.bingo.cells[2].eligible, true, 'book_progress_update liberado');
  assert.equal(state.bingo.cells[3].eligible, false, 'pages_20 ainda pendente');
  assert.equal(state.bingo.cells[4].eligible, false, 'book_quarter ainda pendente');

  // Advance to page 55 (+40 pages, crosses 25% = 50) -> unlocks pages_20 & book_quarter
  state = updateBook(state, bookId, { currentPage: 55 });
  assert.equal(state.bingo.cells[3].eligible, true, 'pages_20 liberado');
  assert.equal(state.bingo.cells[4].eligible, true, 'book_quarter liberado');
  assert.equal(state.bingo.cells[5].eligible, false, 'book_half ainda pendente');

  // Post-mission page update to 160 (crosses 50% = 100 and 75% = 150)
  const postRes = applyPostMissionBookPage(state, {
    missionId: 'mis_post_160',
    bookId,
    newPage: 160,
  });
  state = postRes.nextState;
  assert.equal(state.bingo.cells[5].eligible, true, 'book_half liberado');
  assert.equal(state.bingo.cells[6].eligible, true, 'book_three_quarters liberado');

  // Rate book 5 stars -> unlocks book_rate (0 extra steps!)
  const stepsBeforeRate = state.board.totalSteps;
  state = updateBook(state, bookId, { rating: 5 });
  assert.equal(state.bingo.cells[7].eligible, true, 'book_rate liberado');
  assert.equal(state.board.totalSteps, stepsBeforeRate, 'Avaliar livro não credita passos automáticos');

  // Finish book -> unlocks book_finish
  state = completeBookWithDetails(state, bookId).nextState;
  assert.equal(state.bingo.cells[8].eligible, true, 'book_finish liberado');

  // Part 2: Audiobook equivalents work without manual page counting!
  let audioState = buildStateWithSpecificRules('tester_a3_audio', [
    { rule: 'pages_20', category: 'book', prompt: 'Ler 20 páginas ou 25 min de audiolivro' },
    { rule: 'book_progress_update', category: 'book', prompt: 'Atualizar o progresso de um livro na estante' },
    { rule: 'book_quarter', category: 'book', prompt: 'Alcançar 25% de progresso em um livro' },
    { rule: 'book_half', category: 'book', prompt: 'Superar a metade de um livro' },
    { rule: 'book_three_quarters', category: 'book', prompt: 'Alcançar 75% de progresso em um livro' },
    { rule: 'book_finish', category: 'book', prompt: 'Finalizar um livro inteiro' },
  ]);

  audioState = addBook(audioState, {
    title: 'Mitologia Nórdica (Áudio)',
    author: 'Neil Gaiman',
    genre: 'Fantasia',
    totalPages: 180,
    status: 'reading',
    format: 'audiobook',
    personalReward: '',
  });
  const audioId = audioState.books[0].id;

  // Complete 25-min reading session linked to audiobook -> unlocks pages_20 & book_progress_update
  const tStart = new Date('2026-04-05T09:00:00.000Z').getTime();
  audioState = startFreeReadingSession(audioState, {
    bookId: audioId,
    nowMs: tStart,
  }).nextState;
  audioState = completeActiveMissionWithReceipt(audioState, {
    nowMs: tStart + 25 * 60_000,
    maxSegmentDeltaMs: 60 * 60_000,
  }).nextState;
  assert.equal(audioState.bingo.cells[0].eligible, true, 'Audiolivro 25m libera pages_20');
  assert.equal(audioState.bingo.cells[1].eligible, true, 'Audiolivro sessão libera book_progress_update');

  // Complete audiobook -> unlocks book_quarter, book_half, book_three_quarters, book_finish
  audioState = completeBookWithDetails(audioState, audioId).nextState;
  assert.equal(audioState.bingo.cells[2].eligible, true, 'Audiolivro concluído libera book_quarter');
  assert.equal(audioState.bingo.cells[3].eligible, true, 'Audiolivro concluído libera book_half');
  assert.equal(audioState.bingo.cells[4].eligible, true, 'Audiolivro concluído libera book_three_quarters');
  assert.equal(audioState.bingo.cells[5].eligible, true, 'Audiolivro concluído libera book_finish');
});

test('A3-11: Casas de Desafio da Grande Expedição (160 casas) vinculam apenas desafios automáticos e concedem 0 passos ao descobrir', () => {
  assert.equal(CHALLENGE_TILE_INDICES.length, 26);
  const firstChallengeTile = CHALLENGE_TILE_INDICES[0]; // Tile 6

  let state = createDefaultSaveData('tester_a3_challenge_tile');
  state = {
    ...state,
    onboarded: true,
    board: {
      ...state.board,
      currentTile: firstChallengeTile - 2,
      previousTile: firstChallengeTile - 2,
      totalSteps: firstChallengeTile - 3,
      expeditionSteps: firstChallengeTile - 3,
    },
  };

  // Complete a 25-min mission (+2 steps) to land directly on the first Challenge Tile
  const t0 = new Date('2026-05-01T10:00:00.000Z').getTime();
  state = spinMissionRoulette(state, 'focus_challenge', 25).nextState;
  state = startOrResumeMission(state, undefined, t0);
  const res = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 25 * 60_000,
    maxSegmentDeltaMs: 60 * 60_000,
  });
  state = res.nextState;

  assert.equal(state.board.currentTile, firstChallengeTile);
  assert.ok(state.pendingChallengeOffer, 'Deve descobrir carta bônus na Casa de Desafio');
  const offeredCell = state.bingo.cells.find(
    (c) => c.id === state.pendingChallengeOffer!.bingoCellId
  );
  assert.ok(offeredCell);
  assert.equal(offeredCell!.autoVerifiable, true);
  assert.ok(offeredCell!.autoRule);
  assert.notEqual(offeredCell!.category, 'manual');
  // Discovery itself grants 0 extra steps (only the 2 steps from the 25-min mission)
  assert.equal(state.board.totalSteps, firstChallengeTile - 3 + 2);
});

test('A3-12 & A3-13: Compatibilidade com Missões Épicas e zero duplicação de recompensas entre carimbos e nova cartela', () => {
  // Confirm all 10 Epic Mission templates remain intact and none are purely manual without reading evidence
  assert.equal(EPIC_MISSION_TEMPLATES.length, 10);
  let state = createDefaultSaveData('tester_a3_epics_nodupe');
  state = addBook(state, {
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    genre: 'Clássico',
    totalPages: 210,
    status: 'reading',
    personalReward: '',
  });
  const bookId = state.books[0].id;
  const drawn = drawEpicMission(state, 'current_book', bookId, 'capa_que_chama');
  assert.ok(drawn.epic);
  state = acceptEpicMission(drawn.nextState, drawn.epic!.id).nextState;
  const beforeProgress = evaluateEpicEligibility(
    state.epicMissions[0],
    state.books,
    state.missionHistory
  );
  assert.notEqual(beforeProgress.workflowState, 'eligible', 'Épica subjetiva/híbrida não libera sem leitura real');

  // Zero reward duplication on Bingo cell + event key anti-reuse across new round
  let bingoState = buildStateWithSpecificRules('tester_a3_nodupe', [
    { rule: 'book_add_library', category: 'book', prompt: 'Cadastrar um novo livro na Biblioteca' },
  ]);
  bingoState = addBook(bingoState, {
    title: 'Livro Único',
    author: 'Autora',
    genre: 'Contos',
    totalPages: 100,
    status: 'want_to_read',
    personalReward: '',
  });
  const cell0 = bingoState.bingo.cells[0];
  assert.equal(cell0.eligible, true);
  const stamp1 = markBingoCell(bingoState, cell0.id);
  assert.equal(stamp1.stepsEarned, 0);
  assert.equal(stamp1.nextState.bingo.cells[0].marked, true);
  assert.equal(stamp1.nextState.rewardLedger.length, 0);
  const stampDup = markBingoCell(stamp1.nextState, cell0.id);
  assert.equal(stampDup.stepsEarned, 0);
  assert.equal(stampDup.nextState.rewardLedger.length, 0);

  // Completing the first horizontal line (cells 0..3) awards 0 direct board steps (rewarded in coins) and records idempotent operationId
  let lineState: GameSaveData = {
    ...stamp1.nextState,
    bingo: {
      ...stamp1.nextState.bingo,
      cells: stamp1.nextState.bingo.cells.map((c, idx) =>
        idx >= 1 && idx <= 3 ? { ...c, eligible: true } : c
      ),
    },
  };
  lineState = markBingoCell(lineState, lineState.bingo.cells[1].id).nextState;
  lineState = markBingoCell(lineState, lineState.bingo.cells[2].id).nextState;
  const lineFinish = markBingoCell(lineState, lineState.bingo.cells[3].id);
  assert.equal(lineFinish.newLinesCount, 1);
  assert.equal(lineFinish.stepsEarned, 0);
  assert.equal(lineFinish.nextState.rewardLedger.length, 0);
  assert.equal(
    lineFinish.nextState.processedOperationIds.filter((id) =>
      id.startsWith('bingo_line:')
    ).length,
    1
  );

  // Even forcing a new round (all 16 marked) will NEVER re-trigger the same addedBookId key
  const allMarkedState: GameSaveData = {
    ...lineFinish.nextState,
    bingo: {
      ...lineFinish.nextState.bingo,
      cells: lineFinish.nextState.bingo.cells.map((c) => ({
        ...c,
        marked: true,
        rewardClaimed: true,
      })),
      fullCardRewardClaimed: true,
    },
  };
  const nextRound = startNewBingoRound(allMarkedState);
  assert.equal(nextRound.error, undefined);
  assert.equal(nextRound.nextState.bingo.cells.every((c) => c.autoVerifiable && Boolean(c.autoRule)), true);
  // Inject book_add_library into new round and re-evaluate with same bookId -> must NOT re-trigger!
  const round2State: GameSaveData = {
    ...nextRound.nextState,
    bingo: {
      ...nextRound.nextState.bingo,
      cells: nextRound.nextState.bingo.cells.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              prompt: 'Cadastrar um novo livro na Biblioteca',
              category: 'book',
              autoVerifiable: true,
              autoRule: 'book_add_library',
              eligible: false,
            }
          : c
      ),
    },
  };
  const reEval = evaluateBingoEligibility(round2State, {
    addedBookId: bingoState.books[0].id,
  });
  assert.equal(reEval.newlyEligibleCells.length, 0, 'Chave de evento já utilizada não pode disparar novamente');
});

test('A3-14 & A3-15: Backup legado v5 com Bingo manual, persistência local, sanitização v6, auditoria Firestore Rules e merge multi-dispositivo', () => {
  setupMemoryLocalStorage();

  // 1) Legacy v5 backup with manual Bingo cells imports cleanly into v6
  const legacyV5 = {
    ...createDefaultSaveData('tester_a3_v5'),
    version: 5,
    onboarded: true,
    bingo: makeLegacyManualBoard(),
  };
  const parsed = parseImportedSave(JSON.stringify(legacyV5));
  assert.ok(parsed);
  assert.equal(parsed!.version, CURRENT_SAVE_VERSION);
  assert.equal(parsed!.bingo.cells[0].marked, true);
  assert.equal(parsed!.bingo.cells[0].prompt, 'Ler pela manhã com café ou chá');
  assert.equal(parsed!.bingo.cells[2].eligible, true);
  for (let i = 4; i < 16; i++) {
    assert.equal(parsed!.bingo.cells[i].autoVerifiable, true);
    assert.ok(parsed!.bingo.cells[i].autoRule);
  }

  // 2) Local save + reload preserves exact migrated board idempotently
  saveGameData(parsed!);
  const reloaded = loadGameSave('tester_a3_v5');
  assert.deepEqual(reloaded.bingo, parsed!.bingo);

  // 3) Cloud sanitization + Firestore v6 rules audit pass without any schema or rule changes
  const sanitized = sanitizeGameSaveForCloud(reloaded, 'uid_a3_tester');
  const cloudPayload = buildUserCloudPayload({
    user: { uid: 'uid_a3_tester', displayName: 'Leitora A3', photoURL: null },
    saveData: sanitized,
    migratedFromLocal: true,
    revision: 1,
  });
  const serverTime = { __isTimestamp: true, ms: 1_750_000_000_000 };
  const audit = auditFirestoreUserDocRules({
    op: 'create',
    auth: { uid: 'uid_a3_tester', emailVerified: true },
    userId: 'uid_a3_tester',
    existing: undefined,
    incoming: {
      ...cloudPayload,
      createdAt: serverTime,
      updatedAt: serverTime,
    },
    incomingCreatedAtIsServerTime: true,
    incomingUpdatedAtIsServerTime: true,
  });
  assert.equal(
    audit.allowed,
    true,
    `Auditoria Firestore Rules falhou: ${audit.failedChecks.join('; ')}`
  );

  // 4) Cross-device merge: Device A (migrated locally, stamped cell 2) vs Cloud (older unmigrated board with manual cells)
  const cloudUnmigrated: GameSaveData = {
    ...createDefaultSaveData('uid_a3_tester'),
    onboarded: true,
    bingo: makeLegacyManualBoard(),
  };
  const localMigrated = migrateSaveData(cloudUnmigrated, 'uid_a3_tester');
  // Simulate Device A stamped cell 2 (which was already eligible)
  const stampedLocal = markBingoCell(localMigrated, 'cell_legacy_eligible_auto').nextState;
  const merged = mergeLocalAndCloudSaves(stampedLocal, cloudUnmigrated, 'uid_a3_tester');

  // Legacy marked cell 0 preserved
  assert.equal(merged.bingo.cells[0].marked, true);
  // Newly stamped cell 2 preserved from Device A
  assert.equal(merged.bingo.cells[2].marked, true);
  // Pending legacy manual cells 4..15 are NOT revived by the older cloud copy
  for (let i = 4; i < 16; i++) {
    assert.equal(merged.bingo.cells[i].autoVerifiable, true);
    assert.ok(merged.bingo.cells[i].autoRule);
    assert.notEqual(merged.bingo.cells[i].category, 'manual');
  }
});

test('A3-16: Integridade estrutural da UI do Bingo 4×4 (mobile + desktop sem aba Manuais nem bypass manual)', () => {
  const bingoViewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BingoView.tsx'),
    'utf8'
  );
  // Preserves strict 4x4 mobile matrix from Ajuste A1
  assert.ok(bingoViewSource.includes('grid-cols-4'), 'BingoView deve manter grid-cols-4');
  assert.ok(bingoViewSource.includes('data-testid="bingo-grid-4x4"'));
  // Manual filter tab & manual confirmation copy removed
  assert.equal(bingoViewSource.includes("['manual', 'Manuais']"), false);
  assert.equal(bingoViewSource.includes('Ação Manual'), false);
  assert.equal(bingoViewSource.includes('Ação manual'), false);
  assert.equal(bingoViewSource.includes("? 'locked'\n                    : 'manual'"), false);
  assert.ok(bingoViewSource.includes('getAutoRuleUnlockHint'));

  const journeyViewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneyView.tsx'),
    'utf8'
  );
  assert.equal(journeyViewSource.includes('Ação Literária Manual'), false);
  assert.equal(journeyViewSource.includes('!activeChallengeOfferCell.autoVerifiable'), false);
  assert.equal(journeyViewSource.includes('!selectedChallengeInfo.cell.autoVerifiable'), false);
});
