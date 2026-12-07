import type { PawnId } from '@/src/types/game';

export type CoinCosmeticKind = 'accessory' | 'frame' | 'pawn_color';

export type CoinCosmeticCollection = 'classic' | 'mundo_bruxo';

export type PawnColorSlot = 'primary_color' | 'metallic_finish';

export type MascotAccessoryCosmeticId =
  | 'acc_bowtie_emerald'
  | 'acc_necktie_crimson'
  | 'acc_necklace_medallion'
  | 'acc_necklace_pearls'
  | 'acc_scarf_guild'
  | 'acc_vest_chronicle'
  | 'acc_glasses_round_scholar'
  | 'acc_tie_house_burgundy_gold'
  | 'acc_tie_house_emerald_silver'
  | 'acc_tie_house_sapphire_bronze'
  | 'acc_tie_house_amber_obsidian'
  | 'acc_scarf_academy_striped'
  | 'acc_hat_apprentice';

export type PawnColorCosmeticId =
  | 'pawn_color_owl_gray'
  | 'pawn_color_owl_pink'
  | 'pawn_color_fox_yellow'
  | 'pawn_color_fox_pink'
  | 'pawn_color_cat_orange'
  | 'pawn_color_cat_black'
  | 'pawn_color_frog_yellow'
  | 'pawn_color_frog_lilac'
  | 'pawn_color_wolf_gray_fur'
  | 'pawn_color_wolf_rose_gold'
  | 'pawn_color_turtle_yellow_shell'
  | 'pawn_color_turtle_rose_gold';

export type CoinCosmeticId =
  | MascotAccessoryCosmeticId
  | 'frame_brass_ledger'
  | 'frame_emerald_folio'
  | 'frame_royal_edition'
  | PawnColorCosmeticId;

export interface CoinCosmeticDefinition {
  id: CoinCosmeticId;
  kind: CoinCosmeticKind;
  name: string;
  description: string;
  cost: number;
  accentHex: string;
  /** Target mascot for selective character color variations */
  pawnId?: PawnId;
  /** Primary coat/skin/shell color vs independent metallic finish (e.g. rose gold on Premium mascots) */
  colorSlot?: PawnColorSlot;
  /** Visual swatch color representing the new color applied */
  swatchHex?: string;
  /** Optional special thematic collection (e.g. 'mundo_bruxo') */
  collection?: CoinCosmeticCollection;
  /** True when purchasing/equipping this cosmetic requires an active Premium plan */
  requiresPremium?: boolean;
  /** True for Wolf / Turtle color variants whose base mascot is Premium */
  requiresPremiumPawn?: boolean;
}

export type CoinLedgerKind = 'earn' | 'spend' | 'consume';

export type CoinSourceKey =
  | 'session'
  | 'streak_milestone'
  | 'book_complete'
  | 'bingo_line'
  | 'bingo_full'
  | 'trophy_unlock'
  | 'club_challenge'
  | 'challenge_chest'
  | 'friend_referral'
  | 'roulette_reroll'
  | 'streak_freeze'
  | 'next_session_boost'
  | 'streak_rescue_24h'
  | 'cosmetic';

export interface CoinLedgerEntry {
  id: string;
  operationId: string;
  kind: CoinLedgerKind;
  source: CoinSourceKey;
  amount: number;
  title: string;
  createdAt: string;
}

export type EquippedPawnColorsMap = Partial<Record<PawnId, PawnColorCosmeticId[]>>;

export interface CoinWalletState {
  version: 1;
  playerId: string;
  balance: number;
  totalEarned: number;
  totalSpent: number;
  /** Stored Streak Freezes (0..2 max stock) */
  freezeStock: number;
  /** Calendar YYYY-MM-DD keys protected automatically by a consumed Streak Freeze */
  frozenDateKeys: string[];
  /** Calendar YYYY-MM-DD keys recovered via 24h Lightning Streak Rescue */
  rescuedDateKeys: string[];
  /** Local YYYY-MM-DD date key when the last 24h Streak Rescue was used (30-day cycle limit) */
  lastStreakRescueDateKey: string | null;
  /** True when player bought +1 step boost waiting for next valid (>=10 min, non-demo) session */
  activeNextSessionBoost: boolean;
  /** Local YYYY-MM-DD date key when the +1 step boost was last purchased (1/day limit) */
  lastBoostDateKey: string | null;
  ownedCosmeticIds: CoinCosmeticId[];
  /** Single equipped lightweight bust accessory worn by the player's mascot (zero gameplay bonus) */
  equippedAccessoryId: CoinCosmeticId | null;
  equippedFrameId: CoinCosmeticId | null;
  /** Selective color variations equipped per mascot (zero gameplay advantage) */
  equippedPawnColors: EquippedPawnColorsMap;
  /** Optional Challenge Chests on the 160-tile map already opened & credited (strictly monotonic) */
  openedChallengeChestIds?: string[];
  /** Optional Challenge Chests the player chose to skip for now (non-blocking, reopenable) */
  skippedChallengeChestIds?: string[];
  /** Currently accepted Challenge Chest awaiting a qualifying reading session (optional) */
  activeChallengeChestId?: string | null;
  /** Epoch ms when activeChallengeChestId was accepted so only fresh valid sessions qualify */
  activeChallengeChestAcceptedAtMs?: number | null;
  /** Completed mission IDs already consumed to open a Challenge Chest (prevents 1 session opening 2 chests) */
  usedChallengeChestMissionIds?: string[];
  /** Idempotency registry for every coin earn, spend, and auto-freeze consumption */
  processedOperationIds: string[];
  ledger: CoinLedgerEntry[];
  updatedAt: string;
}

export type ChallengeChestStatus =
  | 'locked'
  | 'available'
  | 'skipped'
  | 'in_progress'
  | 'ready_to_open'
  | 'opened';

export interface ChallengeChestEvaluation {
  chestId: string;
  reached: boolean;
  clickable: boolean;
  status: ChallengeChestStatus;
  qualifyingMissionId: string | null;
}

export interface StreakRescueEligibility {
  eligible: boolean;
  reason:
    | 'eligible'
    | 'already_active'
    | 'no_recent_break_24h'
    | 'cooldown_30d'
    | 'insufficient_coins';
  targetDateKey: string | null;
  restoredStreakPreview: number;
  cooldownDaysRemaining: number;
}

export interface CoinShopActionResult {
  nextWallet: CoinWalletState;
  ok: boolean;
  error?: string;
  coinsSpent: number;
}
