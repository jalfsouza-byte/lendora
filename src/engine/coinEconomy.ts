import type {
  ChallengeChestEvaluation,
  CoinCosmeticDefinition,
  CoinCosmeticId,
  CoinLedgerEntry,
  CoinShopActionResult,
  CoinSourceKey,
  CoinWalletState,
  EquippedPawnColorsMap,
  PawnColorCosmeticId,
  StreakRescueEligibility,
} from '@/src/types/coins';
import type {
  ActiveMission,
  GameSaveData,
  PawnId,
} from '@/src/types/game';
import {
  canUsePawnColorCustomization,
  canUsePremiumAccessories,
  type UserPlanTier,
} from '@/src/types/plan';
import {
  BOARD_CHALLENGE_CHESTS,
  TROPHY_CATALOG,
  getChallengeChestById,
  type BoardChallengeChestDefinition,
} from '@/src/config/gameConfig';
import {
  addDaysToDateKey,
  computeReadingStreak,
  DAILY_STREAK_GOAL_MS,
  diffDateKeysInDays,
  isValidDateKey,
  resolveSessionEffectiveMs,
  type ArchivedReadingSession,
} from '@/src/engine/readingStreak';

export const COIN_REWARDS_CONFIG = {
  /** Scaled coin reward for valid (>= 10 min, non-demo) reading sessions */
  sessionTiers: [
    { minMinutes: 40, coins: 15 },
    { minMinutes: 25, coins: 10 },
    { minMinutes: 10, coins: 5 },
  ] as const,
  /** One-time coin bonuses per streak milestone */
  streakMilestones: [
    { days: 3, coins: 15 },
    { days: 7, coins: 30 },
    { days: 14, coins: 50 },
    { days: 30, coins: 100 },
  ] as const,
  bookCompletionCoins: 25,
  bingoLineCoins: 10,
  bingoFullCardCoins: 30,
  trophyUnlockCoins: 20,
  clubChallengeCoins: 20,
  /** Semi-automatic friend referral milestones (up to 3 active friends = 500 coins total) */
  friendReferralMilestones: {
    1: 150,
    2: 150,
    3: 200,
  } as const,
} as const;

export type FriendReferralMilestone = 1 | 2 | 3;

export const FRIEND_REFERRAL_MILESTONE_COINS: Readonly<
  Record<FriendReferralMilestone, number>
> = {
  1: 150,
  2: 150,
  3: 200,
} as const;

export const FRIEND_REFERRAL_MAX_FRIENDS = 3;
export const FRIEND_REFERRAL_MAX_TOTAL_COINS = 500;

export const COIN_SHOP_CONFIG = {
  /** Extra Roulette spin — NO daily limit */
  rouletteRerollCost: 10,
  /** Protects 1 missed day; max 2 stored freezes */
  streakFreezeCost: 40,
  streakFreezeMaxStock: 2,
  /** +1 step on next valid (>=10 min, non-demo) session; max 1/day */
  nextSessionBoostCost: 25,
  nextSessionBoostSteps: 1,
  /** Recovers a streak broken in the last 24h; max 1 per 30-day cycle */
  streakRescue24hCost: 60,
  streakRescueCycleDays: 30,
} as const;

export const COIN_COSMETIC_CATALOG: readonly CoinCosmeticDefinition[] = [
  // ---------------------------------------------------------------------------
  // Mascot Bust Accessories (30 to 60 coins — lightweight SVG/CSS bust pieces)
  // ---------------------------------------------------------------------------
  {
    id: 'acc_bowtie_emerald',
    kind: 'accessory',
    name: 'Gravata-Borboleta Esmeralda',
    description: 'Gravata-borboleta verde-bosque com nó dourado no colo do mascote, sem cobrir o rosto.',
    cost: 30,
    accentHex: '#145338',
  },
  {
    id: 'acc_necktie_crimson',
    kind: 'accessory',
    name: 'Gravata Editorial Carmim',
    description: 'Gravata clássica carmim com listras douradas apoiada no busto do personagem.',
    cost: 35,
    accentHex: '#B83220',
  },
  {
    id: 'acc_necklace_medallion',
    kind: 'accessory',
    name: 'Colar Medalhão de Latão',
    description: 'Colar delicado com pingente dourado de livro aberto descansando no peito do mascote.',
    cost: 40,
    accentHex: '#B47608',
  },
  {
    id: 'acc_necklace_pearls',
    kind: 'accessory',
    name: 'Colar de Pérolas do Arquivo',
    description: 'Colar clássico de contas marfim com fecho dourado central para o busto do mascote.',
    cost: 45,
    accentHex: '#C99E5C',
  },
  {
    id: 'acc_scarf_guild',
    kind: 'accessory',
    name: 'Cachecol da Guilda',
    description: 'Cachecol editorial verde-bosque e dourado envolvendo o pescoço abaixo do queixo.',
    cost: 50,
    accentHex: '#145338',
  },
  {
    id: 'acc_vest_chronicle',
    kind: 'accessory',
    name: 'Colete de Cronista',
    description: 'Peça leve de busto em camurça com lapelas claras e botões de latão nas laterais do peito.',
    cost: 60,
    accentHex: '#9A6305',
  },
  // ---------------------------------------------------------------------------
  // Mundo Bruxo Special Collection (35 to 60 coins — Premium exclusive, 100% cosmetic)
  // ---------------------------------------------------------------------------
  {
    id: 'acc_glasses_round_scholar',
    kind: 'accessory',
    collection: 'mundo_bruxo',
    requiresPremium: true,
    name: 'Óculos Redondos de Aprendiz',
    description: 'Armação redonda de aro fino em estilo estudantil clássico, deixando os olhos e a expressão do mascote livres.',
    cost: 35,
    accentHex: '#231B15',
  },
  {
    id: 'acc_tie_house_burgundy_gold',
    kind: 'accessory',
    collection: 'mundo_bruxo',
    requiresPremium: true,
    name: 'Gravata da Casa Rubi & Ouro',
    description: 'Gravata listrada bordô e dourado inspirada em escola de magia, ajustada ao busto do mascote.',
    cost: 40,
    accentHex: '#7A1C24',
  },
  {
    id: 'acc_tie_house_emerald_silver',
    kind: 'accessory',
    collection: 'mundo_bruxo',
    requiresPremium: true,
    name: 'Gravata da Casa Esmeralda & Prata',
    description: 'Gravata listrada verde-esmeralda e prata inspirada em escola de magia, apoiada no colo do mascote.',
    cost: 40,
    accentHex: '#14593C',
  },
  {
    id: 'acc_tie_house_sapphire_bronze',
    kind: 'accessory',
    collection: 'mundo_bruxo',
    requiresPremium: true,
    name: 'Gravata da Casa Safira & Bronze',
    description: 'Gravata listrada azul-safira e bronze inspirada em escola de magia, alinhada ao busto do mascote.',
    cost: 40,
    accentHex: '#1D4273',
  },
  {
    id: 'acc_tie_house_amber_obsidian',
    kind: 'accessory',
    collection: 'mundo_bruxo',
    requiresPremium: true,
    name: 'Gravata da Casa Âmbar & Ônix',
    description: 'Gravata listrada amarelo-âmbar e preto inspirada em escola de magia, ajustada ao colo do mascote.',
    cost: 40,
    accentHex: '#D99E1E',
  },
  {
    id: 'acc_scarf_academy_striped',
    kind: 'accessory',
    collection: 'mundo_bruxo',
    requiresPremium: true,
    name: 'Cachecol Listrado da Academia',
    description: 'Cachecol mágico de duas cores em listras bordô e dourado com franjas, envolvendo o pescoço do mascote.',
    cost: 50,
    accentHex: '#7A1C24',
  },
  {
    id: 'acc_hat_apprentice',
    kind: 'accessory',
    collection: 'mundo_bruxo',
    requiresPremium: true,
    name: 'Chapéu Pontudo de Aprendiz',
    description: 'Chapéu pontudo de aprendiz com faixa dourada, adaptado ao topo do mascote sem cobrir orelhas ou rosto.',
    cost: 60,
    accentHex: '#382B47',
  },
  {
    id: 'frame_brass_ledger',
    kind: 'frame',
    name: 'Moldura Fio de Latão',
    description: 'Moldura de latão para o perfil e pedestal baixo de latão sob o seu peão na trilha.',
    cost: 40,
    accentHex: '#B47608',
  },
  {
    id: 'frame_emerald_folio',
    kind: 'frame',
    name: 'Moldura Fólio Esmeralda',
    description: 'Moldura verde-bosque no perfil e pedestal esmeralda com filete dourado sob o seu peão na trilha.',
    cost: 60,
    accentHex: '#145338',
  },
  {
    id: 'frame_royal_edition',
    kind: 'frame',
    name: 'Moldura Edição de Colecionador',
    description: 'Acabamento dourado ex-libris no perfil e pedestal de colecionador sob o seu peão na trilha.',
    cost: 80,
    accentHex: '#9A6305',
  },
  // ---------------------------------------------------------------------------
  // Selective Character Color Variations (35 to 70 coins — alters ONLY indicated color)
  // ---------------------------------------------------------------------------
  {
    id: 'pawn_color_owl_gray',
    kind: 'pawn_color',
    pawnId: 'owl',
    colorSlot: 'primary_color',
    name: 'Plumagem Cinza',
    description: 'Troca apenas a cor marrom da Coruja Erudita para cinza, preservando olhos, bico e contornos.',
    cost: 35,
    accentHex: '#6E7782',
    swatchHex: '#7F868F',
  },
  {
    id: 'pawn_color_owl_pink',
    kind: 'pawn_color',
    pawnId: 'owl',
    colorSlot: 'primary_color',
    name: 'Plumagem Rosa',
    description: 'Troca apenas a cor marrom da Coruja Erudita para rosa, preservando olhos, bico e contornos.',
    cost: 40,
    accentHex: '#C25B7B',
    swatchHex: '#D47A96',
  },
  {
    id: 'pawn_color_fox_yellow',
    kind: 'pawn_color',
    pawnId: 'fox',
    colorSlot: 'primary_color',
    name: 'Pelagem Amarela',
    description: 'Troca apenas a cor laranja da Raposa Cartógrafa para amarelo, preservando olhos, focinho e contornos.',
    cost: 35,
    accentHex: '#C9971A',
    swatchHex: '#E5B73B',
  },
  {
    id: 'pawn_color_fox_pink',
    kind: 'pawn_color',
    pawnId: 'fox',
    colorSlot: 'primary_color',
    name: 'Pelagem Rosa',
    description: 'Troca apenas a cor laranja da Raposa Cartógrafa para rosa, preservando olhos, focinho e contornos.',
    cost: 40,
    accentHex: '#C95A7D',
    swatchHex: '#DF7596',
  },
  {
    id: 'pawn_color_cat_orange',
    kind: 'pawn_color',
    pawnId: 'cat',
    colorSlot: 'primary_color',
    name: 'Pelagem Laranja',
    description: 'Troca apenas a cor cinza do Gato Arquivista para laranja, preservando orelhas, focinho e contornos.',
    cost: 35,
    accentHex: '#C86E24',
    swatchHex: '#DF863D',
  },
  {
    id: 'pawn_color_cat_black',
    kind: 'pawn_color',
    pawnId: 'cat',
    colorSlot: 'primary_color',
    name: 'Pelagem Preta',
    description: 'Troca apenas a cor cinza do Gato Arquivista para preto, preservando orelhas, focinho e bigodes.',
    cost: 40,
    accentHex: '#2E2B2E',
    swatchHex: '#3B383B',
  },
  {
    id: 'pawn_color_frog_yellow',
    kind: 'pawn_color',
    pawnId: 'frog',
    colorSlot: 'primary_color',
    name: 'Pele Amarela',
    description: 'Troca apenas a cor verde do Sapo Cronista para amarelo, preservando olhos, bochechas e sorriso.',
    cost: 35,
    accentHex: '#C5A42B',
    swatchHex: '#DEC147',
  },
  {
    id: 'pawn_color_frog_lilac',
    kind: 'pawn_color',
    pawnId: 'frog',
    colorSlot: 'primary_color',
    name: 'Pele Lilás',
    description: 'Troca apenas a cor verde do Sapo Cronista para lilás, preservando olhos, bochechas e sorriso.',
    cost: 40,
    accentHex: '#8460AD',
    swatchHex: '#A683CC',
  },
  {
    id: 'pawn_color_wolf_gray_fur',
    kind: 'pawn_color',
    pawnId: 'wolf',
    colorSlot: 'primary_color',
    name: 'Pelo Cinza',
    description: 'Mantém o design dourado Premium e troca apenas a cor do pelo marrom do Lobo Encadernador para cinza.',
    cost: 55,
    accentHex: '#6F757D',
    swatchHex: '#858B94',
    requiresPremiumPawn: true,
  },
  {
    id: 'pawn_color_wolf_rose_gold',
    kind: 'pawn_color',
    pawnId: 'wolf',
    colorSlot: 'metallic_finish',
    name: 'Acabamento Dourado Rosê',
    description: 'Variação de acabamento dourado rosê mantendo o estilo Premium do Lobo Encadernador.',
    cost: 70,
    accentHex: '#B86E72',
    swatchHex: '#DF9E9B',
    requiresPremiumPawn: true,
  },
  {
    id: 'pawn_color_turtle_yellow_shell',
    kind: 'pawn_color',
    pawnId: 'turtle',
    colorSlot: 'primary_color',
    name: 'Casco Amarelo',
    description: 'Mantém o design dourado Premium e troca apenas a cor azul do casco da Tartaruga Astrônoma para amarelo.',
    cost: 55,
    accentHex: '#C4961B',
    swatchHex: '#DFB332',
    requiresPremiumPawn: true,
  },
  {
    id: 'pawn_color_turtle_rose_gold',
    kind: 'pawn_color',
    pawnId: 'turtle',
    colorSlot: 'metallic_finish',
    name: 'Acabamento Dourado Rosê',
    description: 'Variação de acabamento dourado rosê mantendo o estilo Premium da Tartaruga Astrônoma.',
    cost: 70,
    accentHex: '#B86E72',
    swatchHex: '#E5A6A2',
    requiresPremiumPawn: true,
  },
] as const;

