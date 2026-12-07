import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BOARD_CHALLENGE_CHESTS, BOARD_TILES } from '../../config/boardConfig';
import {
  createDefaultCoinWallet,
  evaluateChallengeChestStatus,
} from '../../engine/coinEconomy';
import { createDefaultSaveData } from '../../engine/gameEngine';
import {
  ChallengeChestConnector,
  ChallengeChestModal,
} from '../journey/ChallengeChestNode';
import {
  TerritoryAtmosphereBackdrop,
  getTerritoryAtmosphereTheme,
} from '../journey/TerritoryAtmosphereBackdrop';
import {
  CurrentTileActionPopover,
  closeCurrentTilePopoverOnAction,
  closeCurrentTilePopoverOnOutsideClick,
  computePopoverAnchorMetrics,
  createInitialCurrentTilePopoverState,
  toggleCurrentTilePopoverState,
} from '../journey/CurrentTileActionPopover';
import {
  clearProgrammaticScrollGuardOnUserIntent,
  computeJourneyHudTopClearancePx,
  createInitialJourneyHudRevealState,
  evaluateJourneyHudOnScroll,
  isCurrentTileAwayFromViewport,
  resetJourneyHudForEntryFocus,
  resolveJourneyEntryScrollBehavior,
  shouldAutoFocusPlayerOnJourneyEntry,
  shouldShowBoardReadingActions,
} from '../journey/journeyViewportBehavior';
import {
  TERRITORY_TILE_SHAPES,
  TERRITORY_TILE_SHAPE_VARIANTS,
  TERRITORY_TILE_TONES,
  TRAIL_TILE_SIZES,
  getTerritoryTileShape,
  getTrailTileSizeSpec,
  resolveNormalTileToneColors,
  resolveTrailTileRole,
  resolveTrailTileVisual,
} from '../journey/territoryTileShapes';
import { JourneyView } from '../JourneyView';

test('ProfileView relocated Clube/Ritmo/Desafios/Coleções shortcuts bar prevents overflowing or colliding labels across viewports and is absent from ClubView', () => {
  const clubViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ClubView.tsx'),
    'utf8'
  );
  const profileViewSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProfileView.tsx'),
    'utf8'
  );
  assert.doesNotMatch(clubViewSrc, /data-testid="club-section-tablist"/);
  assert.doesNotMatch(clubViewSrc, /data-testid="club-nav-overview"/);
  assert.doesNotMatch(clubViewSrc, /data-testid="club-nav-rhythm"/);
  assert.doesNotMatch(clubViewSrc, /data-testid="club-nav-challenges"/);
  assert.doesNotMatch(clubViewSrc, /data-testid="club-nav-collections"/);

  assert.match(profileViewSrc, /data-testid="profile-shortcuts-section"/);
  assert.match(profileViewSrc, /data-testid="profile-shortcuts-grid"/);
  assert.doesNotMatch(profileViewSrc, /lg:grid-cols-6/);
  assert.match(profileViewSrc, /grid grid-cols-2 sm:grid-cols-4 gap-2/);
  assert.match(profileViewSrc, /data-testid="profile-shortcut-club"/);
  assert.match(profileViewSrc, /data-testid="profile-shortcut-rhythm"/);
  assert.match(profileViewSrc, /data-testid="profile-shortcut-challenges"/);
  assert.match(profileViewSrc, /data-testid="profile-shortcut-collections"/);
  assert.match(profileViewSrc, /truncate whitespace-nowrap/);
});

