import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addBook,
  applyPostMissionBookPage,
  assignBookToActiveMission,
  completeActiveMissionWithReceipt,
  computeMissionElapsedMs,
  createDefaultSaveData,
  discardReadyMission,
  pauseActiveMission,
  spinMissionRoulette,
  startFreeReadingSession,
  startOrResumeMission,
  updateBook,
} from '@/src/engine/gameEngine';
import {
  buildUserCloudPayload,
  sanitizeGameSaveForCloud,
} from '@/src/firebase/payloadSanitizer';
import { auditFirestoreUserDocRules } from '@/src/firebase/cloudSyncDiagnostics';
import { buildSharedProgressSnapshotFromSave } from '@/src/firebase/clubProgressHelpers';
import {
  canStartNewSessionFromHub,
  formatNextMilestoneHint,
  getReadButtonMeta,
  getSelectableBooksForSession,
  pickDefaultBookIdForSession,
  resolveReadButtonDestination,
} from '@/src/components/reading/readingHubHelpers';
import type { GameSaveData } from '@/src/types/game';

const ROOT_DIR = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('Etapa B1 — Reading Hub Helpers & State Routing', () => {
  it('routes central Ler button deterministically across all 4 timer states', () => {
    let state = createDefaultSaveData('player-b1');

    // 1. No active session -> Central de Leitura
    assert.equal(resolveReadButtonDestination(state.activeMission), 'reading_hub');
    assert.equal(canStartNewSessionFromHub(state.activeMission), true);
    assert.equal(getReadButtonMeta(null, null).tone, 'idle');

    // 2. Ready Roulette mission -> timer_ready (never silently discarded)
    const spun = spinMissionRoulette(state);
    state = spun.nextState;
    assert.equal(state.activeMission?.status, 'ready');
    assert.equal(resolveReadButtonDestination(state.activeMission), 'timer_ready');
    assert.equal(canStartNewSessionFromHub(state.activeMission), false);
    assert.equal(getReadButtonMeta(state.activeMission, '10:00').tone, 'ready');

    // 3. Running session -> reading_mode
    const t0 = 1_700_000_000_000;
    state = startOrResumeMission(state, undefined, t0);
    assert.equal(state.activeMission?.status, 'running');
    assert.equal(resolveReadButtonDestination(state.activeMission), 'reading_mode');
    assert.equal(canStartNewSessionFromHub(state.activeMission), false);
    assert.equal(getReadButtonMeta(state.activeMission, '09:59').tone, 'running');

    // 4. Paused session -> timer_paused
    state = pauseActiveMission(state, t0 + 60_000);
    assert.equal(state.activeMission?.status, 'paused');
    assert.equal(resolveReadButtonDestination(state.activeMission), 'timer_paused');
    assert.equal(canStartNewSessionFromHub(state.activeMission), false);
    assert.equal(getReadButtonMeta(state.activeMission, '09:00').tone, 'paused');
  });

  it('pre-selects optional book sensibly without making book selection mandatory', () => {
    let state = createDefaultSaveData('player-book-pick');
    assert.equal(pickDefaultBookIdForSession(state.books, null), '');

    // Add want_to_read book only -> still defaults to empty (optional)
    state = addBook(state, {
      title: 'Livro Futuro',
      author: 'Autora A',
      genre: 'Fantasia',
      totalPages: 250,
      status: 'want_to_read',
      personalReward: '',
    });
    assert.equal(pickDefaultBookIdForSession(state.books, null), '');

    // Add two currently reading books; pick most recently updated
    state = addBook(state, {
      title: 'Leitura Antiga',
      author: 'Autor B',
      genre: 'Contos',
      totalPages: 180,
      status: 'reading',
      personalReward: '',
    });
    state = addBook(state, {
      title: 'Leitura Recente',
      author: 'Autor C',
      genre: 'Crônicas',
      totalPages: 220,
      status: 'reading',
      personalReward: '',
    });

    const older = state.books.find((b) => b.title === 'Leitura Antiga')!;
    const newer = state.books.find((b) => b.title === 'Leitura Recente')!;
    state = {
      ...state,
      books: state.books.map((b) =>
        b.id === older.id
          ? { ...b, updatedAt: '2026-01-01T10:00:00.000Z' }
          : b.id === newer.id
          ? { ...b, updatedAt: '2026-02-01T10:00:00.000Z' }
          : b
      ),
    };

    assert.equal(pickDefaultBookIdForSession(state.books, null), newer.id);

    // If activeMission explicitly links older book, preserve activeMission.bookId
    const free = startFreeReadingSession(state, {
      bookId: older.id,
      nowMs: 1_700_000_000_000,
    });
    assert.equal(
      pickDefaultBookIdForSession(free.nextState.books, free.mission),
      older.id
    );
  });

  it('produces calm single-line milestone hints for Focused Reading Mode', () => {
    const before10 = formatNextMilestoneHint({
      elapsedMs: 4 * 60_000,
      demoSpeedTimer: false,
      isRewardedDaily: true,
    });
    assert.equal(before10.achievedSteps, 0);
    assert.match(before10.primaryText, /10 min \(\+1 casa\)/);
    assert.match(before10.secondaryText ?? '', /06:00/);

    const at30 = formatNextMilestoneHint({
      elapsedMs: 30 * 60_000,
      demoSpeedTimer: false,
      isRewardedDaily: true,
    });
    assert.equal(at30.achievedSteps, 2);
    assert.match(at30.primaryText, /\+2 casas/);
    assert.match(at30.primaryText, /40 min/);

    const overCap = formatNextMilestoneHint({
      elapsedMs: 140 * 60_000,
      demoSpeedTimer: false,
      isRewardedDaily: true,
    });
    assert.equal(overCap.achievedSteps, 8);
    assert.equal(overCap.progressRatio, 1);
    assert.match(overCap.primaryText, /\+8 casas/);

    const quotaExhausted = formatNextMilestoneHint({
      elapsedMs: 30 * 60_000,
      demoSpeedTimer: false,
      isRewardedDaily: false,
    });
    assert.equal(quotaExhausted.achievedSteps, 0);
    assert.match(quotaExhausted.secondaryText ?? '', /cota diária/i);
  });
});