const VALID_COSMETIC_IDS = new Set<string>(
  COIN_COSMETIC_CATALOG.map((item) => item.id)
);

const VALID_PAWN_IDS: readonly PawnId[] = [
  'owl',
  'fox',
  'cat',
  'frog',
  'wolf',
  'turtle',
];

const MAX_WALLET_LEDGER = 80;
const MAX_WALLET_OPS = 4000;

function makeLedgerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

export function getCosmeticDefinition(
  id: CoinCosmeticId | string | null | undefined
): CoinCosmeticDefinition | null {
  if (!id) return null;
  return COIN_COSMETIC_CATALOG.find((item) => item.id === id) ?? null;
}

export interface PawnDefaultAppearanceMeta {
  name: string;
  description: string;
  swatchHex: string;
}

export const PAWN_DEFAULT_COLOR_METADATA: Record<
  PawnId,
  PawnDefaultAppearanceMeta
> = {
  owl: {
    name: 'Marrom (Padrão)',
    description: 'Plumagem marrom clássica da Coruja Erudita.',
    swatchHex: '#8C6239',
  },
  fox: {
    name: 'Laranja (Padrão)',
    description: 'Pelagem laranja clássica da Raposa Cartógrafa.',
    swatchHex: '#D96B27',
  },
  cat: {
    name: 'Cinza (Padrão)',
    description: 'Pelagem cinza clássica do Gato Arquivista.',
    swatchHex: '#7D8794',
  },
  frog: {
    name: 'Verde (Padrão)',
    description: 'Pele verde clássica do Sapo Cronista.',
    swatchHex: '#5E994B',
  },
  wolf: {
    name: 'Dourado Premium (Padrão)',
    description: 'Identidade dourada original do Lobo Encadernador.',
    swatchHex: '#D9910F',
  },
  turtle: {
    name: 'Dourado Premium (Padrão)',
    description: 'Identidade dourada original da Tartaruga Astrônoma.',
    swatchHex: '#D9910F',
  },
};

export function getPawnColorCatalog(
  pawnId?: PawnId
): readonly CoinCosmeticDefinition[] {
  return COIN_COSMETIC_CATALOG.filter(
    (item) =>
      item.kind === 'pawn_color' && (!pawnId || item.pawnId === pawnId)
  );
}

export function getEquippedPawnColorVariants(
  wallet: Pick<CoinWalletState, 'equippedPawnColors'> | null | undefined,
  pawnId: PawnId,
  planTier?: UserPlanTier
): PawnColorCosmeticId[] {
  if (planTier && !canUsePawnColorCustomization(planTier)) {
    return [];
  }
  const list = wallet?.equippedPawnColors?.[pawnId];
  if (!Array.isArray(list) || list.length === 0) return [];
  return list;
}

function sanitizeEquippedPawnColors(
  raw: unknown,
  ownedSet: Set<string>
): EquippedPawnColorsMap {
  if (!raw || typeof raw !== 'object') return {};
  const record = raw as Record<string, unknown>;
  const cleaned: EquippedPawnColorsMap = {};

  for (const pawnId of VALID_PAWN_IDS) {
    const val = record[pawnId];
    if (!Array.isArray(val)) continue;
    const bySlot = new Map<string, PawnColorCosmeticId>();
    for (const entry of val) {
      if (typeof entry !== 'string' || !ownedSet.has(entry)) continue;
      const def = getCosmeticDefinition(entry);
      if (!def || def.kind !== 'pawn_color' || def.pawnId !== pawnId) continue;
      bySlot.set(def.colorSlot ?? 'primary_color', def.id as PawnColorCosmeticId);
    }
    const list = Array.from(bySlot.values());
    if (list.length > 0) {
      cleaned[pawnId] = list;
    }
  }

  return cleaned;
}

function applyPawnColorEquip(
  currentMap: EquippedPawnColorsMap,
  def: CoinCosmeticDefinition,
  toggleIfAlreadyEquipped: boolean
): EquippedPawnColorsMap {
  if (def.kind !== 'pawn_color' || !def.pawnId) return currentMap;
  const pawnId = def.pawnId;
  const id = def.id as PawnColorCosmeticId;
  const slot = def.colorSlot ?? 'primary_color';
  const existing = currentMap[pawnId] ?? [];
  const alreadyEquipped = existing.includes(id);

  let nextList: PawnColorCosmeticId[];
  if (alreadyEquipped && toggleIfAlreadyEquipped) {
    nextList = existing.filter((item) => item !== id);
  } else {
    // Replace any existing item occupying the same colorSlot for this pawn, keep independent slots (e.g. rose gold + gray fur)
    const withoutSameSlot = existing.filter((existingId) => {
      const existingDef = getCosmeticDefinition(existingId);
      return (existingDef?.colorSlot ?? 'primary_color') !== slot;
    });
    nextList = [...withoutSameSlot, id];
  }

  const nextMap: EquippedPawnColorsMap = { ...currentMap };
  if (nextList.length === 0) {
    delete nextMap[pawnId];
  } else {
    nextMap[pawnId] = nextList;
  }
  return nextMap;
}

/**
 * Computes scaled coins for a valid reading session.
 * Returns 0 for Demo Mode, incomplete/abandoned sessions, or sessions < 10 effective min.
 */
export function computeCoinsForReadingSession(mission: ActiveMission): number {
  if (!mission || mission.status !== 'completed') return 0;
  if (mission.isDemoMode) return 0;
  if (mission.endedEarlyWithoutReward) {
    const effectiveMs = resolveSessionEffectiveMs(mission);
    if (effectiveMs < DAILY_STREAK_GOAL_MS) return 0;
  }

  const effectiveMs = resolveSessionEffectiveMs(mission);
  if (effectiveMs < DAILY_STREAK_GOAL_MS) return 0;

  const effectiveMinutes = Math.floor(effectiveMs / 60_000);
  for (const tier of COIN_REWARDS_CONFIG.sessionTiers) {
    if (effectiveMinutes >= tier.minMinutes) {
      return tier.coins;
    }
  }
  return 0;
}

export function createDefaultCoinWallet(playerId: string): CoinWalletState {
  return {
    version: 1,
    playerId,
    balance: 0,
    totalEarned: 0,
    totalSpent: 0,
    freezeStock: 0,
    frozenDateKeys: [],
    rescuedDateKeys: [],
    lastStreakRescueDateKey: null,
    activeNextSessionBoost: false,
    lastBoostDateKey: null,
    ownedCosmeticIds: [],
    equippedAccessoryId: null,
    equippedFrameId: null,
    equippedPawnColors: {},
    openedChallengeChestIds: [],
    skippedChallengeChestIds: [],
    activeChallengeChestId: null,
    activeChallengeChestAcceptedAtMs: null,
    usedChallengeChestMissionIds: [],
    processedOperationIds: [],
    ledger: [],
    updatedAt: new Date().toISOString(),
  };
}

export function getMascotAccessoryCatalog(): readonly CoinCosmeticDefinition[] {
  return COIN_COSMETIC_CATALOG.filter((item) => item.kind === 'accessory');
}

