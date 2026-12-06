import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptEpicMission,
  addBook,
  addStandaloneReward,
  applyPostMissionBookPage,
  assignBookToActiveMission,
  buildBoardAnimationSteps,
  completeActiveMission,
  completeActiveMissionWithReceipt,
  completeBook,
  completeBookWithDetails,
  completeEpicMission,
  completeOnboarding,
  computeBookHistorySummary,
  computeMissionElapsedMs,
  computeReadingStatistics,
  createDefaultSaveData,
  CURRENT_SAVE_VERSION,
  deleteBook,
  discardEpicMission,
  discardReadyMission,
  dismissBoardEvent,
  dismissPendingChallengeOffer,
  drawEpicMission,
  evaluateEpicEligibility,
  evaluateFreeReadingProgress,
  getLocalDateKey,
  getMissionRemainingMs,
  getMissionStatusLabel,
  getMissionTargetMs,
  getVisualTargetForBoard,
  grantBoardReward,
  ignoreChallengeOffer,
  isFreeReadingMission,
  isReadingModeLocked,
  linkBookToEpicMission,
  markBingoCell,
  migrateSaveData,
  normalizeBookRating,
  pauseActiveMission,
  reconstructBoardAnimationWaypoints,
  recordMissionClockAnomaly,
  saveChallengeOfferForLater,
  spinMissionRoulette,
  startFreeReadingSession,
  startNewBingoRound,
  startOrResumeMission,
  toggleClaimPersonalReward,
  updateBook,
  updatePlayerProfile,
  validateBookCoverUrl,
} from '@/src/engine/gameEngine';
import {
  filterAndSortBooks,
  getBookCoverPalette,
  getBookProgressPercent,
} from '@/src/components/library/bookVisuals';
import {
  BOARD_SEGMENTS,
  BOARD_TERRITORIES,
  BOARD_TILES,
  CHALLENGE_TILE_INDICES,
  EXPEDITION_BOARD_LENGTH,
  FREE_READING_MILESTONES,
  GAME_CONFIG,
  MAX_FREE_READING_REWARD_STEPS,
  MAX_FREE_READING_SEGMENT_MS,
  PAWNS,
  QUICK_MISSION_TEMPLATES,
  RELIC_TILE_MAP,
  SPECIAL_EVENT_TILE_INDICES,
  SPECIAL_EVENT_TILE_SPECS,
  TERRITORY_MILESTONES,
  TROPHY_CATALOG,
} from '@/src/config/gameConfig';
import {
  exportSaveAsJson,
  loadGameSave,
  parseImportedSave,
  saveGameData,
} from '@/src/storage/persistence';

function setupMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

test('Casa 160: contabiliza volta exatamente uma vez ao cruzar ou pousar e preserva excedente', () => {
  let state = createDefaultSaveData('tester_lap');
  state = {
    ...state,
    board: {
      ...state.board,
      currentTile: 158,
      previousTile: 157,
      totalSteps: 157,
      expeditionSteps: 157,
      lapsCompleted: 0,
      claimedTileEventsThisLap: [1],
      pendingEvents: [],
    },
  };

  // Avança +2 para pousar exatamente na casa 160
  const to160 = grantBoardReward(state, {
    operationId: 'test_to_160',
    source: 'mission',
    sourceId: 'm1',
    title: 'Pouso exato na 160',
    steps: 2,
  });
  state = to160.nextState;

  assert.equal(state.board.currentTile, 160);
  assert.equal(state.board.lapsCompleted, 1);
  assert.equal(state.board.totalSteps, 159);
  assert.equal(state.board.pendingEvents.length, 1);
  assert.equal(state.board.pendingEvents[0].tileIndex, 160);
  assert.equal(state.board.pendingEvents[0].eventCategory, 'expedition_complete');
  assert.ok(
    state.unlockedTrophies.some((t) => t.trophyId === 'lap_champion'),
    'Troféu Volta Completa deve ser desbloqueado'
  );

  // Avança +3 a partir da casa 160 -> deve ir para casa 3 SEM contar volta duplicada e reiniciar expeditionSteps
  const leave160 = grantBoardReward(state, {
    operationId: 'test_leave_160',
    source: 'mission',
    sourceId: 'm2',
    title: 'Saindo da 160',
    steps: 3,
  });
  state = leave160.nextState;

  assert.equal(state.board.currentTile, 3);
  assert.equal(state.board.lapsCompleted, 1);
  assert.equal(state.board.totalSteps, 162);
  assert.equal(state.board.expeditionSteps, 2);

  // Agora testa salto multi-casas direto de 158 -> 164 (casa 4), garantindo excedente e 1 volta
  let jumpState = createDefaultSaveData('tester_jump');
  jumpState = {
    ...jumpState,
    board: {
      ...jumpState.board,
      currentTile: 158,
      previousTile: 158,
      totalSteps: 157,
      expeditionSteps: 157,
      lapsCompleted: 0,
      claimedTileEventsThisLap: [1],
      pendingEvents: [],
    },
  };
  const jumpRes = grantBoardReward(jumpState, {
    operationId: 'test_jump_160',
    source: 'book',
    sourceId: 'b1',
    title: 'Salto sobre a 160',
    steps: 6,
  });
  assert.equal(jumpRes.nextState.board.currentTile, 4);
  assert.equal(jumpRes.nextState.board.lapsCompleted, 1);
  assert.equal(jumpRes.nextState.board.totalSteps, 163);
  assert.equal(jumpRes.nextState.board.expeditionSteps, 3);
});

test('Fila de eventos preserva conclusão da expedição 160 + evento subsequente e relíquia na travessia (Casa 30)', () => {
  // 1) Relíquia permanente na casa 30 deve desbloquear mesmo ao pular direto de 27 para 33 (+6)
  let relicState = createDefaultSaveData('tester_relic');
  relicState = {
    ...relicState,
    board: {
      ...relicState.board,
      currentTile: 27,
      previousTile: 27,
      totalSteps: 26,
      expeditionSteps: 26,
    },
  };
  const pass30 = grantBoardReward(relicState, {
    operationId: 'pass_tile_30',
    source: 'book',
    sourceId: 'b30',
    title: 'Salto sobre casa 30',
    steps: 6,
  });
  relicState = pass30.nextState;

  assert.equal(relicState.board.currentTile, 33);
  assert.ok(
    relicState.unlockedTrophies.some(
      (t) => t.trophyId === 'relic_golden_bookmark'
    ),
    'Relíquia da casa 30 deve ser desbloqueada na travessia'
  );
  assert.equal(relicState.board.pendingEvents.length, 1);
  assert.equal(relicState.board.pendingEvents[0].tileIndex, 30);

  // 2) Atravessar 160 e pousar na 6 (Fonte da Clareza, +1 bônus -> 7) deve manter ambos eventos na fila FIFO
  let queueState = createDefaultSaveData('tester_queue');
  queueState = {
    ...queueState,
    board: {
      ...queueState.board,
      currentTile: 158,
      previousTile: 158,
      totalSteps: 157,
      expeditionSteps: 157,
    },
  };
  const crossAndFountain = grantBoardReward(queueState, {
    operationId: 'cross_160_land_6',
    source: 'mission',
    sourceId: 'm_queue',
    title: 'Salto sobre 160 até a fonte',
    steps: 8,
  });
  queueState = crossAndFountain.nextState;

  assert.equal(queueState.board.lapsCompleted, 1);
  assert.equal(queueState.board.currentTile, 7); // 158+8=6, +1 bônus da fonte = 7
  assert.equal(queueState.board.pendingEvents.length, 2);
  assert.equal(queueState.board.pendingEvents[0].tileIndex, 160);
  assert.equal(queueState.board.pendingEvents[1].tileIndex, 6);

  const firstEventId = queueState.board.pendingEvents[0].id;
  queueState = dismissBoardEvent(queueState, firstEventId);
  assert.equal(queueState.board.pendingEvents.length, 1);
  assert.equal(queueState.board.pendingEvents[0].tileIndex, 6);

  queueState = dismissBoardEvent(queueState);
  assert.equal(queueState.board.pendingEvents.length, 0);
});

test('Idempotência e ledger de recompensas impedem duplicidade em livros, missões, épicas e bingo', () => {
  let state = createDefaultSaveData('tester_idempotency');
  state = addBook(state, {
    title: 'O Hobbit',
    author: 'Tolkien',
    genre: 'Fantasia',
    totalPages: 300,
    status: 'reading',
    personalReward: 'Chá especial',
  });
  const bookId = state.books[0].id;

  // Concluir livro duas vezes concede +6 apenas uma vez
  state = completeBook(state, bookId);
  const stepsAfterFirstComplete = state.board.totalSteps;
  assert.equal(stepsAfterFirstComplete, 6);

  state = completeBook(state, bookId);
  state = updateBook(state, bookId, { status: 'completed', currentPage: 300 });
  assert.equal(state.board.totalSteps, stepsAfterFirstComplete);
  assert.equal(
    state.rewardLedger.filter((r) => r.operationId === `complete_book:${bookId}`)
      .length,
    1
  );

  // Livro concluído não pode ser excluído nem editado nas páginas para reabrir recompensa
  const afterDeleteAttempt = deleteBook(state, bookId);
  assert.equal(afterDeleteAttempt.books.length, 1);

  // Missão épica no máximo 1 vez por livro e sem conclusão prematura
  let epicBookState = addBook(createDefaultSaveData('tester_epic'), {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Sci-Fi',
    totalPages: 600,
    status: 'reading',
    personalReward: '',
  });
  const epicBookId = epicBookState.books[0].id;
  const draw1 = drawEpicMission(
    epicBookState,
    'current_book',
    epicBookId,
    'atravessando_meio_campo'
  );
  epicBookState = draw1.nextState;
  assert.ok(draw1.epic);
  assert.equal(epicBookState.board.totalSteps, 0);

  // Não pode sortear segunda carta ativa para o mesmo livro
  const draw2 = drawEpicMission(epicBookState, 'current_book', epicBookId);
  assert.ok(draw2.error);

  // Não pode concluir enquanto estiver apenas 'offered' ou sem cumprir +50 págs
  assert.ok(completeEpicMission(epicBookState, draw1.epic!.id).error);
  epicBookState = acceptEpicMission(epicBookState, draw1.epic!.id).nextState;
  assert.ok(completeEpicMission(epicBookState, draw1.epic!.id).error);

  // Após avançar +55 páginas, critério objetivo é cumprido e conclui exatamente 1x
  epicBookState = updateBook(epicBookState, epicBookId, { currentPage: 55 });
  const comp1 = completeEpicMission(epicBookState, draw1.epic!.id);
  assert.equal(comp1.error, undefined);
  epicBookState = comp1.nextState;
  assert.equal(epicBookState.board.totalSteps, 2);

  // Mesmo criando outra carta Modo A, não pode vincular nem recompensar o mesmo livro
  const drawModeA = drawEpicMission(epicBookState, 'next_book');
  epicBookState = drawModeA.nextState;
  epicBookState = acceptEpicMission(epicBookState, drawModeA.epic!.id).nextState;
  const linkErr = linkBookToEpicMission(
    epicBookState,
    drawModeA.epic!.id,
    epicBookId
  );
  assert.ok(linkErr.error);
  const comp2 = completeEpicMission(
    epicBookState,
    drawModeA.epic!.id,
    epicBookId,
    { confirmed: true, justification: 'Tentativa duplicada no mesmo livro.' }
  );
  assert.ok(comp2.error);
  assert.equal(comp2.nextState.board.totalSteps, 2);

  // Bingo: mesma célula elegível não pode ser marcada 2 vezes
  let bingoState = createDefaultSaveData('tester_bingo');
  const firstCell = bingoState.bingo.cells[0];
  // Não elegível não marca
  assert.equal(markBingoCell(bingoState, firstCell.id).stepsEarned, 0);
  // Após elegibilidade verificada, marca exatamente uma vez
  bingoState = {
    ...bingoState,
    bingo: {
      ...bingoState.bingo,
      cells: bingoState.bingo.cells.map((c, idx) =>
        idx === 0 ? { ...c, eligible: true, eligibleReason: 'Critério verificado' } : c
      ),
    },
  };
  const mark1 = markBingoCell(bingoState, firstCell.id);
  bingoState = mark1.nextState;
  assert.equal(mark1.stepsEarned, 0);
  assert.equal(bingoState.bingo.cells[0].marked, true);

  const logLenAfterFirstStamp = bingoState.adventureLog.length;
  const markDup = markBingoCell(bingoState, firstCell.id);
  assert.equal(markDup.stepsEarned, 0);
  assert.equal(bingoState.board.totalSteps, 0);
  assert.equal(markDup.nextState.adventureLog.length, logLenAfterFirstStamp);
});

test('Bingo impede reset infinito antecipado antes de completar as 16 casas', () => {
  let state = createDefaultSaveData('tester_bingo_guard');

  // Casas automáticas não elegíveis não podem ser carimbadas manualmente antes da hora
  const lockedAutoCell = state.bingo.cells.find(
    (c) => c.autoVerifiable && !c.eligible
  );
  assert.ok(lockedAutoCell);
  const blockedMark = markBingoCell(state, lockedAutoCell!.id);
  assert.equal(blockedMark.stepsEarned, 0);

  // Com 0 casas marcadas é permitido trocar a cartela
  const resetEmpty = startNewBingoRound(state);
  assert.equal(resetEmpty.error, undefined);
  assert.equal(resetEmpty.nextState.bingo.roundNumber, 2);
  state = resetEmpty.nextState;

  // Simula todas as 16 casas elegíveis/manuais para testar guarda de reset e pontuação da cartela cheia
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c) => ({ ...c, eligible: true })),
    },
  };

  // Marca 1 casa isolada -> +0 passos diretos e reinício antecipado bloqueado
  const firstCellRes = markBingoCell(state, state.bingo.cells[0].id);
  assert.equal(firstCellRes.stepsEarned, 0);
  assert.equal(firstCellRes.newLinesCount, 0);
  assert.equal(firstCellRes.completedFullCard, false);
  state = firstCellRes.nextState;
  const blockedReset = startNewBingoRound(state);
  assert.ok(blockedReset.error);
  assert.equal(blockedReset.nextState.bingo.roundNumber, 2);

  // Marca as 15 casas restantes -> cartela completa -> novo sorteio permitido
  for (let i = 1; i < 16; i++) {
    state = markBingoCell(state, state.bingo.cells[i].id).nextState;
  }
  assert.equal(state.bingo.fullCardRewardClaimed, true);
  // Bingo premia em moedas (0 passos diretos no tabuleiro: cellSteps=0, lineSteps=0, fullCardSteps=0)
  const bingoStepsFromLedger = state.rewardLedger
    .filter(
      (entry) =>
        entry.source === 'bingo_cell' ||
        entry.source === 'bingo_line' ||
        entry.source === 'bingo_full'
    )
    .reduce((sum, entry) => sum + entry.stepsAwarded, 0);
  assert.equal(bingoStepsFromLedger, 0);
  assert.equal(state.board.totalSteps, 0);
  assert.equal(state.bingo.completedLineIds.length, 10);
  assert.equal(
    state.processedOperationIds.filter((id) => id.startsWith('bingo_line:')).length,
    10
  );
  assert.equal(
    state.processedOperationIds.filter((id) => id.startsWith('bingo_full:')).length,
    1
  );

  // Idempotência absoluta após reload/sincronização: remarcar célula ou simular reenvio nunca duplica linha ou cartela cheia
  const reloadedState = JSON.parse(JSON.stringify(state)) as typeof state;
  const duplicateAfterReload = markBingoCell(
    reloadedState,
    reloadedState.bingo.cells[15].id
  );
  assert.equal(duplicateAfterReload.stepsEarned, 0);
  assert.equal(duplicateAfterReload.newLinesCount, 0);
  assert.equal(duplicateAfterReload.completedFullCard, false);
  assert.equal(
    duplicateAfterReload.nextState.processedOperationIds.filter((id) =>
      id.startsWith('bingo_line:')
    ).length,
    10
  );
  assert.equal(
    duplicateAfterReload.nextState.processedOperationIds.filter((id) =>
      id.startsWith('bingo_full:')
    ).length,
    1
  );

  const resetAfterFull = startNewBingoRound(state);
  assert.equal(resetAfterFull.error, undefined);
  assert.equal(resetAfterFull.nextState.bingo.roundNumber, 3);
});

