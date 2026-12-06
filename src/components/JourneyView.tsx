import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Expand,
  Flag,
  Gift,
  Grid2x2,
  Lock,
  MapPin,
  Play,
  RotateCw,
  ScrollText,
  Sparkles,
  Timer,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  BOARD_CHALLENGE_CHESTS,
  BOARD_ROUTE_VERSION_CLASSIC,
  BOARD_TERRITORIES,
  BOARD_TILES,
  EXPEDITION_BOARD_LENGTH,
  GAME_CONFIG,
  PAWNS,
  TROPHY_CATALOG,
  getChallengeChestAfterSegment,
  getChallengeChestById,
  getExpeditionProgressPercent,
  getSegmentForTile,
  getTerritoryForTile as getConfigTerritoryForTile,
  isRelicTile,
  type BoardTerritoryDefinition,
} from '@/src/config/gameConfig';
import {
  evaluateChallengeChestStatus,
} from '@/src/engine/coinEconomy';
import type { CoinWalletState } from '@/src/types/coins';
import {
  ChallengeChestConnector,
  ChallengeChestModal,
} from '@/src/components/journey/ChallengeChestNode';
import {
  clearProgrammaticScrollGuardOnUserIntent,
  createInitialJourneyHudRevealState,
  evaluateJourneyHudOnScroll,
  isCurrentTileAwayFromViewport,
  resetJourneyHudForEntryFocus,
  resolveJourneyEntryScrollBehavior,
  shouldAutoFocusPlayerOnJourneyEntry,
  shouldShowBoardReadingActions,
  type JourneyHudRevealState,
} from '@/src/components/journey/journeyViewportBehavior';
import {
  TerritoryNextTileHalo,
  TerritoryTileBackdrop,
} from '@/src/components/journey/TerritoryTileBackdrop';
import {
  resolveNormalTileToneColors,
  resolveTrailTileRole,
  resolveTrailTileVisual,
} from '@/src/components/journey/territoryTileShapes';
import {
  evaluateEpicEligibility,
  evaluateFreeReadingProgress,
  getMissionStatusLabel,
  getVisualTargetForBoard,
  isFreeReadingMission,
  isReadingModeLocked,
} from '@/src/engine/gameEngine';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import type {
  AdventureClub,
  ClubProgressSyncStatus,
} from '@/src/types/club';
import type {
  BingoCell,
  BoardTile,
  ChallengeTileDiscovery,
  GameSaveData,
  JourneyAchievementRecord,
  JourneyPlayerMarker,
  ScreenId,
  TileKind,
} from '@/src/types/game';
import {
  BoardPawnToken,
  PawnAvatar,
  TileSpecialIcon,
} from '@/src/components/IllustratedIcons';
import {
  deriveFriendPawnBadges,
  deriveOwnPawnBadges,
  getPlayerPawnColor,
} from '@/src/components/pawnVisuals';
import {
  JourneyMobileHud,
  type JourneyHudSheetId,
} from '@/src/components/journey/JourneyMobileHud';
import { formatRelativeClubSyncTime } from '@/src/firebase/clubProgressHelpers';
import {
  AchievementArtwork,
  ChallengeTileBadge,
  type ChallengeTileVisualState,
  RelicArtifactArtwork,
  TileAchievementCluster,
} from '@/src/components/JourneyCollectibles';
import { soundFX } from '@/src/utils/sound';
import { usePrefersReducedMotion } from '@/src/utils/usePrefersReducedMotion';

export interface JourneyFocusRequest {
  tileIndex: number;
  lapNumber?: number | null;
  nonce: number;
}

export interface JourneyViewProps {
  saveData: GameSaveData;
  formattedTimer: string | null;
  elapsedMs?: number;
  isMissionTimerFinished?: boolean;
  settledSteps: number;
  settledTile: number;
  suppressEventModal?: boolean;
  /** Active Adventure Club metadata (null when solo) */
  activeClub?: AdventureClub | null;
  /** Discreet real-time sync state for shared club positions */
  clubSyncStatus?: ClubProgressSyncStatus;
  /** Whether the current player opted into sharing their own board position with the club */
  ownSharingEnabled?: boolean;
  /** Optional multiplayer co-occupancy markers (active fellow Club explorers) */
  otherPlayers?: JourneyPlayerMarker[];
  /** Optional multiplayer achievements from Club members (private rewards redacted automatically) */
  otherPlayersAchievements?: JourneyAchievementRecord[];
  /** External jump-to-tile trigger (e.g., clicking a Chronicle entry or Explorer) */
  focusTileRequest?: JourneyFocusRequest | null;
  /** Incremented whenever the user clicks/activates the Jornada tab to focus their current tile and reset top HUD to collapsed */
  journeyEntryNonce?: number;
  /** Derived daily reading streak summary (optional for compact Journey HUD) */
  streakSummary?: ReadingStreakSummary;
  /** Local Reading Coins wallet (tracks optional map Challenge Chests without touching GameSaveData v6) */
  coinWallet?: CoinWalletState;
  onAcceptChallengeChest?: (chestId: string) => void;
  onSkipChallengeChest?: (chestId: string) => void;
  onClaimChallengeChest?: (chestId: string) => void;
  onBoardSettled: (totalSteps: number, currentTile: number) => void;
  onNavigate: (screen: ScreenId) => void;
  onOpenClubRhythm?: () => void;
  onOpenRoulette: () => void;
  onOpenFreeReading: () => void;
  onOpenChronicle: () => void;
  onDismissEvent: (eventId?: string) => void;
  onMarkBingoCell: (
    cellId: string,
    bookId?: string
  ) => {
    stepsEarned: number;
    newLinesCount: number;
    completedFullCard: boolean;
  };
  onSaveChallengeForLater: () => void;
  onIgnoreChallengeOffer: () => void;
  onDismissChallengeOffer: () => void;
  onToggleClaimReward: (rewardId: string) => void;
}

interface TerritoryChapter {
  id: number;
  name: string;
  shortName: string;
  subtitle: string;
  rangeLabel: string;
  startTile: number;
  endTile: number;
  surfaceBg: string;
  headerBg: string;
  headerText: string;
  accentHex: string;
  normalBg: string;
  normalRing: string;
  traversedBg: string;
  traversedRing: string;
  mascotImage: string;
  mascotBg: string;
  mascotAlt: string;
  segments: BoardTerritoryDefinition['segments'];
}

const TERRITORY_PALETTES: Record<
  number,
  {
    surfaceBg: string;
    headerBg: string;
    headerText: string;
    accentHex: string;
    normalBg: string;
    normalRing: string;
    traversedBg: string;
    traversedRing: string;
    mascotImage: string;
    mascotBg: string;
    mascotAlt: string;
  }
> = {
  // Território 1 (1–40): Bosques / Manhã (#7FB069 / #157A4B)
  1: {
    surfaceBg: '#F2F6EA',
    headerBg: '#157A4B',
    headerText: '#FAF5E8',
    accentHex: '#7FB069',
    normalBg: '#FAF5E8',
    normalRing: '#7FB069',
    traversedBg: '#CBE4BD',
    traversedRing: '#157A4B',
    mascotImage: '/images/sapo.png',
    mascotBg: '#7FB069',
    mascotAlt: 'Sapo Cronista',
  },
  // Território 2 (41–80): Arquivo / Pergaminhos (#D9910F / #C99E5C)
  2: {
    surfaceBg: '#F8F1E1',
    headerBg: '#9A6312',
    headerText: '#FAF5E8',
    accentHex: '#D9910F',
    normalBg: '#FAF5E8',
    normalRing: '#C99E5C',
    traversedBg: '#F2D9A2',
    traversedRing: '#B4730A',
    mascotImage: '/images/coruja.png',
    mascotBg: '#C99E5C',
    mascotAlt: 'Coruja Erudita',
  },
  // Território 3 (81–120): Costa / Cartografia (#8FA3C9 / #1C56D9)
  3: {
    surfaceBg: '#EEF2F8',
    headerBg: '#1C56D9',
    headerText: '#FAF5E8',
    accentHex: '#8FA3C9',
    normalBg: '#FAF5E8',
    normalRing: '#8FA3C9',
    traversedBg: '#CCD9F0',
    traversedRing: '#1C56D9',
    mascotImage: '/images/gato.png',
    mascotBg: '#8FA3C9',
    mascotAlt: 'Gato Arquivista',
  },
  // Território 4 (121–160): Cume / Lareira Estelar (#F5CE52 / #D63B27)
  4: {
    surfaceBg: '#FBF2DF',
    headerBg: '#B83220',
    headerText: '#FAF5E8',
    accentHex: '#F5CE52',
    normalBg: '#FAF5E8',
    normalRing: '#E07A5F',
    traversedBg: '#FBE08B',
    traversedRing: '#D63B27',
    mascotImage: '/images/raposa.png',
    mascotBg: '#E07A5F',
    mascotAlt: 'Raposa Cartógrafa',
  },
};

const TERRITORIES: TerritoryChapter[] = BOARD_TERRITORIES.map((ter) => {
  const pal = TERRITORY_PALETTES[ter.id] ?? TERRITORY_PALETTES[1];
  return {
    id: ter.id,
    name: ter.name,
    shortName: ter.shortName,
    subtitle: ter.subtitle,
    rangeLabel: `Casas ${String(ter.rangeStart).padStart(2, '0')}–${ter.rangeEnd}`,
    startTile: ter.rangeStart,
    endTile: ter.rangeEnd,
    ...pal,
    segments: ter.segments,
  };
});

// Fluid sinuous S-curve horizontal percentages with breathing room on both sides for SVG scenery
const ZIGZAG_X_PCT = [50, 67, 74, 63, 45, 28, 26, 40, 58, 70];
const SVG_WIDTH = 360;
const ROW_HEIGHT_DEFAULT = 88;
const ROW_HEIGHT_CURRENT = 126;

export function getTerritoryForTile(tileIndex: number): TerritoryChapter {
  const cfg = getConfigTerritoryForTile(tileIndex);
  return TERRITORIES.find((t) => t.id === cfg.id) ?? TERRITORIES[0];
}

function getTileColors(
  index: number,
  kind: TileKind,
  isCurrent: boolean,
  isTraversed: boolean,
  challengeState?: ChallengeTileVisualState
): { bg: string; text: string; ring: string } {
  if (isCurrent) {
    return { bg: '#F5CE52', text: '#231B15', ring: '#231B15' };
  }
  switch (kind) {
    case 'start':
      return { bg: '#145338', text: '#FAF5E8', ring: '#231B15' };
    case 'finish':
      return { bg: '#D63B27', text: '#FAF5E8', ring: '#F5CE52' };
    case 'challenge': {
      if (challengeState === 'stamped') {
        return { bg: '#D63B27', text: '#FAF5E8', ring: '#231B15' };
      }
      if (challengeState === 'eligible') {
        return { bg: '#F5CE52', text: '#231B15', ring: '#D63B27' };
      }
      if (challengeState === 'discovered') {
        return { bg: '#FAF5E8', text: '#231B15', ring: '#1C56D9' };
      }
      return { bg: '#F2EBD9', text: '#231B15', ring: '#D9910F' };
    }
    case 'portal':
      return { bg: '#1C56D9', text: '#FAF5E8', ring: '#231B15' };
    case 'chest':
      return { bg: '#F5CE52', text: '#231B15', ring: '#231B15' };
    case 'fountain':
      return { bg: '#0E7490', text: '#FAF5E8', ring: '#231B15' };
    case 'tavern':
      return { bg: '#B45309', text: '#FAF5E8', ring: '#231B15' };
    case 'observatory':
      return { bg: '#145338', text: '#FAF5E8', ring: '#F5CE52' };
    default: {
      const territory = getTerritoryForTile(index);
      return isTraversed
        ? {
            bg: territory.traversedBg,
            text: '#231B15',
            ring: territory.traversedRing,
          }
        : {
            bg: territory.normalBg,
            text: '#231B15',
            ring: territory.normalRing,
          };
    }
  }
}

function getAchievementKindLabel(
  kind: JourneyAchievementRecord['kind']
): string {
  switch (kind) {
    case 'bingo_stamp':
      return 'Carimbo do Bingo';
    case 'relic':
      return 'Relíquia Permanente';
    case 'personal_reward':
      return 'Recompensa Pessoal';
    case 'territory_milestone':
      return 'Marco de Território';
    case 'lap_milestone':
      return 'Marco de Volta';
    case 'virtual_collectible':
      return 'Item Colecionável';
    case 'trophy':
    default:
      return 'Troféu Literário';
  }
}

function getBingoCategoryLabel(category?: BingoCell['category']): string {
  switch (category) {
    case 'session':
      return 'Desafio de Sessão';
    case 'book':
      return 'Desafio de Livro';
    default:
      return 'Desafio Literário';
  }
}