export function getClassicMascotAccessoryCatalog(): readonly CoinCosmeticDefinition[] {
  return COIN_COSMETIC_CATALOG.filter(
    (item) => item.kind === 'accessory' && item.collection !== 'mundo_bruxo'
  );
}

export function getMundoBruxoAccessoryCatalog(): readonly CoinCosmeticDefinition[] {
  return COIN_COSMETIC_CATALOG.filter(
    (item) => item.kind === 'accessory' && item.collection === 'mundo_bruxo'
  );
}

export function isPremiumExclusiveCosmetic(
  itemOrId: CoinCosmeticDefinition | CoinCosmeticId | string | null | undefined
): boolean {
  const def =
    typeof itemOrId === 'string'
      ? getCosmeticDefinition(itemOrId)
      : itemOrId ?? null;
  if (!def) return false;
  return Boolean(def.requiresPremium) || def.kind === 'pawn_color';
}

export function canUseCosmeticForPlan(
  itemOrId: CoinCosmeticDefinition | CoinCosmeticId | string | null | undefined,
  planTier: UserPlanTier
): boolean {
  const def =
    typeof itemOrId === 'string'
      ? getCosmeticDefinition(itemOrId)
      : itemOrId ?? null;
  if (!def) return false;
  if (def.kind === 'pawn_color') {
    return canUsePawnColorCustomization(planTier);
  }
  if (def.requiresPremium) {
    return canUsePremiumAccessories(planTier);
  }
  return true;
}

export function getEquippedAccessoryForPlan(
  wallet: Pick<CoinWalletState, 'equippedAccessoryId'> | null | undefined,
  planTier: UserPlanTier
): CoinCosmeticId | null {
  const equippedId = wallet?.equippedAccessoryId ?? null;
  if (!equippedId) return null;
  if (!canUseCosmeticForPlan(equippedId, planTier)) return null;
  return equippedId;
}

export function sanitizeCoinWallet(
  raw: unknown,
  playerId: string
): CoinWalletState {
  const fallback = createDefaultCoinWallet(playerId);
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<CoinWalletState>;

  const balance =
    typeof obj.balance === 'number' && Number.isFinite(obj.balance)
      ? Math.max(0, Math.floor(obj.balance))
      : 0;
  const totalEarned =
    typeof obj.totalEarned === 'number' && Number.isFinite(obj.totalEarned)
      ? Math.max(balance, Math.floor(obj.totalEarned))
      : balance;
  const totalSpent =
    typeof obj.totalSpent === 'number' && Number.isFinite(obj.totalSpent)
      ? Math.max(0, Math.floor(obj.totalSpent))
      : 0;
  const freezeStock =
    typeof obj.freezeStock === 'number' && Number.isFinite(obj.freezeStock)
      ? Math.min(
          COIN_SHOP_CONFIG.streakFreezeMaxStock,
          Math.max(0, Math.floor(obj.freezeStock))
        )
      : 0;

  const frozenDateKeys = Array.isArray(obj.frozenDateKeys)
    ? Array.from(
        new Set(obj.frozenDateKeys.filter((k): k is string => isValidDateKey(k)))
      ).sort()
    : [];

  const rescuedDateKeys = Array.isArray(obj.rescuedDateKeys)
    ? Array.from(
        new Set(
          obj.rescuedDateKeys.filter((k): k is string => isValidDateKey(k))
        )
      ).sort()
    : [];

  const lastStreakRescueDateKey = isValidDateKey(obj.lastStreakRescueDateKey)
    ? obj.lastStreakRescueDateKey
    : null;

  const lastBoostDateKey = isValidDateKey(obj.lastBoostDateKey)
    ? obj.lastBoostDateKey
    : null;

  const ownedCosmeticIds = Array.isArray(obj.ownedCosmeticIds)
    ? (Array.from(
        new Set(
          obj.ownedCosmeticIds.filter(
            (id): id is CoinCosmeticId =>
              typeof id === 'string' && VALID_COSMETIC_IDS.has(id)
          )
        )
      ) as CoinCosmeticId[])
    : [];

  const ownedSet = new Set<string>(ownedCosmeticIds);
  const equippedAccessoryId =
    typeof obj.equippedAccessoryId === 'string' &&
    ownedSet.has(obj.equippedAccessoryId) &&
    getCosmeticDefinition(obj.equippedAccessoryId)?.kind === 'accessory'
      ? (obj.equippedAccessoryId as CoinCosmeticId)
      : null;

  const equippedFrameId =
    typeof obj.equippedFrameId === 'string' &&
    ownedSet.has(obj.equippedFrameId) &&
    getCosmeticDefinition(obj.equippedFrameId)?.kind === 'frame'
      ? (obj.equippedFrameId as CoinCosmeticId)
      : null;

  const equippedPawnColors = sanitizeEquippedPawnColors(
    obj.equippedPawnColors,
    ownedSet
  );

  const processedOperationIds = Array.isArray(obj.processedOperationIds)
    ? Array.from(
        new Set(
          obj.processedOperationIds.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
        )
      ).slice(-MAX_WALLET_OPS)
    : [];

  const ledger: CoinLedgerEntry[] = Array.isArray(obj.ledger)
    ? obj.ledger
        .filter(
          (entry): entry is CoinLedgerEntry =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            typeof entry.id === 'string' &&
            typeof entry.operationId === 'string' &&
            typeof entry.title === 'string' &&
            typeof entry.amount === 'number'
        )
        .slice(0, MAX_WALLET_LEDGER)
    : [];

  const validChestIds = new Set<string>(BOARD_CHALLENGE_CHESTS.map((c) => c.id));
  const openedChallengeChestIds = Array.isArray(obj.openedChallengeChestIds)
    ? Array.from(
        new Set(
          obj.openedChallengeChestIds.filter(
            (id): id is string =>
              typeof id === 'string' && validChestIds.has(id)
          )
        )
      )
    : [];
  const openedChestSet = new Set(openedChallengeChestIds);
  const skippedChallengeChestIds = Array.isArray(obj.skippedChallengeChestIds)
    ? Array.from(
        new Set(
          obj.skippedChallengeChestIds.filter(
            (id): id is string =>
              typeof id === 'string' &&
              validChestIds.has(id) &&
              !openedChestSet.has(id)
          )
        )
      )
    : [];
  const activeChallengeChestId =
    typeof obj.activeChallengeChestId === 'string' &&
    validChestIds.has(obj.activeChallengeChestId) &&
    !openedChestSet.has(obj.activeChallengeChestId)
      ? obj.activeChallengeChestId
      : null;
  const activeChallengeChestAcceptedAtMs =
    activeChallengeChestId &&
    typeof obj.activeChallengeChestAcceptedAtMs === 'number' &&
    Number.isFinite(obj.activeChallengeChestAcceptedAtMs) &&
    obj.activeChallengeChestAcceptedAtMs > 0
      ? Math.floor(obj.activeChallengeChestAcceptedAtMs)
      : null;
  const usedChallengeChestMissionIds = Array.isArray(
    obj.usedChallengeChestMissionIds
  )
    ? Array.from(
        new Set(
          obj.usedChallengeChestMissionIds.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
        )
      ).slice(-MAX_WALLET_OPS)
    : [];

  return {
    version: 1,
    playerId,
    balance,
    totalEarned,
    totalSpent,
    freezeStock,
    frozenDateKeys,
    rescuedDateKeys,
    lastStreakRescueDateKey,
    activeNextSessionBoost: Boolean(obj.activeNextSessionBoost),
    lastBoostDateKey,
    ownedCosmeticIds,
    equippedAccessoryId,
    equippedFrameId,
    equippedPawnColors,
    openedChallengeChestIds,
    skippedChallengeChestIds,
    activeChallengeChestId,
    activeChallengeChestAcceptedAtMs,
    usedChallengeChestMissionIds,
    processedOperationIds,
    ledger,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt
        ? obj.updatedAt
        : fallback.updatedAt,
  };
}

/**
 * Returns all calendar dates currently shielded by Streak Freeze or 24h Rescue.
 */
export function getProtectedStreakDateKeys(wallet: CoinWalletState): string[] {
  if (
    wallet.frozenDateKeys.length === 0 &&
    wallet.rescuedDateKeys.length === 0
  ) {
    return [];
  }
  return Array.from(
    new Set([...wallet.frozenDateKeys, ...wallet.rescuedDateKeys])
  ).sort();
}

/**
 * Credits coins strictly once per operationId (idempotent across reload, merge, or sync).
 */