test('Timer: preserva tempo em pausa/retomada, bloqueia recompensa antes do prazo e permite saída antecipada com +0 casas', () => {
  let state = createDefaultSaveData('tester_timer');
  const spin = spinMissionRoulette(state, 'free_reading', 10);
  state = spin.nextState;
  const missionId = spin.mission.id;
  const t0 = 1_700_000_000_000;

  // Inicia e lê 4 minutos, depois pausa
  state = startOrResumeMission(state, undefined, t0);
  state = pauseActiveMission(state, t0 + 4 * 60 * 1000);
  assert.equal(state.activeMission?.status, 'paused');
  assert.equal(state.activeMission?.accumulatedElapsedMs, 4 * 60 * 1000);
  assert.equal(
    getMissionRemainingMs(state.activeMission!, false, t0 + 4 * 60 * 1000),
    6 * 60 * 1000
  );

  // Retoma por mais 2 minutos (total 6/10 min)
  state = startOrResumeMission(state, undefined, t0 + 10 * 60 * 1000);
  const t6Min = t0 + 12 * 60 * 1000;

  // Tentativa normal de concluir antes dos 10 min deve ser recusada
  const prematureNormal = completeActiveMission(state, {
    earlyExitWithoutReward: false,
    nowMs: t6Min,
  });
  assert.ok(prematureNormal.activeMission);
  assert.equal(prematureNormal.board.totalSteps, 0);

  // Encerramento antecipado explícito com < 10 min descarta a sessão sem gravar no histórico nem gastar cota diária
  const earlyExit = completeActiveMission(state, {
    earlyExitWithoutReward: true,
    nowMs: t6Min,
  });
  assert.equal(earlyExit.activeMission, null);
  assert.equal(earlyExit.board.totalSteps, 0);
  assert.equal(earlyExit.dailyProgress.rewardedQuickMissionsCount, 0);
  assert.equal(earlyExit.missionHistory.length, 0);
  assert.notEqual(earlyExit.missionHistory[0]?.id, missionId);

  // Encerramento antecipado de missão de 25 min com >= 10 min (12 min) registra no histórico com +0 casas e sem gastar cota
  let earlyOver10 = spinMissionRoulette(earlyExit, 'focus_challenge', 25).nextState;
  const earlyOver10Id = earlyOver10.activeMission!.id;
  earlyOver10 = startOrResumeMission(earlyOver10, undefined, t0);
  earlyOver10 = completeActiveMission(earlyOver10, {
    earlyExitWithoutReward: true,
    nowMs: t0 + 12 * 60 * 1000,
  });
  assert.equal(earlyOver10.activeMission, null);
  assert.equal(earlyOver10.board.totalSteps, 0);
  assert.equal(earlyOver10.dailyProgress.rewardedQuickMissionsCount, 0);
  assert.equal(earlyOver10.missionHistory[0].id, earlyOver10Id);
  assert.equal(earlyOver10.missionHistory[0].durationMinutes, 12);
  assert.equal(earlyOver10.missionHistory[0].endedEarlyWithoutReward, true);

  // Nova missão cumprindo os 25 min completos concede +2 casas e consome cota
  let fullState = spinMissionRoulette(earlyOver10, 'focus_challenge', 25).nextState;
  fullState = startOrResumeMission(fullState, undefined, t0);
  fullState = completeActiveMission(fullState, { nowMs: t0 + 25 * 60 * 1000 });
  assert.equal(fullState.board.totalSteps, 2);
  assert.equal(fullState.dailyProgress.rewardedQuickMissionsCount, 1);

  // Tentativa de concluir a mesma missão novamente não faz nada
  const repeat = completeActiveMission(fullState, {
    nowMs: t0 + 30 * 60 * 1000,
  });
  assert.equal(repeat.board.totalSteps, 2);
});

test('Modo Demonstração fica travado durante missão ativa, não encurta missão real e não consome cota diária nem libera troféus reais de sessão', () => {
  let state = createDefaultSaveData('tester_demo');
  const spinReal = spinMissionRoulette(state, 'free_reading', 10);
  state = spinReal.nextState;
  assert.equal(getMissionTargetMs(state.activeMission!, false), 10 * 60 * 1000);

  // Tentar ligar demo com missão ativa deve ser ignorado e targetDurationMs continua 10 min
  state = updatePlayerProfile(state, { demoSpeedTimer: true });
  assert.equal(state.profile.demoSpeedTimer, false);
  assert.equal(
    getMissionTargetMs(state.activeMission!, state.profile.demoSpeedTimer),
    10 * 60 * 1000
  );

  // Após abandonar e ativar modo demo: missão demo dura 10s, não gasta cota diária e não desbloqueia troféu first_mission
  state = updatePlayerProfile(
    { ...state, activeMission: null },
    { demoSpeedTimer: true }
  );
  assert.equal(state.profile.demoSpeedTimer, true);
  state = spinMissionRoulette(state, 'free_reading', 10).nextState;
  assert.equal(state.activeMission?.targetDurationMs, 10 * 1000);
  assert.equal(state.activeMission?.isDemoMode, true);

  const t0 = 1_700_000_000_000;
  state = startOrResumeMission(state, undefined, t0);
  state = completeActiveMission(state, { nowMs: t0 + 10 * 1000 });
  assert.equal(state.board.totalSteps, 1);
  assert.equal(state.dailyProgress.rewardedQuickMissionsCount, 0);
  assert.equal(
    state.unlockedTrophies.some((t) => t.trophyId === 'first_mission'),
    false
  );
});

test('Edição/descarte de livro e carta épica mantêm referências e recompensas pessoais sincronizadas', () => {
  let state = createDefaultSaveData('tester_sync');
  state = addBook(state, {
    title: 'Nome Antigo',
    author: 'Autor',
    genre: 'Romance',
    totalPages: 200,
    status: 'reading',
    personalReward: 'Chocolate quente',
  });
  const bookId = state.books[0].id;

  // Renomear livro atualiza personalRewards.bookTitle
  state = updateBook(state, bookId, { title: 'Nome Atualizado' });
  assert.equal(state.personalRewards[0].bookTitle, 'Nome Atualizado');

  // Vincular e descartar carta épica limpa epicMissionId do livro
  const drawn = drawEpicMission(state, 'current_book', bookId);
  state = drawn.nextState;
  assert.equal(state.books[0].epicMissionId, drawn.epic!.id);

  state = discardEpicMission(state, drawn.epic!.id);
  assert.equal(state.books[0].epicMissionId, undefined);
  assert.equal(state.epicMissions[0].status, 'discarded');
});

test('Compatibilidade v1/v2 -> v3: backup automático, preservação integral dos dados e exportação com timer congelado', () => {
  const storage = setupMemoryLocalStorage();
  const today = getLocalDateKey();

  const legacyV1Save = {
    version: 1,
    onboarded: true,
    profile: {
      id: 'legacy_reader',
      name: 'Clara Leitora',
      readerTitle: 'Cronista Veterana',
      pawnId: 'fox',
      soundEnabled: true,
      demoSpeedTimer: false,
      dailyQuickMissionLimit: 2,
      createdAt: '2026-01-10T10:00:00.000Z',
      updatedAt: '2026-01-11T10:00:00.000Z',
    },
    board: {
      currentTile: 22,
      previousTile: 19,
      totalSteps: 61,
      lapsCompleted: 1,
      claimedTileEventsThisLap: [1, 5, 10],
      pendingEvent: {
        id: 'evt_legacy_1',
        tileIndex: 20,
        kind: 'tavern',
        title: 'Estalagem do Chá',
        description: 'Evento pendente da v1',
        bonusSteps: 1,
      },
    },
    dailyProgress: {
      dateKey: today,
      rewardedQuickMissionsCount: 1,
    },
    activeMission: {
      id: 'mis_v1',
      title: 'Sessão Preservada',
      prompt: 'Continuar capítulo',
      category: 'free_reading',
      durationMinutes: 25,
      rewardSteps: 2,
      status: 'paused',
      accumulatedElapsedMs: 900_000,
      lastResumedAtMs: null,
      createdAt: '2026-01-11T09:00:00.000Z',
      isRewardedDaily: true,
    },
    missionHistory: [],
    books: [
      {
        id: 'book_v1',
        title: 'A Cidade dos Livros Sonhadores',
        author: 'Walter Moers',
        genre: 'Fantasia',
        totalPages: 460,
        currentPage: 210,
        status: 'reading',
        personalReward: 'Lanche especial',
        completionRewardClaimed: false,
        epicRewardClaimed: false,
        createdAt: '2026-01-10T12:00:00.000Z',
      },
    ],
    epicMissions: [],
    bingo: createDefaultSaveData('legacy_reader').bingo,
    unlockedTrophies: [
      { trophyId: 'first_steps', unlockedAt: '2026-01-10T11:00:00.000Z' },
    ],
    personalRewards: [
      {
        id: 'rew_v1',
        title: 'Lanche especial',
        bookId: 'book_v1',
        bookTitle: 'A Cidade dos Livros Sonhadores',
        unlocked: false,
        claimed: false,
      },
    ],
    adventureLog: [],
  };

  storage.set('aventura_entre_paginas:active_player_id', 'legacy_reader');
  storage.set(
    'aventura_entre_paginas:save:legacy_reader',
    JSON.stringify(legacyV1Save)
  );

  const loaded = loadGameSave('legacy_reader');
  assert.equal(loaded.version, CURRENT_SAVE_VERSION);
  assert.equal(loaded.profile.name, 'Clara Leitora');
  assert.equal(loaded.board.currentTile, 22);
  assert.equal(loaded.board.totalSteps, 61);
  assert.equal(loaded.board.lapsCompleted, 1);
  assert.equal(loaded.board.pendingEvents.length, 1);
  assert.equal(loaded.board.pendingEvents[0].id, 'evt_legacy_1');
  assert.equal(loaded.books.length, 1);
  assert.equal(loaded.books[0].title, 'A Cidade dos Livros Sonhadores');
  assert.equal(loaded.books[0].format, 'book');
  assert.equal(loaded.books[0].maxPageReached, 210);
  assert.equal(loaded.activeMission?.accumulatedElapsedMs, 900_000);
  assert.equal(loaded.activeMission?.targetDurationMs, 25 * 60 * 1000);
  assert.ok(Array.isArray(loaded.rewardLedger));
  assert.ok(Array.isArray(loaded.usedBingoEventKeys));

  // Garante que o snapshot pré-migração foi gravado intocado
  const backupRaw = storage.get(
    `aventura_entre_paginas:backup_pre_v${CURRENT_SAVE_VERSION}:legacy_reader`
  );
  assert.ok(backupRaw);
  const parsedBackup = JSON.parse(backupRaw!);
  assert.equal(parsedBackup.version, 1);
  assert.equal(parsedBackup.board.pendingEvent.id, 'evt_legacy_1');

  // Exportar JSON congela timer running e parseImportedSave restaura via migrateSaveData
  const runningState = startOrResumeMission(
    {
      ...loaded,
      activeMission: {
        ...loaded.activeMission!,
        status: 'paused',
        accumulatedElapsedMs: 120_000,
      },
    },
    undefined,
    Date.now() - 5_000
  );
  const exportedJson = exportSaveAsJson(runningState);
  const reimported = parseImportedSave(exportedJson);
  assert.ok(reimported);
  assert.equal(reimported!.activeMission?.status, 'paused');
  assert.ok((reimported!.activeMission?.accumulatedElapsedMs ?? 0) >= 124_000);

  // Importação direta de backup v1 também funciona sem perda
  const v1Imported = parseImportedSave(JSON.stringify(legacyV1Save));
  assert.ok(v1Imported);
  assert.equal(v1Imported!.version, CURRENT_SAVE_VERSION);
  assert.equal(v1Imported!.board.pendingEvents[0].id, 'evt_legacy_1');

  // Also test pure migrateSaveData sanitization on missing arrays
  const minimalV1 = migrateSaveData(
    { version: 1, onboarded: true, profile: legacyV1Save.profile as never },
    'legacy_reader'
  );
  assert.equal(minimalV1.version, CURRENT_SAVE_VERSION);
  assert.ok(Array.isArray(minimalV1.rewardLedger));
  assert.ok(Array.isArray(minimalV1.processedOperationIds));
});

test('Etapa B - Bingo Inteligente: classifica categorias, ativa elegibilidade sem auto-creditar e bloqueia reuso entre rodadas/edições', () => {
  let state = createDefaultSaveData('tester_bingo_b');

  // Etapa A3: apenas desafios 100% automáticos (session e book, zero manual)
  const categories = new Set(state.bingo.cells.map((c) => c.category));
  assert.ok(categories.has('session'));
  assert.ok(categories.has('book'));
  assert.equal(categories.has('manual'), false);
  assert.ok(state.bingo.cells.every((c) => c.autoVerifiable && Boolean(c.autoRule)));

  // Garante distribuição determinística 4x4: 8 regras de sessão + 8 de livro, todas distintas
  assert.equal(state.bingo.cells.length, 16, 'Cartela 4x4 possui 16 casas');
  assert.equal(
    state.bingo.cells.filter((c) => c.category === 'session').length,
    8,
    'Cartela sorteia 8 regras automáticas de sessão'
  );
  assert.equal(
    state.bingo.cells.filter((c) => c.category === 'book').length,
    8,
    'Cartela sorteia 8 regras automáticas de livro'
  );
  assert.equal(
    new Set(state.bingo.cells.map((c) => c.autoRule)).size,
    16,
    'Cartela sorteia 16 regras automáticas distintas'
  );

  // Injeta célula session_25min explícita para determinismo total
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              prompt: 'Ler sem olhar o celular por 25 min',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'session_25min',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : idx === 1
          ? {
              ...c,
              prompt: 'Ler 20 páginas seguidas',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'pages_20',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : c
      ),
    },
  };

  // Modo demonstração NÃO torna session_25min elegível
  let demoState = updatePlayerProfile(state, { demoSpeedTimer: true });
  demoState = spinMissionRoulette(demoState, 'free_reading', 25).nextState;
  const t0 = 1_700_000_000_000;
  demoState = startOrResumeMission(demoState, undefined, t0);
  demoState = completeActiveMissionWithReceipt(demoState, {
    nowMs: t0 + 25 * 1000,
  }).nextState;
  assert.equal(demoState.bingo.cells[0].eligible, false);

  // Missão real de 25 min torna a célula elegível SEM marcar nem somar os +2 antes do carimbo
  state = spinMissionRoulette(state, 'free_reading', 25).nextState;
  state = startOrResumeMission(state, undefined, t0);
  const comp = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 25 * 60 * 1000,
  });
  state = comp.nextState;
  assert.ok(
    comp.receipt?.newlyEligibleBingoPrompts.includes(
      'Ler sem olhar o celular por 25 min'
    )
  );
  assert.equal(state.bingo.cells[0].eligible, true);
  assert.equal(state.bingo.cells[0].marked, false);
  // Só ganhou +2 da missão (25min = +2), ainda NÃO recebeu os +2 do bingo
  assert.equal(state.board.totalSteps, 2);

  // Agora o jogador carimba manualmente a casa elegível: marca a célula (0 casas isoladas; bônus vem ao fechar linha/cartela)
  const stampRes = markBingoCell(state, state.bingo.cells[0].id);
  state = stampRes.nextState;
  assert.equal(stampRes.stepsEarned, 0);
  assert.equal(state.bingo.cells[0].marked, true);
  assert.equal(state.bingo.cells[0].eligible, false);
  assert.equal(state.board.totalSteps, 2);
  assert.equal(state.board.currentTile, 3);

  // Anti-reuso de páginas: reduzir página de 40 para 10 e subir para 35 não pode reativar pages_20
  state = addBook(state, {
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    genre: 'Clássico',
    totalPages: 250,
    status: 'reading',
    personalReward: 'Café coado',
  });
  const bookId = state.books[0].id;
  state = updateBook(state, bookId, { currentPage: 25 });
  assert.equal(state.bingo.cells[1].eligible, true);
  state = markBingoCell(state, state.bingo.cells[1].id, bookId).nextState;

  // Simula nova cartela contendo as mesmas regras -> eventos já usados não podem disparar de novo
  const oldKeys = state.usedBingoEventKeys;
  const freshRound2 = {
    ...state,
    bingo: {
      ...state.bingo,
      id: 'bingo_round_2',
      roundNumber: 2,
      cells: state.bingo.cells.map((c, idx) =>
        idx <= 1
          ? {
              ...c,
              id: `r2_${idx}`,
              marked: false,
              rewardClaimed: false,
              eligible: false,
              eligibleEventKey: undefined,
            }
          : { ...c, marked: true, rewardClaimed: true }
      ),
    },
    usedBingoEventKeys: oldKeys,
  };

  // Regredir página para 5 e voltar para 25 (< maxPageReached = 25) NÃO reativa pages_20
  let afterRegression = updateBook(freshRound2, bookId, { currentPage: 5 });
  afterRegression = updateBook(afterRegression, bookId, { currentPage: 25 });
  assert.equal(afterRegression.bingo.cells[1].eligible, false);
});