describe('Etapa B1 — End-to-End Timer-First Flows & Background Gamification', () => {
  it('completes timer-only Free Reading flow with pause/resume, reload persistence, optional page update, background Journey/Bingo/E3A updates, and valid v6 cloud payload', () => {
    let state = createDefaultSaveData('uid-timer-first');
    state = addBook(state, {
      title: 'A Biblioteca da Meia-Noite',
      author: 'Matt Haig',
      genre: 'Ficção',
      totalPages: 300,
      status: 'reading',
      personalReward: 'Café especial',
    });
    const bookId = state.books[0].id;
    // Set an initial rating & cover to verify post-session page update preserves book details
    state = updateBook(state, bookId, {
      rating: 5,
      coverUrl: 'https://covers.openlibrary.org/b/id/12345-M.jpg',
      currentPage: 50,
    });

    const t0 = 1_710_000_000_000;
    const started = startFreeReadingSession(state, { bookId, nowMs: t0 });
    assert.equal(started.error, undefined);
    state = started.nextState;

    // Attempting to start a second Free Reading session while running must fail cleanly
    const duplicate = startFreeReadingSession(state, { nowMs: t0 + 5_000 });
    assert.ok(duplicate.error);
    assert.equal(duplicate.mission, null);

    // Read 15 min, pause 20 min, simulate JSON reload, resume and read 12 more min (= 27 min effective -> 25 min milestone = +2 steps)
    state = pauseActiveMission(state, t0 + 15 * 60_000);
    const reloaded: GameSaveData = JSON.parse(JSON.stringify(state));
    assert.equal(reloaded.activeMission?.status, 'paused');
    assert.equal(
      computeMissionElapsedMs(reloaded.activeMission!, t0 + 35 * 60_000),
      15 * 60_000
    );

    state = startOrResumeMission(reloaded, bookId, t0 + 35 * 60_000);
    const finishTime = t0 + 35 * 60_000 + 12 * 60_000;
    assert.equal(
      computeMissionElapsedMs(state.activeMission!, finishTime),
      27 * 60_000
    );

    const { nextState: afterFinish, receipt } = completeActiveMissionWithReceipt(
      state,
      { nowMs: finishTime }
    );
    assert.ok(receipt);
    assert.equal(receipt.stepsEarned, 2);
    assert.equal(receipt.elapsedMs, 27 * 60_000);
    assert.equal(receipt.achievedMilestoneMinutes, 25);
    assert.equal(afterFinish.activeMission, null);
    assert.equal(afterFinish.board.totalSteps, 2);
    assert.equal(afterFinish.board.currentTile, 3); // started at tile 1 + 2 steps
    assert.equal(afterFinish.dailyProgress.rewardedQuickMissionsCount, 1);
    assert.equal(afterFinish.rewardLedger.length >= 1, true);
    assert.equal(afterFinish.processedOperationIds.length >= 1, true);

    // Bingo eligibility is evaluated in background WITHOUT auto-stamping
    assert.equal(
      afterFinish.bingo.cells.every((c) => !c.marked),
      true
    );

    // Optional post-mission page update up to the last page preserves rating & cover and does NOT auto-complete book
    const pageUpdate = applyPostMissionBookPage(afterFinish, {
      missionId: receipt.missionId,
      bookId,
      newPage: 300,
    });
    assert.equal(pageUpdate.updated, true);
    assert.equal(pageUpdate.reachedLastPage, true);
    const updatedBook = pageUpdate.nextState.books.find((b) => b.id === bookId)!;
    assert.equal(updatedBook.currentPage, 300);
    assert.equal(updatedBook.status, 'reading'); // manual completion rule preserved
    assert.equal(updatedBook.rating, 5);
    assert.equal(
      updatedBook.coverUrl,
      'https://covers.openlibrary.org/b/id/12345-M.jpg'
    );

    // E3A shared progress snapshot reflects background Journey advance automatically
    const clubSnapshot = buildSharedProgressSnapshotFromSave(pageUpdate.nextState);
    assert.equal(clubSnapshot.currentTile, 3);
    assert.equal(clubSnapshot.totalSteps, 2);

    // Cloud sync payload passes v6 sanitizer & Firestore Rules audit cleanly
    const sanitized = sanitizeGameSaveForCloud(
      pageUpdate.nextState,
      'uid-timer-first'
    );
    const serverTime = { __isTimestamp: true, ms: 1_750_000_000_000 };
    const cloudPayload = {
      ...buildUserCloudPayload({
        user: {
          uid: 'uid-timer-first',
          displayName: 'Leitor Focado',
          photoURL: null,
        },
        saveData: sanitized,
        revision: 1,
        migratedFromLocal: false,
      }),
      createdAt: serverTime,
      updatedAt: serverTime,
    };
    const audit = auditFirestoreUserDocRules({
      op: 'create',
      auth: { uid: 'uid-timer-first', emailVerified: true },
      userId: 'uid-timer-first',
      incoming: cloudPayload,
      incomingCreatedAtIsServerTime: true,
      incomingUpdatedAtIsServerTime: true,
    });
    assert.equal(audit.allowed, true, audit.failedChecks.join('; '));
  });

  it('discards Free Reading < 10 min (not recorded in history, zero quota, zero Bingo) and caps > 115 min at +8 steps without linked book', () => {
    let state = createDefaultSaveData('player-milestones');
    const t0 = 1_720_000_000_000;

    // Session 1: 6 min without book -> discarded (< 10 min), NOT recorded in history, 0 quota consumed
    const s1 = startFreeReadingSession(state, { nowMs: t0 });
    assert.equal(s1.mission?.bookId, undefined);
    const r1 = completeActiveMissionWithReceipt(s1.nextState, {
      earlyExitWithoutReward: true,
      nowMs: t0 + 6 * 60_000,
    });
    assert.equal(r1.receipt, null);
    assert.equal(r1.nextState.activeMission, null);
    assert.equal(r1.nextState.dailyProgress.rewardedQuickMissionsCount, 0);
    assert.equal(r1.nextState.missionHistory.length, 0);
    assert.equal(r1.nextState.board.totalSteps, 0);

    // Session 2: 140 min without book -> capped at +8 steps (non-cumulative), full 140 min recorded
    const t1 = t0 + 10 * 60_000;
    const s2 = startFreeReadingSession(r1.nextState, { nowMs: t1 });
    const r2 = completeActiveMissionWithReceipt(s2.nextState, {
      nowMs: t1 + 140 * 60_000,
    });
    assert.equal(r2.receipt?.stepsEarned, 8);
    assert.equal(r2.receipt?.elapsedMs, 140 * 60_000);
    assert.equal(r2.receipt?.achievedMilestoneMinutes, 115);
    assert.equal(r2.nextState.board.totalSteps, 8);
    assert.equal(r2.nextState.dailyProgress.rewardedQuickMissionsCount, 1);
    assert.equal(r2.nextState.missionHistory.length, 1);
  });

  it('protects ready Roulette mission from silent overwrite and allows explicit discard with zero penalty', () => {
    let state = createDefaultSaveData('player-ready-guard');
    const spun = spinMissionRoulette(state);
    state = spun.nextState;
    assert.equal(state.activeMission?.status, 'ready');

    // Trying to start Free Reading directly without discarding ready mission must be rejected
    const blocked = startFreeReadingSession(state, { nowMs: 1_730_000_000_000 });
    assert.ok(blocked.error);
    assert.equal(blocked.nextState.activeMission?.id, state.activeMission?.id);

    // Explicit discard clears ready mission cleanly without using daily quota
    const afterDiscard = discardReadyMission(state);
    assert.equal(afterDiscard.activeMission, null);
    assert.equal(afterDiscard.dailyProgress.rewardedQuickMissionsCount, 0);

    // Now Free Reading starts cleanly
    const started = startFreeReadingSession(afterDiscard, {
      nowMs: 1_730_000_000_000,
    });
    assert.equal(started.error, undefined);
    assert.equal(started.nextState.activeMission?.status, 'running');
  });
});