export function creditCoinsIdempotent(
  wallet: CoinWalletState,
  params: {
    operationId: string;
    source: CoinSourceKey;
    amount: number;
    title: string;
    nowIso?: string;
  }
): { nextWallet: CoinWalletState; credited: boolean; amountAwarded: number } {
  const normalizedAmount = Math.max(0, Math.floor(params.amount));
  if (
    !params.operationId ||
    normalizedAmount <= 0 ||
    wallet.processedOperationIds.includes(params.operationId)
  ) {
    return { nextWallet: wallet, credited: false, amountAwarded: 0 };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const entry: CoinLedgerEntry = {
    id: makeLedgerId('coin_in'),
    operationId: params.operationId,
    kind: 'earn',
    source: params.source,
    amount: normalizedAmount,
    title: params.title,
    createdAt: nowIso,
  };

  return {
    credited: true,
    amountAwarded: normalizedAmount,
    nextWallet: {
      ...wallet,
      balance: wallet.balance + normalizedAmount,
      totalEarned: wallet.totalEarned + normalizedAmount,
      processedOperationIds: [
        ...wallet.processedOperationIds,
        params.operationId,
      ].slice(-MAX_WALLET_OPS),
      ledger: [entry, ...wallet.ledger].slice(0, MAX_WALLET_LEDGER),
      updatedAt: nowIso,
    },
  };
}

/**
 * Canonical idempotent operationId for each friend referral milestone (1..3).
 */
export function getFriendReferralOperationId(
  milestone: FriendReferralMilestone
): string {
  return `coin_earn:referral_friend_${milestone}`;
}

/**
 * Pure & strictly idempotent credit for an active friend referral milestone:
 * - Milestone 1 -> +150 moedas (coin_earn:referral_friend_1)
 * - Milestone 2 -> +150 moedas (coin_earn:referral_friend_2)
 * - Milestone 3 -> +200 moedas (coin_earn:referral_friend_3)
 * Total cap: 3 friends / 500 coins. Zero competitive advantage (cosmetics/utility only).
 */
export function creditFriendReferralMilestone(
  wallet: CoinWalletState,
  milestone: FriendReferralMilestone,
  options?: {
    nowIso?: string;
    friendNickname?: string;
  }
): {
  nextWallet: CoinWalletState;
  credited: boolean;
  amountAwarded: number;
  operationId: string;
} {
  if (milestone !== 1 && milestone !== 2 && milestone !== 3) {
    return {
      nextWallet: wallet,
      credited: false,
      amountAwarded: 0,
      operationId: '',
    };
  }

  const operationId = getFriendReferralOperationId(milestone);
  const amount = FRIEND_REFERRAL_MILESTONE_COINS[milestone];
  const safeNickname =
    typeof options?.friendNickname === 'string'
      ? options.friendNickname.replace(/\s+/g, ' ').trim().slice(0, 40)
      : '';
  const title = safeNickname
    ? `Indicação de amigo leitor (${milestone}/3 · ${safeNickname})`
    : `Indicação de amigo leitor (${milestone}/3)`;

  const res = creditCoinsIdempotent(wallet, {
    operationId,
    source: 'friend_referral',
    amount,
    title,
    nowIso: options?.nowIso,
  });

  return {
    nextWallet: res.nextWallet,
    credited: res.credited,
    amountAwarded: res.amountAwarded,
    operationId,
  };
}

/**
 * Lists which friend referral milestones (1..3) have already been credited in this wallet.
 */
export function getClaimedFriendReferralMilestones(
  wallet: CoinWalletState
): FriendReferralMilestone[] {
  const claimed: FriendReferralMilestone[] = [];
  for (const milestone of [1, 2, 3] as const) {
    if (
      wallet.processedOperationIds.includes(
        getFriendReferralOperationId(milestone)
      )
    ) {
      claimed.push(milestone);
    }
  }
  return claimed;
}

export function getClaimedFriendReferralCount(wallet: CoinWalletState): number {
  return getClaimedFriendReferralMilestones(wallet).length;
}

export function getClaimedFriendReferralCoins(wallet: CoinWalletState): number {
  return getClaimedFriendReferralMilestones(wallet).reduce(
    (sum, milestone) => sum + FRIEND_REFERRAL_MILESTONE_COINS[milestone],
    0
  );
}

/**
 * Idempotently credits all earned friend referral milestones up to min(3, qualifiedFriendsCount).
 */
export function reconcileFriendReferralMilestones(
  wallet: CoinWalletState,
  qualifiedFriendsCount: number,
  options?: {
    nowIso?: string;
    friendNicknames?: readonly string[];
  }
): {
  nextWallet: CoinWalletState;
  totalCoinsAwarded: number;
  newlyCreditedMilestones: FriendReferralMilestone[];
  claimedCount: number;
} {
  const safeTarget = Number.isFinite(qualifiedFriendsCount)
    ? Math.max(
        0,
        Math.min(FRIEND_REFERRAL_MAX_FRIENDS, Math.floor(qualifiedFriendsCount))
      )
    : 0;

  let current = wallet;
  let totalCoinsAwarded = 0;
  const newlyCreditedMilestones: FriendReferralMilestone[] = [];

  for (let idx = 1; idx <= safeTarget; idx += 1) {
    const milestone = idx as FriendReferralMilestone;
    const res = creditFriendReferralMilestone(current, milestone, {
      nowIso: options?.nowIso,
      friendNickname: options?.friendNicknames?.[idx - 1],
    });
    current = res.nextWallet;
    if (res.credited) {
      totalCoinsAwarded += res.amountAwarded;
      newlyCreditedMilestones.push(milestone);
    }
  }

  return {
    nextWallet: current,
    totalCoinsAwarded,
    newlyCreditedMilestones,
    claimedCount: getClaimedFriendReferralCount(current),
  };
}

/**
 * Returns the qualifying minutes (>= 10, clamped to 1440) of the best valid non-demo
 * completed reading session in missionHistory, or null if the reader has not yet
 * completed a valid >= 10 minute session outside Demo Mode.
 */
export function findQualifyingReferralSessionMinutes(
  missionHistory: readonly ActiveMission[]
): number | null {
  let bestMs = 0;
  for (const mission of missionHistory) {
    if (!mission || mission.status !== 'completed' || mission.isDemoMode) {
      continue;
    }
    const effectiveMs = resolveSessionEffectiveMs(mission);
    if (effectiveMs >= DAILY_STREAK_GOAL_MS && effectiveMs > bestMs) {
      bestMs = effectiveMs;
    }
  }
  if (bestMs < DAILY_STREAK_GOAL_MS) {
    return null;
  }
  return Math.max(10, Math.min(1440, Math.floor(bestMs / 60_000)));
}

/**
 * Automatically consumes 1 stored Streak Freeze when yesterday had no valid reading
 * but the day before yesterday belonged to an active reading chain, preserving
 * the streak across the 1-day gap. Strictly idempotent per dateKey.
 */
export function applyAutoStreakFreezeIfNeeded(params: {
  wallet: CoinWalletState;
  completedDateKeys: string[];
  bridgedDateKeys?: string[];
  todayKey: string;
  nowIso?: string;
}): { nextWallet: CoinWalletState; appliedDateKey: string | null } {
  const { wallet, completedDateKeys, bridgedDateKeys, todayKey } = params;
  if (wallet.freezeStock <= 0 || !isValidDateKey(todayKey)) {
    return { nextWallet: wallet, appliedDateKey: null };
  }

  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const dayBeforeYesterdayKey = addDaysToDateKey(todayKey, -2);
  const completedSet = new Set(completedDateKeys);
  const protectedSet = new Set([
    ...getProtectedStreakDateKeys(wallet),
    ...(bridgedDateKeys ?? []),
  ]);

  // If yesterday already had a real reading day or is already protected/bridged, no freeze needed
  if (completedSet.has(yesterdayKey) || protectedSet.has(yesterdayKey)) {
    return { nextWallet: wallet, appliedDateKey: null };
  }

  // Only consume a freeze if there was an active streak right before yesterday
  const hadStreakBeforeYesterday =
    completedSet.has(dayBeforeYesterdayKey) ||
    protectedSet.has(dayBeforeYesterdayKey);
  if (!hadStreakBeforeYesterday) {
    return { nextWallet: wallet, appliedDateKey: null };
  }

  const freezeOpId = `coin_consume:auto_freeze:${yesterdayKey}`;
  if (wallet.processedOperationIds.includes(freezeOpId)) {
    return { nextWallet: wallet, appliedDateKey: null };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const entry: CoinLedgerEntry = {
    id: makeLedgerId('coin_frz'),
    operationId: freezeOpId,
    kind: 'consume',
    source: 'streak_freeze',
    amount: 0,
    title: `Congelamento protegeu sua ofensiva em ${yesterdayKey}`,
    createdAt: nowIso,
  };

  return {
    appliedDateKey: yesterdayKey,
    nextWallet: {
      ...wallet,
      freezeStock: Math.max(0, wallet.freezeStock - 1),
      frozenDateKeys: Array.from(
        new Set([...wallet.frozenDateKeys, yesterdayKey])
      ).sort(),
      processedOperationIds: [...wallet.processedOperationIds, freezeOpId].slice(
        -MAX_WALLET_OPS
      ),
      ledger: [entry, ...wallet.ledger].slice(0, MAX_WALLET_LEDGER),
      updatedAt: nowIso,
    },
  };
}

/**
 * Evaluates whether the player can use the 24h Lightning Streak Rescue (60 coins, 1x per 30-day cycle).
 * Eligible strictly when yesterday was the single missed day breaking an active reading streak
 * (within the 24h recovery window), not already protected, and outside the 30-day cooldown.
 */
export function evaluateStreakRescueEligibility(params: {
  wallet: CoinWalletState;
  missionHistory: ActiveMission[];
  archivedSessions?: ArchivedReadingSession[];
  timeZone: string;
  nowMs?: number;
}): StreakRescueEligibility {
  const { wallet, missionHistory, archivedSessions, timeZone, nowMs } = params;
  const protectedDateKeys = getProtectedStreakDateKeys(wallet);
  const currentSummary = computeReadingStreak({
    missionHistory,
    archivedSessions,
    protectedDateKeys,
    timeZone,
    nowMs,
  });

  const todayKey = currentSummary.todayKey;
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const completedSet = new Set(currentSummary.completedDateKeys);
  const effectiveProtectedSet = new Set([
    ...protectedDateKeys,
    ...(currentSummary.midnightBridgedDateKeys ?? []),
  ]);

  // Check 30-day cycle cooldown first when a previous rescue exists
  let cooldownDaysRemaining = 0;
  if (wallet.lastStreakRescueDateKey) {
    const daysSinceLast = diffDateKeysInDays(
      todayKey,
      wallet.lastStreakRescueDateKey
    );
    if (daysSinceLast < COIN_SHOP_CONFIG.streakRescueCycleDays) {
      cooldownDaysRemaining = Math.max(
        1,
        COIN_SHOP_CONFIG.streakRescueCycleDays - Math.max(0, daysSinceLast)
      );
    }
  }

  // If yesterday is already completed, protected, or bridged by a midnight crossover,
  // there is no broken streak in the last 24h.
  if (completedSet.has(yesterdayKey) || effectiveProtectedSet.has(yesterdayKey)) {
    return {
      eligible: false,
      reason: 'already_active',
      targetDateKey: null,
      restoredStreakPreview: currentSummary.currentStreak,
      cooldownDaysRemaining,
    };
  }

  // Simulate protecting yesterdayKey to see if it bridges an actual prior streak from <= 24h ago
  const simulatedSummary = computeReadingStreak({
    missionHistory,
    archivedSessions,
    protectedDateKeys: [...protectedDateKeys, yesterdayKey],
    timeZone,
    nowMs,
  });

  const streakBeforeYesterday =
    simulatedSummary.currentStreak - (currentSummary.todayGoalMet ? 1 : 0);
  if (streakBeforeYesterday <= 0) {
    return {
      eligible: false,
      reason: 'no_recent_break_24h',
      targetDateKey: null,
      restoredStreakPreview: currentSummary.currentStreak,
      cooldownDaysRemaining,
    };
  }

  if (cooldownDaysRemaining > 0) {
    return {
      eligible: false,
      reason: 'cooldown_30d',
      targetDateKey: yesterdayKey,
      restoredStreakPreview: simulatedSummary.currentStreak,
      cooldownDaysRemaining,
    };
  }

  if (wallet.balance < COIN_SHOP_CONFIG.streakRescue24hCost) {
    return {
      eligible: false,
      reason: 'insufficient_coins',
      targetDateKey: yesterdayKey,
      restoredStreakPreview: simulatedSummary.currentStreak,
      cooldownDaysRemaining: 0,
    };
  }

  return {
    eligible: true,
    reason: 'eligible',
    targetDateKey: yesterdayKey,
    restoredStreakPreview: simulatedSummary.currentStreak,
    cooldownDaysRemaining: 0,
  };
}

/**
 * Reconciles all earned coins and automatic Streak Freeze protection from current
 * GameSaveData + reading archive. Strictly idempotent — safe to invoke on mount,
 * after gameplay transitions, and after cloud sync/merge.
 */
export function reconcileCoinWalletWithSave(params: {
  wallet: CoinWalletState;
  saveData: GameSaveData;
  archivedSessions?: ArchivedReadingSession[];
  timeZone: string;
  nowMs?: number;
}): {
  nextWallet: CoinWalletState;
  coinsEarnedDelta: number;
  newlyEarnedEntries: CoinLedgerEntry[];
  autoFreezeAppliedDateKey: string | null;
  openedChallengeChestIdsDelta: string[];
} {
  const { saveData, archivedSessions, timeZone } = params;
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let working = sanitizeCoinWallet(params.wallet, saveData.profile.id);
  const newlyEarnedEntries: CoinLedgerEntry[] = [];
  let coinsEarnedDelta = 0;

  const credit = (
    operationId: string,
    source: CoinSourceKey,
    amount: number,
    title: string
  ) => {
    const res = creditCoinsIdempotent(working, {
      operationId,
      source,
      amount,
      title,
      nowIso,
    });
    if (res.credited) {
      working = res.nextWallet;
      coinsEarnedDelta += res.amountAwarded;
      if (working.ledger[0]) {
        newlyEarnedEntries.push(working.ledger[0]);
      }
    }
  };

  // 1. Valid completed reading sessions (>= 10 min, never Demo Mode)
  for (const mission of saveData.missionHistory) {
    const sessionCoins = computeCoinsForReadingSession(mission);
    if (sessionCoins > 0) {
      credit(
        `coin_earn:session:${mission.id}`,
        'session',
        sessionCoins,
        `Sessão de leitura concluída: ${mission.title}`
      );
    }
  }

  // 2. Completed books (once per book; historical archive books never earn coins)
  for (const book of saveData.books) {
    if (
      !book.historicalArchive &&
      (book.status === 'completed' || book.completionRewardClaimed)
    ) {
      credit(
        `coin_earn:book:${book.id}`,
        'book_complete',
        COIN_REWARDS_CONFIG.bookCompletionCoins,
        `Livro concluído: ${book.title}`
      );
    }
  }

  // 3. Bingo lines & full card (active card + processedOperationIds + legacy rewardLedger)
  for (const lineId of saveData.bingo.completedLineIds) {
    credit(
      `coin_earn:bingo_line:${saveData.bingo.id}:${lineId}`,
      'bingo_line',
      COIN_REWARDS_CONFIG.bingoLineCoins,
      `Linha fechada no Bingo #${saveData.bingo.roundNumber}`
    );
  }
  if (saveData.bingo.fullCardRewardClaimed) {
    credit(
      `coin_earn:bingo_full:${saveData.bingo.id}`,
      'bingo_full',
      COIN_REWARDS_CONFIG.bingoFullCardCoins,
      `Cartela cheia do Bingo #${saveData.bingo.roundNumber}`
    );
  }
  for (const opId of saveData.processedOperationIds) {
    if (opId.startsWith('bingo_line:')) {
      const suffix = opId.slice('bingo_line:'.length);
      if (suffix) {
        credit(
          `coin_earn:bingo_line:${suffix}`,
          'bingo_line',
          COIN_REWARDS_CONFIG.bingoLineCoins,
          'Linha fechada no Bingo'
        );
      }
    } else if (opId.startsWith('bingo_full:')) {
      const suffix = opId.slice('bingo_full:'.length);
      if (suffix) {
        credit(
          `coin_earn:bingo_full:${suffix}`,
          'bingo_full',
          COIN_REWARDS_CONFIG.bingoFullCardCoins,
          'Cartela cheia no Bingo'
        );
      }
    }
  }
  for (const entry of saveData.rewardLedger) {
    if (entry.source === 'bingo_line' && entry.operationId) {
      // Operation IDs look like `bingo_line:{bingoId}:{lineId}` -> map deterministically
      const suffix = entry.operationId.startsWith('bingo_line:')
        ? entry.operationId.slice('bingo_line:'.length)
        : `${entry.sourceId}:${entry.operationId}`;
      credit(
        `coin_earn:bingo_line:${suffix}`,
        'bingo_line',
        COIN_REWARDS_CONFIG.bingoLineCoins,
        entry.title || 'Linha fechada no Bingo'
      );
    } else if (entry.source === 'bingo_full' && entry.operationId) {
      const suffix = entry.operationId.startsWith('bingo_full:')
        ? entry.operationId.slice('bingo_full:'.length)
        : entry.sourceId;
      credit(
        `coin_earn:bingo_full:${suffix}`,
        'bingo_full',
        COIN_REWARDS_CONFIG.bingoFullCardCoins,
        entry.title || 'Cartela cheia no Bingo'
      );
    } else if (entry.source === 'club_challenge' && entry.operationId) {
      // 4. Club Collective Challenge completed (only members with valid contribution > 0 min/pages receive rewardLedger entry)
      credit(
        `coin_earn:club_challenge:${entry.operationId}`,
        'club_challenge',
        COIN_REWARDS_CONFIG.clubChallengeCoins,
        `Desafio Coletivo do Clube: ${entry.title}`
      );
    }
  }

  // 4b. Unlocked Trophies & Relics (idempotent +20 coins each, 0 direct board steps)
  for (const unlocked of saveData.unlockedTrophies) {
    if (!unlocked?.trophyId) continue;
    const trophyDef = TROPHY_CATALOG.find((t) => t.id === unlocked.trophyId);
    credit(
      `coin_earn:trophy:${unlocked.trophyId}`,
      'trophy_unlock',
      COIN_REWARDS_CONFIG.trophyUnlockCoins,
      `Troféu desbloqueado: ${trophyDef?.title ?? unlocked.trophyId}`
    );
  }

  // 5. Auto-consume stored Streak Freeze if yesterday broke an active chain
  const preFreezeSummary = computeReadingStreak({
    missionHistory: saveData.missionHistory,
    archivedSessions,
    protectedDateKeys: getProtectedStreakDateKeys(working),
    timeZone,
    nowMs,
  });

  const autoFreezeRes = applyAutoStreakFreezeIfNeeded({
    wallet: working,
    completedDateKeys: preFreezeSummary.completedDateKeys,
    bridgedDateKeys: preFreezeSummary.midnightBridgedDateKeys,
    todayKey: preFreezeSummary.todayKey,
    nowIso,
  });
  working = autoFreezeRes.nextWallet;

  // 6. Streak milestones (3, 7, 14, 30 days) — credited once per milestone
  const effectiveSummary = autoFreezeRes.appliedDateKey
    ? computeReadingStreak({
        missionHistory: saveData.missionHistory,
        archivedSessions,
        protectedDateKeys: getProtectedStreakDateKeys(working),
        timeZone,
        nowMs,
      })
    : preFreezeSummary;

  const peakStreak = Math.max(
    effectiveSummary.currentStreak,
    effectiveSummary.longestStreak
  );
  for (const milestone of COIN_REWARDS_CONFIG.streakMilestones) {
    if (peakStreak >= milestone.days) {
      credit(
        `coin_earn:streak_milestone:${milestone.days}`,
        'streak_milestone',
        milestone.coins,
        `Marco de ofensiva: ${milestone.days} dias seguidos`
      );
    }
  }

  // 7. Auto-open currently accepted Challenge Chest when a fresh valid non-demo session satisfies its goal
  const openedChallengeChestIdsDelta: string[] = [];
  if (working.activeChallengeChestId) {
    const chestRes = claimChallengeChestReward(working, {
      chestId: working.activeChallengeChestId,
      board: saveData.board,
      missionHistory: saveData.missionHistory,
      nowMs,
    });
    if (chestRes.opened) {
      working = chestRes.nextWallet;
      coinsEarnedDelta += chestRes.coinsAwarded;
      openedChallengeChestIdsDelta.push(chestRes.chestId);
      if (working.ledger[0]) {
        newlyEarnedEntries.push(working.ledger[0]);
      }
    }
  }

  return {
    nextWallet: working,
    coinsEarnedDelta,
    newlyEarnedEntries,
    autoFreezeAppliedDateKey: autoFreezeRes.appliedDateKey,
    openedChallengeChestIdsDelta,
  };
}

/**
 * Explicitly credits a completed Club Collective Challenge for a member with valid contribution (> 0).
 * Uses the exact same operationId convention as `reconcileCoinWalletWithSave` so it can NEVER double-credit.
 */
export function creditClubCollectiveChallengeCoins(
  wallet: CoinWalletState,
  params: {
    cycleOperationId: string;
    challengeLabel: string;
    isChallengeCompleted: boolean;
    hasValidContribution: boolean;
    nowIso?: string;
  }
): { nextWallet: CoinWalletState; credited: boolean; amountAwarded: number } {
  if (!params.isChallengeCompleted || !params.hasValidContribution) {
    return { nextWallet: wallet, credited: false, amountAwarded: 0 };
  }
  return creditCoinsIdempotent(wallet, {
    operationId: `coin_earn:club_challenge:${params.cycleOperationId}`,
    source: 'club_challenge',
    amount: COIN_REWARDS_CONFIG.clubChallengeCoins,
    title: `Desafio Coletivo do Clube: ${params.challengeLabel}`,
    nowIso: params.nowIso,
  });
}

// =============================================================================
// Shop Purchase & Spend Actions (strictly validated & idempotent)
// =============================================================================

function applySpend(
  wallet: CoinWalletState,
  params: {
    operationId: string;
    source: CoinSourceKey;
    cost: number;
    title: string;
    nowIso?: string;
  }
): CoinShopActionResult {
  if (wallet.processedOperationIds.includes(params.operationId)) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'Esta operação já foi processada.',
      coinsSpent: 0,
    };
  }
  if (wallet.balance < params.cost) {
    return {
      nextWallet: wallet,
      ok: false,
      error: `Saldo insuficiente. Você precisa de ${params.cost} moedas.`,
      coinsSpent: 0,
    };
  }
  const nowIso = params.nowIso ?? new Date().toISOString();
  const entry: CoinLedgerEntry = {
    id: makeLedgerId('coin_out'),
    operationId: params.operationId,
    kind: 'spend',
    source: params.source,
    amount: params.cost,
    title: params.title,
    createdAt: nowIso,
  };
  return {
    ok: true,
    coinsSpent: params.cost,
    nextWallet: {
      ...wallet,
      balance: wallet.balance - params.cost,
      totalSpent: wallet.totalSpent + params.cost,
      processedOperationIds: [
        ...wallet.processedOperationIds,
        params.operationId,
      ].slice(-MAX_WALLET_OPS),
      ledger: [entry, ...wallet.ledger].slice(0, MAX_WALLET_LEDGER),
      updatedAt: nowIso,
    },
  };
}