test('Etapa B - Pós-missão: atualiza página opcional com idempotência, limita ao máximo e não conclui livro automaticamente na última página', () => {
  let state = createDefaultSaveData('tester_post_mission');
  state = addBook(state, {
    title: 'A Terra dos Magos',
    author: 'Le Guin',
    genre: 'Fantasia',
    totalPages: 200,
    status: 'reading',
    personalReward: 'Sorvete',
  });
  const bookId = state.books[0].id;

  // Vincula livro e depois troca/limpa na roleta
  const spin = spinMissionRoulette(state, 'literary_exploration', 10);
  state = spin.nextState;
  state = assignBookToActiveMission(state, bookId);
  assert.equal(state.activeMission?.bookId, bookId);

  const t0 = 1_700_000_000_000;
  state = startOrResumeMission(state, bookId, t0);
  const completed = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 10 * 60 * 1000,
  });
  state = completed.nextState;
  assert.ok(completed.receipt);
  assert.equal(completed.receipt!.stepsEarned, 1);
  assert.equal(completed.receipt!.bookId, bookId);
  assert.equal(completed.receipt!.previousPage, 0);
  // Nenhuma inferência automática de página foi feita pelo tempo decorrido
  assert.equal(state.books[0].currentPage, 0);

  // Salvar página 200 (última página) atualiza marcador, NÃO auto-conclui o livro nem dá +6
  const pageUpdate1 = applyPostMissionBookPage(state, {
    missionId: completed.receipt!.missionId,
    bookId,
    newPage: 250, // testa clamp em totalPages=200
  });
  state = pageUpdate1.nextState;
  assert.equal(pageUpdate1.updated, true);
  assert.equal(pageUpdate1.reachedLastPage, true);
  assert.equal(state.books[0].currentPage, 200);
  assert.equal(state.books[0].status, 'reading');
  assert.equal(state.books[0].completionRewardClaimed, false);
  assert.equal(state.board.totalSteps, 1); // apenas +1 da missão

  // Reenvio idempotente para o mesmo missionId é ignorado
  const pageUpdateDup = applyPostMissionBookPage(state, {
    missionId: completed.receipt!.missionId,
    bookId,
    newPage: 50,
  });
  assert.equal(pageUpdateDup.updated, false);
  assert.equal(pageUpdateDup.nextState.books[0].currentPage, 200);

  // Audiolivro permanece válido sem depender de páginas
  state = addBook(state, {
    title: 'Contos Narrados',
    author: 'Narrador',
    genre: 'Contos',
    totalPages: 120,
    status: 'reading',
    personalReward: '',
    format: 'audiobook',
  });
  const audioBook = state.books.find((b) => b.format === 'audiobook');
  assert.ok(audioBook);
});

test('Etapa B - Celebração de conclusão de livro detalha +6, bônus épico +2, recompensa pessoal e Bingo pronto sem pré-creditar', () => {
  let state = createDefaultSaveData('tester_celebration');
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              prompt: 'Finalizar um livro inteiro',
              category: 'book',
              autoVerifiable: true,
              autoRule: 'book_finish',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : c
      ),
    },
  };

  state = addBook(state, {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 650,
    status: 'reading',
    personalReward: 'Comprar marcador metálico',
  });
  const bookId = state.books[0].id;
  const epicDraw = drawEpicMission(state, 'current_book', bookId, 'rumo_epilogo');
  state = acceptEpicMission(epicDraw.nextState, epicDraw.epic!.id).nextState;

  const { nextState, celebration } = completeBookWithDetails(state, bookId);
  assert.ok(celebration);
  assert.equal(celebration!.bookSteps, 6);
  assert.equal(celebration!.epicStepsAwarded, 2);
  assert.equal(celebration!.epicTitle, epicDraw.epic!.title);
  assert.equal(celebration!.unlockedPersonalRewards.length, 1);
  assert.equal(
    celebration!.unlockedPersonalRewards[0].title,
    'Comprar marcador metálico'
  );
  assert.ok(
    celebration!.newlyEligibleBingoPrompts.includes('Finalizar um livro inteiro')
  );
  // Bingo elegível não foi auto-carimbado nem pré-creditado nos passos
  assert.equal(nextState.bingo.cells[0].eligible, true);
  assert.equal(nextState.bingo.cells[0].marked, false);
  // +6 livro +2 épica = 8 (pode incluir bônus de casa se pousar em casa especial, mas casa 1+8=9 normal)
  assert.equal(nextState.board.totalSteps, 8);
});

test('Etapa B - Movimentação do peão pausa na casa de bônus antes do salto extra e reconstrói fila após recarregamento', () => {
  let state = createDefaultSaveData('tester_pawn_waypoints');
  state = {
    ...state,
    board: {
      ...state.board,
      currentTile: 43,
      previousTile: 43,
      totalSteps: 42,
      expeditionSteps: 42,
      claimedTileEventsThisLap: [1, 40],
      pendingEvents: [],
    },
  };

  // Casa 43 + 3 = Casa 46 (Portal das Marés, +2 casas extra -> Casa 48)
  const move = grantBoardReward(state, {
    operationId: 'test_bonus_stop',
    source: 'mission',
    sourceId: 'm_bonus',
    title: 'Chegada ao Portal da Casa 46',
    steps: 3,
  }).nextState;

  assert.equal(move.board.currentTile, 48);
  assert.equal(move.board.pendingEvents.length, 1);
  assert.equal(move.board.pendingEvents[0].tileIndex, 46);

  // Antes de dispensar o modal do Portal, o alvo visual do peão deve parar na casa 46!
  assert.equal(getVisualTargetForBoard(move.board), 46);
  assert.deepEqual(buildBoardAnimationSteps(43, 46), [44, 45, 46]);
  const waypoints = reconstructBoardAnimationWaypoints(move.board, 43);
  assert.equal(waypoints.length, 2);
  assert.equal(waypoints[0].targetTile, 46);
  assert.equal(waypoints[1].targetTile, 48);

  // Após confirmar o evento da casa 46, o alvo visual avança da casa 46 para a 48
  const afterDismiss = dismissBoardEvent(move, move.board.pendingEvents[0].id);
  assert.equal(getVisualTargetForBoard(afterDismiss.board), 48);
  assert.deepEqual(buildBoardAnimationSteps(46, 48), [47, 48]);

  // Multi-evento atravessando 160 e pousando na 6 (+1 -> 7) mantém waypoints [160, 6, 7]
  let crossState = createDefaultSaveData('tester_cross_waypoints');
  crossState = {
    ...crossState,
    board: {
      ...crossState.board,
      currentTile: 158,
      previousTile: 158,
      totalSteps: 157,
      expeditionSteps: 157,
      claimedTileEventsThisLap: [1],
      pendingEvents: [],
    },
  };
  const crossMove = grantBoardReward(crossState, {
    operationId: 'test_cross_waypoints',
    source: 'book',
    sourceId: 'b_cross',
    title: 'Salto sobre 160 até casa 6',
    steps: 8,
  }).nextState;
  const crossWaypoints = reconstructBoardAnimationWaypoints(crossMove.board, 158);
  assert.deepEqual(
    crossWaypoints.map((w) => w.targetTile),
    [160, 6, 7]
  );
  assert.deepEqual(buildBoardAnimationSteps(158, 160), [159, 160]);
  assert.deepEqual(buildBoardAnimationSteps(160, 6), [1, 2, 3, 4, 5, 6]);
});

test('Etapa C - Regra pontual pages_20: considera avanço efetivo dentro da sessão com páginas inicial e final', () => {
  let state = createDefaultSaveData('tester_pages20_session');
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              prompt: 'Ler 20 páginas seguidas',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'pages_20',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : {
              ...c,
              autoVerifiable: false,
              autoRule: undefined,
            }
      ),
    },
  };

  state = addBook(state, {
    title: 'O Castelo Animado',
    author: 'Diana Wynne Jones',
    genre: 'Fantasia',
    totalPages: 320,
    status: 'reading',
    personalReward: 'Chá de camomila',
  });
  const bookId = state.books[0].id;

  // Simula histórico prévio na estante até página 60 e retorno manual para página 30 (maxPageReached=60)
  state = updateBook(state, bookId, { currentPage: 60 });
  // Limpa elegibilidade eventual gerada na edição manual da Biblioteca para isolar o teste da sessão
  state = {
    ...state,
    usedBingoEventKeys: [],
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c) => ({
        ...c,
        eligible: false,
        eligibleAt: undefined,
        eligibleReason: undefined,
        eligibleEventKey: undefined,
      })),
    },
  };
  state = updateBook(state, bookId, { currentPage: 30 });

  const t0 = 1_700_000_000_000;

  // Sessão 1: lê apenas +15 páginas (30 -> 45) -> NÃO deve liberar pages_20
  state = spinMissionRoulette(state, 'free_reading', 10, bookId).nextState;
  assert.equal(state.activeMission?.startBookPage, 30);
  state = startOrResumeMission(state, bookId, t0);
  const comp1 = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 10 * 60 * 1000,
  });
  state = comp1.nextState;
  const pageRes1 = applyPostMissionBookPage(state, {
    missionId: comp1.receipt!.missionId,
    bookId,
    newPage: 45,
  });
  state = pageRes1.nextState;
  assert.equal(state.bingo.cells[0].eligible, false);

  // Sessão 2 (modo demo com >=20 págs): NÃO deve liberar pages_20
  let demoBranch = updatePlayerProfile(state, { demoSpeedTimer: true });
  demoBranch = spinMissionRoulette(demoBranch, 'free_reading', 10, bookId).nextState;
  demoBranch = startOrResumeMission(demoBranch, bookId, t0);
  const demoComp = completeActiveMissionWithReceipt(demoBranch, {
    nowMs: t0 + 10 * 1000,
  });
  const demoPageRes = applyPostMissionBookPage(demoComp.nextState, {
    missionId: demoComp.receipt!.missionId,
    bookId,
    newPage: 70,
  });
  assert.equal(demoPageRes.nextState.bingo.cells[0].eligible, false);

  // Sessão 3A (real, encerrada antes de 10 min): descartada sem recibo e NÃO libera pages_20
  let earlyShortState = spinMissionRoulette(state, 'focus_challenge', 25, bookId).nextState;
  earlyShortState = startOrResumeMission(earlyShortState, bookId, t0);
  const earlyShortComp = completeActiveMissionWithReceipt(earlyShortState, {
    earlyExitWithoutReward: true,
    nowMs: t0 + 5 * 60 * 1000,
  });
  assert.equal(earlyShortComp.receipt, null);
  assert.equal(earlyShortComp.nextState.activeMission, null);
  assert.equal(earlyShortComp.nextState.bingo.cells[0].eligible, false);

  // Sessão 3B (real, encerrada antes do prazo mas >= 10 min): NÃO deve liberar pages_20
  let earlyState = spinMissionRoulette(state, 'focus_challenge', 25, bookId).nextState;
  earlyState = startOrResumeMission(earlyState, bookId, t0);
  const earlyComp = completeActiveMissionWithReceipt(earlyState, {
    earlyExitWithoutReward: true,
    nowMs: t0 + 12 * 60 * 1000,
  });
  assert.ok(earlyComp.receipt);
  const earlyPageRes = applyPostMissionBookPage(earlyComp.nextState, {
    missionId: earlyComp.receipt!.missionId,
    bookId,
    newPage: 70,
  });
  assert.equal(earlyPageRes.nextState.bingo.cells[0].eligible, false);

  // Sessão 4 (real, concluída integralmente): lê de 45 -> 67 (delta efetivo +22 >= 20, mesmo com maxPageReached anterior em 60) -> DEVE liberar pages_20!
  state = spinMissionRoulette(state, 'free_reading', 25, bookId).nextState;
  assert.equal(state.activeMission?.startBookPage, 45);
  state = startOrResumeMission(state, bookId, t0);
  const comp4 = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 25 * 60 * 1000,
  });
  state = comp4.nextState;
  const pageRes4 = applyPostMissionBookPage(state, {
    missionId: comp4.receipt!.missionId,
    bookId,
    newPage: 67,
  });
  state = pageRes4.nextState;
  assert.equal(state.bingo.cells[0].eligible, true);
  assert.ok(
    pageRes4.newlyEligibleBingoPrompts.includes('Ler 20 páginas seguidas')
  );
  // Verifica que ainda não auto-carimbou nem pré-creditou
  assert.equal(state.bingo.cells[0].marked, false);
});

test('Etapa D - Estados da missão (Sorteada, Em andamento, Pausada, Concluída) e coerência de regras sem falsas restrições', () => {
  // Nenhuma missão rápida pode prometer bloqueio técnico de pausas ou trocas de aba inexistente
  for (const tpl of QUICK_MISSION_TEMPLATES) {
    assert.equal(
      /sem pausas|trocas de aba|ininterrupta/i.test(`${tpl.title} ${tpl.prompt}`),
      false,
      `Template "${tpl.title}" não deve prometer bloqueio técnico não aplicado`
    );
  }

  let state = createDefaultSaveData('tester_status_labels');
  state = spinMissionRoulette(state, 'focus_challenge', 10).nextState;
  assert.equal(getMissionStatusLabel(state.activeMission!, false), 'Sorteada');

  const t0 = 1_700_000_000_000;
  state = startOrResumeMission(state, undefined, t0);
  assert.equal(getMissionStatusLabel(state.activeMission!, false), 'Em andamento');
  assert.equal(getMissionStatusLabel(state.activeMission!, true), 'Concluída');

  state = pauseActiveMission(state, t0 + 120_000);
  assert.equal(getMissionStatusLabel(state.activeMission!, false), 'Pausada');
});

test('Etapa D - Persistência após reload (página atualizada, Bingo elegível e Nova Cartela sem duplicidade)', () => {
  setupMemoryLocalStorage();
  let state = createDefaultSaveData('tester_reload_d');
  state = {
    ...state,
    onboarded: true,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              prompt: 'Ler 20 páginas seguidas',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'pages_20',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : c
      ),
    },
  };

  state = addBook(state, {
    title: 'O Hobbit',
    author: 'Tolkien',
    genre: 'Fantasia',
    totalPages: 300,
    status: 'reading',
    personalReward: 'Café especial',
  });
  const bookId = state.books[0].id;

  const t0 = 1_700_000_000_000;
  state = spinMissionRoulette(state, 'free_reading', 10, bookId).nextState;
  state = startOrResumeMission(state, bookId, t0);
  const comp = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 10 * 60 * 1000,
  });
  state = comp.nextState;

  const pageRes = applyPostMissionBookPage(state, {
    missionId: comp.receipt!.missionId,
    bookId,
    newPage: 32,
  });
  state = pageRes.nextState;
  assert.equal(state.bingo.cells[0].eligible, true);
  assert.equal(state.books[0].currentPage, 32);

  // Persiste e recarrega do localStorage simulando F5
  saveGameData(state);
  const reloaded = loadGameSave('tester_reload_d');
  assert.equal(reloaded.books[0].currentPage, 32);
  assert.equal(reloaded.books[0].maxPageReached, 32);
  assert.equal(reloaded.bingo.cells[0].eligible, true);
  assert.equal(reloaded.bingo.cells[0].marked, false);
  assert.ok(
    reloaded.usedBingoEventKeys.includes(
      `bingo_evt:pages_20:session:${comp.receipt!.missionId}`
    )
  );

  // Se o jogador descartar a cartela vazia mesmo com célula elegível (0/16 marcadas),
  // a chave usada permanece em usedBingoEventKeys impedindo duplicidade na nova rodada
  const round2 = startNewBingoRound(reloaded);
  assert.equal(round2.error, undefined);
  assert.ok(
    round2.nextState.usedBingoEventKeys.includes(
      `bingo_evt:pages_20:session:${comp.receipt!.missionId}`
    )
  );
  // Mesmo reenviando a mesma atualização de página, nada é reativado nem duplicado
  const dupPage = applyPostMissionBookPage(round2.nextState, {
    missionId: comp.receipt!.missionId,
    bookId,
    newPage: 50,
  });
  assert.equal(dupPage.updated, false);
});

