import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  addBook,
  completeBookWithDetails,
  completeOnboarding,
  createDefaultSaveData,
  mergeLocalAndCloudSaves,
  migrateSaveData,
  updateBook,
} from '@/src/engine/gameEngine';
import { computeReadingStreak } from '@/src/engine/readingStreak';
import {
  applyPreLoginReadingDraftToSave,
  clearPreLoginReadingDraft,
  createPreLoginReadingDraft,
  loadPreLoginReadingDraft,
  PRE_LOGIN_READING_DRAFT_STORAGE_KEY,
  savePreLoginReadingDraft,
} from '@/src/engine/preLoginReadingDraft';
import {
  createDefaultCoinWallet,
  reconcileCoinWalletWithSave,
} from '@/src/engine/coinEconomy';
import { sanitizeGameSaveForCloud } from '@/src/firebase/payloadSanitizer';
import {
  buildInitialGoogleAccountSave,
  ensureAutoOnboardedGoogleSave,
} from '@/src/firebase/cloudSync';
import { OnboardingView } from '../OnboardingView';
import { BookDetailSheet } from '../library/BookDetailSheet';

describe('Library Add Book modal layering, historical Lido status & 3-path Entry flow', () => {
  const librarySource = readFileSync(
    resolve(process.cwd(), 'src/components/LibraryView.tsx'),
    'utf8'
  );
  const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');

  it('isolates the green Add Book modal header outside the scrollable form container', () => {
    assert.match(
      librarySource,
      /data-testid="add-book-modal-panel"[\s\S]*flex flex-col overflow-hidden/
    );
    assert.match(
      librarySource,
      /data-testid="add-book-modal-header"[\s\S]*shrink-0 relative z-20[\s\S]*bg-\[#145338\]/
    );
    assert.match(
      librarySource,
      /data-testid="add-book-modal-body"[\s\S]*flex-1 min-h-0 overflow-y-auto/
    );
    assert.match(
      librarySource,
      /<option value="completed">Lido \(acervo histórico\)<\/option>/
    );
    assert.match(
      librarySource,
      /entram no seu acervo histórico e não geram moedas, XP ou avanço no tabuleiro\./
    );
  });

  it('registers a historical Lido book with zero coins, board steps, trophies, bingo prompts, or celebrations while preserving 19-key GameSaveData v6', () => {
    const initial = createDefaultSaveData('reader_hist_1');
    const afterAdd = addBook(initial, {
      title: 'Grande Sertão: Veredas',
      author: 'João Guimarães Rosa',
      genre: 'Literatura',
      totalPages: 480,
      status: 'completed',
      personalReward: 'Café especial',
      rating: 5,
      sharedWithClub: false,
    });

    assert.equal(afterAdd.books.length, 1);
    const book = afterAdd.books[0];
    assert.equal(book.status, 'completed');
    assert.equal(book.currentPage, 480);
    assert.equal(book.maxPageReached, 480);
    assert.equal(book.historicalArchive, true);
    assert.equal(book.completionRewardClaimed, false);
    assert.equal(book.personalReward, '');
    assert.ok(book.completedAt);

    // Zero gamification impact (steps, ledger, trophies, bingo cells, coins)
    assert.equal(afterAdd.board.totalSteps, 0);
    assert.equal(afterAdd.board.currentTile, 1);
    assert.equal(afterAdd.rewardLedger.length, 0);
    assert.equal(afterAdd.personalRewards.length, 0);
    assert.equal(afterAdd.unlockedTrophies.length, 0);
    assert.equal(
      afterAdd.bingo.cells.filter((c) => c.eligible || c.marked).length,
      0
    );

    const coinCheck = reconcileCoinWalletWithSave({
      wallet: createDefaultCoinWallet('reader_hist_1'),
      saveData: afterAdd,
      timeZone: 'America/Sao_Paulo',
    });
    assert.equal(coinCheck.coinsEarnedDelta, 0);
    assert.equal(coinCheck.nextWallet.balance, 0);
    assert.equal(coinCheck.nextWallet.totalEarned, 0);

    // Trying to complete it again grants zero rewards and no celebration
    const completeAttempt = completeBookWithDetails(afterAdd, book.id);
    assert.equal(completeAttempt.celebration, null);
    assert.equal(completeAttempt.nextState.board.totalSteps, 0);

    // Editing metadata or attempting status/page downgrade keeps it safely completed with zero rewards
    const afterEdit = updateBook(afterAdd, book.id, {
      status: 'reading',
      currentPage: 50,
      rating: 4,
    });
    assert.equal(afterEdit.books[0].status, 'completed');
    assert.equal(afterEdit.books[0].currentPage, 480);
    assert.equal(afterEdit.books[0].rating, 4);
    assert.equal(afterEdit.board.totalSteps, 0);

    const coinCheckAfterEdit = reconcileCoinWalletWithSave({
      wallet: createDefaultCoinWallet('reader_hist_1'),
      saveData: afterEdit,
      timeZone: 'America/Sao_Paulo',
    });
    assert.equal(coinCheckAfterEdit.nextWallet.totalEarned, 0);

    // Preserved cleanly through migration, cloud merge, and Firestore v6 sanitizer (19 keys)
    const migrated = migrateSaveData(afterEdit, 'reader_hist_1');
    assert.equal(migrated.books[0].historicalArchive, true);

    const merged = mergeLocalAndCloudSaves(
      createDefaultSaveData('reader_hist_1'),
      afterEdit,
      'reader_hist_1'
    );
    assert.equal(merged.books[0].historicalArchive, true);

    const sanitized = sanitizeGameSaveForCloud(afterEdit, 'reader_hist_1');
    assert.equal(Object.keys(sanitized).length, 19);
    assert.equal(sanitized.version, 6);
    assert.equal(sanitized.books[0].historicalArchive, true);

    // BookDetailSheet renders the historical archive notice instead of "+6 casas"
    const sheetHtml = renderToStaticMarkup(
      React.createElement(BookDetailSheet, {
        book: afterAdd.books[0],
        allBooks: afterAdd.books,
        epicMissions: [],
        missionHistory: [],
        activeMission: null,
        personalRewards: [],
        rewardLedger: [],
        adventureLog: afterAdd.adventureLog,
        isReadingLocked: false,
        onClose: () => {},
        onUpdateBook: () => {},
        onCompleteBook: () => {},
        onDeleteBook: () => {},
      })
    );
    assert.match(sheetHtml, /Acervo histórico · Livro já lido/);
    assert.doesNotMatch(sheetHtml, /Terminou esta leitura\?/);
  });

  it('renders OnboardingView with minimalist welcome screen, collapsible local-mode info, and Primeiro acesso flow', () => {
    const welcomeHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: null,
        onSignInGoogle: () => {},
        onComplete: () => {},
      })
    );

    assert.match(welcomeHtml, /data-testid="entry-welcome-screen"/);
    assert.match(welcomeHtml, /Iniciar aventura/);
    assert.match(welcomeHtml, /Entrar com Google/);
    assert.match(welcomeHtml, /Entrar no modo local/);
    assert.match(welcomeHtml, /O que é o modo local\?/);
    assert.match(welcomeHtml, /aria-expanded="false"/);
    assert.doesNotMatch(welcomeHtml, /data-testid="local-mode-info-panel"/);
    assert.match(welcomeHtml, /Primeiro acesso/);
    assert.match(welcomeHtml, /Privacidade &amp; Beta/);

    // Minimalist order: Entrar com Google -> Entrar no modo local -> O que é o modo local? -> Primeiro acesso
    const idxGoogle = welcomeHtml.indexOf('data-testid="entry-action-google-signin"');
    const idxLocal = welcomeHtml.indexOf('data-testid="entry-action-local-mode"');
    const idxInfo = welcomeHtml.indexOf('data-testid="local-mode-info-toggle"');
    const idxFirstAccess = welcomeHtml.indexOf('data-testid="entry-action-create-account"');
    assert.ok(
      idxGoogle >= 0 &&
        idxGoogle < idxLocal &&
        idxLocal < idxInfo &&
        idxInfo < idxFirstAccess,
      'Expected clean vertical order: Google -> Local -> Local info toggle -> Primeiro acesso'
    );

    // No heavy legacy stacked card copy and character setup is NOT mixed into welcome screen
    assert.doesNotMatch(welcomeHtml, /Já tenho conta/);
    assert.doesNotMatch(welcomeHtml, /Primeira vez por aqui\?/);
    assert.doesNotMatch(welcomeHtml, /02\. Escolha seu Personagem/);

    // Guided create-account stage (reached via Primeiro acesso)
    const createHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: null,
        initialStage: 'create_account',
        onSignInGoogle: () => {},
        onComplete: () => {},
      })
    );
    assert.match(createHtml, /data-testid="entry-create-account-screen"/);
    assert.match(createHtml, /Criar conta com Google/);
    assert.match(createHtml, /Criar perfil no modo local/);

    // Existing local save resume option on welcome screen
    const localResumeHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: null,
        hasExistingLocalSave: true,
        existingLocalPlayerName: 'Clara',
        onSignInGoogle: () => {},
        onContinueLocal: () => {},
        onComplete: () => {},
      })
    );
    assert.match(localResumeHtml, /Continuar no modo local/);
    assert.match(localResumeHtml, /Clara/);

    // Direct Google login NEVER opens intermediate Explorer Setup ("01. Ficha do Explorador")
    const directGoogleHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: {
          uid: 'uid_new_reader',
          displayName: 'Helena',
          email: 'helena@example.com',
          photoURL: null,
          emailVerified: true,
        },
        cloudConnecting: true,
        allowGoogleSetup: false,
        onSignInGoogle: () => {},
        onSignOutGoogle: () => {},
        onComplete: () => {},
      })
    );
    assert.match(directGoogleHtml, /data-testid="entry-welcome-screen"/);
    assert.match(directGoogleHtml, /Entrando\.\.\./);
    assert.doesNotMatch(directGoogleHtml, /01\. Ficha do Explorador/);
    assert.doesNotMatch(
      directGoogleHtml,
      /Complete sua ficha abaixo para salvar na nuvem/
    );

    // Explorer & Character setup appears ONLY when explicitly requested via Primeiro acesso
    const setupHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: {
          uid: 'uid_new_reader',
          displayName: 'Helena',
          email: 'helena@example.com',
          photoURL: null,
          emailVerified: true,
        },
        allowGoogleSetup: true,
        cloudConnecting: false,
        onSignOutGoogle: () => {},
        onComplete: () => {},
      })
    );
    assert.match(setupHtml, /data-testid="onboarding-setup-form"/);
    assert.match(setupHtml, /01\. Ficha do Explorador/);
    assert.match(setupHtml, /02\. Escolha seu Personagem/);
    assert.match(setupHtml, /Trocar conta/);

    // Brand-new Google account auto-onboards with displayName (or 'Explorador') & v6 19-key schema
    const autoNamed = buildInitialGoogleAccountSave({
      uid: 'uid_new_google_1',
      displayName: 'Helena Silva',
    });
    assert.equal(autoNamed.onboarded, true);
    assert.equal(autoNamed.version, 6);
    assert.equal(Object.keys(sanitizeGameSaveForCloud(autoNamed, 'uid_new_google_1')).length, 19);
    assert.equal(autoNamed.profile.name, 'Helena Silva');
    assert.equal(autoNamed.profile.pawnId, 'owl');

    const autoFallback = buildInitialGoogleAccountSave({
      uid: 'uid_new_google_2',
      displayName: '   ',
    });
    assert.equal(autoFallback.onboarded, true);
    assert.equal(autoFallback.profile.name, 'Explorador');

    // Legacy non-onboarded Google cloud save also auto-completes on direct sign-in
    const legacyEmpty = createDefaultSaveData('uid_legacy_google');
    assert.equal(legacyEmpty.onboarded, false);
    const ensured = ensureAutoOnboardedGoogleSave(legacyEmpty, {
      uid: 'uid_legacy_google',
      displayName: 'Mateus',
    });
    assert.equal(ensured.didAutoOnboard, true);
    assert.equal(ensured.saveData.onboarded, true);
    assert.equal(ensured.saveData.profile.name, 'Mateus');
    assert.equal(
      Object.keys(sanitizeGameSaveForCloud(ensured.saveData, 'uid_legacy_google')).length,
      19
    );

    // Logout in App.tsx cleanly activates the entry gate
    assert.match(appSource, /await signOutFromGoogle\(\);\s*setShowEntryGate\(true\);/);
  });

  it('shows the immediate pre-login reading timer only for fresh visitors and places Google/Local entry actions right below it', () => {
    const freshHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: null,
        hasExistingLocalSave: false,
        hasPendingClubInvite: false,
        onSignInGoogle: () => {},
        onComplete: () => {},
      })
    );

    assert.match(freshHtml, /data-testid="entry-instant-timer"/);
    assert.match(freshHtml, /data-testid="entry-timer-mode-goal10"/);
    assert.match(freshHtml, /data-testid="entry-timer-mode-free"/);
    assert.match(freshHtml, /Meta de 10 min/);
    assert.match(freshHtml, /Leitura Livre/);
    assert.match(freshHtml, /data-testid="entry-timer-book-input"/);
    assert.match(freshHtml, /Livro em leitura \(opcional\)/);
    assert.match(freshHtml, /data-testid="entry-timer-start-btn"/);
    assert.match(freshHtml, /Iniciar leitura agora/);
    assert.match(freshHtml, /10 min por dia alimentam sua ofensiva, a trilha no mapa e clubes/);

    // Timer appears above Google & Local entry actions
    const idxTimer = freshHtml.indexOf('data-testid="entry-instant-timer"');
    const idxGoogle = freshHtml.indexOf('data-testid="entry-action-google-signin"');
    const idxLocal = freshHtml.indexOf('data-testid="entry-action-local-mode"');
    assert.ok(
      idxTimer >= 0 && idxTimer < idxGoogle && idxGoogle < idxLocal,
      'Expected immediate timer above Google and Local entry actions'
    );

    // Hidden for returning local saves
    const returningLocalHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: null,
        hasExistingLocalSave: true,
        existingLocalPlayerName: 'Clara',
        onSignInGoogle: () => {},
        onContinueLocal: () => {},
        onComplete: () => {},
      })
    );
    assert.doesNotMatch(returningLocalHtml, /data-testid="entry-instant-timer"/);

    // Hidden for direct pending club invite flow
    const pendingInviteHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: null,
        hasExistingLocalSave: false,
        hasPendingClubInvite: true,
        onSignInGoogle: () => {},
        onComplete: () => {},
      })
    );
    assert.doesNotMatch(pendingInviteHtml, /data-testid="entry-instant-timer"/);

    // Hidden for authenticated / connecting Google users
    const cloudUserHtml = renderToStaticMarkup(
      React.createElement(OnboardingView, {
        cloudUser: {
          uid: 'uid_signed_in',
          displayName: 'Marina',
          email: 'marina@example.com',
          photoURL: null,
          emailVerified: true,
        },
        cloudConnecting: true,
        allowGoogleSetup: false,
        onSignInGoogle: () => {},
        onComplete: () => {},
      })
    );
    assert.doesNotMatch(cloudUserHtml, /data-testid="entry-instant-timer"/);
  });

  it('persists pre-login reading draft in an isolated storage key and imports it idempotently on Google or Local entry while preserving 19-key GameSaveData v6', () => {
    const memoryStore = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => memoryStore.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memoryStore.set(key, value);
      },
      removeItem: (key: string) => {
        memoryStore.delete(key);
      },
    };

    const nowMs = Date.UTC(2026, 6, 15, 15, 0, 0);
    const tenMinDraft = createPreLoginReadingDraft({
      id: 'pre_test_10m',
      mode: 'goal_10',
      bookTitle: 'O Hobbit',
      startedAtMs: nowMs - 10 * 60 * 1000,
      completedAtMs: nowMs,
      effectiveElapsedMs: 10 * 60 * 1000,
      pauseCount: 0,
      timeZone: 'America/Sao_Paulo',
    });

    assert.equal(savePreLoginReadingDraft(tenMinDraft, fakeStorage), true);
    assert.ok(memoryStore.has(PRE_LOGIN_READING_DRAFT_STORAGE_KEY));

    const loaded = loadPreLoginReadingDraft(fakeStorage);
    assert.ok(loaded);
    assert.equal(loaded.id, 'pre_test_10m');
    assert.equal(loaded.bookTitle, 'O Hobbit');
    assert.equal(loaded.effectiveElapsedMs, 600_000);

    // Path 1: Local Mode onboarding + import
    const localBase = completeOnboarding(createDefaultSaveData('local_reader'), {
      name: 'Lucas',
      readerTitle: 'Viajante de Histórias',
      pawnId: 'owl',
    });
    const localImported = applyPreLoginReadingDraftToSave(localBase, loaded, {
      nowMs,
      timeZone: 'America/Sao_Paulo',
    });
    assert.equal(localImported.applied, true);
    assert.equal(localImported.qualifiedForStreak, true);
    assert.equal(localImported.stepsAwarded, 1);
    assert.equal(localImported.bookAdded, true);
    assert.equal(localImported.nextState.missionHistory.length, 1);
    assert.equal(localImported.nextState.board.totalSteps, 1);
    assert.equal(localImported.nextState.books.length, 1);
    assert.equal(localImported.nextState.books[0].title, 'O Hobbit');

    const localStreak = computeReadingStreak({
      missionHistory: localImported.nextState.missionHistory,
      nowMs,
      timeZone: 'America/Sao_Paulo',
    });
    assert.equal(localStreak.currentStreak, 1);

    // Exact 19-key GameSaveData v6 preserved
    const sanitizedLocal = sanitizeGameSaveForCloud(
      localImported.nextState,
      'local_reader'
    );
    assert.equal(Object.keys(sanitizedLocal).length, 19);
    assert.equal(sanitizedLocal.version, 6);

    // Strict idempotency: re-applying the exact same draft is a no-op
    const localReapply = applyPreLoginReadingDraftToSave(
      localImported.nextState,
      loaded,
      { nowMs, timeZone: 'America/Sao_Paulo' }
    );
    assert.equal(localReapply.applied, false);
    assert.equal(localReapply.stepsAwarded, 0);
    assert.equal(localReapply.nextState.missionHistory.length, 1);
    assert.equal(localReapply.nextState.board.totalSteps, 1);
    assert.equal(localReapply.nextState.books.length, 1);

    // Path 2: Google direct sign-in auto-onboard + import
    const googleBase = buildInitialGoogleAccountSave({
      uid: 'uid_google_timer_1',
      displayName: 'Sofia',
    });
    const googleImported = applyPreLoginReadingDraftToSave(googleBase, loaded, {
      nowMs,
      timeZone: 'America/Sao_Paulo',
    });
    assert.equal(googleImported.applied, true);
    assert.equal(googleImported.qualifiedForStreak, true);
    assert.equal(googleImported.stepsAwarded, 1);
    assert.equal(
      Object.keys(
        sanitizeGameSaveForCloud(googleImported.nextState, 'uid_google_timer_1')
      ).length,
      19
    );

    // Path 3: Sub-10-min session obeys strict 10-min rule (0 steps, 0 fake streak, still logged)
    const shortDraft = createPreLoginReadingDraft({
      id: 'pre_test_3m',
      mode: 'free_reading',
      bookTitle: 'Dom Casmurro',
      startedAtMs: nowMs - 3 * 60 * 1000,
      completedAtMs: nowMs,
      effectiveElapsedMs: 3 * 60 * 1000,
      timeZone: 'America/Sao_Paulo',
    });
    const shortImported = applyPreLoginReadingDraftToSave(
      createDefaultSaveData('local_short'),
      shortDraft,
      { nowMs, timeZone: 'America/Sao_Paulo' }
    );
    assert.equal(shortImported.applied, true);
    assert.equal(shortImported.qualifiedForStreak, false);
    assert.equal(shortImported.stepsAwarded, 0);
    assert.equal(shortImported.nextState.board.totalSteps, 0);
    assert.equal(shortImported.nextState.missionHistory.length, 0);
    assert.equal(shortImported.nextState.books[0].title, 'Dom Casmurro');
    assert.equal(
      shortImported.nextState.adventureLog[0].title,
      'Leitura inicial registrada'
    );
    assert.equal(
      computeReadingStreak({
        missionHistory: shortImported.nextState.missionHistory,
        nowMs,
        timeZone: 'America/Sao_Paulo',
      }).currentStreak,
      0
    );
    // Idempotent for sub-10-min too
    const shortReapply = applyPreLoginReadingDraftToSave(
      shortImported.nextState,
      shortDraft,
      { nowMs, timeZone: 'America/Sao_Paulo' }
    );
    assert.equal(shortReapply.applied, false);

    // Clear removes isolated key cleanly
    clearPreLoginReadingDraft(fakeStorage);
    assert.equal(loadPreLoginReadingDraft(fakeStorage), null);

    // App.tsx wires pre-login draft consumption cleanly while preserving invites & conflict modal
    assert.match(appSource, /applyPreLoginReadingDraftToSave/);
    assert.match(appSource, /clearPreLoginReadingDraft/);
    assert.match(appSource, /CloudConflictModal/);
  });
});