/**
 * 1. Re-rolar a Roleta: 10 moedas por giro extra — SEM limite diário.
 */
export function purchaseRouletteReroll(
  wallet: CoinWalletState,
  params?: { operationId?: string; nowIso?: string }
): CoinShopActionResult {
  const opId =
    params?.operationId ??
    `coin_spend:roulette_reroll:${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;
  return applySpend(wallet, {
    operationId: opId,
    source: 'roulette_reroll',
    cost: COIN_SHOP_CONFIG.rouletteRerollCost,
    title: 'Re-rolagem extra da Roleta',
    nowIso: params?.nowIso,
  });
}

/**
 * 2. Congelamento de 1 dia de ofensiva: 40 moedas, estoque máximo de 2 guardados.
 */
export function purchaseStreakFreeze(
  wallet: CoinWalletState,
  params?: { operationId?: string; nowIso?: string }
): CoinShopActionResult {
  if (wallet.freezeStock >= COIN_SHOP_CONFIG.streakFreezeMaxStock) {
    return {
      nextWallet: wallet,
      ok: false,
      error: `Estoque máximo atingido (${COIN_SHOP_CONFIG.streakFreezeMaxStock}/${COIN_SHOP_CONFIG.streakFreezeMaxStock} congelamentos guardados).`,
      coinsSpent: 0,
    };
  }

  const opId =
    params?.operationId ??
    `coin_spend:streak_freeze:${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;

  const spent = applySpend(wallet, {
    operationId: opId,
    source: 'streak_freeze',
    cost: COIN_SHOP_CONFIG.streakFreezeCost,
    title: 'Congelamento de ofensiva (1 dia)',
    nowIso: params?.nowIso,
  });
  if (!spent.ok) return spent;

  return {
    ...spent,
    nextWallet: {
      ...spent.nextWallet,
      freezeStock: Math.min(
        COIN_SHOP_CONFIG.streakFreezeMaxStock,
        spent.nextWallet.freezeStock + 1
      ),
    },
  };
}

/**
 * 3. Impulso de +1 passo na próxima sessão válida (10+ min): 25 moedas, limite de 1 uso por dia.
 */
export function purchaseNextSessionBoost(
  wallet: CoinWalletState,
  params: { todayKey: string; nowIso?: string }
): CoinShopActionResult {
  if (wallet.activeNextSessionBoost) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'Você já tem um impulso de +1 passo pronto para sua próxima sessão válida.',
      coinsSpent: 0,
    };
  }
  if (wallet.lastBoostDateKey === params.todayKey) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'Limite diário atingido: você já ativou 1 impulso de +1 passo hoje.',
      coinsSpent: 0,
    };
  }

  const opId = `coin_spend:next_session_boost:${params.todayKey}`;
  const spent = applySpend(wallet, {
    operationId: opId,
    source: 'next_session_boost',
    cost: COIN_SHOP_CONFIG.nextSessionBoostCost,
    title: 'Impulso +1 passo na próxima sessão (10+ min)',
    nowIso: params.nowIso,
  });
  if (!spent.ok) return spent;

  return {
    ...spent,
    nextWallet: {
      ...spent.nextWallet,
      activeNextSessionBoost: true,
      lastBoostDateKey: params.todayKey,
    },
  };
}