test('Etapa D.1 - Missões Épicas: sortear/aceitar/vincular não dão passos e bloqueiam conclusão prematura', () => {
  let state = createDefaultSaveData('tester_d1_epic_lifecycle');
  state = addBook(state, {
    title: 'O Guia do Mochileiro',
    author: 'Douglas Adams',
    genre: 'Ficção Científica',
    totalPages: 250,
    status: 'reading',
    personalReward: 'Chá verde',
  });
  state = addBook(state, {
    title: 'A Revolução dos Bichos',
    author: 'George Orwell',
    genre: 'Fábula',
    totalPages: 150,
    status: 'want_to_read',
    personalReward: 'Café expresso',
  });

  const longBook = state.books.find((b) => b.totalPages === 250)!;
  const shortBook = state.books.find((b) => b.totalPages === 150)!;

  // 1) Modo A ('cronica_breve': livro < 200 págs + concluído):
  // Sortear, aceitar e vincular não concedem passos antecipados
  const drawA = drawEpicMission(state, 'next_book', undefined, 'cronica_breve');
  state = drawA.nextState;
  const epicAId = drawA.epic!.id;
  assert.equal(state.epicMissions[0].workflowState, 'offered');
  assert.equal(state.board.totalSteps, 0);

  // Não conclui no estado 'offered'
  assert.ok(completeEpicMission(state, epicAId, shortBook.id).error);

  state = acceptEpicMission(state, epicAId).nextState;
  assert.equal(state.epicMissions[0].workflowState, 'accepted');
  assert.equal(state.board.totalSteps, 0);

  // Vincular livro > 200 págs impede conclusão mesmo após marcar concluído
  state = linkBookToEpicMission(state, epicAId, longBook.id).nextState;
  assert.equal(state.epicMissions[0].workflowState, 'in_progress');
  assert.equal(state.board.totalSteps, 0);
  const evalWrongSize = evaluateEpicEligibility(state.epicMissions[0], state.books);
  assert.equal(evalWrongSize.objectiveMet, false);
  assert.ok(completeEpicMission(state, epicAId).error);

  // Trocar vínculo para o livro < 200 págs ainda não concluído -> segue 'in_progress' e bloqueado
  state = linkBookToEpicMission(state, epicAId, shortBook.id).nextState;
  assert.equal(state.epicMissions[0].workflowState, 'in_progress');
  assert.ok(completeEpicMission(state, epicAId).error);
  assert.equal(state.board.totalSteps, 0);

  // Ao concluir o livro curto na Biblioteca, carta objetiva pura se torna elegível e conclui automaticamente 1x (+6 livro + 2 épica = 8)
  const completedShort = completeBookWithDetails(state, shortBook.id);
  state = completedShort.nextState;
  assert.equal(completedShort.celebration?.epicStepsAwarded, 2);
  assert.equal(state.board.totalSteps, 8);
  assert.equal(
    state.epicMissions.find((e) => e.id === epicAId)?.workflowState,
    'completed'
  );

  // 2) Modo B subjetivo ('tres_tesouros'): exige aceite, progresso real na leitura, confirmação e justificativa >= 8 chars
  const drawB = drawEpicMission(state, 'current_book', longBook.id, 'tres_tesouros');
  state = drawB.nextState;
  const epicBId = drawB.epic!.id;
  state = acceptEpicMission(state, epicBId).nextState;

  // Sem avanço de página ou sessão concluída -> bloqueado mesmo tentando enviar validação
  const noProgressRes = completeEpicMission(state, epicBId, undefined, {
    confirmed: true,
    justification: 'Anotei três passagens importantes no meu caderno.',
  });
  assert.ok(noProgressRes.error);
  assert.equal(state.board.totalSteps, 8);

  // Avança páginas na leitura -> fica 'eligible' aguardando confirmação + justificativa
  state = updateBook(state, longBook.id, { currentPage: 40 });
  const epicB = state.epicMissions.find((e) => e.id === epicBId)!;
  assert.equal(epicB.workflowState, 'eligible');

  // Sem justificativa suficiente -> recusado
  assert.ok(
    completeEpicMission(state, epicBId, undefined, {
      confirmed: true,
      justification: 'curta',
    }).error
  );
  // Sem checkbox confirmada -> recusado
  assert.ok(
    completeEpicMission(state, epicBId, undefined, {
      confirmed: false,
      justification: 'Três trechos sobre a toalha e a resposta 42.',
    }).error
  );

  // Com confirmação + justificativa -> conclui (+2 casas, sem duplicar depois)
  const stepsBeforeB = state.board.totalSteps;
  const validB = completeEpicMission(state, epicBId, undefined, {
    confirmed: true,
    justification: 'Anotei citações sobre a resposta 42 e o restaurante.',
  });
  assert.equal(validB.error, undefined);
  state = validB.nextState;
  assert.equal(state.board.totalSteps, stepsBeforeB + 2);
  assert.equal(
    state.epicMissions.find((e) => e.id === epicBId)?.validationNote,
    'Anotei citações sobre a resposta 42 e o restaurante.'
  );

  // Duplicidade impossível para o mesmo livro
  const dupB = completeEpicMission(state, epicBId, longBook.id, {
    confirmed: true,
    justification: 'Tentativa repetida de conclusão.',
  });
  assert.ok(dupB.error);
  assert.equal(dupB.nextState.board.totalSteps, stepsBeforeB + 2);
});

test('Etapa D.1 - Modo Leitura: bloqueia ações quando running, desbloqueia em paused e re-bloqueia ao retomar', () => {
  let state = createDefaultSaveData('tester_reading_mode');
  state = addBook(state, {
    title: 'Memórias Póstumas',
    author: 'Machado de Assis',
    genre: 'Clássico',
    totalPages: 240,
    status: 'reading',
    personalReward: 'Doce de leite',
  });
  state = addStandaloneReward(state, 'Pausa para chocolate');
  const bookId = state.books[0].id;
  const rewardId = state.personalRewards.find((r) => r.unlocked)!.id;

  // Sorteia missão ('ready'): ainda NÃO bloqueia
  const spin = spinMissionRoulette(state, 'free_reading', 10, bookId);
  state = spin.nextState;
  assert.equal(state.activeMission?.status, 'ready');
  assert.equal(isReadingModeLocked(state), false);

  // Inicia sessão ('running'): ativa bloqueio do Modo Leitura
  const t0 = 1_700_000_000_000;
  state = startOrResumeMission(state, bookId, t0);
  assert.equal(state.activeMission?.status, 'running');
  assert.equal(isReadingModeLocked(state), true);

  // Enquanto running, ações paralelas são bloqueadas no motor
  const prevSteps = state.board.totalSteps;
  const prevBooksLen = state.books.length;

  // Roleta não sobrescreve missão running
  const respin = spinMissionRoulette(state, 'focus_challenge', 25);
  assert.equal(respin.mission.id, spin.mission.id);

  // Biblioteca bloqueada
  const addedWhileLocked = addBook(state, {
    title: 'Outro Livro',
    author: 'Autor',
    genre: 'Drama',
    totalPages: 180,
    status: 'reading',
    personalReward: '',
  });
  assert.equal(addedWhileLocked.books.length, prevBooksLen);
  assert.equal(
    updateBook(state, bookId, { currentPage: 50 }).books[0].currentPage,
    0
  );
  assert.equal(completeBookWithDetails(state, bookId).celebration, null);

  // Bingo bloqueado mesmo quando há célula elegível pronta para carimbar
  const eligibleTargetCell = state.bingo.cells[0];
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c, idx) =>
        idx === 0 ? { ...c, eligible: true, eligibleReason: 'Elegível para teste de lock' } : c
      ),
    },
  };
  assert.equal(markBingoCell(state, eligibleTargetCell.id).stepsEarned, 0);
  assert.ok(startNewBingoRound(state).error);

  // Épicas bloqueadas
  assert.ok(drawEpicMission(state, 'next_book').error);

  // Recompensa pessoal bloqueada
  assert.equal(
    toggleClaimPersonalReward(state, rewardId).personalRewards.find(
      (r) => r.id === rewardId
    )?.claimed,
    false
  );

  // Perfil bloqueado (exceto soundEnabled por acessibilidade)
  const nameBlocked = updatePlayerProfile(state, { name: 'Novo Nome' });
  assert.equal(nameBlocked.profile.name, state.profile.name);
  const soundAllowed = updatePlayerProfile(state, { soundEnabled: false });
  assert.equal(soundAllowed.profile.soundEnabled, false);

  // Pausar desbloqueia todas as ações
  state = pauseActiveMission(state, t0 + 120_000);
  assert.equal(state.activeMission?.status, 'paused');
  assert.equal(isReadingModeLocked(state), false);
  const stampedWhilePaused = markBingoCell(state, eligibleTargetCell.id);
  assert.equal(stampedWhilePaused.stepsEarned, 0);
  assert.equal(stampedWhilePaused.nextState.bingo.cells[0].marked, true);
  state = updateBook(state, bookId, { currentPage: 20 });
  assert.equal(state.books[0].currentPage, 20);

  // Retomar reativa o bloqueio
  state = startOrResumeMission(state, bookId, t0 + 180_000);
  assert.equal(state.activeMission?.status, 'running');
  assert.equal(isReadingModeLocked(state), true);
  assert.equal(state.board.totalSteps, prevSteps);
});

test('Etapa D.1 - Reload com timer running mantém bloqueio; reload com paused ou ready não bloqueia', () => {
  setupMemoryLocalStorage();

  // 1) Reload com 'running'
  let runningState = createDefaultSaveData('tester_reload_lock_run');
  runningState = { ...runningState, onboarded: true };
  runningState = spinMissionRoulette(runningState, 'free_reading', 25).nextState;
  runningState = startOrResumeMission(runningState, undefined, 1_700_000_000_000);
  saveGameData(runningState);

  const reloadedRunning = loadGameSave('tester_reload_lock_run');
  assert.equal(reloadedRunning.activeMission?.status, 'running');
  assert.equal(isReadingModeLocked(reloadedRunning), true);

  // 2) Reload com 'paused'
  let pausedState = pauseActiveMission(reloadedRunning, 1_700_000_060_000);
  saveGameData(pausedState);
  const reloadedPaused = loadGameSave('tester_reload_lock_run');
  assert.equal(reloadedPaused.activeMission?.status, 'paused');
  assert.equal(isReadingModeLocked(reloadedPaused), false);

  // 3) Reload com 'ready' (Sorteada)
  let readyState = createDefaultSaveData('tester_reload_lock_ready');
  readyState = { ...readyState, onboarded: true };
  readyState = spinMissionRoulette(readyState, 'literary_exploration', 10).nextState;
  saveGameData(readyState);
  const reloadedReady = loadGameSave('tester_reload_lock_ready');
  assert.equal(reloadedReady.activeMission?.status, 'ready');
  assert.equal(isReadingModeLocked(reloadedReady), false);
});

test('Etapa D.1 - Crônica da Jornada, Pontos de Interesse e Integridade das 160 Casas após migração v1/v2/v3 -> v6', () => {
  const storage = setupMemoryLocalStorage();

  // Verifica integridade do tabuleiro de 160 casas
  assert.equal(BOARD_TILES.length, EXPEDITION_BOARD_LENGTH);
  assert.equal(BOARD_TILES.length, 160);
  const tileNumbers = BOARD_TILES.map((t) => t.index);
  assert.deepEqual(
    tileNumbers,
    Array.from({ length: 160 }, (_, i) => i + 1)
  );

  // Verifica ordem cronológica da Crônica e zero duplicação em reload
  let state = createDefaultSaveData('tester_chronicle_poi');
  state = addBook(state, {
    title: 'A Hora da Estrela',
    author: 'Clarice Lispector',
    genre: 'Ficção',
    totalPages: 90,
    status: 'reading',
    personalReward: 'Sorvete de pistache',
  });
  const bookId = state.books[0].id;
  const drawEpic = drawEpicMission(state, 'current_book', bookId, 'rumo_epilogo');
  state = acceptEpicMission(drawEpic.nextState, drawEpic.epic!.id).nextState;

  // Torna 1 célula de sessão elegível (para o Mural) e outra elegível para carimbar
  const sessionCellIdx = state.bingo.cells.findIndex((c) => c.category === 'session');
  const markTargetIdx = state.bingo.cells.findIndex(
    (_c, idx) => idx !== sessionCellIdx
  );
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c, idx) =>
        idx === sessionCellIdx || idx === markTargetIdx
          ? { ...c, eligible: true, eligibleReason: 'Elegível no teste de crônica' }
          : c
      ),
    },
  };
  const cellToMark = state.bingo.cells[markTargetIdx];
  state = markBingoCell(state, cellToMark.id).nextState;

  // Verifica contagens reais dos Pontos de Interesse (Tenda Épica, Mural do Bingo, Galeria de Troféus)
  const activeEpicsCount = state.epicMissions.filter((e) => e.status === 'active').length;
  const markedBingoCount = state.bingo.cells.filter((c) => c.marked).length;
  const readyBingoCells = state.bingo.cells.filter((c) => !c.marked && c.eligible);
  assert.equal(activeEpicsCount, 1);
  assert.equal(markedBingoCount, 1);
  assert.ok(readyBingoCells.length >= (sessionCellIdx >= 0 ? 1 : 0));
  if (sessionCellIdx >= 0) {
    assert.ok(
      readyBingoCells.some((c) => c.id === state.bingo.cells[sessionCellIdx].id)
    );
  }
  assert.equal(TROPHY_CATALOG.length, 12);

  // Crônica em ordem cronológica (mais recente primeiro), sem duplicar ao salvar e recarregar
  const logCountBeforeReload = state.adventureLog.length;
  assert.ok(logCountBeforeReload >= 3);
  assert.equal(state.adventureLog[0].kind, 'bingo');
  assert.equal(state.adventureLog[1].kind, 'epic');
  for (let i = 1; i < state.adventureLog.length; i++) {
    assert.ok(
      new Date(state.adventureLog[i - 1].timestamp).getTime() >=
        new Date(state.adventureLog[i].timestamp).getTime()
    );
  }
  saveGameData(state);
  const reloaded = loadGameSave('tester_chronicle_poi');
  assert.equal(reloaded.adventureLog.length, logCountBeforeReload);

  // Compatibilidade v3 -> v4 preservando épicas antigas já concluídas, livros, posições e recompensas
  const legacyV3Save = {
    ...reloaded,
    version: 3,
    epicMissions: [
      {
        id: 'epic_legacy_done',
        mode: 'next_book',
        title: 'Fronteiras Distantes',
        description: 'Autor de outro país',
        challengeRule: 'Concluir livro estrangeiro',
        bookId: 'legacy_b1',
        status: 'completed',
        rewardSteps: 2,
        createdAt: '2026-02-01T10:00:00.000Z',
        completedAt: '2026-02-15T18:00:00.000Z',
      },
      {
        id: 'epic_legacy_active',
        mode: 'current_book',
        title: 'Atravessando o Meio-Campo',
        description: 'Avançar 50%',
        challengeRule: 'Avançar 50% ou +50 págs',
        bookId,
        status: 'active',
        rewardSteps: 2,
        createdAt: '2026-02-16T10:00:00.000Z',
      },
    ],
  };
  storage.set(
    'aventura_entre_paginas:save:legacy_v3_reader',
    JSON.stringify(legacyV3Save)
  );
  const migratedV4 = loadGameSave('legacy_v3_reader');
  assert.equal(migratedV4.version, CURRENT_SAVE_VERSION);
  assert.equal(migratedV4.board.totalSteps, state.board.totalSteps);
  assert.equal(migratedV4.books.length, state.books.length);
  assert.equal(
    migratedV4.epicMissions.find((e) => e.id === 'epic_legacy_done')?.status,
    'completed'
  );
  assert.equal(
    migratedV4.epicMissions.find((e) => e.id === 'epic_legacy_done')?.workflowState,
    'completed'
  );
  assert.equal(
    migratedV4.epicMissions.find((e) => e.id === 'epic_legacy_active')?.workflowState,
    'in_progress'
  );
});

