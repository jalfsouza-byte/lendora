export interface JourneyHudRevealState {
  isHudVisible: boolean;
  baselineScrollY: number | null;
  programmaticScrollUntilMs: number;
}

export const JOURNEY_HUD_SCROLL_REVEAL_THRESHOLD_PX = 18;
export const JOURNEY_PROGRAMMATIC_SCROLL_GUARD_MS = 320;
export const JOURNEY_SMOOTH_SCROLL_GUARD_MS = 700;

export function createInitialJourneyHudRevealState(
  nowMs = 0,
  guardMs = JOURNEY_PROGRAMMATIC_SCROLL_GUARD_MS
): JourneyHudRevealState {
  return {
    isHudVisible: false,
    baselineScrollY: null,
    programmaticScrollUntilMs: nowMs + guardMs,
  };
}

export function resetJourneyHudForEntryFocus(
  nowMs: number,
  prefersReducedMotion: boolean,
  isInitialMount: boolean
): JourneyHudRevealState {
  const isInstant = prefersReducedMotion || isInitialMount;
  return {
    isHudVisible: false,
    baselineScrollY: null,
    programmaticScrollUntilMs:
      nowMs +
      (isInstant
        ? JOURNEY_PROGRAMMATIC_SCROLL_GUARD_MS
        : JOURNEY_SMOOTH_SCROLL_GUARD_MS),
  };
}

export function clearProgrammaticScrollGuardOnUserIntent(
  state: JourneyHudRevealState,
  currentScrollY: number
): JourneyHudRevealState {
  return {
    ...state,
    baselineScrollY: state.baselineScrollY ?? currentScrollY,
    programmaticScrollUntilMs: 0,
  };
}

/**
 * Determines whether the player's current tile/position has moved outside
 * the comfortable visible band of the viewport.
 */
export function isCurrentTileAwayFromViewport(params: {
  tileRectTop: number;
  tileRectBottom: number;
  viewportHeight: number;
  topSafeOffsetPx?: number;
  bottomSafeOffsetPx?: number;
}): boolean {
  const topBound = params.topSafeOffsetPx ?? 56;
  const bottomBound = params.viewportHeight - (params.bottomSafeOffsetPx ?? 96);
  return params.tileRectBottom < topBound || params.tileRectTop > bottomBound;
}

export function evaluateJourneyHudOnScroll(
  state: JourneyHudRevealState,
  params: {
    currentScrollY: number;
    nowMs: number;
    thresholdPx?: number;
    /** When provided, reveals the return bar ONLY when the current tile/position is outside the viewport and hides it again when viewing the current position. */
    isCurrentTileOutOfView?: boolean;
  }
): JourneyHudRevealState {
  const {
    currentScrollY,
    nowMs,
    thresholdPx = JOURNEY_HUD_SCROLL_REVEAL_THRESHOLD_PX,
    isCurrentTileOutOfView,
  } = params;

  // Absorb programmatic scroll events fired by entry auto-focus or return-to-pawn jumps
  // so the return strip stays hidden while centering on the player's own position.
  if (nowMs < state.programmaticScrollUntilMs) {
    return {
      ...state,
      isHudVisible: false,
      baselineScrollY: currentScrollY,
    };
  }

  if (typeof isCurrentTileOutOfView === 'boolean') {
    if (state.isHudVisible === isCurrentTileOutOfView) {
      return state.baselineScrollY === null
        ? { ...state, baselineScrollY: currentScrollY }
        : state;
    }
    return {
      ...state,
      baselineScrollY: state.baselineScrollY ?? currentScrollY,
      isHudVisible: isCurrentTileOutOfView,
    };
  }

  if (state.baselineScrollY === null) {
    return {
      ...state,
      baselineScrollY: currentScrollY,
    };
  }

  const movedAway =
    Math.abs(currentScrollY - state.baselineScrollY) >= thresholdPx;

  if (movedAway === state.isHudVisible) {
    return state;
  }

  return {
    ...state,
    isHudVisible: movedAway,
  };
}

export function resolveJourneyEntryScrollBehavior(
  prefersReducedMotion: boolean,
  isInitialMount: boolean
): ScrollBehavior {
  if (prefersReducedMotion || isInitialMount) {
    return 'auto';
  }
  return 'smooth';
}

export function shouldAutoFocusPlayerOnJourneyEntry(params: {
  hasPendingExternalFocusRequest: boolean;
  isReadingMode: boolean;
}): boolean {
  return !params.hasPendingExternalFocusRequest && !params.isReadingMode;
}

/**
 * Overlaid reading action buttons ("Girar Roleta" / "Leitura Livre") are shown
 * ONLY while the player's pawn/current position is visible on screen (i.e. when
 * the away-from-character return strip is hidden) and outside active Reading Mode.
 */
export function shouldShowBoardReadingActions(params: {
  isReadingMode: boolean;
  isReturnStripVisible: boolean;
}): boolean {
  return !params.isReadingMode && !params.isReturnStripVisible;
}

export const JOURNEY_HUD_DEFAULT_HEIGHT_PX = 104;
export const JOURNEY_HUD_MIN_HEIGHT_PX = 96;
export const JOURNEY_HUD_CLEARANCE_GAP_PX = 6;

/**
 * Computes the top clearance (in px) reserved above the territory list whenever
 * the floating return-to-pawn HUD is visible, ensuring the first territory card
 * always starts cleanly below the HUD's bottom edge without clipping or overlap.
 */
export function computeJourneyHudTopClearancePx(params: {
  isHudVisible: boolean;
  measuredHudHeightPx?: number;
  gapPx?: number;
}): number {
  if (!params.isHudVisible) return 0;
  const rawHeight =
    typeof params.measuredHudHeightPx === 'number' &&
    Number.isFinite(params.measuredHudHeightPx) &&
    params.measuredHudHeightPx > 0
      ? Math.ceil(params.measuredHudHeightPx)
      : JOURNEY_HUD_DEFAULT_HEIGHT_PX;
  const gap = params.gapPx ?? JOURNEY_HUD_CLEARANCE_GAP_PX;
  return Math.max(JOURNEY_HUD_MIN_HEIGHT_PX, rawHeight) + gap;
}