/**
 * Consumes the armed +1 step boost idempotently when a valid (>=10 min, non-demo) session completes.
 */
export function consumeNextSessionBoostForMission(
  wallet: CoinWalletState,
  params: { missionId: string; isValidSession: boolean; nowIso?: string }
): { nextWallet: CoinWalletState; consumed: boolean; bonusSteps: number } {
  if (!wallet.activeNextSessionBoost || !params.isValidSession || !params.missionId) {
    return { nextWallet: wallet, consumed: false, bonusSteps: 0 };
  }
  const consumeOpId = `coin_consume:next_session_boost:${params.missionId}`;
  if (wallet.processedOperationIds.includes(consumeOpId)) {
    return { nextWallet: wallet, consumed: false, bonusSteps: 0 };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const entry: CoinLedgerEntry = {
    id: makeLedgerId('coin_bst'),
    operationId: consumeOpId,
    kind: 'consume',
    source: 'next_session_boost',
    amount: 0,
    title: 'Impulso aplicado: +1 passo extra na sessão',
    createdAt: nowIso,
  };

  return {
    consumed: true,
    bonusSteps: COIN_SHOP_CONFIG.nextSessionBoostSteps,
    nextWallet: {
      ...wallet,
      activeNextSessionBoost: false,
      processedOperationIds: [...wallet.processedOperationIds, consumeOpId].slice(
        -MAX_WALLET_OPS
      ),
      ledger: [entry, ...wallet.ledger].slice(0, MAX_WALLET_LEDGER),
      updatedAt: nowIso,
    },
  };
}

/**
 * 4. Resgate relâmpago de ofensiva (janela de 24h): 60 moedas, limite de 1 uso por ciclo de 30 dias.
 */
export function purchaseStreakRescue24h(
  wallet: CoinWalletState,
  params: {
    missionHistory: ActiveMission[];
    archivedSessions?: ArchivedReadingSession[];
    timeZone: string;
    nowMs?: number;
  }
): CoinShopActionResult & { rescuedDateKey: string | null } {
  const eligibility = evaluateStreakRescueEligibility({
    wallet,
    missionHistory: params.missionHistory,
    archivedSessions: params.archivedSessions,
    timeZone: params.timeZone,
    nowMs: params.nowMs,
  });

  if (!eligibility.eligible || !eligibility.targetDateKey) {
    const errorMap: Record<StreakRescueEligibility['reason'], string> = {
      eligible: '',
      already_active: 'Sua ofensiva já está ativa — não há quebra para resgatar.',
      no_recent_break_24h:
        'O resgate relâmpago só vale para ofensivas quebradas nas últimas 24 horas.',
      cooldown_30d: `Limite de 1 uso a cada ${COIN_SHOP_CONFIG.streakRescueCycleDays} dias. Disponível novamente em ${eligibility.cooldownDaysRemaining} dia(s).`,
      insufficient_coins: `Saldo insuficiente. Você precisa de ${COIN_SHOP_CONFIG.streakRescue24hCost} moedas.`,
    };
    return {
      nextWallet: wallet,
      ok: false,
      error: errorMap[eligibility.reason],
      coinsSpent: 0,
      rescuedDateKey: null,
    };
  }

  const todayKey = computeReadingStreak({
    missionHistory: params.missionHistory,
    archivedSessions: params.archivedSessions,
    protectedDateKeys: getProtectedStreakDateKeys(wallet),
    timeZone: params.timeZone,
    nowMs: params.nowMs,
  }).todayKey;

  const opId = `coin_spend:streak_rescue_24h:${eligibility.targetDateKey}`;
  const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();

  const spent = applySpend(wallet, {
    operationId: opId,
    source: 'streak_rescue_24h',
    cost: COIN_SHOP_CONFIG.streakRescue24hCost,
    title: `Resgate relâmpago de ofensiva (${eligibility.targetDateKey})`,
    nowIso,
  });
  if (!spent.ok) {
    return { ...spent, rescuedDateKey: null };
  }

  return {
    ...spent,
    rescuedDateKey: eligibility.targetDateKey,
    nextWallet: {
      ...spent.nextWallet,
      rescuedDateKeys: Array.from(
        new Set([...spent.nextWallet.rescuedDateKeys, eligibility.targetDateKey])
      ).sort(),
      lastStreakRescueDateKey: todayKey,
    },
  };
}

/**
 * 5. Acessórios de mascote e molduras visuais (CSS/SVG): 30 a 80 moedas, colecionáveis puramente visuais.
 */
export function purchaseCoinCosmetic(
  wallet: CoinWalletState,
  cosmeticId: CoinCosmeticId,
  params?: { nowIso?: string; planTier?: UserPlanTier }
): CoinShopActionResult {
  const item = getCosmeticDefinition(cosmeticId);
  if (!item) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'Item colecionável não encontrado.',
      coinsSpent: 0,
    };
  }
  if (
    item.kind === 'pawn_color' &&
    params?.planTier &&
    !canUsePawnColorCustomization(params.planTier)
  ) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'As variações de cor dos personagens são exclusivas do plano Premium.',
      coinsSpent: 0,
    };
  }
  if (
    item.requiresPremium &&
    !canUsePremiumAccessories(params?.planTier ?? 'free')
  ) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'A coleção Mundo Bruxo é exclusiva do plano Premium.',
      coinsSpent: 0,
    };
  }
  if (wallet.ownedCosmeticIds.includes(cosmeticId)) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'Você já possui este item na sua coleção.',
      coinsSpent: 0,
    };
  }

  const opId = `coin_spend:cosmetic:${cosmeticId}`;
  const kindLabel =
    item.kind === 'accessory'
      ? 'Acessório'
      : item.kind === 'frame'
      ? 'Moldura'
      : 'Cor de personagem';
  const spent = applySpend(wallet, {
    operationId: opId,
    source: 'cosmetic',
    cost: item.cost,
    title: `${kindLabel}: ${item.name}`,
    nowIso: params?.nowIso,
  });
  if (!spent.ok) return spent;

  const nextEquippedPawnColors =
    item.kind === 'pawn_color'
      ? applyPawnColorEquip(spent.nextWallet.equippedPawnColors, item, false)
      : spent.nextWallet.equippedPawnColors;

  const nextUpdatedAt = getMonotonicWalletIso(wallet.updatedAt, params?.nowIso);

  return {
    ...spent,
    nextWallet: {
      ...spent.nextWallet,
      ownedCosmeticIds: [...spent.nextWallet.ownedCosmeticIds, cosmeticId],
      equippedAccessoryId:
        item.kind === 'accessory'
          ? cosmeticId
          : spent.nextWallet.equippedAccessoryId,
      equippedFrameId:
        item.kind === 'frame' ? cosmeticId : spent.nextWallet.equippedFrameId,
      equippedPawnColors: nextEquippedPawnColors,
      updatedAt: nextUpdatedAt,
    },
  };
}

function getMonotonicWalletIso(prevIso?: string, explicitNowIso?: string): string {
  if (explicitNowIso) return explicitNowIso;
  const prevMs = Date.parse(prevIso || '');
  const nowMs = Date.now();
  return new Date(
    Number.isFinite(prevMs) && prevMs >= nowMs ? prevMs + 1 : nowMs
  ).toISOString();
}