test('Redesenho Mobile-First - discardReadyMission limpa missão sorteada sem penalidade e preserva missões em andamento/pausadas', () => {
  setupMemoryLocalStorage();
  let state = createDefaultSaveData('tester_mobile_discard');
  state = addBook(state, {
    title: 'A Biblioteca da Meia-Noite',
    author: 'Matt Haig',
    genre: 'Ficção',
    totalPages: 304,
    status: 'reading',
    personalReward: 'Bolo de cenoura',
  });
  const bookId = state.books[0].id;

  // 1. Sorteia missão (status 'ready'), salva e recarrega -> mantém exatamente a mesma missão sem re-sortear
  const spun = spinMissionRoulette(state, 'focus_challenge', 25, bookId);
  state = spun.nextState;
  const drawnId = state.activeMission?.id;
  assert.equal(state.activeMission?.status, 'ready');
  assert.equal(state.activeMission?.bookId, bookId);

  saveGameData(state);
  const reloadedReady = loadGameSave('tester_mobile_discard');
  assert.equal(reloadedReady.activeMission?.id, drawnId);
  assert.equal(reloadedReady.activeMission?.status, 'ready');
  assert.equal(reloadedReady.activeMission?.bookId, bookId);

  // 2. Descarta missão 'ready' -> limpa activeMission sem gastar cota diária nem gravar abandono no histórico
  const afterDiscard = discardReadyMission(reloadedReady);
  assert.equal(afterDiscard.activeMission, null);
  assert.equal(afterDiscard.dailyProgress.rewardedQuickMissionsCount, 0);
  assert.equal(afterDiscard.missionHistory.length, 0);
  assert.equal(afterDiscard.board.totalSteps, 0);

  // 3. Missão em andamento ('running') ou pausada ('paused') NÃO é removida por discardReadyMission
  const t0 = 1_700_000_000_000;
  let runningState = spinMissionRoulette(afterDiscard, 'free_reading', 10, bookId).nextState;
  runningState = startOrResumeMission(runningState, bookId, t0);
  assert.equal(runningState.activeMission?.status, 'running');
  assert.equal(discardReadyMission(runningState).activeMission?.id, runningState.activeMission?.id);

  const pausedState = pauseActiveMission(runningState, t0 + 60_000);
  assert.equal(pausedState.activeMission?.status, 'paused');
  assert.equal(discardReadyMission(pausedState).activeMission?.id, pausedState.activeMission?.id);
});

test('Mapa de Conquistas - 26 Casas de Desafio integradas ao Bingo 4x4 sem sistema paralelo e sem duplicação', () => {
  setupMemoryLocalStorage();
  // Confirma 26 casas de desafio (entre 24 e 28) sem sobrepor casas especiais, relíquias, portões, início ou Casa 160
  const challengeTiles = BOARD_TILES.filter((t) => t.kind === 'challenge');
  assert.equal(challengeTiles.length, 26);
  assert.ok(challengeTiles.length >= 24 && challengeTiles.length <= 28);
  assert.deepEqual(
    challengeTiles.map((t) => t.index),
    [...CHALLENGE_TILE_INDICES]
  );
  const forbiddenSet = new Set<number>([
    1,
    160,
    ...Object.keys(TERRITORY_MILESTONES).map(Number),
    ...Object.values(RELIC_TILE_MAP),
    ...SPECIAL_EVENT_TILE_INDICES,
  ]);
  for (const tile of challengeTiles) {
    assert.equal(tile.bonusSteps, 0);
    assert.equal(tile.relicUnlockId, undefined);
    assert.equal(forbiddenSet.has(tile.index), false);
  }

  // Avança da Casa 1 para a Casa 3 (Casa de Desafio) via missão rápida principal de 25 min (+2 casas)
  let state = createDefaultSaveData('tester_challenge_tiles');
  state = addBook(state, {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 656,
    status: 'reading',
    personalReward: 'Chocolate quente',
  });
  const bookId = state.books[0].id;
  const t0 = 1_710_000_000_000;

  state = spinMissionRoulette(state, 'focus_challenge', 25, bookId).nextState;
  state = startOrResumeMission(state, bookId, t0);
  const completed = completeActiveMissionWithReceipt(state, {
    nowMs: t0 + 25 * 60_000 + 1000,
  });
  state = completed.nextState;

  // Caiu na Casa 3 e descobriu um desafio do Bingo SEM conceder casas extras pela descoberta
  assert.equal(state.board.currentTile, 3);
  assert.equal(state.board.totalSteps, 2);
  assert.ok(state.pendingChallengeOffer);
  assert.equal(state.pendingChallengeOffer?.tileIndex, 3);
  assert.equal(state.challengeTileDiscoveries.length, 1);

  const discoveredCellId = state.pendingChallengeOffer!.bingoCellId;
  const stepsBeforeUiAction = state.board.totalSteps;

  // Guardar para depois ou ignorar/fechar são ações visuais e concedem 0 casas
  const savedLater = saveChallengeOfferForLater(state);
  assert.equal(savedLater.pendingChallengeOffer, null);
  assert.equal(savedLater.board.totalSteps, stepsBeforeUiAction);
  assert.equal(savedLater.challengeTileDiscoveries[0].status, 'saved');

  const ignored = ignoreChallengeOffer(state);
  assert.equal(ignored.pendingChallengeOffer, null);
  assert.equal(ignored.board.totalSteps, stepsBeforeUiAction);
  assert.equal(ignored.challengeTileDiscoveries[0].status, 'ignored');

  const dismissed = dismissPendingChallengeOffer(state);
  assert.equal(dismissed.pendingChallengeOffer, null);
  assert.equal(dismissed.board.totalSteps, stepsBeforeUiAction);

  // Carimba o desafio vinculado (garantindo elegibilidade) -> usa o mesmo sistema do Bingo, registra selo na Casa 3 e bloqueia duplicidade
  state = {
    ...savedLater,
    bingo: {
      ...savedLater.bingo,
      cells: savedLater.bingo.cells.map((c) =>
        c.id === discoveredCellId ? { ...c, eligible: true } : c
      ),
    },
  };
  const firstStamp = markBingoCell(state, discoveredCellId, bookId);
  assert.equal(firstStamp.stepsEarned, 0);
  assert.equal(
    firstStamp.nextState.bingo.cells.find((c) => c.id === discoveredCellId)?.marked,
    true
  );
  state = firstStamp.nextState;

  const stampRecord = state.journeyAchievements.find(
    (a) => a.kind === 'bingo_stamp' && a.tileIndex === 3
  );
  assert.ok(stampRecord);
  assert.equal(stampRecord?.lapNumber, 1);
  assert.equal(
    state.challengeTileDiscoveries.find((d) => d.tileIndex === 3)?.status,
    'stamped'
  );

  // Tentativa duplicada do mesmo carimbo concede 0 casas e não duplica achievement
  const stepsAfterFirstStamp = state.board.totalSteps;
  const achCountBeforeDup = state.journeyAchievements.length;
  const dupStamp = markBingoCell(state, discoveredCellId, bookId);
  assert.equal(dupStamp.stepsEarned, 0);
  assert.equal(dupStamp.nextState.board.totalSteps, stepsAfterFirstStamp);
  assert.equal(dupStamp.nextState.journeyAchievements.length, achCountBeforeDup);

  // Nova rodada do Bingo preserva os carimbos históricos no Mapa de Conquistas
  const readyForNewRound: typeof state = {
    ...state,
    bingo: {
      ...state.bingo,
      fullCardRewardClaimed: true,
      cells: state.bingo.cells.map((c) => ({ ...c, marked: true })),
    },
  };
  const newRound = startNewBingoRound(readyForNewRound);
  assert.equal(newRound.error, undefined);
  assert.ok(
    newRound.nextState.journeyAchievements.some(
      (a) => a.kind === 'bingo_stamp' && a.tileIndex === 3
    )
  );
});

test('Mapa de Conquistas - Relíquias, Recompensas Pessoais, Multi-voltas e Migração segura v4 -> v6', () => {
  const storage = setupMemoryLocalStorage();
  let state = createDefaultSaveData('tester_map_v6');
  state = addBook(state, {
    title: 'Duna',
    author: 'Frank Herbert',
    genre: 'Ficção Científica',
    totalPages: 680,
    status: 'reading',
    personalReward: 'Jantar especial',
  });
  const bookId = state.books[0].id;

  // Avança passando pela Casa 30 (Relíquia Marcador Dourado) -> registra relíquia na Casa 30
  state = {
    ...state,
    board: {
      ...state.board,
      currentTile: 27,
      previousTile: 27,
      totalSteps: 26,
      expeditionSteps: 26,
    },
  };
  state = grantBoardReward(state, {
    operationId: 'test_reach_31',
    source: 'mission',
    sourceId: 'mission_reach_31',
    steps: 4,
    title: 'Passagem pela Clareira do Sol',
  }).nextState;
  assert.equal(state.board.currentTile, 31);
  assert.ok(
    state.unlockedTrophies.some((t) => t.trophyId === 'relic_golden_bookmark')
  );
  const relicRecord = state.journeyAchievements.find(
    (a) => a.kind === 'relic' && a.sourceId === 'relic_golden_bookmark'
  );
  assert.ok(relicRecord);
  assert.equal(relicRecord?.tileIndex, 30);
  assert.equal(relicRecord?.routeVersion, 'expedition_160');

  // Concluir livro desbloqueia recompensa pessoal na casa atual e marcar resgate não concede passos extras
  const bookRes = completeBookWithDetails(state, bookId);
  assert.ok(bookRes.celebration);
  state = bookRes.nextState;
  const rewardRecord = state.journeyAchievements.find(
    (a) => a.kind === 'personal_reward'
  );
  assert.ok(rewardRecord);
  assert.equal(rewardRecord?.tileIndex, state.board.currentTile);

  const stepsBeforeClaim = state.board.totalSteps;
  const rewardId = state.personalRewards[0].id;
  state = toggleClaimPersonalReward(state, rewardId);
  assert.equal(state.board.totalSteps, stepsBeforeClaim);
  assert.equal(state.personalRewards[0].claimed, true);

  // Completar uma expedição inteira (Casa 160) registra marco de volta na Casa 160
  state = {
    ...state,
    board: {
      ...state.board,
      currentTile: 155,
      previousTile: 155,
      totalSteps: 154,
      expeditionSteps: 154,
    },
  };
  state = grantBoardReward(state, {
    operationId: 'test_finish_lap_1',
    source: 'mission',
    sourceId: 'mission_finish_lap_1',
    steps: 8,
    title: 'Grande Chegada',
  }).nextState;
  assert.ok(state.board.lapsCompleted >= 1);
  assert.ok(
    state.journeyAchievements.some(
      (a) => a.kind === 'lap_milestone' && a.tileIndex === 160 && a.lapNumber === 1
    )
  );

  // Migração v4 -> v6: cria backup pré-v6, ancora relíquia na posição canônica 30 (preservando legacyTileIndex 10) e NÃO inventa casa para troféus antigos
  const legacyV4Save = {
    ...createDefaultSaveData('legacy_v4_player'),
    version: 4,
    unlockedTrophies: [
      { trophyId: 'first_steps', unlockedAt: '2026-01-10T12:00:00.000Z' },
      { trophyId: 'relic_golden_bookmark', unlockedAt: '2026-01-12T12:00:00.000Z' },
    ],
    personalRewards: [
      {
        id: 'rew_legacy_1',
        title: 'Café artesanal',
        bookTitle: 'Dom Casmurro',
        unlocked: true,
        claimed: false,
        unlockedAt: '2026-01-15T12:00:00.000Z',
      },
    ],
  };
  delete (legacyV4Save as Record<string, unknown>).journeyAchievements;
  delete (legacyV4Save as Record<string, unknown>).challengeTileDiscoveries;
  delete (legacyV4Save as Record<string, unknown>).pendingChallengeOffer;

  storage.set(
    'aventura_entre_paginas:save:legacy_v4_player',
    JSON.stringify(legacyV4Save)
  );
  const migratedV6 = loadGameSave('legacy_v4_player');
  assert.equal(migratedV6.version, CURRENT_SAVE_VERSION);
  assert.equal(migratedV6.version, 6);
  assert.ok(
    storage.has('aventura_entre_paginas:backup_pre_v6:legacy_v4_player')
  );

  // Relíquia legada vai para sua casa canônica na Grande Expedição (Casa 30) preservando proveniência clássica
  const migratedRelic = migratedV6.journeyAchievements.find(
    (a) => a.sourceId === 'relic_golden_bookmark'
  );
  assert.equal(migratedRelic?.tileIndex, 30);
  assert.equal(migratedRelic?.legacyTileIndex, 10);
  assert.equal(migratedRelic?.routeVersion, 'classic_40');
  assert.equal(migratedRelic?.lapNumber, null);

  // Troféu comum e recompensa pessoal legados NÃO recebem casa falsa (tileIndex: null)
  const migratedLegacyTrophy = migratedV6.journeyAchievements.find(
    (a) => a.sourceId === 'first_steps'
  );
  assert.equal(migratedLegacyTrophy?.tileIndex, null);
  const migratedLegacyReward = migratedV6.journeyAchievements.find(
    (a) => a.sourceId === 'rew_legacy_1'
  );
  assert.equal(migratedLegacyReward?.tileIndex, null);
});

test('Redesign dos Personagens - preserva IDs (owl, fox, cat, frog), persistência e troca segura sem afetar progresso', () => {
  setupMemoryLocalStorage();
  assert.deepEqual(
    PAWNS.map((p) => p.id),
    ['owl', 'fox', 'cat', 'frog']
  );

  let state = createDefaultSaveData('tester_mascots');
  state = completeOnboarding(state, {
    name: 'Beatriz',
    readerTitle: 'Cartógrafa de Capítulos',
    pawnId: 'fox',
  });
  assert.equal(state.profile.pawnId, 'fox');

  state = grantBoardReward(state, {
    operationId: 'mascot_steps_1',
    source: 'mission',
    sourceId: 'mission_mascot_1',
    steps: 4,
    title: 'Sessão de teste',
  }).nextState;
  const stepsBeforeSwitch = state.board.totalSteps;
  const tileBeforeSwitch = state.board.currentTile;
  const ledgerBeforeSwitch = state.rewardLedger.length;

  // Troca de personagem no perfil preserva exatamente progresso, casa atual e rewardLedger
  for (const nextPawn of ['cat', 'frog', 'owl'] as const) {
    state = updatePlayerProfile(state, { pawnId: nextPawn });
    saveGameData(state);
    const reloaded = loadGameSave('tester_mascots');
    assert.equal(reloaded.profile.pawnId, nextPawn);
    assert.equal(reloaded.board.totalSteps, stepsBeforeSwitch);
    assert.equal(reloaded.board.currentTile, tileBeforeSwitch);
    assert.equal(reloaded.rewardLedger.length, ledgerBeforeSwitch);
  }
});