describe('Etapa B1 — Navigation & Focused Reading Mode Structural Safeguards', () => {
  it('enforces MobileBottomNav 5-slot layout (Estante, Amigos, central Ler, Clubes, Loja) without Jornada/Perfil and keeps Profile via top mascot avatar', () => {
    const src = readSrc('src/components/MobileBottomNav.tsx');
    assert.doesNotMatch(src, /label:\s*'Jornada'/);
    assert.doesNotMatch(src, /label:\s*'Perfil'/);
    assert.match(src, /label:\s*'Estante'/);
    assert.match(src, /label:\s*'Amigos'/);
    assert.match(src, /onTapReadCenter/);
    assert.match(src, /label:\s*'Clubes'/);
    assert.match(src, /label:\s*'Loja'/);
    assert.match(src, /currentScreen === 'board'/);
    assert.match(src, /grid-cols-5/);
    assert.match(src, /pb-safe/);
    assert.equal(src.includes('animate-pulse'), false);

    const topNavSrc = readSrc('src/components/TopNav.tsx');
    assert.match(topNavSrc, /data-testid="topnav-profile-avatar-button"/);
    assert.match(topNavSrc, /onClick=\{\(\) => onNavigate\('profile'\)\}/);
    assert.match(topNavSrc, /<PawnAvatar/);
  });

  it('enforces DesktopSidebarNav hierarchy (Estante, Amigos, Clubes, Loja, Desafios, Coleção) without Jornada/Perfil menu items and keeps Profile via top mascot avatar', () => {
    const src = readSrc('src/components/DesktopSidebarNav.tsx');
    const topProfileIdx = src.indexOf('data-testid="sidebar-profile-avatar-button"');
    const lerIdx = src.indexOf('onTapReadCenter');
    const estanteIdx = src.indexOf("label: 'Estante'");
    const amigosIdx = src.indexOf("label: 'Amigos'");
    const clubesIdx = src.indexOf("label: 'Clubes'");
    const lojaIdx = src.indexOf("label: 'Loja'");
    const desafiosIdx = src.indexOf("label: 'Desafios'");
    const colecaoIdx = src.indexOf("label: 'Coleção'");

    assert.ok(topProfileIdx > 0);
    assert.ok(lerIdx > 0);
    assert.ok(estanteIdx > 0);
    assert.ok(amigosIdx > estanteIdx);
    assert.ok(clubesIdx > amigosIdx);
    assert.ok(lojaIdx > clubesIdx);
    assert.ok(desafiosIdx > lojaIdx);
    assert.ok(colecaoIdx > desafiosIdx);
    assert.doesNotMatch(src, /label:\s*'Jornada'/);
    assert.doesNotMatch(src, /label:\s*'Perfil e Configurações'/);
    assert.match(src, /currentScreen === 'board'/);
    assert.match(src, /onClick=\{\(\) => onNavigate\('profile'\)\}/);
    assert.match(src, /<PawnAvatar/);
  });

  it('opens Journey board directly from Ler with 2 overlaid buttons (Girar Roleta + Leitura Livre) and keeps book selection on demand inside reading modals', () => {
    const appSrc = readSrc('src/App.tsx');
    const journeySrc = readSrc('src/components/JourneyView.tsx');

    // Idle "Ler" opens Journey board with entry auto-focus while preserving paused/ready timer handling
    assert.match(
      appSrc,
      /const handleTapReadCenter = useCallback\(\(\) => \{[\s\S]*?if \(dest === 'timer_paused' \|\| dest === 'timer_ready'\) \{[\s\S]*?setCurrentScreen\('timer'\);[\s\S]*?setJourneyEntryNonce\(\(prev\) => prev \+ 1\);[\s\S]*?setCurrentScreen\('board'\);/
    );

    // Overlaid 2-button dock on JourneyView without showing ReadingBookSelector initially
    assert.match(journeySrc, /data-testid="board-reading-actions-overlay"/);
    assert.match(journeySrc, /data-testid="board-overlay-roulette-button"/);
    assert.match(journeySrc, /data-testid="board-overlay-free-reading-button"/);
    assert.match(journeySrc, /Girar Roleta/);
    assert.match(journeySrc, /Leitura Livre/);
    assert.equal(journeySrc.includes('ReadingBookSelector'), false);

    // Preserves existing Journey controls (auto-focus, off-position return strip, Challenge Chests) without pawn action popover
    assert.match(journeySrc, /shouldAutoFocusPlayerOnJourneyEntry/);
    assert.match(journeySrc, /isCurrentTileAwayFromViewport/);
    assert.match(journeySrc, /<JourneyMobileHud/);
    assert.match(journeySrc, /<ChallengeChestConnector/);
    assert.doesNotMatch(journeySrc, /<CurrentTileActionPopover/);
  });

  it('keeps Focused Reading Mode minimalist without Journey Position card, 8-box milestone grid, or pulsing dots', () => {
    const src = readSrc('src/components/ReadingModeView.tsx');
    assert.match(src, /Modo Leitura Focada/);
    assert.match(src, /tabular-nums/);
    assert.match(src, /Pausar/);
    assert.match(src, /Finalizar/);
    assert.equal(src.includes('FREE_READING_MILESTONES'), false);
    assert.equal(src.includes('Non-interactive Journey Position Reminder'), false);
    assert.equal(src.includes('EXPEDITION_BOARD_LENGTH'), false);
    assert.equal(src.includes('animate-pulse'), false);
  });

  it('keeps MissionCompleteModal neutral on close and preserves mobile 1-tap access to Desafios & Coleção', () => {
    const modalSrc = readSrc('src/components/MissionCompleteModal.tsx');
    assert.equal(modalSrc.includes('Continuar no Tabuleiro'), false);
    assert.match(modalSrc, /Concluir/);
    assert.match(modalSrc, /Ver avanço na Jornada/);

    const journeySrc = readSrc('src/components/JourneyView.tsx');
    assert.match(journeySrc, /Bingo 4×4/);
    assert.match(journeySrc, /Troféus e Relíquias/);
    assert.equal(journeySrc.includes('Bingo e Épicas'), false);

    const profileSrc = readSrc('src/components/ProfileView.tsx');
    assert.match(profileSrc, /Bingo Literário 4×4/);
    assert.match(profileSrc, /Troféus e Relíquias/);
    assert.equal(profileSrc.includes('Bingo e Épicas'), false);

    const clubSrc = readSrc('src/components/ClubView.tsx');
    assert.equal(clubSrc.includes('Bingo Literário 4×4'), false);
    assert.equal(clubSrc.includes('Troféus e Relíquias'), false);
    assert.equal(clubSrc.includes('Bingo e Épicas'), false);
  });
});

describe('Journey Mobile HUD Redesign & Central de Leitura Visual Polish', () => {
  it('keeps JourneyMobileHud focused on compact return-to-pawn strip without the top 6-shortcut bar and preserves on-demand sheets', () => {
    const hudSrc = readSrc('src/components/journey/JourneyMobileHud.tsx');
    const journeySrc = readSrc('src/components/JourneyView.tsx');

    // JourneyView delegates return-to-pawn strip to JourneyMobileHud
    assert.match(journeySrc, /<JourneyMobileHud/);
    assert.equal(journeySrc.includes('Resumo da Grande Expedição'), false);

    // Top 6-shortcut menu bar removed; compact return-to-pawn strip with avatar & territories preserved
    assert.doesNotMatch(hudSrc, /grid-cols-6/);
    assert.doesNotMatch(hudSrc, /Indicadores rápidos da Jornada/);
    assert.match(hudSrc, /data-testid="journey-return-strip"/);
    assert.match(hudSrc, /data-testid="journey-return-to-pawn-button"/);
    assert.match(hudSrc, /<PawnAvatar/);
    assert.equal(hudSrc.includes('Bingo e Épicas'), false);
    assert.equal(hudSrc.includes('Abrir Épicas'), false);
    assert.equal(hudSrc.includes('Missões Épicas'), false);
    assert.match(hudSrc, /Leitura Livre/);
    assert.match(hudSrc, /Roleta/);

    // On-demand bottom sheets remain intact
    assert.match(hudSrc, /activeSheet === 'territories'/);
    assert.match(hudSrc, /activeSheet === 'streak_quota'/);
    assert.match(hudSrc, /activeSheet === 'challenges'/);
    assert.match(hudSrc, /activeSheet === 'collection'/);
    assert.match(hudSrc, /activeSheet === 'club'/);
    assert.match(hudSrc, /Abrir Crônica/);
    assert.match(hudSrc, /Revisitar voltas/);
    assert.equal(hudSrc.includes('animate-pulse'), false);
  });

  it('replaces select dropdown with shared ReadingBookSelector, collapses 8 milestones, compacts streak banner, and quiets Roulette', () => {
    const timerSrc = readSrc('src/components/TimerView.tsx');
    const selectorSrc = readSrc('src/components/reading/ReadingBookSelector.tsx');
    const pickerSrc = readSrc('src/components/reading/BookSessionPickerModal.tsx');
    const streakSrc = readSrc('src/components/reading/ReadingStreakWidgets.tsx');

    // Visual book card & picker modal via shared ReadingBookSelector instead of raw <select>
    assert.match(timerSrc, /<ReadingBookSelector/);
    assert.equal(timerSrc.includes('<select'), false);
    assert.match(selectorSrc, /<SessionBookCard/);
    assert.match(selectorSrc, /<BookSessionPickerModal/);
    assert.match(pickerSrc, /BookCoverArtwork/);
    assert.match(pickerSrc, /Trocar livro/);
    assert.match(pickerSrc, /Sem livro vinculado/);
    assert.match(pickerSrc, /Lendo agora/);
    assert.match(pickerSrc, /z-\[60\]/);

    // Collapsible 8-milestone accordion in Leitura Livre
    assert.match(timerSrc, /Próxima meta:/);
    assert.match(timerSrc, /Máximo:/);
    assert.match(timerSrc, /Ver todos os 8 marcos/);
    assert.match(timerSrc, /aria-expanded=\{milestonesExpanded\}/);

    // Compact streak banner keeps streak, record, missing minutes, and progress bar
    assert.match(streakSrc, /de ofensiva/);
    assert.match(streakSrc, /Recorde:/);
    assert.match(streakSrc, /role="progressbar"/);

    // Secondary Roulette stays present and quieter
    assert.match(timerSrc, /Prefere um desafio sorteado\?/);
    assert.match(timerSrc, /Girar Roleta/);
  });

  it('keeps mobile TopNav and 6-indicator quick-shortcuts bar sticky during scroll without overflow-x: hidden traps', () => {
    const cssSrc = readSrc('src/index.css');
    const topNavSrc = readSrc('src/components/TopNav.tsx');
    const hudSrc = readSrc('src/components/journey/JourneyMobileHud.tsx');
    const journeySrc = readSrc('src/components/JourneyView.tsx');

    // html/body must use overflow-x: clip (not hidden) so position: sticky works on mobile/desktop
    assert.match(cssSrc, /overflow-x:\s*clip;/);
    assert.equal(cssSrc.includes('overflow-x: hidden;'), false);

    // TopNav pinned at top-0 over solid #FAF5E8 with deterministic height
    assert.match(topNavSrc, /sticky top-0 z-40/);
    assert.match(topNavSrc, /h-\[62px\] sm:h-\[66px\]/);
    assert.match(topNavSrc, /bg-\[#FAF5E8\]/);

    // Unified 2-bar Journey HUD pinned flush beneath TopNav on mobile/tablet and at top-0 on desktop
    assert.match(hudSrc, /data-testid="journey-sticky-hud"/);
    assert.match(hudSrc, /sticky z-30 bg-\[#FAF5E8\]/);
    assert.match(hudSrc, /top-\[62px\] sm:top-\[66px\] lg:top-0/);
    assert.match(journeySrc, /scroll-mt-32 lg:scroll-mt-6/);
  });
});

describe('Padronização do ReadingBookSelector em todos os fluxos de leitura', () => {
  it('eliminates legacy <select> dropdowns across all reading session flows and uses ReadingBookSelector everywhere', () => {
    const timerSrc = readSrc('src/components/TimerView.tsx');
    const rouletteSrc = readSrc('src/components/RouletteWheel.tsx');
    const appSrc = readSrc('src/App.tsx');

    // Zero <select> in TimerView (Fluxo C) and RouletteWheel (Fluxo B — modal & full-screen)
    assert.equal(timerSrc.includes('<select'), false);
    assert.equal(rouletteSrc.includes('<select'), false);
    assert.equal(appSrc.includes('free-reading-book-select'), false);
    assert.equal(rouletteSrc.includes('modal-roulette-book-select'), false);
    assert.equal(rouletteSrc.includes('roulette-book-select'), false);

    // TimerView renders ReadingBookSelector in both Central de Leitura and active mission states
    const timerSelectorMatches = timerSrc.match(/<ReadingBookSelector/g) ?? [];
    assert.equal(timerSelectorMatches.length >= 2, true);

    // RouletteWheel renders ReadingBookSelector in both modal and full-screen modes
    const rouletteSelectorMatches = rouletteSrc.match(/<ReadingBookSelector/g) ?? [];
    assert.equal(rouletteSelectorMatches.length >= 2, true);
    assert.match(rouletteSrc, /pickDefaultBookIdForSession/);

    // App.tsx Free Reading shortcut modal renders ReadingBookSelector with exact visual hierarchy
    const modalIdx = appSrc.indexOf('id="free-reading-modal-title"');
    assert.ok(modalIdx > 0, 'Free Reading modal should exist in App.tsx');
    const modalEndIdx = appSrc.indexOf('Unified Roulette Modal', modalIdx);
    const modalSlice = appSrc.slice(modalIdx, modalEndIdx > modalIdx ? modalEndIdx : modalIdx + 10000);
    assert.equal(modalSlice.includes('<select'), false);

    const selectorIdx = modalSlice.indexOf('<ReadingBookSelector');
    const startCtaIdx = modalSlice.indexOf('handleStartFreeReading()', selectorIdx);
    const summaryIdx = modalSlice.indexOf('Próxima meta:', startCtaIdx);
    const accordionIdx = modalSlice.indexOf('Ver todos os 8 marcos', summaryIdx);

    assert.ok(selectorIdx > 0, 'Free Reading modal must use ReadingBookSelector');
    assert.ok(startCtaIdx > selectorIdx, 'Primary CTA must appear directly below book selector');
    assert.ok(summaryIdx > startCtaIdx, 'Reward summary must appear below primary CTA');
    assert.ok(accordionIdx > summaryIdx, 'Collapsible 8 milestones must appear after summary');
    assert.match(modalSlice, /aria-expanded=\{freeReadingMilestonesOpen\}/);
  });

  it('routes Journey shortcuts and compact Roulette into the standardized ReadingBookSelector flows', () => {
    const mobileHudSrc = readSrc('src/components/journey/JourneyMobileHud.tsx');
    const sidePanelSrc = readSrc('src/components/JourneySidePanel.tsx');
    const boardSrc = readSrc('src/components/BoardView.tsx');

    assert.match(mobileHudSrc, /onOpenFreeReading/);
    assert.match(mobileHudSrc, /onOpenRoulette/);
    assert.match(sidePanelSrc, /onOpenFreeReading/);
    assert.match(sidePanelSrc, /onOpenRoulette/);
    assert.match(boardSrc, /onOpenFullRoulette/);
  });

  it('filters and prioritizes selectable books (reading first by updatedAt, then want_to_read, then paused, excluding completed)', () => {
    let state = createDefaultSaveData('player-selectable');
    state = addBook(state, {
      title: 'Livro Concluído',
      author: 'Autora 1',
      genre: 'Fantasia',
      totalPages: 200,
      status: 'completed',
      personalReward: '',
    });
    state = addBook(state, {
      title: 'Quero Ler',
      author: 'Autora 2',
      genre: 'Contos',
      totalPages: 150,
      status: 'want_to_read',
      personalReward: '',
    });
    state = addBook(state, {
      title: 'Pausado',
      author: 'Autora 3',
      genre: 'Crônicas',
      totalPages: 180,
      status: 'paused',
      personalReward: '',
    });
    state = addBook(state, {
      title: 'Lendo Antigo',
      author: 'Autora 4',
      genre: 'Ficção',
      totalPages: 300,
      status: 'reading',
      personalReward: '',
    });
    state = addBook(state, {
      title: 'Lendo Recente Sem Capa',
      author: 'Autora 5',
      genre: 'Acadêmicos',
      totalPages: 260,
      status: 'reading',
      personalReward: '',
    });

    const readingOld = state.books.find((b) => b.title === 'Lendo Antigo')!;
    const readingNew = state.books.find((b) => b.title === 'Lendo Recente Sem Capa')!;
    const pausedBook = state.books.find((b) => b.title === 'Pausado')!;
    const wantBook = state.books.find((b) => b.title === 'Quero Ler')!;

    state = {
      ...state,
      books: state.books.map((b) => {
        if (b.id === readingOld.id) return { ...b, updatedAt: '2026-01-10T10:00:00.000Z' };
        if (b.id === readingNew.id) return { ...b, updatedAt: '2026-03-10T10:00:00.000Z', coverUrl: undefined };
        if (b.id === pausedBook.id) return { ...b, updatedAt: '2026-02-20T10:00:00.000Z' };
        if (b.id === wantBook.id) return { ...b, updatedAt: '2026-02-01T10:00:00.000Z' };
        return b;
      }),
    };

    const selectable = getSelectableBooksForSession(state.books);
    assert.equal(selectable.length, 4);
    assert.equal(selectable.some((b) => b.status === 'completed'), false);
    assert.equal(selectable[0].id, readingNew.id);
    assert.equal(selectable[1].id, readingOld.id);
    assert.equal(selectable[2].id, wantBook.id);
    assert.equal(selectable[3].id, pausedBook.id);

    // Book without cover still pre-selects properly as default
    assert.equal(pickDefaultBookIdForSession(state.books, null), readingNew.id);
    // Empty library cleanly defaults to '' (Sem livro vinculado)
    assert.equal(pickDefaultBookIdForSession([], null), '');
    assert.deepEqual(getSelectableBooksForSession([]), []);
  });

  it('preserves drawn Roulette mission, duration, and reward when changing or clearing book before starting', () => {
    let state = createDefaultSaveData('player-roulette-book');
    state = addBook(state, {
      title: 'Duna',
      author: 'Frank Herbert',
      genre: 'Ficção Científica',
      totalPages: 680,
      status: 'reading',
      personalReward: '',
    });
    state = addBook(state, {
      title: 'Contos da Montanha',
      author: 'Autor Local',
      genre: 'Contos',
      totalPages: 140,
      status: 'want_to_read',
      personalReward: '',
    });
    const bookA = state.books[0];
    const bookB = state.books[1];

    const spun = spinMissionRoulette(state);
    state = spun.nextState;
    const originalMission = { ...state.activeMission! };
    assert.equal(originalMission.status, 'ready');

    // Assign Book A
    state = assignBookToActiveMission(state, bookA.id);
    assert.equal(state.activeMission?.bookId, bookA.id);
    assert.equal(state.activeMission?.id, originalMission.id);
    assert.equal(state.activeMission?.category, originalMission.category);
    assert.equal(state.activeMission?.title, originalMission.title);
    assert.equal(state.activeMission?.prompt, originalMission.prompt);
    assert.equal(state.activeMission?.durationMinutes, originalMission.durationMinutes);
    assert.equal(state.activeMission?.rewardSteps, originalMission.rewardSteps);
    assert.equal(state.activeMission?.status, 'ready');

    // Switch to Book B -> never alters mission/duration/reward or re-spins
    state = assignBookToActiveMission(state, bookB.id);
    assert.equal(state.activeMission?.bookId, bookB.id);
    assert.equal(state.activeMission?.id, originalMission.id);
    assert.equal(state.activeMission?.durationMinutes, originalMission.durationMinutes);
    assert.equal(state.activeMission?.rewardSteps, originalMission.rewardSteps);
    assert.equal(state.activeMission?.status, 'ready');

    // Clear linked book ("Sem livro vinculado") and start Roulette session without book
    state = assignBookToActiveMission(state, undefined);
    assert.equal(state.activeMission?.bookId, undefined);
    assert.equal(state.activeMission?.id, originalMission.id);
    assert.equal(state.activeMission?.durationMinutes, originalMission.durationMinutes);
    assert.equal(state.activeMission?.rewardSteps, originalMission.rewardSteps);

    const t0 = 1_740_000_000_000;
    state = startOrResumeMission(state, undefined, t0);
    assert.equal(state.activeMission?.status, 'running');
    assert.equal(state.activeMission?.bookId, undefined);
    assert.equal(state.activeMission?.id, originalMission.id);
    assert.equal(state.activeMission?.durationMinutes, originalMission.durationMinutes);
    assert.equal(state.activeMission?.rewardSteps, originalMission.rewardSteps);

    // Pause, swap book while paused, simulate reload, and resume without restarting timer
    state = pauseActiveMission(state, t0 + 3 * 60_000);
    state = assignBookToActiveMission(state, bookA.id);
    const reloaded: GameSaveData = JSON.parse(JSON.stringify(state));
    assert.equal(reloaded.activeMission?.status, 'paused');
    assert.equal(reloaded.activeMission?.bookId, bookA.id);
    assert.equal(
      computeMissionElapsedMs(reloaded.activeMission!, t0 + 10 * 60_000),
      3 * 60_000
    );

    const resumed = startOrResumeMission(reloaded, bookA.id, t0 + 10 * 60_000);
    assert.equal(resumed.activeMission?.status, 'running');
    assert.equal(resumed.activeMission?.bookId, bookA.id);
    assert.equal(
      computeMissionElapsedMs(resumed.activeMission!, t0 + 12 * 60_000),
      5 * 60_000
    );
  });

  it('enforces cleaner Roulette slices (minutes + steps, no percentages or probabilities box), <10 min discard confirmation copy, and Bingo zero-+0 copy', () => {
    const rouletteSrc = readSrc('src/components/RouletteWheel.tsx');
    const readingModeSrc = readSrc('src/components/ReadingModeView.tsx');
    const timerSrc = readSrc('src/components/TimerView.tsx');
    const appSrc = readSrc('src/App.tsx');
    const bingoSrc = readSrc('src/components/BingoView.tsx');
    const journeySrc = readSrc('src/components/JourneyView.tsx');

    // Roulette slices show minutes & steps, never percentage labels or probabilities box
    assert.match(rouletteSrc, /\{cat\.durationMinutes\} min · \+\{cat\.rewardSteps\}/);
    assert.equal(rouletteSrc.includes('{cat.weight}%'), false);
    assert.equal(rouletteSrc.includes('Probabilidades e recompensas'), false);

    // Exact confirmation warning before discarding sessions < 10 min
    const expectedWarning =
      'Sessões com menos de 10 minutos não são registradas no histórico nem pontuam no Bingo. Deseja descartar esta sessão ou continuar lendo?';
    assert.equal(readingModeSrc.includes(expectedWarning), true);
    assert.equal(timerSrc.includes(expectedWarning), true);
    assert.equal(appSrc.includes('tempo é registrado normalmente (+0 casas)'), false);

    // Bingo UI never displays "+0 casas" and stays dynamically bound to coin rewards
    const missionCompleteSrc = readSrc('src/components/MissionCompleteModal.tsx');
    const gameEngineSrc = readSrc('src/engine/gameEngine.ts');
    assert.equal(bingoSrc.includes('+0 casas'), false);
    assert.equal(journeySrc.includes('(+{GAME_CONFIG.bingoRewards.cellSteps} casas)'), false);
    assert.equal(missionCompleteSrc.includes('linha +2 casas · cartela +5'), false);
    assert.equal(missionCompleteSrc.includes('COIN_REWARDS_CONFIG.bingoLineCoins'), true);
    assert.equal(missionCompleteSrc.includes('COIN_REWARDS_CONFIG.bingoFullCardCoins'), true);
    assert.equal(gameEngineSrc.includes('Abra a cartela de Bingo para carimbar (+2 casas).'), false);
  });
});