export function toggleEquipCoinCosmetic(
  wallet: CoinWalletState,
  cosmeticId: CoinCosmeticId,
  params?: { planTier?: UserPlanTier; nowIso?: string }
): CoinWalletState {
  const item = getCosmeticDefinition(cosmeticId);
  if (!item || !wallet.ownedCosmeticIds.includes(cosmeticId)) {
    return wallet;
  }
  if (
    item.kind === 'pawn_color' &&
    params?.planTier &&
    !canUsePawnColorCustomization(params.planTier)
  ) {
    return wallet;
  }
  const isUnequippingCurrentAccessory =
    item.kind === 'accessory' && wallet.equippedAccessoryId === cosmeticId;
  if (
    item.requiresPremium &&
    !isUnequippingCurrentAccessory &&
    !canUsePremiumAccessories(params?.planTier ?? 'free')
  ) {
    return wallet;
  }
  const nowIso = getMonotonicWalletIso(wallet.updatedAt, params?.nowIso);
  if (item.kind === 'accessory') {
    return {
      ...wallet,
      equippedAccessoryId:
        wallet.equippedAccessoryId === cosmeticId ? null : cosmeticId,
      updatedAt: nowIso,
    };
  }
  if (item.kind === 'pawn_color') {
    return {
      ...wallet,
      equippedPawnColors: applyPawnColorEquip(
        wallet.equippedPawnColors,
        item,
        true
      ),
      updatedAt: nowIso,
    };
  }
  return {
    ...wallet,
    equippedFrameId: wallet.equippedFrameId === cosmeticId ? null : cosmeticId,
    updatedAt: nowIso,
  };
}

/**
 * Restores a mascot to its original default color appearance without removing
 * owned color variations from the player's collection.
 */
export function resetPawnDefaultColor(
  wallet: CoinWalletState,
  pawnId: PawnId,
  params?: { planTier?: UserPlanTier; nowIso?: string }
): CoinWalletState {
  if (params?.planTier && !canUsePawnColorCustomization(params.planTier)) {
    return wallet;
  }
  const existing = wallet.equippedPawnColors?.[pawnId];
  if (!existing || existing.length === 0) {
    return wallet;
  }
  const nextMap: EquippedPawnColorsMap = { ...wallet.equippedPawnColors };
  delete nextMap[pawnId];
  return {
    ...wallet,
    equippedPawnColors: nextMap,
    updatedAt: getMonotonicWalletIso(wallet.updatedAt, params?.nowIso),
  };
}

// =============================================================================
// Optional Map Challenge Chests ("Baús de Desafio") — non-tile, 100% optional
// =============================================================================

export function getChallengeChestOperationId(chestId: string): string {
  return `coin_earn:challenge_chest:${chestId}`;
}

/**
 * A Challenge Chest becomes reachable/clickable once the player has reached or
 * surpassed its anchor tile (`afterTile`), or completed at least 1 full expedition lap.
 */
export function hasReachedChallengeChest(
  board: Pick<GameSaveData['board'], 'currentTile' | 'lapsCompleted'>,
  chest: Pick<BoardChallengeChestDefinition, 'afterTile'>
): boolean {
  return board.lapsCompleted > 0 || board.currentTile >= chest.afterTile;
}