test('Grande Expedição (160 casas) - 4 territórios, 16 segmentos, fronteiras exatas, celebrações e relíquias sem duplicidade', () => {
  // 1. Invariantes estruturais da jornada
  assert.equal(BOARD_TERRITORIES.length, 4);
  assert.equal(BOARD_SEGMENTS.length, 16);
  assert.equal(BOARD_TILES.length, 160);
  assert.equal(GAME_CONFIG.boardLength, 160);

  for (let t = 0; t < 4; t++) {
    const territory = BOARD_TERRITORIES[t];
    assert.equal(territory.id, t + 1);
    assert.equal(territory.rangeStart, t * 40 + 1);
    assert.equal(territory.rangeEnd, (t + 1) * 40);
  }
  for (let s = 0; s < 16; s++) {
    const seg = BOARD_SEGMENTS[s];
    assert.equal(seg.segmentNumber, s + 1);
    assert.equal(seg.startTile, s * 10 + 1);
    assert.equal(seg.endTile, (s + 1) * 10);
  }

  // Confirma que nenhum bônus especial cai sobre outra casa especial, portão ou desafio (evita cascatas infinitas)
  const specialSpecs = Object.entries(SPECIAL_EVENT_TILE_SPECS).map(([idx, spec]) => ({
    index: Number(idx),
    ...spec,
  }));
  const totalSpecialBonus = specialSpecs.reduce((sum, s) => sum + s.bonusSteps, 0);
  assert.equal(specialSpecs.length, 12);
  assert.equal(totalSpecialBonus, 14);
  for (const spec of specialSpecs) {
    const landingTile = BOARD_TILES[spec.index + spec.bonusSteps - 1];
    assert.equal(
      landingTile.kind,
      'normal',
      `Bônus da casa ${spec.index} (+${spec.bonusSteps}) deve pousar em casa normal, mas caiu em ${landingTile.index} (${landingTile.kind})`
    );
  }

  // 2. Testa todas as fronteiras críticas: 1, 39->40->41, 79->80->81, 119->120->121, 159->160->1
  let state = createDefaultSaveData('tester_boundaries');
  assert.equal(state.board.currentTile, 1);
  assert.equal(state.board.expeditionSteps, 0);
  assert.equal(state.board.routeVersion, 'expedition_160');
  assert.equal(state.board.boardLength, 160);

  const boundaries: Array<{ from: number; gate: number; territoryId: number }> = [
    { from: 39, gate: 40, territoryId: 1 },
    { from: 79, gate: 80, territoryId: 2 },
    { from: 119, gate: 120, territoryId: 3 },
  ];

  for (const { from, gate, territoryId } of boundaries) {
    state = {
      ...state,
      board: {
        ...state.board,
        currentTile: from,
        previousTile: from,
        totalSteps: from - 1,
        expeditionSteps: from - 1,
        pendingEvents: [],
      },
    };
    const toGate = grantBoardReward(state, {
      operationId: `boundary_to_${gate}`,
      source: 'mission',
      sourceId: `m_gate_${gate}`,
      title: `Chegada ao marco ${gate}`,
      steps: 1,
    }).nextState;
    assert.equal(toGate.board.currentTile, gate);
    assert.equal(toGate.board.lapsCompleted, 0, `Casa ${gate} não conclui volta de 160 casas`);
    assert.ok(toGate.board.completedTerritoriesThisLap?.includes(territoryId));
    const gateEvt = toGate.board.pendingEvents.find((e) => e.tileIndex === gate);
    assert.ok(gateEvt, `Evento celebratório de território deve existir na casa ${gate}`);
    assert.equal(gateEvt?.eventCategory, 'territory_complete');
    assert.equal(gateEvt?.bonusSteps, 0);

    // Avança de gate -> gate + 1 (ex.: 40 -> 41, 80 -> 81, 120 -> 121)
    const pastGate = grantBoardReward(toGate, {
      operationId: `boundary_past_${gate}`,
      source: 'mission',
      sourceId: `m_past_${gate}`,
      title: `Entrada no próximo território (${gate + 1})`,
      steps: 1,
    }).nextState;
    assert.equal(pastGate.board.currentTile, gate + 1);
    assert.equal(pastGate.board.expeditionSteps, gate);
    state = pastGate;
  }

  // 3. Testa salto multi-casas atravessando Portão 40 direto para Casa de Desafio 43 (37 + 6 -> 43 via sessão real)
  let jumpGateState = createDefaultSaveData('tester_jump_gate_40');
  jumpGateState = {
    ...jumpGateState,
    board: {
      ...jumpGateState.board,
      currentTile: 37,
      previousTile: 37,
      totalSteps: 36,
      expeditionSteps: 36,
      claimedTileEventsThisLap: [1],
      pendingEvents: [],
    },
  };
  const jumpStartMs = 1_760_000_000_000;
  const startedJump = startFreeReadingSession(jumpGateState, {
    nowMs: jumpStartMs,
  });
  assert.ok(startedJump.mission);
  const jumpedGate = completeActiveMissionWithReceipt(startedJump.nextState, {
    nowMs: jumpStartMs + 85 * 60 * 1000, // marco de 85 min = +6 casas (37 -> 43)
  }).nextState;
  assert.equal(jumpedGate.board.currentTile, 43);
  assert.ok(jumpedGate.board.completedTerritoriesThisLap?.includes(1));
  assert.ok(
    jumpedGate.board.pendingEvents.some(
      (e) => e.tileIndex === 40 && e.eventCategory === 'territory_complete'
    )
  );
  assert.equal(jumpedGate.pendingChallengeOffer?.tileIndex, 43);

  // 4. Todas as 3 relíquias (30, 90, 150) desbloqueiam na passagem ou pouso e nunca duplicam na Volta 2
  let relicWalk = createDefaultSaveData('tester_all_relics');
  for (const [relicId, relicTile] of Object.entries(RELIC_TILE_MAP)) {
    relicWalk = {
      ...relicWalk,
      board: {
        ...relicWalk.board,
        currentTile: relicTile - 2,
        previousTile: relicTile - 2,
        totalSteps: relicTile - 3,
        expeditionSteps: relicTile - 3,
        pendingEvents: [],
      },
    };
    relicWalk = grantBoardReward(relicWalk, {
      operationId: `unlock_${relicId}`,
      source: 'mission',
      sourceId: `m_${relicId}`,
      title: `Atravessando relíquia ${relicTile}`,
      steps: 3, // pula de tile-2 para tile+1
    }).nextState;
    assert.ok(
      relicWalk.unlockedTrophies.some((t) => t.trophyId === relicId),
      `Relíquia ${relicId} deve desbloquear ao atravessar casa ${relicTile}`
    );
    assert.equal(
      relicWalk.journeyAchievements.filter((a) => a.kind === 'relic' && a.sourceId === relicId)
        .length,
      1
    );
  }

  // Segunda passagem pela casa 30 na Volta 2 NÃO duplica a relíquia
  relicWalk = {
    ...relicWalk,
    board: {
      ...relicWalk.board,
      currentTile: 28,
      previousTile: 28,
      lapsCompleted: 1,
      claimedTileEventsThisLap: [1],
      pendingEvents: [],
    },
  };
  relicWalk = grantBoardReward(relicWalk, {
    operationId: 'lap2_pass_30',
    source: 'mission',
    sourceId: 'm_lap2_30',
    title: 'Passagem na volta 2',
    steps: 4,
  }).nextState;
  assert.equal(
    relicWalk.unlockedTrophies.filter((t) => t.trophyId === 'relic_golden_bookmark').length,
    1
  );
  assert.equal(
    relicWalk.journeyAchievements.filter(
      (a) => a.kind === 'relic' && a.sourceId === 'relic_golden_bookmark'
    ).length,
    1
  );
});

test('Grande Expedição (160 casas) - Migração v5 (40 casas) -> v6 (160 casas) preserva dados, não gera passos artificiais e é 100% idempotente', () => {
  const scenarios = [
    {
      name: 'Iniciante (Casa 1, Volta 0)',
      currentTile: 1,
      totalSteps: 0,
      lapsCompleted: 0,
      relicIds: [] as string[],
      offerTile: null as number | null,
    },
    {
      name: 'Em andamento no meio do percurso (Casa 18, Volta 0, oferta legada na casa 7)',
      currentTile: 18,
      totalSteps: 17,
      lapsCompleted: 0,
      relicIds: ['relic_golden_bookmark'],
      offerTile: 7, // Casa 7 era desafio na v5, mas é normal na v6 -> oferta deve ser limpa
    },
    {
      name: 'Na antiga Casa 40 (Casa 40, Volta 1)',
      currentTile: 40,
      totalSteps: 39,
      lapsCompleted: 1,
      relicIds: ['relic_golden_bookmark', 'relic_brass_spyglass', 'relic_dome_key'],
      offerTile: 14, // Casa 14 continua sendo desafio na v6 -> oferta preservada
    },
    {
      name: 'Veterano multi-voltas (Casa 25, Volta 2, 104 passos)',
      currentTile: 25,
      totalSteps: 104,
      lapsCompleted: 2,
      relicIds: ['relic_golden_bookmark', 'relic_brass_spyglass'],
      offerTile: null,
    },
  ];

  for (const sc of scenarios) {
    const base = createDefaultSaveData(`player_${sc.currentTile}_${sc.lapsCompleted}`);
    const v5Save: Record<string, unknown> = {
      ...base,
      version: 5,
      onboarded: sc.totalSteps > 0,
      books: [
        {
          id: 'book_keep_1',
          title: 'Grande Sertão: Veredas',
          author: 'Guimarães Rosa',
          genre: 'Clássico',
          totalPages: 500,
          currentPage: 220,
          maxPageReached: 220,
          status: 'reading',
          format: 'book',
          personalReward: 'Café especial',
          completionRewardClaimed: false,
          epicRewardClaimed: false,
          createdAt: '2026-02-01T10:00:00.000Z',
        },
      ],
      board: {
        currentTile: sc.currentTile,
        previousTile: Math.max(1, sc.currentTile - 1),
        totalSteps: sc.totalSteps,
        lapsCompleted: sc.lapsCompleted,
        claimedTileEventsThisLap: [1, 5],
        pendingEvents: [],
      },
      unlockedTrophies: sc.relicIds.map((id) => ({
        trophyId: id,
        unlockedAt: '2026-02-10T12:00:00.000Z',
      })),
      journeyAchievements: [
        ...sc.relicIds.map((id) => ({
          id: `ach_relic_${id}`,
          playerId: base.profile.id,
          kind: 'relic',
          sourceId: id,
          title: id,
          description: 'Relíquia v5',
          tileIndex: id === 'relic_golden_bookmark' ? 10 : id === 'relic_brass_spyglass' ? 25 : 35,
          lapNumber: 1,
          unlockedAt: '2026-02-10T12:00:00.000Z',
        })),
        {
          id: 'ach_v5_stamp',
          playerId: base.profile.id,
          kind: 'bingo_stamp',
          sourceId: 'cell_1',
          title: 'Carimbo Clássico',
          description: 'Carimbo conquistado no percurso 40 casas',
          tileIndex: 7,
          lapNumber: 1,
          unlockedAt: '2026-02-11T12:00:00.000Z',
        },
      ],
      pendingChallengeOffer: sc.offerTile
        ? {
            discoveryId: 'disc_legacy',
            tileIndex: sc.offerTile,
            lapNumber: sc.lapsCompleted + 1,
            bingoBoardId: base.bingo.id,
            bingoRoundNumber: base.bingo.roundNumber,
            bingoCellId: base.bingo.cells[0].id,
          }
        : null,
      rewardLedger: [
        {
          operationId: 'op_legacy_1',
          source: 'mission',
          sourceId: 'm_1',
          title: 'Sessão legada',
          stepsAwarded: 2,
          createdAt: '2026-02-10T10:00:00.000Z',
        },
      ],
      processedOperationIds: ['op_legacy_1'],
    };

    const migratedOnce = migrateSaveData(
      v5Save as Partial<typeof base>,
      base.profile.id
    );
    const migratedTwice = migrateSaveData(migratedOnce, base.profile.id);

    // 1. Versão e metadados v6 corretos sem criar passos artificiais
    assert.equal(migratedOnce.version, 6, sc.name);
    assert.equal(migratedOnce.board.currentTile, sc.currentTile, sc.name);
    assert.equal(migratedOnce.board.totalSteps, sc.totalSteps, sc.name);
    assert.equal(migratedOnce.board.lapsCompleted, sc.lapsCompleted, sc.name);
    assert.equal(migratedOnce.board.expeditionSteps, sc.currentTile - 1, sc.name);
    assert.equal(migratedOnce.board.routeVersion, 'expedition_160', sc.name);
    assert.equal(migratedOnce.board.boardLength, 160, sc.name);

    // 2. Preservação total de livros, ledger e operações
    assert.equal(migratedOnce.books.length, 1, sc.name);
    assert.equal(migratedOnce.books[0].title, 'Grande Sertão: Veredas', sc.name);
    assert.equal(migratedOnce.rewardLedger.length, 1, sc.name);
    assert.deepEqual(migratedOnce.processedOperationIds, ['op_legacy_1'], sc.name);

    // 3. Território 1 já marcado como concluído apenas se o jogador estava na casa 40
    if (sc.currentTile >= 40) {
      assert.deepEqual(migratedOnce.board.completedTerritoriesThisLap, [1], sc.name);
    } else {
      assert.deepEqual(migratedOnce.board.completedTerritoriesThisLap, [], sc.name);
    }

    // 4. Nenhum evento especial <= currentTile dispara retroativamente
    for (const specIndex of SPECIAL_EVENT_TILE_INDICES) {
      if (specIndex <= sc.currentTile) {
        assert.ok(
          migratedOnce.board.claimedTileEventsThisLap.includes(specIndex),
          `Evento ${specIndex} <= ${sc.currentTile} deve estar marcado como já reivindicado (${sc.name})`
        );
      }
    }

    // 5. Oferta de desafio legada só sobrevive se a casa continuar sendo Casa de Desafio na v6
    if (sc.offerTile === 7) {
      assert.equal(migratedOnce.pendingChallengeOffer, null, sc.name);
    } else if (sc.offerTile === 14) {
      assert.equal(migratedOnce.pendingChallengeOffer?.tileIndex, 14, sc.name);
    }

    // 6. Proveniência clássica preservada nos achievements legados
    const stampAch = migratedOnce.journeyAchievements.find((a) => a.id === 'ach_v5_stamp');
    assert.equal(stampAch?.routeVersion, 'classic_40', sc.name);
    assert.equal(stampAch?.legacyTileIndex, 7, sc.name);

    // 7. Relíquias legadas ancoradas às casas canônicas 30/90/150 sem duplicação
    for (const relicId of sc.relicIds) {
      const rAch = migratedOnce.journeyAchievements.find(
        (a) => a.kind === 'relic' && a.sourceId === relicId
      );
      assert.equal(rAch?.tileIndex, RELIC_TILE_MAP[relicId], sc.name);
      assert.equal(rAch?.routeVersion, 'classic_40', sc.name);
    }

    // 8. Idempotência absoluta (migrar duas vezes produz resultado idêntico)
    assert.deepEqual(migratedTwice, migratedOnce, `Idempotência falhou em: ${sc.name}`);
  }
});