test('JourneyMobileHud removes top shortcut indicator bar and keeps only compact sticky return-to-character strip', () => {
  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/journey/JourneyMobileHud.tsx'),
    'utf8'
  );
  assert.match(hudSrc, /data-testid="journey-sticky-hud"/);
  assert.match(hudSrc, /data-testid="journey-return-strip"/);
  assert.match(hudSrc, /data-testid="journey-return-to-pawn-button"/);
  assert.match(hudSrc, /sticky z-30 bg-\[#FAF5E8\]/);
  assert.match(hudSrc, /lg:top-0/);
  assert.doesNotMatch(hudSrc, /lg:static/);

  // Top 6-shortcut indicator strip is removed from the Ler board HUD
  assert.doesNotMatch(hudSrc, /aria-label="Indicadores rápidos da Jornada"/);
  assert.doesNotMatch(hudSrc, /grid-cols-6/);

  // Compact character avatar + return shortcut lives inside the sticky wrapper
  const stickyIdx = hudSrc.indexOf('data-testid="journey-sticky-hud"');
  const returnSectionIdx = hudSrc.indexOf(
    'aria-label="Retornar à posição atual na Jornada"'
  );
  const avatarIdx = hudSrc.indexOf('<PawnAvatar');
  assert.ok(stickyIdx > 0 && returnSectionIdx > stickyIdx && avatarIdx > returnSectionIdx);
});

test('CurrentTileActionPopover starts collapsed (clean trail), toggles on click, and closes on outside click or action', () => {
  // 1. Initial state is collapsed so the trail stays clean by default
  const initial = createInitialCurrentTilePopoverState();
  assert.equal(initial.isOpen, false);

  // 2. Clicking current tile / own pawn opens the popover
  const opened = toggleCurrentTilePopoverState(initial, { isReadingMode: false });
  assert.equal(opened.isOpen, true);

  // 3. Clicking inside the popover or on the trigger keeps outside-click handler from prematurely closing
  const stayInside = closeCurrentTilePopoverOnOutsideClick(opened, {
    isInsidePopover: true,
    isCurrentTileTrigger: false,
  });
  assert.equal(stayInside.isOpen, true);

  const stayTrigger = closeCurrentTilePopoverOnOutsideClick(opened, {
    isInsidePopover: false,
    isCurrentTileTrigger: true,
  });
  assert.equal(stayTrigger.isOpen, true);

  // 4. Clicking outside on the board closes the popover
  const closedOutside = closeCurrentTilePopoverOnOutsideClick(opened, {
    isInsidePopover: false,
    isCurrentTileTrigger: false,
  });
  assert.equal(closedOutside.isOpen, false);

  // 5. Clicking current tile again toggles back to closed
  const reopened = toggleCurrentTilePopoverState(closedOutside, {
    isReadingMode: false,
  });
  assert.equal(reopened.isOpen, true);
  const closedByRetap = toggleCurrentTilePopoverState(reopened, {
    isReadingMode: false,
  });
  assert.equal(closedByRetap.isOpen, false);

  // 6. Triggering an action (Girar Roleta / Leitura Livre) closes the popover
  const closedByAction = closeCurrentTilePopoverOnAction(reopened);
  assert.equal(closedByAction.isOpen, false);

  // 7. Reading Mode prevents opening
  const blockedInReadingMode = toggleCurrentTilePopoverState(initial, {
    isReadingMode: true,
  });
  assert.equal(blockedInReadingMode.isOpen, false);

  // 8. Responsive anchor clamping stays safe across left/center/right trail nodes
  const leftAnchor = computePopoverAnchorMetrics(26);
  const rightAnchor = computePopoverAnchorMetrics(74);
  const extremeAnchor = computePopoverAnchorMetrics(5);
  assert.equal(leftAnchor.arrowLeftPct, 26);
  assert.equal(rightAnchor.arrowLeftPct, 74);
  assert.equal(extremeAnchor.arrowLeftPct, 18);
  assert.match(leftAnchor.cardLeftCss, /^clamp\(/);
});

test('JourneyView removes pawn click action popover, shrinks current tile for pawn+pedestal prominence, and renders compact overlaid reading buttons', () => {
  const save = createDefaultSaveData('tester-popover');
  save.board.currentTile = 64;
  save.board.totalSteps = 63;

  const noop = () => undefined;
  const html = renderToStaticMarkup(
    React.createElement(JourneyView, {
      saveData: save,
      formattedTimer: null,
      settledSteps: 63,
      settledTile: 64,
      onBoardSettled: noop,
      onNavigate: noop,
      onOpenRoulette: noop,
      onOpenFreeReading: noop,
      onOpenChronicle: noop,
      onDismissEvent: noop,
      onMarkBingoCell: () => ({
        stepsEarned: 0,
        newLinesCount: 0,
        completedFullCard: false,
      }),
      onSaveChallengeForLater: noop,
      onIgnoreChallengeOffer: noop,
      onDismissChallengeOffer: noop,
      onToggleClaimReward: noop,
    })
  );

  // Trail is clean: NO action popover and NO popover trigger attributes on the pawn or current tile
  assert.doesNotMatch(html, /data-testid="current-tile-actions-popover"/);
  assert.doesNotMatch(html, /data-current-tile-trigger="true"/);
  assert.doesNotMatch(html, /aria-controls="current-tile-actions-popover"/);

  // Compact return bar (Casa 64/160 + return button) stays collapsed while viewing current tile
  assert.match(html, /Casa 64\/160/);
  assert.match(html, /Centralizar na Casa 64/);

  // Current tile node uses reduced compact themed token (42px hit / 40px visual) to highlight the mascot and pedestal while keeping tile number legible
  assert.match(
    html,
    /data-testid="current-tile-node"[^>]*data-current-tile-size="compact"[^>]*data-territory-id="2"[^>]*data-tile-shape="scroll_crest"[^>]*data-tile-role="current"[^>]*data-tile-visual-px="40"[^>]*class="[^"]*w-\[42px\] h-\[42px\]/
  );
  assert.match(html, />64<\/span>/);

  // Overlaid "Girar Roleta" and "Leitura Livre" buttons match "Ler" tactile format, larger touch target, and sit cleanly above the bottom nav
  assert.match(html, /data-testid="board-reading-actions-overlay"/);
  assert.match(html, /data-button-format="ler-match"/);
  assert.match(
    html,
    /bottom-\[calc\(6rem\+env\(safe-area-inset-bottom\)\)\][^"]*lg:bottom-8/
  );
  assert.doesNotMatch(html, /bottom-\[66px\]/);
  assert.match(
    html,
    /data-testid="board-overlay-roulette-button"[^>]*class="[^"]*min-h-\[50px\] sm:min-h-\[54px\][^"]*rounded-2xl border-2 border-\[#231B15\][^"]*shadow-\[0_3px_0_#231B15/
  );
  assert.match(
    html,
    /data-testid="board-overlay-free-reading-button"[^>]*class="[^"]*min-h-\[50px\] sm:min-h-\[54px\][^"]*rounded-2xl border-2 border-\[#231B15\][^"]*shadow-\[0_3px_0_#231B15/
  );
  assert.match(html, /text-\[13px\] sm:text-sm font-extrabold leading-none whitespace-nowrap[^>]*>Girar Roleta/);
  assert.match(html, /text-\[13px\] sm:text-sm font-extrabold leading-none whitespace-nowrap[^>]*>Leitura Livre/);
  assert.doesNotMatch(html, /Missão sorteada/);
  assert.doesNotMatch(html, /No seu ritmo/);
  assert.doesNotMatch(html, /Escolha como avançar na trilha/);
  assert.doesNotMatch(html, /data-testid="board-actions-ler-header"/);
  assert.doesNotMatch(html, /data-testid="board-actions-ler-connector"/);

  // Verify JourneyView source no longer renders CurrentTileActionPopover on character/tile click
  const journeySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneyView.tsx'),
    'utf8'
  );
  assert.doesNotMatch(journeySrc, /<CurrentTileActionPopover/);
  assert.doesNotMatch(journeySrc, /handleToggleCurrentTilePopover/);
  assert.doesNotMatch(journeySrc, /Você está aqui · \{pawnDef\.name\}/);
});

test('Challenge Chests sit minimally on the trail path between consecutive tiles (e.g. 50-51) without fixed text banners and show details on click', () => {
  const save = createDefaultSaveData('tester-chest-path');
  save.board.currentTile = 52;
  save.board.totalSteps = 51;
  const wallet = createDefaultCoinWallet(save.profile.id);

  const noop = () => undefined;
  const html = renderToStaticMarkup(
    React.createElement(JourneyView, {
      saveData: save,
      formattedTimer: null,
      settledSteps: 51,
      settledTile: 52,
      coinWallet: wallet,
      onBoardSettled: noop,
      onNavigate: noop,
      onOpenRoulette: noop,
      onOpenFreeReading: noop,
      onOpenChronicle: noop,
      onDismissEvent: noop,
      onMarkBingoCell: () => ({
        stepsEarned: 0,
        newLinesCount: 0,
        completedFullCard: false,
      }),
      onSaveChallengeForLater: noop,
      onIgnoreChallengeOffer: noop,
      onDismissChallengeOffer: noop,
      onToggleClaimReward: noop,
    })
  );

  // Chest between Tile 50 and Tile 51 is rendered strictly between those two tiles in DOM order
  const tile50Idx = html.indexOf('Casa 50:');
  const chest50Idx = html.indexOf('data-testid="challenge-chest-chest_porto_1"');
  const tile51Idx = html.indexOf('Casa 51:');
  assert.ok(tile50Idx > 0, 'Tile 50 should be rendered');
  assert.ok(chest50Idx > tile50Idx, 'Challenge Chest should appear after Tile 50');
  assert.ok(tile51Idx > chest50Idx, 'Challenge Chest should appear before Tile 51');

  // Reached chest (50-51) is interactive/available; unreached chest (70-71) remains locked
  assert.match(
    html,
    /data-testid="challenge-chest-chest_porto_1"[^>]*data-chest-placement="between-tiles"[^>]*data-chest-between-tiles="50-51"[^>]*data-chest-status="available"/
  );
  assert.match(
    html,
    /data-testid="challenge-chest-chest_porto_2"[^>]*data-chest-placement="between-tiles"[^>]*data-chest-between-tiles="70-71"[^>]*data-chest-status="locked"[^>]*disabled=""/
  );

  // No Challenge Chest modal open by default and no fixed horizontal banner text on the trail
  assert.doesNotMatch(html, /data-testid="challenge-chest-modal"/);
  assert.doesNotMatch(html, /Opcional · sessão de/);
  assert.doesNotMatch(html, /Baú de Desafio opcional · libera na Casa/);

  // Direct render of ChallengeChestConnector confirms minimalist chest-on-path markup (no text nodes inside button)
  const chestPorto1 = BOARD_CHALLENGE_CHESTS.find((c) => c.id === 'chest_porto_1')!;
  const availEval = evaluateChallengeChestStatus({
    chest: chestPorto1,
    wallet,
    board: save.board,
    missionHistory: save.missionHistory,
  });
  const connectorHtml = renderToStaticMarkup(
    React.createElement(ChallengeChestConnector, {
      chest: chestPorto1,
      evaluation: availEval,
      disabledByReadingMode: false,
      territoryAccentHex: '#9A6312',
      isTrailTraversed: true,
      onSelect: noop,
    })
  );
  assert.match(connectorHtml, /data-chest-placement="between-tiles"/);
  assert.match(connectorHtml, /data-chest-between-tiles="50-51"/);
  assert.match(connectorHtml, /<svg[^>]*viewBox="0 0 360 76"/);
  const strippedVisibleText = connectorHtml.replace(/<[^>]+>/g, '').trim();
  assert.equal(
    strippedVisibleText,
    '',
    'Minimalist path chest should render zero permanent text labels on the trail'
  );

  // Clicking the chest opens ChallengeChestModal with full challenge details & actions
  const modalHtml = renderToStaticMarkup(
    React.createElement(ChallengeChestModal, {
      chest: chestPorto1,
      evaluation: availEval,
      onClose: noop,
      onAcceptAndRead: noop,
      onSkip: noop,
      onClaimOpen: noop,
      onStartReading: noop,
    })
  );
  assert.match(modalHtml, /data-testid="challenge-chest-modal"/);
  assert.match(modalHtml, /role="dialog"/);
  assert.match(modalHtml, /Entre Casa 50 e Casa 51/);
  assert.match(modalHtml, /Fora das 160 casas/);
  assert.match(modalHtml, /\+25 min/);
  assert.match(modalHtml, /\+25 moedas/);
  assert.match(modalHtml, /data-testid="challenge-chest-accept-btn"/);
  assert.match(modalHtml, /data-testid="challenge-chest-skip-btn"/);
});

test('Jornada entry focuses player current tile directly, hides top shortcut HUD initially, and reveals it on user scroll', () => {
  // 1. Entry auto-focus respects external friend/milestone focus and Reading Mode
  assert.equal(
    shouldAutoFocusPlayerOnJourneyEntry({
      hasPendingExternalFocusRequest: false,
      isReadingMode: false,
    }),
    true
  );
  assert.equal(
    shouldAutoFocusPlayerOnJourneyEntry({
      hasPendingExternalFocusRequest: true,
      isReadingMode: false,
    }),
    false
  );
  assert.equal(
    shouldAutoFocusPlayerOnJourneyEntry({
      hasPendingExternalFocusRequest: false,
      isReadingMode: true,
    }),
    false
  );

  // 2. Respects prefers-reduced-motion and uses instant positioning on initial mount
  assert.equal(resolveJourneyEntryScrollBehavior(false, true), 'auto');
  assert.equal(resolveJourneyEntryScrollBehavior(true, false), 'auto');
  assert.equal(resolveJourneyEntryScrollBehavior(false, false), 'smooth');

  // 3. Initial return strip is collapsed and ignores programmatic auto-focus scroll events
  let hudState = createInitialJourneyHudRevealState(1000);
  assert.equal(hudState.isHudVisible, false);

  // Viewport visibility check: inside visible band -> false (not away); scrolled above or below -> true (away)
  assert.equal(
    isCurrentTileAwayFromViewport({
      tileRectTop: 280,
      tileRectBottom: 326,
      viewportHeight: 800,
    }),
    false
  );
  assert.equal(
    isCurrentTileAwayFromViewport({
      tileRectTop: -80,
      tileRectBottom: -34,
      viewportHeight: 800,
    }),
    true
  );
  assert.equal(
    isCurrentTileAwayFromViewport({
      tileRectTop: 740,
      tileRectBottom: 786,
      viewportHeight: 800,
    }),
    true
  );

  // Programmatic scroll jumps down to Casa 64 (scrollY = 1420) during guard window -> return strip stays hidden
  hudState = evaluateJourneyHudOnScroll(hudState, {
    currentScrollY: 1420,
    nowMs: 1120,
    isCurrentTileOutOfView: true,
  });
  assert.equal(hudState.isHudVisible, false);
  assert.equal(hudState.baselineScrollY, 1420);

  // While user scrolls slightly but current tile is still visible -> return strip stays hidden
  hudState = evaluateJourneyHudOnScroll(hudState, {
    currentScrollY: 1480,
    nowMs: 1500,
    isCurrentTileOutOfView: false,
  });
  assert.equal(hudState.isHudVisible, false);

  // When user scrolls away from current tile/position -> return strip appears
  hudState = evaluateJourneyHudOnScroll(hudState, {
    currentScrollY: 1920,
    nowMs: 1560,
    isCurrentTileOutOfView: true,
  });
  assert.equal(hudState.isHudVisible, true);

  // When user scrolls back to viewing their own current position -> return strip hides again
  hudState = evaluateJourneyHudOnScroll(hudState, {
    currentScrollY: 1440,
    nowMs: 1640,
    isCurrentTileOutOfView: false,
  });
  assert.equal(hudState.isHudVisible, false);

  // Re-activating Jornada resets strip back to collapsed and guards smooth scroll,
  // while immediate user wheel/touch intent clears the guard so scrolling away reveals promptly
  let reEntryState = resetJourneyHudForEntryFocus(2000, false, false);
  assert.equal(reEntryState.isHudVisible, false);
  reEntryState = evaluateJourneyHudOnScroll(reEntryState, {
    currentScrollY: 1420,
    nowMs: 2100,
    isCurrentTileOutOfView: true,
  });
  assert.equal(reEntryState.isHudVisible, false);

  reEntryState = clearProgrammaticScrollGuardOnUserIntent(reEntryState, 1420);
  reEntryState = evaluateJourneyHudOnScroll(reEntryState, {
    currentScrollY: 980,
    nowMs: 2150,
    isCurrentTileOutOfView: true,
  });
  assert.equal(reEntryState.isHudVisible, true);

  // 4. Initial SSR render of JourneyView renders top shortcut HUD collapsed (data-hud-visible="false")
  const save = createDefaultSaveData('tester-journey-hud-reveal');
  save.board.currentTile = 64;
  save.board.totalSteps = 63;
  const noop = () => undefined;
  const html = renderToStaticMarkup(
    React.createElement(JourneyView, {
      saveData: save,
      formattedTimer: null,
      settledSteps: 63,
      settledTile: 64,
      journeyEntryNonce: 1,
      onBoardSettled: noop,
      onNavigate: noop,
      onOpenRoulette: noop,
      onOpenFreeReading: noop,
      onOpenChronicle: noop,
      onDismissEvent: noop,
      onMarkBingoCell: () => ({
        stepsEarned: 0,
        newLinesCount: 0,
        completedFullCard: false,
      }),
      onSaveChallengeForLater: noop,
      onIgnoreChallengeOffer: noop,
      onDismissChallengeOffer: noop,
      onToggleClaimReward: noop,
    })
  );
  assert.match(
    html,
    /data-testid="journey-sticky-hud"[^>]*data-hud-visible="false"/
  );
  assert.match(html, /aria-hidden="true"[^>]*opacity-0 -translate-y-3 invisible pointer-events-none/);

  // 5. Verify App.tsx bypasses scroll-to-top and increments journeyEntryNonce when navigating to board
  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  assert.match(appSrc, /if \(screen === 'board'\)/);
  assert.match(appSrc, /setJourneyEntryNonce\(\(prev\) => prev \+ 1\)/);
  assert.match(appSrc, /journeyEntryNonce=\{journeyEntryNonce\}/);
});

test('Reading action buttons appear ONLY when the character is on screen and stay visually integrated with the Ler button', () => {
  // 1. Pure visibility helper: visible ONLY when character is in viewport and outside Reading Mode
  assert.equal(
    shouldShowBoardReadingActions({
      isReadingMode: false,
      isReturnStripVisible: false,
    }),
    true
  );
  assert.equal(
    shouldShowBoardReadingActions({
      isReadingMode: false,
      isReturnStripVisible: true,
    }),
    false
  );
  assert.equal(
    shouldShowBoardReadingActions({
      isReadingMode: true,
      isReturnStripVisible: false,
    }),
    false
  );

  // 2. Coupled scroll lifecycle: when user scrolls away from current tile -> return strip shows & reading buttons hide; returning restores buttons
  let hudState = createInitialJourneyHudRevealState(1000);
  hudState = evaluateJourneyHudOnScroll(hudState, {
    currentScrollY: 1440,
    nowMs: 1500,
    isCurrentTileOutOfView: false,
  });
  assert.equal(
    shouldShowBoardReadingActions({
      isReadingMode: false,
      isReturnStripVisible: hudState.isHudVisible,
    }),
    true
  );

  hudState = evaluateJourneyHudOnScroll(hudState, {
    currentScrollY: 2200,
    nowMs: 1560,
    isCurrentTileOutOfView: true,
  });
  assert.equal(hudState.isHudVisible, true);
  assert.equal(
    shouldShowBoardReadingActions({
      isReadingMode: false,
      isReturnStripVisible: hudState.isHudVisible,
    }),
    false
  );

  hudState = evaluateJourneyHudOnScroll(hudState, {
    currentScrollY: 1440,
    nowMs: 1620,
    isCurrentTileOutOfView: false,
  });
  assert.equal(hudState.isHudVisible, false);
  assert.equal(
    shouldShowBoardReadingActions({
      isReadingMode: false,
      isReturnStripVisible: hudState.isHudVisible,
    }),
    true
  );

  // 3. Initial SSR render (character centered on screen) shows the cohesive Ler-integrated dock
  const save = createDefaultSaveData('tester-ler-dock');
  save.board.currentTile = 64;
  save.board.totalSteps = 63;
  const noop = () => undefined;
  const html = renderToStaticMarkup(
    React.createElement(JourneyView, {
      saveData: save,
      formattedTimer: null,
      settledSteps: 63,
      settledTile: 64,
      onBoardSettled: noop,
      onNavigate: noop,
      onOpenRoulette: noop,
      onOpenFreeReading: noop,
      onOpenChronicle: noop,
      onDismissEvent: noop,
      onMarkBingoCell: () => ({
        stepsEarned: 0,
        newLinesCount: 0,
        completedFullCard: false,
      }),
      onSaveChallengeForLater: noop,
      onIgnoreChallengeOffer: noop,
      onDismissChallengeOffer: noop,
      onToggleClaimReward: noop,
    })
  );

  assert.match(
    html,
    /data-testid="board-reading-actions-overlay"[^>]*data-actions-visible="true"[^>]*data-integrated-with="ler-nav"[^>]*aria-hidden="false"/
  );
  // Fluid minimalist buttons: no outer card box, no instruction strip, no rigid triangle, no inner icon boxes or secondary subtitles
  assert.doesNotMatch(html, /data-testid="board-actions-ler-header"/);
  assert.doesNotMatch(html, /data-testid="board-actions-ler-connector"/);
  assert.doesNotMatch(html, /Escolha como avançar na trilha/);
  assert.doesNotMatch(html, /Missão sorteada/);
  assert.doesNotMatch(html, /No seu ritmo/);
  assert.match(html, /Girar Roleta/);
  assert.match(html, /Leitura Livre/);

  // 4. Verify JourneyView wires hidden state classes, Ler-matched tactile format, elevated bottom-nav clearance, and keyboard tabIndex
  const journeySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneyView.tsx'),
    'utf8'
  );
  const mobileNavSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MobileBottomNav.tsx'),
    'utf8'
  );
  assert.match(journeySrc, /shouldShowBoardReadingActions\(/);
  assert.match(journeySrc, /opacity-0 translate-y-2 scale-95 invisible/);
  assert.match(journeySrc, /tabIndex=\{isReadingActionsVisible \? 0 : -1\}/);
  // Parity with MobileBottomNav "Ler" button tactile format
  assert.match(mobileNavSrc, /rounded-2xl border-2 border-\[#231B15\] shadow-\[0_3px_0_#231B15\]/);
  assert.match(journeySrc, /rounded-2xl border-2 border-\[#231B15\] bg-\[#F5CE52\][^"]*shadow-\[0_3px_0_#231B15/);
  assert.match(journeySrc, /rounded-2xl border-2 border-\[#231B15\] bg-\[#145338\][^"]*shadow-\[0_3px_0_#231B15/);
  assert.match(journeySrc, /sticky bottom-\[calc\(6rem\+env\(safe-area-inset-bottom\)\)\]/);
});

test('Upcoming tiles after current position use muted locked visual styling while keeping tile numbers legible and 160-tile rules intact', () => {
  const save = createDefaultSaveData('tester-locked-tiles');
  save.board.currentTile = 64;
  save.board.totalSteps = 63;
  const noop = () => undefined;

  const html = renderToStaticMarkup(
    React.createElement(JourneyView, {
      saveData: save,
      formattedTimer: null,
      settledSteps: 63,
      settledTile: 64,
      onBoardSettled: noop,
      onNavigate: noop,
      onOpenRoulette: noop,
      onOpenFreeReading: noop,
      onOpenChronicle: noop,
      onDismissEvent: noop,
      onMarkBingoCell: () => ({
        stepsEarned: 0,
        newLinesCount: 0,
        completedFullCard: false,
      }),
      onSaveChallengeForLater: noop,
      onIgnoreChallengeOffer: noop,
      onDismissChallengeOffer: noop,
      onToggleClaimReward: noop,
    })
  );

  // Tile 63 (reached): marked reached, never locked
  const tile63Match = html.match(
    /<button[^>]*data-tile-index="63"[\s\S]*?<\/button>/
  );
  assert.ok(tile63Match, 'Tile 63 should be rendered');
  assert.match(tile63Match[0], /data-tile-state="reached"/);
  assert.doesNotMatch(tile63Match[0], /data-testid="tile-locked-indicator"/);
  assert.match(tile63Match[0], />63<\/span>/);

  // Tile 64 (current): marked current, never locked
  const tile64Match = html.match(
    /<button[^>]*data-tile-index="64"[\s\S]*?<\/button>/
  );
  assert.ok(tile64Match, 'Tile 64 should be rendered');
  assert.match(tile64Match[0], /data-tile-state="current"/);
  assert.doesNotMatch(tile64Match[0], /data-testid="tile-locked-indicator"/);
  assert.match(tile64Match[0], />64<\/span>/);

  // Tile 65 (upcoming normal tile): marked locked, muted locked palette, subtle lock badge, legible number
  const tile65Match = html.match(
    /<button[^>]*data-tile-index="65"[\s\S]*?<\/button>/
  );
  assert.ok(tile65Match, 'Tile 65 should be rendered');
  assert.match(tile65Match[0], /data-tile-state="locked"/);
  assert.match(tile65Match[0], /data-testid="tile-locked-indicator"/);
  assert.match(tile65Match[0], /bloqueada — ainda não alcançada/);
  assert.match(tile65Match[0], /opacity-85/);
  const expectedTile65LockedBg = resolveNormalTileToneColors(
    resolveTrailTileVisual({ territoryId: 2, tileIndex: 65, role: 'normal' }).tone,
    'locked'
  ).bg;
  assert.match(tile65Match[0], new RegExp(expectedTile65LockedBg, 'i'));
  assert.doesNotMatch(tile65Match[0], /#F5CE52|#F2D9A2|#EACA87/i);
  assert.match(tile65Match[0], />65<\/span>/);

  // Tile 70 (upcoming special/milestone tile in same expanded territory): muted locked palette + lock indicator + legible number
  const tile70Match = html.match(
    /<button[^>]*data-tile-index="70"[\s\S]*?<\/button>/
  );
  assert.ok(tile70Match, 'Tile 70 should be rendered');
  assert.match(tile70Match[0], /data-tile-state="locked"/);
  assert.match(tile70Match[0], /data-testid="tile-locked-indicator"/);
  assert.match(tile70Match[0], /#DED4C1/i);
  assert.match(tile70Match[0], />70<\/span>/);

  // Board still contains all 160 canonical expedition tiles untouched
  assert.equal(BOARD_TILES.length, 160);
});

test('Trail tiles use reduced compact scale and distinct thematic shapes across all 4 territories while keeping numbers legible', () => {
  // 1. All 4 territories map to 4 unique, non-circular thematic shapes with valid SVG paths
  const shapeIds = new Set<string>();
  const outerPaths = new Set<string>();
  const expectedByTerritory: Record<1 | 2 | 3 | 4, string> = {
    1: 'leaf_stone',
    2: 'scroll_crest',
    3: 'compass_hexagon',
    4: 'royal_seal',
  };

  for (const territoryId of [1, 2, 3, 4] as const) {
    const spec = getTerritoryTileShape(territoryId);
    assert.equal(spec.territoryId, territoryId);
    assert.equal(spec.shapeId, expectedByTerritory[territoryId]);
    assert.ok(spec.outerPath.startsWith('M ') && spec.outerPath.endsWith('Z'));
    assert.ok(spec.innerDetailPath.startsWith('M ') && spec.innerDetailPath.endsWith('Z'));
    assert.ok(spec.nextHaloPath.startsWith('M ') && spec.nextHaloPath.endsWith('Z'));
    shapeIds.add(spec.shapeId);
    outerPaths.add(spec.outerPath);
    assert.equal(TERRITORY_TILE_SHAPES[territoryId].shapeId, spec.shapeId);
  }
  assert.equal(shapeIds.size, 4, 'All 4 territories must have distinct tile shapes');
  assert.equal(outerPaths.size, 4, 'All 4 territories must have distinct SVG silhouettes');

  // 2. Reduced visual scale strictly shrinks every tile tier vs legacy 46/54/60/64 circles while preserving touch ergonomics (>= 42px hit area)
  assert.ok(TRAIL_TILE_SIZES.current.visualPx < 46 && TRAIL_TILE_SIZES.current.hitPx >= 42);
  assert.ok(TRAIL_TILE_SIZES.normal.visualPx < 54 && TRAIL_TILE_SIZES.normal.hitPx >= 42);
  assert.ok(TRAIL_TILE_SIZES.special.visualPx < 60 && TRAIL_TILE_SIZES.special.hitPx >= 44);
  assert.ok(TRAIL_TILE_SIZES.gate.visualPx < 64 && TRAIL_TILE_SIZES.gate.hitPx >= 48);
  assert.ok(
    TRAIL_TILE_SIZES.normal.visualPx < TRAIL_TILE_SIZES.special.visualPx &&
      TRAIL_TILE_SIZES.special.visualPx < TRAIL_TILE_SIZES.gate.visualPx
  );

  // Role resolver prioritizes current > gate/finish > special > normal
  assert.equal(
    resolveTrailTileRole({ isCurrent: true, isGateTile: true, isFinishTile: false, isSpecial: true }),
    'current'
  );
  assert.equal(
    resolveTrailTileRole({ isCurrent: false, isGateTile: true, isFinishTile: false, isSpecial: false }),
    'gate'
  );
  assert.equal(
    resolveTrailTileRole({ isCurrent: false, isGateTile: false, isFinishTile: true, isSpecial: true }),
    'gate'
  );
  assert.equal(
    resolveTrailTileRole({ isCurrent: false, isGateTile: false, isFinishTile: false, isSpecial: true }),
    'special'
  );
  assert.equal(
    resolveTrailTileRole({ isCurrent: false, isGateTile: false, isFinishTile: false, isSpecial: false }),
    'normal'
  );
  assert.equal(getTrailTileSizeSpec('normal').visualPx, 38);

  // 3. SSR JourneyView renders the expected territory shape, compact size, non-circular SVG, and legible tile numbers in each territory
  const territorySamples: Array<{
    territoryId: 1 | 2 | 3 | 4;
    currentTile: number;
    expectedShape: string;
    sampleGateTile: number;
  }> = [
    { territoryId: 1, currentTile: 12, expectedShape: 'leaf_stone', sampleGateTile: 40 },
    { territoryId: 2, currentTile: 64, expectedShape: 'scroll_crest', sampleGateTile: 80 },
    { territoryId: 3, currentTile: 95, expectedShape: 'compass_hexagon', sampleGateTile: 120 },
    { territoryId: 4, currentTile: 142, expectedShape: 'royal_seal', sampleGateTile: 160 },
  ];

  const noop = () => undefined;
  for (const sample of territorySamples) {
    const save = createDefaultSaveData(`tester-ter-${sample.territoryId}`);
    save.board.currentTile = sample.currentTile;
    save.board.totalSteps = sample.currentTile - 1;

    const html = renderToStaticMarkup(
      React.createElement(JourneyView, {
        saveData: save,
        formattedTimer: null,
        settledSteps: sample.currentTile - 1,
        settledTile: sample.currentTile,
        onBoardSettled: noop,
        onNavigate: noop,
        onOpenRoulette: noop,
        onOpenFreeReading: noop,
        onOpenChronicle: noop,
        onDismissEvent: noop,
        onMarkBingoCell: () => ({
          stepsEarned: 0,
          newLinesCount: 0,
          completedFullCard: false,
        }),
        onSaveChallengeForLater: noop,
        onIgnoreChallengeOffer: noop,
        onDismissChallengeOffer: noop,
        onToggleClaimReward: noop,
      })
    );

    const currentTileRegex = new RegExp(
      `<button[^>]*data-tile-index="${sample.currentTile}"[\\s\\S]*?<\\/button>`
    );
    const currentBtnMatch = html.match(currentTileRegex);
    assert.ok(currentBtnMatch, `Tile ${sample.currentTile} should render in territory ${sample.territoryId}`);
    assert.match(currentBtnMatch[0], new RegExp(`data-territory-id="${sample.territoryId}"`));
    assert.match(currentBtnMatch[0], new RegExp(`data-tile-shape="${sample.expectedShape}"`));
    assert.match(currentBtnMatch[0], /data-tile-visual-px="40"/);
    assert.match(currentBtnMatch[0], /data-testid="territory-tile-shape-svg"/);
    assert.match(currentBtnMatch[0], new RegExp(`data-shape-id="${sample.expectedShape}"`));
    assert.doesNotMatch(currentBtnMatch[0], /w-\[54px\]|w-\[60px\]|w-\[64px\]/);
    assert.match(currentBtnMatch[0], new RegExp(`>${sample.currentTile}<\\/span>`));

    // Territory gate tile in same expanded territory also uses themed shape and reduced 48px visual size
    const gateRegex = new RegExp(
      `<button[^>]*data-tile-index="${sample.sampleGateTile}"[\\s\\S]*?<\\/button>`
    );
    const gateMatch = html.match(gateRegex);
    assert.ok(gateMatch, `Gate tile ${sample.sampleGateTile} should render in territory ${sample.territoryId}`);
    assert.match(gateMatch[0], new RegExp(`data-tile-shape="${sample.expectedShape}"`));
    assert.match(gateMatch[0], /data-tile-role="gate"/);
    assert.match(gateMatch[0], /data-tile-visual-px="48"/);
    assert.match(gateMatch[0], new RegExp(`>${sample.sampleGateTile}<\\/span>`));

    // Next tile halo matches the territory's themed shape (when not at final tile 160)
    assert.match(
      html,
      new RegExp(`data-testid="territory-next-tile-halo"[^>]*data-shape-id="${sample.expectedShape}"`)
    );
  }
});

test('Intra-territory trail tiles vary subtly in shape, compact size, and tonal nuance within every 10-tile segment while preserving contrast and 160-tile integrity', () => {
  const hexLuminance = (hex: string): number => {
    const clean = hex.replace('#', '');
    const rgb = [0, 2, 4].map((offset) => {
      const s = parseInt(clean.slice(offset, offset + 2), 16) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const contrastRatio = (bg: string, fg: string): number => {
    const l1 = hexLuminance(bg);
    const l2 = hexLuminance(fg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  // 1. Every territory provides 3 unique thematic silhouettes (12 distinct paths total) & 3 high-contrast tone nuances
  const allVariantIds = new Set<string>();
  const allVariantPaths = new Set<string>();
  for (const territoryId of [1, 2, 3, 4] as const) {
    const variants = TERRITORY_TILE_SHAPE_VARIANTS[territoryId];
    assert.equal(variants.length, 3);
    for (const v of variants) {
      assert.equal(v.territoryId, territoryId);
      assert.ok(v.outerPath.startsWith('M ') && v.outerPath.endsWith('Z'));
      assert.ok(v.innerDetailPath.startsWith('M ') && v.innerDetailPath.endsWith('Z'));
      assert.ok(v.nextHaloPath.startsWith('M ') && v.nextHaloPath.endsWith('Z'));
      allVariantIds.add(v.variantId);
      allVariantPaths.add(v.outerPath);
    }

    const tones = TERRITORY_TILE_TONES[territoryId];
    assert.equal(tones.length, 3);
    const traversedBgs = new Set<string>();
    const lockedBgs = new Set<string>();
    for (const tone of tones) {
      traversedBgs.add(tone.traversedBg);
      lockedBgs.add(tone.lockedBg);
      assert.notEqual(
        tone.traversedBg,
        tone.lockedBg,
        `Traversed and locked tones must remain visually distinct for ${tone.toneId}`
      );
      assert.ok(
        contrastRatio(tone.traversedBg, tone.traversedText) >= 4.5,
        `Traversed text contrast >= 4.5:1 for ${tone.toneId}`
      );
      assert.ok(
        contrastRatio(tone.unlockedBg, tone.unlockedText) >= 4.5,
        `Unlocked text contrast >= 4.5:1 for ${tone.toneId}`
      );
      assert.ok(
        contrastRatio(tone.lockedBg, tone.lockedText) >= 4.5,
        `Locked text contrast >= 4.5:1 for ${tone.toneId}`
      );
      // Verify helper resolves all 3 states cleanly
      assert.equal(resolveNormalTileToneColors(tone, 'traversed').bg, tone.traversedBg);
      assert.equal(resolveNormalTileToneColors(tone, 'unlocked').bg, tone.unlockedBg);
      assert.equal(resolveNormalTileToneColors(tone, 'locked').bg, tone.lockedBg);
    }
    assert.equal(traversedBgs.size, 3, `Territory ${territoryId} needs 3 distinct traversed nuances`);
    assert.equal(lockedBgs.size, 3, `Territory ${territoryId} needs 3 distinct locked nuances`);
  }
  assert.equal(allVariantIds.size, 12);
  assert.equal(allVariantPaths.size, 12);

  // 2. Across all 16 segments (160 tiles), consecutive tiles within each segment never repeat the same shape, scale tier, or tone
  assert.equal(BOARD_TILES.length, 160);
  for (let segIdx = 0; segIdx < 16; segIdx++) {
    const startTile = segIdx * 10 + 1;
    const territoryId = (Math.floor(segIdx / 4) + 1) as 1 | 2 | 3 | 4;
    const segVariants = new Set<string>();
    const segSizes = new Set<number>();
    const segTones = new Set<string>();

    let prevVariant: string | null = null;
    let prevScale: string | null = null;
    let prevTone: string | null = null;

    for (let offset = 0; offset < 10; offset++) {
      const tileIndex = startTile + offset;
      const isGate = tileIndex % 40 === 0;
      const visual = resolveTrailTileVisual({
        territoryId,
        tileIndex,
        role: isGate ? 'gate' : 'normal',
      });

      assert.notEqual(
        visual.shape.variantId,
        prevVariant,
        `Adjacent tiles ${tileIndex - 1} and ${tileIndex} should not repeat the same silhouette`
      );
      assert.notEqual(
        visual.tone.toneId,
        prevTone,
        `Adjacent tiles ${tileIndex - 1} and ${tileIndex} should not repeat the same tonal nuance`
      );
      if (!isGate && prevScale !== null) {
        assert.notEqual(
          visual.scaleTier,
          prevScale,
          `Adjacent normal tiles ${tileIndex - 1} and ${tileIndex} should vary compact size tier`
        );
      }

      if (!isGate) {
        assert.ok(
          visual.size.visualPx >= 35 && visual.size.visualPx <= 40,
          `Normal tile ${tileIndex} must stay compact (35..40px, got ${visual.size.visualPx})`
        );
        assert.ok(
          visual.size.hitPx >= 42,
          `Normal tile ${tileIndex} must preserve >= 42px touch target`
        );
        segSizes.add(visual.size.visualPx);
      } else {
        assert.equal(visual.size.visualPx, 48);
        assert.equal(visual.shape.variantId, TERRITORY_TILE_SHAPE_VARIANTS[territoryId][0].variantId);
      }

      segVariants.add(visual.shape.variantId);
      segTones.add(visual.tone.toneId);

      prevVariant = visual.shape.variantId;
      prevScale = isGate ? null : visual.scaleTier;
      prevTone = visual.tone.toneId;
    }

    assert.equal(segVariants.size, 3, `Segment ${segIdx + 1} should showcase all 3 territory silhouettes`);
    assert.equal(segTones.size, 3, `Segment ${segIdx + 1} should showcase all 3 territory tone nuances`);
    assert.equal(segSizes.size, 3, `Segment ${segIdx + 1} should vary across all 3 compact normal sizes`);
  }

  // 3. SSR JourneyView renders intra-segment variation attributes, distinct reached/current/locked states, and all 40 tile numbers cleanly
  const save = createDefaultSaveData('tester-intra-segment');
  save.board.currentTile = 15;
  save.board.totalSteps = 14;
  const noop = () => undefined;
  const html = renderToStaticMarkup(
    React.createElement(JourneyView, {
      saveData: save,
      formattedTimer: null,
      settledSteps: 14,
      settledTile: 15,
      onBoardSettled: noop,
      onNavigate: noop,
      onOpenRoulette: noop,
      onOpenFreeReading: noop,
      onOpenChronicle: noop,
      onDismissEvent: noop,
      onMarkBingoCell: () => ({
        stepsEarned: 0,
        newLinesCount: 0,
        completedFullCard: false,
      }),
      onSaveChallengeForLater: noop,
      onIgnoreChallengeOffer: noop,
      onDismissChallengeOffer: noop,
      onToggleClaimReward: noop,
    })
  );

  // Inspect segment 2 (tiles 11..20) in Territory 1 (contains reached, current=15, and locked tiles)
  const renderedVariants = new Set<string>();
  const renderedTones = new Set<string>();
  const renderedNormalSizes = new Set<string>();

  for (let tileIdx = 11; tileIdx <= 20; tileIdx++) {
    const match = html.match(
      new RegExp(`<button[^>]*data-tile-index="${tileIdx}"[\\s\\S]*?<\\/button>`)
    );
    assert.ok(match, `Tile ${tileIdx} should render in expanded Territory 1`);
    assert.match(match[0], new RegExp(`>${tileIdx}<\\/span>`));

    const variantAttr = match[0].match(/data-tile-variant="([^"]+)"/);
    const toneAttr = match[0].match(/data-tile-tone="([^"]+)"/);
    const visualPxAttr = match[0].match(/data-tile-visual-px="([^"]+)"/);
    const roleAttr = match[0].match(/data-tile-role="([^"]+)"/);

    assert.ok(variantAttr && toneAttr && visualPxAttr && roleAttr);
    renderedVariants.add(variantAttr[1]);
    renderedTones.add(toneAttr[1]);
    if (roleAttr[1] === 'normal') {
      renderedNormalSizes.add(visualPxAttr[1]);
    }
    if (tileIdx === 15) {
      assert.match(match[0], /data-tile-state="current"/);
      assert.match(match[0], /fill="#F5CE52"/);
    } else if (tileIdx < 15) {
      assert.match(match[0], /data-tile-state="reached"/);
    } else {
      assert.match(match[0], /data-tile-state="locked"/);
      assert.match(match[0], /data-testid="tile-locked-indicator"/);
    }
  }

  assert.equal(renderedVariants.size, 3, 'Segment 2 rendered tiles should display all 3 territory silhouettes');
  assert.equal(renderedTones.size, 3, 'Segment 2 rendered tiles should display all 3 territory tonal nuances');
  assert.ok(renderedNormalSizes.size >= 2, 'Segment 2 rendered normal tiles should display compact size variation');
});

test('JourneyMobileHud reserves exact dynamic top clearance above territory cards when visible without breaking conditional visibility', () => {
  // Hidden HUD reserves 0px extra top padding
  assert.equal(
    computeJourneyHudTopClearancePx({
      isHudVisible: false,
      measuredHudHeightPx: 102,
    }),
    0
  );

  // Visible HUD reserves at least measured height + breathing gap (and safe default when unmeasured)
  assert.equal(
    computeJourneyHudTopClearancePx({
      isHudVisible: true,
    }),
    110
  );
  assert.equal(
    computeJourneyHudTopClearancePx({
      isHudVisible: true,
      measuredHudHeightPx: 118,
    }),
    124
  );

  // ResizeObserver measurement and dynamic territory padding are wired cleanly
  const hudSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/journey/JourneyMobileHud.tsx'),
    'utf8'
  );
  const journeySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneyView.tsx'),
    'utf8'
  );
  assert.match(hudSrc, /onMeasuredHeightChange\?:/);
  assert.match(hudSrc, /new ResizeObserver/);
  assert.match(journeySrc, /data-testid="journey-territories-list"/);
  assert.match(journeySrc, /computeJourneyHudTopClearancePx/);
  assert.match(journeySrc, /onMeasuredHeightChange=\{handleHudMeasuredHeightChange\}/);
});

test('JourneyMobileHud current-tile shortcut expands collapsed territory and centers the pawn tile cleanly', () => {
  const journeySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneyView.tsx'),
    'utf8'
  );

  // Clicking the HUD tile shortcut expands the target territory and scrolls after commit without clearance scrollBy aborting smooth scroll
  assert.match(journeySrc, /onScrollToPawn=\{handleLocateCurrentTile\}/);
  assert.match(journeySrc, /suppressNextClearanceScrollAdjustRef\.current = true/);
  assert.match(journeySrc, /ensureTerritoryExpanded\(targetTerritoryId\)/);
  assert.match(journeySrc, /scrollToTile\(targetTile, false, true\)/);
  assert.match(journeySrc, /\[data-tile-number="\$\{tileIdx\}"\]/);
  assert.match(journeySrc, /block:\s*'center'/);
  assert.match(journeySrc, /data-tile-number=\{tile\.index\}/);
});

test('TerritoryAtmosphereBackdrop renders 4 recessed atmospheric layers across all territories and segment variants without foreground ink competition', () => {
  for (const territoryId of [1, 2, 3, 4] as const) {
    const theme = getTerritoryAtmosphereTheme(territoryId);
    assert.equal(theme.territoryId, territoryId);
    assert.ok(theme.softInk !== '#231B15', 'Backdrop outlines must stay softer than foreground ink');

    for (const segmentIndex of [1, 2, 3, 4] as const) {
      const html = renderToStaticMarkup(
        React.createElement(TerritoryAtmosphereBackdrop, {
          territoryId,
          segmentIndexInTerritory: segmentIndex,
          isCurrentSegment: segmentIndex === 2,
        })
      );

      assert.match(html, /data-testid="territory-atmosphere-backdrop"/);
      assert.match(html, new RegExp(`data-territory-id="${territoryId}"`));
      assert.match(html, new RegExp(`data-segment-variant="${segmentIndex}"`));
      assert.match(html, /pointer-events-none/);
      assert.match(html, /select-none/);
      assert.match(html, /aria-hidden="true"/);
      assert.match(html, /data-atmosphere-layer="ambient-wash"/);
      assert.match(html, /data-atmosphere-layer="distant-silhouettes"/);
      assert.match(html, /data-atmosphere-layer="margin-vignettes"/);
      assert.match(html, /data-atmosphere-layer="warm-glints"/);
      assert.doesNotMatch(
        html,
        /#231B15/i,
        'Recessed board atmosphere backdrop must avoid heavy #231B15 foreground ink strokes'
      );
    }
  }

  const journeySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/JourneyView.tsx'),
    'utf8'
  );
  assert.match(journeySrc, /<TerritoryAtmosphereBackdrop/);
  assert.match(journeySrc, /className="absolute inset-0 z-\[1\] w-full h-full pointer-events-none"/);
  assert.doesNotMatch(journeySrc, /const TerritoryScenery:/);
});

test('Responsive layout refinements preserve GameSaveData v6 exact 19-key schema', () => {
  const save = createDefaultSaveData('tester-layout');
  assert.equal(save.version, 6);
  assert.equal(Object.keys(save).length, 19);
});