function getMissionCompletedTimestampMs(mission: ActiveMission): number | null {
  if (typeof mission.completedAt === 'string' && mission.completedAt) {
    const parsed = Date.parse(mission.completedAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (
    typeof mission.sessionIntegrity?.endedAtMs === 'number' &&
    Number.isFinite(mission.sessionIntegrity.endedAtMs)
  ) {
    return mission.sessionIntegrity.endedAtMs;
  }
  return null;
}

/**
 * Finds a completed, non-demo, unused reading session that meets or exceeds the
 * Challenge Chest's reading duration target (>= max(10 min, chest.minSessionMinutes)).
 * When `acceptedAtMs` is recorded for this active chest, only sessions completed
 * at or after acceptance qualify so old unrelated sessions cannot auto-open future chests.
 */
export function findQualifyingMissionForChallengeChest(params: {
  chest: BoardChallengeChestDefinition;
  wallet: CoinWalletState;
  missionHistory: ActiveMission[];
}): ActiveMission | null {
  const { chest, wallet, missionHistory } = params;
  const minEffectiveMs = Math.max(
    DAILY_STREAK_GOAL_MS,
    chest.minSessionMinutes * 60_000
  );
  const usedIds = new Set(wallet.usedChallengeChestMissionIds ?? []);
  const isActiveChest = wallet.activeChallengeChestId === chest.id;
  const acceptedAtMs = isActiveChest
    ? wallet.activeChallengeChestAcceptedAtMs ?? null
    : null;

  // Require explicit acceptance (with timestamp) so each chest genuinely incentivizes a fresh longer session
  if (!isActiveChest || acceptedAtMs === null) {
    return null;
  }

  for (const mission of missionHistory) {
    if (!mission || !mission.id) continue;
    if (mission.status !== 'completed') continue;
    if (mission.isDemoMode) continue;
    if (usedIds.has(mission.id)) continue;

    const effectiveMs = resolveSessionEffectiveMs(mission);
    if (effectiveMs < DAILY_STREAK_GOAL_MS || effectiveMs < minEffectiveMs) {
      continue;
    }

    const completedAtMs = getMissionCompletedTimestampMs(mission);
    if (completedAtMs === null || completedAtMs < acceptedAtMs - 1000) {
      continue;
    }

    return mission;
  }

  return null;
}

export function evaluateChallengeChestStatus(params: {
  chest: BoardChallengeChestDefinition;
  wallet: CoinWalletState;
  board: Pick<GameSaveData['board'], 'currentTile' | 'lapsCompleted'>;
  missionHistory: ActiveMission[];
}): ChallengeChestEvaluation {
  const { chest, wallet, board, missionHistory } = params;
  const reached = hasReachedChallengeChest(board, chest);
  const openedSet = new Set(wallet.openedChallengeChestIds ?? []);
  const opId = getChallengeChestOperationId(chest.id);
  const isOpened =
    openedSet.has(chest.id) || wallet.processedOperationIds.includes(opId);

  if (isOpened) {
    return {
      chestId: chest.id,
      reached: true,
      clickable: true,
      status: 'opened',
      qualifyingMissionId: null,
    };
  }

  if (!reached) {
    return {
      chestId: chest.id,
      reached: false,
      clickable: false,
      status: 'locked',
      qualifyingMissionId: null,
    };
  }

  const qualifying = findQualifyingMissionForChallengeChest({
    chest,
    wallet,
    missionHistory,
  });
  if (qualifying) {
    return {
      chestId: chest.id,
      reached: true,
      clickable: true,
      status: 'ready_to_open',
      qualifyingMissionId: qualifying.id,
    };
  }

  if (wallet.activeChallengeChestId === chest.id) {
    return {
      chestId: chest.id,
      reached: true,
      clickable: true,
      status: 'in_progress',
      qualifyingMissionId: null,
    };
  }

  const skippedSet = new Set(wallet.skippedChallengeChestIds ?? []);
  if (skippedSet.has(chest.id)) {
    return {
      chestId: chest.id,
      reached: true,
      clickable: true,
      status: 'skipped',
      qualifyingMissionId: null,
    };
  }

  return {
    chestId: chest.id,
    reached: true,
    clickable: true,
    status: 'available',
    qualifyingMissionId: null,
  };
}

/**
 * Accepts an optional Challenge Chest once the player has reached/passed its milestone.
 * Never blocks movement or other reading activities.
 */
export function acceptChallengeChest(
  wallet: CoinWalletState,
  params: {
    chestId: string;
    board: Pick<GameSaveData['board'], 'currentTile' | 'lapsCompleted'>;
    nowMs?: number;
  }
): { nextWallet: CoinWalletState; ok: boolean; error?: string } {
  const chest = getChallengeChestById(params.chestId);
  if (!chest) {
    return { nextWallet: wallet, ok: false, error: 'Baú de desafio não encontrado.' };
  }
  if (!hasReachedChallengeChest(params.board, chest)) {
    return {
      nextWallet: wallet,
      ok: false,
      error: `Alcance a Casa ${chest.afterTile} para liberar este baú.`,
    };
  }
  const opId = getChallengeChestOperationId(chest.id);
  if (
    (wallet.openedChallengeChestIds ?? []).includes(chest.id) ||
    wallet.processedOperationIds.includes(opId)
  ) {
    return {
      nextWallet: wallet,
      ok: false,
      error: 'Este baú já foi aberto anteriormente.',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nextSkipped = (wallet.skippedChallengeChestIds ?? []).filter(
    (id) => id !== chest.id
  );

  return {
    ok: true,
    nextWallet: {
      ...wallet,
      activeChallengeChestId: chest.id,
      activeChallengeChestAcceptedAtMs: Math.floor(nowMs),
      skippedChallengeChestIds: nextSkipped,
      updatedAt: new Date(nowMs).toISOString(),
    },
  };
}

/**
 * Marks an optional Challenge Chest as skipped for now.
 * Completely non-blocking; the player can still revisit and accept it later.
 */
export function skipChallengeChest(
  wallet: CoinWalletState,
  params: { chestId: string; nowMs?: number }
): { nextWallet: CoinWalletState; ok: boolean } {
  const chest = getChallengeChestById(params.chestId);
  if (!chest) {
    return { nextWallet: wallet, ok: false };
  }
  const opId = getChallengeChestOperationId(chest.id);
  if (
    (wallet.openedChallengeChestIds ?? []).includes(chest.id) ||
    wallet.processedOperationIds.includes(opId)
  ) {
    return { nextWallet: wallet, ok: false };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nextSkipped = Array.from(
    new Set([...(wallet.skippedChallengeChestIds ?? []), chest.id])
  );
  const clearingActive = wallet.activeChallengeChestId === chest.id;

  return {
    ok: true,
    nextWallet: {
      ...wallet,
      skippedChallengeChestIds: nextSkipped,
      activeChallengeChestId: clearingActive
        ? null
        : wallet.activeChallengeChestId ?? null,
      activeChallengeChestAcceptedAtMs: clearingActive
        ? null
        : wallet.activeChallengeChestAcceptedAtMs ?? null,
      updatedAt: new Date(nowMs).toISOString(),
    },
  };
}

/**
 * Opens a Challenge Chest and credits its extra Reading Coins strictly once
 * (idempotent across reload, merge, and cloud sync; rejects Demo Mode and <10 min / under-target sessions).
 */
export function claimChallengeChestReward(
  wallet: CoinWalletState,
  params: {
    chestId: string;
    board: Pick<GameSaveData['board'], 'currentTile' | 'lapsCompleted'>;
    missionHistory: ActiveMission[];
    nowMs?: number;
  }
): {
  nextWallet: CoinWalletState;
  opened: boolean;
  chestId: string;
  coinsAwarded: number;
  error?: string;
} {
  const chest = getChallengeChestById(params.chestId);
  if (!chest) {
    return {
      nextWallet: wallet,
      opened: false,
      chestId: params.chestId,
      coinsAwarded: 0,
      error: 'Baú de desafio não encontrado.',
    };
  }

  if (!hasReachedChallengeChest(params.board, chest)) {
    return {
      nextWallet: wallet,
      opened: false,
      chestId: chest.id,
      coinsAwarded: 0,
      error: `Alcance a Casa ${chest.afterTile} para liberar este baú.`,
    };
  }

  const opId = getChallengeChestOperationId(chest.id);
  const alreadyOpened =
    (wallet.openedChallengeChestIds ?? []).includes(chest.id) ||
    wallet.processedOperationIds.includes(opId);
  if (alreadyOpened) {
    return {
      nextWallet: wallet,
      opened: false,
      chestId: chest.id,
      coinsAwarded: 0,
      error: 'Este baú já foi aberto e creditado.',
    };
  }

  const qualifying = findQualifyingMissionForChallengeChest({
    chest,
    wallet,
    missionHistory: params.missionHistory,
  });
  if (!qualifying) {
    return {
      nextWallet: wallet,
      opened: false,
      chestId: chest.id,
      coinsAwarded: 0,
      error: `Conclua uma sessão válida de pelo menos ${chest.minSessionMinutes} min (fora do Modo Demo) para abrir este baú.`,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const creditRes = creditCoinsIdempotent(wallet, {
    operationId: opId,
    source: 'challenge_chest',
    amount: chest.rewardCoins,
    title: `Baú de Desafio aberto: ${chest.name}`,
    nowIso,
  });

  if (!creditRes.credited) {
    return {
      nextWallet: wallet,
      opened: false,
      chestId: chest.id,
      coinsAwarded: 0,
      error: 'Recompensa do baú já creditada.',
    };
  }

  const nextOpened = Array.from(
    new Set([...(creditRes.nextWallet.openedChallengeChestIds ?? []), chest.id])
  );
  const nextSkipped = (
    creditRes.nextWallet.skippedChallengeChestIds ?? []
  ).filter((id) => id !== chest.id);
  const nextUsedMissionIds = Array.from(
    new Set([
      ...(creditRes.nextWallet.usedChallengeChestMissionIds ?? []),
      qualifying.id,
    ])
  ).slice(-MAX_WALLET_OPS);
  const clearingActive = creditRes.nextWallet.activeChallengeChestId === chest.id;

  return {
    opened: true,
    chestId: chest.id,
    coinsAwarded: creditRes.amountAwarded,
    nextWallet: {
      ...creditRes.nextWallet,
      openedChallengeChestIds: nextOpened,
      skippedChallengeChestIds: nextSkipped,
      usedChallengeChestMissionIds: nextUsedMissionIds,
      activeChallengeChestId: clearingActive
        ? null
        : creditRes.nextWallet.activeChallengeChestId ?? null,
      activeChallengeChestAcceptedAtMs: clearingActive
        ? null
        : creditRes.nextWallet.activeChallengeChestAcceptedAtMs ?? null,
      updatedAt: nowIso,
    },
  };
}

/**
 * Merges two local/account CoinWalletState snapshots monotonically without duplicating operations.
 */
export function mergeCoinWallets(
  primary: CoinWalletState,
  secondary: CoinWalletState,
  targetPlayerId: string
): CoinWalletState {
  const a = sanitizeCoinWallet(primary, targetPlayerId);
  const b = sanitizeCoinWallet(secondary, targetPlayerId);

  const mergedOps = Array.from(
    new Set([...a.processedOperationIds, ...b.processedOperationIds])
  ).slice(-MAX_WALLET_OPS);

  const ledgerByOp = new Map<string, CoinLedgerEntry>();
  for (const item of [...a.ledger, ...b.ledger]) {
    if (!ledgerByOp.has(item.operationId)) {
      ledgerByOp.set(item.operationId, item);
    }
  }
  const mergedLedger = Array.from(ledgerByOp.values())
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .slice(0, MAX_WALLET_LEDGER);

  const ownedCosmeticIds = Array.from(
    new Set([...a.ownedCosmeticIds, ...b.ownedCosmeticIds])
  ) as CoinCosmeticId[];

  const frozenDateKeys = Array.from(
    new Set([...a.frozenDateKeys, ...b.frozenDateKeys])
  ).sort();
  const rescuedDateKeys = Array.from(
    new Set([...a.rescuedDateKeys, ...b.rescuedDateKeys])
  ).sort();

  const openedChallengeChestIds = Array.from(
    new Set([
      ...(a.openedChallengeChestIds ?? []),
      ...(b.openedChallengeChestIds ?? []),
    ])
  );
  const openedChestSet = new Set(openedChallengeChestIds);
  const skippedChallengeChestIds = Array.from(
    new Set([
      ...(a.skippedChallengeChestIds ?? []),
      ...(b.skippedChallengeChestIds ?? []),
    ])
  ).filter((id) => !openedChestSet.has(id));
  const usedChallengeChestMissionIds = Array.from(
    new Set([
      ...(a.usedChallengeChestMissionIds ?? []),
      ...(b.usedChallengeChestMissionIds ?? []),
    ])
  ).slice(-MAX_WALLET_OPS);

  const activeChestCandidate =
    a.activeChallengeChestId && !openedChestSet.has(a.activeChallengeChestId)
      ? {
          id: a.activeChallengeChestId,
          at: a.activeChallengeChestAcceptedAtMs ?? null,
        }
      : b.activeChallengeChestId && !openedChestSet.has(b.activeChallengeChestId)
      ? {
          id: b.activeChallengeChestId,
          at: b.activeChallengeChestAcceptedAtMs ?? null,
        }
      : { id: null, at: null };

  const totalEarned = Math.max(a.totalEarned, b.totalEarned);
  const totalSpent = Math.max(a.totalSpent, b.totalSpent);
  const balance = Math.max(0, Math.max(a.balance, totalEarned - totalSpent));

  const isUntouchedDefaultWallet = (w: CoinWalletState): boolean =>
    w.totalEarned === 0 &&
    w.totalSpent === 0 &&
    w.ownedCosmeticIds.length === 0 &&
    w.processedOperationIds.length === 0 &&
    w.ledger.length === 0 &&
    w.equippedAccessoryId === null &&
    w.equippedFrameId === null &&
    Object.keys(w.equippedPawnColors ?? {}).length === 0;

  const aUntouched = isUntouchedDefaultWallet(a);
  const bUntouched = isUntouchedDefaultWallet(b);
  const aMs = Date.parse(a.updatedAt || '');
  const bMs = Date.parse(b.updatedAt || '');
  const hasComparableTimes = Number.isFinite(aMs) && Number.isFinite(bMs);

  let preferredCosmetics: 'a' | 'b' | 'tie';
  if (aUntouched && !bUntouched) {
    preferredCosmetics = 'b';
  } else if (!aUntouched && bUntouched) {
    preferredCosmetics = 'a';
  } else if (hasComparableTimes && aMs !== bMs) {
    preferredCosmetics = bMs > aMs ? 'b' : 'a';
  } else if (!hasComparableTimes && a.updatedAt !== b.updatedAt) {
    preferredCosmetics = b.updatedAt > a.updatedAt ? 'b' : 'a';
  } else {
    preferredCosmetics = 'tie';
  }

  const resolvedEquippedAccessoryId =
    preferredCosmetics === 'b'
      ? b.equippedAccessoryId
      : preferredCosmetics === 'a'
      ? a.equippedAccessoryId
      : a.equippedAccessoryId ?? b.equippedAccessoryId;

  const resolvedEquippedFrameId =
    preferredCosmetics === 'b'
      ? b.equippedFrameId
      : preferredCosmetics === 'a'
      ? a.equippedFrameId
      : a.equippedFrameId ?? b.equippedFrameId;

  const resolvedEquippedPawnColors: EquippedPawnColorsMap =
    preferredCosmetics === 'b'
      ? { ...b.equippedPawnColors }
      : preferredCosmetics === 'a'
      ? { ...a.equippedPawnColors }
      : {
          ...b.equippedPawnColors,
          ...a.equippedPawnColors,
        };

  const resolvedUpdatedAt =
    preferredCosmetics === 'b'
      ? b.updatedAt || new Date().toISOString()
      : preferredCosmetics === 'a'
      ? a.updatedAt || new Date().toISOString()
      : hasComparableTimes
      ? new Date(Math.max(aMs, bMs)).toISOString()
      : a.updatedAt || b.updatedAt || new Date().toISOString();

  return sanitizeCoinWallet(
    {
      version: 1,
      playerId: targetPlayerId,
      balance,
      totalEarned,
      totalSpent,
      freezeStock: Math.min(
        COIN_SHOP_CONFIG.streakFreezeMaxStock,
        Math.max(a.freezeStock, b.freezeStock)
      ),
      frozenDateKeys,
      rescuedDateKeys,
      lastStreakRescueDateKey:
        a.lastStreakRescueDateKey && b.lastStreakRescueDateKey
          ? a.lastStreakRescueDateKey >= b.lastStreakRescueDateKey
            ? a.lastStreakRescueDateKey
            : b.lastStreakRescueDateKey
          : a.lastStreakRescueDateKey ?? b.lastStreakRescueDateKey,
      activeNextSessionBoost:
        a.activeNextSessionBoost || b.activeNextSessionBoost,
      lastBoostDateKey:
        a.lastBoostDateKey && b.lastBoostDateKey
          ? a.lastBoostDateKey >= b.lastBoostDateKey
            ? a.lastBoostDateKey
            : b.lastBoostDateKey
          : a.lastBoostDateKey ?? b.lastBoostDateKey,
      ownedCosmeticIds,
      equippedAccessoryId: resolvedEquippedAccessoryId,
      equippedFrameId: resolvedEquippedFrameId,
      equippedPawnColors: resolvedEquippedPawnColors,
      openedChallengeChestIds,
      skippedChallengeChestIds,
      activeChallengeChestId: activeChestCandidate.id,
      activeChallengeChestAcceptedAtMs: activeChestCandidate.at,
      usedChallengeChestMissionIds,
      processedOperationIds: mergedOps,
      ledger: mergedLedger,
      updatedAt: resolvedUpdatedAt,
    },
    targetPlayerId
  );
}