test('Grande Expedição (160 casas) - Economia de recompensas e categorias da Roleta balanceadas', () => {
  assert.deepEqual(GAME_CONFIG.quickMissionRewards, { 10: 1, 25: 2, 40: 3 });
  assert.equal(GAME_CONFIG.bookRewards.completionSteps, 6);
  assert.equal(GAME_CONFIG.bookRewards.epicBonusSteps, 2);
  assert.equal(GAME_CONFIG.bingoRewards.cellSteps, 0);
  assert.equal(GAME_CONFIG.bingoRewards.lineSteps, 0);
  assert.equal(GAME_CONFIG.bingoRewards.fullCardSteps, 0);

  // Cada fatia da Roleta está vinculada diretamente à sua duração e recompensa
  const freeSlice = GAME_CONFIG.rouletteCategories.find((c) => c.id === 'free_reading')!;
  const focusSlice = GAME_CONFIG.rouletteCategories.find((c) => c.id === 'focus_challenge')!;
  const exploreSlice = GAME_CONFIG.rouletteCategories.find((c) => c.id === 'literary_exploration')!;

  assert.equal(freeSlice.shortLabel, 'Leitura Rápida');
  assert.equal(freeSlice.durationMinutes, 10);
  assert.equal(freeSlice.rewardSteps, 1);

  assert.equal(focusSlice.shortLabel, 'Foco');
  assert.equal(focusSlice.durationMinutes, 25);
  assert.equal(focusSlice.rewardSteps, 2);

  assert.equal(exploreSlice.shortLabel, 'Exploração');
  assert.equal(exploreSlice.durationMinutes, 40);
  assert.equal(exploreSlice.rewardSteps, 3);

  const base = createDefaultSaveData('tester_roulette_slice_binding');
  const spunFree = spinMissionRoulette(base, 'free_reading');
  assert.equal(spunFree.mission.durationMinutes, 10);
  assert.equal(spunFree.mission.rewardSteps, 1);

  const spunFocus = spinMissionRoulette(base, 'focus_challenge');
  assert.equal(spunFocus.mission.durationMinutes, 25);
  assert.equal(spunFocus.mission.rewardSteps, 2);

  const spunExplore = spinMissionRoulette(base, 'literary_exploration');
  assert.equal(spunExplore.mission.durationMinutes, 40);
  assert.equal(spunExplore.mission.rewardSteps, 3);
});

test('Leitura Livre - Marcos progressivos exatos, teto de 8 casas e cálculo NÃO cumulativo', () => {
  assert.equal(FREE_READING_MILESTONES.length, 8);
  assert.equal(MAX_FREE_READING_REWARD_STEPS, 8);

  const cases: Array<{ elapsedMs: number; expectedSteps: number; expectedMilestone: number }> = [
    { elapsedMs: 0, expectedSteps: 0, expectedMilestone: 0 },
    { elapsedMs: 9 * 60_000 + 59_999, expectedSteps: 0, expectedMilestone: 0 },
    { elapsedMs: 10 * 60_000, expectedSteps: 1, expectedMilestone: 10 },
    { elapsedMs: 24 * 60_000 + 59_000, expectedSteps: 1, expectedMilestone: 10 },
    { elapsedMs: 25 * 60_000, expectedSteps: 2, expectedMilestone: 25 },
    { elapsedMs: 40 * 60_000, expectedSteps: 3, expectedMilestone: 40 },
    { elapsedMs: 55 * 60_000, expectedSteps: 4, expectedMilestone: 55 },
    { elapsedMs: 70 * 60_000, expectedSteps: 5, expectedMilestone: 70 },
    { elapsedMs: 85 * 60_000, expectedSteps: 6, expectedMilestone: 85 },
    { elapsedMs: 100 * 60_000, expectedSteps: 7, expectedMilestone: 100 },
    { elapsedMs: 115 * 60_000, expectedSteps: 8, expectedMilestone: 115 },
    { elapsedMs: 180 * 60_000, expectedSteps: 8, expectedMilestone: 115 },
  ];

  for (const c of cases) {
    const prog = evaluateFreeReadingProgress(c.elapsedMs, false);
    assert.equal(
      prog.rewardSteps,
      c.expectedSteps,
      `elapsedMs=${c.elapsedMs} deve render +${c.expectedSteps} casas`
    );
    assert.equal(prog.achievedMilestoneMinutes, c.expectedMilestone);
  }

  // Prova prática no motor: sessão de 70 min credita EXATAMENTE +5 casas (não 1+2+3+4+5=15) e 1 único registro no ledger
  const t0 = 1_760_100_000_000;
  const base = createDefaultSaveData('tester_free_70m');
  const started = startFreeReadingSession(base, { nowMs: t0 });
  assert.ok(started.mission);
  assert.equal(isFreeReadingMission(started.mission), true);
  assert.equal(getMissionTargetMs(started.mission, false), 0);
  assert.equal(getMissionRemainingMs(started.mission, false, t0 + 70 * 60_000), 0);

  const completed = completeActiveMissionWithReceipt(started.nextState, {
    nowMs: t0 + 70 * 60_000,
  });
  assert.ok(completed.receipt);
  assert.equal(completed.receipt.missionMode, 'free_reading');
  assert.equal(completed.receipt.stepsEarned, 5);
  assert.equal(completed.receipt.achievedMilestoneMinutes, 70);
  assert.deepEqual(completed.receipt.milestonesReached, [10, 25, 40, 55, 70]);
  assert.equal(completed.nextState.board.totalSteps, 6); // 5 da Leitura Livre + 1 bônus da Casa 6
  const missionLedger70 = completed.nextState.rewardLedger.filter((r) => r.source === 'mission');
  assert.equal(missionLedger70.length, 1);
  assert.equal(missionLedger70[0].stepsAwarded, 5);
  assert.equal(completed.nextState.dailyProgress.rewardedQuickMissionsCount, 1);

  // Acima de 115 min (ex: 180 min) continua registrando tempo, mas teto permanece +8 casas
  const startedLong = startFreeReadingSession(completed.nextState, {
    nowMs: t0 + 200 * 60_000,
  });
  assert.ok(startedLong.mission);
  const completedLong = completeActiveMissionWithReceipt(startedLong.nextState, {
    nowMs: t0 + 380 * 60_000, // 180 min efetivos
  });
  assert.ok(completedLong.receipt);
  assert.equal(completedLong.receipt.stepsEarned, 8);
  assert.equal(completedLong.receipt.achievedMilestoneMinutes, 115);
  assert.equal(completedLong.nextState.missionHistory[0].durationMinutes, 180);
  assert.equal(completedLong.nextState.board.totalSteps, 14); // 6 + 8 (Casa 15 sem bônus)
});

test('Leitura Livre - Pausas descontadas, < 10 min sem gastar cota, cota diária compartilhada com Roleta e idempotência', () => {
  const t0 = 1_760_200_000_000;
  let state = createDefaultSaveData('tester_free_pauses_quota');

  // 1. Múltiplas pausas: lê 12m, pausa 45m, lê 15m, pausa 20m, lê 13m = 40 min efetivos (+3 casas)
  const s1 = startFreeReadingSession(state, { nowMs: t0 });
  assert.ok(s1.mission);
  let cur = pauseActiveMission(s1.nextState, t0 + 12 * 60_000);
  assert.equal(cur.activeMission?.status, 'paused');
  assert.equal(cur.activeMission?.accumulatedElapsedMs, 12 * 60_000);
  assert.equal(cur.activeMission?.sessionIntegrity?.pauseCount, 1);

  cur = startOrResumeMission(cur, undefined, t0 + 57 * 60_000); // 45m pausado
  cur = pauseActiveMission(cur, t0 + 72 * 60_000); // +15m = 27m
  assert.equal(cur.activeMission?.accumulatedElapsedMs, 27 * 60_000);
  assert.equal(cur.activeMission?.achievedMilestoneMinutes, 25);
  assert.equal(cur.activeMission?.rewardSteps, 2);

  cur = startOrResumeMission(cur, undefined, t0 + 92 * 60_000); // 20m pausado
  const done1 = completeActiveMissionWithReceipt(cur, {
    nowMs: t0 + 105 * 60_000, // +13m = 40m efetivos (não 105m!)
  });
  assert.equal(done1.receipt?.stepsEarned, 3);
  assert.equal(done1.receipt?.achievedMilestoneMinutes, 40);
  assert.equal(done1.nextState.missionHistory[0].durationMinutes, 40);
  assert.equal(done1.nextState.missionHistory[0].sessionIntegrity?.pauseCount, 2);
  assert.equal(done1.nextState.missionHistory[0].sessionIntegrity?.segments.length, 3);
  assert.equal(done1.nextState.dailyProgress.rewardedQuickMissionsCount, 1);
  state = done1.nextState;

  // 2. Sessão < 10 min (8m30s): descartada sem registrar no histórico, +0 casas e NÃO consome cota diária
  const sShort = startFreeReadingSession(state, { nowMs: t0 + 120 * 60_000 });
  assert.ok(sShort.mission);
  const doneShort = completeActiveMissionWithReceipt(sShort.nextState, {
    nowMs: t0 + 128 * 60_000 + 30_000,
    earlyExitWithoutReward: true,
  });
  assert.equal(doneShort.receipt, null);
  assert.equal(doneShort.nextState.activeMission, null);
  assert.equal(doneShort.nextState.dailyProgress.rewardedQuickMissionsCount, 1); // preservada!
  assert.equal(doneShort.nextState.missionHistory.length, 1); // NÃO gravada no histórico!
  state = doneShort.nextState;

  // 3. Cota diária compartilhada: 2ª sessão recompensada via Roleta preenche o limite (2/2)
  const spun = spinMissionRoulette(state);
  const runningRoulette = startOrResumeMission(
    spun.nextState,
    undefined,
    t0 + 150 * 60_000
  );
  const targetRouletteMs = getMissionTargetMs(runningRoulette.activeMission!, false);
  const doneRoulette = completeActiveMissionWithReceipt(runningRoulette, {
    nowMs: t0 + 150 * 60_000 + targetRouletteMs,
  });
  assert.equal(doneRoulette.nextState.dailyProgress.rewardedQuickMissionsCount, 2);
  const stepsBeforeOverQuota = doneRoulette.nextState.board.totalSteps;

  // 4. 3ª sessão no mesmo dia (Leitura Livre de 55 min): cota atingida -> +0 casas, tempo registrado
  const sOver = startFreeReadingSession(doneRoulette.nextState, {
    nowMs: t0 + 300 * 60_000,
  });
  assert.ok(sOver.mission);
  const doneOver = completeActiveMissionWithReceipt(sOver.nextState, {
    nowMs: t0 + 355 * 60_000,
  });
  assert.equal(doneOver.receipt?.stepsEarned, 0);
  assert.equal(doneOver.receipt?.dailyLimitReached, true);
  assert.equal(doneOver.nextState.board.totalSteps, stepsBeforeOverQuota);
  assert.equal(doneOver.nextState.missionHistory[0].durationMinutes, 55);

  // 5. Idempotência: tentar concluir novamente a mesma operação não duplica recompensa
  const duplicateAttempt = completeActiveMissionWithReceipt(
    {
      ...done1.nextState,
      activeMission: cur.activeMission, // mesma mission.id já em processedOperationIds
    },
    { nowMs: t0 + 105 * 60_000 }
  );
  assert.equal(duplicateAttempt.nextState.board.totalSteps, done1.nextState.board.totalSteps);
  assert.equal(
    duplicateAttempt.nextState.rewardLedger.length,
    done1.nextState.rewardLedger.length
  );
});

test('Leitura Livre - Bloqueio de sessões simultâneas com Roleta e proteção contra manipulação de relógio', () => {
  const t0 = 1_760_300_000_000;
  const base = createDefaultSaveData('tester_free_guards');

  // 1. Não permite iniciar Leitura Livre se Roleta está sorteada (ready)
  const withReadyRoulette = spinMissionRoulette(base).nextState;
  const blockedByReady = startFreeReadingSession(withReadyRoulette, { nowMs: t0 });
  assert.equal(blockedByReady.mission, null);
  assert.ok(blockedByReady.error);

  // 2. Não permite girar Roleta se Leitura Livre está em andamento ou pausada
  const startedFree = startFreeReadingSession(base, { nowMs: t0 });
  assert.ok(startedFree.mission);
  const spinDuringFree = spinMissionRoulette(startedFree.nextState);
  assert.equal(spinDuringFree.mission.id, startedFree.mission.id);
  assert.equal(isFreeReadingMission(spinDuringFree.mission), true);

  const pausedFree = pauseActiveMission(startedFree.nextState, t0 + 5 * 60_000);
  const spinWhilePaused = spinMissionRoulette(pausedFree);
  assert.equal(spinWhilePaused.mission.id, startedFree.mission.id);

  // 3. Relógio voltando para trás (delta negativo) não reduz nem gera NaN
  const backClockElapsed = computeMissionElapsedMs(
    startedFree.mission,
    t0 - 30 * 60_000
  );
  assert.equal(backClockElapsed, 0);

  // 4. Salto implausível (> 12h contínuas) é limitado a MAX_FREE_READING_SEGMENT_MS
  const hugeJumpElapsed = computeMissionElapsedMs(
    startedFree.mission,
    t0 + 48 * 60 * 60 * 1000
  );
  assert.equal(hugeJumpElapsed, MAX_FREE_READING_SEGMENT_MS);

  // 5. Anomalia detectada ao vivo (recordMissionClockAnomaly) substitui pelo delta monotônico confiável e marca flag
  const afterAnomaly = recordMissionClockAnomaly(
    startedFree.nextState,
    t0 + 2 * 60 * 60 * 1000, // relógio do sistema adiantado em 2 horas
    5_000 // apenas 5s reais no relógio monotônico
  );
  assert.equal(afterAnomaly.activeMission?.accumulatedElapsedMs, 5_000);
  assert.equal(
    afterAnomaly.activeMission?.sessionIntegrity?.clientClockDriftSuspected,
    true
  );
  assert.equal(afterAnomaly.activeMission?.sessionIntegrity?.clockDriftEvents, 1);
  // Ao concluir imediatamente após a anomalia (apenas 7s efetivos < 10 min), descarta sem conceder casas fraudulentas
  const doneAfterAnomaly = completeActiveMissionWithReceipt(afterAnomaly, {
    nowMs: t0 + 2 * 60 * 60 * 1000 + 2_000,
    earlyExitWithoutReward: true,
  });
  assert.equal(doneAfterAnomaly.receipt, null);
  assert.equal(doneAfterAnomaly.nextState.activeMission, null);
  assert.equal(doneAfterAnomaly.nextState.board.totalSteps, 0);
  assert.equal(doneAfterAnomaly.nextState.missionHistory.length, 0);
});

test('Leitura Livre - Integração com Livros, Bingo (sem Exploração Literária), Crônica, Estatísticas e Modo Demo', () => {
  const t0 = 1_760_400_000_000;
  let state = addBook(createDefaultSaveData('tester_free_integrations'), {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 656,
    status: 'reading',
    personalReward: 'Chocolate quente',
  });
  // Garante deterministicamente as 3 células relevantes na cartela de teste
  state = {
    ...state,
    bingo: {
      ...state.bingo,
      cells: state.bingo.cells.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              prompt: 'Ler sem olhar o celular por 25 min',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'session_25min',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : idx === 1
          ? {
              ...c,
              prompt: 'Concluir uma missão de Exploração',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'session_exploration',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : idx === 2
          ? {
              ...c,
              prompt: 'Ler 20 páginas seguidas',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'pages_20',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : c
      ),
    },
  };
  const bookId = state.books[0].id;

  // 1. Sessão de 15 min vinculada a livro -> NÃO libera session_25min nem session_exploration
  const s15 = startFreeReadingSession(state, { bookId, nowMs: t0 });
  assert.ok(s15.mission);
  const d15 = completeActiveMissionWithReceipt(s15.nextState, {
    nowMs: t0 + 15 * 60_000,
  });
  assert.equal(d15.receipt?.stepsEarned, 1);
  assert.equal(d15.receipt?.bookId, bookId);
  assert.equal(d15.nextState.bingo.cells[0].eligible, false);
  assert.equal(d15.nextState.bingo.cells[1].eligible, false);
  assert.ok(
    d15.nextState.adventureLog.some((e) => e.title.includes('Leitura Livre'))
  );

  // Atualização de página pós-sessão (+25 páginas) libera pages_20 no Bingo
  const pageRes = applyPostMissionBookPage(d15.nextState, {
    missionId: d15.receipt!.missionId,
    bookId,
    newPage: 25,
  });
  assert.equal(pageRes.updated, true);
  assert.equal(pageRes.nextState.bingo.cells[2].eligible, true);

  // 2. Sessão de 30 min -> libera session_25min, mas NUNCA session_exploration
  const s30 = startFreeReadingSession(pageRes.nextState, {
    bookId,
    nowMs: t0 + 60 * 60_000,
  });
  assert.ok(s30.mission);
  const d30 = completeActiveMissionWithReceipt(s30.nextState, {
    nowMs: t0 + 90 * 60_000,
  });
  assert.equal(d30.receipt?.stepsEarned, 2);
  assert.equal(d30.nextState.bingo.cells[0].eligible, true);
  assert.equal(d30.nextState.bingo.cells[1].eligible, false);

  // Estatísticas de leitura somam tempo efetivo de sessões reais
  const stats = computeReadingStatistics(d30.nextState.missionHistory);
  assert.equal(stats.totalCompletedSessions, 2);
  assert.equal(stats.freeReadingSessionsCount, 2);
  assert.equal(stats.totalEffectiveMinutes, 45);

  // 3. Modo Demo: 1s = 1min (25s -> +2 casas), NÃO consome cota diária nem libera troféus/Bingo permanentes
  let demoBase = updatePlayerProfile(createDefaultSaveData('tester_free_demo'), {
    demoSpeedTimer: true,
  });
  demoBase = {
    ...demoBase,
    bingo: {
      ...demoBase.bingo,
      cells: demoBase.bingo.cells.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              prompt: 'Ler sem olhar o celular por 25 min',
              category: 'session',
              autoVerifiable: true,
              autoRule: 'session_25min',
              eligible: false,
              marked: false,
              rewardClaimed: false,
            }
          : c
      ),
    },
  };
  const sDemo = startFreeReadingSession(demoBase, { nowMs: t0 });
  assert.ok(sDemo.mission);
  assert.equal(sDemo.mission.isDemoMode, true);
  const dDemo = completeActiveMissionWithReceipt(sDemo.nextState, {
    nowMs: t0 + 25_000, // 25s em modo demo = marco de 25 min (+2 casas)
  });
  assert.equal(dDemo.receipt?.stepsEarned, 2);
  assert.equal(dDemo.nextState.dailyProgress.rewardedQuickMissionsCount, 0);
  assert.equal(dDemo.nextState.bingo.cells[0].eligible, false);
  assert.equal(computeReadingStatistics(dDemo.nextState.missionHistory).totalCompletedSessions, 0);
});

