import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import type { GameSaveData, JourneyPlayerMarker } from '@/src/types/game';

export interface PlayerPawnColorSpec {
  id: string;
  label: string;
  /** Primary sticker contour color hugging the animal silhouette */
  contourHex: string;
  /** Darker companion tone for subtle accents/rings */
  accentHex: string;
  /** Base nameplate background */
  tagBgHex: string;
  /** Base nameplate text */
  tagTextHex: string;
}

/**
 * Current user ("Você") always wears Lendora's signature Golden Yellow (#F5CE52)
 * sticker contour so the player spots their own pawn instantaneously.
 */
export const CURRENT_USER_PAWN_COLOR: PlayerPawnColorSpec = {
  id: 'gold-self',
  label: 'Dourado (Você)',
  contourHex: '#F5CE52',
  accentHex: '#D9910F',
  tagBgHex: '#F5CE52',
  tagTextHex: '#231B15',
};

/**
 * Harmonious Lendora editorial palette for fellow Club explorers (E3A).
 * Guarantees instant visual separation even when multiple friends choose the exact same mascot.
 */
export const CLUB_PLAYER_PALETTE: readonly PlayerPawnColorSpec[] = [
  {
    id: 'terracotta',
    label: 'Terracota',
    contourHex: '#D63B27',
    accentHex: '#A62818',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
  {
    id: 'cobalt',
    label: 'Azul Cobalto',
    contourHex: '#2A63C8',
    accentHex: '#1D4894',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
  {
    id: 'forest',
    label: 'Verde Floresta',
    contourHex: '#157A4B',
    accentHex: '#0F5936',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
  {
    id: 'plum',
    label: 'Ameixa Editorial',
    contourHex: '#7C3F8C',
    accentHex: '#5A2B66',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
  {
    id: 'teal',
    label: 'Turquesa Atlântico',
    contourHex: '#167F85',
    accentHex: '#0F5D61',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
  {
    id: 'ochre',
    label: 'Ocre Queimado',
    contourHex: '#C96A1B',
    accentHex: '#9A4D0F',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
  {
    id: 'berry',
    label: 'Framboesa',
    contourHex: '#B8336A',
    accentHex: '#8C214E',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
  {
    id: 'slate',
    label: 'Ardósia',
    contourHex: '#486581',
    accentHex: '#334E68',
    tagBgHex: '#FAF5E8',
    tagTextHex: '#231B15',
  },
] as const;

function hashPlayerId(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Resolves a distinct editorial contour color for any player on the board.
 * - Current user always gets `#F5CE52` (Golden Yellow).
 * - Club members receive a collision-free slot color from `CLUB_PLAYER_PALETTE`
 *   based on their stable club order (`orderedMemberIds`), falling back to a deterministic ID hash.
 */
export function getPlayerPawnColor(
  playerId: string | undefined,
  isCurrentUser: boolean,
  orderedMemberIds?: readonly string[]
): PlayerPawnColorSpec {
  if (isCurrentUser) {
    return CURRENT_USER_PAWN_COLOR;
  }

  if (playerId && orderedMemberIds && orderedMemberIds.length > 0) {
    const idx = orderedMemberIds.indexOf(playerId);
    if (idx >= 0) {
      return CLUB_PLAYER_PALETTE[idx % CLUB_PLAYER_PALETTE.length];
    }
  }

  const fallbackIndex = playerId
    ? hashPlayerId(playerId) % CLUB_PLAYER_PALETTE.length
    : 0;
  return CLUB_PLAYER_PALETTE[fallbackIndex];
}

/**
 * Formats a concise, legible nameplate label for the base of a board pawn.
 */
export function formatPawnShortLabel(
  name: string | undefined,
  isCurrentUser: boolean,
  compact = false
): string {
  if (isCurrentUser) {
    return 'Você';
  }
  const cleaned = (name ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return 'Amigo';
  }
  const parts = cleaned.split(' ');
  const first = parts[0];
  const maxLen = compact ? 6 : 9;

  if (first.length <= maxLen) {
    return first;
  }
  return `${first.slice(0, maxLen - 1)}.`;
}

/**
 * Builds GPU-composited multi-angle CSS drop-shadow filters that create a crisp
 * die-cut vinyl sticker outline hugging the animal PNG silhouette (zero square/circle box).
 */
export function buildStickerSilhouetteFilters(
  contourColor: string,
  size: 'xs' | 'sm' | 'md' | 'lg' = 'md'
): { innerFilter: string; outerFilter: string } {
  const spread =
    size === 'xs' ? 1.5 : size === 'sm' ? 2 : size === 'lg' ? 3 : 2.4;
  const diag = Number((spread * 0.72).toFixed(2));
  const ink = size === 'xs' ? 0.9 : size === 'lg' ? 1.35 : 1.1;
  const dropY = size === 'xs' ? 2 : size === 'sm' ? 2.5 : size === 'lg' ? 4 : 3;

  const innerFilter = [
    `drop-shadow(${spread}px 0 0 ${contourColor})`,
    `drop-shadow(-${spread}px 0 0 ${contourColor})`,
    `drop-shadow(0 ${spread}px 0 ${contourColor})`,
    `drop-shadow(0 -${spread}px 0 ${contourColor})`,
    `drop-shadow(${diag}px ${diag}px 0 ${contourColor})`,
    `drop-shadow(-${diag}px ${diag}px 0 ${contourColor})`,
    `drop-shadow(${diag}px -${diag}px 0 ${contourColor})`,
    `drop-shadow(-${diag}px -${diag}px 0 ${contourColor})`,
  ].join(' ');

  const outerFilter = [
    `drop-shadow(${ink}px 0 0 #231B15)`,
    `drop-shadow(-${ink}px 0 0 #231B15)`,
    `drop-shadow(0 ${ink}px 0 #231B15)`,
    `drop-shadow(0 -${ink}px 0 #231B15)`,
    `drop-shadow(0 ${dropY}px 0 #231B15)`,
  ].join(' ');

  return { innerFilter, outerFilter };
}

/**
 * Derived collectible pins attached to the outer rim of a pawn silhouette.
 * Purely computed from existing GameSaveData / ReadingStreakSummary / JourneyPlayerMarker
 * (zero changes to GameSaveData v6 or Firestore schemas).
 */
export interface PawnBadgeSummary {
  /** Selo de ofensiva/ritmo (chama) — sequência diária ativa de leitura */
  hasStreakPin: boolean;
  streakDays: number;
  /** Selo de leitura/conclusão (livro/marcador) — sessão registrada ou livro concluído */
  hasReadingPin: boolean;
  completedBooksCount: number;
  completedSessionsCount: number;
  /** Selo de expedição/marco (bússola/estrela) — progresso em territórios, voltas ou desafios */
  hasExpeditionPin: boolean;
  expeditionHighlights: number;
}

export const EMPTY_PAWN_BADGES: PawnBadgeSummary = {
  hasStreakPin: false,
  streakDays: 0,
  hasReadingPin: false,
  completedBooksCount: 0,
  completedSessionsCount: 0,
  hasExpeditionPin: false,
  expeditionHighlights: 0,
};

export interface PawnBadgeLegendItem {
  id: 'streak' | 'reading' | 'expedition';
  label: string;
  description: string;
  bgHex: string;
  iconHex: string;
}

export const PAWN_BADGE_LEGEND: readonly PawnBadgeLegendItem[] = [
  {
    id: 'streak',
    label: 'Ofensiva de Leitura',
    description: 'Acende quando você mantém uma sequência ativa de leitura.',
    bgHex: '#D63B27',
    iconHex: '#F5CE52',
  },
  {
    id: 'reading',
    label: 'Marca de Leitor',
    description: 'Aparece ao registrar sessões de leitura ou concluir livros.',
    bgHex: '#145338',
    iconHex: '#FAF5E8',
  },
  {
    id: 'expedition',
    label: 'Marco da Expedição',
    description: 'Desbloqueia ao avançar nos territórios, desafios ou troféus.',
    bgHex: '#F5CE52',
    iconHex: '#231B15',
  },
] as const;

/**
 * Derives the current player's active collectible pawn pins from existing save data.
 */
export function deriveOwnPawnBadges(
  saveData: GameSaveData,
  streakSummary?: ReadingStreakSummary
): PawnBadgeSummary {
  const streakDays = streakSummary?.currentStreak ?? 0;
  const hasStreakPin = streakDays >= 1;

  const completedBooksCount = saveData.books.filter(
    (b) => b.status === 'completed'
  ).length;
  const completedSessionsCount = Math.max(
    saveData.missionHistory.filter((m) => m.status === 'completed').length,
    streakSummary?.validSessionsCount ?? 0
  );
  const hasReadingPin = completedBooksCount >= 1 || completedSessionsCount >= 1;

  const completedEpicsCount = saveData.epicMissions.filter(
    (e) => e.status === 'completed'
  ).length;
  const completedBingoLines = saveData.bingo.completedLineIds.length;
  const unlockedTrophiesCount = saveData.unlockedTrophies.length;
  const territoryProgress =
    saveData.board.currentTile >= 41 ||
    saveData.board.lapsCompleted >= 1 ||
    saveData.board.totalSteps >= 10;

  const expeditionHighlights =
    (saveData.board.lapsCompleted ?? 0) +
    completedEpicsCount +
    completedBingoLines +
    unlockedTrophiesCount;

  const hasExpeditionPin = territoryProgress || expeditionHighlights >= 1;

  return {
    hasStreakPin,
    streakDays,
    hasReadingPin,
    completedBooksCount,
    completedSessionsCount,
    hasExpeditionPin,
    expeditionHighlights,
  };
}

/**
 * Derives safe, public-only collectible pins for a fellow Club explorer on the trail.
 * Uses only public shared board telemetry (never touches private user records).
 */
export function deriveFriendPawnBadges(
  marker: JourneyPlayerMarker
): PawnBadgeSummary {
  const totalSteps = marker.totalSteps ?? 0;
  const lapsCompleted = marker.lapsCompleted ?? 0;
  const hasPublished = marker.hasPublishedProgress !== false;

  const hasReadingPin = hasPublished && totalSteps >= 1;
  const hasExpeditionPin =
    hasPublished && (lapsCompleted >= 1 || marker.tileIndex >= 41 || totalSteps >= 10);

  return {
    hasStreakPin: false,
    streakDays: 0,
    hasReadingPin,
    completedBooksCount: 0,
    completedSessionsCount: hasReadingPin ? 1 : 0,
    hasExpeditionPin,
    expeditionHighlights: lapsCompleted,
  };
}

export function countActivePawnBadges(badges?: PawnBadgeSummary): number {
  if (!badges) return 0;
  return (
    (badges.hasStreakPin ? 1 : 0) +
    (badges.hasReadingPin ? 1 : 0) +
    (badges.hasExpeditionPin ? 1 : 0)
  );
}