function buildSmoothCurvePath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const midY = (p0.y + p1.y) / 2;
    d += ` C ${p0.x.toFixed(1)} ${midY.toFixed(1)}, ${p1.x.toFixed(1)} ${midY.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

const TerritoryScenery: React.FC<{
  territoryId: number;
  variant?: 'primary' | 'secondary';
}> = ({ territoryId, variant = 'primary' }) => {
  switch (territoryId) {
    // Território 1: Bosques / Manhã (árvores, folhas, lanternas, placa de marco)
    case 1:
      return variant === 'primary' ? (
        <>
          <svg
            viewBox="0 0 88 70"
            className="absolute left-2 sm:left-4 top-20 w-16 sm:w-20 h-14 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            <circle cx="24" cy="30" r="15" fill="#157A4B" stroke="#231B15" strokeWidth="2.2" />
            <circle cx="46" cy="23" r="18" fill="#7FB069" stroke="#231B15" strokeWidth="2.2" />
            <circle cx="64" cy="34" r="13" fill="#145338" stroke="#231B15" strokeWidth="2.2" />
            <rect x="42" y="40" width="8" height="18" rx="2" fill="#8C5327" stroke="#231B15" strokeWidth="2" />
            <path d="M 16 58 Q 44 53 74 58" fill="none" stroke="#7FB069" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <svg
            viewBox="0 0 58 64"
            className="absolute right-2.5 sm:right-5 top-[50%] w-12 sm:w-14 h-14 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Morning lantern */}
            <path d="M 29 6 L 29 14" stroke="#231B15" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M 19 16 Q 29 11 39 16 L 36 21 L 22 21 Z" fill="#145338" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <rect x="20" y="21" width="18" height="22" rx="4" fill="#F5CE52" stroke="#231B15" strokeWidth="2" />
            <ellipse cx="29" cy="32" rx="5" ry="7" fill="#FAF5E8" opacity="0.85" />
            <rect x="17" y="43" width="24" height="5" rx="2" fill="#145338" stroke="#231B15" strokeWidth="2" />
            <circle cx="11" cy="26" r="2.2" fill="#F5CE52" />
            <circle cx="47" cy="22" r="2.5" fill="#F5CE52" />
          </svg>
        </>
      ) : (
        <>
          <svg
            viewBox="0 0 68 58"
            className="absolute left-2.5 sm:left-4 top-[42%] w-14 h-12 opacity-85 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Wooden milestone signpost */}
            <rect x="30" y="14" width="6" height="36" rx="2" fill="#8C5327" stroke="#231B15" strokeWidth="2" />
            <polygon points="10,16 48,16 56,23 48,30 10,30" fill="#F2EBD9" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <line x1="17" y1="23" x2="41" y2="23" stroke="#157A4B" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <svg
            viewBox="0 0 64 50"
            className="absolute right-3 sm:right-5 top-24 w-13 h-10 opacity-85 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Foliage leaves */}
            <path d="M 10 34 C 12 14, 34 10, 44 20 C 36 34, 20 38, 10 34 Z" fill="#7FB069" stroke="#231B15" strokeWidth="2" />
            <path d="M 12 33 Q 27 24 41 21" fill="none" stroke="#145338" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M 34 40 C 40 28, 54 28, 58 36 C 50 44, 40 44, 34 40 Z" fill="#157A4B" stroke="#231B15" strokeWidth="1.8" />
          </svg>
        </>
      );

    // Território 2: Arquivo / Pergaminhos (livros empilhados, penas, pergaminhos)
    case 2:
      return variant === 'primary' ? (
        <>
          <svg
            viewBox="0 0 72 60"
            className="absolute left-2 sm:left-4 top-22 w-16 h-13 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Stacked archival books */}
            <rect x="8" y="38" width="52" height="12" rx="3" fill="#C99E5C" stroke="#231B15" strokeWidth="2.2" />
            <line x1="16" y1="44" x2="50" y2="44" stroke="#FAF5E8" strokeWidth="2" strokeLinecap="round" />
            <rect x="14" y="25" width="46" height="12" rx="3" fill="#145338" stroke="#231B15" strokeWidth="2.2" />
            <rect x="10" y="12" width="44" height="12" rx="3" fill="#F5CE52" stroke="#231B15" strokeWidth="2.2" />
            <circle cx="20" cy="18" r="2" fill="#231B15" />
          </svg>
          <svg
            viewBox="0 0 64 60"
            className="absolute right-2.5 sm:right-5 top-[52%] w-14 h-13 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Unrolled parchment scroll with wax seal */}
            <rect x="14" y="12" width="36" height="36" rx="4" fill="#FAF5E8" stroke="#231B15" strokeWidth="2.2" />
            <rect x="10" y="10" width="44" height="7" rx="3.5" fill="#C99E5C" stroke="#231B15" strokeWidth="2" />
            <rect x="10" y="43" width="44" height="7" rx="3.5" fill="#C99E5C" stroke="#231B15" strokeWidth="2" />
            <line x1="22" y1="24" x2="42" y2="24" stroke="#231B15" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
            <line x1="22" y1="31" x2="36" y2="31" stroke="#231B15" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
            <circle cx="42" cy="36" r="5.5" fill="#D63B27" stroke="#231B15" strokeWidth="1.8" />
          </svg>
        </>
      ) : (
        <>
          <svg
            viewBox="0 0 64 60"
            className="absolute left-2.5 sm:left-4 top-[46%] w-14 h-13 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Quill feather & inkwell */}
            <path d="M 46 8 C 30 14, 24 28, 22 42 C 34 36, 46 24, 46 8 Z" fill="#F5CE52" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <path d="M 42 13 Q 30 26 19 46" fill="none" stroke="#231B15" strokeWidth="2" strokeLinecap="round" />
            <rect x="12" y="42" width="16" height="12" rx="3" fill="#231B15" />
            <rect x="14" y="38" width="12" height="5" rx="1.5" fill="#C99E5C" stroke="#231B15" strokeWidth="1.8" />
          </svg>
          <svg
            viewBox="0 0 60 44"
            className="absolute right-3 sm:right-5 top-24 w-13 h-10 opacity-85 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Open folio */}
            <path d="M 6 34 L 6 12 Q 18 8 30 14 Q 42 8 54 12 L 54 34 Q 42 30 30 35 Q 18 30 6 34 Z" fill="#FAF5E8" stroke="#231B15" strokeWidth="2.2" strokeLinejoin="round" />
            <line x1="30" y1="14" x2="30" y2="35" stroke="#231B15" strokeWidth="1.8" />
            <path d="M 38 12 L 38 24 L 41 21 L 44 24 L 44 12" fill="#D9910F" stroke="#231B15" strokeWidth="1.5" />
          </svg>
        </>
      );

    // Território 3: Costa / Cartografia (bússolas, ondas, mapas)
    case 3:
      return variant === 'primary' ? (
        <>
          <svg
            viewBox="0 0 68 68"
            className="absolute left-2 sm:left-4 top-22 w-15 h-15 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Cartographer compass rose */}
            <circle cx="34" cy="34" r="24" fill="#FAF5E8" stroke="#231B15" strokeWidth="2.2" />
            <circle cx="34" cy="34" r="18" fill="none" stroke="#8FA3C9" strokeWidth="1.6" strokeDasharray="3 3" />
            <polygon points="34,12 40,34 34,30 28,34" fill="#1C56D9" stroke="#231B15" strokeWidth="1.8" strokeLinejoin="round" />
            <polygon points="34,56 40,34 34,38 28,34" fill="#F5CE52" stroke="#231B15" strokeWidth="1.8" strokeLinejoin="round" />
            <circle cx="34" cy="34" r="3.5" fill="#231B15" />
          </svg>
          <svg
            viewBox="0 0 76 48"
            className="absolute right-2.5 sm:right-4 top-[52%] w-16 h-11 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Coastal waves & paper boat */}
            <polygon points="18,26 56,26 48,34 26,34" fill="#FAF5E8" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="28,26 37,9 46,26" fill="#F5CE52" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <path d="M 6 38 Q 18 32 30 38 T 54 38 T 70 38" fill="none" stroke="#1C56D9" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M 12 44 Q 24 39 36 44 T 62 44" fill="none" stroke="#8FA3C9" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </>
      ) : (
        <>
          <svg
            viewBox="0 0 68 48"
            className="absolute left-2.5 sm:left-4 top-[45%] w-15 h-11 opacity-85 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Gentle sea waves */}
            <path d="M 6 18 Q 18 10 30 18 T 54 18" fill="none" stroke="#8FA3C9" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M 12 30 Q 24 22 36 30 T 62 30" fill="none" stroke="#1C56D9" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
            <circle cx="52" cy="12" r="3" fill="#F5CE52" stroke="#231B15" strokeWidth="1.5" />
          </svg>
          <svg
            viewBox="0 0 64 56"
            className="absolute right-3 sm:right-5 top-24 w-14 h-12 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Folded coastal map */}
            <polygon points="8,14 24,10 24,44 8,48" fill="#FAF5E8" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="24,10 40,15 40,48 24,44" fill="#F2EBD9" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="40,15 56,10 56,44 40,48" fill="#FAF5E8" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <path d="M 14 34 Q 28 24 46 28" fill="none" stroke="#1C56D9" strokeWidth="2" strokeDasharray="3 3" strokeLinecap="round" />
            <circle cx="48" cy="27" r="3" fill="#D63B27" />
          </svg>
        </>
      );

    // Território 4: Cume / Lareira Estelar (estrelas douradas, bandeiras, pavilhão)
    case 4:
    default:
      return variant === 'primary' ? (
        <>
          <svg
            viewBox="0 0 66 64"
            className="absolute left-2.5 sm:left-4 top-20 w-15 h-14 opacity-95 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Summit stars & heraldic flag */}
            <line x1="20" y1="10" x2="20" y2="56" stroke="#231B15" strokeWidth="2.6" strokeLinecap="round" />
            <polygon points="20,12 54,20 20,30" fill="#D63B27" stroke="#231B15" strokeWidth="2.2" strokeLinejoin="round" />
            <polygon points="32,18 34,22 38,22 35,24 36,28 32,26 28,28 29,24 26,22 30,22" fill="#F5CE52" />
            <polygon points="54,40 56,45 61,46 57,49 58,54 54,51 50,54 51,49 47,46 52,45" fill="#F5CE52" stroke="#231B15" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <svg
            viewBox="0 0 80 72"
            className="absolute right-2 sm:right-4 top-[52%] w-16 h-14 opacity-95 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Starry hearth pavilion */}
            <rect x="14" y="36" width="52" height="28" rx="4" fill="#FAF5E8" stroke="#231B15" strokeWidth="2.2" />
            <path d="M 18 36 A 22 22 0 0 1 62 36 Z" fill="#D63B27" stroke="#231B15" strokeWidth="2.2" />
            <polygon points="40,4 36,14 44,14" fill="#F5CE52" stroke="#231B15" strokeWidth="1.8" />
            <rect x="33" y="48" width="14" height="16" rx="7" fill="#231B15" />
            <circle cx="12" cy="18" r="3" fill="#F5CE52" stroke="#231B15" strokeWidth="1.3" />
            <circle cx="68" cy="14" r="2.5" fill="#F5CE52" stroke="#231B15" strokeWidth="1.3" />
          </svg>
        </>
      ) : (
        <>
          <svg
            viewBox="0 0 62 56"
            className="absolute left-2.5 sm:left-4 top-[44%] w-14 h-12 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Golden star cluster */}
            <polygon points="24,10 28,21 40,22 30,29 33,40 24,33 15,40 18,29 8,22 20,21" fill="#F5CE52" stroke="#231B15" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="48" cy="14" r="3.5" fill="#D63B27" stroke="#231B15" strokeWidth="1.5" />
            <circle cx="46" cy="40" r="2.5" fill="#F5CE52" stroke="#231B15" strokeWidth="1.4" />
          </svg>
          <svg
            viewBox="0 0 56 56"
            className="absolute right-3 sm:right-5 top-24 w-12 h-12 opacity-90 pointer-events-none select-none"
            aria-hidden="true"
          >
            <circle cx="28" cy="28" r="21" fill="#F5CE52" stroke="#231B15" strokeWidth="2.2" />
            <path d="M 17 34 L 17 22 Q 28 17 28 24 Q 28 17 39 22 L 39 34 Q 28 30 28 35 Q 28 30 17 34 Z" fill="#FAF5E8" stroke="#231B15" strokeWidth="2" />
          </svg>
        </>
      );
  }
};

export const JourneyView: React.FC<JourneyViewProps> = ({
  saveData,
  formattedTimer,
  elapsedMs = 0,
  isMissionTimerFinished = false,
  settledSteps,
  settledTile,
  suppressEventModal = false,
  activeClub = null,
  clubSyncStatus = 'idle',
  ownSharingEnabled = false,
  otherPlayers = [],
  otherPlayersAchievements = [],
  focusTileRequest = null,
  journeyEntryNonce = 0,
  streakSummary,
  coinWallet,
  onAcceptChallengeChest,
  onSkipChallengeChest,
  onClaimChallengeChest,
  onBoardSettled,
  onNavigate,
  onOpenClubRhythm,
  onOpenRoulette,
  onOpenFreeReading,
  onOpenChronicle,
  onDismissEvent,
  onMarkBingoCell,
  onSaveChallengeForLater,
  onIgnoreChallengeOffer,
  onDismissChallengeOffer,
  onToggleClaimReward,
}) => {
  const {
    profile,
    board,
    dailyProgress,
    activeMission,
    adventureLog,
    bingo,
    epicMissions,
    books,
    missionHistory,
    unlockedTrophies,
    personalRewards,
    journeyAchievements = [],
    challengeTileDiscoveries = [],
    pendingChallengeOffer = null,
  } = saveData;

  const prefersReducedMotion = usePrefersReducedMotion();
  const isReadingMode = isReadingModeLocked(saveData);
  const pawnDef = PAWNS.find((p) => p.id === profile.pawnId) ?? PAWNS[0];
  const currentLapNumber = board.lapsCompleted + 1;

  const visualTargetTile = useMemo(
    () => getVisualTargetForBoard(board),
    [board]
  );

  const [displayedTile, setDisplayedTile] = useState<number>(() =>
    board.totalSteps > settledSteps ? settledTile : visualTargetTile
  );
  const [isHopping, setIsHopping] = useState(false);
  const [highlightedTile, setHighlightedTile] = useState<number | null>(null);
  const [selectedTile, setSelectedTile] = useState<BoardTile | null>(null);
  const [selectedChallengeChestId, setSelectedChallengeChestId] = useState<
    string | null
  >(null);
  const [inspectedAchievements, setInspectedAchievements] = useState<
    JourneyAchievementRecord[] | null
  >(null);
  const [inspectedIndex, setInspectedIndex] = useState(0);
  const [selectedChallengeBookId, setSelectedChallengeBookId] = useState('');
  const [selectedLapFilter, setSelectedLapFilter] = useState<
    'current' | 'all' | number
  >('current');

  const challengeChestEvaluations = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof evaluateChallengeChestStatus>
    >();
    if (!coinWallet) return map;
    for (const chest of BOARD_CHALLENGE_CHESTS) {
      map.set(
        chest.id,
        evaluateChallengeChestStatus({
          chest,
          wallet: coinWallet,
          board,
          missionHistory,
        })
      );
    }
    return map;
  }, [coinWallet, board, missionHistory]);

  const selectedChallengeChest = selectedChallengeChestId
    ? getChallengeChestById(selectedChallengeChestId) ?? null
    : null;
  const selectedChallengeChestEval = selectedChallengeChest
    ? challengeChestEvaluations.get(selectedChallengeChest.id) ?? null
    : null;
  const [expandedTerritories, setExpandedTerritories] = useState<number[]>(() => [
    getTerritoryForTile(
      board.totalSteps > settledSteps ? settledTile : visualTargetTile
    ).id,
  ]);
  const [selectedExplorer, setSelectedExplorer] =
    useState<JourneyPlayerMarker | null>(null);
  const [inspectedTileExplorers, setInspectedTileExplorers] = useState<{
    tileIndex: number;
    markers: JourneyPlayerMarker[];
  } | null>(null);
  const [animatedFriendTiles, setAnimatedFriendTiles] = useState<
    Record<string, number>
  >({});
  const [movingFriendIds, setMovingFriendIds] = useState<Record<string, boolean>>(
    {}
  );
  const [recentlyMovedFriendIds, setRecentlyMovedFriendIds] = useState<
    Record<string, boolean>
  >({});
  const [activeHudSheet, setActiveHudSheet] =
    useState<JourneyHudSheetId | null>(null);
  const [isTopHudVisible, setIsTopHudVisible] = useState(false);
  const isReadingActionsVisible =
    !isReadingMode &&
    shouldShowBoardReadingActions({
      isReadingMode,
      isReturnStripVisible: isTopHudVisible,
    });

  const hudRevealStateRef = useRef<JourneyHudRevealState>(
    createInitialJourneyHudRevealState(
      typeof Date !== 'undefined' ? Date.now() : 0
    )
  );
  const hasCompletedInitialEntryRef = useRef(false);
  const displayedTileRef = useRef(displayedTile);
  displayedTileRef.current = displayedTile;
  const focusTileRequestRef = useRef(focusTileRequest);
  focusTileRequestRef.current = focusTileRequest;

  const tileRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const territoryRefs = useRef<Record<number, HTMLElement | null>>({});
  const knownFriendTargetsRef = useRef<Record<string, number>>({});
  const friendIntervalsRef = useRef<Record<string, number>>({});
  const friendHighlightTimersRef = useRef<Record<string, number>>({});

  const ensureTerritoryExpanded = useCallback((territoryId: number) => {
    setExpandedTerritories((prev) =>
      prev.includes(territoryId) ? prev : [...prev, territoryId].sort((a, b) => a - b)
    );
  }, []);

  const toggleTerritoryExpanded = useCallback((territoryId: number) => {
    setExpandedTerritories((prev) =>
      prev.includes(territoryId)
        ? prev.filter((id) => id !== territoryId)
        : [...prev, territoryId].sort((a, b) => a - b)
    );
  }, []);

  const allTerritoriesExpanded = expandedTerritories.length === TERRITORIES.length;

  const toggleExpandAllTerritories = useCallback(() => {
    setExpandedTerritories((prev) =>
      prev.length === TERRITORIES.length
        ? [getTerritoryForTile(displayedTile).id]
        : TERRITORIES.map((t) => t.id)
    );
  }, [displayedTile]);

  // Close inspector dialogs when Reading Mode engages
  useEffect(() => {
    if (isReadingMode) {
      setSelectedTile(null);
      setSelectedChallengeChestId(null);
      setInspectedAchievements(null);
      setSelectedExplorer(null);
      setInspectedTileExplorers(null);
      setActiveHudSheet(null);
    }
  }, [isReadingMode]);

  // Animate fellow club members' confirmed advances locally without ever auto-scrolling the viewer
  useEffect(() => {
    const activeIds = new Set(otherPlayers.map((p) => p.id));

    // Clean up intervals & state for removed or departed friends immediately
    for (const prevId of Object.keys(knownFriendTargetsRef.current)) {
      if (!activeIds.has(prevId)) {
        delete knownFriendTargetsRef.current[prevId];
        if (friendIntervalsRef.current[prevId]) {
          window.clearInterval(friendIntervalsRef.current[prevId]);
          delete friendIntervalsRef.current[prevId];
        }
        if (friendHighlightTimersRef.current[prevId]) {
          window.clearTimeout(friendHighlightTimersRef.current[prevId]);
          delete friendHighlightTimersRef.current[prevId];
        }
      }
    }

    setAnimatedFriendTiles((prev) => {
      let changed = false;
      const next: Record<string, number> = {};
      for (const id of Object.keys(prev)) {
        if (activeIds.has(id)) {
          next[id] = prev[id];
        } else {
          changed = true;
        }
      }
      for (const friend of otherPlayers) {
        if (next[friend.id] === undefined) {
          next[friend.id] = friend.tileIndex;
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    for (const friend of otherPlayers) {
      const prevTarget = knownFriendTargetsRef.current[friend.id];
      const nextTarget = friend.tileIndex;

      if (prevTarget === undefined) {
        // Initial appearance: place directly on confirmed tile with no artificial hop
        knownFriendTargetsRef.current[friend.id] = nextTarget;
        continue;
      }

      if (prevTarget === nextTarget) {
        continue;
      }

      knownFriendTargetsRef.current[friend.id] = nextTarget;

      if (friendIntervalsRef.current[friend.id]) {
        window.clearInterval(friendIntervalsRef.current[friend.id]);
        delete friendIntervalsRef.current[friend.id];
      }

      const forwardDist =
        nextTarget >= prevTarget
          ? nextTarget - prevTarget
          : EXPEDITION_BOARD_LENGTH - prevTarget + nextTarget;

      const triggerRecentGlow = (friendId: string) => {
        setRecentlyMovedFriendIds((prev) => ({ ...prev, [friendId]: true }));
        if (friendHighlightTimersRef.current[friendId]) {
          window.clearTimeout(friendHighlightTimersRef.current[friendId]);
        }
        friendHighlightTimersRef.current[friendId] = window.setTimeout(() => {
          setRecentlyMovedFriendIds((prev) => {
            if (!prev[friendId]) return prev;
            const copy = { ...prev };
            delete copy[friendId];
            return copy;
          });
          delete friendHighlightTimersRef.current[friendId];
        }, 2600);
      };

      if (prefersReducedMotion || forwardDist <= 0 || forwardDist > 12) {
        setAnimatedFriendTiles((prev) => ({
          ...prev,
          [friend.id]: nextTarget,
        }));
        setMovingFriendIds((prev) => {
          if (!prev[friend.id]) return prev;
          const copy = { ...prev };
          delete copy[friend.id];
          return copy;
        });
        triggerRecentGlow(friend.id);
        continue;
      }

      setMovingFriendIds((prev) => ({ ...prev, [friend.id]: true }));
      const friendId = friend.id;
      const intervalId = window.setInterval(() => {
        setAnimatedFriendTiles((prev) => {
          const current = prev[friendId] ?? prevTarget;
          if (current === nextTarget) {
            window.clearInterval(intervalId);
            delete friendIntervalsRef.current[friendId];
            setMovingFriendIds((mPrev) => {
              if (!mPrev[friendId]) return mPrev;
              const copy = { ...mPrev };
              delete copy[friendId];
              return copy;
            });
            triggerRecentGlow(friendId);
            return prev;
          }
          const stepped =
            current >= EXPEDITION_BOARD_LENGTH ? 1 : current + 1;
          if (stepped === nextTarget) {
            window.clearInterval(intervalId);
            delete friendIntervalsRef.current[friendId];
            window.setTimeout(() => {
              setMovingFriendIds((mPrev) => {
                if (!mPrev[friendId]) return mPrev;
                const copy = { ...mPrev };
                delete copy[friendId];
                return copy;
              });
              triggerRecentGlow(friendId);
            }, 140);
          }
          return { ...prev, [friendId]: stepped };
        });
      }, 170);
      friendIntervalsRef.current[friendId] = intervalId;
    }

    // Keep open explorer sheet synchronized or close it if that member left
    setSelectedExplorer((prev) => {
      if (!prev) return null;
      const refreshed = otherPlayers.find((p) => p.id === prev.id);
      return refreshed ?? null;
    });
  }, [otherPlayers, prefersReducedMotion]);

  // Clear friend animation timers on unmount
  useEffect(() => {
    return () => {
      for (const id of Object.keys(friendIntervalsRef.current)) {
        window.clearInterval(friendIntervalsRef.current[id]);
      }
      for (const id of Object.keys(friendHighlightTimersRef.current)) {
        window.clearTimeout(friendHighlightTimersRef.current[id]);
      }
    };
  }, []);

  // Step-by-step pawn hop animation (exact rules & Casa 40 wraparound preserved)
  useEffect(() => {
    if (suppressEventModal) return;

    if (displayedTile === visualTargetTile) {
      setIsHopping(false);
      if (board.pendingEvents.length === 0) {
        onBoardSettled(board.totalSteps, board.currentTile);
        if (highlightedTile !== null) {
          const clearTimer = window.setTimeout(() => {
            setHighlightedTile(null);
          }, 950);
          return () => window.clearTimeout(clearTimer);
        }
      }
      return;
    }

    if (prefersReducedMotion) {
      setDisplayedTile(visualTargetTile);
      setHighlightedTile(visualTargetTile);
      setIsHopping(false);
      return;
    }

    setIsHopping(true);
    let stepIndex = 0;
    let stopTimeoutId: number | null = null;

    const interval = window.setInterval(() => {
      setDisplayedTile((prev) => {
        if (prev === visualTargetTile) {
          window.clearInterval(interval);
          setIsHopping(false);
          return prev;
        }
        const next = prev >= GAME_CONFIG.boardLength ? 1 : prev + 1;
        soundFX.playPawnHop(stepIndex);
        setHighlightedTile(next);
        stepIndex += 1;
        if (next === visualTargetTile) {
          window.clearInterval(interval);
          stopTimeoutId = window.setTimeout(() => setIsHopping(false), 160);
        }
        return next;
      });
    }, 185);

    return () => {
      window.clearInterval(interval);
      if (stopTimeoutId !== null) window.clearTimeout(stopTimeoutId);
    };
  }, [
    suppressEventModal,
    displayedTile,
    visualTargetTile,
    board.pendingEvents.length,
    board.totalSteps,
    board.currentTile,
    prefersReducedMotion,
    onBoardSettled,
  ]);

  const scrollToTile = useCallback(
    (tileIdx: number, instant = false) => {
      const targetTerritoryId = getTerritoryForTile(tileIdx).id;
      ensureTerritoryExpanded(targetTerritoryId);

      const attemptScroll = () => {
        const el = tileRefs.current[tileIdx];
        if (!el || typeof el.scrollIntoView !== 'function') return false;
        el.scrollIntoView({
          behavior: instant || prefersReducedMotion ? 'auto' : 'smooth',
          block: 'center',
        });
        return true;
      };

      if (!attemptScroll()) {
        // Territory just expanded: scroll on next frame after DOM mounts
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            attemptScroll();
          });
        });
      }
    },
    [ensureTerritoryExpanded, prefersReducedMotion]
  );

  const jumpToTerritory = useCallback(
    (territoryId: number) => {
      ensureTerritoryExpanded(territoryId);
      const ter = TERRITORIES.find((t) => t.id === territoryId);
      if (!ter) return;
      const isPawnInTerritory =
        displayedTile >= ter.startTile && displayedTile <= ter.endTile;
      if (isPawnInTerritory) {
        scrollToTile(displayedTile, false);
        return;
      }
      window.requestAnimationFrame(() => {
        const el = territoryRefs.current[territoryId];
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: 'start',
          });
        }
      });
    },
    [displayedTile, ensureTerritoryExpanded, prefersReducedMotion, scrollToTile]
  );

  // Auto-expand the pawn's territory whenever the pawn enters a new territory
  useEffect(() => {
    const activeTerritoryId = getTerritoryForTile(displayedTile).id;
    ensureTerritoryExpanded(activeTerritoryId);
  }, [displayedTile, ensureTerritoryExpanded]);

  // Direct entry focus: whenever Jornada is mounted or activated via navigation,
  // scroll directly to the player's current tile and keep the top shortcut HUD collapsed until user scrolls.
  useEffect(() => {
    const isInitialMount = !hasCompletedInitialEntryRef.current;
    hasCompletedInitialEntryRef.current = true;

    if (
      !shouldAutoFocusPlayerOnJourneyEntry({
        hasPendingExternalFocusRequest: Boolean(focusTileRequestRef.current),
        isReadingMode,
      })
    ) {
      return;
    }

    const targetTile = displayedTileRef.current;
    const scrollBehavior = resolveJourneyEntryScrollBehavior(
      prefersReducedMotion,
      isInitialMount
    );
    hudRevealStateRef.current = resetJourneyHudForEntryFocus(
      Date.now(),
      prefersReducedMotion,
      isInitialMount
    );
    setIsTopHudVisible(false);
    ensureTerritoryExpanded(getTerritoryForTile(targetTile).id);

    let rafInnerId: number | null = null;
    const rafOuterId = window.requestAnimationFrame(() => {
      rafInnerId = window.requestAnimationFrame(() => {
        scrollToTile(targetTile, scrollBehavior === 'auto');
      });
    });

    return () => {
      window.cancelAnimationFrame(rafOuterId);
      if (rafInnerId !== null) {
        window.cancelAnimationFrame(rafInnerId);
      }
    };
  }, [
    journeyEntryNonce,
    isReadingMode,
    prefersReducedMotion,
    ensureTerritoryExpanded,
    scrollToTile,
  ]);

  // Show the compact return strip ONLY when scrolled away from the player's current tile/position,
  // and hide/collapse it again when the user is viewing their own current position.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const getScrollY = () =>
      window.scrollY ??
      document.documentElement?.scrollTop ??
      document.body?.scrollTop ??
      0;

    const checkTileOutOfView = (): boolean => {
      const el = tileRefs.current[displayedTileRef.current];
      if (!el || typeof el.getBoundingClientRect !== 'function') {
        // If the player's territory is collapsed or tile unmounted, user is away from their pawn
        return true;
      }
      const rect = el.getBoundingClientRect();
      return isCurrentTileAwayFromViewport({
        tileRectTop: rect.top,
        tileRectBottom: rect.bottom,
        viewportHeight: window.innerHeight || 720,
      });
    };

    const syncReturnStrip = () => {
      const next = evaluateJourneyHudOnScroll(hudRevealStateRef.current, {
        currentScrollY: getScrollY(),
        nowMs: Date.now(),
        isCurrentTileOutOfView: checkTileOutOfView(),
      });
      hudRevealStateRef.current = next;
      setIsTopHudVisible(next.isHudVisible);
    };

    const handleUserScrollIntent = () => {
      hudRevealStateRef.current = clearProgrammaticScrollGuardOnUserIntent(
        hudRevealStateRef.current,
        getScrollY()
      );
    };

    const handleScrollKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'PageDown' ||
        event.key === 'PageUp' ||
        event.key === 'Home' ||
        event.key === 'End' ||
        event.key === ' '
      ) {
        handleUserScrollIntent();
      }
    };

    window.addEventListener('wheel', handleUserScrollIntent, { passive: true });
    window.addEventListener('touchmove', handleUserScrollIntent, {
      passive: true,
    });
    window.addEventListener('keydown', handleScrollKeyDown);
    window.addEventListener('scroll', syncReturnStrip, { passive: true });
    window.addEventListener('resize', syncReturnStrip, { passive: true });

    let observer: IntersectionObserver | null = null;
    const currentEl = tileRefs.current[displayedTile];
    if (currentEl && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          const next = evaluateJourneyHudOnScroll(hudRevealStateRef.current, {
            currentScrollY: getScrollY(),
            nowMs: Date.now(),
            isCurrentTileOutOfView: !entry.isIntersecting,
          });
          hudRevealStateRef.current = next;
          setIsTopHudVisible(next.isHudVisible);
        },
        { threshold: 0.1, rootMargin: '-24px 0px -48px 0px' }
      );
      observer.observe(currentEl);
    } else if (!currentEl) {
      syncReturnStrip();
    }

    return () => {
      window.removeEventListener('wheel', handleUserScrollIntent);
      window.removeEventListener('touchmove', handleUserScrollIntent);
      window.removeEventListener('keydown', handleScrollKeyDown);
      window.removeEventListener('scroll', syncReturnStrip);
      window.removeEventListener('resize', syncReturnStrip);
      observer?.disconnect();
    };
  }, [displayedTile, expandedTerritories]);

  // Smoothly track moving pawn while hopping
  useEffect(() => {
    if (isHopping) {
      scrollToTile(displayedTile, false);
    }
  }, [displayedTile, isHopping, scrollToTile]);

  // Respond to external focus requests (e.g., clicking a Chronicle shortcut)
  useEffect(() => {
    if (!focusTileRequest) return;
    if (
      focusTileRequest.lapNumber &&
      focusTileRequest.lapNumber !== currentLapNumber
    ) {
      setSelectedLapFilter(focusTileRequest.lapNumber);
    } else if (focusTileRequest.lapNumber === null) {
      setSelectedLapFilter('all');
    }
    ensureTerritoryExpanded(getTerritoryForTile(focusTileRequest.tileIndex).id);
    setHighlightedTile(focusTileRequest.tileIndex);
    const rafId = window.requestAnimationFrame(() => {
      scrollToTile(focusTileRequest.tileIndex, false);
    });
    const clearTimer = window.setTimeout(() => {
      setHighlightedTile((cur) =>
        cur === focusTileRequest.tileIndex ? null : cur
      );
    }, 1600);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(clearTimer);
    };
  }, [focusTileRequest, currentLapNumber, ensureTerritoryExpanded, scrollToTile]);

  // Available laps for "Revisitar Aventuras" history selector
  const availableLaps = useMemo(() => {
    const set = new Set<number>();
    for (let lap = 1; lap <= currentLapNumber; lap++) {
      set.add(lap);
    }
    for (const a of journeyAchievements) {
      if (typeof a.lapNumber === 'number' && a.lapNumber >= 1) {
        set.add(a.lapNumber);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [currentLapNumber, journeyAchievements]);

  const unlockedTrophyIds = useMemo(
    () => new Set(unlockedTrophies.map((t) => t.trophyId)),
    [unlockedTrophies]
  );

  const claimedRewardIds = useMemo(
    () =>
      new Set(
        personalRewards.filter((r) => r.unlocked && r.claimed).map((r) => r.id)
      ),
    [personalRewards]
  );

  // Merge current player + optional multiplayer club achievements safely
  const allVisibleAchievements = useMemo(() => {
    const combined = [
      ...journeyAchievements,
      ...otherPlayersAchievements.filter((a) => a.playerId !== profile.id),
    ];
    return combined.filter((a) => {
      if (a.tileIndex === null) return false;
      if (selectedLapFilter === 'all') return true;
      const targetLap =
        selectedLapFilter === 'current' ? currentLapNumber : selectedLapFilter;
      // Permanent relics (tile 10/25/35) with unknown historical lap remain visible in every view
      if (a.kind === 'relic' && a.lapNumber === null) return true;
      return a.lapNumber === targetLap;
    });
  }, [
    journeyAchievements,
    otherPlayersAchievements,
    profile.id,
    selectedLapFilter,
    currentLapNumber,
  ]);

  // Legacy achievements whose historical tile position was never recorded (v1-v4 migration)
  const legacyUnlocatedAchievements = useMemo(
    () => journeyAchievements.filter((a) => a.tileIndex === null),
    [journeyAchievements]
  );

  // Achievements earned on the classic 40-tile route prior to the 160-tile expansion
  const legacyClassicRouteAchievements = useMemo(
    () =>
      journeyAchievements.filter(
        (a) => a.routeVersion === BOARD_ROUTE_VERSION_CLASSIC
      ),
    [journeyAchievements]
  );

  // Group achievements per tile (excluding relic entries rendered on dedicated relic anchors 30/90/150)
  const achievementsByTile = useMemo(() => {
    const map = new Map<number, JourneyAchievementRecord[]>();
    for (const ach of allVisibleAchievements) {
      if (ach.tileIndex === null) continue;
      if (ach.kind === 'relic' && isRelicTile(ach.tileIndex)) {
        continue;
      }
      const list = map.get(ach.tileIndex) ?? [];
      list.push(ach);
      map.set(ach.tileIndex, list);
    }
    return map;
  }, [allVisibleAchievements]);

  // Challenge Tile lookup for current lap / Bingo round
  const getChallengeInfoForTile = useCallback(
    (
      tileIndex: number
    ): {
      visualState: ChallengeTileVisualState;
      discovery: ChallengeTileDiscovery | null;
      cell: BingoCell | null;
      stampsOnTile: JourneyAchievementRecord[];
    } => {
      const targetLap =
        selectedLapFilter === 'current'
          ? currentLapNumber
          : typeof selectedLapFilter === 'number'
          ? selectedLapFilter
          : null;

      const stampsOnTile = journeyAchievements.filter(
        (a) =>
          a.kind === 'bingo_stamp' &&
          a.tileIndex === tileIndex &&
          (targetLap === null || a.lapNumber === targetLap)
      );

      const discovery =
        challengeTileDiscoveries.find(
          (d) =>
            d.tileIndex === tileIndex &&
            d.bingoBoardId === bingo.id &&
            (targetLap === null || d.lapNumber === targetLap)
        ) ??
        challengeTileDiscoveries.find(
          (d) =>
            d.tileIndex === tileIndex &&
            (targetLap === null || d.lapNumber === targetLap)
        ) ??
        null;

      const cell = discovery
        ? bingo.cells.find((c) => c.id === discovery.bingoCellId) ?? null
        : null;

      if (
        stampsOnTile.length > 0 ||
        discovery?.status === 'stamped' ||
        cell?.marked
      ) {
        return {
          visualState: 'stamped',
          discovery,
          cell,
          stampsOnTile,
        };
      }
      if (discovery && cell && !cell.marked && cell.eligible) {
        return {
          visualState: 'eligible',
          discovery,
          cell,
          stampsOnTile,
        };
      }
      if (discovery) {
        return {
          visualState: 'discovered',
          discovery,
          cell,
          stampsOnTile,
        };
      }
      return {
        visualState: 'undiscovered',
        discovery: null,
        cell: null,
        stampsOnTile,
      };
    },
    [
      selectedLapFilter,
      currentLapNumber,
      journeyAchievements,
      challengeTileDiscoveries,
      bingo.id,
      bingo.cells,
    ]
  );

  const ownPawnBadges = useMemo(
    () => deriveOwnPawnBadges(saveData, streakSummary),
    [saveData, streakSummary]
  );

  const orderedClubMemberIds = useMemo(
    () => otherPlayers.filter((p) => p.id !== profile.id).map((p) => p.id),
    [otherPlayers, profile.id]
  );

  // Combine current player + active fellow Club explorers (using local hop tile for smooth visual transitions)
  const markersByTile = useMemo(() => {
    const map = new Map<number, JourneyPlayerMarker[]>();
    const allMarkers: JourneyPlayerMarker[] = [
      {
        id: profile.id,
        name: profile.name,
        pawnId: profile.pawnId,
        tileIndex: displayedTile,
        isCurrentUser: true,
        lapsCompleted: board.lapsCompleted,
        totalSteps: board.totalSteps,
        routeVersion: board.routeVersion,
      },
      ...otherPlayers
        .filter((p) => p.id !== profile.id)
        .map((friend) => ({
          ...friend,
          tileIndex: animatedFriendTiles[friend.id] ?? friend.tileIndex,
        })),
    ];
    for (const marker of allMarkers) {
      const list = map.get(marker.tileIndex) ?? [];
      list.push(marker);
      map.set(marker.tileIndex, list);
    }
    return map;
  }, [
    profile.id,
    profile.name,
    profile.pawnId,
    displayedTile,
    board.lapsCompleted,
    board.totalSteps,
    board.routeVersion,
    otherPlayers,
    animatedFriendTiles,
  ]);

  // Pre-compute fellow Club explorers per territory for collapsed territory indicators
  const friendsByTerritory = useMemo(() => {
    const map = new Map<number, JourneyPlayerMarker[]>();
    for (const friend of otherPlayers) {
      if (friend.id === profile.id) continue;
      const tile = animatedFriendTiles[friend.id] ?? friend.tileIndex;
      const terId = getTerritoryForTile(tile).id;
      const list = map.get(terId) ?? [];
      list.push(friend);
      map.set(terId, list);
    }
    return map;
  }, [otherPlayers, profile.id, animatedFriendTiles]);

  const mapStats = useMemo(() => {
    const stampsCount = journeyAchievements.filter(
      (a) => a.kind === 'bingo_stamp'
    ).length;
    const relicsCount = [
      'relic_golden_bookmark',
      'relic_brass_spyglass',
      'relic_dome_key',
    ].filter((id) => unlockedTrophyIds.has(id)).length;
    return {
      totalOnMap: journeyAchievements.filter((a) => a.tileIndex !== null).length,
      stampsCount,
      relicsCount,
    };
  }, [journeyAchievements, unlockedTrophyIds]);

  const markedBingoCount = useMemo(
    () => bingo.cells.filter((c) => c.marked).length,
    [bingo.cells]
  );
  const readyBingoCount = useMemo(
    () => bingo.cells.filter((c) => c.eligible && !c.marked).length,
    [bingo.cells]
  );
  const activeEpicsCount = useMemo(
    () => epicMissions.filter((e) => e.status === 'active').length,
    [epicMissions]
  );
  const eligibleEpicsCount = useMemo(
    () =>
      epicMissions.filter(
        (e) =>
          e.status === 'active' &&
          evaluateEpicEligibility(e, books, missionHistory).workflowState ===
            'eligible'
      ).length,
    [epicMissions, books, missionHistory]
  );
  const unclaimedRewardsCount = useMemo(
    () => personalRewards.filter((r) => r.unlocked && !r.claimed).length,
    [personalRewards]
  );

  const currentTerritory = getTerritoryForTile(displayedTile);
  const currentSegment = getSegmentForTile(displayedTile);
  const expeditionProgressPct = getExpeditionProgressPercent(displayedTile);
  const nextTileIndex =
    displayedTile >= GAME_CONFIG.boardLength ? 1 : displayedTile + 1;
  const activeMissionLabel = activeMission
    ? getMissionStatusLabel(activeMission, isMissionTimerFinished)
    : null;
  const isFreeReadingActive = isFreeReadingMission(activeMission);
  const freeReadingProgress = isFreeReadingActive
    ? evaluateFreeReadingProgress(
        elapsedMs,
        Boolean(activeMission?.isDemoMode || profile.demoSpeedTimer)
      )
    : null;
  const freeReadingEligibleSteps =
    freeReadingProgress &&
    (activeMission?.isDemoMode ||
      profile.demoSpeedTimer ||
      activeMission?.isRewardedDaily !== false)
      ? freeReadingProgress.rewardSteps
      : 0;
  const latestChronicle = adventureLog[0] ?? null;

  const activePendingEvent =
    board.pendingEvents.length > 0 &&
    !suppressEventModal &&
    !isReadingMode &&
    displayedTile === board.pendingEvents[0].tileIndex
      ? board.pendingEvents[0]
      : null;

  // Show Bonus Challenge Offer smoothly AFTER pawn finishes moving & no special events are queued
  const activeChallengeOfferCell = useMemo(() => {
    if (
      !pendingChallengeOffer ||
      suppressEventModal ||
      isReadingMode ||
      board.pendingEvents.length > 0 ||
      isHopping ||
      displayedTile !== visualTargetTile
    ) {
      return null;
    }
    if (pendingChallengeOffer.bingoBoardId !== bingo.id) return null;
    const cell = bingo.cells.find(
      (c) => c.id === pendingChallengeOffer.bingoCellId
    );
    if (!cell || cell.marked) return null;
    return cell;
  }, [
    pendingChallengeOffer,
    suppressEventModal,
    isReadingMode,
    board.pendingEvents.length,
    isHopping,
    displayedTile,
    visualTargetTile,
    bingo.id,
    bingo.cells,
  ]);

  const handleOpenRouletteOrMission = () => {
    if (isReadingMode) return;
    if (activeMission?.status === 'paused') {
      onNavigate('timer');
      return;
    }
    onOpenRoulette();
  };

  const handleInspectAchievements = (list: JourneyAchievementRecord[]) => {
    if (isReadingMode || list.length === 0) return;
    setInspectedAchievements(list);
    setInspectedIndex(0);
  };

  const handleInspectRelicTile = (tile: BoardTile) => {
    if (isReadingMode || !tile.relicUnlockId) return;
    const existingRecord = journeyAchievements.find(
      (a) => a.kind === 'relic' && a.sourceId === tile.relicUnlockId
    );
    if (existingRecord) {
      handleInspectAchievements([existingRecord]);
      return;
    }
    setSelectedTile(tile);
  };

  const selectedChallengeInfo =
    selectedTile && selectedTile.kind === 'challenge'
      ? getChallengeInfoForTile(selectedTile.index)
      : null;

  const currentInspectedAchievement =
    inspectedAchievements && inspectedAchievements[inspectedIndex]
      ? inspectedAchievements[inspectedIndex]
      : null;

  const isViewingHistoricalLap =
    selectedLapFilter !== 'current' &&
    selectedLapFilter !== currentLapNumber &&
    selectedLapFilter !== 'all';

  return (
    <div className="relative w-full max-w-xl mx-auto px-4 sm:px-6 lg:px-0 pt-0 pb-6 space-y-4 sm:space-y-5 overflow-x-clip">
      {/* Compact Journey HUD (Territories, Ofensiva/Cota, Bingo 4×4, Troféus e Relíquias, Clube on demand) */}
      <JourneyMobileHud
        pawnId={profile.pawnId}
        playerName={profile.name}
        displayedTile={displayedTile}
        nextTileIndex={nextTileIndex}
        currentLapNumber={currentLapNumber}
        expeditionProgressPct={expeditionProgressPct}
        board={board}
        currentTerritory={currentTerritory}
        currentSegmentIndex={currentSegment.indexInTerritory}
        currentSegmentName={currentSegment.name}
        territories={TERRITORIES}
        friendsByTerritory={friendsByTerritory}
        allTerritoriesExpanded={allTerritoriesExpanded}
        streakSummary={streakSummary}
        dailyCount={dailyProgress.rewardedQuickMissionsCount}
        dailyLimit={profile.dailyQuickMissionLimit}
        stampsCount={mapStats.stampsCount}
        markedBingoCount={markedBingoCount}
        readyBingoCount={readyBingoCount}
        activeEpicsCount={0}
        eligibleEpicsCount={0}
        relicsCount={mapStats.relicsCount}
        unlockedTrophiesCount={unlockedTrophies.length}
        unclaimedRewardsCount={unclaimedRewardsCount}
        availableLaps={availableLaps}
        selectedLapFilter={selectedLapFilter}
        legacyClassicRouteAchievements={legacyClassicRouteAchievements}
        legacyUnlocatedAchievements={legacyUnlocatedAchievements}
        activeClub={activeClub}
        clubSyncStatus={clubSyncStatus}
        ownSharingEnabled={ownSharingEnabled}
        otherPlayers={otherPlayers}
        animatedFriendTiles={animatedFriendTiles}
        activeMission={activeMission}
        activeMissionLabel={activeMissionLabel}
        formattedTimer={formattedTimer}
        isFreeReadingActive={isFreeReadingActive}
        freeReadingEligibleSteps={freeReadingEligibleSteps}
        isReadingMode={isReadingMode}
        activeSheet={activeHudSheet}
        isVisible={isTopHudVisible || activeHudSheet !== null}
        onOpenSheet={(sheet) => {
          if (isReadingMode) return;
          setActiveHudSheet(sheet);
        }}
        onCloseSheet={() => setActiveHudSheet(null)}
        onScrollToPawn={() => {
          hudRevealStateRef.current = resetJourneyHudForEntryFocus(
            Date.now(),
            prefersReducedMotion,
            false
          );
          setIsTopHudVisible(false);
          scrollToTile(displayedTile);
        }}
        onJumpToTerritory={jumpToTerritory}
        onToggleExpandAllTerritories={toggleExpandAllTerritories}
        onSelectLapFilter={setSelectedLapFilter}
        onInspectAchievements={handleInspectAchievements}
        onFocusFriendTile={(friendTile) => {
          if (isReadingMode) return;
          setHighlightedTile(friendTile);
          scrollToTile(friendTile, false);
          window.setTimeout(() => {
            setHighlightedTile((cur) => (cur === friendTile ? null : cur));
          }, 1500);
        }}
        onNavigate={onNavigate}
        onOpenClubRhythm={onOpenClubRhythm}
        onOpenFreeReading={onOpenFreeReading}
        onOpenRoulette={handleOpenRouletteOrMission}
        onOpenChronicle={onOpenChronicle}
      />

      {/* 4 Illustrated Vertical Territory Chapters (160 Tiles · 16 Segments of 10 Tiles) */}
      <div className="space-y-4">
        {TERRITORIES.map((territory) => {
          const isExpanded = expandedTerritories.includes(territory.id);
          const isPawnHere =
            displayedTile >= territory.startTile &&
            displayedTile <= territory.endTile;
          const territoryCompletedInView =
            allVisibleAchievements.some(
              (a) =>
                a.kind === 'territory_milestone' &&
                a.sourceId === `territory_${territory.id}`
            ) ||
            displayedTile >= territory.endTile ||
            (board.completedTerritoriesThisLap || []).includes(territory.id);

          const territoryProgressTiles = isPawnHere
            ? displayedTile - territory.startTile + 1
            : displayedTile > territory.endTile
            ? 40
            : 0;

          return (
            <section
              key={territory.id}
              ref={(el) => {
                territoryRefs.current[territory.id] = el;
              }}
              aria-label={`${territory.name} (${territory.rangeLabel})`}
              className="relative scroll-mt-32 lg:scroll-mt-6 rounded-2xl border-2 border-[#231B15] shadow-[0_3px_0_#231B15] overflow-visible z-0"
              style={{ backgroundColor: territory.surfaceBg }}
            >
              {/* Territory Editorial Banner Header with Mascot Medallion */}
              <button
                type="button"
                onClick={() => toggleTerritoryExpanded(territory.id)}
                aria-expanded={isExpanded}
                className="w-full text-left px-4 py-3.5 rounded-t-[14px] border-b-2 border-[#231B15] flex items-center justify-between gap-3 cursor-pointer transition-opacity hover:opacity-95"
                style={{
                  backgroundColor: territory.headerBg,
                  color: territory.headerText,
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-11 h-11 rounded-full border-2 border-[#231B15] shadow-[0_2px_0_#231B15] flex items-end justify-center shrink-0 overflow-hidden pt-0.5"
                    style={{ backgroundColor: territory.mascotBg }}
                  >
                    <img
                      src={territory.mascotImage}
                      alt={territory.mascotAlt}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 object-contain object-bottom translate-y-[1px] select-none"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#231B15]/25 shrink-0">
                        T{territory.id}
                      </span>
                      <h2 className="font-display text-base sm:text-lg font-extrabold leading-tight truncate">
                        {territory.name}
                      </h2>
                      {isPawnHere && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#F5CE52] text-[#231B15] border border-[#231B15] shrink-0">
                          Você está aqui
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-medium opacity-90 truncate mt-0.5">
                      {territory.subtitle}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums shrink-0 opacity-95 flex items-center gap-1.5">
                  {territoryCompletedInView && (
                    <CheckCircle2
                      className="w-3.5 h-3.5 text-[#F5CE52]"
                      aria-label="Território percorrido"
                    />
                  )}
                  <span className="hidden sm:inline">{territory.rangeLabel}</span>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  )}
                </span>
              </button>

              {!isExpanded ? (
                <div className="px-4 py-3 rounded-b-[14px] flex items-center justify-between gap-3 text-xs text-[#5C4C40]">
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold text-[#231B15]">
                      4 trechos de 10 casas · {territoryProgressTiles}/40 percorridas
                    </p>
                    <p className="text-[11px] truncate">
                      Marcos: {territory.segments.map((s) => `Casa ${s.endTile}`).join(' · ')}
                    </p>
                    {(() => {
                      const territoryFriends =
                        friendsByTerritory.get(territory.id) ?? [];
                      if (territoryFriends.length === 0) return null;
                      return (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <div className="flex items-center -space-x-1.5 shrink-0">
                            {territoryFriends.slice(0, 3).map((friend) => (
                              <PawnAvatar
                                key={friend.id}
                                pawnId={friend.pawnId}
                                size="sm"
                                outlineColor={
                                  getPlayerPawnColor(
                                    friend.id,
                                    false,
                                    orderedClubMemberIds
                                  ).contourHex
                                }
                                className="w-6 h-6"
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-bold text-[#1C56D9] truncate">
                            {territoryFriends.length === 1
                              ? `${territoryFriends[0].name} está aqui`
                              : `${territoryFriends.length} amigos do clube aqui`}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleTerritoryExpanded(territory.id)}
                    className="board-button min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FAF5E8] text-[#231B15] text-xs font-bold shrink-0 cursor-pointer hover:bg-[#F5CE52] transition-colors"
                  >
                    Explorar
                  </button>
                </div>
              ) : (
                <div className="divide-y-2 divide-[#231915]/20">
                  {territory.segments.map((segment) => {
                    const tiles = BOARD_TILES.slice(
                      segment.startTile - 1,
                      segment.endTile
                    );

                    let cursorY = 26;
                    const layoutItems = tiles.map((tile, idx) => {
                      const isCurrent = tile.index === displayedTile;
                      const rowHeight = isCurrent
                        ? ROW_HEIGHT_CURRENT
                        : ROW_HEIGHT_DEFAULT;
                      const xPct = ZIGZAG_X_PCT[idx] ?? 50;
                      const nodeCenterY = cursorY + (isCurrent ? 76 : 44);
                      const item = {
                        tile,
                        isCurrent,
                        rowTop: cursorY,
                        rowHeight,
                        xPct,
                        xSvg: (xPct / 100) * SVG_WIDTH,
                        ySvg: nodeCenterY,
                      };
                      cursorY += rowHeight;
                      return item;
                    });
                    const totalHeight = cursorY + 14;

                    const trailingChest = getChallengeChestAfterSegment(
                      segment.segmentNumber
                    );
                    const trailingChestEval = trailingChest
                      ? challengeChestEvaluations.get(trailingChest.id) ?? null
                      : null;
                    const hasTrailingChestBridge = Boolean(
                      trailingChest && trailingChestEval
                    );
                    const isTrailingChestTraversed =
                      hasTrailingChestBridge &&
                      trailingChest !== undefined &&
                      (isViewingHistoricalLap ||
                        (board.totalSteps > 0 &&
                          displayedTile > trailingChest.afterTile));

                    const fullPathPts = layoutItems.map((it) => ({
                      x: it.xSvg,
                      y: it.ySvg,
                    }));
                    if (hasTrailingChestBridge) {
                      fullPathPts.push({ x: 226, y: totalHeight });
                    }
                    const fullPathD = buildSmoothCurvePath(fullPathPts);

                    const traversedPts =
                      board.totalSteps > 0
                        ? layoutItems
                            .filter((it) =>
                              isViewingHistoricalLap
                                ? true
                                : it.tile.index <= displayedTile
                            )
                            .map((it) => ({ x: it.xSvg, y: it.ySvg }))
                        : [];
                    if (
                      isTrailingChestTraversed &&
                      traversedPts.length > 0
                    ) {
                      traversedPts.push({ x: 226, y: totalHeight });
                    }
                    const traversedPathD =
                      traversedPts.length >= 2
                        ? buildSmoothCurvePath(traversedPts)
                        : '';

                    const isSegmentPassed =
                      board.totalSteps > 0 && displayedTile >= segment.endTile;
                    const isSegmentCurrent =
                      displayedTile >= segment.startTile &&
                      displayedTile <= segment.endTile;

                    return (
                      <div
                        key={segment.segmentNumber}
                        className="relative z-0"
                        style={{
                          contentVisibility: isSegmentCurrent
                            ? 'visible'
                            : 'auto',
                          containIntrinsicSize: `1px ${totalHeight + 48}px`,
                        }}
                      >
                        {/* Illustrated 10-Tile Segment Subheader */}
                        <div className="px-3.5 py-2 bg-[#FAF5E8]/85 border-b border-[#231B15]/14 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-6 h-6 rounded-lg border-2 border-[#231B15] flex items-center justify-center font-mono text-[11px] font-bold shrink-0"
                              style={{
                                backgroundColor: isSegmentPassed
                                  ? territory.headerBg
                                  : '#FAF5E8',
                                color: isSegmentPassed ? '#FAF5E8' : '#231B15',
                              }}
                            >
                              {segment.indexInTerritory}
                            </span>
                            <div className="min-w-0">
                              <p className="font-display text-xs font-bold text-[#231B15] truncate leading-tight">
                                {segment.name}
                              </p>
                              <p className="text-[10px] font-semibold text-[#5C4C40] truncate">
                                Marco Casa {segment.endTile}: {segment.milestoneTitle}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-[#5C4C40] tabular-nums shrink-0">
                            {String(segment.startTile).padStart(2, '0')}–{segment.endTile}
                          </span>
                        </div>

                        {/* Winding Editorial Trail Canvas (10 Tiles per Segment) */}
                        <div
                          className="relative w-full overflow-visible"
                          style={{ height: `${totalHeight}px` }}
                        >
                          <div className="absolute inset-0 overflow-hidden pointer-events-none">
                            <TerritoryScenery
                              territoryId={territory.id}
                              variant={
                                segment.indexInTerritory % 2 === 1
                                  ? 'primary'
                                  : 'secondary'
                              }
                            />
                          </div>

                          {/* SVG Sinuous Adventure Trail Path */}
                          <svg
                            viewBox={`0 0 ${SVG_WIDTH} ${totalHeight}`}
                            preserveAspectRatio="none"
                            className="absolute inset-0 w-full h-full pointer-events-none"
                            aria-hidden="true"
                          >
                            {/* Subtle parchment path halo */}
                            <path
                              d={fullPathD}
                              fill="none"
                              stroke="#231B15"
                              strokeWidth="17"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              opacity="0.11"
                            />
                            {/* Warm sand road bed */}
                            <path
                              d={fullPathD}
                              fill="none"
                              stroke="#F2EBD9"
                              strokeWidth="12"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            {/* Editorial dashed trail in #231B15 */}
                            <path
                              d={fullPathD}
                              fill="none"
                              stroke="#231B15"
                              strokeWidth="2.1"
                              strokeDasharray="5 7"
                              strokeLinecap="round"
                              opacity="0.5"
                            />

                            {traversedPathD && (
                              <>
                                <path
                                  d={traversedPathD}
                                  fill="none"
                                  stroke="#F5CE52"
                                  strokeWidth="12"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  opacity="0.88"
                                />
                                <path
                                  d={traversedPathD}
                                  fill="none"
                                  stroke={territory.headerBg}
                                  strokeWidth="4"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                                <path
                                  d={traversedPathD}
                                  fill="none"
                                  stroke="#231B15"
                                  strokeWidth="1.5"
                                  strokeDasharray="4 8"
                                  strokeLinecap="round"
                                  opacity="0.24"
                                />
                              </>
                            )}
                          </svg>

                          {/* Tile Nodes + Illustrated Collectibles + On-Demand Current Tile Popover */}
                          {layoutItems.map((item) => {
                            const { tile, isCurrent, xPct, ySvg } = item;
                            const isChallengeTile = tile.kind === 'challenge';
                            const isMilestoneTile = Boolean(tile.isSegmentMilestone);
                            const isGateTile = Boolean(tile.isTerritoryGate);
                            const isSpecial =
                              tile.kind !== 'normal' || isMilestoneTile;
                            const isTraversed =
                              board.totalSteps > 0 &&
                              (isViewingHistoricalLap || tile.index < displayedTile);
                            const isUpcomingLocked =
                              !isViewingHistoricalLap &&
                              !isCurrent &&
                              tile.index > displayedTile;
                            const isNextTile = tile.index === nextTileIndex;
                            const isHighlighted = highlightedTile === tile.index;

                            const challengeInfo = isChallengeTile
                              ? getChallengeInfoForTile(tile.index)
                              : null;

                            const tileRole = resolveTrailTileRole({
                              isCurrent,
                              isGateTile,
                              isFinishTile: tile.kind === 'finish',
                              isSpecial,
                            });
                            const tileVisual = resolveTrailTileVisual({
                              territoryId: territory.id,
                              tileIndex: tile.index,
                              role: tileRole,
                            });
                            const tileShape = tileVisual.shape;
                            const tileSize = tileVisual.size;

                            const baseColors =
                              !isCurrent &&
                              tile.kind === 'normal' &&
                              !isGateTile &&
                              !isMilestoneTile
                                ? resolveNormalTileToneColors(
                                    tileVisual.tone,
                                    isTraversed ? 'traversed' : 'unlocked'
                                  )
                                : getTileColors(
                                    tile.index,
                                    tile.kind,
                                    isCurrent,
                                    isTraversed,
                                    challengeInfo?.visualState
                                  );
                            const unlockedColors =
                              !isCurrent && tile.kind === 'normal' && isGateTile
                                ? {
                                    bg: territory.headerBg,
                                    text: '#fdf9ef',
                                    ring: '#f8d35c',
                                  }
                                : !isCurrent &&
                                  tile.kind === 'normal' &&
                                  isMilestoneTile
                                ? {
                                    bg: '#fdf9ef',
                                    text: '#231915',
                                    ring: territory.headerBg,
                                  }
                                : baseColors;
                            const colors = isUpcomingLocked
                              ? isGateTile ||
                                tile.kind !== 'normal' ||
                                isMilestoneTile
                                ? {
                                    bg: '#DED4C1',
                                    text: '#4F4338',
                                    ring: '#8C7E6E',
                                  }
                                : resolveNormalTileToneColors(
                                    tileVisual.tone,
                                    'locked'
                                  )
                              : unlockedColors;

                            const tileMarkers = markersByTile.get(tile.index) ?? [];
                            const tileAchievements =
                              achievementsByTile.get(tile.index) ?? [];
                            const relicUnlocked = tile.relicUnlockId
                              ? unlockedTrophyIds.has(tile.relicUnlockId)
                              : false;

                            const isSideLeft = xPct > 56;

                            const challengeStatusAria = challengeInfo
                              ? challengeInfo.visualState === 'stamped'
                                ? ' (carimbada)'
                                : challengeInfo.visualState === 'eligible'
                                ? ' (pronta para carimbar)'
                                : challengeInfo.visualState === 'discovered'
                                ? ' (desafio descoberto)'
                                : ' (casa de desafio)'
                              : '';

                            return (
                              <React.Fragment key={tile.index}>
                                <div
                                  className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
                                  style={{
                                    left: `${xPct}%`,
                                    top: `${ySvg}px`,
                                  }}
                                >
                                  {isNextTile && !isCurrent && (
                                    <TerritoryNextTileHalo
                                      territoryId={territory.id}
                                      tileIndex={tile.index}
                                      role={tileRole}
                                      shapeSpec={tileShape}
                                      sizeSpec={tileSize}
                                      isUpcomingLocked={isUpcomingLocked}
                                    />
                                  )}

                                  <button
                                    ref={(el) => {
                                      tileRefs.current[tile.index] = el;
                                    }}
                                    type="button"
                                    data-testid={
                                      isCurrent
                                        ? 'current-tile-node'
                                        : undefined
                                    }
                                    data-tile-index={tile.index}
                                    data-tile-state={
                                      isCurrent
                                        ? 'current'
                                        : isUpcomingLocked
                                        ? 'locked'
                                        : 'reached'
                                    }
                                    data-current-tile-size={
                                      isCurrent ? 'compact' : undefined
                                    }
                                    data-territory-id={territory.id}
                                    data-tile-shape={tileShape.shapeId}
                                    data-tile-variant={tileShape.variantId}
                                    data-tile-tone={tileVisual.tone.toneId}
                                    data-tile-scale={tileVisual.scaleTier}
                                    data-tile-role={tileRole}
                                    data-tile-visual-px={tileSize.visualPx}
                                    onClick={() => {
                                      if (isReadingMode) return;
                                      setSelectedChallengeBookId('');
                                      setSelectedTile(tile);
                                    }}
                                    aria-label={`Casa ${tile.index}: ${tile.title}${challengeStatusAria}${
                                      isCurrent ? ' (sua posição atual)' : ''
                                    }${isNextTile ? ' (próxima casa)' : ''}${
                                      isUpcomingLocked
                                        ? ' (bloqueada — ainda não alcançada)'
                                        : ''
                                    }`}
                                    style={{
                                      color: colors.text,
                                    }}
                                    className={`relative flex flex-col items-center justify-center rounded-xl transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338] hover:scale-105 active:scale-95 ${
                                      isUpcomingLocked ? 'opacity-85' : ''
                                    } ${tileSize.hitClassName}`}
                                  >
                                    <TerritoryTileBackdrop
                                      territoryId={territory.id}
                                      tileIndex={tile.index}
                                      role={tileRole}
                                      shapeSpec={tileShape}
                                      sizeSpec={tileSize}
                                      fillHex={colors.bg}
                                      strokeHex={colors.ring}
                                      isCurrent={isCurrent}
                                      isHighlighted={isHighlighted}
                                      isUpcomingLocked={isUpcomingLocked}
                                      isGateTile={isGateTile}
                                      isSpecial={isSpecial}
                                      isTraversed={isTraversed}
                                    />

                                    {tile.kind !== 'normal' ? (
                                      <>
                                        <TileSpecialIcon
                                          kind={tile.kind}
                                          className={
                                            isCurrent
                                              ? 'relative z-10 w-3 h-3 shrink-0'
                                              : isGateTile || tile.kind === 'finish'
                                              ? 'relative z-10 w-3.5 h-3.5 shrink-0'
                                              : 'relative z-10 w-3 h-3 shrink-0'
                                          }
                                        />
                                        <span
                                          className={`relative z-10 font-mono font-bold leading-none mt-0.5 tabular-nums ${
                                            isCurrent
                                              ? 'text-[9.5px]'
                                              : 'text-[10px]'
                                          }`}
                                        >
                                          {tile.index}
                                        </span>
                                      </>
                                    ) : isGateTile ? (
                                      <>
                                        <Flag
                                          className={
                                            isCurrent
                                              ? 'relative z-10 w-3 h-3 shrink-0'
                                              : 'relative z-10 w-3.5 h-3.5 shrink-0'
                                          }
                                        />
                                        <span
                                          className={`relative z-10 font-mono font-bold leading-none mt-0.5 tabular-nums ${
                                            isCurrent
                                              ? 'text-[9.5px]'
                                              : 'text-[10px]'
                                          }`}
                                        >
                                          {tile.index}
                                        </span>
                                      </>
                                    ) : isMilestoneTile ? (
                                      <>
                                        <MapPin
                                          className="relative z-10 w-3 h-3 shrink-0"
                                        />
                                        <span
                                          className={`relative z-10 font-mono font-bold leading-none mt-0.5 tabular-nums ${
                                            isCurrent
                                              ? 'text-[9.5px]'
                                              : 'text-[10px]'
                                          }`}
                                        >
                                          {tile.index}
                                        </span>
                                      </>
                                    ) : (
                                      <span
                                        className={`relative z-10 font-mono font-bold leading-none tabular-nums ${
                                          isCurrent ? 'text-[11px]' : 'text-[11.5px]'
                                        }`}
                                      >
                                        {tile.index}
                                      </span>
                                    )}

                                    {/* Subtle completed check dot on conquered normal tiles */}
                                    {isTraversed && !isCurrent && tile.kind === 'normal' && !isGateTile && (
                                      <span
                                        aria-hidden="true"
                                        className="absolute -bottom-0.5 -left-0.5 z-20 w-3.5 h-3.5 rounded-full border border-[#231B15] flex items-center justify-center text-[#FAF5E8]"
                                        style={{ backgroundColor: territory.headerBg }}
                                      >
                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                      </span>
                                    )}

                                    {/* Subtle locked indicator on upcoming tiles not yet reached */}
                                    {isUpcomingLocked && (
                                      <span
                                        aria-hidden="true"
                                        data-testid="tile-locked-indicator"
                                        className="absolute -bottom-0.5 -left-0.5 z-20 w-3.5 h-3.5 rounded-full bg-[#CFC4B2] border border-[#231B15]/45 flex items-center justify-center text-[#4F4338]"
                                      >
                                        <Lock className="w-2 h-2" strokeWidth={2.5} />
                                      </span>
                                    )}

                                    {/* Bonus steps badge on special tiles */}
                                    {tile.bonusSteps > 0 && (
                                      <span
                                        className={`absolute -bottom-1.5 -right-1.5 z-20 px-1 py-0.5 rounded-full font-mono text-[9.5px] font-bold leading-none ${
                                          isUpcomingLocked
                                            ? 'bg-[#E8E0CF] border border-[#8C7E6E] text-[#5C4F43] shadow-[0_1px_0_rgba(35,27,21,0.22)]'
                                            : 'bg-[#FAF5E8] border-[1.5px] border-[#231B15] text-[#145338] shadow-[0_1.5px_0_#231B15]'
                                        }`}
                                      >
                                        +{tile.bonusSteps}
                                      </span>
                                    )}

                                    {/* Challenge Tile Illustrated Corner Seal */}
                                    {isChallengeTile && challengeInfo && (
                                      <span
                                        className={`absolute -top-2 -right-2 z-20 pointer-events-none ${
                                          isUpcomingLocked ? 'opacity-70 saturate-50' : ''
                                        }`}
                                      >
                                        <ChallengeTileBadge
                                          state={challengeInfo.visualState}
                                          size="sm"
                                        />
                                      </span>
                                    )}
                                  </button>

                                  {/* Pawns Standing on This Tile (clean side-by-side/fan co-occupancy + overflow chip for 4–6 players) */}
                                  {tileMarkers.length > 0 && (() => {
                                    const visibleMarkers =
                                      tileMarkers.length > 3
                                        ? tileMarkers.slice(0, 3)
                                        : tileMarkers;
                                    const overflowCount =
                                      tileMarkers.length - visibleMarkers.length;
                                    return (
                                      <div
                                        data-testid={`tile-pawns-${tile.index}`}
                                        className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-end justify-center pointer-events-none ${
                                          visibleMarkers.length > 2
                                            ? 'gap-1 sm:gap-1.5'
                                            : visibleMarkers.length > 1
                                            ? 'gap-1.5 sm:gap-2'
                                            : ''
                                        } ${
                                          isCurrent
                                            ? coinWallet?.equippedFrameId
                                              ? '-top-[84px]'
                                              : '-top-[68px]'
                                            : '-top-[56px]'
                                        }`}
                                      >
                                        {visibleMarkers.map((marker, slotIdx) => {
                                          const markerLap =
                                            (marker.lapsCompleted ?? 0) + 1;
                                          const isFriend = !marker.isCurrentUser;
                                          const colorSpec = getPlayerPawnColor(
                                            marker.id,
                                            Boolean(marker.isCurrentUser),
                                            orderedClubMemberIds
                                          );
                                          const markerBadges =
                                            marker.isCurrentUser
                                              ? ownPawnBadges
                                              : deriveFriendPawnBadges(marker);
                                          return (
                                            <BoardPawnToken
                                              key={marker.id}
                                              pawnId={marker.pawnId}
                                              isCurrentUser={marker.isCurrentUser}
                                              playerName={marker.name}
                                              outlineColor={colorSpec.contourHex}
                                              badges={markerBadges}
                                              lapNumber={markerLap}
                                              showLapBadge={
                                                isFriend &&
                                                markerLap !== currentLapNumber
                                              }
                                              isMoving={Boolean(
                                                marker.isCurrentUser
                                                  ? isHopping
                                                  : movingFriendIds[marker.id]
                                              )}
                                              isCelebrating={Boolean(
                                                marker.isCurrentUser &&
                                                  activePendingEvent
                                              )}
                                              isRecentlyMoved={Boolean(
                                                isFriend &&
                                                  recentlyMovedFriendIds[
                                                    marker.id
                                                  ]
                                              )}
                                              slotIndex={slotIdx}
                                              slotCount={visibleMarkers.length}
                                              onClick={
                                                isFriend && !isReadingMode
                                                  ? () => {
                                                      const canonical =
                                                        otherPlayers.find(
                                                          (p) =>
                                                            p.id === marker.id
                                                        ) ?? marker;
                                                      setSelectedExplorer(
                                                        canonical
                                                      );
                                                    }
                                                  : undefined
                                              }
                                            />
                                          );
                                        })}
                                        {overflowCount > 0 && !isReadingMode && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setInspectedTileExplorers({
                                                tileIndex: tile.index,
                                                markers: tileMarkers,
                                              });
                                            }}
                                            aria-label={`Ver mais ${overflowCount} exploradores na Casa ${tile.index}`}
                                            className="pointer-events-auto relative z-30 mb-3 px-1.5 py-0.5 rounded-full border-2 border-[#231B15] bg-[#145338] text-[#FAF5E8] font-mono text-[10px] font-bold shadow-[0_2px_0_#231B15] cursor-pointer hover:scale-105 active:scale-95 transition-transform"
                                          >
                                            +{overflowCount}
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })()}

                                  {/* Side Slot: Collectibles + Compact Tile Label */}
                                  {(tile.relicUnlockId ||
                                    tileAchievements.length > 0 ||
                                    ((isSpecial || isNextTile) && !isCurrent)) && (
                                    <div
                                      className={`absolute top-1/2 -translate-y-1/2 z-10 flex items-center gap-2 ${
                                        isSideLeft
                                          ? 'right-full mr-2.5 flex-row-reverse text-right'
                                          : 'left-full ml-2.5 flex-row text-left'
                                      }`}
                                    >
                                      {/* Dedicated Relic Artifact Slot on Tiles 30, 90, 150 */}
                                      {tile.relicUnlockId && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleInspectRelicTile(tile);
                                          }}
                                          aria-label={
                                            relicUnlocked
                                              ? `Relíquia desbloqueada na Casa ${tile.index}: ${tile.title}`
                                              : `Relíquia bloqueada na Casa ${tile.index}: ${tile.title}`
                                          }
                                          className="min-w-[44px] min-h-[44px] rounded-2xl border-2 border-[#231915] bg-[#fdf9ef] p-1 flex items-center justify-center shadow-[0_3px_0_#231915] cursor-pointer hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5a00d]"
                                        >
                                          <RelicArtifactArtwork
                                            relicId={tile.relicUnlockId}
                                            unlocked={relicUnlocked}
                                            size="sm"
                                          />
                                        </button>
                                      )}

                                      {/* Grouped Achievement Pedestals / Seals / Gifts Cluster */}
                                      {tileAchievements.length > 0 && (
                                        <TileAchievementCluster
                                          achievements={tileAchievements}
                                          claimedRewardIds={claimedRewardIds}
                                          currentPlayerId={profile.id}
                                          onInspect={handleInspectAchievements}
                                        />
                                      )}

                                      {/* Concise Landmark / Milestone / Challenge Label */}
                                      {(isSpecial || isNextTile) && !isCurrent && (
                                        <div
                                          className={`pointer-events-none max-w-[112px] sm:max-w-[132px] ${
                                            isUpcomingLocked ? 'opacity-75' : ''
                                          }`}
                                        >
                                          {isNextTile && (
                                            <span
                                              className={`block text-[10px] font-bold ${
                                                isUpcomingLocked
                                                  ? 'text-[#6E5F51]'
                                                  : 'text-[#d63628]'
                                              }`}
                                            >
                                              Próxima
                                            </span>
                                          )}
                                          {isGateTile &&
                                            tile.kind !== 'finish' &&
                                            !isNextTile && (
                                              <span
                                                className="block text-[10px] font-bold"
                                                style={{
                                                  color: isUpcomingLocked
                                                    ? '#6E5F51'
                                                    : territory.headerBg,
                                                }}
                                              >
                                                Marco Território {territory.id}
                                              </span>
                                            )}
                                          {isMilestoneTile &&
                                            !isGateTile &&
                                            tile.kind === 'normal' &&
                                            !isNextTile && (
                                              <span
                                                className={`block text-[10px] font-bold ${
                                                  isUpcomingLocked
                                                    ? 'text-[#6E5F51]'
                                                    : 'text-[#554238]'
                                                }`}
                                              >
                                                Marco {tile.index}
                                              </span>
                                            )}
                                          {isChallengeTile &&
                                            challengeInfo &&
                                            !isNextTile && (
                                              <span
                                                className={`block text-[10px] font-bold ${
                                                  isUpcomingLocked
                                                    ? 'text-[#6E5F51]'
                                                    : challengeInfo.visualState ===
                                                      'stamped'
                                                    ? 'text-[#d63628]'
                                                    : challengeInfo.visualState ===
                                                      'eligible'
                                                    ? 'text-[#187a4e]'
                                                    : 'text-[#b45309]'
                                                }`}
                                              >
                                                {challengeInfo.visualState ===
                                                'stamped'
                                                  ? 'Carimbada'
                                                  : challengeInfo.visualState ===
                                                    'eligible'
                                                  ? 'Pronta'
                                                  : challengeInfo.visualState ===
                                                    'discovered'
                                                  ? 'Descoberta'
                                                  : 'Desafio'}
                                              </span>
                                            )}
                                          <span
                                            className={`block text-[11px] font-bold leading-tight ${
                                              isUpcomingLocked
                                                ? 'text-[#5C4F43]'
                                                : 'text-[#231915]'
                                            }`}
                                          >
                                            {tile.title}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </React.Fragment>
                            );
                          })}
                        </div>

                        {/* Minimalist Challenge Chest nestled directly on the path between consecutive tiles (never counts as a tile) */}
                        {trailingChest && trailingChestEval && (
                          <ChallengeChestConnector
                            chest={trailingChest}
                            evaluation={trailingChestEval}
                            disabledByReadingMode={isReadingMode}
                            territoryAccentHex={territory.headerBg}
                            isTrailTraversed={isTrailingChestTraversed}
                            onSelect={(chosen) => {
                              soundFX.playCardDraw();
                              setSelectedChallengeChestId(chosen.id);
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Compact Crônica da Jornada Strip (visible when right info panel is collapsed < xl) */}
      <section
        aria-label="Último registro da Crônica"
        className="xl:hidden cardstock-panel-sm rounded-2xl p-3.5 bg-[#F2EBD9] flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl border-2 border-[#231B15] bg-[#FAF5E8] text-[#145338] flex items-center justify-center shrink-0">
            <ScrollText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#5C4C40]">
              Crônica da Jornada
            </p>
            <p className="text-xs font-bold text-[#231B15] truncate">
              {latestChronicle
                ? latestChronicle.title
                : 'Gire a roleta para registrar seu primeiro marco'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenChronicle}
          className="board-button min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF5E8] text-[#231B15] text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
        >
          <Expand className="w-3.5 h-3.5" />
          <span>Ver tudo</span>
        </button>
      </section>

      {/* Selected Tile / Challenge Tile Inspector Sheet */}
      {selectedTile && !isReadingMode && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedTile(null);
          }}
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-3.5 pb-safe max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {selectedTile.kind === 'challenge' && selectedChallengeInfo ? (
                  <ChallengeTileBadge
                    state={selectedChallengeInfo.visualState}
                    size="md"
                  />
                ) : selectedTile.relicUnlockId ? (
                  <RelicArtifactArtwork
                    relicId={selectedTile.relicUnlockId}
                    unlocked={unlockedTrophyIds.has(selectedTile.relicUnlockId)}
                    size="md"
                  />
                ) : null}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#554238]">
                    Casa {selectedTile.index}/{EXPEDITION_BOARD_LENGTH} ·{' '}
                    {getTerritoryForTile(selectedTile.index).name} ·{' '}
                    {getSegmentForTile(selectedTile.index).name}
                  </p>
                  <h3 className="font-display text-xl font-bold text-[#231915] leading-tight">
                    {selectedTile.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTile(null)}
                aria-label="Fechar detalhes da casa"
                className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#554238] leading-relaxed">
              {selectedTile.description}
            </p>

            {/* Relic Status Hint */}
            {selectedTile.relicUnlockId && (() => {
              const relicDef = TROPHY_CATALOG.find(
                (t) => t.id === selectedTile.relicUnlockId
              );
              const unlocked = unlockedTrophyIds.has(selectedTile.relicUnlockId);
              return (
                <div className="p-3 rounded-xl border-2 border-[#231915]/25 bg-[#f9f1de] space-y-1 text-xs">
                  <p className="font-bold text-[#231915]">
                    {relicDef?.title ?? 'Relíquia da Jornada'} ·{' '}
                    <span
                      className={
                        unlocked ? 'text-[#187a4e]' : 'text-[#554238]'
                      }
                    >
                      {unlocked ? 'Desbloqueada' : 'Oculta'}
                    </span>
                  </p>
                  <p className="text-[#554238]">
                    {unlocked
                      ? relicDef?.description
                      : `Passe ou pouse na Casa ${selectedTile.index} para desbloquear esta relíquia permanente.`}
                  </p>
                </div>
              );
            })()}

            {/* Challenge Tile Interactive Detail */}
            {selectedTile.kind === 'challenge' && selectedChallengeInfo && (
              <div className="p-3.5 rounded-xl border-2 border-[#231915]/30 bg-[#f9f1de] space-y-2.5">
                {selectedChallengeInfo.visualState === 'undiscovered' ? (
                  <>
                    <p className="text-xs font-bold text-[#b45309]">
                      Carta selada · Aguardando descoberta
                    </p>
                    <p className="text-xs text-[#554238] leading-relaxed">
                      Ao pousar nesta Casa de Desafio após concluir uma sessão de
                      leitura, uma carta bônus da sua cartela do Bingo 4×4 será
                      revelada aqui.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTile(null);
                        onNavigate('bingo');
                      }}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Grid2x2 className="w-3.5 h-3.5" />
                      <span>Ver Cartela do Bingo</span>
                    </button>
                  </>
                ) : selectedChallengeInfo.visualState === 'stamped' ? (
                  <>
                    <p className="text-xs font-bold text-[#d63628]">
                      Selo do Bingo carimbado nesta casa
                    </p>
                    <p className="text-sm font-bold text-[#231915]">
                      {selectedChallengeInfo.cell?.prompt ||
                        selectedChallengeInfo.stampsOnTile[0]?.title}
                    </p>
                    {selectedChallengeInfo.stampsOnTile[0] && (
                      <p className="text-xs text-[#554238]">
                        Cartela #
                        {selectedChallengeInfo.stampsOnTile[0].bingoRoundNumber ??
                          bingo.roundNumber}{' '}
                        ·{' '}
                        {new Date(
                          selectedChallengeInfo.stampsOnTile[0].unlockedAt
                        ).toLocaleDateString('pt-BR')}
                      </p>
                    )}
                  </>
                ) : selectedChallengeInfo.cell ? (
                  <>
                    <p className="text-xs font-bold text-[#1f56d6]">
                      {getBingoCategoryLabel(selectedChallengeInfo.cell.category)}{' '}
                      · Cartela #{bingo.roundNumber}
                    </p>
                    <p className="text-sm font-bold text-[#231915]">
                      {selectedChallengeInfo.cell.prompt}
                    </p>
                    <p className="text-xs text-[#554238]">
                      {selectedChallengeInfo.cell.eligible
                        ? selectedChallengeInfo.cell.eligibleReason ||
                          'Requisito cumprido! Você já pode carimbar este desafio.'
                        : 'Requisito automático ainda pendente. Continue lendo na Roleta, na Leitura Livre ou atualizando sua Biblioteca para liberar o carimbo.'}
                    </p>

                    {selectedChallengeInfo.cell.eligible && (
                      <div className="space-y-2 pt-1">
                        {books.length > 0 && (
                          <label className="block space-y-1">
                            <span className="text-[11px] font-bold text-[#554238]">
                              Vincular livro (opcional)
                            </span>
                            <select
                              value={selectedChallengeBookId}
                              onChange={(e) =>
                                setSelectedChallengeBookId(e.target.value)
                              }
                              className="w-full min-h-[40px] px-2.5 rounded-lg border-2 border-[#231915]/40 bg-[#fdf9ef] text-xs font-semibold text-[#231915]"
                            >
                              <option value="">Sem livro específico</option>
                              {books.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.title}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedChallengeInfo.cell) return;
                            onMarkBingoCell(
                              selectedChallengeInfo.cell.id,
                              selectedChallengeBookId || undefined
                            );
                            setSelectedTile(null);
                          }}
                          className="w-full board-button bg-[#187a4e] text-[#fdf9ef] min-h-[44px] px-4 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          {GAME_CONFIG.bingoRewards.cellSteps > 0
                            ? `Carimbar agora (+${GAME_CONFIG.bingoRewards.cellSteps} casas)`
                            : 'Carimbar agora no Bingo'}
                        </button>
                      </div>
                    )}
                  </>
                ) : null}
              </div>
            )}

            {selectedTile.bonusSteps > 0 && (
              <p className="text-xs font-bold text-[#187a4e]">
                Bônus ao pousar: +{selectedTile.bonusSteps}{' '}
                {selectedTile.bonusSteps === 1 ? 'casa extra' : 'casas extras'}
              </p>
            )}

            <button
              type="button"
              onClick={() => setSelectedTile(null)}
              className="w-full board-button bg-[#231915] text-[#fdf9ef] min-h-[44px] rounded-xl text-sm font-bold cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Achievement & Cluster Details Modal (ZERO board steps awarded for viewing or claiming) */}
      {inspectedAchievements &&
        currentInspectedAchievement &&
        !isReadingMode && (() => {
          const isRedacted = Boolean(
            currentInspectedAchievement.isPrivate &&
              currentInspectedAchievement.playerId !== profile.id
          );
          const linkedReward =
            currentInspectedAchievement.kind === 'personal_reward'
              ? personalRewards.find(
                  (r) => r.id === currentInspectedAchievement.sourceId
                ) ?? null
              : null;

          return (
            <div
              className="fixed inset-0 z-50 bg-[#231915]/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Detalhes da conquista"
              onClick={(e) => {
                if (e.target === e.currentTarget) setInspectedAchievements(null);
              }}
            >
              <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-4 pb-safe max-h-[85vh] overflow-y-auto">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AchievementArtwork
                      achievement={currentInspectedAchievement}
                      claimedReward={Boolean(linkedReward?.claimed)}
                      isPrivateRedacted={isRedacted}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#554238]">
                        {getAchievementKindLabel(
                          currentInspectedAchievement.kind
                        )}
                      </p>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-[#231915] leading-tight">
                        {isRedacted
                          ? 'Recompensa pessoal privada'
                          : currentInspectedAchievement.title}
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedAchievements(null)}
                    aria-label="Fechar detalhes da conquista"
                    className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Multi-Achievement Switcher when multiple items live on the same tile */}
                {inspectedAchievements.length > 1 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-[#554238]">
                      Conquistas neste registro ({inspectedIndex + 1}/
                      {inspectedAchievements.length})
                    </p>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {inspectedAchievements.map((ach, idx) => (
                        <button
                          key={ach.id}
                          type="button"
                          onClick={() => setInspectedIndex(idx)}
                          className={`px-2.5 py-1.5 rounded-lg border-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            idx === inspectedIndex
                              ? 'border-[#231915] bg-[#f8d35c] text-[#231915]'
                              : 'border-[#231915]/25 bg-[#f9f1de] text-[#554238]'
                          }`}
                        >
                          {ach.isPrivate && ach.playerId !== profile.id
                            ? 'Prêmio privado'
                            : ach.title.slice(0, 22)}
                          {ach.title.length > 22 &&
                          !(ach.isPrivate && ach.playerId !== profile.id)
                            ? '…'
                            : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-sm text-[#554238] leading-relaxed">
                  {isRedacted
                    ? 'Este participante celebrou uma recompensa pessoal nesta casa.'
                    : currentInspectedAchievement.description}
                </p>

                <dl className="p-3 rounded-xl border border-[#231915]/20 bg-[#f9f1de] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-[#554238]">Localização</dt>
                    <dd className="font-bold text-[#231915] tabular-nums text-right">
                      {currentInspectedAchievement.tileIndex !== null
                        ? `Casa ${currentInspectedAchievement.tileIndex}/${
                            currentInspectedAchievement.routeVersion ===
                            BOARD_ROUTE_VERSION_CLASSIC
                              ? currentInspectedAchievement.kind === 'relic'
                                ? EXPEDITION_BOARD_LENGTH
                                : 40
                              : EXPEDITION_BOARD_LENGTH
                          }${
                            currentInspectedAchievement.lapNumber
                              ? ` · Volta ${currentInspectedAchievement.lapNumber}`
                              : ''
                          }`
                        : 'Posição histórica não registrada'}
                    </dd>
                  </div>
                  {currentInspectedAchievement.routeVersion ===
                    BOARD_ROUTE_VERSION_CLASSIC && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-semibold text-[#554238]">Percurso</dt>
                      <dd className="font-bold text-[#1f56d6] text-right">
                        Clássico (40 casas)
                        {typeof currentInspectedAchievement.legacyTileIndex ===
                        'number'
                          ? ` · Casa ${currentInspectedAchievement.legacyTileIndex}`
                          : ''}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-[#554238]">Obtida em</dt>
                    <dd className="font-bold text-[#231915] tabular-nums">
                      {new Date(
                        currentInspectedAchievement.unlockedAt
                      ).toLocaleDateString('pt-BR')}
                    </dd>
                  </div>
                  {currentInspectedAchievement.conditionLabel && !isRedacted && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-semibold text-[#554238]">Critério</dt>
                      <dd className="font-bold text-[#231915] text-right">
                        {currentInspectedAchievement.conditionLabel}
                      </dd>
                    </div>
                  )}
                  {currentInspectedAchievement.bookTitle && !isRedacted && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-semibold text-[#554238]">Livro</dt>
                      <dd className="font-bold text-[#231915] text-right truncate max-w-[200px]">
                        {currentInspectedAchievement.bookTitle}
                      </dd>
                    </div>
                  )}
                  {currentInspectedAchievement.bingoRoundNumber && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="font-semibold text-[#554238]">Bingo</dt>
                      <dd className="font-bold text-[#231915] tabular-nums">
                        Cartela #{currentInspectedAchievement.bingoRoundNumber}
                        {currentInspectedAchievement.stepsAwarded
                          ? ` · +${currentInspectedAchievement.stepsAwarded} casas`
                          : ''}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Personal Reward Claim Action (Owner Only, ZERO board steps) */}
                {linkedReward && !isRedacted && (
                  <button
                    type="button"
                    onClick={() => onToggleClaimReward(linkedReward.id)}
                    className={`w-full board-button min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
                      linkedReward.claimed
                        ? 'bg-[#ebdcb9] text-[#231915]'
                        : 'bg-[#187a4e] text-[#fdf9ef]'
                    }`}
                  >
                    <Gift className="w-4 h-4" />
                    <span>
                      {linkedReward.claimed
                        ? 'Recompensa já resgatada (desmarcar)'
                        : 'Marcar recompensa como resgatada'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setInspectedAchievements(null)}
                  className="w-full board-button bg-[#231915] text-[#fdf9ef] min-h-[44px] rounded-xl text-sm font-bold cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          );
        })()}

      {/* Bonus Challenge Card Discovered on Challenge Tile (Non-Blocking, Optional) */}
      {pendingChallengeOffer && activeChallengeOfferCell && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Carta Bônus da Casa de Desafio"
          onClick={(e) => {
            if (e.target === e.currentTarget) onDismissChallengeOffer();
          }}
        >
          <div
            className={`collectible-card rounded-2xl max-w-md w-full overflow-hidden parchment-surface ${
              prefersReducedMotion ? '' : 'animate-celebration-pop'
            }`}
          >
            <div className="px-5 py-4 bg-[#f8d35c] text-[#231915] border-b-2 border-[#231915] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ChallengeTileBadge
                  state={
                    activeChallengeOfferCell.eligible
                      ? 'eligible'
                      : 'discovered'
                  }
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#554238]">
                    Casa de Desafio · Casa {pendingChallengeOffer.tileIndex} ·
                    Cartela #{pendingChallengeOffer.bingoRoundNumber}
                  </p>
                  <h3 className="font-display text-lg sm:text-xl font-bold leading-tight">
                    Carta Bônus Descoberta!
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissChallengeOffer}
                aria-label="Fechar carta bônus"
                className="min-w-[38px] min-h-[38px] rounded-lg border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-1.5">
                <p className="text-[11px] font-bold text-[#1f56d6]">
                  {getBingoCategoryLabel(activeChallengeOfferCell.category)}
                </p>
                <p className="font-display text-base font-bold text-[#231915]">
                  {activeChallengeOfferCell.prompt}
                </p>
                <p className="text-xs text-[#554238] leading-relaxed">
                  {activeChallengeOfferCell.eligible
                    ? activeChallengeOfferCell.eligibleReason ||
                      'Você já cumpriu este requisito! Pode carimbar agora na jornada.'
                    : 'Desafio automático salvo na sua trilha. Assim que cumprir o requisito lendo ou atualizando seus livros, o selo ficará pronto para carimbar.'}
                </p>
              </div>

              {activeChallengeOfferCell.eligible &&
                books.length > 0 && (
                  <label className="block space-y-1">
                    <span className="text-xs font-bold text-[#554238]">
                      Vincular livro (opcional)
                    </span>
                    <select
                      value={selectedChallengeBookId}
                      onChange={(e) =>
                        setSelectedChallengeBookId(e.target.value)
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#231915]/40 bg-[#fdf9ef] text-xs font-semibold text-[#231915]"
                    >
                      <option value="">Sem livro específico</option>
                      {books.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

              <div className="space-y-2">
                {activeChallengeOfferCell.eligible && (
                  <button
                    type="button"
                    onClick={() => {
                      onMarkBingoCell(
                        activeChallengeOfferCell.id,
                        selectedChallengeBookId || undefined
                      );
                      setSelectedChallengeBookId('');
                    }}
                    className="w-full board-button bg-[#187a4e] text-[#fdf9ef] min-h-[46px] px-4 rounded-xl font-bold text-sm cursor-pointer"
                  >
                    {GAME_CONFIG.bingoRewards.cellSteps > 0
                      ? `Carimbar agora (+${GAME_CONFIG.bingoRewards.cellSteps} casas)`
                      : 'Carimbar agora no Bingo'}
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onSaveChallengeForLater}
                    className="board-button bg-[#f8d35c] text-[#231915] min-h-[44px] px-3 rounded-xl font-bold text-xs cursor-pointer"
                  >
                    Guardar para depois
                  </button>
                  <button
                    type="button"
                    onClick={onIgnoreChallengeOffer}
                    className="min-h-[44px] px-3 rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] font-bold text-xs cursor-pointer"
                  >
                    Ignorar e continuar
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Special Tile Event, Territory Completion & Grand Expedition (Casa 160) Celebration Modal */}
      {activePendingEvent && (() => {
        const remainingCount = board.pendingEvents.length - 1;
        const isTerritoryComplete =
          activePendingEvent.eventCategory === 'territory_complete';
        const isExpeditionComplete =
          activePendingEvent.eventCategory === 'expedition_complete' ||
          activePendingEvent.tileIndex === EXPEDITION_BOARD_LENGTH;
        const eventTerritory = getTerritoryForTile(activePendingEvent.tileIndex);
        const eventColors = isExpeditionComplete
          ? { bg: '#b82b20', text: '#fdf9ef', ring: '#f8d35c' }
          : isTerritoryComplete
          ? { bg: eventTerritory.headerBg, text: '#fdf9ef', ring: '#f8d35c' }
          : getTileColors(
              activePendingEvent.tileIndex,
              activePendingEvent.kind,
              false,
              true
            );
        const nextTerritory = isTerritoryComplete
          ? TERRITORIES.find(
              (t) => t.id === (activePendingEvent.territoryId ?? eventTerritory.id) + 1
            )
          : null;

        return (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <div
              className={`collectible-card rounded-2xl max-w-md w-full overflow-hidden parchment-surface ${
                prefersReducedMotion ? '' : 'animate-celebration-pop'
              }`}
            >
              <div
                className="px-5 py-4 border-b-2 border-[#231915] flex items-center gap-3"
                style={{
                  backgroundColor: eventColors.bg,
                  color: eventColors.text,
                }}
              >
                <div className="w-11 h-11 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] text-[#231915] flex items-center justify-center shadow-[0_3px_0_#231915] shrink-0">
                  {isExpeditionComplete ? (
                    <Trophy className="w-5 h-5 text-[#b82b20]" />
                  ) : isTerritoryComplete ? (
                    <Flag
                      className="w-5 h-5"
                      style={{ color: eventTerritory.headerBg }}
                    />
                  ) : activePendingEvent.kind === 'normal' ? (
                    <Sparkles className="w-5 h-5 text-[#d63628]" />
                  ) : (
                    <TileSpecialIcon
                      kind={activePendingEvent.kind}
                      className="w-5 h-5"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold opacity-90">
                    {isExpeditionComplete
                      ? `Grande Expedição Concluída · Casa ${EXPEDITION_BOARD_LENGTH}`
                      : isTerritoryComplete
                      ? `Território ${activePendingEvent.territoryId ?? eventTerritory.id}/4 Concluído · Casa ${activePendingEvent.tileIndex}`
                      : `Evento Especial · Casa ${activePendingEvent.tileIndex}`}
                    {remainingCount > 0 ? ` · +${remainingCount} na fila` : ''}
                  </p>
                  <h3 className="font-display text-xl font-bold leading-tight">
                    {activePendingEvent.title}
                  </h3>
                </div>
              </div>

              <div className="p-5 space-y-4">
                <p className="text-sm text-[#554238] leading-relaxed">
                  {activePendingEvent.description}
                </p>

                {nextTerritory && (
                  <div className="p-3 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-1 text-xs">
                    <p className="font-bold text-[#231915]">
                      Próximo território: {nextTerritory.name} ({nextTerritory.rangeLabel})
                    </p>
                    <p className="text-[#554238]">{nextTerritory.subtitle}</p>
                  </div>
                )}

                {isExpeditionComplete && (
                  <div className="p-3 rounded-xl border-2 border-[#231915] bg-[#f8d35c]/30 space-y-1 text-xs font-bold text-[#231915]">
                    <p>
                      Todas as {EXPEDITION_BOARD_LENGTH} casas dos 4 territórios foram percorridas!
                    </p>
                    <p className="font-semibold text-[#554238]">
                      Seu próximo passo iniciará uma nova volta mantendo todos os seus livros, troféus e relíquias.
                    </p>
                  </div>
                )}

                {(activePendingEvent.bonusSteps > 0 ||
                  activePendingEvent.relicTitle) && (
                  <div className="p-3 rounded-xl border-2 border-[#231915] bg-[#fdf9ef] space-y-1 text-xs font-bold text-[#231915]">
                    {activePendingEvent.bonusSteps > 0 && (
                      <p className="text-[#187a4e]">
                        Avanço extra: +{activePendingEvent.bonusSteps}{' '}
                        {activePendingEvent.bonusSteps === 1 ? 'casa' : 'casas'}
                      </p>
                    )}
                    {activePendingEvent.relicTitle && (
                      <p className="text-[#1f56d6]">
                        Relíquia desbloqueada: {activePendingEvent.relicTitle}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onDismissEvent(activePendingEvent.id)}
                  className="w-full board-button bg-[#d63628] text-[#fdf9ef] min-h-[48px] px-4 rounded-xl font-bold text-sm cursor-pointer"
                >
                  {remainingCount > 0
                    ? `Próximo Evento (${remainingCount})`
                    : isExpeditionComplete
                    ? 'Celebrar e Continuar'
                    : isTerritoryComplete
                    ? 'Seguir para o Próximo Território'
                    : 'Continuar Aventura'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Friend Explorer Inspector Sheet (opened by clicking any club friend pawn on the trail) */}
      {selectedExplorer && !isReadingMode && (() => {
        const explorerTile =
          animatedFriendTiles[selectedExplorer.id] ?? selectedExplorer.tileIndex;
        const explorerTerritory = getTerritoryForTile(explorerTile);
        const explorerSegment = getSegmentForTile(explorerTile);
        const explorerLap = (selectedExplorer.lapsCompleted ?? 0) + 1;
        const explorerPawn =
          PAWNS.find((p) => p.id === selectedExplorer.pawnId) ?? PAWNS[0];
        const isClassicRoute =
          selectedExplorer.routeVersion === BOARD_ROUTE_VERSION_CLASSIC;
        return (
          <div
            className="fixed inset-0 z-50 bg-[#231915]/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Explorador do clube ${selectedExplorer.name}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedExplorer(null);
            }}
          >
            <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-4 pb-safe">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PawnAvatar
                    pawnId={selectedExplorer.pawnId}
                    size="lg"
                    outlineColor={
                      getPlayerPawnColor(
                        selectedExplorer.id,
                        false,
                        orderedClubMemberIds
                      ).contourHex
                    }
                    badges={deriveFriendPawnBadges(selectedExplorer)}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-display text-xl font-bold text-[#231915] leading-tight truncate">
                        {selectedExplorer.name}
                      </h3>
                      {selectedExplorer.role === 'founder' && (
                        <span className="px-1.5 py-0.5 rounded-md border border-[#231915] bg-[#f8d35c] text-[#231915] text-[10px] font-bold">
                          Fundador
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#554238] truncate">
                      Peão: {explorerPawn.name} · {explorerPawn.archetype}
                    </p>
                    {activeClub && (
                      <p className="text-[11px] font-bold text-[#1f56d6] truncate mt-0.5">
                        {activeClub.name}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedExplorer(null)}
                  aria-label="Fechar ficha do explorador"
                  className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de]">
                  <p className="text-[10px] font-bold text-[#554238]">Casa</p>
                  <p className="font-mono text-base font-bold text-[#231915] tabular-nums">
                    {explorerTile}/{isClassicRoute ? 40 : EXPEDITION_BOARD_LENGTH}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de]">
                  <p className="text-[10px] font-bold text-[#554238]">Volta</p>
                  <p className="font-mono text-base font-bold text-[#1f56d6] tabular-nums">
                    Volta {explorerLap}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de]">
                  <p className="text-[10px] font-bold text-[#554238]">Passos</p>
                  <p className="font-mono text-base font-bold text-[#187a4e] tabular-nums">
                    {selectedExplorer.totalSteps ?? 0}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl border-2 border-[#231915]/20 bg-[#f9f1de] space-y-1 text-xs">
                <p className="font-bold text-[#231915]">
                  {explorerTerritory.name} · {explorerSegment.name}
                </p>
                <p className="text-[#554238]">
                  {selectedExplorer.hasPublishedProgress === false
                    ? 'Aguardando a primeira sincronização de jornada deste participante.'
                    : `Última atualização ${formatRelativeClubSyncTime(
                        selectedExplorer.updatedAt
                      )}.`}
                </p>
                {isClassicRoute && (
                  <p className="text-[11px] font-semibold text-[#b45309]">
                    Este participante ainda está no percurso clássico de 40 casas.
                  </p>
                )}
              </div>

              <p className="text-[11px] text-[#554238] leading-snug">
                Posição sincronizada a partir do progresso confirmado do jogador na conta dele.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExplorer(null);
                    setHighlightedTile(explorerTile);
                    scrollToTile(explorerTile, false);
                    window.setTimeout(() => {
                      setHighlightedTile((cur) =>
                        cur === explorerTile ? null : cur
                      );
                    }, 1500);
                  }}
                  className="board-button min-h-[44px] px-3 rounded-xl bg-[#1f56d6] text-[#fdf9ef] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Centralizar aqui</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExplorer(null);
                    scrollToTile(displayedTile, false);
                  }}
                  className="board-button min-h-[44px] px-3 rounded-xl bg-[#f8d35c] text-[#231915] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Meu peão</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Tile Explorers Sheet (when 4–6 club members share the exact same tile) */}
      {inspectedTileExplorers && !isReadingMode && (
        <div
          className="fixed inset-0 z-50 bg-[#231915]/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Exploradores na Casa ${inspectedTileExplorers.tileIndex}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectedTileExplorers(null);
          }}
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border-t-[3px] sm:border-[3px] border-[#231915] bg-[#fdf9ef] p-5 space-y-3.5 pb-safe max-h-[80vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1f56d6] flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  <span>Encontro na Trilha</span>
                </p>
                <h3 className="font-display text-xl font-bold text-[#231915] leading-tight">
                  Casa {inspectedTileExplorers.tileIndex} ·{' '}
                  {inspectedTileExplorers.markers.length} exploradores
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedTileExplorers(null)}
                aria-label="Fechar lista de exploradores"
                className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#231915] bg-[#ebdcb9] text-[#231915] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="space-y-2">
              {inspectedTileExplorers.markers.map((marker) => {
                const lap = (marker.lapsCompleted ?? 0) + 1;
                return (
                  <li key={marker.id}>
                    <button
                      type="button"
                      disabled={Boolean(marker.isCurrentUser)}
                      onClick={() => {
                        if (marker.isCurrentUser) return;
                        const canonical =
                          otherPlayers.find((p) => p.id === marker.id) ?? marker;
                        setInspectedTileExplorers(null);
                        setSelectedExplorer(canonical);
                      }}
                      className={`w-full p-2.5 rounded-xl border-2 flex items-center justify-between gap-2.5 text-left ${
                        marker.isCurrentUser
                          ? 'border-[#231915] bg-[#f8d35c]/30'
                          : 'border-[#231915]/25 bg-[#f9f1de] hover:bg-[#f5e6c4] cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <PawnAvatar
                          pawnId={marker.pawnId}
                          size="md"
                          isCurrentUser={Boolean(marker.isCurrentUser)}
                          outlineColor={
                            getPlayerPawnColor(
                              marker.id,
                              Boolean(marker.isCurrentUser),
                              orderedClubMemberIds
                            ).contourHex
                          }
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-[#231915] truncate">
                            {marker.name}
                            {marker.isCurrentUser ? ' (Você)' : ''}
                          </span>
                          <span className="block text-xs font-semibold text-[#554238]">
                            Volta {lap} · {marker.totalSteps ?? 0} passos
                          </span>
                        </span>
                      </span>
                      {!marker.isCurrentUser && (
                        <span className="text-xs font-bold text-[#1f56d6] shrink-0">
                          Ver ficha
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* Optional Map Challenge Chest Modal ("Baú de Desafio") */}
      <ChallengeChestModal
        chest={selectedChallengeChest}
        evaluation={selectedChallengeChestEval}
        onClose={() => setSelectedChallengeChestId(null)}
        onAcceptAndRead={(chestId) => {
          setSelectedChallengeChestId(null);
          onAcceptChallengeChest?.(chestId);
        }}
        onSkip={(chestId) => {
          setSelectedChallengeChestId(null);
          onSkipChallengeChest?.(chestId);
        }}
        onClaimOpen={(chestId) => {
          onClaimChallengeChest?.(chestId);
        }}
        onStartReading={() => {
          setSelectedChallengeChestId(null);
          onOpenFreeReading();
        }}
      />

      {/* Tactile reading action buttons elevated cleanly above the bottom nav — visible ONLY while the player's pawn/position is on screen */}
      {!isReadingMode && (
        <div
          data-testid="board-reading-actions-overlay"
          data-actions-visible={isReadingActionsVisible ? 'true' : 'false'}
          data-integrated-with="ler-nav"
          data-button-format="ler-match"
          aria-hidden={!isReadingActionsVisible}
          aria-label="Ações de leitura"
          className={`sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] sm:bottom-[calc(6.25rem+env(safe-area-inset-bottom))] lg:bottom-8 z-30 pointer-events-none px-3 pt-1 pb-2 flex justify-center transition-all duration-200 ease-out ${
            isReadingActionsVisible
              ? 'opacity-100 translate-y-0 scale-100 visible'
              : 'opacity-0 translate-y-2 scale-95 invisible'
          }`}
        >
          <div
            className={`inline-flex items-center justify-center gap-2.5 sm:gap-3 max-w-full ${
              isReadingActionsVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            {activeMission ? (
              <button
                type="button"
                data-testid="board-overlay-resume-mission"
                tabIndex={isReadingActionsVisible ? 0 : -1}
                onClick={() => {
                  if (activeMission.status === 'paused') {
                    onNavigate('timer');
                  } else {
                    handleOpenRouletteOrMission();
                  }
                }}
                className={`min-h-[50px] sm:min-h-[54px] max-w-[320px] px-4 sm:px-5 py-2.5 rounded-2xl border-2 border-[#231B15] shadow-[0_3px_0_#231B15,0_8px_18px_rgba(35,27,21,0.16)] active:translate-y-0.5 active:shadow-[0_1px_0_#231B15] inline-flex items-center gap-2 text-[13px] sm:text-sm font-extrabold cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338] ${
                  activeMission.status === 'paused'
                    ? 'bg-[#F5CE52] text-[#231B15]'
                    : 'bg-[#145338] text-[#FAF5E8]'
                }`}
              >
                <Play className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {activeMissionLabel} · {activeMission.title}
                </span>
                <span className="font-mono text-xs tabular-nums shrink-0">
                  {isFreeReadingActive
                    ? `${formattedTimer ?? '00:00'} · +${freeReadingEligibleSteps}c`
                    : formattedTimer ?? `${activeMission.durationMinutes}m`}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="board-overlay-roulette-button"
                  tabIndex={isReadingActionsVisible ? 0 : -1}
                  onClick={handleOpenRouletteOrMission}
                  className="min-h-[50px] sm:min-h-[54px] px-4 sm:px-5 py-2.5 rounded-2xl border-2 border-[#231B15] bg-[#F5CE52] hover:bg-[#fbd96f] text-[#231B15] shadow-[0_3px_0_#231B15,0_8px_18px_rgba(35,27,21,0.16)] active:translate-y-0.5 active:shadow-[0_1px_0_#231B15] inline-flex items-center justify-center gap-2 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#145338]"
                >
                  <RotateCw
                    className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-[#D63B27] shrink-0"
                    strokeWidth={2.4}
                    aria-hidden="true"
                  />
                  <span className="text-[13px] sm:text-sm font-extrabold leading-none whitespace-nowrap">
                    Girar Roleta
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="board-overlay-free-reading-button"
                  tabIndex={isReadingActionsVisible ? 0 : -1}
                  onClick={onOpenFreeReading}
                  className="min-h-[50px] sm:min-h-[54px] px-4 sm:px-5 py-2.5 rounded-2xl border-2 border-[#231B15] bg-[#145338] hover:bg-[#196645] text-[#FAF5E8] shadow-[0_3px_0_#231B15,0_8px_18px_rgba(35,27,21,0.16)] active:translate-y-0.5 active:shadow-[0_1px_0_#231B15] inline-flex items-center justify-center gap-2 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#F5CE52]"
                >
                  <Timer
                    className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-[#F5CE52] shrink-0"
                    strokeWidth={2.4}
                    aria-hidden="true"
                  />
                  <span className="text-[13px] sm:text-sm font-extrabold leading-none whitespace-nowrap">
                    Leitura Livre
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