test('Estante Virtual - Organização com 0, 1 e 36 livros: filtros por status, busca sem acento e 5 modos de ordenação', () => {
  // 0 livros
  assert.deepEqual(
    filterAndSortBooks([], { statusFilter: 'all', searchQuery: '', sortBy: 'updated_desc' }),
    []
  );

  // 1 livro
  let single = createDefaultSaveData('tester_shelf_one');
  single = addBook(single, {
    title: 'Crônica da Floresta',
    author: 'Inês Ávila',
    genre: 'Fantasia',
    totalPages: 240,
    status: 'reading',
    personalReward: 'Chá de hortelã',
  });
  const singleFiltered = filterAndSortBooks(single.books, {
    statusFilter: 'reading',
    searchQuery: 'ines avila',
    sortBy: 'title_asc',
  });
  assert.equal(singleFiltered.length, 1);
  assert.equal(singleFiltered[0].id, single.books[0].id);
  assert.equal(getBookProgressPercent(singleFiltered[0]), 0);
  // Paleta ilustrada determinística por livro
  assert.deepEqual(
    getBookCoverPalette(singleFiltered[0]),
    getBookCoverPalette(singleFiltered[0])
  );

  // 36 livros (dezenas de volumes em múltiplos status e avaliações)
  let many = createDefaultSaveData('tester_shelf_many');
  const statuses: Array<'reading' | 'want_to_read' | 'paused'> = [
    'reading',
    'want_to_read',
    'paused',
  ];
  for (let i = 0; i < 36; i += 1) {
    const num = String(i + 1).padStart(2, '0');
    many = addBook(many, {
      title: i === 7 ? 'Épico da Biblioteca Dourada' : `Volume ${num}`,
      author: i === 7 ? 'José Saramago' : `Autor ${String(36 - i).padStart(2, '0')}`,
      genre: i % 2 === 0 ? 'Fantasia' : 'Clássico',
      totalPages: 200 + i * 5,
      status: statuses[i % 3],
      personalReward: '',
      rating: i % 6 === 0 ? null : (((i % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    });
  }
  // Ajusta timestamps distintos para testar ordenações determinísticas
  many = {
    ...many,
    books: many.books.map((b, idx) => ({
      ...b,
      createdAt: new Date(1_760_000_000_000 + idx * 60_000).toISOString(),
      updatedAt: new Date(
        1_760_100_000_000 + (idx % 2 === 0 ? idx * 120_000 : idx * 30_000)
      ).toISOString(),
    })),
  };

  assert.equal(many.books.length, 36);
  // Todos sem duplicidade
  const allByTitle = filterAndSortBooks(many.books, {
    statusFilter: 'all',
    searchQuery: '',
    sortBy: 'title_asc',
  });
  assert.equal(allByTitle.length, 36);
  assert.equal(new Set(allByTitle.map((b) => b.id)).size, 36);
  assert.equal(allByTitle[0].title, 'Épico da Biblioteca Dourada');

  // Filtro por status
  const onlyReading = filterAndSortBooks(many.books, {
    statusFilter: 'reading',
    searchQuery: '',
    sortBy: 'created_desc',
  });
  assert.equal(onlyReading.length, 12);
  assert.ok(onlyReading.every((b) => b.status === 'reading'));

  // Busca insensível a acentos por título e autor
  const byAccentTitle = filterAndSortBooks(many.books, {
    statusFilter: 'all',
    searchQuery: 'epico da biblioteca',
    sortBy: 'updated_desc',
  });
  assert.equal(byAccentTitle.length, 1);
  assert.equal(byAccentTitle[0].author, 'José Saramago');

  const byAccentAuthor = filterAndSortBooks(many.books, {
    statusFilter: 'all',
    searchQuery: 'jose saramago',
    sortBy: 'author_asc',
  });
  assert.equal(byAccentAuthor.length, 1);
  assert.equal(byAccentAuthor[0].title, 'Épico da Biblioteca Dourada');

  // Ordenação por avaliação (5 -> 1 -> sem avaliação)
  const byRating = filterAndSortBooks(many.books, {
    statusFilter: 'all',
    searchQuery: '',
    sortBy: 'rating_desc',
  });
  assert.equal(byRating[0].rating, 5);
  assert.equal(byRating[byRating.length - 1].rating, null);
  for (let i = 1; i < byRating.length; i += 1) {
    assert.ok((byRating[i - 1].rating ?? 0) >= (byRating[i].rating ?? 0));
  }
});

test('Estante Virtual - Validação de capa HTTPS, edição completa sem perder histórico nem duplicar +6 casas', () => {
  // Validação rigorosa de URL de capa
  assert.deepEqual(validateBookCoverUrl(''), { valid: true, normalized: null });
  assert.deepEqual(validateBookCoverUrl(null), { valid: true, normalized: null });
  assert.deepEqual(
    validateBookCoverUrl('  https://covers.openlibrary.org/b/id/12345-L.jpg  '),
    {
      valid: true,
      normalized: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
    }
  );
  assert.equal(validateBookCoverUrl('http://insecure.example/cover.jpg').valid, false);
  assert.equal(validateBookCoverUrl('data:image/png;base64,iVBORw0KGgo=').valid, false);
  assert.equal(validateBookCoverUrl('javascript:alert(1)').valid, false);
  assert.equal(validateBookCoverUrl('blob:https://lendora.app/abc').valid, false);
  assert.equal(validateBookCoverUrl('file:///etc/passwd').valid, false);
  assert.equal(validateBookCoverUrl(`https://example.com/${'a'.repeat(500)}.jpg`).valid, false);

  // Fluxo completo: cadastrar -> vincular sessões (Roleta + Leitura Livre) + Épica -> editar tudo -> concluir -> editar pós-conclusão
  let state = createDefaultSaveData('tester_shelf_edit');
  state = addBook(state, {
    title: 'O Nome do Vento',
    author: 'Patrick Rothfuss',
    genre: 'Fantasia',
    totalPages: 650,
    status: 'reading',
    personalReward: 'Café especial na livraria',
    coverUrl: 'https://covers.openlibrary.org/b/id/8231996-L.jpg',
  });
  const bookId = state.books[0].id;
  assert.equal(state.books[0].coverUrl, 'https://covers.openlibrary.org/b/id/8231996-L.jpg');
  assert.equal(state.books[0].rating, null);

  // Vincula Missão Épica
  const epicDraw = drawEpicMission(state, 'current_book', bookId, 'rumo_epilogo');
  state = acceptEpicMission(epicDraw.nextState, epicDraw.epic!.id).nextState;

  // Sessão 1: Roleta (10 min -> +1 casa)
  const t0 = 1_760_800_000_000;
  state = spinMissionRoulette(state, 'free_reading', 10, bookId).nextState;
  state = startOrResumeMission(state, bookId, t0);
  state = completeActiveMissionWithReceipt(state, { nowMs: t0 + 10 * 60_000 }).nextState;

  // Sessão 2: Leitura Livre (25 min -> +2 casas)
  const freeStart = startFreeReadingSession(state, { bookId, nowMs: t0 + 20 * 60_000 });
  assert.ok(freeStart.mission);
  state = completeActiveMissionWithReceipt(freeStart.nextState, {
    nowMs: t0 + 45 * 60_000,
  }).nextState;

  // Edita título, autor, gênero, total de páginas, formato e troca a capa
  state = updateBook(state, bookId, {
    title: 'O Nome do Vento (Edição Ilustrada)',
    author: 'P. Rothfuss',
    genre: 'Alta Fantasia',
    totalPages: 700,
    currentPage: 150,
    format: 'book',
    coverUrl: 'https://covers.openlibrary.org/b/id/9999999-L.jpg',
  });
  assert.equal(state.books[0].id, bookId);
  assert.equal(state.books[0].title, 'O Nome do Vento (Edição Ilustrada)');
  assert.equal(state.books[0].author, 'P. Rothfuss');
  assert.equal(state.books[0].genre, 'Alta Fantasia');
  assert.equal(state.books[0].totalPages, 700);
  assert.equal(state.books[0].currentPage, 150);
  assert.equal(state.books[0].coverUrl, 'https://covers.openlibrary.org/b/id/9999999-L.jpg');

  // Remove capa voltando ao padrão ilustrado (null)
  state = updateBook(state, bookId, { coverUrl: null });
  assert.equal(state.books[0].coverUrl, null);

  // Tenta aplicar URL insegura -> ignorada com segurança mantendo valor anterior
  state = updateBook(state, bookId, { coverUrl: 'data:image/jpeg;base64,abc' });
  assert.equal(state.books[0].coverUrl, null);

  // Histórico vinculado preservado integralmente após edições
  const historyBeforeComplete = computeBookHistorySummary(state, bookId);
  assert.equal(historyBeforeComplete.linkedSessions.length, 2);
  assert.equal(
    historyBeforeComplete.linkedSessions.filter((s) => !isFreeReadingMission(s)).length,
    1
  );
  assert.equal(
    historyBeforeComplete.linkedSessions.filter((s) => isFreeReadingMission(s)).length,
    1
  );
  assert.equal(historyBeforeComplete.totalEffectiveMinutes, 35);
  assert.equal(historyBeforeComplete.totalSessionSteps, 3);
  assert.equal(historyBeforeComplete.linkedEpics.length, 1);
  assert.ok(historyBeforeComplete.personalRewardRecord);

  // Conclui livro (+6 casas livro + 2 épica)
  const stepsBeforeBook = state.board.totalSteps;
  const completed = completeBookWithDetails(state, bookId);
  state = completed.nextState;
  assert.equal(completed.celebration?.bookSteps, 6);
  const stepsAfterBook = state.board.totalSteps;
  assert.ok(stepsAfterBook >= stepsBeforeBook + 6);
  assert.equal(state.books[0].status, 'completed');
  assert.equal(state.books[0].completionRewardClaimed, true);

  // Editar metadados e totalPages em livro JÁ concluído não reverte conclusão nem duplica +6 casas
  const ledgerLenAfterComplete = state.rewardLedger.length;
  state = updateBook(state, bookId, {
    title: 'O Nome do Vento — Revisado',
    totalPages: 720,
    coverUrl: 'https://covers.openlibrary.org/b/id/8231996-L.jpg',
  });
  assert.equal(state.books[0].status, 'completed');
  assert.equal(state.books[0].currentPage, 720);
  assert.equal(state.books[0].totalPages, 720);
  assert.equal(state.books[0].completionRewardClaimed, true);
  assert.equal(state.board.totalSteps, stepsAfterBook);
  assert.equal(state.rewardLedger.length, ledgerLenAfterComplete);

  // Segunda tentativa de concluir livro já concluído continua estritamente idempotente
  const duplicateComplete = completeBookWithDetails(state, bookId);
  assert.equal(duplicateComplete.celebration, null);
  assert.equal(duplicateComplete.nextState.board.totalSteps, stepsAfterBook);
});

test('Estante Virtual - Avaliação pessoal de 1 a 5 estrelas e limpeza: zero recompensas, persistência em reload e migração de backup legado', () => {
  setupMemoryLocalStorage();
  assert.equal(normalizeBookRating(undefined), null);
  assert.equal(normalizeBookRating(null), null);
  assert.equal(normalizeBookRating(0), null);
  assert.equal(normalizeBookRating(6), null);
  assert.equal(normalizeBookRating(3.7), null);
  assert.equal(normalizeBookRating(5), 5);

  let state = createDefaultSaveData('tester_shelf_rating');
  state = { ...state, onboarded: true };
  state = addBook(state, {
    title: 'O Hobbit',
    author: 'J.R.R. Tolkien',
    genre: 'Fantasia',
    totalPages: 310,
    status: 'reading',
    personalReward: 'Chocolate quente',
  });
  const bookId = state.books[0].id;
  const baselineSteps = state.board.totalSteps;
  const baselineTrophies = state.unlockedTrophies.length;
  const baselineLedger = state.rewardLedger.length;
  const baselineBingoMarked = state.bingo.cells.filter((c) => c.marked).length;

  // Avalia de 1 a 5 e depois limpa para null -> nunca concede passos, troféus, carimbos ou ledger
  for (const stars of [1, 2, 3, 4, 5, null] as Array<1 | 2 | 3 | 4 | 5 | null>) {
    state = updateBook(state, bookId, { rating: stars });
    assert.equal(state.books[0].rating, stars);
    assert.equal(state.board.totalSteps, baselineSteps);
    assert.equal(state.unlockedTrophies.length, baselineTrophies);
    assert.equal(state.rewardLedger.length, baselineLedger);
    assert.equal(state.bingo.cells.filter((c) => c.marked).length, baselineBingoMarked);
  }

  // Define 4 estrelas + capa HTTPS, salva no localStorage e exporta JSON -> recarrega intacto
  state = updateBook(state, bookId, {
    rating: 4,
    coverUrl: 'https://covers.openlibrary.org/b/id/6979861-L.jpg',
  });
  saveGameData(state);
  const reloadedLocal = loadGameSave('tester_shelf_rating');
  assert.equal(reloadedLocal.books[0].rating, 4);
  assert.equal(
    reloadedLocal.books[0].coverUrl,
    'https://covers.openlibrary.org/b/id/6979861-L.jpg'
  );

  const exported = exportSaveAsJson(state);
  const parsedBackup = parseImportedSave(exported);
  assert.ok(parsedBackup);
  assert.equal(parsedBackup!.books[0].rating, 4);
  assert.equal(
    parsedBackup!.books[0].coverUrl,
    'https://covers.openlibrary.org/b/id/6979861-L.jpg'
  );

  // Backup legado sem campos rating, coverUrl e updatedAt migra sem perda com padrões null
  const legacyRaw = JSON.parse(exported);
  delete legacyRaw.books[0].rating;
  delete legacyRaw.books[0].coverUrl;
  delete legacyRaw.books[0].updatedAt;
  const migratedLegacy = migrateSaveData(legacyRaw);
  assert.equal(migratedLegacy.books[0].id, bookId);
  assert.equal(migratedLegacy.books[0].title, 'O Hobbit');
  assert.equal(migratedLegacy.books[0].rating, null);
  assert.equal(migratedLegacy.books[0].coverUrl, null);
  assert.ok(migratedLegacy.books[0].updatedAt);
});








